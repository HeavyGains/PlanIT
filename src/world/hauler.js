// The hauler bot: a utility robot that does the fetching and carrying, so the buddy can stay a scout.
// Tap a found resource spot and the hauler walks there, loads its basket, and brings the load home.
// It keeps a to-do list, so several spots can be tapped one after another.
//
// The model here is built from simple shapes in the buddy's style (cream shell, orange trim, dark screen
// face with cyan eyes, running on two tank tracks). It is a stand-in until a generated model replaces it.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { island } from './island.js';
import { AIRLOCK } from './colony.js';
import { block } from '../grid.js';
import { findPath } from '../game/pathfind.js';
import { KINDS } from '../game/resources.js';
import { GOODS, goodFor, addStock } from '../game/inventory.js';

const SPEED = 3.4;        // metres per second: a steady trundle, slower than the buddy's trot
const LOAD_TIME = 2.8;    // seconds spent loading at a spot
const UNLOAD_TIME = 1.2;  // seconds spent unloading at home
export const MAX_JOBS = 6;

export const hauler = new THREE.Group();
// home: on the other side of the airlock ramp from the buddy
const spot = AIRLOCK.at(13.4), side = [AIRLOCK.dir.y, -AIRLOCK.dir.x];
const HOME = { x: spot[0] - side[0] * 3.1, z: spot[1] - side[1] * 3.1, facing: AIRLOCK.angle + 0.45 };
hauler.position.set(HOME.x, 0, HOME.z); hauler.rotation.y = HOME.facing;
island.add(hauler);
block(HOME.x, HOME.z, 0.6, 'parking');

// ---------- the model ----------
const wheels = [], loads = [];
let body, beacon, treadTex;
{
  const shell = new THREE.MeshStandardMaterial({ color: 0xf1ece0, roughness: 0.6 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xff8a2a, roughness: 0.5, emissive: 0xb8480a, emissiveIntensity: 0.45 }); // a little self-colour so warm lamplight can't turn it wood-brown
  const dark = new THREE.MeshStandardMaterial({ color: 0x4a4d68, roughness: 0.7, metalness: 0.3 });
  const screen = new THREE.MeshStandardMaterial({ color: 0x141a2c, roughness: 0.25 });
  const cyan = new THREE.MeshStandardMaterial({ color: 0x7fe8ff, emissive: 0x3fd8ff, emissiveIntensity: 1.7 });
  body = new THREE.Group(); hauler.add(body);
  const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  // chassis: a low, wide, rounded shell (front is +z)
  add(new RoundedBoxGeometry(0.86, 0.34, 1.26, 4, 0.14), shell, 0, 0.5, 0);
  add(new RoundedBoxGeometry(0.72, 0.09, 1.2, 2, 0.04), dark, 0, 0.3, 0);                       // underbody between the tracks
  // head: a rounded cab at the front with a dark screen face and two friendly eyes
  add(new RoundedBoxGeometry(0.7, 0.42, 0.46, 4, 0.16), shell, 0, 0.8, 0.36);
  add(new RoundedBoxGeometry(0.54, 0.26, 0.06, 3, 0.03), screen, 0, 0.82, 0.585);
  for (const sx of [-0.13, 0.13]) { const eye = add(new THREE.SphereGeometry(0.066, 14, 10), cyan, sx, 0.83, 0.6); eye.scale.z = 0.35; }
  add(new THREE.BoxGeometry(0.16, 0.035, 0.02), cyan, 0, 0.71, 0.62);                            // little mouth light
  for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 14), trim, sx * 0.37, 0.82, 0.36).rotation.z = Math.PI / 2; // ear caps
  // cargo basket at the back: orange rails round an open bed
  add(new THREE.BoxGeometry(0.74, 0.04, 0.66), dark, 0, 0.69, -0.22);                            // bed floor
  for (const sx of [-1, 1]) { add(new RoundedBoxGeometry(0.06, 0.26, 0.7, 2, 0.02), shell, sx * 0.37, 0.82, -0.22); add(new RoundedBoxGeometry(0.075, 0.05, 0.72, 2, 0.02), trim, sx * 0.37, 0.96, -0.22); }
  add(new RoundedBoxGeometry(0.8, 0.26, 0.06, 2, 0.02), shell, 0, 0.82, -0.57); add(new RoundedBoxGeometry(0.82, 0.05, 0.075, 2, 0.02), trim, 0, 0.96, -0.57);
  add(new RoundedBoxGeometry(0.8, 0.16, 0.05, 2, 0.02), shell, 0, 0.77, 0.12);
  // the load: blocks that appear in the basket one by one while it loads
  const loadMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.8, roughness: 0.3, flatShading: true });
  for (const [x, y, z, s] of [[-0.17, 0.8, -0.36, 0.26], [0.17, 0.8, -0.34, 0.25], [-0.15, 0.8, -0.08, 0.25], [0.16, 0.8, -0.07, 0.24], [0, 1.02, -0.22, 0.26]]) {
    const b = add(new RoundedBoxGeometry(s, s, s, 2, 0.04), loadMat, x, y, z); b.rotation.y = x * 2; b.visible = false; loads.push(b);
  }
  hauler.userData.loadMat = loadMat;
  // a short mast with a status light
  add(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 6), dark, 0.26, 1.16, 0.3);
  beacon = add(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshStandardMaterial({ color: 0x7dffb0, emissive: 0x35e88a, emissiveIntensity: 1.5 }), 0.26, 1.35, 0.3);
  // two tank tracks: a ridged belt looped round three wheels on each side. The belt's ridges roll when it drives.
  {
    const L = 0.86, RAD = 0.19, WIDTH = 0.22;   // straight length between the end wheels, wheel-loop radius, belt width
    // belt texture: dark rubber with raised cross ridges
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 16;
    const cx = cv.getContext('2d');
    cx.fillStyle = '#3a3d55'; cx.fillRect(0, 0, 64, 16);
    cx.fillStyle = '#5b5f80'; cx.fillRect(0, 0, 26, 16);
    cx.fillStyle = '#23263a'; cx.fillRect(26, 0, 6, 16);
    treadTex = new THREE.CanvasTexture(cv); treadTex.colorSpace = THREE.SRGBColorSpace;
    treadTex.wrapS = treadTex.wrapT = THREE.RepeatWrapping;
    const beltMat = new THREE.MeshStandardMaterial({ map: treadTex, roughness: 0.9 });
    // belt outline (side view: z forward, y up), a stadium shape walked once around
    const outline = [], ARC = 10;
    for (let i = 0; i <= ARC; i++) { const a = -Math.PI / 2 + i / ARC * Math.PI; outline.push([L / 2 + Math.cos(a) * RAD, RAD + Math.sin(a) * RAD]); }  // front curve, bottom to top
    for (let i = 0; i <= ARC; i++) { const a = Math.PI / 2 + i / ARC * Math.PI; outline.push([-L / 2 + Math.cos(a) * RAD, RAD + Math.sin(a) * RAD]); } // back curve, top to bottom
    outline.push(outline[0]);
    const pos = [], uv = [], idx = [];
    let run = 0;
    outline.forEach(([z, y], i) => {
      if (i) run += Math.hypot(z - outline[i - 1][0], y - outline[i - 1][1]);
      pos.push(-WIDTH / 2, y, z, WIDTH / 2, y, z); uv.push(run / 0.11, 0, run / 0.11, 1);       // one ridge every 11 cm
      if (i) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    });
    const beltGeo = new THREE.BufferGeometry();
    beltGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    beltGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    beltGeo.setIndex(idx); beltGeo.computeVertexNormals();
    beltMat.side = THREE.DoubleSide;
    // flat side plate that fills the loop, so you can't see through the track
    const plate = new THREE.Shape(); outline.forEach(([z, y], i) => (i ? plate.lineTo(z, y) : plate.moveTo(z, y)));
    const plateGeo = new THREE.ShapeGeometry(plate); plateGeo.rotateY(-Math.PI / 2); // shape x (=z) now runs along the hauler
    for (const sx of [-1, 1]) {
      const track = new THREE.Group(); track.position.set(sx * 0.46, 0, 0); hauler.add(track);
      const belt = new THREE.Mesh(beltGeo, beltMat); belt.castShadow = true; track.add(belt);
      for (const px of [-WIDTH / 2 + 0.01, WIDTH / 2 - 0.01]) { const side = new THREE.Mesh(plateGeo, dark); side.material.side = THREE.DoubleSide; side.position.x = px; track.add(side); }
      for (const z of [L / 2, 0, -L / 2]) { // three wheels show on the outer face: cream hub, orange cap
        const wheel = new THREE.Group(); wheel.position.set(sx * (WIDTH / 2 + 0.012), RAD, z); track.add(wheel);
        add(new THREE.CylinderGeometry(RAD * 0.78, RAD * 0.78, 0.03, 18), shell, 0, 0, 0, wheel).rotation.z = Math.PI / 2;
        add(new THREE.CylinderGeometry(RAD * 0.34, RAD * 0.34, 0.05, 12), trim, 0, 0, 0, wheel).rotation.z = Math.PI / 2;
        add(new THREE.BoxGeometry(0.035, RAD * 1.3, 0.035), dark, sx * 0.012, 0, 0, wheel);    // a spoke, so you can see the wheel turn
        wheels.push(wheel);
      }
      add(new RoundedBoxGeometry(0.1, 0.07, L + 0.3, 2, 0.03), trim, 0, 2 * RAD + 0.04, 0, track); // mudguard over the track
    }
    hauler.userData.treadStep = 0.11; hauler.userData.wheelRadius = RAD;
  }
}

// ---------- its work ----------
// state: 'idle' | 'fetch' (walking to a spot) | 'load' | 'carry' (walking home) | 'unload'
export const work = { state: 'idle', queue: [], job: null, path: null, seg: 0, timer: 0, onChange: null, onDeliver: null };
const setState = s => { work.state = s; work.onChange && work.onChange(s); };

// Add a spot to the hauler's list. Returns 'started', 'queued', 'full', 'duplicate' or 'unreachable'.
export function sendHauler(spotToVisit) {
  if (!spotToVisit.found) return 'unreachable';
  if (work.queue.includes(spotToVisit) || (work.job && work.job.spot === spotToVisit && work.state !== 'carry' && work.state !== 'unload')) return 'duplicate';
  if (work.queue.length >= MAX_JOBS) return 'full';
  if (!findPath(HOME.x, HOME.z, spotToVisit.x, spotToVisit.z)) return 'unreachable';
  work.queue.push(spotToVisit);
  if (work.state === 'idle') { next(); return 'started'; }
  work.onChange && work.onChange(work.state);
  return 'queued';
}
function next() {
  const target = work.queue.shift();
  if (!target) { setState('idle'); return; }
  const path = findPath(hauler.position.x, hauler.position.z, target.x, target.z);
  if (!path) { next(); return; }
  work.job = { spot: target, good: goodFor(target.kind) };
  work.path = path; work.seg = 0;
  setState('fetch');
}
function goHome() {
  const path = findPath(hauler.position.x, hauler.position.z, HOME.x, HOME.z) || [];
  path.push({ x: HOME.x, z: HOME.z }); // finish exactly on its parking spot
  work.path = path; work.seg = 0;
}
function walk(dt) {
  let step = SPEED * dt;
  while (step > 0 && work.seg < work.path.length) {
    const p = work.path[work.seg], dx = p.x - hauler.position.x, dz = p.z - hauler.position.z, d = Math.hypot(dx, dz);
    if (d <= step) { hauler.position.x = p.x; hauler.position.z = p.z; step -= d; work.seg++; continue; }
    hauler.position.x += dx / d * step; hauler.position.z += dz / d * step;
    turnToward(Math.atan2(dx, dz), dt, 7);
    step = 0;
  }
  return work.seg >= work.path.length;
}
function turnToward(angle, dt, rate = 4) {
  const diff = Math.atan2(Math.sin(angle - hauler.rotation.y), Math.cos(angle - hauler.rotation.y));
  hauler.rotation.y += diff * Math.min(1, dt * rate);
}
const showLoad = n => loads.forEach((b, i) => { b.visible = i < n; });

export function updateHauler(t, dt) {
  if (work.state === 'fetch') {
    if (walk(dt)) { work.timer = 0; setState('load'); }
  } else if (work.state === 'load') {
    work.timer += dt;
    const { spot: s } = work.job, color = KINDS[s.kind].color;
    turnToward(Math.atan2(s.x - hauler.position.x, s.z - hauler.position.z), dt);
    hauler.userData.loadMat.color.setHex(color); hauler.userData.loadMat.emissive.setHex(color);
    showLoad(Math.ceil(Math.min(1, work.timer / LOAD_TIME) * loads.length));   // blocks drop into the basket one by one
    s.group.scale.setScalar(1 + Math.sin(work.timer * 9) * 0.03);              // the spot jiggles while it is worked
    if (work.timer >= LOAD_TIME) { s.group.scale.setScalar(1); goHome(); setState('carry'); }
  } else if (work.state === 'carry') {
    if (walk(dt)) { work.timer = 0; setState('unload'); }
  } else if (work.state === 'unload') {
    work.timer += dt;
    turnToward(HOME.facing, dt);
    showLoad(Math.floor((1 - Math.min(1, work.timer / UNLOAD_TIME)) * loads.length));
    if (work.timer >= UNLOAD_TIME) {
      const { good, spot: s } = work.job, amount = GOODS[good].load;
      showLoad(0); addStock(good, amount); work.job = null;
      work.onDeliver && work.onDeliver(good, amount, s);
      next();
    }
  } else {
    turnToward(HOME.facing + Math.sin(t * 0.3 + 2) * 0.2, dt);
  }
  // body language
  const moving = work.state === 'fetch' || work.state === 'carry', busy = work.state === 'load' || work.state === 'unload';
  body.position.y = moving ? Math.abs(Math.sin(t * 17)) * 0.008 : busy ? Math.abs(Math.sin(t * 7)) * 0.03 : Math.sin(t * 2) * 0.008;
  body.rotation.x = busy ? Math.sin(t * 7) * 0.03 : 0;
  if (moving) { // tracks roll at the speed it is driving
    const dist = SPEED * dt;
    treadTex.offset.x -= dist / hauler.userData.treadStep;
    for (const w of wheels) w.rotation.x += dist / hauler.userData.wheelRadius;
  }
  beacon.material.emissiveIntensity = work.state === 'idle' ? 1.0 : 1.2 + Math.sin(t * 8) * 0.8; // blinks while working
}
