// The colonists: who lives in the colony. The first three came down in the landing pod;
// more arrive by shuttle as the colony grows. Each one has a name and a specialty.
import { life } from './life.js';

export const SPECIALTIES = {
  botanist:  { name: 'Botanist',  icon: '🌱', does: 'grows plants and looks after the greenhouse' },
  engineer:  { name: 'Engineer',  icon: '🔧', does: 'builds and fixes machines' },
  geologist: { name: 'Geologist', icon: '🪨', does: 'studies rocks, ice and crystals' },
  medic:     { name: 'Medic',     icon: '🩺', does: 'keeps everyone healthy and happy' },
  zoologist: { name: 'Zoologist', icon: '🐾', does: 'makes friends with animals' },
  pilot:     { name: 'Pilot',     icon: '🚀', does: 'flies shuttles and drives rovers' },
};
// fun name ideas offered on the naming card (she can type her own instead)
export const NAME_IDEAS = ['Nova', 'Pip', 'Juniper', 'Orion', 'Mika', 'Sunny', 'Biscuit', 'Comet', 'Luna', 'Ziggy', 'Maple', 'Astro', 'Pebble', 'Kiki', 'Rio', 'Frost'];

export const roster = [
  { name: 'Captain Sam', specialty: 'pilot' },
  { name: 'Robin', specialty: 'engineer' },
  { name: 'Ada', specialty: 'botanist' },
];
const sync = () => { life.colonists = roster.length; };
sync();

export function addColonist(name, specialty) { roster.push({ name, specialty }); sync(); }
export function setRoster(list) { roster.length = 0; roster.push(...list); sync(); }
// The specialty for the next newcomer: one the colony doesn't have yet, if possible.
export function nextSpecialty() {
  const missing = Object.keys(SPECIALTIES).filter(k => !roster.some(c => c.specialty === k));
  const pool = missing.length ? missing : Object.keys(SPECIALTIES);
  return pool[Math.floor(Math.random() * pool.length)];
}
// How many newcomers should have arrived by this colony level (one shuttle at Base, more later).
export const arrivalsDue = level => (level >= 2 ? 1 : 0);
export const START_CREW = 3;
