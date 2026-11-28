// PlanIT entry point: builds the Glacia island, then runs the camera, the buttons and the animation loop.
import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { renderer, scene, camera, controls, canvas, reduced, HOME_VIEW } from './core.js';
// World pieces. The order matters: each file takes its turn with the layout random numbers.
import { auroraMats, planet } from './world/sky.js';
import './world/lights.js';
import { island } from './world/island.js';
import { waterMats, setSprayScale } from './world/water.js';
import { crystalGroups } from './world/scenery.js';
import { base } from './world/colony.js';
import { rover, wheels, roverParts } from './world/rover.js';
import { shards, sparkles } from './world/ambient.js';
import { ROVER_PATH } from './world/layout.js';
import { grid, initGrid, setGridShown, updateGrid } from './grid.js';

// ---------- post processing ----------
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.5, 0.88);
composer.addPass(bloom);
composer.addPass(new OutputPass());

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); composer.setSize(w, h);
  camera.aspect = w / h;
  camera.fov = w < h ? 58 : 42;
  camera.updateProjectionMatrix();
  setSprayScale(h * renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)));
}
addEventListener('resize', resize); resize();

// ---------- hidden grid ----------
const hint = document.getElementById('hint'), hintText = hint.textContent;
const colName = i => String.fromCharCode(65 + ((i + 16) % 26)) + (i + 16 >= 26 ? '2' : '');
initGrid({
  island, camera, canvas,
  onHover: t => { hint.textContent = t ? `Tile ${colName(t.i)}${t.j + 14} · ${t.open ? 'open ground' : 'taken'}` : hintText; },
});

// ---------- buttons ----------
const spinBtn = document.getElementById('spin');
const syncSpin = () => { spinBtn.textContent = controls.autoRotate ? 'Pause spin' : 'Spin'; };
syncSpin();
spinBtn.onclick = () => { controls.autoRotate = !controls.autoRotate; syncSpin(); };
// the slow showcase spin stops as soon as you grab the island
canvas.addEventListener('pointerdown', () => { if (controls.autoRotate) { controls.autoRotate = false; syncSpin(); } });
const gridBtn = document.getElementById('grid');
gridBtn.onclick = () => { setGridShown(!grid.shown); gridBtn.textContent = grid.shown ? 'Hide grid' : 'Show grid'; gridBtn.setAttribute('aria-pressed', grid.shown); };
let tween = null;
function flyTo(pos) { tween = { from: camera.position.clone(), to: pos, t: 0 }; }
document.getElementById('under').onclick = () => flyTo(new THREE.Vector3(18, -16, 22));
document.getElementById('front').onclick = () => flyTo(HOME_VIEW.clone());

// ---------- loop ----------
const clock = new THREE.Clock();
const flagPos = base.userData.flag.geometry.attributes.position;
const flagX = Float32Array.from({ length: flagPos.count }, (_, i) => flagPos.getX(i));
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  const m = reduced ? 0 : 1;
  for (const am of auroraMats) am.uniforms.uTime.value = t * m;
  for (const wm of waterMats) wm.uniforms.uTime.value = t * m;
  island.position.y = Math.sin(t * 0.6) * 0.25 * m;
  planet.rotation.y += 0.0004 * m;
  for (const g of crystalGroups) { const s = 1 + Math.sin(t * 1.6 + g.userData.base) * 0.04 * m; g.scale.setScalar(s); }
  for (const s of shards) { const b = s.userData.b; s.position.y = b.y + Math.sin(t * b.s + b.o) * 0.6 * m; s.rotation.y += 0.004 * m; s.rotation.x += 0.002 * m; }
  // flag wave
  for (let i = 0; i < flagPos.count; i++) { const x = flagX[i] + 0.7; flagPos.setZ(i, Math.sin(x * 4 - t * 4 * m) * 0.12 * x); }
  flagPos.needsUpdate = true;
  // rover loop (counter-clockwise oval)
  const P = ROVER_PATH, rt = t * 0.18 * m + 1.2;
  const dx = -Math.sin(rt) * P.a, dz = Math.cos(rt) * P.b;
  rover.position.set(P.cx + Math.cos(rt) * P.a, 0, P.cz + Math.sin(rt) * P.b);
  rover.rotation.y = Math.atan2(-dz, dx);
  for (const w of wheels) w.rotation.z -= 0.06 * m;
  roverParts.body.position.y = Math.abs(Math.sin(t * 7 * m)) * 0.04;
  roverParts.body.rotation.z = Math.sin(t * 3.1 * m) * 0.015;
  sparkles.rotation.y += 0.0006 * m;
  sparkles.position.y = -((t * 0.3 * m) % 6);
  updateGrid(t);

  if (tween) {
    tween.t = Math.min(1, tween.t + dt / 1.4);
    const e = tween.t < 0.5 ? 2 * tween.t * tween.t : 1 - Math.pow(-2 * tween.t + 2, 2) / 2;
    camera.position.lerpVectors(tween.from, tween.to, e);
    if (tween.t >= 1) tween = null;
  }
  controls.update();
  composer.render();
  requestAnimationFrame(frame);
}
frame();
window.__ready = true;
window.__planit = { grid, camera, controls, island };
