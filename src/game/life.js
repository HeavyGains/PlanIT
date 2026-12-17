// Keeping the colony alive: air, water and power.
//
// Colonists breathe air and drink water at a steady rate. Air Makers and Water Stations refill the tanks,
// but only while they have power. Power comes from solar panels and geothermal plants; the landing pod's
// battery covers any shortfall until it runs flat, and stores any spare power. When there isn't enough,
// the newest machines pause first. Nothing ever dies: a low tank just brings a friendly warning.
import { placed, workBoost } from './buildings.js';

export const COLONISTS = 3;
// The landing pod arrives with full tanks and a full battery: enough to last about 15 minutes of air and water
// and about 10 minutes of power with nothing built, so the opening is relaxed.
export const TANK = 300;               // size of the air and water tanks
export const BATTERY = 1200;           // how much power the landing pod's battery holds
const USE = { air: 0.1, water: 0.1 };  // per colonist per second
const MAKE = { airMaker: 0.4, waterStation: 0.4, greenhouse: 0.1 }; // per running machine per second (an Air Maker is enough for 4 colonists; greenhouse plants add a little air)
// A colonist working at a building makes it work faster (see JOBS in buildings.js).
export const POWER_USE = { dome: 2, airMaker: 2, waterStation: 2, greenhouse: 1, canteen: 1, iceMelter: 2, electrolyzer: 4, solar: 0, geothermal: 0 };
export const SPARE_AIR = 0.1; // air per second from the Electrolyzer's spare oxygen while it splits water (one colonist breathes 0.1)
export const POWER_MAKE = { solar: 1.5, geothermal: 8 };

export const life = {
  colonists: COLONISTS,
  air: TANK, water: TANK, battery: BATTERY, // tank levels: everything starts full
  airRate: 0, waterRate: 0,                 // change per second right now (+ filling, − emptying)
  powerMade: 0, powerUsed: 0, powerNeeded: 0,
  onWarn: null,                              // (text) => void, for friendly warnings
};

const warnedAt = {};
function warn(key, text, every = 40) {
  const now = performance.now() / 1000;
  if (warnedAt[key] && now - warnedAt[key] < every) return;
  warnedAt[key] = now;
  life.onWarn && life.onWarn(text);
}

export function updateLife(dt) {
  const running = placed.filter(p => p.state === 'done');
  // ---- power ----
  let made = 0;
  for (const p of running) made += (POWER_MAKE[p.type] || 0) * workBoost(p);
  const users = running.filter(p => POWER_USE[p.type] > 0);
  const needed = POWER_USE.dome + users.reduce((n, p) => n + POWER_USE[p.type], 0);
  let budget = made;
  if (made >= needed) {
    life.battery = Math.min(BATTERY, life.battery + (made - needed) * dt);   // spare power charges the battery
    budget = needed;
  } else if (life.battery > 0) {
    const draw = Math.min(life.battery, (needed - made) * dt);
    life.battery -= draw; budget = made + draw / dt;                        // the battery covers the gap
  }
  // the dome comes first, then machines in the order they were built; anything left over waits
  let left = budget - POWER_USE.dome;
  for (const p of users) {
    p.powered = left >= POWER_USE[p.type] - 1e-6;
    if (p.powered) left -= POWER_USE[p.type];
  }
  for (const p of running) if (!POWER_USE[p.type]) p.powered = true;
  life.powerMade = made; life.powerNeeded = needed; life.powerUsed = Math.min(needed, budget);

  // ---- air and water ----
  let airIn = 0, waterIn = 0;
  for (const p of running) if (p.powered) {
    if (p.type === 'airMaker' || p.type === 'greenhouse') airIn += MAKE[p.type] * workBoost(p);
    if (p.type === 'waterStation') waterIn += MAKE.waterStation * workBoost(p);
    if (p.spareO2) airIn += SPARE_AIR; // the Electrolyzer's spare oxygen (see refinery.js)
  }
  life.airRate = airIn - USE.air * life.colonists;
  life.waterRate = waterIn - USE.water * life.colonists;
  life.air = Math.max(0, Math.min(TANK, life.air + life.airRate * dt));
  life.water = Math.max(0, Math.min(TANK, life.water + life.waterRate * dt));

  // ---- friendly warnings ----
  const has = type => running.some(p => p.type === type);
  if (life.air < 25 && life.airRate < 0) warn('air', has('airMaker') ? 'Air is running low! Your Air Maker needs help: build another one, or check it has power.' : 'Air is running low! Build an Air Maker beside an algae pool.');
  if (life.water < 25 && life.waterRate < 0) warn('water', has('waterStation') ? 'Water is running low! Build another Water Station, or check it has power.' : 'Water is running low! Build a Water Station beside an ice field.');
  const paused = users.filter(p => !p.powered).length;
  if (paused) warn('power', `Not enough power: ${paused} ${paused === 1 ? 'machine is' : 'machines are'} paused. Build solar panels, or a Geothermal Plant beside a steam vent.`, 30);
  else if (made < needed && life.battery < BATTERY * 0.3) warn('battery', 'The battery is getting low. Build solar panels so the colony makes its own power.', 45);
}
