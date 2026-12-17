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
import { buddy, updateBuddy, scout, startScoutAt, startScoutRoute, canScout, canReach, buddyAt, SCAN_RANGE, MAX_STOPS, recallBuddy } from './world/buddy.js';
import { hauler, haulers, work, sendHauler, sendHaulerRoute, sendHaulerSample, canHaul, freeHaulers, addHauler, haulerAt, haulerCanReach, updateHauler, MAX_STOPS as MAX_HAUL, MAX_HAULERS, outHaulers, recallHaulers } from './world/hauler.js';
import { builder, crew, sendBuilder, updateBuilder, dropSite } from './world/builder.js';
import { mealsServed, mealBonus, canteenCook, MEAL, showCorridorPreview, corridorFor, BUILDINGS, canAfford, checkPlace, place, footprintCentre, placed, updateBuildings, showSourceRings, buildingAt, isBestFit, JOBS, cancelInfo, removeSite, showRefineryPreview, canTurn, canMove, checkMove, moveSite, undoMove, siteKey, slotTile, refineryParts, refinerySite } from './game/buildings.js';
import { refinery, updateRefinery, melterStatus, MELTER_HELP, MELT_TIME, MELT_TANK, splitterStatus, SPLITTER_HELP, SPLIT_TIME, H2_TANK, O2_TANK, O2_AIR } from './game/refinery.js';
import { assign, assignedTo, hasJobs, jobLine, fitNote, jobSite, moveJob, returnToWork } from './game/jobs.js';
import { updateWorkers, workerFigures } from './world/workers.js';
import { MINERALS, clusterNear, clusterOnRay, sampled, addSample, journalPages, mineralsFound } from './game/journal.js';
import { isExplored } from './game/fog.js';
import { life, updateLife, TANK, BATTERY, POWER_USE, POWER_MAKE } from './game/life.js';
import { saveGame, loadGame, newGame, startAutosave } from './game/save.js';
import { currentIsland, goalProgress, stepProgress, stepWaiting, partState, newlyDone, LEVEL_NAMES } from './game/islands.js';
import { MISSIONS, LEVELS, POINTS_PER_MISSION, progress, current, checkMissions, onComplete, onLevelUp, awaitingHealth } from './game/missions.js';
import { health, HEALTHY_FOR, updateHealth, beds, HEALTH_FACTS } from './game/health.js';
import { roster, addColonist, nextSpecialty, arrivalsDue, START_CREW, SPECIALTIES, NAME_IDEAS } from './game/colonists.js';
import { arrival, startArrival, newcomerGoesIn, updateShuttle } from './world/shuttle.js';
import { GOODS, stock, onStockChange, goodFor, addStock, TEST_MODE, capacity, isFull, countDepots } from './game/inventory.js';
import { updateFog } from './game/fog.js';
import { spots, KINDS, foundCount, updateResources, setSteamScale } from './game/resources.js';
import { shards, sparkles } from './world/ambient.js';
import { kOf } from './world/layout.js';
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
  onPick: t => { if (!t) { if (choosing || hauling || placing) say('That is past the edge of the island. Tap the snow!', 4); return; } if (placing) placeAt(t); else if (choosing) addStop(t); else if (hauling) addHaulStop(t); else if (!openBuilding(t) && !sampleFrom(t)) collectFrom(t); },
  onHover: t => {
    aim.visible = choosing && !!t; if (t) aim.position.set(t.x, 0.14, t.z);
    if (placing && !picked && lastPointer !== 'touch') showGhost(anchorFor(placing, t));
    if (!t) { hint.textContent = hintText; return; }
    // a finished building says who works there
    const bld = !placing && !choosing && !hauling && buildingAt(t);
    if (bld && bld.state === 'done') {
      const w = assignedTo(bld), name = BUILDINGS[bld.type].name;
      hint.textContent = !hasJobs(bld.type) ? name : w ? `${name} · ${w.name} works here · tap to change` : `${name} · nobody works here · tap to give someone a job`;
      return;
    }
    // crystals say what they are, if a sample has told you, and how to get one
    const cl = !placing && !choosing && !hauling && tappedCluster(t);
    if (cl && !clusterScouted(cl)) { hint.textContent = 'Unknown crystals · scout this ground first, then tap for a sample'; return; }
    if (cl) {
      const known = mineralKnown(cl.mineral);
      hint.textContent = `${known ? MINERALS[cl.mineral].name : 'Unknown crystals'} · ${sampled(cl) ? 'already sampled' : 'tap to send a hauler bot for a sample'}`;
      return;
    }
    // tapping a found resource spot says what it is and what it gives
    const spot = spots.find(s => s.found && Math.hypot(s.x - t.x, s.z - t.z) < 2.2);
    hint.textContent = spot ? `${KINDS[spot.kind].name} · ${spot.usedBy ? 'feeding your ' + BUILDINGS[spot.usedBy].name : 'gives ' + KINDS[spot.kind].gives}${goodFor(spot.kind) ? ' · tap to haul ' + GOODS[goodFor(spot.kind)].label.toLowerCase() : ''}` : `Tile ${colName(t.i)}${t.j - ORIGIN.j + 1} · ${t.open ? 'open ground' : 'taken'}`;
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
  foundLabel.textContent = left() ? `Found ${foundCount()} of ${spots.length} spots · ${left()} still hidden` : `All ${spots.length} spots found!`;
  scoutBtn.disabled = !choosing && scout.state !== 'idle';
  const busy = { out: 'Scouting…', scan: 'Scanning…', back: 'Coming home…' };
  scoutBtn.textContent = choosing ? (stops.length ? `Go! (${stops.length} ${stops.length === 1 ? 'stop' : 'stops'})` : 'Tap the snow') : scout.state === 'idle' ? 'Scout' : busy[scout.state];
  scoutBtn.classList.toggle('ready', choosing && stops.length > 0);
  const out = scout.state === 'out' || scout.state === 'scan';
  cancelBtn.hidden = !(choosing || out);
  cancelBtn.textContent = choosing ? '✕ Cancel' : '✕ Call back';
  scoutBtn.classList.toggle('choosing', choosing);
}
// How many spots are still out there. No clues about where: finding them is the fun part.
const left = () => spots.length - foundCount();
const moreToFind = () => left() === 0 ? 'That is every spot on Glacia. You found them all!' : left() === 1 ? 'There is 1 more spot hidden in the fog.' : `There are ${left()} more spots hidden in the fog.`;
// something noticed beside the path while walking
// after finding something you can haul, say how
const haulTip = list => list.some(s => goodFor(s.kind)) ? ' Press Haul to send the hauler bot to collect from it.' : '';
scout.onFind = spot => { syncScout(); say(`Your buddy spotted something on the way: ${KINDS[spot.kind].name}!${haulTip([spot])} ${moreToFind()}`, 8); };
scout.onChange = state => {
  syncScout();
  const n = scout.stops.length, k = scout.stop + 1, of = n > 1 ? ` (stop ${k} of ${n})` : '';
  if (state === 'out') say(k === 1 ? `Your buddy is on its way${n > 1 ? ` to ${n} places` : ''}. Watch it go!` : `On to the next place${of}.`, 5);
  if (state === 'scan') { say(`Scanning under the snow…${of}`, 4); dropMarker(scout.stop); }
  if (state === 'back' || state === 'idle') clearMarkers();
  if (state === 'back' && scout.recalled) {
    const n = scout.lastFound.length;
    say(`Scout cancelled: your buddy is heading home.${n ? ` It found ${n === 1 ? '1 spot' : n + ' spots'} on the way.` : ''}`, 6);
  } else if (state === 'back') {
    const names = scout.lastFound.map(s => KINDS[s.kind].name);
    if (!names.length) say(left() ? `Nothing under the snow here. ${moreToFind()} Try somewhere new!` : moreToFind(), 9);
    else say(`Found ${names.length === 1 ? 'a spot' : names.length + ' spots'}: ${names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names[0]}!${haulTip(scout.lastFound)} ${moreToFind()}`, 10);
  }
  if (state === 'idle') follow = false;
};
// ---------- gathering ----------
// counters for what the colony has in store
const stockBar = document.getElementById('stock'), stockCount = {};
for (const [good, g] of Object.entries(GOODS)) {
  const el = document.createElement('div'); el.className = 'good'; el.title = g.label;
  el.innerHTML = `<span class="icon" aria-hidden="true">${g.icon}</span><span class="n" aria-label="${g.label}">${TEST_MODE ? '∞' : 0}</span><span class="cap"></span>`;
  stockBar.append(el); stockCount[good] = el;
}
countDepots(() => placed.filter(p => p.type === 'storage' && p.state === 'done').length);
// each counter shows how much is in store and how much fits; it turns amber when that store is full
function showCount(good) {
  const el = stockCount[good];
  el.querySelector('.n').textContent = TEST_MODE ? '∞' : stock[good];
  el.querySelector('.cap').textContent = TEST_MODE ? '' : '/' + capacity(good);
  el.classList.toggle('full', isFull(good));
  el.title = TEST_MODE ? GOODS[good].label : `${GOODS[good].label}: ${stock[good]} of ${capacity(good)}${isFull(good) ? ' (full! build a Storage Depot)' : ''}`;
}
const fullMsg = good => `The store has no room for more ${GOODS[good].label.toLowerCase()} (it holds ${capacity(good)}). Build a Storage Depot to hold more!`;
onStockChange(good => {
  showCount(good);
  const el = stockCount[good]; el.classList.add('bump'); setTimeout(() => el.classList.remove('bump'), 450);
});
for (const good of Object.keys(GOODS)) showCount(good);
// ---------- building ----------
const buildBtn = document.getElementById('build'), buildMenu = document.getElementById('buildMenu');
let placing = null;        // the building type being placed, or null
let moving = null;         // the finished building being moved (placing is then its type), or null
let picked = null;         // the spot chosen for the building (its corner tile), where the build bar pops up
let turn = null;           // the quarter turns the player has given it (null until they tap Rotate: the game picks the best way)
let shownTurn = 0;         // the way the ghost faces right now
let lastPointer = 'mouse';
canvas.addEventListener('pointerdown', e => { lastPointer = e.pointerType; });
// a see-through outline of the building that follows the pointer: blue where it can go, orange where it can't
const ghost = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.5, 1.9), new THREE.MeshBasicMaterial({ color: 0x4fd8ff, transparent: true, opacity: 0.32, depthWrite: false }));
ghost.visible = false; ghost.renderOrder = 9; island.add(ghost);
// a small arrow on the snow in front of the ghost shows which way the building will face (where its door is)
const arrowShape = new THREE.Shape(); arrowShape.moveTo(0.34, 0); arrowShape.lineTo(-0.22, 0.3); arrowShape.lineTo(-0.1, 0); arrowShape.lineTo(-0.22, -0.3); arrowShape.lineTo(0.34, 0);
const arrowGeo = new THREE.ShapeGeometry(arrowShape); arrowGeo.rotateX(-Math.PI / 2);
const arrow = new THREE.Mesh(arrowGeo, new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
arrow.visible = false; arrow.renderOrder = 10; island.add(arrow);
// The building is centred on the tapped tile: this is the corner tile its footprint starts from.
function anchorFor(type, t) { if (!t) return null; if (BUILDINGS[type].slot) return slotTile(type); /* (a later refinery part has one spot only) */ const off = Math.floor((BUILDINGS[type].size - 1) / 2); return grid.byKey.get((t.i - off) + ',' + (t.j - off)) || null; }
function showGhost(tile) {
  arrow.visible = false;
  if (!placing || !tile) { ghost.visible = false; showCorridorPreview(null); showRefineryPreview(null); return null; }
  const check = moving ? checkMove(moving, tile, turn) : checkPlace(placing, tile, { rot: turn }), c = footprintCentre(placing, tile);
  const n = BUILDINGS[placing].size / 2;
  ghost.position.set(c.x, 0.76, c.z); ghost.scale.set(n, 1, n); ghost.visible = true;
  ghost.material.color.setHex(check.ok ? 0x4fd8ff : 0xff8a4a);
  if (canTurn(placing)) { // its front (where the door is) turns with it
    shownTurn = turn ?? check.turn ?? 0;
    const yaw = shownTurn * Math.PI / 2;
    arrow.position.set(c.x + Math.cos(yaw) * (n + 0.5), 0.13, c.z - Math.sin(yaw) * (n + 0.5)); arrow.rotation.y = yaw; arrow.visible = true;
  }
  showCorridorPreview(corridorFor(check)); // a home shows the corridor it would get
  showRefineryPreview(check);              // the Ice Melter shows the whole Fuel Refinery site it would pick
  return check;
}
// special buildings unlock when their crystal has been sampled, and refinery parts at a colony level (in test mode they are always open)
const levelReached = b => b.level == null || TEST_MODE || (progress.level || 0) >= b.level;
const isUnlocked = b => levelReached(b) && (!b.unlock || TEST_MODE || !!(progress.samples && progress.samples.count[b.unlock]));
const REFINERY_FIRST = 'iceMelter'; // the refinery part that picks the site
const HAULER_COST = { ice: 10, crystal: 1 }; // a glow crystal for its little computer
// The build menu is tiered: a short column of groups beside the Build button, and the group you pick flies out
// beside it with its buildings. Every group holds only a few, so nothing ever needs scrolling.
const CATS = [
  { key: 'life',    name: 'Life support',    icon: '💧', note: 'water, air and food', types: ['waterStation', 'airMaker', 'greenhouse'] },
  { key: 'power',   name: 'Power',           icon: '⚡', note: 'electricity',         types: ['solar', 'geothermal'] },
  { key: 'colony',  name: 'Colony',          icon: '🏠', note: 'homes, food, storage', types: ['habitat', 'canteen', 'storage'] },
  { key: 'refinery', name: 'Fuel Refinery',  icon: '🚀', note: 'launch fuel parts',   types: ['iceMelter', 'electrolyzer'] },
  { key: 'special', name: 'Special',         icon: '✨', note: 'crystal blueprints',  types: [] },
  { key: 'bots',    name: 'Bots',            icon: '🤖', note: 'helpers',             types: ['hauler'] },
];
// special buildings (unlocked by a crystal) go in their own group, and anything new and unsorted joins Homes & storage
for (const [type, b] of Object.entries(BUILDINGS)) {
  if (CATS.some(c => c.types.includes(type))) continue;
  CATS.find(c => c.key === (b.unlock ? 'special' : 'colony')).types.push(type);
}
let openCat = null; // the group whose buildings are showing (remembered while the menu is closed)
let shownCat = null; // the group drawn last time, so the flyout only slides in when it changes
const costHtml = cost => Object.entries(cost).map(([good, n]) => `<span class="cost${stock[good] >= n ? '' : ' lacking'}">${GOODS[good].icon} ${TEST_MODE ? n : stock[good] + '/' + n}</span>`).join('');
// one building's card, or null when it cannot be built any more
function cardFor(type) {
  if (type === 'hauler') return haulerCard();
  const b = BUILDINGS[type];
  if (b.limit && placed.filter(p => p.type === type).length >= b.limit) return null; // only one of these, and it is already up
  if (!levelReached(b)) { // a refinery part: shown locked, saying which colony level unlocks it
    const lv = `colony level ${b.level} (${LEVEL_NAMES[b.level]})`, card = document.createElement('button'); card.type = 'button'; card.className = 'card locked';
    card.innerHTML = `<span class="pic" aria-hidden="true">🔒</span><span class="txt"><b>${b.name}</b><small>Unlocks at ${lv}.</small></span>`;
    card.onclick = () => say(`The ${b.name} unlocks when the colony reaches ${lv}. Finish the missions and keep the colony healthy to grow!`, 8);
    return card;
  }
  if (b.slot && !placed.some(p => p.type === REFINERY_FIRST && p.state === 'done')) { // a later refinery part joins on to the Ice Melter
    const card = document.createElement('button'); card.type = 'button'; card.className = 'card locked';
    card.innerHTML = `<span class="pic" aria-hidden="true">🔒</span><span class="txt"><b>${b.name}</b><small>Build the Ice Melter first: the ${b.name} joins on to it.</small></span>`;
    card.onclick = () => say(`The ${b.name} goes right next to the Ice Melter, and takes its meltwater. Build the Ice Melter first!`, 8);
    return card;
  }
  if (!isUnlocked(b)) { // a special building: shown locked, saying which crystal sample unlocks it
    const m = MINERALS[b.unlock], card = document.createElement('button'); card.type = 'button'; card.className = 'card locked';
    card.innerHTML = `<span class="pic" aria-hidden="true">🔒</span><span class="txt"><b>${b.name}</b><small>Bring home a sample of ${m.name} ${m.icon} to unlock its blueprint.</small></span>`;
    card.onclick = () => say(`The ${b.name} blueprint is locked. Tap a ${m.look} and a hauler bot will fetch a sample of ${m.name}. That unlocks it!`, 9);
    return card;
  }
  const ok = canAfford(type);
  const card = document.createElement('button'); card.type = 'button'; card.className = 'card' + (ok ? '' : ' short');
  card.innerHTML = `<span class="pic" aria-hidden="true">${b.icon}</span><span class="txt"><b>${b.name}</b><small>${b.blurb}</small><span class="costs">${costHtml(b.cost)}</span></span>`;
  card.onclick = () => {
    if (!canAfford(type)) {
      // say exactly what is missing and where it comes from
      const short = Object.entries(b.cost).filter(([good, n]) => stock[good] < n);
      const where = { ice: 'an ice field', algae: 'an algae pool', crystal: 'golden glow crystals' };
      const parts = short.map(([good, n]) => `${n - stock[good]} more ${GOODS[good].label.toLowerCase()} (press Haul, then tap ${where[good]})`);
      say(`Not enough yet for the ${b.name}. You need ${parts.join(' and ')}.`, 10); return;
    }
    placing = type; buildMenu.hidden = true; syncBuild(); showSourceRings(type);
    if (b.slot) { // its spot is already chosen: the outline and the build bar go straight there
      placeAt(slotTile(type));
      say(`The ${b.name} goes in its own spot in the Fuel Refinery row, joined on to the Ice Melter. Tap ✓ Build here!`, 10);
      return;
    }
    say(b.source ? `Place the ${b.name} inside one of the glowing rings. Blue means it fits.`
      : b.refinery ? `Pick the Fuel Refinery's site! The ${b.name} goes at one end, and the dashed outline shows room for all 5 parts. It needs a long strip of open, scouted snow. Blue means it fits.`
      : `Tap open, scouted snow to place the ${b.name}. Blue means it fits.`, 12);
  };
  return card;
}
// a new hauler bot: not placed on the map, it rolls out of the airlock to its own parking spot
function haulerCard() {
  if (haulers.length >= MAX_HAULERS) return null;
  const cost = HAULER_COST, ok = Object.entries(cost).every(([g, n]) => stock[g] >= n);
  const card = document.createElement('button'); card.type = 'button'; card.className = 'card' + (ok ? '' : ' short');
  card.innerHTML = `<span class="pic" aria-hidden="true">🚜</span><span class="txt"><b>Hauler Bot</b><small>Another bot for carrying things home, so more trips can run at once. You have ${haulers.length} of ${MAX_HAULERS}.</small><span class="costs">${costHtml(cost)}</span></span>`;
  card.onclick = () => {
    if (!ok) {
      const where = { ice: 'an ice field', algae: 'an algae pool', crystal: 'golden glow crystals' };
      const parts = Object.entries(cost).filter(([g, n]) => stock[g] < n).map(([g, n]) => `${n - stock[g]} more ${GOODS[g].label.toLowerCase()} (press Haul, then tap ${where[g]})`);
      say(`Not enough yet for a Hauler Bot. You need ${parts.join(' and ')}.`, 10); return;
    }
    for (const [g, n] of Object.entries(cost)) addStock(g, -n);
    addHauler();
    buildMenu.hidden = true; syncBuild(); syncHaul();
    say(`A new hauler bot rolls out of the airlock! You now have ${haulers.length} hauler bots.`, 7);
  };
  return card;
}
const canHover = matchMedia('(hover: hover) and (pointer: fine)').matches;
function renderBuildMenu() {
  buildMenu.innerHTML = '';
  const cats = document.createElement('div'); cats.className = 'cats';
  const fly = document.createElement('div'); fly.className = 'fly';
  const groups = CATS.map(c => ({ ...c, cards: c.types.map(cardFor).filter(Boolean) })).filter(c => c.cards.length);
  if (!groups.some(c => c.key === openCat)) openCat = null;
  for (const c of groups) {
    const ready = c.cards.filter(el => !el.classList.contains('short') && !el.classList.contains('locked')).length;
    const tab = document.createElement('button'); tab.type = 'button'; tab.className = 'cat' + (c.key === openCat ? ' open' : '');
    tab.setAttribute('aria-expanded', c.key === openCat);
    tab.innerHTML = `<span class="pic" aria-hidden="true">${c.icon}</span><span class="txt"><b>${c.name}</b><small>${ready ? ready + ' ready to build' : c.note}</small></span><span class="arrow" aria-hidden="true">‹</span>`;
    const show = () => { if (openCat !== c.key) { openCat = c.key; renderBuildMenu(); } };
    tab.onclick = () => { if (openCat === c.key && !canHover) { openCat = null; renderBuildMenu(); } else show(); };
    if (canHover) tab.onmouseenter = show;
    cats.append(tab);
    if (c.key === openCat) { fly.append(...c.cards); fly.dataset.row = groups.indexOf(c); }
  }
  fly.hidden = !openCat;
  if (openCat !== shownCat) fly.classList.add('anim');
  shownCat = openCat;
  buildMenu.append(fly, cats);
  // the flyout lines up with its group, but never runs off the top of the screen
  if (openCat) requestAnimationFrame(() => {
    const tab = cats.querySelector('.cat.open'); if (!tab) return;
    const menuBottom = buildMenu.getBoundingClientRect().bottom, tabBottom = tab.getBoundingClientRect().bottom;
    const room = menuBottom - fly.offsetHeight - 70;            // how far up it may go before it meets the counters
    fly.style.marginBottom = Math.max(0, Math.min(menuBottom - tabBottom, room)) + 'px';
  });
}
function syncBuild() {
  buildBtn.textContent = placing ? '✕ Cancel' : buildMenu.hidden ? 'Build' : 'Close';
  buildBtn.classList.toggle('choosing', !!placing);
  stopBuildBtn.hidden = !!placing || !buildMenu.hidden || !unfinished().length;
}
// ---------- cancelling a building that is waiting for the builder or going up ----------
const unfinished = () => placed.filter(p => p.state === 'planned' || p.state === 'building');
const stopBuildBtn = document.createElement('button');
stopBuildBtn.type = 'button'; stopBuildBtn.className = 'cancelSmall'; stopBuildBtn.textContent = '✕ Stop building'; stopBuildBtn.hidden = true;
buildBtn.before(stopBuildBtn);
stopBuildBtn.onclick = () => { const list = unfinished(); if (list.length) showCancelCard(list[list.length - 1]); }; // the newest one first
const goodsText = cost => Object.entries(cost).map(([g, n]) => `${n} ${GOODS[g] ? GOODS[g].label.toLowerCase() : g}`).join(' and ');
function showMoveCancelCard(site) {
  const b = BUILDINGS[site.type];
  const status = site.pack && !site.pack.done ? 'The builder bot is on its way to pack it up.' : site.state === 'building' ? `It is ${Math.round((site.progress || 0) * 100)}% rebuilt at its new spot.` : 'It is packed up on the builder bot.';
  jobCard.innerHTML = `
    <div class="big" aria-hidden="true">${b.icon || '🏗️'}</div>
    <h2>Moving the ${b.name}</h2>
    <p>${status} Changed your mind? It can go straight back where it was.</p>
    <div class="row"><button type="button" class="stop" data-act="back">↩ Put it back</button><button type="button" data-act="keep">Keep moving it</button></div>`;
  jobCard.hidden = false;
  jobCard.querySelector('[data-act="back"]').onclick = () => {
    jobCard.hidden = true;
    if (!cancelInfo(site).ok) { say('It is nearly finished at its new spot.', 5); return; }
    const head = refinerySite() && placed.find(p => p.refinery && p.refinery === refinerySite());
    if (BUILDINGS[site.type].slot && head && head.from) { say('Put the Ice Melter back, and the rest of the Fuel Refinery comes back with it.', 7); return; }
    const key = siteKey(site);
    const parts = site.refinery ? refineryParts().filter(o => o.from) : []; // the later parts on their way too
    dropSite(site);
    const back = undoMove(site);
    if (back) { for (const c of roster) if (c.job === key) c.job = siteKey(back); returnToWork(back); }
    for (const part of parts) { dropSite(part); undoMove(part); }
    say(back ? `The ${b.name} is back where it was.` : `The ${b.name} could not be put back.`, 6);
    syncBuild(); saveGame();
  };
  jobCard.querySelector('[data-act="keep"]').onclick = () => { jobCard.hidden = true; };
}
function showCancelCard(site) {
  const b = BUILDINGS[site.type], info = cancelInfo(site);
  if (info.moved) return showMoveCancelCard(site);
  const status = site.state === 'building' ? `It is ${Math.round((site.progress || 0) * 100)}% built.` : 'The builder bot has not started it yet.';
  const back = info.ok ? (Object.keys(info.refund).length ? `Cancel it and you get back ${goodsText(info.refund)}.` : 'Cancel it? It is almost done, so nothing would come back.') : info.why;
  jobCard.innerHTML = `
    <div class="big" aria-hidden="true">${b.icon || '🏗️'}</div>
    <h2>${b.name}</h2>
    <p>${status} ${back}</p>
    <div class="row">${info.ok ? '<button type="button" class="stop" data-act="cancel">✕ Cancel building</button>' : ''}<button type="button" data-act="keep">Keep building</button></div>`;
  jobCard.hidden = false;
  const c = jobCard.querySelector('[data-act="cancel"]');
  if (c) c.onclick = () => {
    jobCard.hidden = true;
    const now = cancelInfo(site);
    if (!now.ok) { say(now.why, 5); return; }
    dropSite(site); removeSite(site);
    for (const [g, n] of Object.entries(now.refund)) addStock(g, n);
    say(`${b.name} cancelled.${Object.keys(now.refund).length ? ' You got back ' + goodsText(now.refund) + '.' : ''}`, 6);
    syncBuild(); saveGame();
  };
  jobCard.querySelector('[data-act="keep"]').onclick = () => { jobCard.hidden = true; };
}
// While a building is being moved, the one standing there now is shown faded, so the ghost of the new spot stands out.
function fade(group, on) {
  group.traverse(o => {
    if (!o.isMesh) return;
    if (on && !o.userData.realMat) {
      o.userData.realMat = o.material;
      o.material = [].concat(o.material).map(m => { const c = m.clone(); c.transparent = true; c.opacity = (m.opacity ?? 1) * 0.35; c.depthWrite = false; return c; });
      if (!Array.isArray(o.userData.realMat)) o.material = o.material[0];
    } else if (!on && o.userData.realMat) { [].concat(o.material).forEach(m => m.dispose()); o.material = o.userData.realMat; delete o.userData.realMat; }
  });
}
function cancelPlacing() { const was = moving; stopPlacing(); say(was ? `Move cancelled. The ${BUILDINGS[was.type].name} stays where it is.` : 'Building cancelled. Nothing was spent.', 4); }
function stopPlacing() { if (moving) { fade(moving.group, false); moving = null; } placing = null; picked = null; turn = null; siteBar.hidden = true; arrow.visible = false; ghost.visible = false; showCorridorPreview(null); showRefineryPreview(null); showSourceRings(null); syncBuild(); }
buildBtn.onclick = () => {
  if (placing) { cancelPlacing(); return; }
  if (choosing) setChoosing(false);
  if (hauling) setHauling(false);
  closeGoal(); // the goal card never sits over the build menu
  buildMenu.hidden = !buildMenu.hidden;
  if (!buildMenu.hidden) { shownCat = null; renderBuildMenu(); }
  syncBuild();
};
onStockChange(() => { if (!buildMenu.hidden) renderBuildMenu(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !buildMenu.hidden) { buildMenu.hidden = true; syncBuild(); } });
// Escape leaves whatever is being picked (placing a building, scout stops, haul spots) with nothing sent
addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (placing) { cancelPlacing(); }
  else if (choosing) { setChoosing(false); say('Scouting cancelled. Nothing was sent.', 4); }
  else if (hauling) { setHauling(false); say('Hauling cancelled. Nothing was sent.', 4); }
});
// ---------- the build bar: tap a spot, and Rotate, Build here and Cancel pop up right beside it ----------
// (Tapping another spot moves the building there. On a PC, R turns it too.)
const siteBar = document.createElement('div'); siteBar.id = 'siteBar'; siteBar.hidden = true;
siteBar.setAttribute('role', 'toolbar'); siteBar.setAttribute('aria-label', 'Place the building');
siteBar.innerHTML = '<button type="button" data-act="turn">⟳ Rotate</button><button type="button" class="ok" data-act="build">✓ Build here</button><button type="button" class="x" data-act="cancel">✕ Cancel</button>';
document.body.append(siteBar);
let siteCheck = null;
function placeAt(t) { // a tap or click on the snow while placing picks the spot
  if (!placing) return;
  picked = anchorFor(placing, t);
  siteCheck = showGhost(picked);
  syncSiteBar(); siteBar.hidden = false; placeSiteBar();
  if (siteCheck && !siteCheck.ok) say(siteCheck.why, 6);
  else say(BUILDINGS[placing].refinery ? 'Tap ⟳ Rotate to choose which way the Fuel Refinery row runs (the arrow), then ✓ Build here.' : 'Tap ⟳ Rotate to turn it (the arrow shows where its door faces), then ✓ Build here.', 6);
}
function syncSiteBar() {
  const ok = !!(siteCheck && siteCheck.ok);
  siteBar.querySelector('[data-act="build"]').classList.toggle('off', !ok);
  siteBar.querySelector('[data-act="build"]').setAttribute('aria-disabled', String(!ok));
  siteBar.querySelector('[data-act="turn"]').hidden = !canTurn(placing);
  siteBar.querySelector('[data-act="build"]').textContent = moving ? '✓ Move here' : '✓ Build here';
}
function turnBuilding() {
  if (!placing) return;
  if (!canTurn(placing)) { say(`The ${BUILDINGS[placing].name} lines up with the Fuel Refinery row. To turn the whole row, move the Ice Melter and turn it.`, 6); return; }
  turn = ((turn ?? shownTurn) + 1) % 4;
  if (picked) { siteCheck = showGhost(picked); syncSiteBar(); } else if (grid.hover) showGhost(anchorFor(placing, grid.hover));
}
function buildHere() {
  const b = BUILDINGS[placing];
  siteCheck = showGhost(picked); syncSiteBar();
  if (!siteCheck || !siteCheck.ok) { say(siteCheck ? siteCheck.why : 'Tap the snow to pick a spot first.', 6); return; }
  if (moving) { // pack it up and build it again at the new spot: free
    const old = moving, oldKey = siteKey(old), worker = assignedTo(old);
    const parts = old.refinery ? refineryParts().filter(o => o.state === 'done') : []; // they come along with the Ice Melter
    fade(old.group, false); moving = null;
    const site = moveSite(old, picked, turn ?? 0);
    if (!site) { say('That did not work. Try another place.', 4); stopPlacing(); return; }
    moveJob(oldKey, site);
    sendBuilder(site);
    for (const part of parts) { const k = siteKey(part), ns = moveSite(part, slotTile(part.type), null); if (ns) { moveJob(k, ns); sendBuilder(ns); } }
    say(`The builder bot is on its way to move the ${b.name}. It packs it up, carries it over and builds it again, for free.${worker ? ` ${worker.name} waits in the dome until it is ready.` : ''}`, 9);
    stopPlacing(); saveGame();
    return;
  }
  const site = place(placing, picked, { rot: turn });
  if (!site) { say('That did not work. Try another place.', 4); return; }
  sendBuilder(site);
  say(`The builder bot is on its way to build the ${b.name}.`, 6);
  stopPlacing();
}
siteBar.querySelector('[data-act="turn"]').onclick = turnBuilding;
siteBar.querySelector('[data-act="build"]').onclick = buildHere;
siteBar.querySelector('[data-act="cancel"]').onclick = cancelPlacing;
addEventListener('keydown', e => { if ((e.key === 'r' || e.key === 'R') && placing && !e.ctrlKey && !e.metaKey && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) turnBuilding(); });
// The bar sits just below the building on screen (or just above it), and never covers the meters or the buttons.
const keepClear = () => ['#meters', '.bar', '.scout', '#stock', '#missions', '#goalBanner', '#healthRow'].map(q => document.querySelector(q)).filter(Boolean).map(el => el.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0); // (fixed panels have no offsetParent, so measure them)
const screenAt = (x, y, z) => { const v = island.localToWorld(new THREE.Vector3(x, y, z)).project(camera), r = canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, behind: v.z > 1 }; };
function placeSiteBar() {
  if (siteBar.hidden || !picked) return;
  const c = footprintCentre(placing, picked), n = BUILDINGS[placing].size / 2;
  const w = siteBar.offsetWidth, h = siteBar.offsetHeight, W = innerWidth, H = innerHeight;
  const low = screenAt(c.x, 0, c.z + n), high = screenAt(c.x, 1.9, c.z);
  const clear = keepClear(), hits = (x, y) => clear.some(r => x < r.right + 6 && x + w > r.left - 6 && y < r.bottom + 6 && y + h > r.top - 6);
  const fit = (x, y) => [Math.max(8, Math.min(W - w - 8, x)), Math.max(8, Math.min(H - h - 8, y))];
  const tries = [[low.x - w / 2, low.y + 18], [high.x - w / 2, high.y - h - 14]];
  let best = null;
  for (const [x0, y0] of tries) { const [x, y] = fit(x0, y0); if (!hits(x, y)) { best = [x, y]; break; } }
  if (!best) { // slide sideways, away from whatever is in the way
    for (const [x0, y0] of tries) for (let dx = 40; dx < W && !best; dx += 40) for (const sgn of [1, -1]) {
      const [x, y] = fit(x0 + sgn * dx, y0); if (!hits(x, y)) { best = [x, y]; break; }
    }
  }
  const [x, y] = best || fit(tries[0][0], tries[0][1]);
  siteBar.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}
// Test mode: a TEST button in the counters. Tap it to jump the colony straight to a level, for trying later steps quickly.
if (TEST_MODE) {
  const tag = document.createElement('button'); tag.type = 'button'; tag.className = 'good testTag'; tag.textContent = 'TEST ▾';
  tag.title = 'Test mode: nothing runs out. Tap for shortcuts.';
  stockBar.prepend(tag);
  const menu = document.createElement('div'); menu.id = 'testMenu'; menu.hidden = true;
  menu.innerHTML = '<b>Test shortcuts</b>' + LEVELS.map((l, i) => `<button type="button" data-level="${i}">Jump to ${l.name}</button>`).join('')
    + '<button type="button" data-health>Fill the health timer</button>';
  document.body.append(menu);
  tag.onclick = () => { menu.hidden = !menu.hidden; };
  menu.querySelector('[data-health]').onclick = () => {
    health.streak = HEALTHY_FOR; menu.hidden = true;
    say(health.ok ? 'Test shortcut: the health timer is full. If every mission is done, the colony levels up now.' : 'Test shortcut: the health timer is full, but a check is red, so it starts again. Fix it first!', 6);
  };
  menu.querySelectorAll('[data-level]').forEach(b => b.onclick = () => {
    const level = +b.dataset.level;
    // count every mission below that level as done, and none at or above it
    progress.done = MISSIONS.filter(m => m.level < level).map(m => m.id);
    progress.points = progress.done.length * POINTS_PER_MISSION;
    progress.level = level;
    health.streak = 0; menu.hidden = true; drawMissions();
    say(`Test shortcut: the colony is now ${LEVELS[level].name}.${level >= 2 ? ' A shuttle will land with a new colonist.' : ''}`, 6);
  });
}
// ---------- air, water and power meters ----------
const metersEl = document.getElementById('meters');
metersEl.innerHTML = `<div class="head">${life.colonists} colonists · changes every 10 seconds</div>` + [['air', '💨', 'Air', '#9ff5e0'], ['water', '💧', 'Water', '#6fb8ff'], ['power', '⚡', 'Power', '#ffd36a']]
  .map(([k, icon, label, color]) => `<div class="row" data-k="${k}" title="${label}"><span class="icon" aria-hidden="true">${icon}</span><span class="name">${label}</span><span class="gauge" role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="100"><span class="fill" style="background:${color}"></span></span><span class="rate"></span></div>`).join('');
const meterRow = k => metersEl.querySelector(`[data-k="${k}"]`);
function drawMeter(k, level, rate, text) {
  const row = meterRow(k), pct = Math.round(level * 100);
  row.querySelector('.fill').style.width = pct + '%';
  row.querySelector('.gauge').setAttribute('aria-valuenow', pct);
  const r = row.querySelector('.rate'); r.textContent = text;
  r.className = 'rate ' + (rate > 0.005 ? 'up' : rate < -0.005 ? 'down' : 'flat');
  row.classList.toggle('low', level < 0.25 && rate < 0);
}
// a rate per second, shown as the change over 10 seconds (so kids see whole numbers): +1, −3, 0
const signed = n => (n > 0.005 ? '+' : n < -0.005 ? '−' : '') + Math.round(Math.abs(n * 10));
let meterClock = 0;
function updateMeters(dt) {
  meterClock += dt; if (meterClock < 0.25) return; meterClock = 0;
  // rates are shown per 10 seconds so they read as whole numbers for kids
  drawMeter('air', life.air / TANK, life.airRate, signed(life.airRate));
  drawMeter('water', life.water / TANK, life.waterRate, signed(life.waterRate));
  const spare = life.powerMade - life.powerNeeded;
  // the power bar is the battery; the number is power made against power needed
  drawMeter('power', life.battery / BATTERY, spare, `${Math.round(life.powerMade * 10) / 10} / ${life.powerNeeded}`);
  meterRow('power').title = `Power: making ${Math.round(life.powerMade * 10) / 10}, needing ${life.powerNeeded}. The bar is the battery.`;
}
life.onWarn = text => say(text, 8);

// ---------- missions ----------
const missionsEl = document.getElementById('missions'), levelEl = document.getElementById('level');
const pointsTag = document.createElement('div'); pointsTag.className = 'good'; pointsTag.title = 'Science Points';
stockBar.append(pointsTag);
const finishing = new Map(); // mission id -> card that is showing its "Done!" moment
function drawMissions() {
  levelEl.textContent = `${LEVELS[progress.level].name}`;
  pointsTag.innerHTML = `<span class="icon" aria-hidden="true">⭐</span><span class="n" aria-label="Science Points">${progress.points}</span>`;
  const keep = [...finishing.values()];
  missionsEl.innerHTML = '';
  missionsEl.append(goalBanner, healthRow, missionsLabel);
  drawHealth();
  drawGoalBanner();
  for (const c of keep) missionsEl.append(c);
  for (const m of current()) {
    const n = Math.min(m.goal, m.count());
    const card = document.createElement('button'); card.type = 'button'; card.className = 'mission';
    card.innerHTML = `<span class="tick" aria-hidden="true"></span><span class="what">${m.text}</span>` + (m.goal > 1 ? `<span class="prog">${n} / ${m.goal}</span>` : '');
    card.onclick = () => say(m.hint, 10);
    missionsEl.append(card);
  }
}
onComplete(m => {
  const card = document.createElement('div'); card.className = 'mission done';
  card.innerHTML = `<span class="tick" aria-hidden="true">✓</span><span class="what">${m.text}</span><span class="prog">+${POINTS_PER_MISSION} ⭐</span>`;
  finishing.set(m.id, card);
  setTimeout(() => { finishing.delete(m.id); drawMissions(); }, 2600);
  pointsTag.classList.add('bump'); setTimeout(() => pointsTag.classList.remove('bump'), 450);
  drawMissions();
});
onLevelUp(level => {
  say(`Hooray! Your colony is now ${/^[AEIOU]/.test(level.name) ? 'an' : 'a'} ${level.name}! New missions are waiting.`, 9);
  levelEl.classList.add('bump'); setTimeout(() => levelEl.classList.remove('bump'), 1200);
  drawMissions();
});
work.onDeliver = ((before) => (good, amount, spot) => { progress.hauled[good] = (progress.hauled[good] || 0) + amount; before && before(good, amount, spot); })(work.onDeliver);
let missionClock = 0;
function updateMissions(dt) {
  missionClock += dt; if (missionClock < 0.5) return; missionClock = 0;
  checkMissions(); drawMissions(); checkArrivals(); checkGoal(); healthNews(); syncBuild();
  if (melterOpen && !jobCard.hidden) drawMelterCard();
  if (!goalCard.hidden) drawGoalCard();
}

// ---------- colony health: the colony grows to the next level only while it stays healthy ----------
// A row under the goal shows the checks; once the level's missions are done it also shows the timer.
const healthRow = document.createElement('button'); healthRow.type = 'button'; healthRow.id = 'healthRow';
const clockText = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function drawHealth() {
  const waiting = awaitingHealth(), next = LEVELS[progress.level + 1];
  const chips = health.checks.map(c => `<span class="hc ${c.ok ? 'ok' : 'bad'}" title="${c.label}: ${c.ok ? 'good' : 'needs help'}"><i aria-hidden="true">${c.icon}</i>${c.ok ? '✓' : '✗'}</span>`).join('');
  healthRow.classList.toggle('waiting', waiting);
  healthRow.innerHTML = `<span class="top"><b>Health</b>${chips}</span>`
    + (waiting ? `<span class="timer"><span class="gauge" aria-hidden="true"><span class="fill" style="width:${Math.round(health.streak / HEALTHY_FOR * 100)}%"></span></span><small>Healthy for ${clockText(health.streak)} / ${clockText(HEALTHY_FOR)} to become ${/^[AEIOU]/.test(next.name) ? 'an' : 'a'} ${next.name}</small></span>` : '');
  healthRow.setAttribute('aria-label', `Colony health: ${health.checks.map(c => c.label + (c.ok ? ' good' : ' needs help')).join(', ')}${waiting ? `. Healthy for ${clockText(health.streak)} of ${clockText(HEALTHY_FOR)}` : ''}`);
}
healthRow.onclick = () => {
  const bad = health.checks.find(c => !c.ok), waiting = awaitingHealth(), next = LEVELS[progress.level + 1];
  const goal = next ? `To grow into ${/^[AEIOU]/.test(next.name) ? 'an' : 'a'} ${next.name}, finish the missions and keep the colony healthy for ${HEALTHY_FOR / 60} minutes in a row.` : 'Keep every check green so the colony stays healthy.';
  say(`${bad ? bad.why : 'Everything is green!'} ${waiting || !next ? '' : goal} ${HEALTH_FACTS[bad ? bad.key : 'all']}`.replace(/ +/g, ' ').trim(), 12);
};
// friendly news: when the missions are done and the wait begins, and when a red check restarts the timer
let wasWaiting = false;
function healthNews() {
  const waiting = awaitingHealth();
  if (waiting && !wasWaiting) {
    const next = LEVELS[progress.level + 1];
    say(`All missions done! Now keep the colony healthy for ${HEALTHY_FOR / 60} minutes and it grows into ${/^[AEIOU]/.test(next.name) ? 'an' : 'a'} ${next.name}. Watch the Colony health row.`, 10);
  }
  if (waiting && health.broke) say(`The health timer started again: ${health.broke.why}`, 9);
  health.broke = null;
  wasWaiting = waiting;
}

// ---------- the Island Goal: what this island is building for the Starship ----------
// A banner at the top of the missions reopens it; the card shows each step and how far along the island is.
const goalBanner = document.createElement('button'); goalBanner.type = 'button'; goalBanner.id = 'goalBanner';
const missionsLabel = document.createElement('div'); missionsLabel.className = 'missionsLabel'; missionsLabel.textContent = 'Missions';
const goalCard = document.createElement('div'); goalCard.id = 'goalCard'; goalCard.hidden = true;
goalCard.setAttribute('role', 'dialog'); goalCard.setAttribute('aria-label', 'Island Goal');
document.body.append(goalCard);
const pct = f => `${Math.round(f * 100)}%`;
function drawGoalBanner() {
  const isl = currentIsland(), f = goalProgress();
  goalBanner.innerHTML = `<span class="ic" aria-hidden="true">${isl.icon}</span><span class="what"><small>Island Goal</small>${isl.shipPart}</span>`
    + `<span class="pc">${pct(f)}</span><span class="gauge" aria-hidden="true"><span class="fill" style="width:${pct(f)}"></span></span>`;
  goalBanner.title = `${isl.name}: ${isl.shipPart}. Tap to see the steps.`;
}
let lastGoalHtml = '';
function drawGoalCard() {
  const isl = currentIsland(), f = goalProgress();
  const row = (s, k) => {
    const p = stepProgress(s), done = p.frac >= 1, wait = stepWaiting(s);
    const count = s.fill ? `${p.n} / ${p.of}` : s.level != null ? '' : `${p.n} / ${p.of}`;
    let body = '';
    if (s.checks) body = `<div class="checks">${s.checks.map(c => `<span class="${c.done() ? 'ok' : ''}"><i aria-hidden="true">${c.done() ? '✓' : c.icon}</i>${c.text}</span>`).join('')}</div>`;
    if (s.parts) body = `<div class="parts">${s.parts.map(pt => {
      const st = partState(pt);
      const sub = st === 'built' ? 'Built' : st === 'open' ? 'Ready to build' : st === 'soon' ? 'Blueprint coming soon' : `Unlocks at colony level ${pt.level}`;
      return `<button type="button" class="part ${st}${goalTip === pt.type ? ' picked' : ''}" data-part="${pt.type}"><span class="pi" aria-hidden="true">${st === 'locked' ? '🔒' : st === 'built' ? '✓' : pt.icon}</span><b>${pt.name}</b><small>${sub}</small></button>`;
    }).join('')}</div>${partTip(s)}`;
    if (s.fill) body = `<div class="tank"><span class="gauge"><span class="fill" style="width:${pct(p.frac)}"></span></span>${wait ? '<small>Opens when the Fuel Refinery is built</small>' : ''}</div>`;
    const note = s.level != null ? `${s.note} · now ${LEVELS[progress.level].name}` : s.note || '';
    return `<li class="${done ? 'done' : ''}${wait ? ' wait' : ''}"><span class="num" aria-hidden="true">${done ? '✓' : k + 1}</span>`
      + `<div class="st"><div class="line"><b>${s.text}</b>${count ? `<span class="cnt">${count}</span>` : ''}</div>${note ? `<small>${note}</small>` : ''}${body}</div></li>`;
  };
  const html = `
    <div class="top"><span class="big" aria-hidden="true">${isl.icon}</span><div class="ttl"><small>Island Goal · ${isl.name}</small><h2>${isl.shipPart}</h2></div><button type="button" class="x" aria-label="Close">✕</button></div>
    <p class="goal">${isl.goal}</p>
    <div class="overall"><span class="gauge" aria-hidden="true"><span class="fill" style="width:${pct(f)}"></span></span><span class="pc">${pct(f)}</span></div>
    <ol>${isl.steps.map(row).join('')}</ol>
    <p class="sci"><span aria-hidden="true">🔬</span> ${isl.science}</p>
    <button type="button" class="go">${goalGreeting}Let's go!</button>`;
  if (html === lastGoalHtml) return; // redraw only when something changed, so taps and focus are not lost
  lastGoalHtml = html; goalCard.innerHTML = html;
  goalCard.querySelector('.x').onclick = closeGoal;
  goalCard.querySelector('.go').onclick = closeGoal;
  goalCard.querySelectorAll('[data-part]').forEach(btn => btn.onclick = () => { goalTip = goalTip === btn.dataset.part ? null : btn.dataset.part; drawGoalCard(); });
}
let goalTip = null; // the refinery part whose explanation is showing in the goal card
function partTip(step) {
  const pt = step.parts.find(p => p.type === goalTip);
  if (!pt) return '<p class="partTip hint">Tap a part to see what it does.</p>';
  const st = partState(pt);
  const now = st === 'built' ? (pt.type === 'iceMelter' ? `Built! It is ${melterStatus().text.toLowerCase()}. Tap it on the map to see more.` : pt.type === 'electrolyzer' ? `Built! It is ${splitterStatus().text.toLowerCase()}. Tap it on the map to see more.` : 'Built!')
    : st === 'open' ? 'Ready to build: open Build, then Fuel Refinery.'
    : st === 'soon' ? 'Its blueprint is coming soon.'
    : `Unlocks at colony level ${pt.level} (${LEVEL_NAMES[pt.level]}).`;
  return `<p class="partTip"><b>${pt.icon} ${pt.name}:</b> ${pt.about} ${now}</p>`;
}
let goalGreeting = ''; // "Welcome back!" on the button when a saved colony loads
function openGoal(greeting = '') {
  if (!buildMenu.hidden) { buildMenu.hidden = true; syncBuild(); } // the card never sits over the build menu
  journal.hidden = true; toast.hidden = true;
  goalGreeting = greeting;
  drawGoalCard(); goalCard.hidden = false; goalBanner.classList.remove('new');
}
function closeGoal() { goalCard.hidden = true; if (goalGreeting) { goalGreeting = ''; drawGoalCard(); } }
goalBanner.onclick = () => (goalCard.hidden ? openGoal() : closeGoal());
addEventListener('keydown', e => { if (e.key === 'Escape') closeGoal(); });
// steps the colony finishes get a cheer; the first look after loading only catches up quietly
let goalPrimed = false;
function checkGoal() {
  const fresh = newlyDone();
  if (goalPrimed && fresh.length) {
    const s = fresh[fresh.length - 1];
    say(`Island Goal step done: ${s.text}! Tap the 🚀 goal to see what's next.`, 8);
    goalBanner.classList.add('new');
  }
  goalPrimed = true;
  if (!goalCard.hidden) drawGoalCard();
}
drawMissions();

// ---------- new colonists: a shuttle lands, she names the newcomer, they walk into the dome ----------
const nameCard = document.createElement('div'); nameCard.id = 'nameCard'; nameCard.hidden = true;
nameCard.setAttribute('role', 'dialog'); nameCard.setAttribute('aria-label', 'Name your new colonist');
document.body.append(nameCard);
let newcomerSpecialty = null;
function showNameCard() {
  newcomerSpecialty = nextSpecialty();
  const sp = SPECIALTIES[newcomerSpecialty];
  const ideas = [...NAME_IDEAS].sort(() => Math.random() - 0.5).slice(0, 3);
  nameCard.innerHTML = `
    <div class="big" aria-hidden="true">${sp.icon}</div>
    <h2>A new colonist has arrived!</h2>
    <p>They are a <b>${sp.name}</b>, who ${sp.does}.</p>
    <label for="newName">What is their name?</label>
    <input id="newName" type="text" maxlength="14" autocomplete="off" placeholder="Type a name">
    <div class="ideas">${ideas.map(n => `<button type="button" class="idea">${n}</button>`).join('')}</div>
    <button type="button" id="welcome" disabled>Welcome!</button>`;
  nameCard.hidden = false;
  const input = nameCard.querySelector('#newName'), ok = nameCard.querySelector('#welcome');
  const sync = () => { ok.disabled = !input.value.trim(); };
  input.addEventListener('input', sync);
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && input.value.trim()) welcome(); });
  nameCard.querySelectorAll('.idea').forEach(b => b.onclick = () => { input.value = b.textContent; sync(); input.focus(); });
  ok.onclick = welcome;
  setTimeout(() => input.focus(), 50);
}
function welcome() {
  const name = nameCard.querySelector('#newName').value.trim().slice(0, 14);
  if (!name) return;
  nameCard.hidden = true;
  addColonist(name, newcomerSpecialty);
  drawMetersHead();
  newcomerGoesIn();
  say(`Welcome to Glacia, ${name}! The colony now has ${roster.length} colonists, so it needs a little more air and water.`, 9);
  saveGame();
}
arrival.onArrive = () => showNameCard();
// a shuttle comes whenever the colony has reached a level that brings a newcomer, and they haven't arrived yet
function checkArrivals() {
  if (arrival.phase !== 'idle') return;
  for (const p of placed) if (p.calling && arrival.phase === 'idle' && !shuttleCalled) p.calling = false; // the call is answered: the dish goes back to listening
  if (roster.length - START_CREW < arrivalsDue(progress.level) + (progress.calls || 0)) {
    startArrival();
    say('A shuttle is coming in to land at the pad! Someone new is joining the colony.', 8);
  }
}
// tapping the meters header lists everyone in the colony
function drawMetersHead() {
  const head = metersEl.querySelector('.head');
  head.textContent = `${roster.length} colonists · changes every 10 seconds`;
}
metersEl.querySelector('.head').onclick = () => say('Your colonists: ' + roster.map(c => `${c.name} the ${SPECIALTIES[c.specialty].name}, ${jobSite(c) ? 'working at the ' + BUILDINGS[jobSite(c).type].name : 'inside the dome'}`).join('; ') + '. Tap a building to give someone a job.', 12);
metersEl.querySelector('.head').title = 'Tap to see who lives in your colony';

// ---------- jobs: tap a finished building to choose who works there ----------
const jobCard = document.createElement('div'); jobCard.id = 'jobCard'; jobCard.hidden = true;
jobCard.setAttribute('role', 'dialog'); jobCard.setAttribute('aria-label', 'Choose who works here');
document.body.append(jobCard);
function openBuilding(tile) {
  const site = buildingAt(tile);
  if (!site) return false;
  const b = BUILDINGS[site.type];
  cardSite = site.state === 'done' ? site : null;
  if (site.state !== 'done') { if (site.state === 'laying') say(`The ${b.name} is nearly finished: the builder bot is laying its ${b.corridor ? 'corridor' : 'conduit'}.`, 5); else showCancelCard(site); return true; }
  if (site.type === 'radioDish') { showDishCard(site); return true; }
  if (site.type === 'iceMelter' || site.type === 'electrolyzer') { showMelterCard(site.type); return true; }
  if (site.type === 'canteen') say(canteenNews(), 9); // what the kitchen is doing, and then the cook's job card
  if (!hasJobs(site.type)) { showPlainCard(site); return true; }
  showJobCard(site);
  return true;
}
// ---------- moving a finished building: tap it, then Move ----------
const MOVE_BTN = '<button type="button" data-act="move">✥ Move</button>';
let cardSite = null; // the building whose card is open
jobCard.addEventListener('click', e => { if (e.target.closest('[data-act="move"]') && cardSite) { jobCard.hidden = true; startMove(cardSite); } });
function startMove(site) {
  const ok = canMove(site);
  if (!ok.ok) { say(ok.why, 7); return; }
  if (placing) stopPlacing();
  if (choosing) setChoosing(false);
  if (hauling) setHauling(false);
  closeGoal(); buildMenu.hidden = true;
  moving = site; placing = site.type; turn = site.rot ?? 0; picked = null;
  fade(site.group, true); syncBuild(); showSourceRings(site.type);
  const b = BUILDINGS[site.type];
  say(b.source ? `Where should the ${b.name} go? It has to stay inside a glowing ring. Tap a spot, then ✓ Move here.`
    : b.refinery ? `Where should the ${b.name} go? The whole Fuel Refinery site moves with it. Tap a spot, then ✓ Move here.`
    : `Where should the ${b.name} go? Tap a spot, turn it with ⟳ Rotate, then ✓ Move here. Moving is free.`, 10);
}
// A building nobody works at still gets a card, so it can be moved.
function showPlainCard(site) {
  const b = BUILDINGS[site.type];
  jobCard.innerHTML = `
    <div class="big" aria-hidden="true">${b.icon || '🏗️'}</div>
    <h2>${b.name}</h2>
    <p>It runs by itself, so nobody needs to work here.</p>
    <div class="row">${MOVE_BTN}<button type="button" data-act="close">Close</button></div>`;
  jobCard.hidden = false;
  jobCard.querySelector('[data-act="close"]').onclick = () => { jobCard.hidden = true; };
}
function showJobCard(site) {
  const b = BUILDINGS[site.type], here = assignedTo(site);
  const best = JOBS[site.type].best.map(k => SPECIALTIES[k].name).join(' or ');
  jobCard.innerHTML = `
    <div class="big" aria-hidden="true">${b.icon}</div>
    <h2>${b.name}</h2>
    <p>${site.type === 'canteen' ? `Who should be the cook? Meals only happen when someone cooks them, and a ${best} ★ makes the healthiest meals.` : `Who should work here? Anyone makes it run faster, and a ${best} ★ is best.`}</p>
    <div class="who">${roster.map((c, i) => {
      const sp = SPECIALTIES[c.specialty], fit = isBestFit(site.type, c.specialty);
      return `<button type="button" class="person${c === here ? ' here' : ''}" data-i="${i}">
        <span class="ic" aria-hidden="true">${sp.icon}</span>
        <span class="tx"><b>${c.name}${fit ? ' ★' : ''}</b><small>${sp.name} · ${c === here ? 'works here now' : jobLine(c)}</small>${c === here ? '' : `<span class="fit">${fitNote(site.type, c.specialty)}</span>`}</span>
      </button>`;
    }).join('')}</div>
    <div class="row">${here ? '<button type="button" data-act="home">Nobody</button>' : ''}${MOVE_BTN}<button type="button" data-act="close">Close</button></div>`;
  jobCard.hidden = false;
  jobCard.querySelectorAll('.person').forEach(btn => btn.onclick = () => {
    const c = roster[+btn.dataset.i];
    if (c === here) { jobCard.hidden = true; return; }
    const was = jobSite(c);
    if (!assign(c, site)) { say(`${c.name} cannot find a way to the ${b.name}.`, 5); return; }
    jobCard.hidden = true;
    say(`${c.name} is off to ${JOBS[site.type].to} at the ${b.name}${was ? ` (leaving the ${BUILDINGS[was.type].name})` : ''}.${here ? ` ${here.name} heads back to the dome.` : ''} ${isBestFit(site.type, c.specialty) ? 'A perfect fit!' : ''}`, 8);
    saveGame();
  });
  const home = jobCard.querySelector('[data-act="home"]');
  if (home) home.onclick = () => { assign(here, null); jobCard.hidden = true; say(`${here.name} heads back to the dome.`, 5); saveGame(); };
  jobCard.querySelector('[data-act="close"]').onclick = () => { jobCard.hidden = true; };
}
addEventListener('keydown', e => { if (e.key === 'Escape') jobCard.hidden = true; });
// ---------- the Ice Melter: Fuel Refinery part 1 ----------
// Its card says what it is doing and why it is paused, and shows the meltwater tank. It updates while it is open.
let melterOpen = false, melterHtml = '', refineryCard = 'iceMelter';
const gauge = (n, of, label, cls = '') => `<span class="gauge" aria-hidden="true"><span class="fill${cls}" style="width:${Math.round(n / of * 100)}%"></span></span><small>${label} ${n} / ${of}</small>`;
function drawMelterCard() {
  const split = refineryCard === 'electrolyzer';
  const st = split ? splitterStatus() : melterStatus(), b = BUILDINGS[refineryCard], n = Math.floor(refinery.meltwater), h = Math.floor(refinery.h2);
  const help = split
    ? (st.running ? `It splits 1 meltwater every ${SPLIT_TIME} seconds into 2 hydrogen and 1 oxygen, and uses ${POWER_USE.electrolyzer} power.` : SPLITTER_HELP[st.key] || '')
    : (st.running ? `It melts 1 ice from storage every ${MELT_TIME} seconds and uses ${POWER_USE.iceMelter} power.` : MELTER_HELP[st.key] || '');
  const tanks = split
    ? `<div class="melt">${gauge(n, MELT_TANK, 'Meltwater in')}</div><div class="melt">${gauge(h, H2_TANK, 'Hydrogen (H₂) buffer', ' h2')}</div><div class="melt">${gauge(Math.floor(refinery.o2), O2_TANK, 'Oxygen (O₂) tank', ' ox')}</div>
       <p class="o2 ${st.running && refinery.o2 >= O2_TANK ? 'on' : ''}"><b>+O₂</b> ${refinery.o2 < O2_TANK ? 'Rockets burn a little less oxygen than water gives. Once the oxygen tank is full, the spare oxygen tops up the colony\'s air.' : st.running ? `The oxygen tank is full, so the spare oxygen is topping up the air (+${(O2_AIR / SPLIT_TIME * 60).toFixed(0)} a minute).` : 'The oxygen tank is full. The spare oxygen tops up the air while it runs.'}</p>`
    : `<div class="melt">${gauge(n, MELT_TANK, 'Meltwater')}</div>`;
  const html = `
    <div class="big" aria-hidden="true">${b.icon}</div>
    <h2>${b.name}</h2>
    <p class="sub">Fuel Refinery · part ${split ? 2 : 1} of 5</p>
    <p class="status ${st.running ? 'on' : 'off'}"><i aria-hidden="true"></i>${st.text}</p>
    <p>${help}</p>
    ${tanks}
    <p class="sci"><span aria-hidden="true">🔬</span> ${b.fact}</p>
    <div class="row">${MOVE_BTN}<button type="button" data-act="close">Close</button></div>`;
  if (html === melterHtml && !jobCard.hidden) return;
  melterHtml = html; jobCard.innerHTML = html; jobCard.classList.add('melter');
  jobCard.querySelector('[data-act="close"]').onclick = () => { jobCard.hidden = true; };
}
function showMelterCard(type = 'iceMelter') { refineryCard = type; melterOpen = true; melterHtml = ''; drawMelterCard(); jobCard.hidden = false; }
// (the job card is shared: once something else is drawn in it, or it is closed, the Ice Melter stops redrawing it)
new MutationObserver(() => { if (jobCard.hidden || !jobCard.querySelector('.melt')) { melterOpen = false; jobCard.classList.remove('melter'); } }).observe(jobCard, { attributes: true, attributeFilter: ['hidden'], childList: true });
// ---------- the Radio Dish: the player calls a shuttle, and a new colonist arrives ----------
// The dome has room for 6 colonists, and every finished Habitat Pod makes room for 2 more.
const room = beds; // beds in the dome plus every finished home
var shuttleCalled = false; // a call has gone out, and the shuttle has not landed yet
function showDishCard(site) {
  const ROOM = room(), full = roster.length >= ROOM, busy = arrival.phase !== 'idle' || shuttleCalled;
  const note = busy ? 'A shuttle is on its way right now. Watch the landing pad!'
    : full ? `Every bed is taken: ${roster.length} colonists live here already. Build a Habitat Pod to make room for 2 more!`
    : `Send a message to the supply ship. A shuttle will bring someone new to live here. (${roster.length} of ${ROOM} beds are taken.)`;
  jobCard.innerHTML = `
    <div class="big" aria-hidden="true">📡</div>
    <h2>Radio Dish</h2>
    <p>${note}</p>
    <div class="row">${busy || full ? '' : '<button type="button" class="go" data-act="call">📡 Call a shuttle</button>'}${MOVE_BTN}<button type="button" data-act="close">Close</button></div>`;
  jobCard.hidden = false;
  const call = jobCard.querySelector('[data-act="call"]');
  if (call) call.onclick = () => {
    jobCard.hidden = true;
    site.calling = true; shuttleCalled = true;
    say('The dish tips up to the sky and sends a radio message to the supply ship...', 6);
    setTimeout(() => { // the message takes a moment to get there, then the shuttle sets off
      progress.calls = (progress.calls || 0) + 1; shuttleCalled = false;
      checkArrivals(); drawMissions(); saveGame();
    }, 5000);
  };
  jobCard.querySelector('[data-act="close"]').onclick = () => { jobCard.hidden = true; };
}

// ---------- crystal samples and the Science Journal ----------
// the crystal or spire under the pointer: anywhere on it (even its tip), or on the snow right beside it
const tappedCluster = t => clusterOnRay(grid.ray, island.position.y) || clusterNear(t.x, t.z);
// a cluster counts as scouted if the snow right round it has been explored (its very centre can sit under the soft edge of the fog)
const clusterScouted = c => { const r = (c.r || 1) + 1.5; if (isExplored(c.x, c.z)) return true; for (let a = 0; a < 8; a++) if (isExplored(c.x + Math.cos(a * Math.PI / 4) * r, c.z + Math.sin(a * Math.PI / 4) * r)) return true; return false; };
const mineralKnown = k => !!(progress.samples && progress.samples.count[k]);
// Tapping a crystal cluster sends a free hauler bot to chip off a sample and bring it home.
function sampleFrom(tile) {
  const c = tappedCluster(tile);
  if (!c) return false;
  if (!clusterScouted(c)) { say('Those crystals are out in ground nobody has scouted yet. Send your buddy scouting near them first, then a hauler bot can go for a sample.', 7); return true; }
  const name = mineralKnown(c.mineral) ? `the ${MINERALS[c.mineral].name}` : 'these crystals';
  if (sampled(c) || c.pending) { say(`You already have a sample from ${name}. Try another cluster, or a different colour!`, 6); return true; }
  if (!canHaul()) { say('All the hauler bots are busy. When one is home, tap the crystals again.', 5); return true; }
  const h = sendHaulerSample({ x: c.x, z: c.z, color: MINERALS[c.mineral].hex, sample: c });
  if (!h) { say('A hauler bot cannot reach those crystals.', 5); return true; }
  c.pending = true;
  if (controls.autoRotate) { controls.autoRotate = false; syncSpin(); }
  say(`${haulers.length > 1 ? 'Hauler ' + h.number : 'The hauler bot'} is off to chip a small sample from ${name}. Back at the base, it goes in the Science Journal.`, 7);
  syncHaul();
  return true;
}
work.onSample = c => {
  c.pending = false;
  const m = MINERALS[c.mineral], r = addSample(c);
  say(r.first ? `New crystal! The sample is ${m.name} ${m.icon}. Open the Journal to read about it. +${r.points} ⭐`
              : `Another ${m.name} sample for the Journal. More data! +${r.points} ⭐`, 9);
  pointsTag.classList.add('bump'); setTimeout(() => pointsTag.classList.remove('bump'), 450);
  if (r.first) {
    journalBtn.classList.add('new');
    const unlocked = Object.values(BUILDINGS).find(b => b.unlock === c.mineral);
    if (unlocked) setTimeout(() => say(`The ${m.name} sample unlocked a blueprint: the ${unlocked.name} ${unlocked.icon}! Press Build to find it.`, 10), 9000);
  }
  drawMissions(); saveGame();
};
const journalBtn = document.createElement('button'); journalBtn.type = 'button'; journalBtn.className = 'good journalTag';
journalBtn.innerHTML = '<span class="icon" aria-hidden="true">📔</span><span>Journal</span>'; journalBtn.title = 'Science Journal';
stockBar.append(journalBtn);
const journal = document.createElement('div'); journal.id = 'journal'; journal.hidden = true;
journal.setAttribute('role', 'dialog'); journal.setAttribute('aria-label', 'Science Journal');
document.body.append(journal);
let journalPage = 0;
function drawJournal() {
  const pages = journalPages(), page = pages[journalPage];
  const open = pages.reduce((n, p) => n + p.cards.filter(c => c.open).length, 0), all = pages.reduce((n, p) => n + p.cards.length, 0);
  journal.innerHTML = `
    <div class="top"><h2>📔 Science Journal</h2><span class="count">${open} of ${all} cards</span><button type="button" class="x" aria-label="Close">✕</button></div>
    <div class="tabs" role="tablist">${pages.map((p, i) => `<button type="button" role="tab" aria-selected="${i === journalPage}" data-p="${i}">${p.title} <small>${p.cards.filter(c => c.open).length}/${p.cards.length}</small></button>`).join('')}</div>
    <p class="note">${page.note}</p>
    <div class="cards">${page.cards.map(c => c.open
      ? `<div class="fact"${c.color ? ` style="--glow:${c.color}"` : ''}><div class="ic" aria-hidden="true">${c.icon}</div><b>${c.title}</b>${c.extra ? `<small>${c.extra}</small>` : ''}<p>${c.text}</p></div>`
      : `<div class="fact locked"><div class="ic" aria-hidden="true">?</div><b>???</b><p>${c.how}</p></div>`).join('')}</div>`;
  journal.querySelector('.x').onclick = () => { journal.hidden = true; };
  journal.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { journalPage = +b.dataset.p; drawJournal(); });
}
journalBtn.onclick = () => {
  if (!journal.hidden) { journal.hidden = true; return; }
  journalBtn.classList.remove('new'); closeGoal(); drawJournal(); journal.hidden = false; toast.hidden = true;
  progress.journalOpened = true;
};
addEventListener('keydown', e => { if (e.key === 'Escape') journal.hidden = true; });

// ---------- save and load ----------
document.getElementById('newGame').onclick = () => {
  if (confirm('Start a brand new colony? The one you have now will be gone for good.')) newGame();
};
loadGame().then(({ loaded, unfinished }) => {
  for (const site of unfinished) sendBuilder(site);   // the builder bot carries on where it left off
  for (const good of Object.keys(stock)) addStock(good, 0); // refresh the counters
  syncScout(); drawMissions(); drawMetersHead();
  checkGoal(); openGoal(loaded ? 'Welcome back! ' : ''); // the Island Goal greets every start
  startAutosave(10);
});

// What the Canteen is doing: serving meals needs power and vegetables from a Greenhouse.
function canteenNews() {
  const pct = Math.round(MEAL * 100), site = placed.find(p => p.type === 'canteen'), cook = canteenCook();
  const greens = placed.some(p => p.type === 'greenhouse' && p.state === 'done');
  if (mealsServed()) return `${cook.name} is cooking hot meals from the Greenhouse vegetables, so every colonist with a job works ${Math.round(mealBonus() * 100)}% harder.`;
  if (site && site.powered === false) return 'The kitchen is paused: it needs power. Build more solar panels.';
  if (!cook) {
    const walking = site && assignedTo(site);
    if (walking) return `${walking.name} is on the way to the kitchen, walking through the corridors.`;
    return `The kitchen needs a cook! Tap the Canteen and give a colonist the job.${greens ? '' : ' The cook will need vegetables too, so build a Greenhouse.'}`;
  }
  if (!greens) return `${cook.name} needs vegetables to cook! Build a Greenhouse, and well-fed colonists will work ${pct}% harder at their jobs.`;
  return 'The kitchen is paused: the Greenhouse has no power. Build more solar panels.';
}
function movedIn(site) { // a moved building is finished at its new spot
  site.from = null; site.pack = null;
  returnToWork(site);
  say(`The ${BUILDINGS[site.type].name} is in its new spot and running again!`, 8);
  syncBuild(); saveGame();
}
crew.onStage = (site, k) => { if (site.from) return; const b = BUILDINGS[site.type]; say(`${b.name}, step ${k + 1} of ${b.stages.length}: ${b.stages[k]}.`, 6); };
crew.onDone = site => site.from ? movedIn(site) : site.type === 'electrolyzer' ? say(`The Electrolyzer is running! ${BUILDINGS.electrolyzer.fact} Tap it to see the hydrogen it is saving up.`, 14) : site.type === 'iceMelter' ? say(`The Ice Melter is running! It turns ice from storage into meltwater for the Fuel Refinery. ${BUILDINGS.iceMelter.fact} Tap it to see how it is doing.`, 14) : site.type === 'canteen' ? say(`Canteen is open! ${BUILDINGS.canteen.fact} ${canteenNews()}`, 14) : site.type === 'storage' ? (Object.keys(GOODS).forEach(showCount), say(`Storage Depot is running! The store now holds ${Object.keys(GOODS).map(g => capacity(g) + ' ' + GOODS[g].label.toLowerCase()).join(', ')}. ${BUILDINGS.storage.fact}`, 12)) : say(`${BUILDINGS[site.type].name} is running! ${BUILDINGS[site.type].fact}${hasJobs(site.type) ? ' Tap it to give a colonist a job there.' : ''}`, 12);

// Scouting: press Scout, then tap up to 3 places on the snow. The buddy visits and scans each one in turn.
// Tap a chosen place again to take it off the list. Press Go! (or pick a third place) to send it.
const cancelBtn = document.createElement('button');
cancelBtn.type = 'button'; cancelBtn.id = 'scoutCancel'; cancelBtn.textContent = 'Cancel'; cancelBtn.hidden = true;
scoutBtn.before(cancelBtn);
const stops = [];             // the tiles picked so far
const markers = [];           // a numbered ring on the snow for each stop
function numberSprite(n) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; // drawn large so the small badge stays crisp
  const c = cv.getContext('2d');
  c.fillStyle = '#41c9ee'; c.beginPath(); c.arc(64, 64, 56, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#d9fbff'; c.lineWidth = 8; c.stroke();
  c.fillStyle = '#10202c'; c.font = '700 80px Fredoka, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(n), 64, 68);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, sizeAttenuation: false })); // same size on screen however far away
  sp.scale.setScalar(0.032); sp.position.y = 1.45; sp.renderOrder = 10; // about the size of a button label on screen
  return sp;
}
function redrawMarkers() {
  clearMarkers();
  stops.forEach((t, i) => {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(aim.geometry, aim.material); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 9;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.3, 6), new THREE.MeshBasicMaterial({ color: 0x8ff3ff }));
    stem.position.y = 0.65;
    g.add(ring, stem, numberSprite(i + 1)); g.position.set(t.x, 0.14, t.z);
    island.add(g); markers.push(g);
  });
}
function clearMarkers() { while (markers.length) island.remove(markers.pop()); }
function dropMarker(i) { if (markers[i]) markers[i].visible = false; } // a stop's marker disappears once it has been scanned
function setChoosing(on) {
  if (on) { stopPlacing(); buildMenu.hidden = true; syncBuild(); if (hauling) setHauling(false); }
  choosing = on; stops.length = 0; redrawMarkers();
  if (!on) aim.visible = false;
  if (on) say(`Tap up to ${MAX_STOPS} places on the snow for your buddy to scout. The ring shows how far it can scan.`, 12);
  syncScout();
}
function addStop(tile) {
  const same = stops.findIndex(t => Math.hypot(t.x - tile.x, t.z - tile.z) < 1.2); // only a tap right on a stop removes it
  if (same >= 0) { stops.splice(same, 1); redrawMarkers(); syncScout(); say(`Stop removed. ${stops.length ? 'Tap a new place, or press Go!' : 'Tap a place on the snow.'}`, 5); return; } // tapping a chosen place again removes it
  const from = stops.length ? stops[stops.length - 1] : buddyAt();
  if (!canReach(from, tile)) { say('Your buddy cannot get there. Try another place.', 5); return; }
  stops.push(tile); redrawMarkers(); syncScout();
  if (stops.length >= MAX_STOPS) go();
  else say(`Stop ${stops.length} set. Tap ${stops.length === 1 ? 'another place, or' : 'one more place, or'} press Go!`, 8);
}
function go() {
  if (!startScoutRoute(stops.map(t => ({ x: t.x, z: t.z })))) { say('Your buddy cannot get there. Try another place.', 5); return; }
  choosing = false; aim.visible = false; follow = true;
  if (controls.autoRotate) { controls.autoRotate = false; syncSpin(); }
  syncScout();
}
scoutBtn.onclick = () => {
  if (choosing) { if (stops.length) go(); else say('Tap a place on the snow for your buddy to scout, or press ✕ Cancel.', 5); }
  else if (canScout()) setChoosing(true);
};
cancelBtn.onclick = () => {
  if (choosing) { setChoosing(false); say('Scouting cancelled. Nothing was sent.', 4); return; }
  if (recallBuddy()) follow = false;
};

// ---------- hauling: press Haul, tap up to 3 found spots, then Go! ----------
// The hauler drives to each spot in turn, loads up, and brings it all home in one trip.
const haulBtn = document.getElementById('haul');
const haulCancel = document.createElement('button');
haulCancel.type = 'button'; haulCancel.className = 'cancelSmall'; haulCancel.textContent = 'Cancel'; haulCancel.hidden = true;
haulBtn.before(haulCancel);
let hauling = false;            // true while the player is picking spots to haul from
const haulStops = [];           // the spots picked so far
const haulMarks = [];           // numbered rings over them
const haulRings = [];           // soft rings over every spot that can be hauled from, while picking
const haulRingMat = new THREE.MeshBasicMaterial({ color: 0xffb46a, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
const haulable = () => spots.filter(s => s.found && goodFor(s.kind));
function drawHaulMarks() {
  while (haulMarks.length) island.remove(haulMarks.pop());
  while (haulRings.length) island.remove(haulRings.pop());
  if (!hauling) return;
  for (const s of haulable()) {
    const r = new THREE.Mesh(new THREE.RingGeometry(2.0, 2.25, 40), haulRingMat); r.rotation.x = -Math.PI / 2;
    r.position.set(s.x, 0.15, s.z); r.renderOrder = 9; island.add(r); haulRings.push(r);
  }
  haulStops.forEach((s, i) => { const sp = numberSprite(i + 1); sp.position.set(s.x, 3.2, s.z); island.add(sp); haulMarks.push(sp); });
}
function syncHaul() {
  const free = freeHaulers().length;
  haulBtn.disabled = !free && !hauling;
  const out = outHaulers().length;
  haulBtn.textContent = hauling ? (haulStops.length ? `Go! (${haulStops.length} ${haulStops.length === 1 ? 'spot' : 'spots'})` : 'Tap a spot')
    : !free ? 'All hauling…' : haulers.length > 1 ? `Haul (${free} free)` : 'Haul';
  haulBtn.classList.toggle('ready', hauling && haulStops.length > 0);
  haulBtn.classList.toggle('choosing', hauling && !haulStops.length);
  haulCancel.hidden = !(hauling || out);
  haulCancel.textContent = hauling ? '✕ Cancel' : out > 1 ? '✕ Recall haulers' : '✕ Recall hauler';
}
function setHauling(on, first = null) {
  if (on) { stopPlacing(); buildMenu.hidden = true; syncBuild(); if (choosing) setChoosing(false); }
  hauling = on; haulStops.length = 0;
  if (on && !haulable().length) { hauling = false; say('Nothing to haul yet. Scout first to find an ice field, an algae pool or glow crystals.', 8); }
  else if (on) {
    if (first) haulStops.push(first);
    say(first ? `${KINDS[first.kind].name} picked. Tap up to ${MAX_HAUL - 1} more glowing spots, or press Go!` : `Tap up to ${MAX_HAUL} of the glowing spots to haul from, then press Go!`, 10);
  }
  drawHaulMarks(); syncHaul();
}
function addHaulStop(tile) {
  const spot = spots.find(s => s.found && Math.hypot(s.x - tile.x, s.z - tile.z) < 2.2);
  if (!spot) { say('Tap one of the glowing spots.', 4); return; }
  if (!goodFor(spot.kind)) { say(`There is nothing to carry from a ${KINDS[spot.kind].name.toLowerCase()}. Build a Geothermal Plant beside it to make power.`, 6); return; }
  const i = haulStops.indexOf(spot);
  if (i >= 0) { haulStops.splice(i, 1); drawHaulMarks(); syncHaul(); return; } // tap again to take it off
  if (isFull(goodFor(spot.kind))) { say(fullMsg(goodFor(spot.kind)), 8); return; }
  const from = haulStops.length ? haulStops[haulStops.length - 1] : haulerAt();
  if (!haulerCanReach(from, spot)) { say('The hauler bot cannot reach that spot.', 4); return; }
  haulStops.push(spot); drawHaulMarks(); syncHaul();
  if (haulStops.length >= MAX_HAUL) haulGo();
  else say(`${KINDS[spot.kind].name} picked. Tap another glowing spot, or press Go!`, 8);
}
function haulGo() {
  const list = [...haulStops];
  hauling = false; haulStops.length = 0; drawHaulMarks();
  const h = sendHaulerRoute(list);
  if (!h) { say('The hauler bot cannot get there. Try other spots.', 5); syncHaul(); return; }
  if (controls.autoRotate) { controls.autoRotate = false; syncSpin(); }
  say(`${haulers.length > 1 ? 'Hauler ' + h.number : 'The hauler bot'} is off to ${list.length === 1 ? 'the ' + KINDS[list[0].kind].name.toLowerCase() : list.length + ' spots'}. It will bring everything home in one trip.`, 6);
  syncHaul();
}
haulBtn.onclick = () => {
  if (hauling) { if (haulStops.length) haulGo(); else say('Tap one of the glowing spots to haul from, or press ✕ Cancel.', 5); }
  else if (canHaul()) setHauling(true);
};
haulCancel.onclick = () => {
  if (hauling) { setHauling(false); say('Hauling cancelled. Nothing was sent.', 4); return; }
  const n = recallHaulers();
  if (n) say(`Haul cancelled: ${n > 1 ? n + ' hauler bots are' : 'the hauler bot is'} heading home. Anything already loaded still gets delivered.`, 7);
  syncHaul();
};
// a recalled sample trip can be tapped again
work.onRecall = dropped => { for (const s of dropped) if (s.sample) s.sample.pending = false; };
// tapping a found spot outside any mode is a shortcut: it starts a haul with that spot picked
function collectFrom(tile) {
  const spot = spots.find(s => s.found && Math.hypot(s.x - tile.x, s.z - tile.z) < 2.2);
  if (!spot) return;
  if (!goodFor(spot.kind)) { say(`There is nothing to carry from a ${KINDS[spot.kind].name.toLowerCase()}. Build a Geothermal Plant beside it to make power.`, 6); return; }
  if (isFull(goodFor(spot.kind))) { say(fullMsg(goodFor(spot.kind)), 8); return; }
  if (!canHaul()) { say(haulers.length > 1 ? 'All the hauler bots are busy. Wait until one is home again.' : 'The hauler bot is busy. Wait until it is home again.', 4); return; }
  setHauling(true, spot);
}
work.onChange = () => syncHaul();
work.onTripDone = cargo => {
  const sum = {}, left = {};
  for (const c of cargo) if (c.good) { const k = c.kept ?? c.amount; sum[c.good] = (sum[c.good] || 0) + k; if (k < c.amount) left[c.good] = (left[c.good] || 0) + c.amount - k; }
  if (!Object.keys(sum).length) return; // a science trip: the sample has its own message
  const got = Object.entries(sum).filter(([, n]) => n > 0).map(([g, n]) => `+${n} ${GOODS[g].label} ${GOODS[g].icon}`).join('  ');
  const lost = Object.keys(left);
  if (!lost.length) { say('Delivered! ' + got, 6); return; }
  say(`${got ? 'Delivered! ' + got + '. ' : ''}The store is full, so ${lost.map(g => left[g] + ' ' + GOODS[g].label.toLowerCase()).join(' and ')} had to be left behind. Build a Storage Depot to hold more!`, 10);
};
syncHaul();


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
  // the drifting flakes stay around whatever you are looking at
  sparkles.position.set(controls.target.x, -((t * 0.3 * m) % 6), controls.target.z);
  updateBuddy(t, dt * m);
  updateHauler(t, dt * m);
  updateShuttle(t, dt * m);
  updateWorkers(t, dt * m);
  updateBuilder(t, dt * m);
  updateBuildings(t * m, dt * m);
  updateLife(dt * m);
  updateMeters(dt);
  updateHealth(dt * m, progress.level + 1);
  updateRefinery(dt * m);
  updateMissions(dt);
  placeSiteBar();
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
window.__planit = { openBuilding, sampleFrom, journalBtn, assign, buildingAt, workerFigures, roster, arrival, startArrival, progress, saveGame, loadGame, startScoutRoute, grid, camera, controls, island, tick, blockers, spots, scout, buddy, startScoutAt, hauler, haulers, addHauler, work, sendHauler, sendHaulerRoute, stock, builder, crew, placed, BUILDINGS, checkPlace, place, sendBuilder, addStock, showSourceRings, life, placeAt, buildHere, turnBuilding, startMove }; // handy for testing from the browser console
