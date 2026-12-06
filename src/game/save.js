// Saving and loading the colony. It saves itself every few seconds and whenever the page is closed or hidden,
// into the browser's own storage on this device. (A tablet and a PC each keep their own colony.)
// Test mode (?test) keeps a separate save, so testing never touches the real colony.
import { stock, TEST_MODE } from './inventory.js';
import { life } from './life.js';
import { spots, revealNow } from './resources.js';
import { placed, restoreBuilding, reserveGround, releaseGround, BUILDINGS, setCorridorRules, CORRIDOR_RULES } from './buildings.js';
import { fogSnapshot, fogRestore } from './fog.js';
import { grid } from '../grid.js';
import { progress } from './missions.js';
import { roster, setRoster } from './colonists.js';
import { haulers, addHauler } from '../world/hauler.js';
import { relinkJobs } from './jobs.js';
import { goalSnapshot, restoreGoal } from './islands.js';
import { refinerySnapshot, restoreRefinery } from './refinery.js';

const KEY = TEST_MODE ? 'planit-test-save-v1' : 'planit-save-v1';
const VERSION = 1;
let enabled = true; // switched off while starting a new game, so the old colony is not saved back

function snapshot() {
  return {
    v: VERSION, savedAt: Date.now(),
    stock: { ...stock },
    life: { air: life.air, water: life.water, battery: life.battery },
    found: spots.map((s, i) => (s.found ? i : -1)).filter(i => i >= 0),
    buildings: placed.map(p => ({ type: p.type, i: p.tile.i, j: p.tile.j, done: p.state === 'done', ...(p.refinery ? { dir: p.refinery.dir } : {}), ...(p.rot != null ? { rot: p.rot } : {}), ...(p.from && p.state !== 'done' ? { from: p.from } : {}), ...(p.cr ? { cr: p.cr } : {}) })),
    fog: fogSnapshot(),
    colonists: roster.map(c => ({ ...c })),
    haulers: haulers.length,
    missions: { done: progress.done, points: progress.points, level: progress.level, hauled: progress.hauled, samples: progress.samples, calls: progress.calls || 0, journalOpened: !!progress.journalOpened },
    goal: goalSnapshot(),
    refinery: refinerySnapshot(),
  };
}

export function saveGame() {
  if (!enabled) return false;
  try { localStorage.setItem(KEY, JSON.stringify(snapshot())); return true; }
  catch (e) { console.warn('Could not save the colony', e); return false; }
}

// Load the saved colony, if there is one. Returns a promise of { loaded, unfinished } where
// `unfinished` lists building sites that still need the builder bot.
export async function loadGame() {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { data = null; }
  if (!data || data.v !== VERSION) return { loaded: false, unfinished: [] };
  if (data.fog) await fogRestore(data.fog);                       // explored ground first: buildings need it
  for (const i of data.found || []) if (spots[i]) revealNow(spots[i]);
  if (!TEST_MODE && data.stock) Object.assign(stock, data.stock);
  if (data.life) Object.assign(life, data.life);
  if (data.colonists && data.colonists.length) setRoster(data.colonists);
  while (haulers.length < (data.haulers || 1)) if (!addHauler({ rollOut: false })) break;
  if (data.missions) Object.assign(progress, { ...data.missions, done: [...(data.missions.done || [])], hauled: { ...progress.hauled, ...(data.missions.hauled || {}) } });
  restoreGoal(data.goal);
  restoreRefinery(data.refinery);
  const unfinished = [];
  reserveGround(data.buildings || []);
  for (const b of data.buildings || []) {
    const tile = grid.byKey.get(b.i + ',' + b.j);
    setCorridorRules(b.cr || 1); // a home's corridor is laid out by the rules it was built under (older saves: rules 1)
    let site = tile && restoreBuilding(b.type, tile, b.done, b.dir, Number.isInteger(b.rot) ? b.rot : null);
    // a building that was on the move: if it no longer fits at its new spot, it stays (finished) where it came from
    const from = b.from && Number.isInteger(b.from.i) && Number.isInteger(b.from.j) ? b.from : null;
    if (site && !b.done && from) site.from = { i: from.i, j: from.j, rot: from.rot | 0, dir: from.dir || null };
    if (!site && from && grid.byKey.get(from.i + ',' + from.j)) { site = restoreBuilding(b.type, grid.byKey.get(from.i + ',' + from.j), true, from.dir, from.rot | 0); if (site) continue; }
    // if a building no longer fits where it stood (a newer, bigger version), give back what it cost
    if (!site && BUILDINGS[b.type] && !TEST_MODE) for (const [good, n] of Object.entries(BUILDINGS[b.type].cost)) stock[good] = (stock[good] || 0) + n;
    if (site && !b.done) unfinished.push(site);
  }
  setCorridorRules(CORRIDOR_RULES);
  releaseGround();
  relinkJobs(); // workers back at their buildings
  return { loaded: true, unfinished };
}

// Start over: forget the saved colony and reload the page.
export function newGame() {
  enabled = false;
  try { localStorage.removeItem(KEY); } catch (e) { /* nothing saved */ }
  location.reload();
}

export function startAutosave(seconds = 10) {
  setInterval(saveGame, seconds * 1000);
  addEventListener('pagehide', saveGame);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveGame(); });
}
