// Colonists going to work. When a colonist is given a job, they step out of the airlock and walk to their building.
// At the greenhouse they go up the ramp, through the sliding door, and work inside between the beds.
// At a machine they stand on the snow beside it. When their job ends they walk home and go back in through the airlock.
import * as THREE from 'three';
import { island } from './island.js';
import { AIRLOCK, colonistModel } from './colony.js';
import { BUILDINGS, GH } from '../game/buildings.js';
import { findPath, nearestWalkable } from '../game/pathfind.js';
import { grid } from '../grid.js';

const SPEED = 1.6;                      // walking speed, metres per second
const GH_L = 3.6;                       // greenhouse length (its door end is at +x)
const holder = new THREE.Group(); island.add(holder);
const figures = new Map();              // colonist -> { g, state: 'out' | 'work' | 'home', path, seg, site, stand, held }
const tileIJ = (i, j) => grid.byKey.get(i + ',' + j) || null;
const pt = a => ({ x: a[0], z: a[1] });
const INSIDE = () => pt(AIRLOCK.at(10.2)), DOORSTEP = () => pt(AIRLOCK.at(11.4));

// Where a worker stands at this building, and the waypoints that take them the last few steps there.
function workSpot(site) {
  if (site.type === 'greenhouse') {
    // up the ramp, through the door, and in to the middle of the walkway, facing a bed
    return {
      approach: { x: site.x + GH_L / 2 + 0.14 + GH.ramp, z: site.z },  // the foot of the ramp, between the two porch tiles
      last: [{ x: site.x + GH_L / 2 - 0.3, z: site.z }, { x: site.x + 0.1, z: site.z - 0.05 }],
      facing: Math.PI,  // toward the bed on the -z side
      tile: null, gh: site,
    };
  }
  // a machine: the free tile beside it that is nearest the airlock
  const n = BUILDINGS[site.type].size, door = AIRLOCK.at(12.6);
  let best = null, bestD = Infinity;
  for (let k = -1; k <= n; k++) for (const [di, dj] of [[k, -1], [k, n], [-1, k], [n, k]]) {
    const t = tileIJ(site.tile.i + di, site.tile.j + dj);
    if (!t || !t.walk) continue;
    const d = Math.hypot(t.x - door[0], t.z - door[1]) + (t.conduit ? 1000 : 0); // rather plain snow than on top of a conduit
    if (d < bestD) { bestD = d; best = t; }
  }
  if (!best) best = nearestWalkable(site.x, site.z, 4);
  if (!best) return null;
  return { approach: { x: best.x, z: best.z }, last: [], facing: Math.atan2(site.x - best.x, site.z - best.z), tile: best, gh: null };
}

function makeFigure() {
  const g = new THREE.Group();
  colonistModel.then(model => g.add(model.clone()));
  holder.add(g);
  return g;
}
// A worker standing beside a machine keeps bots from driving through them.
function hold(f, on) {
  const t = f.stand && f.stand.tile;
  if (!t) return;
  if (on && f.held == null) { f.held = t.walk; t.walk = false; }
  if (!on && f.held != null) { t.walk = f.held; f.held = null; }
}
// The steps out of wherever a worker is now (out of the greenhouse, if they are in it), ending on open snow.
function exitSteps(f) {
  if (!f.stand || !f.stand.last.length || f.state !== 'work') return [];
  return [...f.stand.last].reverse().slice(1).concat([f.stand.approach]);
}

// Walk to the building (from the airlock, or from where they are now). Returns false if there is no way there.
export function sendToWork(colonist, site) {
  const stand = workSpot(site);
  if (!stand) return false;
  let f = figures.get(colonist);
  const lead = f ? exitSteps(f) : [DOORSTEP()];
  const from = lead.length ? lead[lead.length - 1] : { x: f.g.position.x, z: f.g.position.z };
  const way = findPath(from.x, from.z, stand.approach.x, stand.approach.z);
  if (!way) return false;
  if (f) hold(f, false);
  else {
    f = { g: makeFigure(), held: null }; figures.set(colonist, f);
    f.g.position.set(INSIDE().x, 0, INSIDE().z); f.g.rotation.y = AIRLOCK.angle;
  }
  if (f.site && f.site !== site) f.site.worker = null;
  f.site = site; f.stand = stand; f.state = 'out'; f.seg = 0; f.ghPrev = f.gh || null; f.gh = stand.gh;
  f.path = [...lead, ...way, stand.approach, ...stand.last];
  return true;
}
// Walk back to the airlock and go inside.
export function sendHome(colonist) {
  const f = figures.get(colonist);
  if (!f) return;
  hold(f, false);
  if (f.site) f.site.worker = null;
  const lead = exitSteps(f), from = lead.length ? lead[lead.length - 1] : { x: f.g.position.x, z: f.g.position.z };
  const door = DOORSTEP(), way = findPath(from.x, from.z, door.x, door.z) || [];
  f.path = [...lead, ...way, door, INSIDE()];
  f.seg = 0; f.state = 'home'; f.site = null;
}
// Put a worker straight at their place (when a saved colony loads).
export function standAtWork(colonist, site) {
  const stand = workSpot(site);
  if (!stand) return false;
  const f = figures.get(colonist) || { g: makeFigure(), held: null };
  figures.set(colonist, f);
  const at = stand.last.length ? stand.last[stand.last.length - 1] : stand.approach;
  f.g.position.set(at.x, 0, at.z); f.g.rotation.y = stand.facing;
  f.site = site; f.stand = stand; f.state = 'work'; f.path = []; f.seg = 0; f.gh = stand.gh;
  site.worker = colonist; hold(f, true);
  return true;
}
export const workerFigures = figures; // (for testing from the browser console)

// The ground height under a walker: the greenhouse floor is a step up, reached by its ramp.
function groundY(x, z, gh) {
  if (!gh) return 0;
  const dx = x - gh.x;
  if (Math.abs(z - gh.z) > 1.45 || dx < -GH_L / 2) return 0;
  const sill = GH_L / 2 + 0.14, foot = sill + GH.ramp;
  if (dx <= sill) return GH.floor;
  if (dx >= foot) return 0;
  return GH.floor * (foot - dx) / GH.ramp;
}

export function updateWorkers(t, dt) {
  // greenhouse doors slide open while someone is walking near them
  const open = new Set(), houses = new Set();
  for (const f of figures.values()) for (const gh of [f.gh, f.ghPrev]) {
    if (!gh) continue;
    houses.add(gh);
    if (f.state !== 'work' && Math.hypot(f.g.position.x - (gh.x + GH_L / 2 + 0.1), f.g.position.z - gh.z) < 1.7) open.add(gh);
  }
  for (const gh of houses) gh.doorOpen = open.has(gh) ? 1 : 0;

  for (const [colonist, f] of figures) {
    const moving = f.state !== 'work';
    if (moving) {
      let step = SPEED * dt;
      while (step > 0 && f.seg < f.path.length) {
        const p = f.path[f.seg], dx = p.x - f.g.position.x, dz = p.z - f.g.position.z, d = Math.hypot(dx, dz);
        if (d <= step) { f.g.position.x = p.x; f.g.position.z = p.z; step -= d; f.seg++; continue; }
        f.g.position.x += dx / d * step; f.g.position.z += dz / d * step;
        const want = Math.atan2(dx, dz), diff = Math.atan2(Math.sin(want - f.g.rotation.y), Math.cos(want - f.g.rotation.y));
        f.g.rotation.y += diff * Math.min(1, dt * 8);
        step = 0;
      }
      if (f.seg >= f.path.length) {
        if (f.state === 'out') { f.state = 'work'; f.site.worker = colonist; f.ghPrev = null; hold(f, true); }
        else if (f.state === 'home') {
          for (const gh of [f.gh, f.ghPrev]) if (gh) gh.doorOpen = 0;
          holder.remove(f.g); figures.delete(colonist); continue;
        }
      }
    } else { // at work: turn to face the job, and sway a little
      const diff = Math.atan2(Math.sin(f.stand.facing - f.g.rotation.y), Math.cos(f.stand.facing - f.g.rotation.y));
      f.g.rotation.y += diff * Math.min(1, dt * 4);
    }
    const x = f.g.position.x, z = f.g.position.z;
    f.g.position.y = Math.max(groundY(x, z, f.gh), groundY(x, z, f.ghPrev)) + (moving ? Math.abs(Math.sin(t * 9)) * 0.06 : 0);
    f.g.rotation.z = moving ? Math.sin(t * 9) * 0.06 : Math.sin(t * 1.5 + x) * 0.03;
  }
}
