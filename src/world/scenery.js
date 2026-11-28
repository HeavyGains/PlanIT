// Natural scenery on the island: ice spires, snow mounds and glow crystals.
import * as THREE from 'three';
import { rand, rr, drand, noise3 } from '../core.js';
import { island, mass, snowLump } from './island.js';
import { snowP, spireP, paint } from './materials.js';
import { block } from '../grid.js';
import { offRoad, kOf } from './layout.js';

// The island grew, so the original scenery spots are pushed outward by this much (and kept off the rover's road).
const SPREAD = 1.75;
// Move a spot outward with the island, keep it inside the rim and off the road.
function place(x, z, radius, spread = SPREAD) {
  x *= spread; z *= spread;
  const k = kOf(x, z); if (k > 0.86) { x *= 0.86 / k; z *= 0.86 / k; }
  return offRoad(x, z, radius);
}

// ice spires: deep blue at the foot, pale and frosty at the tip
function spire(x, z, h, r) {
  h *= 1.35; r *= 1.35;
  [x, z] = place(x, z, r);
  const seed = drand() * 50;
  const geo = paint(new THREE.ConeGeometry(r, h, 5, 4), (px, py, pz, c) => {
    const t = THREE.MathUtils.clamp(py / h + 0.5, 0, 1), n = noise3(px * 1.2 + seed, py * 0.8, pz * 1.2);
    const l = 0.8 + 0.36 * t + (n - 0.5) * 0.2;
    c.setRGB(l * (0.9 + 0.12 * t), l * (0.96 + 0.05 * t), l * 1.04);
  });
  const g = new THREE.Mesh(geo, spireP);
  g.position.set(x, h / 2 - 0.2, z); g.rotation.y = rand() * 6; g.rotation.z = rr(-0.08, 0.08);
  g.castShadow = true; mass.add(g);
  block(x, z, r * 0.8);
}
spire(-9.5, -4.5, 6.5, 1.6); spire(-8.2, -5.6, 4.2, 1.2); spire(-10.8, -3.2, 3.6, 1.1); spire(-7.4, -4.1, 2.6, 0.9);
spire(-5.2, -6.8, 3.2, 1.0);
spire(6.6, -6.5, 3.8, 1.1); spire(7.6, -6.0, 2.4, 0.8);

// snow mounds scattered
const mounds = [[-6, -1], [-8.5, 1.5], [4.5, -4.5], [9.5, 0.5], [7.5, 5.5], [-3.5, 6.5], [0.8, 7.2], [10.5, -3], [-10, 4.5], [3, -7]];
for (let [x, z] of mounds) {
  const r = rr(0.8, 1.5);
  [x, z] = place(x, z, r * 1.4);
  const b = new THREE.Mesh(snowLump(r, 1), snowP);
  b.position.set(x, 0, z); b.scale.set(1.4, 0.55, 1.2);
  b.castShadow = b.receiveShadow = true; mass.add(b);
  block(x, z, r * 0.9);
}

// crystals
const crystalMats = {};
function crystalMat(hex) {
  if (!crystalMats[hex]) crystalMats[hex] = new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.15, roughness: 0.15, flatShading: true, transparent: true, opacity: 0.92 });
  return crystalMats[hex];
}
export const crystalGroups = [];
export function crystals(x, z, hex, scale = 1, light = true, spread = SPREAD) {
  [x, z] = place(x, z, 0.9 * scale, spread);
  const grp = new THREE.Group();
  const n = 3 + Math.floor(rand() * 3);
  for (let i = 0; i < n; i++) {
    const h = (i === 0 ? 2.2 : rr(0.9, 1.6)) * scale, r = (i === 0 ? 0.42 : rr(0.2, 0.32)) * scale;
    const c = new THREE.Group();
    const prism = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.85, h, 6), crystalMat(hex));
    const tip = new THREE.Mesh(new THREE.ConeGeometry(r, r * 1.8, 6), crystalMat(hex));
    tip.position.y = h / 2 + r * 0.9; c.add(prism, tip);
    c.position.set(i ? rr(-0.6, 0.6) * scale : 0, h / 2 - 0.15, i ? rr(-0.6, 0.6) * scale : 0);
    c.rotation.set(i ? rr(-0.5, 0.5) : 0, rand() * 6, i ? rr(-0.5, 0.5) : 0);
    prism.castShadow = true;
    grp.add(c);
  }
  grp.position.set(x, 0, z);
  if (light) { const L = new THREE.PointLight(hex, 6 * scale, 7 * scale, 2); L.position.y = 1.2 * scale; grp.add(L); }
  grp.userData.base = rand() * 6;
  crystalGroups.push(grp);
  island.add(grp);
  block(x, z, 0.75 * scale);
}
crystals(-9.5, 1.8, 0xd86bff, 1.0);
crystals(-7.5, 5.2, 0x6be6ff, 1.2);
crystals(2.8, 7.8, 0xff6ad5, 1.3);
crystals(4.8, -6.2, 0xc48bff, 0.8, false);
crystals(-6.2, -7.0, 0xc48bff, 0.6, false);
crystals(12.0, 3.2, 0xd86bff, 0.8);
