// Cool moonlight from above with a soft cyan fill from below.
import * as THREE from 'three';
import { scene, touchDevice } from '../core.js';

scene.add(new THREE.HemisphereLight(0xa9c8ff, 0x5b4a8a, 0.8));
const moonLight = new THREE.DirectionalLight(0xdfe6ff, 1.3);
moonLight.position.set(-22, 40, 18);
moonLight.castShadow = true;
moonLight.shadow.mapSize.setScalar(touchDevice ? 1024 : 2048);
Object.assign(moonLight.shadow.camera, { left: -32, right: 32, top: 30, bottom: -30, near: 1, far: 110 });
moonLight.shadow.bias = -0.0008;
moonLight.shadow.radius = 4;
scene.add(moonLight);
const fill = new THREE.DirectionalLight(0x7fd8ff, 0.5);
fill.position.set(10, -6, -8);
scene.add(fill);
