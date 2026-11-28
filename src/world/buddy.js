// The robot buddy. The model was generated from Jason's reference art (Tripo) and prepared in Blender:
// seven separate parts (Body, Screen, Antenna and four legs) so it can move without a skeleton.
// For now it idles beside the airlock; the scouting step will send it out across the island.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { island } from './island.js';
import { AIRLOCK } from './colony.js';
import { block } from '../grid.js';

const HEIGHT = 0.8; // metres: about knee-high to a colonist (the model itself is 1 unit tall)
export const buddy = new THREE.Group();
const parts = {};   // name -> { node, rest position/rotation }

// stand a little to the side of the colonist who waits outside the airlock
const spot = AIRLOCK.at(13.6), side = [AIRLOCK.dir.y, -AIRLOCK.dir.x];
buddy.position.set(spot[0] + side[0] * 1.5, 0, spot[1] + side[1] * 1.5);
buddy.rotation.y = AIRLOCK.angle - 0.5;
island.add(buddy);
block(buddy.position.x, buddy.position.z, 0.45);

new GLTFLoader().load('/models/buddy.glb', gltf => {
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true;
    // self-light from its own colors so it stays cream and orange in the moonlight; the face screen glows more
    o.material = o.material.clone();
    o.material.emissive = new THREE.Color(0xffffff); o.material.emissiveMap = o.material.map;
    o.material.emissiveIntensity = o.name === 'Screen' ? 0.95 : 0.32;
  });
  for (const name of ['Body', 'Screen', 'Antenna', 'LegFL', 'LegFR', 'LegBL', 'LegBR']) {
    const node = gltf.scene.getObjectByName(name);
    if (node) parts[name] = { node, y: node.position.y, rx: node.rotation.x, rz: node.rotation.z };
  }
  gltf.scene.scale.setScalar(HEIGHT);
  buddy.add(gltf.scene);
}, undefined, err => console.error('Could not load the buddy model', err));

// Idle life: a soft bounce, a wobbling antenna, and now and then a happy little foot shuffle and a look around.
const baseTurn = buddy.rotation.y;
export function updateBuddy(t) {
  if (!parts.Body) return; // model not loaded yet
  const bounce = Math.sin(t * 2.4) * 0.012;
  for (const n of ['Body', 'Screen']) parts[n].node.position.y = parts[n].y + bounce;
  const a = parts.Antenna;
  if (a) {
    a.node.position.y = a.y + bounce;
    a.node.rotation.z = a.rz + Math.sin(t * 3.1) * 0.09;
    a.node.rotation.x = a.rx + Math.sin(t * 2.3 + 1) * 0.06;
  }
  // every 7 seconds, shuffle the feet for about 1.5 seconds
  const cycle = t % 7, shuffle = cycle < 1.5 ? Math.sin(cycle / 1.5 * Math.PI) : 0;
  [['LegFL', 0], ['LegBR', 0], ['LegFR', Math.PI], ['LegBL', Math.PI]].forEach(([n, phase]) => {
    const p = parts[n]; if (!p) return;
    p.node.rotation.x = p.rx + Math.sin(t * 11 + phase) * 0.32 * shuffle;
  });
  buddy.rotation.y = baseTurn + Math.sin(t * 0.45) * 0.35; // slowly looks left and right
}
