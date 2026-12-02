// The Science Journal: fact cards the colony fills in as it explores.
// Crystal cards come from samples the hauler bots bring home. Discovery cards open when a kind of spot is found,
// and building cards when that building is first finished.
import { crystalGroups } from '../world/scenery.js';
import { spots, KINDS } from './resources.js';
import { placed, BUILDINGS } from './buildings.js';
import { progress } from './missions.js';

// The four kinds of crystal growing on Glacia, by their glow colour.
export const MINERALS = {
  sky:    { hex: 0x6be6ff, name: 'Sky Quartz',       icon: '🔷',
    fact: 'Crystals grow when tiny particles stack up in a neat, repeating pattern. Count the sides: six, just like a snowflake!' },
  rose:   { hex: 0xff6ad5, name: 'Rose Spar',        icon: '🌸',
    fact: 'A crystal often gets its colour from a tiny pinch of another metal mixed in. Rose quartz on Earth is pink for the same reason.' },
  violet: { hex: 0xd86bff, name: 'Violet Glowstone', icon: '🔮',
    fact: 'It soaks up light and gives it back slowly, so it keeps glowing in the dark. Scientists call that phosphorescence.' },
  lilac:  { hex: 0xc48bff, name: 'Lilac Prism',      icon: '💠',
    fact: 'Light bends as it passes through a clear crystal and can split into all the colours of the rainbow. That bending is called refraction.' },
};
export const mineralOf = hex => Object.keys(MINERALS).find(k => MINERALS[k].hex === hex) || null;
// every crystal cluster on the island, with what it is made of (worked out on first use, once the whole island exists)
let list = null;
export const clusters = () => (list ||= crystalGroups.map((g, i) => ({ i, g, x: g.position.x, z: g.position.z, mineral: mineralOf(g.material.color.getHex()) })).filter(c => c.mineral));
export const clusterNear = (x, z, r = 1.8) => clusters().find(c => Math.hypot(c.x - x, c.z - z) < r) || null;

export const DISCOVERIES = {
  ice:     'Glacia\'s ice is frozen water, just like on Earth. Scientists have found ice on our Moon and on Mars too!',
  algae:   'Algae were some of the first living things to make oxygen, billions of years ago. Much of the air we breathe was made by them.',
  vent:    'Steam vents form where water underground meets hot rock and boils. Iceland and Yellowstone Park have them too.',
  crystal: 'These rare golden crystals store energy and glow with it. Your bots use them in their little computers.',
};

const POINTS_NEW = 10, POINTS_AGAIN = 2;
// progress.samples: { taken: [cluster index, ...], count: { sky: 2, ... } }
const samples = () => (progress.samples ||= { taken: [], count: {} });
export const sampled = c => samples().taken.includes(c.i);
export const mineralsFound = () => Object.keys(MINERALS).filter(k => (samples().count[k] || 0) > 0).length;
export const sampleCount = () => samples().taken.length;

// A sample has come home. Returns { first, points } so the game can say what happened.
export function addSample(cluster) {
  const s = samples();
  if (!s.taken.includes(cluster.i)) s.taken.push(cluster.i);
  const first = !s.count[cluster.mineral];
  s.count[cluster.mineral] = (s.count[cluster.mineral] || 0) + 1;
  const points = first ? POINTS_NEW : POINTS_AGAIN;
  progress.points += points;
  return { first, points };
}

// The journal's pages, each a list of cards: { icon, title, text, open, how }.
export function journalPages() {
  const s = samples();
  const builtTypes = new Set(placed.filter(p => p.state === 'done').map(p => p.type));
  const foundKinds = new Set(spots.filter(p => p.found).map(p => p.kind));
  return [
    { title: 'Crystals', note: 'Tap a crystal on the snow to send a hauler bot for a sample.', cards: Object.entries(MINERALS).map(([k, m]) => ({
      icon: m.icon, color: '#' + m.hex.toString(16).padStart(6, '0'), title: m.name, text: m.fact, open: !!s.count[k],
      extra: s.count[k] ? `${s.count[k]} ${s.count[k] === 1 ? 'sample' : 'samples'}` : '',
      how: 'Bring home a sample of this crystal to learn about it.',
    })) },
    { title: 'Discoveries', note: 'Found by your buddy while scouting.', cards: Object.keys(DISCOVERIES).map(k => ({
      icon: { ice: '🧊', algae: '🌿', vent: '♨️', crystal: '💎' }[k], title: KINDS[k].name, text: DISCOVERIES[k], open: foundKinds.has(k),
      how: 'Scout the island to find one.',
    })) },
    { title: 'Buildings', note: 'The science behind each machine.', cards: Object.entries(BUILDINGS).map(([k, b]) => ({
      icon: b.icon, title: b.name, text: b.fact, open: builtTypes.has(k), how: `Build a ${b.name} to learn how it works.`,
    })) },
  ];
}
