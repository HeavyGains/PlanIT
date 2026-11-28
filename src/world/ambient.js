// Floating ice shards around the island and drifting snow sparkles.
import * as THREE from 'three';
import { scene, rand, rr } from '../core.js';
import { ice, iceBright } from './materials.js';

export const shards = [];
for (let i = 0; i < 22; i++) {
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(rr(0.5, 1.5), 0), i % 3 ? ice : iceBright);
  const a = rand() * Math.PI * 2, r = rr(19, 32);
  m.position.set(Math.cos(a) * r * 1.2, rr(-18, -5), Math.sin(a) * r);
  m.userData.b = { y: m.position.y, s: rr(0.3, 0.8), o: rand() * 6 };
  scene.add(m); shards.push(m);
}

// drifting snow sparkles
export let sparkles;
{
  const n = 900, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([rr(-42, 42), rr(-14, 22), rr(-42, 42)], i * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  // soft round flakes (plain points are squares, which shows when one drifts close to the camera)
  const cv = document.createElement('canvas'); cv.width = cv.height = 32;
  const cx = cv.getContext('2d'), grad = cx.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.4, 'rgba(255,255,255,0.7)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  cx.fillStyle = grad; cx.fillRect(0, 0, 32, 32);
  sparkles = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xe8f4ff, size: 0.2, map: new THREE.CanvasTexture(cv), transparent: true, opacity: 0.85, depthWrite: false }));
  scene.add(sparkles);
}
