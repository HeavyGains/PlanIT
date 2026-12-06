// Missions: a short list of things to do next, shown as cards. Finishing one earns Science Points,
// and finishing every mission of a level takes the colony up to the next level.
// Each mission has a check that looks at the colony; `goal` turns it into "3 / 10" style progress.
import { spots } from './resources.js';
import { placed } from './buildings.js';
import { life } from './life.js';
import { roster } from './colonists.js';
import { haulers } from '../world/hauler.js';
import { jobCount, bestFitCount } from './jobs.js';
import { sampleCount, mineralsFound } from './journal.js';
import { healthReady } from './health.js';

const found = kind => spots.filter(s => s.found && (!kind || s.kind === kind)).length;
const built = type => placed.filter(p => p.state === 'done' && p.type === type).length;

export const LEVELS = [
  { name: 'Landing Site', next: 'Outpost' },
  { name: 'Outpost', next: 'Base' },
  { name: 'Base', next: 'Village' },
];

// Level 0 gets the colony safely started; level 1 makes it self-sufficient.
export const MISSIONS = [
  { id: 'scout',  level: 0, text: 'Send your buddy scouting',            goal: 1,  count: () => found(),
    hint: 'Press Scout, tap up to 3 places on the snow, then press Go! Your buddy scans each place for hidden spots.' },
  { id: 'solar',  level: 0, text: 'Build a Solar Panel',                 goal: 1,  count: () => built('solar'),
    hint: 'Press Build and choose Solar Panel. It can go on any open snow you have scouted. The battery will thank you!' },
  { id: 'ice',    level: 0, text: 'Find an ice field',                   goal: 1,  count: () => found('ice'),
    hint: 'Ice fields are blue blocks of ice. Send your buddy to scout new places to find one.' },
  { id: 'haul',   level: 0, text: 'Haul ice back to the base',           goal: 10, count: () => progress.hauled.ice,
    hint: 'Press Haul, tap the ice field you found, then press Go! The hauler bot drives out, loads up and brings the ice home.' },
  { id: 'water',  level: 0, text: 'Build a Water Station',               goal: 1,  count: () => built('waterStation'),
    hint: 'Press Build and choose Water Station. Put it inside the glowing ring round an ice field.' },
  { id: 'algae',  level: 0, text: 'Find an algae pool',                  goal: 1,  count: () => found('algae'),
    hint: 'Algae pools glow green. Keep scouting!' },
  { id: 'haulAlgae', level: 0, text: 'Haul algae from an algae pool',   goal: 4,  count: () => progress.hauled.algae,
    hint: 'The Air Maker needs algae to grow. Press Haul, tap the green algae pool you found, then press Go!' },
  { id: 'air',    level: 0, text: 'Build an Air Maker',                  goal: 1,  count: () => built('airMaker'),
    hint: 'Press Build and choose Air Maker. Put it inside the glowing ring round an algae pool.' },
  { id: 'power',  level: 1, text: 'Make more power than you use',        goal: 1,  count: () => (life.powerMade > 0 && life.powerMade >= life.powerNeeded ? 1 : 0),
    hint: 'Look at the Power meter: the first number is what you make, the second what you need. Build solar panels, or a Geothermal Plant beside a steam vent.' },
  { id: 'crystal', level: 1, text: 'Find golden glow crystals',          goal: 1,  count: () => found('crystal'),
    hint: 'Glow crystals are golden crystals growing out of a dark rock. They are rare, so scout far and wide!' },
  { id: 'haulCrystal', level: 1, text: 'Haul a glow crystal home',     goal: 1,  count: () => progress.hauled.crystal,
    hint: 'Press Haul, tap the golden glow crystals you found, then press Go! The Geothermal Plant needs one.' },
  { id: 'vent',   level: 1, text: 'Find a steam vent',                   goal: 1,  count: () => found('vent'),
    hint: 'Steam vents puff white steam from a ring of dark rock. Scout farther out!' },
  { id: 'geo',    level: 1, text: 'Build a Geothermal Plant',            goal: 1,  count: () => built('geothermal'),
    hint: 'Press Build, choose Geothermal Plant, and put it inside the glowing ring round a steam vent. It uses the glow crystal you hauled home.' },
  { id: 'green',  level: 1, text: 'Build a Greenhouse',                  goal: 1,  count: () => built('greenhouse'),
    hint: 'Press Build and choose Greenhouse. It needs 3 algae: if you are short, press Haul and tap an algae pool.' },
  { id: 'tanks',  level: 1, text: 'Get air and water both filling up',   goal: 1,  count: () => (life.airRate > 0 && life.waterRate > 0 ? 1 : 0),
    hint: 'Both the Air and Water numbers should be green. Build more Air Makers or Water Stations if one is orange.' },
  { id: 'explore', level: 1, text: 'Discover spots across the island',   goal: 8,  count: () => found(),
    hint: 'Send your buddy on long scouting runs with three stops to cover more ground.' },
  { id: 'job',     level: 2, text: 'Give a colonist a job',             goal: 1,  count: () => jobCount(),
    hint: 'Tap a finished building, like the Greenhouse or an Air Maker, then tap a colonist to work there. They walk out of the airlock to start work, and the building runs faster.' },
  { id: 'bestJob', level: 2, text: 'Give someone the perfect job',      goal: 1,  count: () => bestFitCount(),
    hint: 'Each specialty has buildings where it helps most, marked with a ★ on the job card. Try a Botanist in the Greenhouse!' },
  { id: 'sample',  level: 2, text: 'Bring home a crystal sample',       goal: 1,  count: () => sampleCount(),
    hint: 'Tap one of the glowing crystals on the snow, or a big ice spire. A hauler bot drives out, chips off a small sample and brings it home for the Science Journal.' },
  { id: 'journal', level: 2, text: 'Read your Science Journal',         goal: 1,  count: () => (progress.journalOpened ? 1 : 0),
    hint: 'Press the 📔 Journal button at the top of the screen. Every sample, discovery and building adds a fact card.' },
  { id: 'radio',   level: 2, text: 'Build the Radio Dish',              goal: 1,  count: () => built('radioDish'),
    hint: 'Sample a pink Rose Spar crystal to unlock the Radio Dish blueprint, then press Build. It goes up in four steps.' },
  { id: 'welcome', level: 2, text: 'Welcome a new colonist',            goal: 1,  count: () => (roster.length >= 4 ? 1 : 0),
    hint: 'Tap the Radio Dish and press Call a shuttle. When the newcomer steps out of the shuttle, give them a name!' },
  { id: 'home',    level: 2, text: 'Build a Habitat Pod',               goal: 1,  count: () => built('habitat'),
    hint: 'Press Build and choose Habitat Pod. It is a home for 2 more colonists, so the Radio Dish can call more people.' },
  { id: 'minerals', level: 2, text: 'Sample all 3 special crystals',    goal: 3,  count: () => mineralsFound(),
    hint: 'Glacia has three special crystals: pink Rose Spar, green Jade Prism, and the big blue ice spires. Each new one you sample unlocks a special building!' },
  { id: 'air2',    level: 2, text: 'Build a second Air Maker',          goal: 2,  count: () => built('airMaker'),
    hint: 'With more colonists, one Air Maker is not quite enough. Find another algae pool and build beside it.' },
  { id: 'water2',  level: 2, text: 'Build a second Water Station',      goal: 2,  count: () => built('waterStation'),
    hint: 'More colonists drink more water. Find another ice field and build a Water Station beside it.' },
  { id: 'hauler2', level: 2, text: 'Build a second hauler bot',         goal: 2,  count: () => haulers.length,
    hint: 'Press Build and choose Hauler Bot. It needs a glow crystal for its little computer. Then two hauling trips can run at once!' },
  { id: 'explore2', level: 2, text: 'Discover spots all over the island', goal: 11, count: () => found(),
    hint: 'There are still spots hidden in the fog. Send your buddy on long scouting runs to the far edges.' },
];
export const POINTS_PER_MISSION = 10;
export const SHOWN = 3; // how many cards are on screen at once

export const progress = { done: [], points: 0, level: 0, hauled: { ice: 0, algae: 0, crystal: 0 } };
export const missionsFor = level => MISSIONS.filter(m => m.level === level);
// The cards to show: the first few unfinished missions of the current level.
export const current = () => missionsFor(progress.level).filter(m => !progress.done.includes(m.id)).slice(0, SHOWN);

const listeners = { complete: [], level: [] };
export const onComplete = fn => listeners.complete.push(fn);
export const onLevelUp = fn => listeners.level.push(fn);
// All of this level's missions are done and a next level exists: only colony health stands in the way.
export const awaitingHealth = () => progress.level < LEVELS.length - 1 && missionsFor(progress.level).length > 0
  && missionsFor(progress.level).every(m => progress.done.includes(m.id));

// Check the shown missions; finish any that are done. When a level's list is empty the colony levels up,
// but only once it has stayed healthy long enough (see health.js); until then it is 'waiting for health'.
export function checkMissions() {
  for (const m of current()) {
    if (Math.min(m.goal, m.count()) >= m.goal) {
      progress.done.push(m.id); progress.points += POINTS_PER_MISSION;
      listeners.complete.forEach(fn => fn(m));
    }
  }
  const left = missionsFor(progress.level).filter(m => !progress.done.includes(m.id));
  if (!left.length && progress.level < LEVELS.length - 1 && missionsFor(progress.level).length) {
    if (!healthReady()) return;
    progress.level++;
    listeners.level.forEach(fn => fn(LEVELS[progress.level]));
  }
}
