// Floating ice shards around the island and drifting snow sparkles.
import * as THREE from 'three';
import { scene, rand, rr } from '../core.js';
import { ice, iceBright } from './materials.js';

export const shards = [];
for (let i = 0; i < 14; i++) {
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(rr(0.4, 1.1), 0), i % 3 ? ice : iceBright);
  const a = rand() * Math.PI * 2, r = rr(11, 20);
  m.position.set(Math.cos(a) * r * 1.2, rr(-14, -4), Math.sin(a) * r);
  m.userData.b = { y: m.position.y, s: rr(0.3, 0.8), o: rand() * 6 };
  scene.add(m); shards.push(m);
}

// drifting snow sparkles
export let sparkles;
{
  const n = 500, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([rr(-25, 25), rr(-12, 18), rr(-25, 25)], i * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sparkles = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xe8f4ff, size: 0.12, transparent: true, opacity: 0.85, depthWrite: false }));
  scene.add(sparkles);
}
