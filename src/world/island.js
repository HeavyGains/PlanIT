// The floating island: stepped ice slabs, the snow surface, rim boulders and the hanging ice underneath.
import * as THREE from 'three';
import { scene, rand, rr, drand, drr, noise2, noise3 } from '../core.js';
import { snow, snowP, snowSideP, iceP, iceBright, paint } from './materials.js';
import { RX, R, rim, kOf, FALLS, angleGap, waterDistance, roadDistance, ROAD, BOUNDS } from './layout.js';

// Everything that bobs together lives in `island`. Its y = 0 is the snow surface.
export const island = new THREE.Group();
scene.add(island);
// The slabs are built with a rounded top edge that rises 0.35 above their nominal top,
// so the whole ice mass hangs 0.35 lower. That puts the real snow surface exactly at y = 0.
export const SURFACE_LIFT = 0.35;
export const mass = new THREE.Group();
mass.position.y = -SURFACE_LIFT;
island.add(mass);

// True if angle `a` is close enough to a waterfall that rocks there should leave a gap.
const nearFall = (a, extra) => FALLS.some(f => angleGap(a, f.a) * R(f.a) < f.width / 2 + extra);

// ---------- cliff painting ----------
// Layered look: darker and bluer lower down, faint horizontal bands, a little per-face sparkle.
function cliffShade(yTop, depth, warm) {
  return (x, y, z, c) => {
    const down = THREE.MathUtils.clamp((yTop - y) / (depth + 0.7), 0, 1);
    const band = 0.5 + 0.5 * Math.sin(y * 6.5 + noise3(x * 0.25, y, z * 0.25) * 5);
    const n = noise3(x * 0.6, y * 1.3, z * 0.6);
    const l = 1.08 - 0.22 * down - 0.08 * band + (n - 0.5) * 0.16;
    c.setRGB(l * (0.97 + warm * 0.05 * n), l * (0.98 + 0.03 * band), l * (1.02 + 0.04 * (1 - n)));
    if (drand() < 0.05) c.multiplyScalar(1.14); // the odd bright facet
  };
}

function slab(k, depth, y, mats, warm) {
  const sh = new THREE.Shape();
  const N = 72;
  for (let i = 0; i <= N; i++) {
    const a = i / N * Math.PI * 2, r = R(a) * k * (1 + (rand() - 0.5) * 0.018);
    const x = Math.cos(a) * r * RX, z = Math.sin(a) * r;
    i ? sh.lineTo(x, z) : sh.moveTo(x, z);
  }
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.45, bevelSegments: 1, curveSegments: 4, steps: 3 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y - depth, 0);
  paint(g, cliffShade(y + 0.35, depth, warm));
  const m = new THREE.Mesh(g, mats);
  m.castShadow = m.receiveShadow = true;
  mass.add(m);
  return m;
}
// stepped ledges: snow cap, then icy cliff tiers
slab(1.0, 1.4, 0, [snowP, snowSideP], 1);
slab(1.03, 1.6, -1.4, [snowSideP, snowSideP], 0.5);
slab(0.98, 1.8, -3.0, [iceP, iceP], 0);

// ---------- snow surface ----------
// A faceted blanket with gentle drifts, soft blue and lilac patches, packed rover ruts and wet ice by the meltwater.
{
  const CELL = 0.7, EDGE = 0.975, pos = [], col = [];
  const x0 = -BOUNDS.x, z0 = -BOUNDS.z, nx = Math.ceil(BOUNDS.x * 2 / CELL), nz = Math.ceil(BOUNDS.z * 2 / CELL);
  const verts = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    let x = x0 + i * CELL + drr(-0.22, 0.22), z = z0 + j * CELL + drr(-0.22, 0.22);
    const k = kOf(x, z), out = k > EDGE;
    if (out) { x *= EDGE / k; z *= EDGE / k; }
    // drifts fade out near the rim, the water and the rover loop so nothing floats or sinks there
    const calm = Math.min(1, Math.max(0, (EDGE - Math.min(k, EDGE)) * 6), Math.max(0, waterDistance(x, z) / 1.2), Math.max(0.2, roadDistance(x, z) / 1.8));
    const h = out ? 0 : 0.012 + 0.05 * calm * noise2(x * 0.55 + 9, z * 0.55);
    verts.push({ x, z, h, out });
  }
  const c = new THREE.Color();
  const face = (a, b, d) => {
    if (a.out && b.out && d.out) return;
    const cx = (a.x + b.x + d.x) / 3, cz = (a.z + b.z + d.z) / 3;
    const patch = noise2(cx * 0.16 + 3, cz * 0.16), fine = noise2(cx * 1.1, cz * 1.1 + 7);
    // cool blue hollows <-> warm lilac drifts
    c.setRGB(0.93 + 0.11 * patch, 0.97 + 0.02 * patch, 1.07 - 0.05 * patch);
    c.multiplyScalar(0.95 + 0.1 * fine + drr(-0.025, 0.025));
    if (drand() < 0.035) c.multiplyScalar(1.1); // sparkle
    const road = roadDistance(cx, cz), rut = Math.abs(road - ROAD.wheelHalf);
    if (road < ROAD.halfWidth) c.multiply(new THREE.Color(0.93, 0.95, 1.0)); // flattened, slightly bluer road bed
    if (rut < 0.27) c.multiply(new THREE.Color(0.74, 0.82, 0.98)); // packed snow in the wheel ruts
    const wet = waterDistance(cx, cz);
    if (wet < 0.9) c.lerp(new THREE.Color(0.6, 0.9, 1.12), THREE.MathUtils.clamp(1 - wet / 0.9, 0, 1) * 0.8);
    for (const v of [a, b, d]) { pos.push(v.x, v.h, v.z); col.push(c.r, c.g, c.b); }
  };
  const V = (i, j) => verts[j * (nx + 1) + i];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = V(i, j), b = V(i + 1, j), d = V(i, j + 1), e = V(i + 1, j + 1);
    if ((i + j) % 2) { face(a, d, b); face(b, d, e); } else { face(a, d, e); face(a, e, b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const top = new THREE.Mesh(g, snowP);
  top.receiveShadow = true;
  island.add(top);
}

// Shade for loose snow lumps: each one a slightly different white, with cooler undersides.
const lumpShade = seed => (x, y, z, c, f) => {
  const n = noise3(x * 1.3 + seed, y * 1.3, z * 1.3);
  const l = 0.93 + 0.12 * n + (y < 0 ? -0.06 : 0.03);
  c.setRGB(l * (0.97 + 0.04 * n), l * 0.99, l * 1.03);
};
export const paintSnow = geo => paint(geo, lumpShade(drand() * 50));
export const snowLump = (radius, detail = 0) => paintSnow(new THREE.DodecahedronGeometry(radius, detail));

// snow boulders along the rim to break the edge (they leave a notch where each stream pours over)
for (let i = 0; i < 78; i++) {
  const a = i / 78 * Math.PI * 2 + rr(-0.03, 0.03);
  const p = rim(a, rr(0.9, 1.0), 0.1);
  const s = rr(0.55, 1.4);
  const sy = rr(0.45, 0.75), ry = rand() * 6;
  if (nearFall(a, 0.75)) continue;
  const b = new THREE.Mesh(snowLump(s), snowP);
  b.position.copy(p); b.scale.set(1.3, sy, 1.1); b.rotation.y = ry;
  b.castShadow = b.receiveShadow = true;
  mass.add(b);
}
// rim chunks on the middle tier (none behind the falls, so the water has a clear drop)
for (let i = 0; i < 58; i++) {
  const a = i / 58 * Math.PI * 2;
  const p = rim(a, rr(0.99, 1.04), -2.2);
  const s = rr(0.8, 1.4), sy = rr(0.8, 1.3), ry = rand() * 6;
  if (nearFall(a, 1.9)) continue;
  const seed = drand() * 50;
  const g = paint(new THREE.DodecahedronGeometry(s, 0), (x, y, z, c) => {
    const n = noise3(x + seed, y, z), l = 0.9 + 0.2 * n - 0.06 * (y < 0);
    c.setRGB(l * 0.97, l, l * 1.04);
  });
  const b = new THREE.Mesh(g, snowSideP);
  b.position.copy(p); b.scale.set(1.2, sy, 1.0); b.rotation.y = ry;
  mass.add(b);
}

// hanging ice underside: pale and frosty where it meets the slab, deep glowing blue toward the tips
for (let i = 0; i < 120; i++) {
  const a = rand() * Math.PI * 2, k = Math.sqrt(rand()) * 0.9;
  const p = rim(a, k);
  const h = rr(4, 9) * (1.25 - k * 0.8) + (k < 0.3 ? rr(4, 8) : 0);
  const r = rr(1.8, 3.6);
  const seed = drand() * 50;
  const g = paint(new THREE.ConeGeometry(r, h, 6, 3), (x, y, z, c) => {
    const t = THREE.MathUtils.clamp(y / h + 0.5, 0, 1); // 0 = wide end at the slab, 1 = tip (cone is flipped below)
    const n = noise3(x * 0.7 + seed, y * 0.5, z * 0.7);
    const l = 1.12 - 0.3 * t + (n - 0.5) * 0.22;
    c.setRGB(l * (1.0 - 0.12 * t), l * (1.0 - 0.02 * t), l * (1.0 + 0.1 * t));
  });
  const c = new THREE.Mesh(g, iceP);
  c.rotation.x = Math.PI; c.rotation.y = rand() * 6;
  c.position.set(p.x, -4.6 - h / 2 + 0.5, p.z);
  mass.add(c);
}
// icicles on the rim
for (let i = 0; i < 120; i++) {
  const a = rand() * Math.PI * 2;
  const p = rim(a, rr(0.98, 1.05));
  const h = rr(0.8, 2.6);
  const c = new THREE.Mesh(new THREE.ConeGeometry(rr(0.12, 0.3), h, 5), iceBright);
  c.rotation.x = Math.PI;
  c.position.set(p.x, -4.7 - h / 2 + rr(0, 1.2), p.z);
  mass.add(c);
}

