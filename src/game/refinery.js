// The Fuel Refinery at work. Part 1, the Ice Melter, takes ice from storage and melts it into meltwater, which waits
// in its tank for the Electrolyzer (part 2). The Electrolyzer uses a lot of electricity to split each meltwater into
// 2 hydrogen and 1 oxygen (each water molecule, H2O, has 2 hydrogen atoms and 1 oxygen atom). The hydrogen waits in a
// small buffer for the Gas Chiller (part 3). The oxygen fills its own, smaller tank first: a rocket engine burns a
// little less oxygen than water gives (it runs "fuel-rich"), so once that tank is full the spare oxygen goes into the
// colony's air.
// A refinery part only works while it has power, and it pauses whenever the colony needs help (any health check red):
// looking after the colonists always comes first. Nothing is ever lost while it waits.
import { placed } from './buildings.js';
import { stock, addStock, TEST_MODE } from './inventory.js';
import { colonyHealthy } from './health.js';
import { life } from './life.js';

export const MELT_TIME = 4;      // seconds to melt one ice
export const MELT_TANK = 40;     // meltwater the Ice Melter's tank holds

export const SPLIT_TIME = 4;     // seconds to split one meltwater (keeps pace with the Ice Melter)
export const H2_TANK = 60;       // hydrogen the Electrolyzer's buffer holds (for the Gas Chiller)
export const O2_TANK = 24;       // oxygen its tank holds (a bit less than half the hydrogen: rockets run fuel-rich)
export const O2_AIR = 0.6;       // air each split adds once the oxygen tank is full (about 2 colonists' breathing while it runs)

export const refinery = { meltwater: 0, timer: 0, h2: 0, o2: 0, splitTimer: 0, loaded: false }; // loaded: a meltwater is in the cell being split

const melter = () => placed.find(p => p.type === 'iceMelter' && p.state === 'done') || null;

// What the Ice Melter is doing right now: { key, text, running }.
export function melterStatus(p = melter()) {
  if (!p) return { key: 'none', text: 'Not built yet', running: false };
  if (!colonyHealthy()) return { key: 'health', text: 'Paused: colony needs help', running: false };
  if (p.powered === false) return { key: 'power', text: 'Paused: not enough power', running: false };
  if (refinery.meltwater >= MELT_TANK) return { key: 'full', text: 'Meltwater tank full: waiting for the Electrolyzer', running: false };
  if (!TEST_MODE && stock.ice < 1) return { key: 'ice', text: 'Paused: no ice in storage', running: false };
  return { key: 'melting', text: 'Melting ice', running: true };
}
// One line on why it is paused and what fixes it (for the tap card).
export const MELTER_HELP = {
  health: 'It waits while any Colony health check is red. Tap the Health row to see what needs fixing.',
  power: 'It needs 2 power. Build more solar panels, or a Geothermal Plant by a steam vent.',
  ice: 'Send a hauler to an ice field to bring more ice home.',
  full: 'The Electrolyzer, Fuel Refinery part 2, uses this meltwater. It unlocks at colony level 2 (Base): build it next to the Ice Melter.',
};
const splitter = () => placed.find(p => p.type === 'electrolyzer' && p.state === 'done') || null;
// What the Electrolyzer is doing right now: { key, text, running }.
export function splitterStatus(p = splitter()) {
  if (!p) return { key: 'none', text: 'Not built yet', running: false };
  if (!colonyHealthy()) return { key: 'health', text: 'Paused: colony needs help', running: false };
  if (p.powered === false) return { key: 'power', text: 'Paused: not enough power', running: false };
  if (!refinery.loaded && refinery.h2 + 2 > H2_TANK) return { key: 'full', text: 'Hydrogen buffer full: waiting for the Gas Chiller', running: false };
  if (!refinery.loaded && refinery.meltwater < 1) return { key: 'dry', text: 'Paused: waiting for meltwater', running: false };
  return { key: 'splitting', text: 'Splitting water', running: true };
}
export const SPLITTER_HELP = {
  health: 'It waits while any Colony health check is red. Tap the Health row to see what needs fixing.',
  power: 'It needs 4 power: splitting water takes a lot of electricity. Build more solar panels, or a Geothermal Plant by a steam vent.',
  dry: 'The Ice Melter makes its meltwater. Check the Ice Melter has power and there is ice in storage.',
  full: 'The Gas Chiller, Fuel Refinery part 3, will chill this hydrogen into liquid fuel. It unlocks at colony level 3 (Village).',
};

export function updateRefinery(dt) {
  updateSplitter(dt);
  const p = melter();
  for (const q of placed) if (q.type === 'iceMelter') { q.melting = false; q.meltFrac = refinery.meltwater / MELT_TANK; }
  if (!p) return;
  const st = melterStatus(p);
  p.melting = st.running;
  if (!st.running) return;
  refinery.timer += dt;
  while (refinery.timer >= MELT_TIME && refinery.meltwater < MELT_TANK && (TEST_MODE || stock.ice >= 1)) {
    refinery.timer -= MELT_TIME;
    addStock('ice', -1);
    refinery.meltwater += 1;
  }
  if (refinery.meltwater >= MELT_TANK) refinery.timer = 0;
  p.meltFrac = refinery.meltwater / MELT_TANK;
}

function updateSplitter(dt) {
  for (const q of placed) if (q.type === 'electrolyzer') q.splitting = false;
  life.extraAir = 0;
  const p = splitter();
  if (!p) return;
  const st = splitterStatus(p);
  p.splitting = st.running;
  if (!st.running) return; // a half-split meltwater just waits in the cell
  if (refinery.o2 >= O2_TANK) life.extraAir = O2_AIR / SPLIT_TIME; // once its oxygen tank is full, the spare oxygen tops up the air
  if (!refinery.loaded) { refinery.meltwater -= 1; refinery.loaded = true; refinery.splitTimer = 0; }
  refinery.splitTimer += dt;
  if (refinery.splitTimer >= SPLIT_TIME) {
    refinery.h2 = Math.min(H2_TANK, refinery.h2 + 2); // 2 hydrogen for every 1 oxygen
    refinery.o2 = Math.min(O2_TANK, refinery.o2 + 1);
    refinery.loaded = false; refinery.splitTimer = 0;
  }
}

export const refinerySnapshot = () => ({ meltwater: Math.min(MELT_TANK, refinery.meltwater + (refinery.loaded ? 1 : 0)), h2: refinery.h2, o2: refinery.o2 });
export function restoreRefinery(data) {
  refinery.meltwater = data && Number.isFinite(data.meltwater) ? Math.max(0, Math.min(MELT_TANK, data.meltwater)) : 0;
  refinery.h2 = data && Number.isFinite(data.h2) ? Math.max(0, Math.min(H2_TANK, data.h2)) : 0;
  refinery.o2 = data && Number.isFinite(data.o2) ? Math.max(0, Math.min(O2_TANK, data.o2)) : 0;
  refinery.timer = 0; refinery.splitTimer = 0; refinery.loaded = false;
}
