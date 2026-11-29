// The island's outline and the fixed positions other files need to agree on.
// Scale: 1 unit is about 1 metre. An astronaut is about 1.2 tall; the rover is 2.5 long.
import * as THREE from 'three';

// Outline: a wobbly circle stretched sideways. `a` is an angle, R(a) the radius at that angle.
// The island is roughly 100 wide and 78 deep: far too big to walk, which is what the rover is for.
export const RX = 1.3;
export const R = a => 39 + 4.4 * Math.sin(3 * a + 1) + 2.8 * Math.sin(5 * a + 2) + 1.7 * Math.sin(9 * a);
// Rough bounds of the island on the ground, used to size the snow surface and the grid.
export const BOUNDS = { x: 62, z: 48 };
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

// Where the starting colony sits (the dome's centre) and how much ground around it is kept clear of scenery.
export const BASE = { x: -3, z: -2, clearRadius: 23 };
// The ice cave sits near the eastern rim.
export const CAVE = rim(-0.15, 0.84);

// The snow surface is y = 0. The island's ice mass hangs below it.
// Meltwater falls: angle on the rim, width, and how far the water drops.
export const FALLS = [
  { a: -1.75, width: 3.2, drop: 12 },
  { a: -1.08, width: 2.4, drop: 10 },
  { a: -0.35, width: 2.8, drop: 11 },
  { a: 0.75, width: 2.6, drop: 11 },
  { a: 2.45, width: 3.0, drop: 12 },
  { a: -2.75, width: 2.4, drop: 10 },
].map(f => {
  const lip = rim(f.a), out = outwardAt(f.a);
  const pool = lip.clone().addScaledVector(out, -(2.2 + f.width * 0.5));
  return { ...f, lip, out, pool, poolR: 0.42 * f.width + 0.25 };
});
// Distance from a ground point to the nearest pool or stream (for wet-ice tint and the grid).
export function waterDistance(x, z) {
  let best = Infinity;
  for (const f of FALLS) {
    if (Math.abs(x - f.pool.x) > 12 || Math.abs(z - f.pool.z) > 12) continue;
    best = Math.min(best, Math.hypot(x - f.pool.x, z - f.pool.z) - f.poolR);
    // stream: segment pool -> lip
    const dx = f.lip.x - f.pool.x, dz = f.lip.z - f.pool.z, len2 = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((x - f.pool.x) * dx + (z - f.pool.z) * dz) / len2));
    best = Math.min(best, Math.hypot(x - (f.pool.x + dx * t), z - (f.pool.z + dz * t)) - f.width * 0.3);
  }
  return best;
}

// ---------- a lane kept clear for a future road ----------
// The rover is off the map for now (it returns when there are other islands to drive to), so no road is drawn.
// Scenery still stays off this loop, which keeps a natural open lane around the colony for later.
// A long loop that passes the colony's front door and then tours the whole island.
// Scenery is kept off it and its tiles are never built on, so the rover always has a clear run.
export const ROAD = { wheelHalf: 0.7, halfWidth: 1.25 };
const WAYPOINTS = [[2, 11], [22, 13], [39, 7], [42, -11], [24, -24], [2, -19], [-20, -26], [-41, -11], [-38, 10], [-18, 17]]
  .map(([x, z]) => { const k = kOf(x, z), f = k > 0.72 ? 0.72 / k : 1; return new THREE.Vector3(x * f, 0, z * f); }); // keep well inside the rim
const roadCurve = new THREE.CatmullRomCurve3(WAYPOINTS, true, 'centripetal');
export const ROAD_LENGTH = roadCurve.getLength();
// Position and heading on the road. u runs 0..1 around the loop (it wraps).
export function roadAt(u) {
  u = ((u % 1) + 1) % 1;
  const p = roadCurve.getPointAt(u), t = roadCurve.getTangentAt(u);
  return { x: p.x, z: p.z, dx: t.x, dz: t.z };
}
export const ROAD_SAMPLES = Array.from({ length: 720 }, (_, i) => roadAt(i / 720));
// Distance from a ground point to the road's centre line (uses a coarse lookup so it stays fast).
const BUCKET = 6, buckets = new Map();
ROAD_SAMPLES.forEach(p => {
  const bx = Math.floor(p.x / BUCKET), bz = Math.floor(p.z / BUCKET);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const key = (bx + i) + ',' + (bz + j);
    (buckets.get(key) || buckets.set(key, []).get(key)).push(p);
  }
});
export function roadDistance(x, z) {
  const near = buckets.get(Math.floor(x / BUCKET) + ',' + Math.floor(z / BUCKET));
  if (!near) return BUCKET; // more than a bucket away: "far" is all anyone needs to know
  let best = BUCKET * BUCKET;
  for (const p of near) { const d = (x - p.x) * (x - p.x) + (z - p.z) * (z - p.z); if (d < best) best = d; }
  return Math.sqrt(best);
}
// True if a spot (with a footprint radius) would sit on or too near the road.
export const onRoad = (x, z, radius) => roadDistance(x, z) < radius + ROAD.halfWidth + 0.4;
