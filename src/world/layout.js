// The island's outline and the fixed positions other files need to agree on.
import * as THREE from 'three';

// Outline: a wobbly circle stretched sideways. `a` is an angle, R(a) the radius at that angle.
export const RX = 1.3;
export const R = a => 10 + 1.1 * Math.sin(3 * a + 1) + 0.7 * Math.sin(5 * a + 2) + 0.45 * Math.sin(9 * a);
// Point on the outline (k = 1) or a fraction k of the way out from the middle.
export const rim = (a, k = 1, y = 0) => new THREE.Vector3(Math.cos(a) * R(a) * k * RX, y, -Math.sin(a) * R(a) * k);
// How far out a ground point is: 0 = middle, 1 = on the outline.
export const angleOf = (x, z) => Math.atan2(-z, x / RX);
export const kOf = (x, z) => Math.hypot(x / RX, z) / R(angleOf(x, z));
// Unit direction pointing straight out from the outline at angle a (flat, y = 0).
export function outwardAt(a) {
  const t = rim(a + 0.01).sub(rim(a - 0.01));
  const n = new THREE.Vector3(t.z, 0, -t.x).normalize();
  if (n.dot(rim(a)) < 0) n.negate();
  return n;
}
// Smallest difference between two angles.
export const angleGap = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

// The snow surface is y = 0. The island's ice mass hangs below it.
// Meltwater falls: angle on the rim, width, and how far the water drops.
export const FALLS = [
  { a: -1.75, width: 2.2, drop: 7.5 },
  { a: -1.08, width: 1.6, drop: 6.0 },
  { a: -0.35, width: 1.8, drop: 6.5 },
].map(f => {
  const lip = rim(f.a), out = outwardAt(f.a);
  const pool = lip.clone().addScaledVector(out, -(1.4 + f.width * 0.5));
  return { ...f, lip, out, pool, poolR: 0.42 * f.width + 0.25 };
});
// Distance from a ground point to the nearest pool or stream (for wet-ice tint and the grid).
export function waterDistance(x, z) {
  let best = Infinity;
  for (const f of FALLS) {
    best = Math.min(best, Math.hypot(x - f.pool.x, z - f.pool.z) - f.poolR);
    // stream: segment pool -> lip
    const dx = f.lip.x - f.pool.x, dz = f.lip.z - f.pool.z, len2 = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((x - f.pool.x) * dx + (z - f.pool.z) * dz) / len2));
    best = Math.min(best, Math.hypot(x - (f.pool.x + dx * t), z - (f.pool.z + dz * t)) - f.width * 0.3);
  }
  return best;
}

// The rover drives this oval loop.
export const ROVER_PATH = { cx: -1.2, cz: 0.8, a: 6.2, b: 5.0, wheelHalf: 0.7 };
// Rough distance from a ground point to the rover's centre line.
export function roverPathDistance(x, z) {
  const p = ROVER_PATH, q = Math.hypot((x - p.cx) / p.a, (z - p.cz) / p.b);
  return Math.abs(q - 1) * (p.a + p.b) / 2;
}
