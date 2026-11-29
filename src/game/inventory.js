// What the colony has in store. Each kind of resource spot gives one thing.
// (Buildings will spend these in a later step.)
export const GOODS = {
  ice:     { label: 'Ice',           icon: '🧊', from: 'ice',     load: 5 },
  algae:   { label: 'Algae',         icon: '🌿', from: 'algae',   load: 4 },
  crystal: { label: 'Glow crystals', icon: '💎', from: 'crystal', load: 1 },
};
// which good a kind of spot gives, e.g. goodFor('ice') -> 'ice' (steam vents give nothing to carry: you build on them)
export const goodFor = kind => Object.keys(GOODS).find(k => GOODS[k].from === kind);

// Test mode: open the game with ?test on the end of the address (http://localhost:5190/?test) and the store
// never runs out, so buildings can be tried without collecting first. The normal game is unchanged.
export const TEST_MODE = new URLSearchParams(location.search).has('test');
export const stock = TEST_MODE ? { ice: 9999, algae: 9999, crystal: 9999 } : { ice: 0, algae: 0, crystal: 0 };
const listeners = [];
export const onStockChange = fn => listeners.push(fn);
export function addStock(good, amount) {
  if (TEST_MODE) { listeners.forEach(fn => fn(good, 0)); return; } // in test mode nothing is ever used up
  stock[good] += amount;
  listeners.forEach(fn => fn(good, amount));
}
