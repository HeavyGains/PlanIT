// Hauler bots: utility robots that do the fetching and carrying, so the buddy can stay a scout.
// Press Haul, pick up to 3 found spots, and a free hauler drives to each in turn, loads up, and brings it all home.
// The colony starts with one; more can be built (up to MAX_HAULERS), and each trip goes to whichever one is free.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { island } from './island.js';
import { AIRLOCK } from './colony.js';
import { block } from '../grid.js';
import { findPath } from '../game/pathfind.js';
import { KINDS } from '../game/resources.js';
import { GOODS, goodFor, addStock } from '../game/inventory.js';
import { makeTrackedBot, makeDriver, botMats } from './bots.js';

const SPEED = 3.4;        // metres per second: a steady trundle, slower than the buddy's trot
const LOAD_TIME = 2.8;    // seconds spent loading at a spot
const UNLOAD_TIME = 1.2;  // seconds spent unloading at home
export const MAX_STOPS = 3;
export const MAX_HAULERS = 4;

// Parking spots beside the airlock ramp: the first is where the starting hauler lives.
const side = [AIRLOCK.dir.y, -AIRLOCK.dir.x];
const slot = (out, across, turn) => { const p = AIRLOCK.at(out); return { x: p[0] - side[0] * across, z: p[1] - side[1] * across, facing: AIRLOCK.angle + turn }; };
const SLOTS = [slot(13.4, 3.1, 0.45), slot(16.4, 3.1, 0.45), slot(16.4, 5.6, 0.6), slot(16.4, 0.6, 0.3)];
SLOTS.forEach(s => block(s.x, s.z, 0.6, 'parking'));

// Shared events for the game screen. Each callback gets the hauler too, as the last argument.
export const work = { onChange: null, onDeliver: null, onTripDone: null, onSample: null, onRecall: null };
export const haulers = [];

function makeHauler(home) {
  const bot = makeTrackedBot({ accent: botMats.trim });
  const g = bot.group, { add, body, beacon } = bot, { shell, trim, dark } = botMats;
  // cargo basket at the back: cream walls with orange edging round an open bed
  add(new THREE.BoxGeometry(0.74, 0.04, 0.66), dark, 0, 0.69, -0.22);
  for (const sx of [-1, 1]) { add(new RoundedBoxGeometry(0.06, 0.26, 0.7, 2, 0.02), shell, sx * 0.37, 0.82, -0.22); add(new RoundedBoxGeometry(0.075, 0.05, 0.72, 2, 0.02), trim, sx * 0.37, 0.96, -0.22); }
  add(new RoundedBoxGeometry(0.8, 0.26, 0.06, 2, 0.02), shell, 0, 0.82, -0.57); add(new RoundedBoxGeometry(0.82, 0.05, 0.075, 2, 0.02), trim, 0, 0.96, -0.57);
  add(new RoundedBoxGeometry(0.8, 0.16, 0.05, 2, 0.02), shell, 0, 0.77, 0.12);
  // the load: blocks that appear in the basket one by one while it loads
  const loads = [], loadMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.8, roughness: 0.3, flatShading: true });
  for (const [x, y, z, s] of [[-0.17, 0.8, -0.36, 0.26], [0.17, 0.8, -0.34, 0.25], [-0.15, 0.8, -0.08, 0.25], [0.16, 0.8, -0.07, 0.24], [0, 1.02, -0.22, 0.26]]) {
    const b = add(new RoundedBoxGeometry(s, s, s, 2, 0.04), loadMat, x, y, z); b.rotation.y = x * 2; b.visible = false; loads.push(b);
  }
  island.add(g);
  const h = {
    group: g, body, beacon, loads, loadMat, home, drive: makeDriver(g, SPEED, bot.roll),
    state: 'idle', route: [], stop: 0, cargo: [], job: null, timer: 0, number: haulers.length + 1,
  };
  return h;
}
const showLoad = (h, n) => h.loads.forEach((b, i) => { b.visible = i < n; });
const setState = (h, s) => { h.state = s; work.onChange && work.onChange(s, h); };

// Build another hauler. It rolls out of the airlock and drives to its parking spot. Returns it, or null when full.
export function addHauler({ rollOut = true } = {}) {
  if (haulers.length >= MAX_HAULERS) return null;
  const h = makeHauler(SLOTS[haulers.length]);
  haulers.push(h);
  if (rollOut) {
    const door = AIRLOCK.at(11.3);
    h.group.position.set(door[0], 0, door[1]); h.group.rotation.y = AIRLOCK.angle;
    goHome(h); setState(h, 'arrive');
  } else {
    h.group.position.set(h.home.x, 0, h.home.z); h.group.rotation.y = h.home.facing;
  }
  return h;
}
addHauler({ rollOut: false }); // the colony starts with one
export const hauler = haulers[0].group;

export const freeHaulers = () => haulers.filter(h => h.state === 'idle');
export const canHaul = () => freeHaulers().length > 0;
// Where a free hauler would start from (for checking a route can be driven).
export const haulerAt = () => { const h = freeHaulers()[0] || haulers[0]; return { x: h.group.position.x, z: h.group.position.z }; };
export const haulerCanReach = (a, b) => !!findPath(a.x, a.z, b.x, b.z);

// Send a free hauler on a trip to up to MAX_STOPS found spots (the one nearest the first spot goes).
export function sendHaulerRoute(stopsToVisit) {
  const route = stopsToVisit.filter(s => s.found && goodFor(s.kind)).slice(0, MAX_STOPS);
  const free = freeHaulers();
  if (!free.length || !route.length) return false;
  const first = route[0];
  const h = free.reduce((a, b) => (Math.hypot(a.group.position.x - first.x, a.group.position.z - first.z) <= Math.hypot(b.group.position.x - first.x, b.group.position.z - first.z) ? a : b));
  h.route = route; h.stop = -1; h.cargo = [];
  return nextStop(h) ? h : false;
}
export const sendHauler = s => (sendHaulerRoute([s]) ? 'started' : 'unreachable');
// A science trip: drive to a crystal cluster, chip off a small sample, and bring it home.
// `target` is { x, z, color, sample: <anything the game wants back> }.
export function sendHaulerSample(target) {
  const free = freeHaulers();
  if (!free.length) return false;
  const h = free.reduce((a, b) => (Math.hypot(a.group.position.x - target.x, a.group.position.z - target.z) <= Math.hypot(b.group.position.x - target.x, b.group.position.z - target.z) ? a : b));
  h.route = [target]; h.stop = -1; h.cargo = [];
  return nextStop(h) ? h : false;
}

function nextStop(h) {
  while (++h.stop < h.route.length) {
    const target = h.route[h.stop];
    const path = findPath(h.group.position.x, h.group.position.z, target.x, target.z);
    if (!path) continue; // can't get to this one: skip it
    h.job = { spot: target, good: target.sample ? null : goodFor(target.kind) };
    h.drive.follow(path); setState(h, 'fetch');
    return true;
  }
  if (!h.cargo.length) { setState(h, 'idle'); return false; }
  goHome(h); setState(h, 'carry');
  return true;
}
// Haulers out on a trip that can still be called back (one already driving home just carries on).
export const outHaulers = () => haulers.filter(h => h.state === 'fetch' || h.state === 'load');
// Call every hauler that is out straight home. Whatever is already in its basket is still delivered;
// the stops it had not reached yet are dropped (work.onRecall gets them, so a sample trip can be tapped again).
export function recallHaulers() {
  const out = outHaulers();
  for (const h of out) {
    const dropped = h.route.slice(h.stop);
    if (h.state === 'load' && h.job && !h.job.spot.sample) h.job.spot.group.scale.setScalar(1);
    h.job = null; h.route = h.route.slice(0, h.stop);
    showLoad(h, h.cargo.length ? basket(h, 0) : 0);
    goHome(h); setState(h, h.cargo.length ? 'carry' : 'arrive'); // 'arrive' parks without unloading
    work.onRecall && work.onRecall(dropped, h);
  }
  return out.length;
}
function goHome(h) {
  const path = findPath(h.group.position.x, h.group.position.z, h.home.x, h.home.z) || [];
  path.push({ x: h.home.x, z: h.home.z }); // finish exactly on its parking spot
  h.drive.follow(path);
}
// how full the basket looks: it fills a share for each stop on the trip
const basket = (h, extra) => Math.ceil(Math.min(1, (h.cargo.length + extra) / Math.max(1, h.route.length)) * h.loads.length);

function updateOne(h, t, dt) {
  if (h.state === 'arrive') {
    if (h.drive.step(dt)) setState(h, 'idle');
  } else if (h.state === 'fetch') {
    if (h.drive.step(dt)) { h.timer = 0; setState(h, 'load'); }
  } else if (h.state === 'load') {
    h.timer += dt;
    const { spot: s, good } = h.job, color = s.sample ? s.color : KINDS[s.kind].color;
    h.drive.turnToward(Math.atan2(s.x - h.group.position.x, s.z - h.group.position.z), dt);
    h.loadMat.color.setHex(color); h.loadMat.emissive.setHex(color);
    // a sample is one small glowing chip; a resource fills the basket block by block
    showLoad(h, s.sample ? (h.timer > LOAD_TIME * 0.6 ? 1 : 0) : basket(h, Math.min(1, h.timer / LOAD_TIME)));
    if (!s.sample) s.group.scale.setScalar(1 + Math.sin(h.timer * 9) * 0.03); // the spot jiggles while it is worked
    if (h.timer >= LOAD_TIME) {
      if (!s.sample) s.group.scale.setScalar(1);
      h.cargo.push(s.sample ? { sample: s.sample, spot: s } : { good, amount: GOODS[good].load, spot: s });
      h.job = null;
      nextStop(h);
    }
  } else if (h.state === 'carry') {
    if (h.drive.step(dt)) { h.timer = 0; setState(h, 'unload'); }
  } else if (h.state === 'unload') {
    h.timer += dt;
    h.drive.turnToward(h.home.facing, dt);
    const sampleTrip = h.cargo.some(c => c.sample);
    showLoad(h, sampleTrip ? (h.timer < UNLOAD_TIME * 0.5 ? 1 : 0) : Math.floor((1 - Math.min(1, h.timer / UNLOAD_TIME)) * basket(h, 0)));
    if (h.timer >= UNLOAD_TIME) {
      showLoad(h, 0);
      for (const c of h.cargo) {
        if (c.sample) { work.onSample && work.onSample(c.sample, h); continue; }
        c.kept = addStock(c.good, c.amount); work.onDeliver && work.onDeliver(c.good, c.amount, c.spot, h);
      }
      const cargo = h.cargo; h.cargo = []; h.route = [];
      setState(h, 'idle');
      work.onTripDone && work.onTripDone(cargo, h);
    }
  } else {
    h.drive.turnToward(h.home.facing + Math.sin(t * 0.3 + 2 + h.number) * 0.2, dt);
  }
  // body language
  const moving = h.state === 'fetch' || h.state === 'carry' || h.state === 'arrive', busy = h.state === 'load' || h.state === 'unload';
  h.body.position.y = moving ? Math.abs(Math.sin(t * 17)) * 0.008 : busy ? Math.abs(Math.sin(t * 7)) * 0.03 : Math.sin(t * 2 + h.number) * 0.008;
  h.body.rotation.x = busy ? Math.sin(t * 7) * 0.03 : 0;
  h.beacon.material.emissiveIntensity = h.state === 'idle' ? 1.0 : 1.2 + Math.sin(t * 8) * 0.8; // blinks while working
}
export function updateHauler(t, dt) { for (const h of haulers) updateOne(h, t, dt); }
