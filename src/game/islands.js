// Islands and their goals. Each island of the campaign builds one part of the Starship, and its goal is a short
// checklist of steps. Steps are plain data plus small checks, so later islands only need a new entry here.
//
// A step holds one of:
//   level:  reach a colony level (progress.level: 1 Outpost, 2 Base, 3 Village, 4 Town, 5 Thriving Colony)
//   checks: a few small things to do, each with done()
//   parts:  buildings to build, each unlocking at a colony level; a part whose blueprint is not in the game yet stays locked
//   fill:   fill a tank up to `of` (the amount is kept in goal.fuel)
import { progress } from './missions.js';
import { placed, BUILDINGS } from './buildings.js';

const built = type => placed.some(p => p.state === 'done' && p.type === type);
const sampledMineral = k => !!(progress.samples && progress.samples.count && progress.samples.count[k]);

export const ISLANDS = [
  {
    id: 'homeFloe', name: 'Home Floe', shipPart: 'Launch Fuel', icon: '🚀',
    goal: 'Build the Fuel Refinery and fill the fuel tank.',
    science: 'Rocket fuel from ice: electricity splits water (H₂O) into hydrogen and oxygen.',
    steps: [
      { id: 'base', text: 'Reach Base', note: 'colony level 2', level: 2 },
      { id: 'radio', text: 'Sample Rose Spar and build the Radio Dish', note: 'how every island gets more colonists',
        checks: [
          { text: 'Sample Rose Spar', icon: '🌸', done: () => sampledMineral('rose') },
          { text: 'Build the Radio Dish', icon: '📡', done: () => built('radioDish') },
        ] },
      { id: 'refinery', text: 'Build the Fuel Refinery parts',
        parts: [
          { type: 'iceMelter',    name: 'Ice Melter',   icon: '🧊', level: 1, about: 'Melts ice from storage into meltwater for the refinery. It needs power, and it pauses whenever the colony needs help.' },
          { type: 'electrolyzer', name: 'Electrolyzer', icon: '⚡', level: 2, about: 'Uses lots of electricity to split meltwater into hydrogen and oxygen: twice as much hydrogen as oxygen. The hydrogen waits for the Gas Chiller, and the spare oxygen tops up the air.' },
          { type: 'gasChiller',   name: 'Gas Chiller',  icon: '❄️', level: 3, about: 'Chills the hydrogen and oxygen until they turn into liquids.' },
          { type: 'fuelTanks',    name: 'Fuel Tanks',   icon: '🛢️', level: 4, about: 'Big insulated tanks that keep the liquid fuel icy cold.' },
          { type: 'fuelLine',     name: 'Fuel Line',    icon: '🔧', level: 5, about: 'Pipes the finished fuel out to the launch pad.' },
        ] },
      { id: 'fuel', text: 'Fill the fuel tank', fill: 100, needs: 'refinery' },
    ],
  },
];

// The goal's saved state. Most of it is worked out from the colony; only the fuel and the steps already
// celebrated are kept.
export const goal = { island: 'homeFloe', fuel: 0, done: [] };
export const currentIsland = () => ISLANDS.find(i => i.id === goal.island) || ISLANDS[0];
export const colonyLevel = () => progress.level || 0;
export const LEVEL_NAMES = ['Landing Site', 'Outpost', 'Base', 'Village', 'Town', 'Thriving Colony'];

// a refinery part: 'built', 'open' (its blueprint can be built now), 'soon' (level reached, blueprint not in the game yet)
// or 'locked' (the colony level is too low)
export function partState(p) {
  if (built(p.type)) return 'built';
  if (colonyLevel() < p.level) return 'locked';
  return BUILDINGS[p.type] ? 'open' : 'soon';
}

// How far along a step is, from 0 to 1, with the small items it is made of.
export function stepProgress(step) {
  if (step.level != null) return { frac: Math.min(1, colonyLevel() / step.level), n: Math.min(colonyLevel(), step.level), of: step.level };
  if (step.checks) { const n = step.checks.filter(c => c.done()).length; return { frac: n / step.checks.length, n, of: step.checks.length }; }
  if (step.parts) { const n = step.parts.filter(p => partState(p) === 'built').length; return { frac: n / step.parts.length, n, of: step.parts.length }; }
  if (step.fill) { const n = Math.min(step.fill, Math.floor(goal.fuel)); return { frac: n / step.fill, n, of: step.fill }; }
  return { frac: 0, n: 0, of: 1 };
}
export const stepDone = step => stepProgress(step).frac >= 1;
// a step that waits for another (the tank needs the refinery) is not started yet
export const stepWaiting = step => !!step.needs && !stepDone(currentIsland().steps.find(s => s.id === step.needs));

// The whole goal, from 0 to 1: every step counts the same.
export function goalProgress() {
  const steps = currentIsland().steps;
  return steps.reduce((sum, s) => sum + stepProgress(s).frac, 0) / steps.length;
}

// Steps finished since the last look. Returns the newly finished steps (and remembers them).
export function newlyDone() {
  const fresh = currentIsland().steps.filter(s => stepDone(s) && !goal.done.includes(s.id));
  for (const s of fresh) goal.done.push(s.id);
  return fresh;
}

export function restoreGoal(data) {
  if (!data) return;
  if (ISLANDS.some(i => i.id === data.island)) goal.island = data.island;
  goal.fuel = Math.max(0, +data.fuel || 0);
  goal.done = Array.isArray(data.done) ? [...data.done] : [];
}
export const goalSnapshot = () => ({ island: goal.island, fuel: goal.fuel, done: [...goal.done] });
