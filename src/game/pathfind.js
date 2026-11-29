// Path-finding on the hidden grid, so walkers go around buildings and scenery instead of through them.
// Uses A* over the tiles, then straightens the result so the walk looks natural rather than zig-zag.
import { grid, tileAt, TILE } from '../grid.js';

const key = t => t.i + ',' + t.j;
const tileIJ = (i, j) => grid.byKey.get(i + ',' + j) || null;
const walkable = t => !!t && t.walk;

// Nearest walkable tile to a ground point (searches outward in rings).
export function nearestWalkable(x, z, maxRings = 8) {
  const ci = Math.floor(x / TILE), cj = Math.floor(z / TILE);
  let best = null, bestD = Infinity;
  for (let r = 0; r <= maxRings; r++) {
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue; // only the ring's edge
      const t = tileIJ(i, j);
      if (!walkable(t)) continue;
      const d = (t.x - x) ** 2 + (t.z - z) ** 2;
      if (d < bestD) { bestD = d; best = t; }
    }
    if (best) return best;
  }
  return null;
}

// Can you walk in a straight line between two points without leaving walkable tiles?
function clearLine(ax, az, bx, bz) {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25);
  for (let s = 0; s <= n; s++) {
    const u = n ? s / n : 0, x = ax + (bx - ax) * u, z = az + (bz - az) * u;
    // check a little to each side too, so the walker's body clears corners
    const dx = bz - az, dz = -(bx - ax), l = Math.hypot(dx, dz) || 1, ox = dx / l * 0.3, oz = dz / l * 0.3;
    if (!walkable(tileAt(x, z)) || !walkable(tileAt(x + ox, z + oz)) || !walkable(tileAt(x - ox, z - oz))) return false;
  }
  return true;
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

// Returns a list of { x, z } waypoints from start to goal (both ground points), or null if there is no way.
export function findPath(sx, sz, gx, gz) {
  const start = nearestWalkable(sx, sz), goal = nearestWalkable(gx, gz);
  if (!start || !goal) return null;
  const open = [start], came = new Map(), g = new Map([[key(start), 0]]), done = new Set();
  const h = t => { const dx = Math.abs(t.i - goal.i), dz = Math.abs(t.j - goal.j); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
  const f = new Map([[key(start), h(start)]]);
  let found = false;
  while (open.length) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (f.get(key(open[i])) < f.get(key(open[bi]))) bi = i;
    const cur = open.splice(bi, 1)[0], ck = key(cur);
    if (cur === goal) { found = true; break; }
    if (done.has(ck)) continue;
    done.add(ck);
    for (const [di, dj] of DIRS) {
      const nb = tileIJ(cur.i + di, cur.j + dj);
      if (!walkable(nb) || done.has(key(nb))) continue;
      // no squeezing diagonally between two blocked tiles
      if (di && dj && (!walkable(tileIJ(cur.i + di, cur.j)) || !walkable(tileIJ(cur.i, cur.j + dj)))) continue;
      const cost = g.get(ck) + (di && dj ? 1.414 : 1), nk = key(nb);
      if (cost < (g.get(nk) ?? Infinity)) { g.set(nk, cost); f.set(nk, cost + h(nb)); came.set(nk, cur); open.push(nb); }
    }
  }
  if (!found) return null;
  const tiles = [];
  for (let t = goal; t; t = came.get(key(t))) tiles.unshift(t);
  // straighten: from each point, jump to the farthest later point you can walk to in a straight line
  const pts = tiles.map(t => ({ x: t.x, z: t.z })), out = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    while (j > i + 1 && !clearLine(pts[i].x, pts[i].z, pts[j].x, pts[j].z)) j--;
    out.push(pts[j]); i = j;
  }
  return out;
}

export function pathLength(path) {
  let d = 0;
  for (let i = 1; i < path.length; i++) d += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
  return d;
}
