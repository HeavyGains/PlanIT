// The landing pad, and the shuttle that brings new colonists. The shuttle flies in, settles on the pad in a puff of
// snow, opens its ramp, and the newcomer walks down and across to the airlock. Then the shuttle lifts off again.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { island } from './island.js';
import { AIRLOCK, colonistModel } from './colony.js';
import { metal, darkMetal, paintedMetal } from './materials.js';
import { BASE } from './layout.js';
import { block } from '../grid.js';
import { findPath } from '../game/pathfind.js';
import { clearFog } from '../game/fog.js';

// out on open snow south-west of the dome, well clear of the crystals and the dome itself
export const PAD = { x: BASE.x - 13, z: BASE.z + 18 };

// ---------- landing pad: a hexagonal plate with a ring of lights ----------
const padLights = [];
{
  const g = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.5, 0.22, 6), darkMetal); plate.position.y = 0.11; plate.receiveShadow = true; g.add(plate);
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.9, 0.06, 6), metal); deck.position.y = 0.24; deck.receiveShadow = true; g.add(deck);
  // painted ring and cross marking where to land
  const paint = new THREE.MeshStandardMaterial({ color: 0xffb46a, emissive: 0xb8480a, emissiveIntensity: 0.5, roughness: 0.6 });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.7, 1.95, 40), paint); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.28; g.add(ring);
  for (const r of [0, Math.PI / 2]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.01, 0.22), paint); bar.position.y = 0.28; bar.rotation.y = r; g.add(bar); }
  const lightMat = new THREE.MeshStandardMaterial({ color: 0x8ff3ff, emissive: 0x3fd8ff, emissiveIntensity: 1.2 });
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + Math.PI / 6;
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), lightMat.clone()); l.position.set(Math.cos(a) * 3.05, 0.3, Math.sin(a) * 3.05); g.add(l); padLights.push(l);
  }
  g.position.set(PAD.x, 0, PAD.z);
  island.add(g);
  block(PAD.x, PAD.z, 3.4, 'pad');
  clearFog(PAD.x, PAD.z, 9, 0.5); // the colony knows its own landing pad
}

// ---------- the shuttle: a chunky cream lander with an orange stripe, windows, three legs and a ramp ----------
const shuttle = new THREE.Group();
const flames = [];
let ramp;
{
  const cream = new THREE.MeshStandardMaterial({ color: 0xf1ece0, roughness: 0.55, emissive: 0x6d6452, emissiveIntensity: 0.35 }); // stays cream in the cold moonlight
  const orange = new THREE.MeshStandardMaterial({ color: 0xff8a2a, roughness: 0.5, emissive: 0xb8480a, emissiveIntensity: 0.45 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x24344f, roughness: 0.1, metalness: 0.3, emissive: 0xffb469, emissiveIntensity: 0.35 });
  const add = (geo, mat, x, y, z, parent = shuttle) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  add(new THREE.CylinderGeometry(1.25, 1.55, 2.0, 20), cream, 0, 2.0, 0);                            // body
  add(new THREE.SphereGeometry(1.25, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), cream, 0, 3.0, 0).scale.y = 0.8; // nose
  add(new THREE.CylinderGeometry(1.42, 1.48, 0.28, 20), orange, 0, 1.75, 0);                          // stripe
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + Math.PI / 4; const w = add(new THREE.CircleGeometry(0.22, 14), glass, Math.cos(a) * 1.3, 2.45, Math.sin(a) * 1.3); w.lookAt(Math.cos(a) * 5, 2.45, Math.sin(a) * 5); }
  add(new THREE.CylinderGeometry(0.75, 1.0, 0.45, 16), darkMetal, 0, 0.82, 0);                         // engine bell
  for (let i = 0; i < 3; i++) {                                                                       // three landing legs
    const a = i / 3 * Math.PI * 2;
    const leg = add(new RoundedBoxGeometry(0.16, 1.4, 0.16, 2, 0.04), metal, Math.cos(a) * 1.5, 0.75, Math.sin(a) * 1.5);
    leg.rotation.z = Math.cos(a) * 0.35; leg.rotation.x = -Math.sin(a) * 0.35;
    add(new THREE.CylinderGeometry(0.3, 0.34, 0.08, 12), darkMetal, Math.cos(a) * 1.75, 0.04, Math.sin(a) * 1.75);
  }
  // ramp, hinged at the door; it folds up against the body in flight
  const hinge = new THREE.Group(); hinge.position.set(0, 1.15, 1.38); shuttle.add(hinge);
  add(new RoundedBoxGeometry(0.9, 0.08, 1.5, 2, 0.03), paintedMetal, 0, 0, 0.75, hinge);
  ramp = hinge;
  // the doorway: an orange frame round a dark opening with warm cabin light inside. The ramp covers it in flight.
  const inside = new THREE.MeshStandardMaterial({ color: 0x1a1420, roughness: 0.9, emissive: 0x5a3010, emissiveIntensity: 0.6 });
  add(new THREE.BoxGeometry(0.84, 1.3, 0.3), inside, 0, 1.82, 1.36).castShadow = false;                 // the opening, set into the hull
  for (const sx of [-1, 1]) add(new RoundedBoxGeometry(0.1, 1.42, 0.1, 2, 0.03), orange, sx * 0.47, 1.83, 1.5); // frame sides
  add(new RoundedBoxGeometry(1.04, 0.1, 0.1, 2, 0.03), orange, 0, 2.54, 1.5);                         // frame top
  const cabin = new THREE.PointLight(0xffb066, 0, 4, 2); cabin.position.set(0, 1.9, 1.1); shuttle.add(cabin); shuttle.userData.cabin = cabin;
  // engine flame: two glowing cones that flicker while it flies
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffc36b, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
  for (const [r, h] of [[0.55, 1.8], [0.3, 2.6]]) { const f = add(new THREE.ConeGeometry(r, h, 14, 1, true), flameMat, 0, 0.6 - h / 2, 0); f.rotation.x = Math.PI; f.castShadow = false; flames.push(f); }
  const light = new THREE.PointLight(0xffa64d, 0, 14, 2); light.position.y = 0.2; shuttle.add(light); shuttle.userData.light = light;
}
shuttle.visible = false;
island.add(shuttle);

// a puff of snow kicked up by the engine at touchdown
// soft round snowflakes (plain points would be little squares)
const puffTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 32; const c = cv.getContext('2d'); const g = c.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(cv); })();
const dustMat = new THREE.PointsMaterial({ color: 0xeef4ff, size: 0.6, map: puffTex, transparent: true, opacity: 0, depthWrite: false });
const dust = (() => {
  const n = 90, pos = new Float32Array(n * 3), dir = [];
  for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2; dir.push([Math.cos(a) * (0.6 + Math.random()), 0.2 + Math.random() * 0.6, Math.sin(a) * (0.6 + Math.random())]); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, dustMat); pts.position.set(PAD.x, 0.3, PAD.z); pts.frustumCulled = false; island.add(pts);
  return { pts, pos, dir, t: 1 };
})();

// ---------- the newcomer walking to the airlock ----------
let walker = null;
const walkerHolder = new THREE.Group(); island.add(walkerHolder);

// ---------- the arrival sequence ----------
// phase: 'idle' | 'descend' | 'open' | 'walkout' | 'waiting' (for a name) | 'walkin' | 'leave'
export const arrival = { phase: 'idle', t: 0, path: null, seg: 0, onArrive: null, onInside: null, onLeft: null };
// It arrives from the open side, away from the dome, flies in high, stops above the pad, then drops straight down,
// so it never passes through anything. It leaves the same way: straight up, then away.
const FROM = new THREE.Vector3(PAD.x - 45, 60, PAD.z + 55);   // where it comes from (and leaves to)
const HOVER = 26;                                               // height it stops at above the pad before dropping
const ease = t => t * t * (3 - 2 * t);

export function startArrival() {
  if (arrival.phase !== 'idle') return false;
  shuttle.visible = true; shuttle.position.copy(FROM); ramp.rotation.x = -1.45;
  arrival.phase = 'descend'; arrival.t = 0;
  return true;
}
// called once she has named the newcomer: they walk into the airlock, then the shuttle leaves
export function newcomerGoesIn() {
  if (arrival.phase !== 'waiting' || !walker) return;
  const door = AIRLOCK.at(11.2);
  arrival.path = findPath(walker.position.x, walker.position.z, door[0], door[1]) || [];
  arrival.path.push({ x: AIRLOCK.at(10.2)[0], z: AIRLOCK.at(10.2)[1] });
  arrival.seg = 0; arrival.phase = 'walkin';
}
export const newcomer = () => walker;

function walkAlong(dt, speed) {
  let step = speed * dt;
  while (step > 0 && arrival.seg < arrival.path.length) {
    const p = arrival.path[arrival.seg], dx = p.x - walker.position.x, dz = p.z - walker.position.z, d = Math.hypot(dx, dz);
    if (d <= step) { walker.position.x = p.x; walker.position.z = p.z; step -= d; arrival.seg++; continue; }
    walker.position.x += dx / d * step; walker.position.z += dz / d * step;
    const want = Math.atan2(dx, dz), diff = Math.atan2(Math.sin(want - walker.rotation.y), Math.cos(want - walker.rotation.y));
    walker.rotation.y += diff * Math.min(1, dt * 8);
    step = 0;
  }
  return arrival.seg >= arrival.path.length;
}

export function updateShuttle(t, dt) {
  for (const [i, l] of padLights.entries()) l.material.emissiveIntensity = arrival.phase === 'descend' ? 0.6 + 1.6 * (Math.sin(t * 10 - i) > 0 ? 1 : 0) : 1.0; // lights chase while it lands
  const flying = arrival.phase === 'descend' || arrival.phase === 'leave';
  for (const f of flames) { f.visible = flying; f.scale.y = 0.85 + Math.random() * 0.3; }
  shuttle.userData.light.intensity = flying ? 30 : 0;
  shuttle.userData.cabin.intensity = ['open', 'walkout', 'waiting', 'walkin', 'closing'].includes(arrival.phase) ? 4 : 0;
  // dust
  if (dust.t < 1) {
    dust.t = Math.min(1, dust.t + dt / 2.2);
    dust.dir.forEach((d, i) => dust.pos.set([d[0] * dust.t * 5, d[1] * Math.sin(dust.t * Math.PI) * 2, d[2] * dust.t * 5], i * 3));
    dust.pts.geometry.attributes.position.needsUpdate = true;
    dustMat.opacity = 0.8 * (1 - dust.t);
  }
  if (arrival.phase === 'descend') {
    arrival.t = Math.min(1, arrival.t + dt / 8);
    const above = new THREE.Vector3(PAD.x, HOVER, PAD.z);
    if (arrival.t < 0.5) { // fly in high and level, slowing to a stop over the pad
      const k = ease(arrival.t / 0.5);
      shuttle.position.lerpVectors(FROM, above, k);
      shuttle.rotation.y = (1 - k) * 1.2;
    } else {                // then straight down, slowing right down near the ground
      const k = (arrival.t - 0.5) / 0.5;
      shuttle.position.set(PAD.x, 0.25 + (HOVER - 0.25) * Math.pow(1 - k, 2.2), PAD.z);
      shuttle.rotation.y = 0;
    }
    if (arrival.t > 0.9 && dust.t >= 1) dust.t = 0;
    if (arrival.t >= 1) { arrival.phase = 'open'; arrival.t = 0; }
  } else if (arrival.phase === 'open') {
    arrival.t = Math.min(1, arrival.t + dt / 1.5);
    ramp.rotation.x = -1.45 + 2.32 * ease(arrival.t);                     // ramp swings down until its end rests on the snow
    if (arrival.t >= 1) {
      // the newcomer appears at the top of the ramp and walks down and out
      walker = new THREE.Group();
      colonistModel.then(model => { const m = model.clone(); walker.add(m); });
      const start = shuttle.localToWorld(new THREE.Vector3(0, 0, 1.35)).sub(island.position);
      arrival.rampTop = { x: start.x, z: start.z };
      walker.position.set(start.x, 0, start.z); walker.rotation.y = shuttle.rotation.y;
      walkerHolder.add(walker);
      const stand = { x: PAD.x + 4.2, z: PAD.z + 2.4 };
      const foot = shuttle.localToWorld(new THREE.Vector3(0, 0, 3.0)).sub(island.position);
      arrival.rampFoot = { x: foot.x, z: foot.z };
      arrival.path = [{ x: foot.x, z: foot.z }, ...(findPath(foot.x, foot.z, stand.x, stand.z) || [stand])];
      arrival.seg = 0; arrival.phase = 'walkout';
    }
  } else if (arrival.phase === 'walkout') {
    if (walkAlong(dt, 1.6)) { arrival.phase = 'waiting'; arrival.onArrive && arrival.onArrive(); }
  } else if (arrival.phase === 'walkin') {
    if (walkAlong(dt, 1.8)) {
      walkerHolder.remove(walker); walker = null;
      arrival.onInside && arrival.onInside();
      arrival.phase = 'closing'; arrival.t = 0;
    }
  } else if (arrival.phase === 'closing') {
    arrival.t = Math.min(1, arrival.t + dt / 1.2);
    ramp.rotation.x = 0.87 - 2.32 * ease(arrival.t);
    if (arrival.t >= 1) { arrival.phase = 'leave'; arrival.t = 0; dust.t = 0; }
  } else if (arrival.phase === 'leave') {
    arrival.t = Math.min(1, arrival.t + dt / 7);
    if (arrival.t < 0.45) { // straight up
      const k = arrival.t / 0.45;
      shuttle.position.set(PAD.x, 0.25 + (HOVER - 0.25) * k * k, PAD.z);
    } else {                // then away
      const k = Math.pow((arrival.t - 0.45) / 0.55, 2);
      shuttle.position.lerpVectors(new THREE.Vector3(PAD.x, HOVER, PAD.z), FROM, k);
    }
    if (arrival.t >= 1) { shuttle.visible = false; arrival.phase = 'idle'; arrival.onLeft && arrival.onLeft(); }
  }
  // the walker bobs along as they walk, and sways a little while waiting
  if (walker) {
    const moving = arrival.phase === 'walkout' || arrival.phase === 'walkin';
    // on the ramp, the walker's feet follow its slope from the doorway (1.15 m up) down to the snow
    let onRamp = 0;
    if (arrival.rampTop && arrival.phase === 'walkout') {
      const len = Math.hypot(arrival.rampFoot.x - arrival.rampTop.x, arrival.rampFoot.z - arrival.rampTop.z);
      const along = Math.hypot(walker.position.x - arrival.rampTop.x, walker.position.z - arrival.rampTop.z);
      onRamp = Math.max(0, 1 - along / len) * 1.15;
    }
    walker.position.y = onRamp + (moving ? Math.abs(Math.sin(t * 9)) * 0.06 : 0);
    walker.rotation.z = moving ? Math.sin(t * 9) * 0.06 : Math.sin(t * 1.5) * 0.03;
  }
}
