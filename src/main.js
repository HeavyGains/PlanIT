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
import { buddy, updateBuddy, scout, startScoutAt, canScout, SCAN_RANGE } from './world/buddy.js';
import { updateFog } from './game/fog.js';
import { spots, KINDS, foundCount, updateResources, setSteamScale } from './game/resources.js';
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
  const pixelsPerUnit = h * renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  setSprayScale(pixelsPerUnit); setSteamScale(pixelsPerUnit);
}
addEventListener('resize', resize); resize();

// ---------- hidden grid ----------
const hint = document.getElementById('hint'), hintText = hint.textContent;
// friendly tile names: a letter (or two) for the column, a number for the row
const colName = i => { const n = i - ORIGIN.i; return (n >= 26 ? String.fromCharCode(64 + Math.floor(n / 26)) : '') + String.fromCharCode(65 + n % 26); };
let choosing = false; // true while the player is picking where to send the buddy
const aim = new THREE.Mesh(new THREE.RingGeometry(SCAN_RANGE - 0.18, SCAN_RANGE, 64), new THREE.MeshBasicMaterial({ color: 0x8ff3ff, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
aim.rotation.x = -Math.PI / 2; aim.position.y = 0.14; aim.visible = false; aim.renderOrder = 9; island.add(aim); // shows how much ground a scan will cover
initGrid({
  island, camera, canvas,
  onPick: t => { if (choosing && t) sendBuddy(t); },
  onHover: t => {
    aim.visible = choosing && !!t; if (t) aim.position.set(t.x, 0.14, t.z);
    if (!t) { hint.textContent = hintText; return; }
    // tapping a found resource spot says what it is and what it gives
    const spot = spots.find(s => s.found && Math.hypot(s.x - t.x, s.z - t.z) < 2.2);
    hint.textContent = spot ? `${KINDS[spot.kind].name} · gives ${KINDS[spot.kind].gives}` : `Tile ${colName(t.i)}${t.j - ORIGIN.j + 1} · ${t.open ? 'open ground' : 'taken'}`;
  },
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
// ---------- scouting ----------
const scoutBtn = document.getElementById('scout'), foundLabel = document.getElementById('found'), toast = document.getElementById('toast');
let toastTimer = 0, follow = false;
function say(text, seconds = 6) { toast.textContent = text; toast.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true; }, seconds * 1000); }
function syncScout() {
  foundLabel.textContent = `Spots found: ${foundCount()}`;
  scoutBtn.disabled = scout.state !== 'idle';
  scoutBtn.textContent = choosing ? 'Cancel' : scout.state === 'idle' ? 'Scout' : scout.state === 'scan' ? 'Scanning…' : scout.state === 'out' ? 'Scouting…' : 'Coming home…';
  scoutBtn.classList.toggle('choosing', choosing);
}
// which way to the nearest spot still hidden, in plain words (north is the far side of the island from the home view)
function hintToward(from) {
  const hidden = spots.filter(s => !s.found);
  if (!hidden.length) return 'There is nothing left to find. You have found everything!';
  const near = hidden.reduce((a, b) => Math.hypot(a.x - from.x, a.z - from.z) < Math.hypot(b.x - from.x, b.z - from.z) ? a : b);
  const words = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  const dir = words[Math.round(Math.atan2(near.z - from.z, near.x - from.x) / (Math.PI / 4) + 8) % 8];
  const d = Math.hypot(near.x - from.x, near.z - from.z);
  return `Nothing here, but the antenna is twitching. Try ${d < 16 ? 'a little' : 'farther'} to the ${dir}.`;
}
// something noticed beside the path while walking
scout.onFind = spot => { syncScout(); say(`Your buddy spotted something on the way: ${KINDS[spot.kind].name}!`, 6); };
scout.onChange = state => {
  syncScout();
  if (state === 'out') say('Your buddy is on its way. Watch it go!', 5);
  if (state === 'scan') say('Scanning under the snow…', 4);
  if (state === 'back') {
    const names = scout.lastFound.map(s => KINDS[s.kind].name);
    if (!names.length) say(hintToward(scout.scannedAt), 9);
    else say(`Found ${names.length === 1 ? 'a spot' : names.length + ' spots'}: ${names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names[0]}!`, 8);
  }
  if (state === 'idle') follow = false;
};
// Scout works in two taps: press Scout, then tap the snow where the buddy should go and scan.
function setChoosing(on) {
  choosing = on; if (!on) aim.visible = false;
  if (on) say('Tap the snow where your buddy should scout. The ring shows how far it can scan.', 12);
  syncScout();
}
function sendBuddy(tile) {
  if (!startScoutAt(tile.x, tile.z)) { say('Your buddy cannot get there. Try another place.', 5); return; }
  choosing = false; aim.visible = false; follow = true;
  if (controls.autoRotate) { controls.autoRotate = false; syncSpin(); }
  syncScout();
}
scoutBtn.onclick = () => { if (choosing) { setChoosing(false); toast.hidden = true; } else if (canScout()) setChoosing(true); };
// the camera follows the buddy on its trip, until you take over by dragging
canvas.addEventListener('pointerdown', () => { follow = false; });
syncScout();

let tween = null;
// camera moves always return to looking at the middle of the island
function flyTo(pos) { follow = false; tween = { from: camera.position.clone(), to: pos, targetFrom: controls.target.clone(), t: 0 }; }
document.getElementById('under').onclick = () => flyTo(new THREE.Vector3(70, -62, 84));
document.getElementById('wide').onclick = () => flyTo(WIDE_VIEW.clone());
document.getElementById('front').onclick = () => flyTo(HOME_VIEW.clone());

// ---------- loop ----------
const clock = new THREE.Clock();
const flagPos = base.userData.flag.geometry.attributes.position;
const flagX = Float32Array.from({ length: flagPos.count }, (_, i) => flagPos.getX(i));
let roverU = 0.02, roverPace = 1; // where the rover is on its loop (0..1) and how fast it is going (0..1)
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
  // rover tours the island on its road at a steady pace, and waits politely if the buddy is close ahead
  const ROVER_SPEED = 3.2; // metres per second
  const gap = Math.hypot(buddy.position.x - rover.position.x, buddy.position.z - rover.position.z);
  roverPace += ((gap < 5 && scout.state !== 'idle' ? 0 : 1) - roverPace) * Math.min(1, dt * 3);
  roverU += dt * m * roverPace * ROVER_SPEED / ROAD_LENGTH;
  const rp = roadAt(roverU);
  rover.position.set(rp.x, 0, rp.z);
  rover.rotation.y = Math.atan2(-rp.dz, rp.dx);
  for (const w of wheels) w.rotation.z -= ROVER_SPEED * roverPace / 0.45 * dt * m; // wheels turn to match the ground speed
  roverParts.body.position.y = Math.abs(Math.sin(t * 7 * m)) * 0.04 * roverPace;
  roverParts.body.rotation.z = Math.sin(t * 3.1 * m) * 0.015;
  // the drifting flakes stay around whatever you are looking at
  sparkles.position.set(controls.target.x, -((t * 0.3 * m) % 6), controls.target.z);
  updateBuddy(t, dt * m);
  updateResources(t * m, dt);
  updateFog(t * m);
  if (follow) { // glide the view along with the buddy
    const k = Math.min(1, dt * 2.5), dx = (buddy.position.x - controls.target.x) * k, dz = (buddy.position.z - controls.target.z) * k;
    controls.target.x += dx; controls.target.z += dz; camera.position.x += dx; camera.position.z += dz;
  }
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
window.__planit = { grid, camera, controls, island, tick, blockers, spots, scout, buddy, startScoutAt }; // handy for testing from the browser console
