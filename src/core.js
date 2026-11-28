// Shared basics: seeded random numbers, noise, renderer, scene, camera and orbit controls.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Seeded random so the island looks the same every time.
export function makeRand(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// Main layout stream. Its call order decides where things sit, so new details use `drand` instead.
export const rand = makeRand(7);
export const rr = (a, b) => a + rand() * (b - a);
// Separate stream for surface details (color variation, extra props).
export const drand = makeRand(1234);
export const drr = (a, b) => a + drand() * (b - a);

// Smooth value noise in 0..1, used for natural-looking color and height variation.
const hash3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const sm = t => t * t * (3 - 2 * t);
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = sm(x - xi), v = sm(y - yi), w = sm(z - zi);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), l(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v),
    l(l(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), l(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v),
    w);
}
export const noise2 = (x, y) => noise3(x, y, 0.5);

export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Tablets and phones (touch is the main pointer) get lighter graphics settings so the game stays smooth.
export const touchDevice = matchMedia('(pointer: coarse)').matches;

export const canvas = document.getElementById('scene');
let r;
try { r = new THREE.WebGLRenderer({ canvas, antialias: true }); }
catch (e) { document.getElementById('err').hidden = false; throw e; }
export const renderer = r;
renderer.setPixelRatio(Math.min(devicePixelRatio, touchDevice ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;

export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 2000);
// Home looks at the colony from the front. The whole island only fits when you zoom right out.
export const HOME_TARGET = new THREE.Vector3(0, -0.5, 1);
export const HOME_VIEW = new THREE.Vector3(10, 21, 46);
export const WIDE_VIEW = new THREE.Vector3(12, 78, 128);
camera.position.copy(HOME_VIEW);

export const controls = new OrbitControls(camera, canvas);
controls.target.copy(HOME_TARGET);
controls.enableDamping = true;
// Pan slides across the island: right-drag with a mouse, two-finger drag on a tablet.
controls.enablePan = true;
controls.screenSpacePanning = false;
controls.minDistance = 7;
controls.maxDistance = 190;
controls.maxPolarAngle = Math.PI * 0.82;
controls.autoRotate = !reduced;
controls.autoRotateSpeed = 0.5;
