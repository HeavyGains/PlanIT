// The Fuel Refinery at work. Part 1, the Ice Melter, takes ice from storage and melts it into meltwater, which waits
// in its tank for the Electrolyzer (part 2) to split it into hydrogen and oxygen.
// A refinery part only works while it has power, and it pauses whenever the colony needs help (any health check red):
// looking after the colonists always comes first. Nothing is ever lost while it waits.
import { placed } from './buildings.js';
import { stock, addStock, TEST_MODE } from './inventory.js';
import { colonyHealthy } from './health.js';

export const MELT_TIME = 4;      // seconds to melt one ice
export const MELT_TANK = 40;     // meltwater the Ice Melter's tank holds

export const refinery = { meltwater: 0, timer: 0 };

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
  full: 'The Electrolyzer, Fuel Refinery part 2, will use this meltwater. It unlocks at colony level 2 (Base).',
};

export function updateRefinery(dt) {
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

export const refinerySnapshot = () => ({ meltwater: refinery.meltwater });
export function restoreRefinery(data) {
  refinery.meltwater = data && Number.isFinite(data.meltwater) ? Math.max(0, Math.min(MELT_TANK, data.meltwater)) : 0;
  refinery.timer = 0;
}
