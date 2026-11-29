// Buildings the player can place, the utility hub at the base, and the conduits that link them.
//
// A machine like the Air Maker stands on its own, but it has to reach the colony: a conduit runs from it
// along the snow to the utility hub beside the dome. Conduits lie flat, so bots drive straight over them.
// Nothing else can be built on a conduit tile.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { island } from '../world/island.js';
import { metal, darkMetal, paintedMetal, composite } from '../world/materials.js';
import { BASE } from '../world/layout.js';
import { grid, block, TILE, refreshTile } from '../grid.js';
import { stock, addStock } from './inventory.js';
import { isExplored } from './fog.js';

export const BUILDINGS = {
  airMaker: {
    name: 'Air Maker', icon: '🌬️', cost: { ice: 10, energy: 3 }, size: 2, pipe: 0x9ff5e0,
    blurb: 'Splits ice into oxygen for the colony to breathe.',
  },
  waterStation: {
    name: 'Water Station', icon: '💧', cost: { ice: 10, energy: 3 }, size: 2, pipe: 0x6fb8ff,
    blurb: 'Melts ice into clean drinking water.',
  },
};
export const canAfford = type => Object.entries(BUILDINGS[type].cost).every(([good, n]) => stock[good] >= n);

// ---------- utility hub: where every conduit ends, on the dome's east side ----------
export const HUB = { x: BASE.x + 7.7, z: BASE.z + 1.2 };
{
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  add(new RoundedBoxGeometry(1.1, 0.9, 1.1, 3, 0.1), paintedMetal, 0, 0.45, 0);
  add(new RoundedBoxGeometry(1.2, 0.12, 1.2, 2, 0.04), darkMetal, 0, 0.06, 0);
  add(new THREE.CylinderGeometry(0.2, 0.2, 1.3, 12), metal, -0.75, 0.75, -0.1).rotation.z = Math.PI / 2;      // feed pipe into the dome
  const lightMat = new THREE.MeshStandardMaterial({ color: 0x8ff3ff, emissive: 0x3fd8ff, emissiveIntensity: 1.4 });
  for (const [x, z, ry] of [[0.56, 0, 0], [0, 0.56, Math.PI / 2], [0, -0.56, Math.PI / 2]]) { // glowing sockets on three sides
    const ring = add(new THREE.TorusGeometry(0.16, 0.045, 6, 14), darkMetal, x, 0.3, z); ring.rotation.y = ry + Math.PI / 2;
    const glow = add(new THREE.CircleGeometry(0.13, 12), lightMat, x * 1.01, 0.3, z * 1.01); glow.rotation.y = ry + (x ? Math.PI / 2 : z > 0 ? 0 : Math.PI) - (x ? 0 : Math.PI / 2);
    glow.lookAt(g.position.x + x * 4, 0.3, g.position.z + z * 4);
  }
  add(new THREE.BoxGeometry(0.5, 0.1, 0.03), lightMat, 0, 0.78, 0.56);
  g.position.set(HUB.x, 0, HUB.z);
  island.add(g);
  block(HUB.x, HUB.z, 0.75, 'hub');
}

// ---------- building models (stand-ins made from simple shapes) ----------
const glowMat = hex => new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.2, roughness: 0.3 });
const spinners = []; // parts that turn once a building is running: { mesh, speed, owner }
function buildModel(type) {
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  add(new RoundedBoxGeometry(1.9, 0.14, 1.9, 2, 0.05), darkMetal, 0, 0.07, 0);                                    // foundation pad
  if (type === 'airMaker') {
    add(new THREE.CylinderGeometry(0.62, 0.7, 1.3, 20), paintedMetal, 0, 0.79, 0);                                  // main splitter tank
    add(new THREE.SphereGeometry(0.62, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), paintedMetal, 0, 1.44, 0).scale.y = 0.55;
    add(new THREE.TorusGeometry(0.66, 0.05, 6, 24), glowMat(0x9ff5e0), 0, 1.0, 0).rotation.x = Math.PI / 2;        // glowing band
    add(new THREE.CylinderGeometry(0.3, 0.3, 0.16, 16), darkMetal, 0, 1.86, 0);                                      // fan housing on top
    const fan = add(new THREE.BoxGeometry(0.52, 0.03, 0.09), composite, 0, 1.96, 0);
    const fan2 = add(new THREE.BoxGeometry(0.09, 0.03, 0.52), composite, 0, 1.96, 0);
    spinners.push({ mesh: fan, speed: 9, owner: g }, { mesh: fan2, speed: 9, owner: g });
    for (const [x, z] of [[0.68, 0.55], [0.68, -0.55]]) {                                                           // two oxygen bottles
      add(new THREE.CylinderGeometry(0.17, 0.17, 0.9, 12), composite, x, 0.6, z);
      add(new THREE.SphereGeometry(0.17, 12, 8), glowMat(0x7fe8ff), x, 1.07, z).scale.y = 0.7;
    }
    add(new RoundedBoxGeometry(0.5, 0.6, 0.4, 2, 0.05), metal, -0.62, 0.44, 0.55);                                  // control box
    add(new THREE.BoxGeometry(0.26, 0.1, 0.03), glowMat(0x7dffb0), -0.62, 0.56, 0.76);
  } else {
    add(new THREE.CylinderGeometry(0.2, 0.62, 0.7, 16, 1, true), paintedMetal, -0.35, 1.3, -0.3).material.side = THREE.DoubleSide; // ice hopper
    add(new THREE.CylinderGeometry(0.5, 0.5, 0.9, 16), metal, -0.35, 0.58, -0.3);                                   // melter
    add(new THREE.TorusGeometry(0.52, 0.045, 6, 20), glowMat(0xffa24a), -0.35, 0.45, -0.3).rotation.x = Math.PI / 2; // warm heater ring
    const tankGlass = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.32, roughness: 0.05, depthWrite: false });
    add(new THREE.CylinderGeometry(0.42, 0.42, 1.3, 18), tankGlass, 0.5, 0.82, 0.38).castShadow = false;             // clear water tank
    add(new THREE.CylinderGeometry(0.37, 0.37, 0.85, 18), glowMat(0x4aa8ff), 0.5, 0.6, 0.38).material.emissiveIntensity = 0.6; // the water inside
    add(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 18), darkMetal, 0.5, 1.5, 0.38);
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 8), metal, 0.08, 0.9, 0.04).rotation.z = Math.PI / 2.6;          // pipe from melter to tank
    add(new RoundedBoxGeometry(0.45, 0.5, 0.4, 2, 0.05), metal, -0.6, 0.39, 0.6);                                   // pump
    add(new THREE.BoxGeometry(0.24, 0.1, 0.03), glowMat(0x7dffb0), -0.6, 0.5, 0.81);
  }
  return g;
}

// ---------- conduits ----------
const tileIJ = (i, j) => grid.byKey.get(i + ',' + j) || null;
const DIR4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
// Find a run of tiles for a conduit, from beside the building's footprint to beside the hub.
// Conduits may share tiles, and prefer to (so pipes join into trunks instead of criss-crossing).
function routeConduit(footprint) {
  const inFoot = new Set(footprint.map(t => t.i + ',' + t.j));
  const usable = t => !!t && (t.walk || t.conduit) && !inFoot.has(t.i + ',' + t.j);
  const hubTile = tileIJ(Math.floor(HUB.x / TILE), Math.floor(HUB.z / TILE));
  const goals = new Set();
  for (const [di, dj] of DIR4) { const t = hubTile && tileIJ(hubTile.i + di, hubTile.j + dj); if (usable(t)) goals.add(t); }
  const starts = [];
  for (const f of footprint) for (const [di, dj] of DIR4) { const t = tileIJ(f.i + di, f.j + dj); if (usable(t) && !starts.includes(t)) starts.push(t); }
  if (!goals.size || !starts.length) return null;
  // Dijkstra over tiles, 4 directions (so conduits run in neat straight lines with square corners)
  const dist = new Map(starts.map(t => [t, 0])), came = new Map(), open = [...starts];
  let end = null;
  while (open.length) {
    let bi = 0; for (let k = 1; k < open.length; k++) if (dist.get(open[k]) < dist.get(open[bi])) bi = k;
    const cur = open.splice(bi, 1)[0];
    if (goals.has(cur)) { end = cur; break; }
    for (const [di, dj] of DIR4) {
      const nb = tileIJ(cur.i + di, cur.j + dj);
      if (!usable(nb)) continue;
      const turn = came.has(cur) && (came.get(cur).i - cur.i !== cur.i - nb.i || came.get(cur).j - cur.j !== cur.j - nb.j) ? 0.15 : 0; // slightly prefer straight runs
      const d = dist.get(cur) + (nb.conduit ? 0.35 : 1) + turn;
      if (d < (dist.get(nb) ?? Infinity)) { dist.set(nb, d); came.set(nb, cur); if (!open.includes(nb)) open.push(nb); }
    }
  }
  if (!end) return null;
  const run = [];
  for (let t = end; t; t = came.get(t)) run.unshift(t);
  return run;
}
// A conduit is drawn as a low casing with a glowing line along the top. Segments are revealed one by one as it is laid.
const casingMat = new THREE.MeshStandardMaterial({ color: 0x5a6184, roughness: 0.6, metalness: 0.35 });
const conduitGlows = [];
function conduitMesh(run, footprintCentre, color) {
  const g = new THREE.Group(), glow = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.0 });
  conduitGlows.push(glow);
  const pts = [{ x: footprintCentre.x, z: footprintCentre.z }, ...run.map(t => ({ x: t.x, z: t.z })), { x: HUB.x, z: HUB.z }];
  const segs = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], len = Math.hypot(b.x - a.x, b.z - a.z), seg = new THREE.Group();
    const casing = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, len + 0.34), casingMat); casing.position.y = 0.05; casing.receiveShadow = true;
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, len + 0.1), glow); line.position.y = 0.09;
    seg.add(casing, line);
    seg.position.set((a.x + b.x) / 2, 0, (a.z + b.z) / 2); seg.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
    seg.visible = false; g.add(seg); segs.push(seg);
  }
  island.add(g);
  return { group: g, segs };
}

// ---------- placing ----------
export const placed = []; // { type, x, z, group, conduit, state: 'planned' | 'building' | 'laying' | 'done', progress }

// The tiles a building of this type would cover if its corner tile is `tile`.
function footprintAt(type, tile) {
  const n = BUILDINGS[type].size, tiles = [];
  for (let dj = 0; dj < n; dj++) for (let di = 0; di < n; di++) tiles.push(tileIJ(tile.i + di, tile.j + dj));
  return tiles;
}
export function footprintCentre(type, tile) { const n = BUILDINGS[type].size * TILE; return { x: tile.i * TILE + n / 2, z: tile.j * TILE + n / 2 }; }

// Can this building go here? Returns { ok, why, footprint, run }.
export function checkPlace(type, tile) {
  if (!tile) return { ok: false, why: 'Point at the snow.' };
  const footprint = footprintAt(type, tile);
  if (footprint.some(t => !t || !t.open)) return { ok: false, why: 'That ground is taken. Pick open snow.' };
  const c = footprintCentre(type, tile);
  if (!isExplored(c.x, c.z)) return { ok: false, why: 'Scout that ground first. You can only build where the fog has cleared.' };
  const run = routeConduit(footprint);
  if (!run) return { ok: false, why: 'A conduit cannot reach the base from there.' };
  return { ok: true, footprint, run };
}

// Place it: pay, reserve the ground, and hand the site to the builder bot. Returns the new site or null.
export function place(type, tile) {
  const check = checkPlace(type, tile);
  if (!check.ok || !canAfford(type)) return null;
  for (const [good, n] of Object.entries(BUILDINGS[type].cost)) addStock(good, -n);
  const c = footprintCentre(type, tile);
  for (const t of check.footprint) { t.open = false; t.walk = false; refreshTile(t); }
  for (const t of check.run) { t.open = false; t.conduit = true; refreshTile(t); }  // still fine to drive over
  const group = buildModel(type);
  group.position.set(c.x, 0, c.z); group.scale.set(1, 0.02, 1); group.visible = false;
  island.add(group);
  const site = { type, x: c.x, z: c.z, group, conduit: conduitMesh(check.run, c, BUILDINGS[type].pipe), state: 'planned', progress: 0, run: check.run };
  placed.push(site);
  return site;
}

export function updateBuildings(t, dt) {
  for (const s of spinners) if (placed.some(p => p.group === s.owner && p.state === 'done')) s.mesh.rotation.y += s.speed * dt;
  for (const g of conduitGlows) g.emissiveIntensity = 0.85 + 0.35 * Math.sin(t * 3);
}
