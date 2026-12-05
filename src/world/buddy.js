// The robot buddy. The model was generated from Jason's reference art (Tripo) and prepared in Blender:
// seven separate parts (Body, Screen, Antenna and four legs) so it can move without a skeleton.
// It waits beside the airlock. Press Scout and it trots out, scans the ground, and finds resource spots.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { island } from './island.js';
import { AIRLOCK } from './colony.js';
import { block } from '../grid.js';
import { findPath } from '../game/pathfind.js';
import { spots, reveal } from '../game/resources.js';
import { clearFog } from '../game/fog.js';

const HEIGHT = 0.8;      // metres: about knee-high to a colonist (the model itself is 1 unit tall)
const SPEED = 4.6;       // metres per second at a trot
const SCAN_TIME = 3.2;   // seconds spent scanning
export const SCAN_RANGE = 10;   // metres: how far the scanner reaches around the buddy
const TRAIL_RANGE = 4;         // metres: how much it notices to each side simply by walking past

export const buddy = new THREE.Group();
const parts = {};        // name -> { node, rest position/rotation }

// home: a little to the side of the colonist who waits outside the airlock
const spot = AIRLOCK.at(13.6), side = [AIRLOCK.dir.y, -AIRLOCK.dir.x];
const HOME = { x: spot[0] + side[0] * 1.5, z: spot[1] + side[1] * 1.5, facing: AIRLOCK.angle - 0.5 };
buddy.position.set(HOME.x, 0, HOME.z);
buddy.rotation.y = HOME.facing;
island.add(buddy);
block(HOME.x, HOME.z, 0.45, 'parking'); // its own parking spot: nothing gets built there

new GLTFLoader().load('/models/buddy.glb', gltf => {
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true;
    // self-light from its own colors so it stays cream and orange in the moonlight; the face screen glows more
    o.material = o.material.clone();
    o.material.emissive = new THREE.Color(0xffffff); o.material.emissiveMap = o.material.map;
    o.material.emissiveIntensity = o.name === 'Screen' ? 0.95 : 0.32;
  });
  for (const name of ['Body', 'Screen', 'Antenna', 'LegFL', 'LegFR', 'LegBL', 'LegBR']) {
    const node = gltf.scene.getObjectByName(name);
    if (node) parts[name] = { node, y: node.position.y, rx: node.rotation.x, ry: node.rotation.y, rz: node.rotation.z };
  }
  gltf.scene.scale.setScalar(HEIGHT);
  buddy.add(gltf.scene);
}, undefined, err => console.error('Could not load the buddy model', err));

// The scanner's ripple: a ring on the snow that spreads out from the buddy while it scans.
const ringMat = new THREE.MeshBasicMaterial({ color: 0x6ff0ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
const rings = [0, 1, 2].map(() => {
  const r = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48), ringMat.clone());
  r.rotation.x = -Math.PI / 2; r.position.y = 0.12; r.visible = false; r.renderOrder = 6; island.add(r); return r;
});

// ---------- scouting ----------
// state: 'idle' | 'out' | 'scan' | 'back'
export const scout = { state: 'idle', path: null, seg: 0, timer: 0, targets: [], onChange: null, lastFound: [], tripFound: [], cleared: 0, onFind: null, stops: [], stop: 0 };
const setState = s => { scout.state = s; scout.onChange && scout.onChange(s); };

export const canScout = () => scout.state === 'idle';

export const MAX_STOPS = 3;
// Can the buddy walk from a to b? (used to check each stop as the player picks it)
export const canReach = (a, b) => !!findPath(a.x, a.z, b.x, b.z);
// Where the buddy is now, for planning a route from here.
export const buddyAt = () => ({ x: buddy.position.x, z: buddy.position.z });

// Send the buddy on a scouting run: it walks to each stop in turn, scans there, then comes home.
export function startScoutRoute(points) {
  if (!canScout() || !points.length) return false;
  const path = findPath(buddy.position.x, buddy.position.z, points[0].x, points[0].z);
  if (!path) return false; // nowhere to stand near there
  scout.stops = points.slice(0, MAX_STOPS); scout.stop = 0;
  scout.path = path; scout.seg = 0; scout.tripFound = []; scout.lastFound = [];
  setState('out');
  return true;
}
export const startScoutAt = (x, z) => startScoutRoute([{ x, z }]);

// Call the buddy home now. Anything it has already found stays found; the stops it has not scanned are skipped.
export function recallBuddy() {
  if (scout.state !== 'out' && scout.state !== 'scan') return false;
  rings.forEach(r => { r.visible = false; });
  const seen = scout.state === 'scan' ? scout.targets.slice(0, scout.revealed || 0) : []; // spots this scan has shown already
  for (const f of [...scout.tripFound, ...seen]) if (!scout.lastFound.includes(f)) scout.lastFound.push(f);
  scout.tripFound = []; scout.targets = []; scout.recalled = true;
  scout.path = findPath(buddy.position.x, buddy.position.z, HOME.x, HOME.z) || [];
  scout.path.push({ x: HOME.x, z: HOME.z });
  scout.seg = 0;
  setState('back');
  scout.recalled = false;
  return true;
}

// Walk along scout.path. Returns true when the end is reached.
function walk(dt) {
  let step = SPEED * dt;
  while (step > 0 && scout.seg < scout.path.length) {
    const p = scout.path[scout.seg], dx = p.x - buddy.position.x, dz = p.z - buddy.position.z, d = Math.hypot(dx, dz);
    if (d <= step) { buddy.position.x = p.x; buddy.position.z = p.z; step -= d; scout.seg++; continue; }
    buddy.position.x += dx / d * step; buddy.position.z += dz / d * step;
    // turn smoothly toward where it is going (the model faces +z)
    const want = Math.atan2(dx, dz), diff = Math.atan2(Math.sin(want - buddy.rotation.y), Math.cos(want - buddy.rotation.y));
    buddy.rotation.y += diff * Math.min(1, dt * 9);
    step = 0;
  }
  lookAround();
  return scout.seg >= scout.path.length;
}
// As it walks, the buddy clears a narrow trail through the fog and notices anything right beside its path.
const trail = { x: Infinity, z: Infinity };
function lookAround() {
  const x = buddy.position.x, z = buddy.position.z;
  if (Math.hypot(x - trail.x, z - trail.z) < 1) return; // once per metre is plenty
  trail.x = x; trail.z = z;
  clearFog(x, z, TRAIL_RANGE * 1.3, 0.6); // drawn a little wide because the outer part fades out
  for (const s of spots) if (!s.found && Math.hypot(s.x - x, s.z - z) <= TRAIL_RANGE) { reveal(s); scout.tripFound.push(s); scout.onFind && scout.onFind(s); }
}
const turnToward = (angle, dt) => { const diff = Math.atan2(Math.sin(angle - buddy.rotation.y), Math.cos(angle - buddy.rotation.y)); buddy.rotation.y += diff * Math.min(1, dt * 5); };

export function updateBuddy(t, dt) {
  // --- what it is doing ---
  if (scout.state === 'out') {
    if (walk(dt)) {
      scout.timer = 0; scout.revealed = 0; scout.cleared = 0;
      // whatever lies hidden inside the scan circle will be found, nearest first
      scout.targets = spots.filter(s => !s.found && Math.hypot(s.x - buddy.position.x, s.z - buddy.position.z) <= SCAN_RANGE)
        .sort((a, b) => Math.hypot(a.x - buddy.position.x, a.z - buddy.position.z) - Math.hypot(b.x - buddy.position.x, b.z - buddy.position.z));
      setState('scan');
    }
  } else if (scout.state === 'scan') {
    scout.timer += dt;
    buddy.rotation.y += dt * 1.4; // turns slowly on the spot, looking all around
    rings.forEach((r, i) => { // three ripples, one after another
      const life = ((scout.timer * 0.75 - i * 0.33) % 1 + 1) % 1;
      r.visible = true; r.position.x = buddy.position.x; r.position.z = buddy.position.z;
      r.scale.setScalar(0.5 + life * (SCAN_RANGE - 0.5)); r.material.opacity = (1 - life) * 0.75;
    });
    // the fog rolls back from the buddy as the scan spreads
    const reach = SCAN_RANGE * 1.3 * Math.min(1, scout.timer / (SCAN_TIME * 0.8));
    if (reach - scout.cleared > 0.5) { clearFog(buddy.position.x, buddy.position.z, reach); scout.cleared = reach; }
    // spots appear one at a time during the second half of the scan
    const due = Math.floor((scout.timer - SCAN_TIME * 0.45) / (SCAN_TIME * 0.18)) + 1;
    while (scout.revealed < Math.min(due, scout.targets.length)) reveal(scout.targets[scout.revealed++]);
    if (scout.timer >= SCAN_TIME) {
      scout.targets.forEach(reveal);
      // everything found so far on this run, on the walk or in a scan
      for (const f of [...scout.tripFound, ...scout.targets]) if (!scout.lastFound.includes(f)) scout.lastFound.push(f);
      scout.tripFound = [];
      clearFog(buddy.position.x, buddy.position.z, SCAN_RANGE * 1.3);
      scout.scannedAt = { x: buddy.position.x, z: buddy.position.z };
      rings.forEach(r => { r.visible = false; });
      // on to the next stop, if there is one we can reach; otherwise home
      let next = null;
      while (++scout.stop < scout.stops.length) {
        const st = scout.stops[scout.stop];
        next = findPath(buddy.position.x, buddy.position.z, st.x, st.z);
        if (next) break;
      }
      if (next) { scout.path = next; scout.seg = 0; setState('out'); return; }
      scout.path = findPath(buddy.position.x, buddy.position.z, HOME.x, HOME.z) || [];
      scout.path.push({ x: HOME.x, z: HOME.z }); // finish exactly on its parking spot
      scout.seg = 0;
      setState('back');
    }
  } else if (scout.state === 'back') {
    if (walk(dt)) { buddy.position.x = HOME.x; buddy.position.z = HOME.z; setState('idle'); }
  } else {
    turnToward(HOME.facing + Math.sin(t * 0.45) * 0.35, dt); // slowly looks left and right
  }

  // --- how it moves its body ---
  if (!parts.Body) return; // model not loaded yet
  const moving = scout.state === 'out' || scout.state === 'back', scanning = scout.state === 'scan';
  const bounce = moving ? Math.abs(Math.sin(t * 13)) * 0.035 : Math.sin(t * 2.4) * 0.012;
  for (const n of ['Body', 'Screen']) parts[n].node.position.y = parts[n].y + bounce;
  const a = parts.Antenna;
  if (a) {
    a.node.position.y = a.y + bounce;
    if (scanning) { a.node.rotation.y += dt * 9; a.node.rotation.z = a.rz; a.node.rotation.x = a.rx; }  // dish spins while scanning
    else {
      a.node.rotation.y += Math.atan2(Math.sin(a.ry - a.node.rotation.y), Math.cos(a.ry - a.node.rotation.y)) * Math.min(1, dt * 6);
      a.node.rotation.z = a.rz + Math.sin(t * (moving ? 9 : 3.1)) * (moving ? 0.14 : 0.09);
      a.node.rotation.x = a.rx + Math.sin(t * 2.3 + 1) * 0.06;
    }
  }
  // legs: a quick trot when moving (diagonal pairs together), an occasional happy shuffle when idle
  const cycle = t % 7, shuffle = !moving && !scanning && cycle < 1.5 ? Math.sin(cycle / 1.5 * Math.PI) : 0;
  const swing = moving ? 0.55 : 0.32 * shuffle, rate = moving ? 15 : 11;
  [['LegFL', 0], ['LegBR', 0], ['LegFR', Math.PI], ['LegBL', Math.PI]].forEach(([n, phase]) => {
    const p = parts[n]; if (!p) return;
    p.node.rotation.x = p.rx + Math.sin(t * rate + phase) * swing;
  });
}
