// Cool moonlight from above with a soft cyan fill from below.
import * as THREE from 'three';
import { scene, touchDevice } from '../core.js';

scene.add(new THREE.HemisphereLight(0xa9c8ff, 0x5b4a8a, 0.8));
export const moonLight = new THREE.DirectionalLight(0xdfe6ff, 1.3);
const MOON_OFFSET = new THREE.Vector3(-33, 60, 27);
moonLight.position.copy(MOON_OFFSET);
moonLight.castShadow = true;
moonLight.shadow.mapSize.setScalar(touchDevice ? 1024 : 2048);
Object.assign(moonLight.shadow.camera, { left: -46, right: 46, top: 46, bottom: -46, near: 1, far: 170 });
moonLight.shadow.bias = -0.0008;
moonLight.shadow.radius = 4;
scene.add(moonLight, moonLight.target);
// The island is too big to shadow all at once, so the shadowed area follows what the camera is looking at.
// It moves in whole steps so shadows don't shimmer while you slide around.
export function aimShadows(x, z) {
  const step = 4, sx = Math.round(x / step) * step, sz = Math.round(z / step) * step;
  moonLight.target.position.set(sx, 0, sz);
  moonLight.position.set(sx + MOON_OFFSET.x, MOON_OFFSET.y, sz + MOON_OFFSET.z);
}
const fill = new THREE.DirectionalLight(0x7fd8ff, 0.5);
fill.position.set(10, -6, -8);
scene.add(fill);
