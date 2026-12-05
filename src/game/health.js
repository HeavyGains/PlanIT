// Colony health: the colony only grows to the next level while it is healthy. Healthy means air, water and power
// all green (tanks filling or full, making at least as much power as it uses), a bed for everyone, and, from Base
// on, food growing. Once the level's missions are done, the colony has to stay healthy for HEALTHY_FOR seconds;
// if a check goes red the timer starts again. Nothing is ever lost.
// `colonyHealthy()` is also what later machines (the Fuel Refinery parts) read to pause when the colony is unwell.
import { life, TANK } from './life.js';
import { placed, BUILDINGS } from './buildings.js';
import { roster } from './colonists.js';

export const HEALTHY_FOR = 120;  // seconds of game time the colony must stay healthy before it levels up
export const START_BEDS = 6;     // beds in the landing dome
export const FOOD_FROM_LEVEL = 2; // food counts for the step up to Base and beyond

const done = type => placed.filter(p => p.state === 'done' && p.type === type);
export const beds = () => START_BEDS + placed.filter(p => p.state === 'done' && BUILDINGS[p.type] && BUILDINGS[p.type].home).reduce((n, p) => n + BUILDINGS[p.type].home, 0);
const filling = (level, rate) => rate > 0.005 || level >= TANK - 0.5;

// The checks for growing to `nextLevel` (an index into LEVELS), each { key, icon, label, ok, why }.
export function healthChecks(nextLevel) {
  const checks = [
    { key: 'air', icon: '💨', label: 'Air', ok: filling(life.air, life.airRate),
      why: 'Air is not filling up. Build another Air Maker, or check it has power.' },
    { key: 'water', icon: '💧', label: 'Water', ok: filling(life.water, life.waterRate),
      why: 'Water is not filling up. Build another Water Station, or check it has power.' },
    { key: 'power', icon: '⚡', label: 'Power', ok: life.powerMade > 0 && life.powerMade >= life.powerNeeded - 1e-6,
      why: 'The colony uses more power than it makes. Build solar panels, or a Geothermal Plant by a steam vent.' },
    { key: 'homes', icon: '🛏️', label: 'Beds', ok: roster.length <= beds(),
      why: 'Someone has no bed! Build a Habitat Pod.' },
  ];
  if (nextLevel >= FOOD_FROM_LEVEL) checks.push({ key: 'food', icon: '🥬', label: 'Food', ok: done('greenhouse').some(p => p.powered),
    why: 'Nothing is growing to eat. Build a Greenhouse and keep it powered.' });
  return checks;
}

export const health = { streak: 0, checks: [], ok: false, broke: null };
// Is the colony healthy right now? (Machines that should pause when the colony is unwell read this.)
export const colonyHealthy = () => health.ok;
export const healthReady = () => health.ok && health.streak >= HEALTHY_FOR;

// Call every frame with the level the colony is growing towards.
export function updateHealth(dt, nextLevel) {
  health.checks = healthChecks(nextLevel);
  const ok = health.checks.every(c => c.ok);
  if (ok) health.streak = Math.min(HEALTHY_FOR, health.streak + dt);
  else if (health.ok || health.streak > 0) { health.broke = health.checks.find(c => !c.ok); health.streak = 0; }
  health.ok = ok;
}

// One friendly fact, chosen by the first check that needs help (or a general one).
export const HEALTH_FACTS = {
  air: 'A person breathes in about 0.84 kg of oxygen every day, about as heavy as a big bag of sugar.',
  water: 'Each person needs about 2 to 3 litres of water a day to drink, and more to cook and wash with.',
  power: 'Space stations run on solar power: the International Space Station\'s panels are bigger than a basketball court.',
  homes: 'Astronauts sleep in small cabins and zip themselves into sleeping bags so they don\'t float away!',
  food: 'Plants make food from light, water and carbon dioxide, and give back oxygen while they grow.',
  all: 'A healthy colony is a balanced one: what it uses each day must be made again each day.',
};
