// The Fuel Refinery at work. Part 1, the Ice Melter, takes ice from storage and melts it into meltwater, which waits
// in its tank for the Electrolyzer (part 2) to split it into hydrogen and oxygen. Water is H₂O, so every meltwater
// gives 2 hydrogen and 1 oxygen. The gases wait in their tanks for the Gas Chiller (part 3).
// A rocket engine burns a little less oxygen than the water gives (it runs "fuel-rich"), so the oxygen tank is smaller:
// once it is full, the spare oxygen goes into the colony's air instead.
// A refinery part only works while it has power, and it pauses whenever the colony needs help (any health check red):
// looking after the colonists always comes first. Nothing is ever lost while it waits.
import { placed } from './buildings.js';
import { stock, addStock, TEST_MODE } from './inventory.js';
import { colonyHealthy } from './health.js';

export const MELT_TIME = 4;      // seconds to melt one ice
export const MELT_TANK = 40;     // meltwater the Ice Melter's tank holds

export const SPLIT_TIME = 5;     // seconds to split one meltwater
export const H2_TANK = 40;       // hydrogen the Electrolyzer's tank holds
export const O2_TANK = 15;       // oxygen its tank holds (the rest goes to the colony's air)

export const refinery = { meltwater: 0, timer: 0, h2: 0, o2: 0, splitTimer: 0 };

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
  full: 'The Electrolyzer, Fuel Refinery part 2, uses this meltwater. It unlocks at colony level 2 (Base). Once it is built, the tank only fills up while the Electrolyzer is waiting too.',
};

const electrolyzer = () => placed.find(p => p.type === 'electrolyzer' && p.state === 'done') || null;
// What the Electrolyzer is doing right now: { key, text, running }.
export function electrolyzerStatus(p = electrolyzer()) {
  if (!p) return { key: 'none', text: 'Not built yet', running: false };
  if (!colonyHealthy()) return { key: 'health', text: 'Paused: colony needs help', running: false };
  if (p.powered === false) return { key: 'power', text: 'Paused: not enough power', running: false };
  if (refinery.h2 + 2 > H2_TANK) return { key: 'full', text: 'Hydrogen tank full: waiting for the Gas Chiller', running: false };
  if (refinery.meltwater < 1) return { key: 'water', text: 'Waiting for meltwater from the Ice Melter', running: false };
  return { key: 'splitting', text: 'Splitting water', running: true };
}
export const ELECTROLYZER_HELP = {
  health: 'It waits while any Colony health check is red. Tap the Health row to see what needs fixing.',
  power: 'It needs 4 power: splitting water takes a lot of electricity. Build more solar panels, or a Geothermal Plant by a steam vent.',
  water: 'The Ice Melter sends it meltwater. Tap the Ice Melter to see why it is not melting.',
  full: 'The Gas Chiller, Fuel Refinery part 3, will chill these gases into liquid rocket fuel. It unlocks at colony level 3 (Village).',
};

export function updateRefinery(dt) {
  updateElectrolyzer(dt);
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

function updateElectrolyzer(dt) {
  const p = electrolyzer();
  for (const q of placed) if (q.type === 'electrolyzer') { q.splitting = false; q.spareO2 = false; }
  if (!p) return;
  const st = electrolyzerStatus(p);
  p.splitting = st.running;
  p.spareO2 = st.running && refinery.o2 >= O2_TANK; // (read by the air meter: the spare oxygen helps the colony breathe)
  if (!st.running) { refinery.splitTimer = 0; return; }
  refinery.splitTimer += dt;
  while (refinery.splitTimer >= SPLIT_TIME && refinery.meltwater >= 1 && refinery.h2 + 2 <= H2_TANK) {
    refinery.splitTimer -= SPLIT_TIME;
    refinery.meltwater -= 1;
    refinery.h2 += 2;                                    // 2 hydrogen atoms in every H₂O...
    refinery.o2 = Math.min(O2_TANK, refinery.o2 + 1);    // ...and 1 oxygen
  }
}

export const refinerySnapshot = () => ({ meltwater: refinery.meltwater, h2: refinery.h2, o2: refinery.o2 });
export function restoreRefinery(data) {
  refinery.meltwater = data && Number.isFinite(data.meltwater) ? Math.max(0, Math.min(MELT_TANK, data.meltwater)) : 0;
  refinery.timer = 0;
  const num = (v, max) => Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : 0;
  refinery.h2 = num(data && data.h2, H2_TANK); refinery.o2 = num(data && data.o2, O2_TANK); refinery.splitTimer = 0;
}
