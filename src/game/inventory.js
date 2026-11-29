// What the colony has in store. Each kind of resource spot gives one thing.
// (Buildings will spend these in a later step.)
export const GOODS = {
  ice:     { label: 'Ice',           icon: '🧊', from: 'ice',     load: 5 },
  energy:  { label: 'Energy',        icon: '⚡', from: 'vent',    load: 3 },
  algae:   { label: 'Algae',         icon: '🌿', from: 'algae',   load: 4 },
  crystal: { label: 'Glow crystals', icon: '💎', from: 'crystal', load: 1 },
};
// which good a kind of spot gives, e.g. goodFor('vent') -> 'energy'
export const goodFor = kind => Object.keys(GOODS).find(k => GOODS[k].from === kind);

export const stock = { ice: 0, energy: 0, algae: 0, crystal: 0 };
const listeners = [];
export const onStockChange = fn => listeners.push(fn);
export function addStock(good, amount) {
  stock[good] += amount;
  listeners.forEach(fn => fn(good, amount));
}
