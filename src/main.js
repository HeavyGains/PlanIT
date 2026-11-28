// PlanIT entry point: builds the Glacia island, then runs the camera, the buttons and the animation loop.
import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { renderer, scene, camera, controls, canvas, reduced, HOME_VIEW, HOME_TARGET, WIDE_VIEW } from './core.js';
// World pieces. The order matters: each file takes its turn with the layout random numbers.
import { auroraMats, planet } from './world/sky.js';
import { aimShadows } from './world/lights.js';
import { island } from './world/island.js';
import { waterMats, setSprayScale } from './world/water.js';
import { crystalGroups } from './world/scenery.js';
import { base } from './world/colony.js';
import { rover, wheels, roverParts } from './world/rover.js';
import { updateBuddy } from './world/buddy.js';
import { shards, sparkles } from './world/ambient.js';
import { roadAt, ROAD_LENGTH, kOf } from './world/layout.js';
import { grid, initGrid, setGridShown, updateGrid, ORIGIN, blockers } from './grid.js';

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
// friendly tile names: a letter (or two) for the column, a number for the row
const colName = i => { const n = i - ORIGIN.i; return (n >= 26 ? String.fromCharCode(64 + Math.floor(n / 26)) : '') + String.fromCharCode(65 + n % 26); };
initGrid({
  island, camera, canvas,
  onHover: t => { hint.textContent = t ? `Tile ${colName(t.i)}${t.j - ORIGIN.j + 1} · ${t.open ? 'open ground' : 'taken'}` : hintText; },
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
// camera moves always return to looking at the middle of the island
function flyTo(pos) { tween = { from: camera.position.clone(), to: pos, targetFrom: controls.target.clone(), t: 0 }; }
document.getElementById('under').onclick = () => flyTo(new THREE.Vector3(70, -62, 84));
document.getElementById('wide').onclick = () => flyTo(WIDE_VIEW.clone());
document.getElementById('front').onclick = () => flyTo(HOME_VIEW.clone());

// ---------- loop ----------
const clock = new THREE.Clock();
const flagPos = base.userData.flag.geometry.attributes.position;
const flagX = Float32Array.from({ length: flagPos.count }, (_, i) => flagPos.getX(i));
function tick() {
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
  // rover tours the island on its road at a steady pace
  const ROVER_SPEED = 3.2; // metres per second
  const rp = roadAt(0.02 + t * m * ROVER_SPEED / ROAD_LENGTH);
  rover.position.set(rp.x, 0, rp.z);
  rover.rotation.y = Math.atan2(-rp.dz, rp.dx);
  for (const w of wheels) w.rotation.z -= ROVER_SPEED / 0.45 * dt * m; // wheels turn to match the ground speed
  roverParts.body.position.y = Math.abs(Math.sin(t * 7 * m)) * 0.04;
  roverParts.body.rotation.z = Math.sin(t * 3.1 * m) * 0.015;
  // the drifting flakes stay around whatever you are looking at
  sparkles.position.set(controls.target.x, -((t * 0.3 * m) % 6), controls.target.z);
  updateBuddy(t * m);
  updateGrid(t);

  if (tween) {
    tween.t = Math.min(1, tween.t + dt / 1.4);
    const e = tween.t < 0.5 ? 2 * tween.t * tween.t : 1 - Math.pow(-2 * tween.t + 2, 2) / 2;
    camera.position.lerpVectors(tween.from, tween.to, e);
    controls.target.lerpVectors(tween.targetFrom, HOME_TARGET, e);
    if (tween.t >= 1) tween = null;
  }
  controls.update();
  // keep the point the camera looks at on the island, at ground level, however far you pan
  {
    const tg = controls.target, k = kOf(tg.x, tg.z), f = k > 0.9 ? 0.9 / k : 1;
    const nx = tg.x * f, nz = tg.z * f;
    camera.position.x += nx - tg.x; camera.position.z += nz - tg.z; camera.position.y += HOME_TARGET.y - tg.y;
    tg.set(nx, HOME_TARGET.y, nz);
    aimShadows(nx, nz);
  }
  composer.render();
}
function frame() { tick(); requestAnimationFrame(frame); }
frame();
window.__ready = true;
window.__planit = { grid, camera, controls, island, tick, blockers }; // handy for testing from the browser console
