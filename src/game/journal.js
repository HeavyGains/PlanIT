// The Science Journal: fact cards the colony fills in as it explores.
// Crystal cards come from samples the hauler bots bring home. Discovery cards open when a kind of spot is found,
// and building cards when that building is first finished.
import { crystalGroups, CRYSTAL_HEX, spireSpots } from '../world/scenery.js';
import { spots, KINDS } from './resources.js';
import { placed, BUILDINGS } from './buildings.js';
import { progress } from './missions.js';

// The five kinds of crystal on Glacia: four glowing minerals, each its own colour, and the big ice spires.
export const MINERALS = {
  sky:    { hex: CRYSTAL_HEX.sky,    name: 'Sky Quartz',       icon: '🔷',
    fact: 'Quartz is so hard it can scratch glass. Scientists rank how hard minerals are from 1 (soft talc) to 10 (diamond), and quartz is a 7.' },
  rose:   { hex: CRYSTAL_HEX.rose,   name: 'Rose Spar',        icon: '🌸',
    fact: 'A crystal often gets its colour from a tiny pinch of another metal mixed in. Rose quartz on Earth is pink for the same reason.' },
  violet: { hex: CRYSTAL_HEX.violet, name: 'Violet Glowstone', icon: '🔮',
    fact: 'It soaks up light and gives it back slowly, so it keeps glowing in the dark. Scientists call that phosphorescence.' },
  jade:   { hex: CRYSTAL_HEX.jade,   name: 'Jade Prism',       icon: '💚',
    fact: 'Light bends as it passes through a clear crystal and can split into all the colours of the rainbow. That bending is called refraction.' },
  ice:    { hex: 0xbfeeff,           name: 'Spire Ice',        icon: '❄️',
    fact: 'Ice is a crystal too! Water particles lock together in six-sided rings, which is why every snowflake has six points.' },
};
export const mineralOf = hex => Object.keys(MINERALS).find(k => MINERALS[k].hex === hex) || null;
// every crystal cluster and ice spire on the island, with what it is made of (worked out on first use, once the whole island exists)
// (spires are numbered from 1000 so they never clash with crystal clusters in a saved game)
let list = null;
export const clusters = () => (list ||= [
  ...crystalGroups.map((g, i) => ({ i, g, x: g.position.x, z: g.position.z, r: 0.9 * (g.userData.size || 1), size: g.userData.size || 1, mineral: mineralOf(g.material.color.getHex()) })).filter(c => c.mineral),
  ...spireSpots.map((s, k) => ({ i: 1000 + k, x: s.x, z: s.z, r: s.r, h: s.h, mineral: 'ice' })),
]);
// The crystal or spire a tap's line of sight hits first (each treated as an upright shape that narrows to its tip).
// `ray` is in world space; `groundY` is the island's height right now.
export function clusterOnRay(ray, groundY) {
  if (!ray || ray.direction.y > -0.02) return null;
  const o = ray.origin, d = ray.direction, top = 12;
  const s0 = Math.max(0, (groundY + top - o.y) / d.y), s1 = (groundY - o.y) / d.y;
  for (let s = s0; s <= s1; s += 0.2) {
    const x = o.x + d.x * s, y = o.y + d.y * s - groundY, z = o.z + d.z * s;
    for (const c of clusters()) {
      const h = c.mineral === 'ice' ? c.h : 2.4 * (c.size || 1);
      if (y > h) continue;
      const reach = c.mineral === 'ice' ? c.r * (1 - y / h) + 0.25 : c.r + 0.2;
      if (Math.hypot(x - c.x, z - c.z) < reach) return c;
    }
  }
  return null;
}
// the cluster a tap lands on: within its own size plus a little, nearest first
export function clusterNear(x, z) {
  let best = null, bestD = Infinity;
  for (const c of clusters()) { const d = Math.hypot(c.x - x, c.z - z); if (d < c.r + 1.2 && d < bestD) { best = c; bestD = d; } }
  return best;
}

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
    { title: 'Crystals', note: 'Tap a glowing crystal or an ice spire to send a hauler bot for a sample.', cards: Object.entries(MINERALS).map(([k, m]) => ({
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
