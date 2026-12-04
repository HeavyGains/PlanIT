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
// How much the colony can keep. The dome's own store holds a little; every finished Storage Depot holds a lot more.
// A delivery that does not fit is left behind, so a full store is a reason to build a depot.
export const STORE = { ice: 40, algae: 20, crystal: 6 };
export const DEPOT = { ice: 60, algae: 30, crystal: 8 };
let depots = () => 0;
export const countDepots = fn => { depots = fn; };
export const capacity = good => STORE[good] + DEPOT[good] * depots();
export const isFull = good => !TEST_MODE && stock[good] >= capacity(good);
const listeners = [];
export const onStockChange = fn => listeners.push(fn);
// Add (or, with a minus amount, spend) some of a good. Returns how much was really added.
export function addStock(good, amount) {
  if (TEST_MODE) { listeners.forEach(fn => fn(good, 0)); return amount; } // in test mode nothing is ever used up
  if (amount > 0) amount = Math.max(0, Math.min(amount, capacity(good) - stock[good]));
  stock[good] += amount;
  listeners.forEach(fn => fn(good, amount));
  return amount;
}
