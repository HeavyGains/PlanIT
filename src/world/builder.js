// The builder bot: a tracked utility robot with a working arm. It drives to each building site,
// assembles the building, lays the conduit back to the base, and comes home. It works through its sites in order.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { island } from './island.js';
import { AIRLOCK } from './colony.js';
import { block } from '../grid.js';
import { findPath, nearestWalkable } from '../game/pathfind.js';
import { makeTrackedBot, makeDriver, botMats } from './bots.js';
import { BUILDINGS, packedUp } from '../game/buildings.js';

const SPEED = 3.0;        // metres per second
const BUILD_TIME = 5.0;   // seconds to assemble a building
const LAY_SPEED = 7;      // conduit segments laid per second

// ---------- the model: tracked body, teal trim, and a two-part arm with a glowing welding tip ----------
const accent = new THREE.MeshStandardMaterial({ color: 0x35c6b8, roughness: 0.5, emissive: 0x0f6a62, emissiveIntensity: 0.45 });
const bot = makeTrackedBot({ accent });
export const builder = bot.group;
const { body, add, beacon } = bot, { shell, dark } = botMats;
add(new RoundedBoxGeometry(0.62, 0.2, 0.56, 3, 0.06), shell, 0, 0.76, -0.24);                     // tool deck behind the head
add(new THREE.CylinderGeometry(0.17, 0.2, 0.16, 14), accent, 0, 0.92, -0.24);                     // turntable
const shoulder = new THREE.Group(); shoulder.position.set(0, 1.0, -0.24); body.add(shoulder);
const part = (geo, mat, x, y, z, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
part(new THREE.SphereGeometry(0.12, 12, 10), dark, 0, 0, 0, shoulder);
part(new RoundedBoxGeometry(0.13, 0.66, 0.13, 2, 0.04), shell, 0, 0.33, 0, shoulder);             // upper arm
const elbow = new THREE.Group(); elbow.position.set(0, 0.66, 0); shoulder.add(elbow);
part(new THREE.SphereGeometry(0.1, 12, 10), accent, 0, 0, 0, elbow);
part(new RoundedBoxGeometry(0.1, 0.56, 0.1, 2, 0.03), shell, 0, 0.28, 0, elbow);                  // forearm
part(new THREE.CylinderGeometry(0.035, 0.07, 0.16, 10), dark, 0, 0.62, 0, elbow);                 // tool head
const spark = part(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshStandardMaterial({ color: 0xfff1b0, emissive: 0xffd36a, emissiveIntensity: 0 }), 0, 0.72, 0, elbow);
// a packed-up building rides on the deck while it is being moved
const load = new THREE.Group(); load.position.set(0, 0.86, 0.16); load.visible = false; body.add(load);
const crateMat = new THREE.MeshStandardMaterial({ color: 0x8a96a8, roughness: 0.6, metalness: 0.3 });
part(new RoundedBoxGeometry(0.5, 0.3, 0.4, 2, 0.04), crateMat, 0, 0.15, 0, load);
for (const x of [-0.16, 0.16]) part(new THREE.BoxGeometry(0.05, 0.31, 0.41), new THREE.MeshStandardMaterial({ color: 0x35c6b8, roughness: 0.5 }), x, 0.15, 0, load); // straps
// arm at rest: folded back over the deck
const REST = { shoulder: -1.05, elbow: 2.2 };
shoulder.rotation.x = REST.shoulder; elbow.rotation.x = REST.elbow;

// home: beyond the hauler, in front of the base
const spot = AIRLOCK.at(13.4), side = [AIRLOCK.dir.y, -AIRLOCK.dir.x];
const HOME = { x: spot[0] - side[0] * 5.5, z: spot[1] - side[1] * 5.5, facing: AIRLOCK.angle + 0.6 };
builder.position.set(HOME.x, 0, HOME.z); builder.rotation.y = HOME.facing;
island.add(builder);
block(HOME.x, HOME.z, 0.6, 'parking');
const drive = makeDriver(builder, SPEED, bot.roll);

// ---------- its work ----------
// state: 'idle' | 'goPack' / 'pack' (packing up a building that is being moved) | 'go' (driving to a site) | 'build' | 'lay' (laying the conduit) | 'back'
export const crew = { state: 'idle', queue: [], site: null, timer: 0, onChange: null, onDone: null, onStage: null };
const setState = s => { crew.state = s; crew.onChange && crew.onChange(s); };

export function sendBuilder(site) {
  crew.queue.push(site);
  if (crew.state === 'idle' || crew.state === 'back') next();
  else crew.onChange && crew.onChange(crew.state);
}
// Stop working on a site (it is being cancelled): take it off the list, and if the builder was on its way there or
// building it, move on to the next site or go home.
export function dropSite(site) {
  const i = crew.queue.indexOf(site);
  if (i >= 0) crew.queue.splice(i, 1);
  if (crew.site === site) { crew.site = null; load.visible = false; next(); }
  else crew.onChange && crew.onChange(crew.state);
}
function next() {
  const site = crew.queue.shift();
  if (!site) { // nothing left: go home
    const path = findPath(builder.position.x, builder.position.z, HOME.x, HOME.z) || [];
    path.push({ x: HOME.x, z: HOME.z });
    drive.follow(path); setState('back'); return;
  }
  crew.site = site;
  const packing = site.pack && !site.pack.done; // a building on the move: first go and pack up the old one
  driveTo(packing ? site.pack : site);
  setState(packing ? 'goPack' : 'go');
}
// park beside a spot: the nearest open tile to its edge, on the side the builder comes from
function driveTo(at) {
  const dx = builder.position.x - at.x, dz = builder.position.z - at.z, l = Math.hypot(dx, dz) || 1;
  const reach = 2.3;
  // (on open ground: never parked on a corridor, a conduit box or anything else built)
  const want = { x: at.x + dx / l * reach, z: at.z + dz / l * reach }, park = nearestWalkable(want.x, want.z, 4) || want;
  const path = findPath(builder.position.x, builder.position.z, park.x, park.z) || [];
  drive.follow(path);
}
const ease = (cur, want, dt, rate = 5) => cur + (want - cur) * Math.min(1, dt * rate);

export function updateBuilder(t, dt) {
  let arm = REST, welding = false;
  if (crew.state === 'goPack') {
    if (drive.step(dt)) { crew.timer = 0; setState('pack'); }
  } else if (crew.state === 'pack') { // the reverse of building: the conduit rolls up, then it folds down stage by stage
    const s = crew.site, pk = s.pack, T = Math.max(3, (BUILDINGS[s.type].buildTime || BUILD_TIME) * 0.5);
    crew.timer += dt;
    drive.turnToward(Math.atan2(pk.x - builder.position.x, pk.z - builder.position.z), dt);
    const p = Math.min(1, crew.timer / T), roll = Math.min(1, p / 0.3), fold = Math.max(0, (p - 0.3) / 0.7);
    if (pk.segs) pk.segs.forEach((h, i) => { h.visible = i < Math.ceil(pk.segs.length * (1 - roll)); });
    const st = pk.group.userData.stages, left = 1 - fold;
    if (st) st.forEach((sg, k) => { const f = Math.min(1, Math.max(0, left * st.length - k)); sg.visible = f > 0; sg.scale.y = Math.max(0.02, f); });
    else pk.group.scale.set(1, Math.max(0.02, left), 1);
    arm = { shoulder: 0.75 + Math.sin(t * 5) * 0.28, elbow: 0.55 + Math.sin(t * 7 + 1) * 0.35 };
    welding = true;
    if (p >= 1) { packedUp(s); load.visible = true; driveTo(s); setState('go'); }
  } else if (crew.state === 'go') {
    if (drive.step(dt)) { load.visible = false; crew.timer = 0; crew.site.state = 'building'; crew.site.group.visible = true; setState('build'); }
  } else if (crew.state === 'build') {
    const s = crew.site;
    crew.timer += dt;
    drive.turnToward(Math.atan2(s.x - builder.position.x, s.z - builder.position.z), dt);
    s.progress = Math.min(1, crew.timer / (BUILDINGS[s.type].buildTime || BUILD_TIME));
    const st = s.group.userData.stages;
    if (st) { // a big building goes up one stage at a time, each rising from the top of the one before
      st.forEach((sg, k) => { const f = Math.min(1, Math.max(0, s.progress * st.length - k)); sg.visible = f > 0; sg.scale.y = Math.max(0.02, f); });
      const k = Math.min(st.length - 1, Math.floor(s.progress * st.length));
      if (k !== s.stage) { s.stage = k; crew.onStage && crew.onStage(s, k); }
    } else s.group.scale.set(1, Math.max(0.02, s.progress), 1);                // the building rises from its pad
    arm = { shoulder: 0.75 + Math.sin(t * 5) * 0.28, elbow: 0.55 + Math.sin(t * 7 + 1) * 0.35 }; // arm reaches out and works
    welding = true;
    if (s.progress >= 1) { s.group.scale.set(1, 1, 1); s.state = 'laying'; crew.timer = 0; setState('lay'); }
  } else if (crew.state === 'lay') {
    const s = crew.site, segs = s.conduit.segs;
    crew.timer += dt;
    const shown = Math.min(segs.length, Math.floor(crew.timer * LAY_SPEED));
    for (let i = 0; i < shown; i++) segs[i].visible = true;                    // the conduit unrolls toward the base
    arm = { shoulder: 0.9, elbow: 0.3 + Math.sin(t * 9) * 0.15 };
    if (shown >= segs.length) { s.state = 'done'; crew.site = null; crew.onDone && crew.onDone(s); next(); }
  } else if (crew.state === 'back') {
    if (drive.step(dt)) setState('idle');
  } else {
    drive.turnToward(HOME.facing + Math.sin(t * 0.27 + 4) * 0.2, dt);
  }
  shoulder.rotation.x = ease(shoulder.rotation.x, arm.shoulder, dt);
  elbow.rotation.x = ease(elbow.rotation.x, arm.elbow, dt);
  spark.material.emissiveIntensity = welding ? 1.5 + Math.sin(t * 40) * 1.4 : 0;   // flickering welding light
  spark.visible = welding;
  const moving = crew.state === 'go' || crew.state === 'goPack' || crew.state === 'back';
  body.position.y = moving ? Math.abs(Math.sin(t * 17)) * 0.008 : welding ? Math.abs(Math.sin(t * 9)) * 0.012 : Math.sin(t * 2 + 1) * 0.008;
  beacon.material.emissiveIntensity = crew.state === 'idle' ? 1.0 : 1.2 + Math.sin(t * 8) * 0.8;
}
