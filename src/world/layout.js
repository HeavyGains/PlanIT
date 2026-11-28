// The island's outline and the fixed positions other files need to agree on.
import * as THREE from 'three';

// Outline: a wobbly circle stretched sideways. `a` is an angle, R(a) the radius at that angle.
// The island is roughly 44 wide and 34 deep, which leaves plenty of open snow to build on.
export const RX = 1.3;
export const R = a => 17 + 1.9 * Math.sin(3 * a + 1) + 1.2 * Math.sin(5 * a + 2) + 0.75 * Math.sin(9 * a);
// Rough bounds of the island on the ground, used to size the snow surface and the grid.
export const BOUNDS = { x: 27, z: 21 };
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
  { a: -1.75, width: 2.4, drop: 8.0 },
  { a: -1.08, width: 1.8, drop: 6.5 },
  { a: -0.35, width: 2.0, drop: 7.0 },
].map(f => {
  const lip = rim(f.a), out = outwardAt(f.a);
  const pool = lip.clone().addScaledVector(out, -(1.6 + f.width * 0.5));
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

// ---------- the rover's road ----------
// An oval ring road around the starting colony. Scenery is kept off it and its tiles are never built on,
// so the rover always has a clear run.
export const ROAD = { cx: 1.2, cz: -0.3, a: 12.8, b: 8.5, wheelHalf: 0.7, halfWidth: 1.15 };
// Position on the road for an angle t (the rover drives by increasing t).
export const roadPoint = t => ({ x: ROAD.cx + Math.cos(t) * ROAD.a, z: ROAD.cz + Math.sin(t) * ROAD.b });
export const ROAD_SAMPLES = Array.from({ length: 240 }, (_, i) => roadPoint(i / 240 * Math.PI * 2));
// Distance from a ground point to the road's centre line.
export function roadDistance(x, z) {
  let best = Infinity;
  for (const p of ROAD_SAMPLES) { const d = (x - p.x) * (x - p.x) + (z - p.z) * (z - p.z); if (d < best) best = d; }
  return Math.sqrt(best);
}
// Nudge a spot (with a footprint radius) off the road, away from the road's centre. Returns [x, z].
export function offRoad(x, z, radius) {
  const need = radius + ROAD.halfWidth + 0.25;
  const inside = Math.hypot((x - ROAD.cx) / ROAD.a, (z - ROAD.cz) / ROAD.b) < 1;
  let dx = x - ROAD.cx, dz = z - ROAD.cz; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  for (let i = 0; i < 80 && roadDistance(x, z) < need; i++) { const s = inside ? -0.15 : 0.15; x += dx * s; z += dz * s; }
  return [x, z];
}
