// The hauler bot: a utility robot that does the fetching and carrying, so the buddy can stay a scout.
// Tap a found resource spot and the hauler drives there, loads its basket, and brings the load home.
// It keeps a to-do list, so several spots can be tapped one after another.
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

// ---------- the model: tracked body plus a cargo basket ----------
const bot = makeTrackedBot({ accent: botMats.trim });
export const hauler = bot.group;
const { body, add, beacon } = bot, { shell, trim, dark } = botMats;
add(new THREE.BoxGeometry(0.74, 0.04, 0.66), dark, 0, 0.69, -0.22);                            // bed floor
for (const sx of [-1, 1]) { add(new RoundedBoxGeometry(0.06, 0.26, 0.7, 2, 0.02), shell, sx * 0.37, 0.82, -0.22); add(new RoundedBoxGeometry(0.075, 0.05, 0.72, 2, 0.02), trim, sx * 0.37, 0.96, -0.22); }
add(new RoundedBoxGeometry(0.8, 0.26, 0.06, 2, 0.02), shell, 0, 0.82, -0.57); add(new RoundedBoxGeometry(0.82, 0.05, 0.075, 2, 0.02), trim, 0, 0.96, -0.57);
add(new RoundedBoxGeometry(0.8, 0.16, 0.05, 2, 0.02), shell, 0, 0.77, 0.12);
// the load: blocks that appear in the basket one by one while it loads
const loads = [], loadMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.8, roughness: 0.3, flatShading: true });
for (const [x, y, z, s] of [[-0.17, 0.8, -0.36, 0.26], [0.17, 0.8, -0.34, 0.25], [-0.15, 0.8, -0.08, 0.25], [0.16, 0.8, -0.07, 0.24], [0, 1.02, -0.22, 0.26]]) {
  const b = add(new RoundedBoxGeometry(s, s, s, 2, 0.04), loadMat, x, y, z); b.rotation.y = x * 2; b.visible = false; loads.push(b);
}
const showLoad = n => loads.forEach((b, i) => { b.visible = i < n; });

// home: on the other side of the airlock ramp from the buddy
const spot = AIRLOCK.at(13.4), side = [AIRLOCK.dir.y, -AIRLOCK.dir.x];
const HOME = { x: spot[0] - side[0] * 3.1, z: spot[1] - side[1] * 3.1, facing: AIRLOCK.angle + 0.45 };
hauler.position.set(HOME.x, 0, HOME.z); hauler.rotation.y = HOME.facing;
island.add(hauler);
block(HOME.x, HOME.z, 0.6, 'parking');
const drive = makeDriver(hauler, SPEED, bot.roll);

// ---------- its work ----------
// One trip: drive to each chosen spot in turn, load up at each, then bring everything home in one go.
// state: 'idle' | 'fetch' (driving to a spot) | 'load' | 'carry' (driving home) | 'unload'
export const MAX_STOPS = 3;
export const work = { state: 'idle', route: [], stop: 0, cargo: [], job: null, timer: 0, onChange: null, onDeliver: null, onTripDone: null };
const setState = s => { work.state = s; work.onChange && work.onChange(s); };
export const canHaul = () => work.state === 'idle';
export const haulerAt = () => ({ x: hauler.position.x, z: hauler.position.z });
export const haulerCanReach = (a, b) => !!findPath(a.x, a.z, b.x, b.z);

// Send the hauler on a trip to up to MAX_STOPS found spots. Returns false if it is busy or can't get there.
export function sendHaulerRoute(stopsToVisit) {
  const route = stopsToVisit.filter(s => s.found && goodFor(s.kind)).slice(0, MAX_STOPS);
  if (!canHaul() || !route.length) return false;
  work.route = route; work.stop = -1; work.cargo = [];
  return nextStop();
}
export const sendHauler = s => (sendHaulerRoute([s]) ? 'started' : 'unreachable');
function nextStop() {
  while (++work.stop < work.route.length) {
    const target = work.route[work.stop];
    const path = findPath(hauler.position.x, hauler.position.z, target.x, target.z);
    if (!path) continue; // can't get to this one: skip it
    work.job = { spot: target, good: goodFor(target.kind) };
    drive.follow(path); setState('fetch');
    return true;
  }
  if (!work.cargo.length) { setState('idle'); return false; }
  goHome(); setState('carry');
  return true;
}
function goHome() {
  const path = findPath(hauler.position.x, hauler.position.z, HOME.x, HOME.z) || [];
  path.push({ x: HOME.x, z: HOME.z }); // finish exactly on its parking spot
  drive.follow(path);
}
// how full the basket looks: it fills a share for each stop on the trip
const basket = extra => Math.ceil(Math.min(1, (work.cargo.length + extra) / Math.max(1, work.route.length)) * loads.length);

export function updateHauler(t, dt) {
  if (work.state === 'fetch') {
    if (drive.step(dt)) { work.timer = 0; setState('load'); }
  } else if (work.state === 'load') {
    work.timer += dt;
    const { spot: s, good } = work.job, color = KINDS[s.kind].color;
    drive.turnToward(Math.atan2(s.x - hauler.position.x, s.z - hauler.position.z), dt);
    loadMat.color.setHex(color); loadMat.emissive.setHex(color);
    showLoad(basket(Math.min(1, work.timer / LOAD_TIME)));                      // blocks drop into the basket one by one
    s.group.scale.setScalar(1 + Math.sin(work.timer * 9) * 0.03);              // the spot jiggles while it is worked
    if (work.timer >= LOAD_TIME) {
      s.group.scale.setScalar(1);
      work.cargo.push({ good, amount: GOODS[good].load, spot: s });
      work.job = null;
      nextStop();
    }
  } else if (work.state === 'carry') {
    if (drive.step(dt)) { work.timer = 0; setState('unload'); }
  } else if (work.state === 'unload') {
    work.timer += dt;
    drive.turnToward(HOME.facing, dt);
    showLoad(Math.floor((1 - Math.min(1, work.timer / UNLOAD_TIME)) * basket(0)));
    if (work.timer >= UNLOAD_TIME) {
      showLoad(0);
      for (const c of work.cargo) { addStock(c.good, c.amount); work.onDeliver && work.onDeliver(c.good, c.amount, c.spot); }
      const cargo = work.cargo; work.cargo = []; work.route = [];
      setState('idle');
      work.onTripDone && work.onTripDone(cargo);
    }
  } else {
    drive.turnToward(HOME.facing + Math.sin(t * 0.3 + 2) * 0.2, dt);
  }
  // body language
  const moving = work.state === 'fetch' || work.state === 'carry', busy = work.state === 'load' || work.state === 'unload';
  body.position.y = moving ? Math.abs(Math.sin(t * 17)) * 0.008 : busy ? Math.abs(Math.sin(t * 7)) * 0.03 : Math.sin(t * 2) * 0.008;
  body.rotation.x = busy ? Math.sin(t * 7) * 0.03 : 0;
  beacon.material.emissiveIntensity = work.state === 'idle' ? 1.0 : 1.2 + Math.sin(t * 8) * 0.8; // blinks while working
}
