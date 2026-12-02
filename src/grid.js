// The hidden building grid. The island looks organic, but the game rules run on square tiles.
// Each tile is "open" (you could build there) or "taken" (something already stands on it).
import * as THREE from 'three';
import { kOf, BOUNDS } from './world/layout.js';

export const TILE = 1;                 // tile size in world units
const MIN_I = -BOUNDS.x, MAX_I = BOUNDS.x - 1, MIN_J = -BOUNDS.z, MAX_J = BOUNDS.z - 1;
export const ORIGIN = { i: MIN_I, j: MIN_J }; // for friendly tile names
const EDGE = 0.93;                     // tiles must sit this far inside the outline (1 = the rim)

// Things that take up ground register themselves here while the world is built.
export const blockers = [];
export function block(x, z, radius, kind = 'object') { blockers.push({ x, z, radius, kind }); }

export const grid = { tiles: [], byKey: new Map(), hover: null, shown: false };
const key = (i, j) => i + ',' + j;
export const tileAt = (x, z) => grid.byKey.get(key(Math.floor(x / TILE), Math.floor(z / TILE))) || null;

function buildTiles() {
  for (let j = MIN_J; j <= MAX_J; j++) for (let i = MIN_I; i <= MAX_I; i++) {
    const x0 = i * TILE, z0 = j * TILE, x1 = x0 + TILE, z1 = z0 + TILE;
    if (Math.max(kOf(x0, z0), kOf(x1, z0), kOf(x0, z1), kOf(x1, z1)) > EDGE) continue; // not fully on the island
    // taken if any blocker's circle overlaps the square
    const taken = blockers.some(b => {
      const dx = b.x - Math.max(x0, Math.min(b.x, x1)), dz = b.z - Math.max(z0, Math.min(b.z, z1));
      return dx * dx + dz * dz < b.radius * b.radius;
    });
    // walkers keep to open tiles (a bot leaving its parking spot simply steps onto the nearest open tile first)
    const t = { i, j, x: x0 + TILE / 2, z: z0 + TILE / 2, open: !taken, walk: !taken };
    t.n = grid.tiles.length; // its place in the list, which is also its place in the Show grid overlay
    grid.tiles.push(t); grid.byKey.set(key(i, j), t);
  }
}

function roundedSquare(size, radius) {
  const h = size / 2, s = new THREE.Shape();
  s.moveTo(-h + radius, -h); s.lineTo(h - radius, -h); s.quadraticCurveTo(h, -h, h, -h + radius);
  s.lineTo(h, h - radius); s.quadraticCurveTo(h, h, h - radius, h);
  s.lineTo(-h + radius, h); s.quadraticCurveTo(-h, h, -h, h - radius);
  s.lineTo(-h, -h + radius); s.quadraticCurveTo(-h, -h, -h + radius, -h);
  return s;
}

const OPEN = new THREE.Color(0x4fd8ff), TAKEN = new THREE.Color(0xff9a5a), CONDUIT = new THREE.Color(0xb59cff);
// Call after changing a tile (something was built on it, or a conduit was laid) so Show grid stays correct.
export function refreshTile(t) {
  if (!overlay) return;
  overlay.setColorAt(t.n, t.open ? OPEN : t.conduit ? CONDUIT : TAKEN);
  overlay.instanceColor.needsUpdate = true;
}
let overlay, marker, markerFill, parent;

// Call once, after the whole world is built. `onHover(tile|null)` fires when the pointed-at tile changes.
export function initGrid({ island, camera, canvas, onHover, onPick }) {
  parent = island;
  buildTiles();

  // "Show grid" overlay: one soft tile per square
  const tileGeo = new THREE.ShapeGeometry(roundedSquare(TILE * 0.9, 0.12)); tileGeo.rotateX(-Math.PI / 2);
  overlay = new THREE.InstancedMesh(tileGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.3, depthWrite: false }), grid.tiles.length);
  const m = new THREE.Matrix4();
  grid.tiles.forEach((t, n) => { m.makeTranslation(t.x, 0.085, t.z); overlay.setMatrixAt(n, m); overlay.setColorAt(n, t.open ? OPEN : TAKEN); });
  overlay.visible = false; overlay.renderOrder = 4;
  island.add(overlay);

  // hover marker: a bright frame with a faint fill
  const frame = roundedSquare(TILE * 0.98, 0.16); frame.holes.push(roundedSquare(TILE * 0.74, 0.08));
  const frameGeo = new THREE.ShapeGeometry(frame); frameGeo.rotateX(-Math.PI / 2);
  marker = new THREE.Mesh(frameGeo, new THREE.MeshBasicMaterial({ color: OPEN, transparent: true, opacity: 0.95, depthWrite: false }));
  markerFill = new THREE.Mesh(tileGeo, new THREE.MeshBasicMaterial({ color: OPEN, transparent: true, opacity: 0.25, depthWrite: false }));
  marker.add(markerFill); marker.visible = false; marker.renderOrder = 5; markerFill.renderOrder = 5;
  island.add(marker);

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function setHover(t) {
    if (t === grid.hover) return;
    grid.hover = t;
    marker.visible = !!t;
    if (t) {
      marker.position.set(t.x, 0.1, t.z);
      marker.material.color.copy(t.open ? OPEN : TAKEN); markerFill.material.color.copy(marker.material.color);
    }
    onHover && onHover(t);
  }
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(ndc, camera);
    grid.ray = ray.ray; // kept so tall things (crystals, spires) can be tapped anywhere on them, not just at their foot
    const o = ray.ray.origin, d = ray.ray.direction, groundY = island.position.y;
    if (d.y > -0.02 || o.y <= groundY) return setHover(null); // looking up at the island from below
    const s = (groundY - o.y) / d.y;
    setHover(tileAt(o.x + d.x * s, o.z + d.z * s));
  }
  let down = null;
  canvas.addEventListener('pointermove', e => { if (e.pointerType !== 'touch' && e.buttons === 0) { grid.hovering = true; pick(e); } });
  // A finger "leaves" the screen the moment it lifts, so only a mouse leaving clears the marker.
  // On a tablet the tapped tile stays marked until you tap somewhere else.
  canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') setHover(null); });
  canvas.addEventListener('pointerdown', e => { down = e.isPrimary ? { x: e.clientX, y: e.clientY } : null; }); // a second finger means pinch or slide, not a tap
  canvas.addEventListener('pointerup', e => { // a tap (not a drag) also picks a tile, for touch screens
    const slop = e.pointerType === 'mouse' ? 10 : 16; // a click still counts if the hand wobbles a little
    if (down && e.isPrimary && Math.hypot(e.clientX - down.x, e.clientY - down.y) < slop) { pick(e); onPick && onPick(grid.hover); } // a click or tap chooses that tile
    down = null;
  });
}

export function setGridShown(on) { grid.shown = on; overlay.visible = on; }
// gentle pulse on the hover marker
export function updateGrid(t) { if (marker.visible) marker.material.opacity = 0.75 + 0.2 * Math.sin(t * 5); }
