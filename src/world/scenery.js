// Natural scenery on the island: ice spires, snow mounds and glow crystals, scattered across the open snow.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRand, drand, noise2, noise3 } from '../core.js';
import { island, mass, snowLump, Batch } from './island.js';
import { snowP, spireP, paint } from './materials.js';
import { block } from '../grid.js';
import { kOf, onRoad, waterDistance, BASE, BOUNDS, CAVE } from './layout.js';

// Scenery has its own random stream, so changing it never moves anything else.
const srand = makeRand(4242), sr = (a, b) => a + srand() * (b - a);
const taken = []; // { x, z, r } of scenery already placed, so things don't overlap

// Is this spot free? Must be on the island, off the road, away from water, the colony and other scenery.
function free(x, z, r, { rimMax = 0.9, baseClear = BASE.clearRadius } = {}) {
  if (kOf(x, z) > rimMax) return false;
  if (onRoad(x, z, r)) return false;
  if (waterDistance(x, z) < r + 1.5) return false;
  if (Math.hypot(x - BASE.x, z - BASE.z) < baseClear + r) return false;
  if (Math.hypot(x - CAVE.x, z - CAVE.z) < 8 + r) return false;
  return !taken.some(t => Math.hypot(x - t.x, z - t.z) < t.r + r + 0.6);
}
// Try random spots until one is free. `pick` returns a candidate [x, z].
export const claimSpot = (r, pick, opts) => findSpot(r, pick, opts, 600); // other files (resource spots) reserve ground the same way
function findSpot(r, pick, opts, tries = 60) {
  for (let i = 0; i < tries; i++) { const [x, z] = pick(); if (free(x, z, r, opts)) { taken.push({ x, z, r }); return [x, z]; } }
  return null;
}
const anywhere = () => [sr(-BOUNDS.x, BOUNDS.x), sr(-BOUNDS.z, BOUNDS.z)];

// ---------- ice spires: deep blue at the foot, pale and frosty at the tip ----------
// They grow in clusters, mostly toward the back and sides of the island, like small mountain ranges.
export const spireSpots = []; // every ice spire: { x, z, r, h } (samples can be taken from them)
{
  const batch = new Batch();
  const spire = (x, z, h, r) => {
    const seed = drand() * 50;
    const geo = paint(new THREE.ConeGeometry(r, h, 5, 4), (px, py, pz, c) => {
      const t = THREE.MathUtils.clamp(py / h + 0.5, 0, 1), n = noise3(px * 0.9 + seed, py * 0.6, pz * 0.9);
      const l = 0.8 + 0.36 * t + (n - 0.5) * 0.2;
      c.setRGB(l * (0.9 + 0.12 * t), l * (0.96 + 0.05 * t), l * 1.04);
    });
    batch.add(geo, new THREE.Vector3(x, h / 2 - 0.2, z), new THREE.Euler(0, srand() * 6, sr(-0.08, 0.08)));
    block(x, z, r * 0.85);
    spireSpots.push({ x, z, r, h });
  };
  for (let c = 0; c < 16; c++) {
    const big = sr(5, 11);
    const spot = findSpot(big * 0.45, () => { const [x, z] = anywhere(); return [x, z - (srand() < 0.6 ? 6 : 0)]; }, { rimMax: 0.86 });
    if (!spot) continue;
    spire(spot[0], spot[1], big, big * 0.24);
    const n = 2 + Math.floor(srand() * 4);
    for (let i = 0; i < n; i++) { // smaller companions around the tall one
      const h = big * sr(0.3, 0.7), r = h * 0.26, a = srand() * 6.28, d = big * 0.24 + r + sr(0.1, 1.2);
      const x = spot[0] + Math.cos(a) * d, z = spot[1] + Math.sin(a) * d;
      if (kOf(x, z) > 0.9 || onRoad(x, z, r) || waterDistance(x, z) < r + 1) continue;
      taken.push({ x, z, r });
      spire(x, z, h, r);
    }
  }
  batch.build(spireP, mass, { cast: true });
}

// ---------- snow mounds: low drifts that break up the flat ground ----------
{
  const batch = new Batch();
  for (let i = 0; i < 70; i++) {
    const r = sr(0.8, 2.2);
    const spot = findSpot(r * 1.3, anywhere);
    if (!spot) continue;
    batch.add(snowLump(r, 1), new THREE.Vector3(spot[0], 0, spot[1]), new THREE.Euler(0, srand() * 6, 0), new THREE.Vector3(1.4, sr(0.4, 0.6), 1.2));
    block(spot[0], spot[1], r * 1.1);
  }
  batch.build(snowP, mass, { cast: true, receive: true });
}

// ---------- glow crystals ----------
const crystalMats = {};
function crystalMat(hex) {
  if (!crystalMats[hex]) crystalMats[hex] = new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.15, roughness: 0.15, flatShading: true, transparent: true, opacity: 0.92 });
  return crystalMats[hex];
}
export const crystalGroups = [];
// One cluster: a tall crystal with a few leaning companions, glued into a single mesh.
export function crystals(x, z, hex, scale = 1, light = true) {
  const parts = [];
  const n = 3 + Math.floor(srand() * 3);
  for (let i = 0; i < n; i++) {
    const h = (i === 0 ? 2.2 : sr(0.9, 1.6)) * scale, r = (i === 0 ? 0.42 : sr(0.2, 0.32)) * scale;
    const prism = new THREE.CylinderGeometry(r, r * 0.85, h, 6);
    const tip = new THREE.ConeGeometry(r, r * 1.8, 6); tip.translate(0, h / 2 + r * 0.9, 0);
    const one = mergeGeometries([prism.toNonIndexed(), tip.toNonIndexed()]);
    one.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(i ? sr(-0.6, 0.6) * scale : 0, h / 2 - 0.15, i ? sr(-0.6, 0.6) * scale : 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(i ? sr(-0.5, 0.5) : 0, srand() * 6, i ? sr(-0.5, 0.5) : 0)),
      new THREE.Vector3(1, 1, 1)));
    parts.push(one);
  }
  const grp = new THREE.Mesh(mergeGeometries(parts), crystalMat(hex));
  grp.castShadow = true;
  grp.position.set(x, 0, z);
  if (light) { const L = new THREE.PointLight(hex, 6 * scale, 7 * scale, 2); L.position.y = 1.2 * scale; grp.add(L); }
  grp.userData.base = srand() * 6; grp.userData.size = scale;
  crystalGroups.push(grp);
  island.add(grp);
  block(x, z, 0.75 * scale);
}
// four kinds of crystal, each its own clear colour (see MINERALS in game/journal.js)
export const CRYSTAL_HEX = { violet: 0x9b5cff, sky: 0x5fd8ff, rose: 0xff5c9a, jade: 0x45f5b0 };
const COLORS = [CRYSTAL_HEX.violet, CRYSTAL_HEX.sky, CRYSTAL_HEX.rose, CRYSTAL_HEX.jade];
// A few lit clusters close to the colony (real lights are costly, so only these four cast light)...
for (const [dx, dz, hex, s] of [[-14, 9, CRYSTAL_HEX.violet, 1.3], [-8, 9.5, CRYSTAL_HEX.sky, 1.5], [12, 9.5, CRYSTAL_HEX.rose, 1.6], [21, 4, CRYSTAL_HEX.violet, 1.2]]) {
  const x = BASE.x + dx, z = BASE.z + dz;
  taken.push({ x, z, r: s });
  crystals(x, z, hex, s, true);
}
// ...and many unlit ones glowing on their own across the island. They gather in crystal fields.
for (let i = 0; i < 34; i++) {
  const s = sr(0.6, 1.5);
  const spot = findSpot(s, () => { // prefer places where the "crystal field" noise is high
    for (let k = 0; k < 8; k++) { const [x, z] = anywhere(); if (noise2(x * 0.07 + 40, z * 0.07) > 0.6) return [x, z]; }
    return anywhere();
  }, { baseClear: 27 });
  if (spot) crystals(spot[0], spot[1], COLORS[Math.floor(srand() * COLORS.length)], s, false);
}
