// Shared materials, hand-made textures and the helper that paints per-face color variation.
import * as THREE from 'three';
import { makeRand } from '../core.js';

// ---------- small painted textures (drawn in code, no image files) ----------
export function canvasTexture(w, h, draw, repeatX = 1, repeatY = 1) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h, makeRand(w * 31 + h));
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

// Brushed metal plates with seams, rivets and a little wear.
const metalTex = canvasTexture(256, 256, (c, w, h, rnd) => {
  c.fillStyle = '#f2f1f7'; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) { // fine horizontal brushing
    const y = rnd() * h, x = rnd() * w, len = 20 + rnd() * 70, v = rnd() < 0.5 ? 255 : 150;
    c.fillStyle = `rgba(${v},${v},${v + 10},${0.05 + rnd() * 0.06})`; c.fillRect(x, y, len, 1);
  }
  for (let i = 0; i < 14; i++) { // soft blotches so plates differ
    const g = c.createRadialGradient(rnd() * w, rnd() * h, 2, rnd() * w, rnd() * h, 60 + rnd() * 50);
    g.addColorStop(0, 'rgba(120,125,165,0.10)'); g.addColorStop(1, 'rgba(120,125,165,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }
  c.strokeStyle = 'rgba(70,72,105,0.55)'; c.lineWidth = 3; // plate seams: wide plates, staggered like real hull panels
  for (const p of [0, 128]) { c.beginPath(); c.moveTo(0, p + 1.5); c.lineTo(w, p + 1.5); c.stroke(); }
  c.beginPath(); c.moveTo(1.5, 0); c.lineTo(1.5, 128); c.stroke(); c.beginPath(); c.moveTo(129.5, 128); c.lineTo(129.5, 256); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 1; // highlight beside each seam
  for (const p of [0, 128]) { c.beginPath(); c.moveTo(0, p + 4.5); c.lineTo(w, p + 4.5); c.stroke(); }
  c.fillStyle = 'rgba(70,72,105,0.6)'; // rivets
  for (const py of [0, 128]) for (let k = 0; k < 8; k++) { c.beginPath(); c.arc(14 + k * 32, py + 12, 2.2, 0, 7); c.fill(); }
});

// Deck plating for habitat floors: square tiles with a raised tread pattern.
const deckTex = canvasTexture(256, 256, (c, w, h, rnd) => {
  c.fillStyle = '#eef0f6'; c.fillRect(0, 0, w, h);
  for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
    const l = 225 + Math.floor(rnd() * 25);
    c.fillStyle = `rgb(${l},${l + 2},${l + 8})`; c.fillRect(tx * 128 + 3, ty * 128 + 3, 122, 122);
    c.fillStyle = 'rgba(90,100,140,0.28)'; // tread dashes
    for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) {
      c.save(); c.translate(tx * 128 + 16 + x * 19.5, ty * 128 + 16 + y * 19.5); c.rotate((x + y) % 2 ? 0.78 : -0.78); c.fillRect(-5, -1.3, 10, 2.6); c.restore();
    }
  }
  c.strokeStyle = 'rgba(70,75,110,0.6)'; c.lineWidth = 3;
  for (const q of [0, 128]) { c.beginPath(); c.moveTo(q + 1.5, 0); c.lineTo(q + 1.5, h); c.stroke(); c.beginPath(); c.moveTo(0, q + 1.5); c.lineTo(w, q + 1.5); c.stroke(); }
}, 6, 6);

// Hard cargo cases: smooth moulded shell, dark corner guards, a latch band and a label. No ribs or grain,
// so they read as space-grade plastic, never as wooden crates.
const caseTex = canvasTexture(128, 128, (c, w, h) => {
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
  c.fillStyle = 'rgba(40,44,70,0.85)'; // corner guards
  for (const [x, y] of [[0, 0], [w - 20, 0], [0, h - 20], [w - 20, h - 20]]) c.fillRect(x, y, 20, 20);
  c.fillStyle = 'rgba(40,44,70,0.8)'; c.fillRect(0, h / 2 - 7, w, 14);            // latch band
  c.fillStyle = 'rgba(235,240,255,0.95)'; c.fillRect(w / 2 - 12, h / 2 - 11, 24, 22); // latch
  c.fillStyle = 'rgba(255,255,255,0.9)'; c.fillRect(30, 22, 34, 20);               // label
  c.fillStyle = 'rgba(40,44,70,0.7)'; c.fillRect(34, 27, 26, 3); c.fillRect(34, 34, 16, 3);
});

// ---------- materials ----------
export const snow = new THREE.MeshStandardMaterial({ color: 0xdcdaf2, roughness: 0.95, flatShading: true });
export const snowSide = new THREE.MeshStandardMaterial({ color: 0xa8c2f2, roughness: 0.7, flatShading: true, emissive: 0x2f6ad8, emissiveIntensity: 0.35 });
export const ice = new THREE.MeshStandardMaterial({ color: 0x8fd4ff, roughness: 0.25, metalness: 0.0, flatShading: true, emissive: 0x2a9be0, emissiveIntensity: 0.55, transparent: true, opacity: 0.93 });
export const iceBright = new THREE.MeshStandardMaterial({ color: 0xc8f0ff, roughness: 0.2, flatShading: true, emissive: 0x52d8ff, emissiveIntensity: 1.2 });
export const spireMat = new THREE.MeshStandardMaterial({ color: 0xb8dcff, roughness: 0.3, flatShading: true, emissive: 0x4aa8ff, emissiveIntensity: 0.6 });
export const metal = new THREE.MeshStandardMaterial({ color: 0xc4c8dc, roughness: 0.5, metalness: 0.35, flatShading: true, map: metalTex });
// cool, quite metallic, so warm lamp light doesn't turn it wood-brown
export const darkMetal = new THREE.MeshStandardMaterial({ color: 0x3b4563, roughness: 0.45, metalness: 0.7 });
// white-painted hull panels for tanks
export const paintedMetal = new THREE.MeshStandardMaterial({ color: 0xe4e9f6, roughness: 0.45, metalness: 0.2, map: metalTex });
export const amberGlow = new THREE.MeshStandardMaterial({ color: 0xffc36b, emissive: 0xffa53a, emissiveIntensity: 2.2 });
// Glacia has no wood: nothing grows here and nobody ships timber into space.
// (Verdana can use locally grown wood later.)
export const deck = new THREE.MeshStandardMaterial({ color: 0xcfd3e2, emissive: 0x7a4a20, emissiveIntensity: 0.45, roughness: 0.6, metalness: 0.25, map: deckTex });
export const composite = new THREE.MeshStandardMaterial({ color: 0xeceaf4, roughness: 0.55, metalness: 0.1, flatShading: true });
export const cargo = new THREE.MeshStandardMaterial({ color: 0xff8a2a, roughness: 0.45, metalness: 0.05, map: caseTex });
export const cargoPale = new THREE.MeshStandardMaterial({ color: 0xeef0f6, roughness: 0.45, metalness: 0.05, map: caseTex });
export const soil = new THREE.MeshStandardMaterial({ color: 0x4b3f4a, roughness: 1, flatShading: true });

// "Painted" versions: same look, but each face takes its own shade from the geometry's color data.
// Only use these on geometry that went through paint() below.
function painted(base) {
  const m = base.clone();
  m.vertexColors = true;
  if (m.emissiveIntensity > 0) {
    // let the glow follow the painted shade too, so variation still shows on glowing ice
    m.onBeforeCompile = s => {
      s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor.rgb;');
    };
  }
  return m;
}
export const snowP = painted(snow);
export const snowSideP = painted(snowSide);
export const iceP = painted(ice);
export const spireP = painted(spireMat);

// Give every triangle its own color. fn(cx, cy, cz, color, faceIndex) sets `color` (1,1,1 = unchanged).
export function paint(geo, fn) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) {
    const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
    const cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    const cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    c.setRGB(1, 1, 1);
    fn(cx, cy, cz, c, i / 3);
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
