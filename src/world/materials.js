// Shared materials, hand-made textures and the helper that paints per-face color variation.
import * as THREE from 'three';
import { makeRand } from '../core.js';

// ---------- small painted textures (drawn in code, no image files) ----------
function canvasTexture(w, h, draw, repeatX = 1, repeatY = 1) {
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
  c.strokeStyle = 'rgba(70,72,105,0.55)'; c.lineWidth = 3; // plate seams
  for (const p of [0, 128]) { c.beginPath(); c.moveTo(p + 1.5, 0); c.lineTo(p + 1.5, h); c.stroke(); c.beginPath(); c.moveTo(0, p + 1.5); c.lineTo(w, p + 1.5); c.stroke(); }
  c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 1; // highlight beside each seam
  for (const p of [0, 128]) { c.beginPath(); c.moveTo(p + 4.5, 0); c.lineTo(p + 4.5, h); c.stroke(); c.beginPath(); c.moveTo(0, p + 4.5); c.lineTo(w, p + 4.5); c.stroke(); }
  c.fillStyle = 'rgba(70,72,105,0.6)'; // rivets
  for (const px of [0, 128]) for (const py of [0, 128]) for (let k = 0; k < 4; k++) {
    c.beginPath(); c.arc(px + 14 + k * 33, py + 12, 2.2, 0, 7); c.fill();
    c.beginPath(); c.arc(px + 12, py + 14 + k * 33, 2.2, 0, 7); c.fill();
  }
});

// Wooden planks with grain and the odd knot.
function plankTexture(repX, repY) {
  return canvasTexture(256, 256, (c, w, h, rnd) => {
    const planks = 4, pw = w / planks;
    for (let p = 0; p < planks; p++) {
      const l = 205 + Math.floor(rnd() * 50);
      c.fillStyle = `rgb(${l},${l - 8},${l - 22})`; c.fillRect(p * pw, 0, pw, h);
      for (let i = 0; i < 26; i++) { // grain
        const x = p * pw + 3 + rnd() * (pw - 6);
        c.strokeStyle = `rgba(110,70,30,${0.08 + rnd() * 0.16})`; c.lineWidth = 0.6 + rnd() * 1.2;
        c.beginPath(); c.moveTo(x, 0);
        for (let y = 0; y <= h; y += 32) c.lineTo(x + Math.sin(y * 0.05 + i) * 2.5, y);
        c.stroke();
      }
      if (rnd() < 0.7) { // knot
        const kx = p * pw + pw * (0.3 + rnd() * 0.4), ky = rnd() * h;
        c.strokeStyle = 'rgba(95,55,20,0.45)'; c.lineWidth = 1.5;
        for (let r = 2; r < 9; r += 3) { c.beginPath(); c.ellipse(kx, ky, r, r * 1.6, 0, 0, 7); c.stroke(); }
      }
      c.fillStyle = 'rgba(60,35,15,0.6)'; c.fillRect(p * pw, 0, 2.5, h); // gap between planks
      c.fillStyle = 'rgba(255,240,220,0.25)'; c.fillRect(p * pw + 2.5, 0, 1.5, h);
    }
  }, repX, repY);
}

// ---------- materials ----------
export const snow = new THREE.MeshStandardMaterial({ color: 0xdcdaf2, roughness: 0.95, flatShading: true });
export const snowSide = new THREE.MeshStandardMaterial({ color: 0xa8c2f2, roughness: 0.7, flatShading: true, emissive: 0x2f6ad8, emissiveIntensity: 0.35 });
export const ice = new THREE.MeshStandardMaterial({ color: 0x8fd4ff, roughness: 0.25, metalness: 0.0, flatShading: true, emissive: 0x2a9be0, emissiveIntensity: 0.55, transparent: true, opacity: 0.93 });
export const iceBright = new THREE.MeshStandardMaterial({ color: 0xc8f0ff, roughness: 0.2, flatShading: true, emissive: 0x52d8ff, emissiveIntensity: 1.2 });
export const spireMat = new THREE.MeshStandardMaterial({ color: 0xb8dcff, roughness: 0.3, flatShading: true, emissive: 0x4aa8ff, emissiveIntensity: 0.6 });
export const metal = new THREE.MeshStandardMaterial({ color: 0xc9c6d6, roughness: 0.5, metalness: 0.35, flatShading: true, map: metalTex });
export const darkMetal = new THREE.MeshStandardMaterial({ color: 0x5c5a6e, roughness: 0.6, metalness: 0.4 });
export const amberGlow = new THREE.MeshStandardMaterial({ color: 0xffc36b, emissive: 0xffa53a, emissiveIntensity: 2.2 });
export const wood = new THREE.MeshStandardMaterial({ color: 0xb07a48, roughness: 0.8, flatShading: true, map: plankTexture(1, 1) });
export const floorWood = new THREE.MeshStandardMaterial({ color: 0xc58a52, emissive: 0x7a3e10, emissiveIntensity: 0.6, roughness: 0.8, map: plankTexture(3, 3) });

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
