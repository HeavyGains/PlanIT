// Colonists going to work. When a colonist is given a job, they step out of the airlock and walk to their building.
// At the greenhouse they go up the ramp, through the sliding door, and work inside between the beds.
// At a machine they stand on the snow beside it. When their job ends they walk home and go back in through the airlock.
// The Canteen is joined to the dome by corridors, so its cook never goes outside: they come down the stairs from the dome,
// out through the corridor doorway, along the corridors and in through the Canteen's sliding door to the stove.
// Walkers in the corridors carry their own floor height (the corridor floor, the Canteen's floor, the dome stairs).
import * as THREE from 'three';
import { island } from './island.js';
import { AIRLOCK, colonistModel } from './colony.js';
import { BUILDINGS, GH, canteenRoute, placed } from '../game/buildings.js';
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
// A point given in the greenhouse's own frame (door end at local +x), turned the way the greenhouse was turned.
const ghTurn = gh => (gh.rot || 0) * Math.PI / 2;
const ghPt = (gh, lx, lz) => { const a = ghTurn(gh), c = Math.cos(a), s = Math.sin(a); return { x: gh.x + lx * c + lz * s, z: gh.z - lx * s + lz * c }; };
function workSpot(site) {
  if (site.type === 'canteen') {
    const cr = canteenRoute(site);
    if (!cr) return null;
    return { indoor: true, route: cr.route, approach: cr.route[cr.route.length - 1], last: [], facing: cr.facing, door: cr.door, tile: null, gh: null };
  }
  if (site.type === 'greenhouse') {
    // up the ramp, through the door, and in to the middle of the walkway, facing a bed
    return {
      approach: ghPt(site, GH_L / 2 + 0.14 + GH.ramp, 0),  // the foot of the ramp, between the two porch tiles
      last: [ghPt(site, GH_L / 2 - 0.3, 0), ghPt(site, 0.1, -0.05)],
      facing: Math.PI + ghTurn(site),  // toward the bed on the local -z side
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

// The way back along the corridor points a walker has come by, to the dome's stairs.
const backInside = f => [...f.trail].reverse().map(p => (p.jump ? { ...p, jump: false } : p)); // (walked, not jumped: it is a real step)
const posOf = f => ({ x: f.g.position.x, z: f.g.position.z });
// Walk to the building (from the airlock, or from where they are now). Returns false if there is no way there.
export function sendToWork(colonist, site) {
  const stand = workSpot(site);
  if (!stand) return false;
  let f = figures.get(colonist), path;
  if (stand.indoor) {
    if (!f) path = stand.route.slice(1);
    else if (f.inside) path = [...backInside(f), ...stand.route.slice(1)];
    else { // outside: walk back in through the airlock, then go down to the corridors from inside the dome
      const lead = exitSteps(f), from = lead.length ? lead[lead.length - 1] : posOf(f), door = DOORSTEP();
      const way = findPath(from.x, from.z, door.x, door.z);
      if (!way) return false;
      path = [...lead, ...way, door, INSIDE(), { ...stand.route[0], jump: true }, ...stand.route.slice(1)];
    }
  } else {
    const lead = !f ? [DOORSTEP()] : f.inside ? [...backInside(f), { ...INSIDE(), jump: true, out: true }, DOORSTEP()] : exitSteps(f);
    const from = lead.length ? lead[lead.length - 1] : posOf(f);
    const way = findPath(from.x, from.z, stand.approach.x, stand.approach.z);
    if (!way) return false;
    path = [...lead, ...way, stand.approach, ...stand.last];
  }
  if (f) hold(f, false);
  else {
    f = { g: makeFigure(), held: null, trail: [], inside: false, y: 0 }; figures.set(colonist, f);
    if (stand.indoor) { const p = stand.route[0]; f.g.position.set(p.x, p.y, p.z); f.y = p.y; f.inside = true; f.trail = [p]; }
    else { f.g.position.set(INSIDE().x, 0, INSIDE().z); f.g.rotation.y = AIRLOCK.angle; }
  }
  if (f.site && f.site !== site) f.site.worker = null;
  f.site = site; f.stand = stand; f.state = 'out'; f.seg = 0; f.fromSeg = -1; f.ghPrev = f.gh || null; f.gh = stand.gh;
  if (stand.door) f.doorOf = { site, door: stand.door };
  f.path = path;
  return true;
}
// Walk back to the airlock and go inside.
export function sendHome(colonist) {
  const f = figures.get(colonist);
  if (!f) return;
  hold(f, false);
  if (f.site) f.site.worker = null;
  if (f.inside) f.path = backInside(f); // back along the corridors and up the stairs into the dome
  else {
    const lead = exitSteps(f), from = lead.length ? lead[lead.length - 1] : posOf(f);
    const door = DOORSTEP(), way = findPath(from.x, from.z, door.x, door.z) || [];
    f.path = [...lead, ...way, door, INSIDE()];
  }
  f.seg = 0; f.fromSeg = -1; f.state = 'home'; f.site = null;
}
// Put a worker straight at their place (when a saved colony loads).
export function standAtWork(colonist, site) {
  const stand = workSpot(site);
  if (!stand) return false;
  const f = figures.get(colonist) || { g: makeFigure(), held: null, trail: [], inside: false, y: 0 };
  figures.set(colonist, f);
  const at = stand.last.length ? stand.last[stand.last.length - 1] : stand.approach;
  f.g.position.set(at.x, 0, at.z); f.g.rotation.y = stand.facing;
  if (stand.indoor) { f.inside = true; f.trail = [...stand.route]; f.y = at.y; f.doorOf = { site, door: stand.door }; }
  f.site = site; f.stand = stand; f.state = 'work'; f.path = []; f.seg = 0; f.gh = stand.gh;
  site.worker = colonist; hold(f, true);
  return true;
}
export const workerFigures = figures; // (for testing from the browser console)

// The ground height under a walker: the greenhouse floor is a step up, reached by its ramp.
function groundY(x, z, gh) {
  if (!gh) return 0;
  const a = ghTurn(gh), wx = x - gh.x, wz = z - gh.z;
  const dx = wx * Math.cos(a) - wz * Math.sin(a), dz = wx * Math.sin(a) + wz * Math.cos(a); // in the greenhouse's own frame
  if (Math.abs(dz) > 1.45 || dx < -GH_L / 2) return 0;
  const sill = GH_L / 2 + 0.14, foot = sill + GH.ramp;
  if (dx <= sill) return GH.floor;
  if (dx >= foot) return 0;
  return GH.floor * (foot - dx) / GH.ramp;
}

// A walker reaches a point: keep track of the corridor points behind them (so they can find their way back),
// and of whether they are in the corridors or outside.
function arrive(f, p) {
  if (p.y != null) f.y = p.y;
  if (p.out) { f.inside = false; f.trail = []; return; }
  if (!p.inside) return;
  if (p.jump) f.trail = [];
  f.inside = true;
  const k = f.trail.indexOf(p);
  if (k >= 0) f.trail.length = k + 1; else f.trail.push(p);
}

export function updateWorkers(t, dt) {
  // greenhouse doors slide open while someone is walking near them
  const open = new Set(), houses = new Set();
  for (const f of figures.values()) for (const gh of [f.gh, f.ghPrev]) {
    if (!gh) continue;
    houses.add(gh);
    if (f.state !== 'work') { const d = ghPt(gh, GH_L / 2 + 0.1, 0); if (Math.hypot(f.g.position.x - d.x, f.g.position.z - d.z) < 1.7) open.add(gh); }
  }
  for (const gh of houses) gh.doorOpen = open.has(gh) ? 1 : 0;
  // the Canteen's door slides open while someone walks through it
  const near = new Set();
  for (const f of figures.values()) if (f.doorOf && f.state !== 'work' && Math.hypot(f.g.position.x - f.doorOf.door.x, f.g.position.z - f.doorOf.door.z) < 1.3) near.add(f.doorOf.site);
  for (const p of placed) if (p.type === 'canteen') p.doorOpen = near.has(p) ? 1 : 0;

  for (const [colonist, f] of figures) {
    const moving = f.state !== 'work';
    if (moving) {
      let step = SPEED * dt;
      while (step > 0 && f.seg < f.path.length) {
        const p = f.path[f.seg];
        if (p.jump) { f.g.position.x = p.x; f.g.position.z = p.z; arrive(f, p); f.seg++; continue; } // (out of sight: inside the dome)
        if (f.fromSeg !== f.seg) { f.fromSeg = f.seg; f.from = { x: f.g.position.x, z: f.g.position.z, y: f.y }; }
        const dx = p.x - f.g.position.x, dz = p.z - f.g.position.z, d = Math.hypot(dx, dz);
        if (d <= step) { f.g.position.x = p.x; f.g.position.z = p.z; step -= d; arrive(f, p); f.seg++; continue; }
        f.g.position.x += dx / d * step; f.g.position.z += dz / d * step;
        if (p.y != null) { const len = Math.hypot(p.x - f.from.x, p.z - f.from.z) || 1, k = 1 - (d - step) / len; f.y = f.from.y + (p.y - f.from.y) * Math.min(1, Math.max(0, k)); }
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
    const floor = f.inside ? f.y : Math.max(groundY(x, z, f.gh), groundY(x, z, f.ghPrev));
    f.g.position.y = floor + (moving ? Math.abs(Math.sin(t * 9)) * 0.06 : 0);
    f.g.rotation.z = moving ? Math.sin(t * 9) * 0.06 : Math.sin(t * 1.5 + x) * 0.03;
  }
}
