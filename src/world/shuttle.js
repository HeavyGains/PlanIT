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

// ---------- the shuttle: a smooth cream lander with one orange band, round portholes, four legs and a ramp ----------
const shuttle = new THREE.Group();
const flames = [];
let ramp;
{
  const cream = new THREE.MeshStandardMaterial({ color: 0xf1ece0, roughness: 0.5, metalness: 0.1, emissive: 0x8a7f68, emissiveIntensity: 0.55, map: paintedMetal.map }); // stays cream in the cold moonlight
  const orange = new THREE.MeshStandardMaterial({ color: 0xff8a2a, roughness: 0.45, emissive: 0xb8480a, emissiveIntensity: 0.45 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x5a6184, roughness: 0.5, metalness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x24406a, roughness: 0.05, metalness: 0.5, emissive: 0x3f7fb8, emissiveIntensity: 0.35 }); // dark blue glass with a cool sheen
  const add = (geo, mat, x, y, z, parent = shuttle) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  // one smooth body, turned on a lathe: wide at the base, curving in to a rounded nose
  const profile = [[0, 0.62], [1.42, 0.62], [1.58, 0.75], [1.62, 1.0], [1.58, 1.6], [1.46, 2.3], [1.24, 2.9], [0.94, 3.35], [0.58, 3.66], [0.24, 3.82], [0, 3.86]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  add(new THREE.LatheGeometry(profile, 40), cream, 0, 0, 0);
  // a single orange band round the middle, and a thin dark seam above and below it
  add(new THREE.CylinderGeometry(1.625, 1.63, 0.26, 40, 1, true), orange, 0, 1.18, 0).material.side = THREE.DoubleSide;
  for (const y of [1.03, 1.33]) add(new THREE.TorusGeometry(1.627, 0.018, 4, 48), trim, 0, y, 0).rotation.x = Math.PI / 2;
  // round portholes high up, each in a dark rim, angled to sit on the curved hull
  // angles are measured round from the door (0 = the door side), and none comes near it
  for (const a of [1.0, 2.05, Math.PI, 4.23, 5.28]) {
    const y = 2.3, r = 1.46 + 0.03;                                       // hull radius at this height, plus a little so nothing sinks in
    const n = new THREE.Vector3(Math.sin(a), 0.17, Math.cos(a)).normalize(); // the hull leans in slightly here
    const at = new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
    const rim = add(new THREE.TorusGeometry(0.2, 0.045, 8, 20), trim, at.x, at.y, at.z);
    rim.lookAt(at.clone().add(n));
    const pane = add(new THREE.CircleGeometry(0.19, 20), glass, at.x + n.x * 0.01, at.y + n.y * 0.01, at.z + n.z * 0.01);
    pane.lookAt(pane.position.clone().add(n)); pane.castShadow = false;
  }
  // nose light
  add(new THREE.SphereGeometry(0.1, 12, 8), new THREE.MeshStandardMaterial({ color: 0x8ff3ff, emissive: 0x3fd8ff, emissiveIntensity: 1.4 }), 0, 3.88, 0);
  // the door: a flat cream panel set into the front of the hull, with a dark doorway and warm cabin light inside
  add(new RoundedBoxGeometry(1.1, 1.62, 0.4, 3, 0.08), cream, 0, 1.86, 1.42);
  const inside = new THREE.MeshStandardMaterial({ color: 0x1a1420, roughness: 0.9, emissive: 0x5a3010, emissiveIntensity: 0.6 });
  add(new RoundedBoxGeometry(0.82, 1.32, 0.1, 3, 0.06), inside, 0, 1.86, 1.6).castShadow = false;
  add(new THREE.BoxGeometry(0.86, 0.05, 0.06), trim, 0, 1.17, 1.62);                                   // door sill
  const cabin = new THREE.PointLight(0xffb066, 0, 4, 2); cabin.position.set(0, 1.9, 1.3); shuttle.add(cabin); shuttle.userData.cabin = cabin;
  // the ramp: hinged at the sill, it folds up over the doorway in flight
  const hinge = new THREE.Group(); hinge.position.set(0, 1.15, 1.62); shuttle.add(hinge);
  add(new RoundedBoxGeometry(0.9, 0.08, 1.5, 2, 0.03), cream, 0, 0, 0.75, hinge);
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.04, 0.1, 1.46), trim, sx * 0.44, 0.05, 0.75, hinge); // ramp edges
  for (let k = 0; k < 5; k++) add(new THREE.BoxGeometry(0.8, 0.02, 0.05), trim, 0, 0.05, 0.2 + k * 0.28, hinge); // grip strips
  ramp = hinge;
  // engine skirt and bell underneath
  add(new THREE.CylinderGeometry(1.3, 1.45, 0.2, 32), trim, 0, 0.55, 0);
  add(new THREE.CylinderGeometry(0.6, 0.85, 0.5, 24, 1, true), trim, 0, 0.3, 0).material.side = THREE.DoubleSide;
  // four landing legs: a strut angled out from the hull to a round foot pad
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + Math.PI / 4;
    const top = new THREE.Vector3(Math.sin(a) * 1.35, 0.95, Math.cos(a) * 1.35), foot = new THREE.Vector3(Math.sin(a) * 2.0, 0.12, Math.cos(a) * 2.0);
    const len = top.distanceTo(foot), mid = top.clone().add(foot).multiplyScalar(0.5);
    const leg = add(new THREE.CylinderGeometry(0.07, 0.09, len, 10), trim, mid.x, mid.y, mid.z);
    leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(foot).normalize());
    add(new THREE.CylinderGeometry(0.28, 0.32, 0.08, 16), trim, foot.x, 0.05, foot.z);
    add(new THREE.SphereGeometry(0.1, 10, 8), cream, top.x, top.y, top.z);                              // hip joint on the hull
  }
  // engine flame: two glowing cones that flicker while it flies
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffc36b, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
  for (const [r, h] of [[0.55, 1.8], [0.3, 2.6]]) { const f = add(new THREE.ConeGeometry(r, h, 14, 1, true), flameMat, 0, 0.1 - h / 2, 0); f.rotation.x = Math.PI; f.castShadow = false; flames.push(f); }
  const light = new THREE.PointLight(0xffa64d, 0, 14, 2); light.position.y = 0.0; shuttle.add(light); shuttle.userData.light = light;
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
      const start = shuttle.localToWorld(new THREE.Vector3(0, 0, 1.6)).sub(island.position);
      arrival.rampTop = { x: start.x, z: start.z };
      walker.position.set(start.x, 0, start.z); walker.rotation.y = shuttle.rotation.y;
      walkerHolder.add(walker);
      const stand = { x: PAD.x + 4.2, z: PAD.z + 2.4 };
      const foot = shuttle.localToWorld(new THREE.Vector3(0, 0, 3.25)).sub(island.position);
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
