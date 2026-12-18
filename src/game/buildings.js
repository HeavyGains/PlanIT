// Buildings the player can place, the utility hub at the base, and the conduits that link them.
//
// A machine like the Air Maker stands on its own, but it has to reach the colony: a conduit runs from it
// along the snow to the utility hub beside the dome. Conduits lie flat, so bots drive straight over them.
// Nothing else can be built on a conduit tile.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { island } from '../world/island.js';
import { metal, darkMetal, paintedMetal, composite, soil, deck, canvasTexture } from '../world/materials.js';
import { BASE } from '../world/layout.js';
import { grid, block, TILE, refreshTile, tileAt } from '../grid.js';
import { stock, addStock, capacity } from './inventory.js';
import { isExplored } from './fog.js';
import { spots, KINDS, animated } from './resources.js';

// Some machines work on one kind of natural spot and have to be built close to it (within NEAR metres).
// Others (solar panels, greenhouses) can go on any open, scouted snow.
// The science behind each one is shown when it is finished.
export const NEAR = 8;
export const BUILDINGS = {
  waterStation: {
    name: 'Water Station', icon: '💧', cost: { ice: 10 }, size: 2, pipe: 0x6fb8ff, source: 'ice',
    blurb: 'Melts ice into clean drinking water. Build it beside an ice field.',
    fact: 'Ice is just frozen water. Warm it up, filter it, and you can drink it!',
  },
  airMaker: {
    name: 'Air Maker', icon: '🌬️', cost: { ice: 6, algae: 4 }, size: 2, pipe: 0x9ff5e0, source: 'algae',
    blurb: 'Grows algae under lamps to make oxygen. Build it beside an algae pool.',
    fact: 'Algae are tiny plants. They breathe in carbon dioxide and breathe out oxygen. That is photosynthesis, and real space scientists use it to make air!',
  },
  solar: {
    name: 'Solar Panel', icon: '☀️', cost: { ice: 6 }, size: 2, pipe: 0xffe27a, source: null,
    blurb: 'Turns sunlight into a little electricity. Build it on any open, scouted snow.',
    fact: 'Solar panels turn sunlight straight into electricity. Glacia is far from its sun, so each panel only makes a little, but it never runs out!',
  },
  greenhouse: {
    name: 'Greenhouse', icon: '🌱', cost: { ice: 8, algae: 3 }, size: 4, pipe: 0x8dffb0, source: null, porch: true,
    blurb: 'A walk-in glasshouse. Its plants grow vegetables and add a little air. Build it on any open, scouted snow.',
    fact: 'Plants need light, water and carbon dioxide to grow, and they breathe out oxygen as they do. The glass keeps them warm, even on an ice moon!',
  },
  geothermal: {
    name: 'Geothermal Plant', icon: '♨️', cost: { ice: 12, crystal: 1 }, size: 2, pipe: 0xffb46a, source: 'vent',
    blurb: 'Steam from deep underground spins a turbine to make electricity. Build it beside a steam vent.',
    fact: 'Hot rock deep inside the moon boils water into steam. The steam spins a turbine, and the turbine makes electricity. Whole towns in Iceland are powered this way!',
  },
  habitat: {
    name: 'Habitat Pod', icon: '🏠', cost: { ice: 12, algae: 2 }, size: 3, pipe: 0xffd36a, source: null, buildTime: 12, home: 2, corridor: true,
    stages: ['laying the floor ring', 'raising the round walls', 'fitting the roof dome'],
    blurb: 'A cosy round home for 2 colonists, joined to the dome by a covered glass corridor. Build it on open, scouted snow near the base.',
    fact: 'A dome is a strong shape: it spreads the weight of snow all the way round, like an igloo. Round homes also have less wall for heat to escape through, so they stay warm.',
  },
  storage: {
    name: 'Storage Depot', icon: '📦', cost: { ice: 14, algae: 2 }, size: 4, pipe: 0xc2cfe0, source: null, buildTime: 14,
    stages: ['pouring the floor and stacking the first crates', 'raising the arched frame', 'fitting the metal skin, the big door and the store gauges'],
    blurb: 'A big arched shed. Each one holds 60 more ice, 30 more algae and 8 more glow crystals. Build it on any open, scouted snow.',
    fact: 'Explorers in Antarctica keep food and fuel in round-roofed sheds like this. The curved roof is strong, and snow slides off it, so a blizzard cannot crush it!',
  },
  canteen: {
    name: 'Canteen', icon: '🍲', cost: { ice: 16, algae: 4 }, size: 4, pipe: 0xffb27a, source: null, buildTime: 16, corridor: true, limit: 1,
    door: -0.5, // its door is half a metre off the middle of its front wall (in the model's own frame), so the corridor meets it there
    stages: ['laying the deck and setting out the kitchen and tables', 'raising the walls, the windows and the door', 'fitting the curved roof and the kitchen chimney'],
    blurb: 'A kitchen and dining hall, joined to the dome by a covered corridor. A colonist cooks hot meals of Greenhouse vegetables that make every worker 20% faster.',
    fact: 'Astronauts on the International Space Station float round a table to share their meals, because eating together keeps a crew happy and working as a team. Their salt and pepper are liquids: sprinkled grains would float away and get into eyes and machines!',
  },
  // ---- the Fuel Refinery: five parts on one long site, each unlocking at a colony level (see REFINERY below) ----
  iceMelter: {
    name: 'Ice Melter', icon: '🧊', cost: { ice: 14, algae: 2 }, size: 2, pipe: 0x8fd8ff, source: null,
    refinery: true, level: 1, limit: 1, buildTime: 14,
    stages: ['pouring the pad and setting up the ice hopper', 'raising the insulated melting tank', 'fitting the heater, the pipes and the steam vent'],
    blurb: 'Fuel Refinery part 1. It warms ice from storage into meltwater for the refinery. Placing it picks the site for all 5 refinery parts.',
    fact: 'Melting ice takes a lot of energy: 334 joules per gram, just to change ice at 0 C into water at 0 C.',
  },
  electrolyzer: {
    name: 'Electrolyzer', icon: '⚡', cost: { ice: 20, algae: 6 }, size: 2, pipe: 0xb59bff, source: null,
    refinery: true, slot: 1, level: 2, limit: 1, buildTime: 16, // slot: its place in the Fuel Refinery row (0 is the Ice Melter)
    stages: ['pouring the pad and running the meltwater pipe over from the Ice Melter', 'setting up the cell stack and the two gas cylinders', 'connecting the gas pipes, the power cables and the gauges'],
    blurb: 'Fuel Refinery part 2. Electricity splits meltwater into hydrogen and oxygen. The hydrogen waits for the Gas Chiller, and spare oxygen tops up the air. It goes in its own spot next to the Ice Melter.',
    fact: 'Electricity can split water into the two gases it is made of. Water is H₂O: each tiny bit of it has 2 hydrogen atoms and 1 oxygen atom, so you always get twice as much hydrogen as oxygen! Hydrogen bubbles up at one metal plate and oxygen at the other. The Space Station makes the air its astronauts breathe this way.',
  },
  // ---- special buildings: each one is unlocked by sampling one of the special crystals, and goes up in stages ----
  radioDish: {
    name: 'Radio Dish', icon: '📡', cost: { ice: 16, crystal: 1 }, size: 3, pipe: 0xff7fb0, source: null,
    unlock: 'rose', limit: 1, buildTime: 20,
    stages: ['pouring the foundation and building the radio hut', 'raising the pedestal', 'lifting the big dish into place', 'fitting the Rose Spar crystal at the focus'],
    blurb: 'A big radio dish. Tap it to call a shuttle, and a new colonist comes to live here. Build it on any open, scouted snow.',
    fact: 'Radios send messages as invisible waves that travel at the speed of light. Real radios keep perfect time with a tiny crystal that wobbles millions of times every second!',
  },
};
// The walk-in greenhouse's sizes, shared with the colonists who walk in and out of it.
export const GH = { floor: 0.22, doorW: 0.95, doorH: 1.8, ramp: 0.6, slide: 0.92 };

// Jobs: one colonist can work at each of these. Anyone helps a little; the right specialty helps most.
export const JOBS = {
  greenhouse:   { best: ['botanist'],              does: 'tends the plants',      to: 'tend the plants' },
  airMaker:     { best: ['botanist'],              does: 'looks after the algae', to: 'look after the algae' },
  waterStation: { best: ['geologist', 'engineer'], does: 'minds the filters',    to: 'mind the filters' },
  geothermal:   { best: ['engineer', 'geologist'], does: 'runs the turbine',     to: 'run the turbine' },
  canteen:      { best: ['medic', 'botanist'],     does: 'cooks the meals',      to: 'cook the meals' },
};
export const BOOST = { any: 1.25, best: 1.5 };
export const isBestFit = (type, specialty) => !!JOBS[type] && JOBS[type].best.includes(specialty);
// How much faster a building works with its worker: 1 with nobody, 1.25 with anyone, 1.5 with the right specialty.
// A running Canteen with a Greenhouse to cook from feeds the crew, and a well-fed worker does MEAL more on top.
export const MEAL = 0.2, MEAL_BEST = 0.3; // a Medic or a Botanist knows what makes a healthy meal
const isRunning = type => placed.some(p => p.type === type && p.state === 'done' && p.powered !== false);
// Meals need a cook at work in the Canteen, and vegetables from a running Greenhouse.
export const canteenCook = () => { const c = placed.find(p => p.type === 'canteen' && p.state === 'done' && p.powered !== false); return c && c.worker ? c.worker : null; };
export const mealsServed = () => !!canteenCook() && isRunning('greenhouse');
export const mealBonus = () => { const cook = canteenCook(); return cook && isRunning('greenhouse') ? (isBestFit('canteen', cook.specialty) ? MEAL_BEST : MEAL) : 0; };
export const workBoost = p => !p.worker ? 1 : p.type === 'canteen' ? 1 : (isBestFit(p.type, p.worker.specialty) ? BOOST.best : BOOST.any) + mealBonus();
export const siteKey = p => p.tile.i + ',' + p.tile.j;
// The building standing on this tile, if any.
export function buildingAt(tile) {
  if (!tile) return null;
  return placed.find(p => { const n = BUILDINGS[p.type].size; return tile.i >= p.tile.i && tile.i < p.tile.i + n && tile.j >= p.tile.j && tile.j < p.tile.j + n; }) || null;
}

// The found spot a building here would use: the nearest one of the right kind, within NEAR metres, not already in use.
export function sourceFor(type, x, z) {
  const kind = BUILDINGS[type].source;
  if (!kind) return null;
  let best = null, bestD = Infinity;
  for (const s of spots) {
    if (!s.found || s.kind !== kind || s.usedBy) continue;
    const d = Math.hypot(s.x - x, s.z - z);
    if (d <= NEAR && d < bestD) { best = s; bestD = d; }
  }
  return best;
}
export const canAfford = type => Object.entries(BUILDINGS[type].cost).every(([good, n]) => stock[good] >= n);

// ---------- utility hubs: three inputs round the dome, where conduits end ----------
// East, north and west of the dome (the airlock faces south-east).
// A conduit always runs to whichever hub is nearest, so the routes stay short and tidy.
export const HUBS = [[7.7, 1.2], [0.6, -7.7], [-8.4, -4.2]].map(([dx, dz]) => ({ x: BASE.x + dx, z: BASE.z + dz }));
export const HUB = HUBS[0]; // (kept for anything that still wants "the" hub)
for (const hub of HUBS) {
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  add(new RoundedBoxGeometry(1.1, 0.9, 1.1, 3, 0.1), paintedMetal, 0, 0.45, 0);
  add(new RoundedBoxGeometry(1.2, 0.12, 1.2, 2, 0.04), darkMetal, 0, 0.06, 0);
  // feed pipe into the dome, long enough to reach the dome's footing (about 6.3 m from its centre)
  const reach = Math.max(0.8, Math.hypot(hub.x - BASE.x, hub.z - BASE.z) - 6.3 - 0.5 + 0.3);
  add(new THREE.CylinderGeometry(0.2, 0.2, reach, 12), metal, -0.55 - reach / 2 + 0.1, 0.75, -0.1).rotation.z = Math.PI / 2;
  const lightMat = new THREE.MeshStandardMaterial({ color: 0x8ff3ff, emissive: 0x3fd8ff, emissiveIntensity: 1.4 });
  for (const [x, z, ry] of [[0.56, 0, 0], [0, 0.56, Math.PI / 2], [0, -0.56, Math.PI / 2]]) { // glowing sockets on three sides
    const ring = add(new THREE.TorusGeometry(0.16, 0.045, 6, 14), darkMetal, x, 0.3, z); ring.rotation.y = ry + Math.PI / 2;
    const glow = add(new THREE.CircleGeometry(0.13, 12), lightMat, x * 1.01, 0.3, z * 1.01);
    glow.lookAt(x * 4, 0.3, z * 4);
  }
  add(new THREE.BoxGeometry(0.5, 0.1, 0.03), lightMat, 0, 0.78, 0.56);
  // turn it so the feed pipe (its -x side) points at the dome
  const ux = BASE.x - hub.x, uz = BASE.z - hub.z, l = Math.hypot(ux, uz);
  g.rotation.y = Math.atan2(uz / l, -ux / l);
  g.position.set(hub.x, 0, hub.z);
  island.add(g);
  block(hub.x, hub.z, 0.75, 'hub');
}

// ---------- building models (stand-ins made from simple shapes) ----------
// solar cells: deep blue with a silver grid
const solarMat = (() => {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 96;
  const cx = cv.getContext('2d');
  cx.fillStyle = '#1b2a6b'; cx.fillRect(0, 0, 128, 96);
  cx.strokeStyle = '#8fb0ff'; cx.lineWidth = 2;
  for (let i = 0; i <= 4; i++) { cx.beginPath(); cx.moveTo(i * 32, 0); cx.lineTo(i * 32, 96); cx.stroke(); }
  for (let j = 0; j <= 3; j++) { cx.beginPath(); cx.moveTo(0, j * 32); cx.lineTo(128, j * 32); cx.stroke(); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.3, metalness: 0.5, emissive: 0x1a2a66, emissiveIntensity: 0.5 });
})();
// the Canteen's floor (cool grey deck plating), its blue-grey door, its standing-seam metal roof, and its sign
const canteenFloor = deck.clone(); canteenFloor.emissive = new THREE.Color(0x2a3050); canteenFloor.emissiveIntensity = 0.35;
const canteenDoor = paintedMetal.clone(); canteenDoor.color = new THREE.Color(0x6f7daa);
const canteenRoof = new THREE.MeshStandardMaterial({ color: 0x8592bd, roughness: 0.5, metalness: 0.45, side: THREE.DoubleSide, map: canvasTexture(256, 256, (c, w, h, rnd) => {
  c.fillStyle = '#d6dbea'; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 1400; i++) { const v = rnd() < 0.5 ? 255 : 120; c.fillStyle = `rgba(${v},${v},${v + 15},${0.04 + rnd() * 0.06})`; c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 2); }
  for (let k = 0; k < 8; k++) { // the raised seams between the roof sheets
    const y = k * 32 + 16;
    c.fillStyle = 'rgba(40,44,70,0.55)'; c.fillRect(0, y - 2, w, 3);
    c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(0, y + 1, w, 1);
  }
}) });
const canteenSign = (() => {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 140;
  const c = cv.getContext('2d');
  c.fillStyle = '#1a2140'; c.fillRect(0, 0, 512, 140);
  c.strokeStyle = '#ffb27a'; c.lineWidth = 6; c.strokeRect(8, 8, 496, 124);
  c.fillStyle = '#ffd9a0'; c.font = 'bold 68px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('CANTEEN', 304, 74);
  c.strokeStyle = '#ffd9a0'; c.lineWidth = 7; c.lineCap = 'round'; // a little fork and spoon
  for (const x of [42, 54, 66]) { c.beginPath(); c.moveTo(x, 34); c.lineTo(x, 62); c.stroke(); }
  c.beginPath(); c.moveTo(42, 62); c.quadraticCurveTo(54, 76, 66, 62); c.stroke(); c.beginPath(); c.moveTo(54, 70); c.lineTo(54, 110); c.stroke();
  c.beginPath(); c.ellipse(94, 50, 11, 17, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(94, 64); c.lineTo(94, 110); c.stroke();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.55, roughness: 0.4 });
})();
// a straight bar from point a to point b (for lattice masts and frames)
function strut(a, b, r, mat) {
  const d = new THREE.Vector3().subVectors(b, a), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 6), mat);
  m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  m.castShadow = true; return m;
}
const glowMat = hex => new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.2, roughness: 0.3 });
// the Ice Melter: an insulated tank in a riveted aluminium jacket (panel seams, a little grime low down), clear ice chunks,
// copper heater coils and red-orange blanking caps on the pipe stubs
const jacketMat = new THREE.MeshStandardMaterial({ color: 0xb4bfcc, roughness: 0.55, metalness: 0.35, map: canvasTexture(256, 256, (c, w, h, rnd) => {
  c.fillStyle = '#d9dfe7'; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) { const v = 150 + rnd() * 105; c.fillStyle = `rgba(${v},${v + 4},${v + 12},${0.05 + rnd() * 0.08})`; c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 4, 1 + rnd() * 2); }
  const grime = c.createLinearGradient(0, h * 0.55, 0, h); grime.addColorStop(0, 'rgba(70,64,60,0)'); grime.addColorStop(1, 'rgba(70,64,60,0.32)');
  c.fillStyle = grime; c.fillRect(0, 0, w, h);
  for (let k = 0; k < 4; k++) { // vertical seams between the jacket sheets, with a row of rivets each
    const x = k * 64 + 2;
    c.fillStyle = 'rgba(45,52,70,0.55)'; c.fillRect(x, 0, 2, h); c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(x + 2, 0, 1, h);
    for (let y = 8; y < h; y += 18) { c.fillStyle = 'rgba(60,66,84,0.6)'; c.beginPath(); c.arc(x + 7, y, 1.6, 0, 7); c.fill(); }
  }
  c.fillStyle = 'rgba(45,52,70,0.45)'; c.fillRect(0, h / 2, w, 2); c.fillStyle = 'rgba(255,255,255,0.4)'; c.fillRect(0, h / 2 + 2, w, 1);
}, 2, 1) });
const iceChunkMat = new THREE.MeshStandardMaterial({ color: 0xd4efff, roughness: 0.15, metalness: 0.05, flatShading: true, emissive: 0x1c3a52, emissiveIntensity: 0.5 });
const copperMat = new THREE.MeshStandardMaterial({ color: 0xb8734a, roughness: 0.35, metalness: 0.8 });
const capMat = new THREE.MeshStandardMaterial({ color: 0xc4583a, roughness: 0.5, metalness: 0.3 });
const hopperMat = paintedMetal.clone(); hopperMat.color = new THREE.Color(0x7d8aa6); hopperMat.side = THREE.DoubleSide;
// the Electrolyzer: dark cell plates with pale gasket edges, a white hydrogen cylinder with red bands and a pale blue
// oxygen one, black and red power cables, and small name plates
const cellMat = new THREE.MeshStandardMaterial({ color: 0xa9b1c2, roughness: 0.35, metalness: 0.75 });
const gasketMat = new THREE.MeshStandardMaterial({ color: 0x2a2d38, roughness: 0.9, metalness: 0 });
const h2Mat = jacketMat.clone(); h2Mat.color = new THREE.Color(0xf0f2f5);
const o2Mat = jacketMat.clone(); o2Mat.color = new THREE.Color(0xb9d7f2);
const o2Band = new THREE.MeshStandardMaterial({ color: 0x3f78c4, roughness: 0.5, metalness: 0.3 });
const cableNeg = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.8 });
const bubbleMat = new THREE.MeshStandardMaterial({ color: 0xeaf8ff, roughness: 0.1, transparent: true, opacity: 0.8 });
const nameLabel = (text, ink, paper) => { const t = canvasTexture(256, 64, (c, w, h) => { c.fillStyle = paper; c.fillRect(0, 0, w, h); c.strokeStyle = ink; c.lineWidth = 4; c.strokeRect(4, 4, w - 8, h - 8); c.fillStyle = ink; c.font = 'bold 40px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h / 2 + 2); }); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; };
const h2Label = nameLabel('H\u2082  HYDROGEN', '#9a2e1c', '#f4f1ea'), o2Label = nameLabel('O\u2082  OXYGEN', '#1f4f8f', '#eef4fa');
const spinners = []; // parts that turn once a building is running: { mesh, speed, owner }
function buildModel(type) {
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  add(new RoundedBoxGeometry(1.9, 0.14, 1.9, 2, 0.05), darkMetal, 0, 0.07, 0);                                    // foundation pad
  if (type === 'airMaker') {
    add(new THREE.CylinderGeometry(0.62, 0.7, 1.3, 20), paintedMetal, 0, 0.79, 0);                                  // main splitter tank
    add(new THREE.SphereGeometry(0.62, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), paintedMetal, 0, 1.44, 0).scale.y = 0.55;
    add(new THREE.TorusGeometry(0.66, 0.05, 6, 24), glowMat(0x9ff5e0), 0, 1.0, 0).rotation.x = Math.PI / 2;        // glowing band
    add(new THREE.CylinderGeometry(0.3, 0.3, 0.16, 16), darkMetal, 0, 1.86, 0);                                      // fan housing on top
    const fan = add(new THREE.BoxGeometry(0.52, 0.03, 0.09), composite, 0, 1.96, 0);
    const fan2 = add(new THREE.BoxGeometry(0.09, 0.03, 0.52), composite, 0, 1.96, 0);
    spinners.push({ mesh: fan, speed: 9, owner: g }, { mesh: fan2, speed: 9, owner: g });
    for (const [x, z] of [[0.68, 0.55], [0.68, -0.55]]) {                                                           // two oxygen bottles
      add(new THREE.CylinderGeometry(0.17, 0.17, 0.9, 12), composite, x, 0.6, z);
      add(new THREE.SphereGeometry(0.17, 12, 8), glowMat(0x7fe8ff), x, 1.07, z).scale.y = 0.7;
    }
    add(new RoundedBoxGeometry(0.5, 0.6, 0.4, 2, 0.05), metal, -0.62, 0.44, 0.55);                                  // control box
    add(new THREE.BoxGeometry(0.26, 0.1, 0.03), glowMat(0x7dffb0), -0.62, 0.56, 0.76);
  } else if (type === 'solar') {
    // a solar panel on a post, tilted toward the low sun
    g.children[0].scale.set(0.8, 1, 0.8);                                                              // smaller foundation pad
    add(new THREE.CylinderGeometry(0.08, 0.1, 0.9, 8), darkMetal, 0, 0.55, 0);
    const panel = add(new THREE.BoxGeometry(1.9, 0.06, 1.36), [metal, metal, solarMat, metal, metal, metal], 0, 1.05, 0);
    panel.rotation.x = 0.55;
    add(new THREE.BoxGeometry(0.2, 0.08, 0.03), glowMat(0x7dffb0), 0, 0.42, 0.11);                   // little "on" light on the post
  } else if (type === 'greenhouse') {
    // A walk-in glasshouse, 3.6 m long and 2 m tall in the middle, so a colonist (1.3 m) can work inside.
    // Two raised beds with a walkway between them, pink grow lamps, and a sliding glass door at the +x end.
    // A short ramp leads up to the door from the "porch" tiles in front, which are kept clear for walking.
    const L = 3.6, W = 2.8, FLOOR = GH.floor, KNEE = 0.5, EAVE = 1.15, RISE = 0.85;
    g.children[0].scale.set(2.05, 1, 2.05);                                                            // bigger foundation pad
    add(new THREE.BoxGeometry(L + 0.1, FLOOR, W + 0.1), metal, 0, FLOOR / 2, 0);                       // floor deck
    add(new THREE.BoxGeometry(L - 0.2, 0.02, 0.9), darkMetal, 0, FLOOR + 0.01, 0).castShadow = false; // walkway mat
    // low metal walls all round (with a gap for the door), glass above them
    for (const z of [-W / 2, W / 2]) add(new THREE.BoxGeometry(L, KNEE - FLOOR, 0.1), paintedMetal, 0, (KNEE + FLOOR) / 2, z);
    add(new THREE.BoxGeometry(0.1, KNEE - FLOOR, W), paintedMetal, -L / 2, (KNEE + FLOOR) / 2, 0);
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.1, KNEE - FLOOR, W / 2 - GH.doorW / 2), paintedMetal, L / 2, (KNEE + FLOOR) / 2, s * (W / 4 + GH.doorW / 4));
    const glass = new THREE.MeshStandardMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false });
    // (depthWrite off: otherwise the near pane hides the far one, and only one side shows at a time)
    const pane = (geo, x, y, z, ry = 0) => { const m = add(geo, glass, x, y, z); m.rotation.y = ry; m.renderOrder = 2; m.castShadow = false; m.receiveShadow = false; return m; };
    for (const z of [-W / 2, W / 2]) pane(new THREE.PlaneGeometry(L, EAVE - KNEE), 0, (EAVE + KNEE) / 2, z);
    const roof = add(new THREE.CylinderGeometry(W / 2, W / 2, L, 28, 1, true, 0, Math.PI), glass, 0, EAVE, 0); // a flattened half-tube
    roof.rotation.z = Math.PI / 2; roof.scale.x = RISE / (W / 2); roof.renderOrder = 2; roof.castShadow = false;
    // end walls: an arch shape; the front one has the doorway cut out of it
    const endShape = door => {
      const s = new THREE.Shape(), h = EAVE - KNEE, top = GH.doorH - KNEE, dw = GH.doorW / 2;
      s.moveTo(-W / 2, 0);
      if (door) s.lineTo(-dw, 0), s.lineTo(-dw, top), s.lineTo(dw, top), s.lineTo(dw, 0);
      s.lineTo(W / 2, 0); s.lineTo(W / 2, h);
      s.absellipse(0, h, W / 2, RISE, 0, Math.PI, false);
      s.lineTo(-W / 2, 0);
      return new THREE.ShapeGeometry(s, 20);
    };
    pane(endShape(false), -L / 2, KNEE, 0, Math.PI / 2);
    pane(endShape(true), L / 2, KNEE, 0, Math.PI / 2);
    // the frame: arched ribs with posts, eave rails and a ridge beam
    for (const x of [-L / 2, -L / 6, L / 6, L / 2]) {
      const rib = add(new THREE.TorusGeometry(W / 2, 0.035, 6, 24, Math.PI), darkMetal, x, EAVE, 0);
      rib.rotation.y = Math.PI / 2; rib.scale.y = RISE / (W / 2);
      for (const z of [-W / 2, W / 2]) add(new THREE.BoxGeometry(0.08, EAVE - KNEE, 0.08), darkMetal, x, (EAVE + KNEE) / 2, z);
    }
    for (const z of [-W / 2, W / 2]) add(new THREE.BoxGeometry(L + 0.08, 0.06, 0.09), darkMetal, 0, EAVE, z);
    add(new THREE.CylinderGeometry(0.03, 0.03, L, 6), darkMetal, 0, EAVE + RISE, 0).rotation.z = Math.PI / 2;
    // the doorway: a metal frame, and a glass door that slides sideways along the outside of the end wall
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.1, GH.doorH - FLOOR, 0.08), darkMetal, L / 2 + 0.02, (GH.doorH + FLOOR) / 2, s * (GH.doorW / 2 + 0.04));
    add(new THREE.BoxGeometry(0.1, 0.08, GH.doorW + 0.16), darkMetal, L / 2 + 0.02, GH.doorH + 0.04, 0);
    const doorPanel = new THREE.Group(); doorPanel.position.set(L / 2 + 0.1, 0, 0); g.add(doorPanel);
    const dp = new THREE.Mesh(new THREE.PlaneGeometry(GH.doorW, GH.doorH - FLOOR - 0.04), glass); dp.rotation.y = Math.PI / 2; dp.position.y = (GH.doorH + FLOOR) / 2; dp.renderOrder = 2; doorPanel.add(dp);
    for (const y of [FLOOR + 0.04, GH.doorH - 0.04]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, GH.doorW), darkMetal); r.position.y = y; doorPanel.add(r); }
    for (const z of [-GH.doorW / 2, GH.doorW / 2]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.04, GH.doorH - FLOOR, 0.05), darkMetal); r.position.set(0, (GH.doorH + FLOOR) / 2, z); doorPanel.add(r); }
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3, 0.04), metal); handle.position.set(0.03, 1.0, -GH.doorW / 2 + 0.1); doorPanel.add(handle);
    // a step at the doorway and a ramp down to the snow
    add(new THREE.BoxGeometry(0.14, FLOOR, GH.doorW + 0.2), metal, L / 2 + 0.07, FLOOR / 2, 0);
    const tilt = Math.atan2(FLOOR, GH.ramp), ramp = add(new THREE.BoxGeometry(Math.hypot(GH.ramp, FLOOR), 0.05, GH.doorW + 0.2), darkMetal, L / 2 + 0.14 + GH.ramp / 2, FLOOR / 2, 0);
    ramp.rotation.z = -tilt; ramp.receiveShadow = true;
    // two raised beds of dark soil, one each side of the walkway
    const leafA = new THREE.MeshStandardMaterial({ color: 0x6fe06a, emissive: 0x2e8a24, emissiveIntensity: 0.45, flatShading: true });
    const leafB = new THREE.MeshStandardMaterial({ color: 0x9be86a, emissive: 0x3d7a1c, emissiveIntensity: 0.4, flatShading: true });
    const leafC = new THREE.MeshStandardMaterial({ color: 0x4fc27a, emissive: 0x1d6a3a, emissiveIntensity: 0.45, flatShading: true });
    const tall = new THREE.ConeGeometry(0.13, 0.42, 6); tall.translate(0, 0.21, 0);          // grown from the base, so they rise out of the soil
    const bush = new THREE.IcosahedronGeometry(0.14, 0); bush.scale(1, 0.7, 1); bush.translate(0, 0.08, 0);
    const plants = [];
    for (const side of [-1, 1]) {
      const bz = side * 0.88;
      add(new THREE.BoxGeometry(3.0, 0.38, 0.74), paintedMetal, -0.15, FLOOR + 0.19, bz);
      add(new THREE.BoxGeometry(2.9, 0.04, 0.64), soil, -0.15, FLOOR + 0.39, bz).castShadow = false;
      for (let i = 0; i < 7; i++) for (const dz of [-0.16, 0.16]) {
        const kind = (i + (dz > 0 ? 1 : 0) + (side > 0 ? 1 : 0)) % 3;
        const p = add(kind === 1 ? bush : tall, [leafA, leafB, leafC][kind], -1.5 + i * 0.45 + (dz > 0 ? 0.1 : 0), FLOOR + 0.41, bz + dz);
        p.rotation.y = i * 1.7 + dz * 9; p.scale.setScalar(0.15); plants.push(p);
      }
    }
    // pink grow lamps hanging over each bed
    const lamp = new THREE.Group(); g.add(lamp);
    for (const side of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.04, 0.08), glowMat(0xff9ad8)); l.position.set(-0.15, 1.7, side * 0.88); lamp.add(l);
    }
    for (const side of [-1, 1]) for (const x of [-1.3, 1.0]) add(new THREE.CylinderGeometry(0.01, 0.01, 0.12, 4), darkMetal, x, 1.77, side * 0.88);
    lamp.visible = false;
    g.userData.plants = plants; g.userData.lamp = lamp; g.userData.door = doorPanel;
  } else if (type === 'radioDish') {
    // A big radio dish on a turning pedestal, with a Rose Spar crystal held at its focus, and a little radio hut.
    // It is built in four stages; each stage is its own group, grown upward from its own base height.
    // While it is listening the dish slowly sweeps round; when the player calls a shuttle it tips up to the sky and sends out waves.
    g.children[0].scale.set(1.5, 1, 1.5);                                                              // bigger foundation pad
    const stages = [];
    const stage = (y0, parent = g) => { const sg = new THREE.Group(); sg.position.y = y0; parent.add(sg); stages.push(sg); return sg; };
    // put a part into a stage, at its height on the finished dish (a ready-made part keeps its own position)
    const put = (sg, y0, geo, mat, x, y, z) => { const m = geo.isObject3D ? geo : new THREE.Mesh(geo, mat); if (!geo.isObject3D) { m.position.set(x, y - y0, z); m.castShadow = true; m.receiveShadow = true; } else m.position.y -= y0; sg.add(m); return m; };
    const DX = 0.25, DZ = -0.25, R = 2.2, CAP = 0.64, RIM = R * Math.sin(CAP), DEPTH = R * (1 - Math.cos(CAP)), FOCUS = R / 2;
    const accent = glowMat(0xff7fb0);
    // stage 1: the round plinth, the radio hut, and a cable trench between them
    const s0 = stage(0);
    put(s0, 0, new THREE.CylinderGeometry(0.8, 0.9, 0.3, 24), darkMetal, DX, 0.28, DZ);
    put(s0, 0, new RoundedBoxGeometry(0.85, 0.8, 0.75, 3, 0.07), paintedMetal, -0.95, 0.52, 0.95);      // radio hut
    put(s0, 0, new RoundedBoxGeometry(0.95, 0.07, 0.85, 2, 0.03), darkMetal, -0.95, 0.95, 0.95);        // its roof
    put(s0, 0, new THREE.BoxGeometry(0.32, 0.56, 0.03), darkMetal, -0.95, 0.42, 1.34);                  // door
    put(s0, 0, new THREE.BoxGeometry(0.22, 0.07, 0.03), accent, -0.65, 0.72, 1.34);                     // status light
    put(s0, 0, new THREE.BoxGeometry(0.03, 0.18, 0.32), glowMat(0x9fe8ff), -0.52, 0.6, 0.95).material.emissiveIntensity = 0.7; // window
    put(s0, 0, new THREE.BoxGeometry(1.0, 0.05, 0.14), metal, -0.4, 0.17, 0.4).rotation.y = Math.PI / 4;
    // stage 2: the pedestal and the turntable on top
    const s1 = stage(0.43);
    put(s1, 0.43, new THREE.CylinderGeometry(0.3, 0.45, 1.2, 16), paintedMetal, DX, 1.03, DZ);
    put(s1, 0.43, new THREE.TorusGeometry(0.36, 0.04, 6, 20), accent, DX, 1.2, DZ).rotation.x = Math.PI / 2;
    put(s1, 0.43, new THREE.CylinderGeometry(0.55, 0.55, 0.14, 20), darkMetal, DX, 1.7, DZ);
    // stage 3: the dish itself. "aim" turns it round; "tilt" tips it toward the sky.
    const s2 = stage(1.77);
    const aim = new THREE.Group(); aim.position.set(DX, 1.77, DZ); put(s2, 1.77, aim);
    for (const sx of [-1, 1]) { const arm = new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.62, 0.3, 2, 0.03), metal); arm.position.set(sx * 0.42, 0.3, 0); arm.castShadow = true; aim.add(arm); } // the yoke
    const tilt = new THREE.Group(); tilt.position.y = 0.55; tilt.rotation.x = -0.8; aim.add(tilt);
    const dishMat = paintedMetal.clone(); dishMat.side = THREE.DoubleSide;
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(R, 36, 8, 0, Math.PI * 2, 0, CAP), dishMat);
    bowl.rotation.x = Math.PI; bowl.position.y = R; bowl.castShadow = true; bowl.receiveShadow = true; tilt.add(bowl); // a shallow bowl, open side up
    const rim = new THREE.Mesh(new THREE.TorusGeometry(RIM, 0.045, 6, 48), metal); rim.rotation.x = Math.PI / 2; rim.position.y = DEPTH; tilt.add(rim);
    const hubM = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 0.22, 16), darkMetal); hubM.position.y = -0.05; tilt.add(hubM);
    for (let k = 0; k < 6; k++) { // ribs on the back of the bowl
      const a = k * Math.PI / 3, rib = strut(new THREE.Vector3(0, -0.05, 0), new THREE.Vector3(Math.cos(a) * RIM * 0.95, DEPTH - 0.06, Math.sin(a) * RIM * 0.95), 0.03, darkMetal);
      tilt.add(rib);
    }
    // stage 4 (it rides on the dish): three legs holding the Rose Spar crystal at the focus
    const s3 = stage(DEPTH, tilt);
    for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3 + 0.3; put(s3, DEPTH, strut(new THREE.Vector3(Math.cos(a) * RIM * 0.92, DEPTH, Math.sin(a) * RIM * 0.92), new THREE.Vector3(0, FOCUS + 0.1, 0), 0.025, metal)); }
    put(s3, DEPTH, new THREE.CylinderGeometry(0.13, 0.17, 0.12, 12), darkMetal, 0, FOCUS + 0.1, 0);
    const gem = put(s3, DEPTH, new THREE.OctahedronGeometry(0.15, 0), glowMat(0xff5c9a), 0, FOCUS - 0.12, 0); gem.scale.set(1, 1.8, 1);
    // radio waves: rings that leave the dish along its aim when a call goes out
    const waves = [];
    for (let i = 0; i < 3; i++) {
      const w = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 6, 40), new THREE.MeshBasicMaterial({ color: 0xff9ac4, transparent: true, opacity: 0, depthWrite: false }));
      w.rotation.x = Math.PI / 2; w.visible = false; tilt.add(w); waves.push(w);
    }
    g.userData.stages = stages; g.userData.gem = gem; g.userData.waves = waves; g.userData.aim = aim; g.userData.tilt = tilt;
  } else if (type === 'habitat') {
    // A round home: a low ring of wall with round windows, a dome roof, and a door with a step and a lamp.
    // Built in three stages (floor, walls, roof), each rising from the top of the one before.
    g.children[0].scale.set(1.45, 1, 1.45);
    const stages = [];
    const stage = y0 => { const sg = new THREE.Group(); sg.position.y = y0; g.add(sg); stages.push(sg); return sg; };
    const put = (sg, y0, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y - y0, z); m.castShadow = true; m.receiveShadow = true; sg.add(m); return m; };
    const R = 1.25, WALL = 0.95, F = 0.24, warm = glowMat(0xffc878);
    warm.emissiveIntensity = 0.9;
    const s0 = stage(0.14);                                                                                // floor ring
    put(s0, 0.14, new THREE.CylinderGeometry(R + 0.08, R + 0.14, F - 0.14 + 0.02, 32), darkMetal, 0, (F + 0.14) / 2, 0);
    put(s0, 0.14, new THREE.TorusGeometry(R + 0.11, 0.03, 6, 40), glowMat(0xffd36a), 0, F, 0).rotation.x = Math.PI / 2;
    put(s0, 0.14, new RoundedBoxGeometry(0.62, 0.08, 0.36, 2, 0.03), metal, R + 0.2, 0.18, 0);          // the door step
    const s1 = stage(F);                                                                                   // walls
    const wall = put(s1, F, new THREE.CylinderGeometry(R, R, WALL, 32, 1, true), paintedMetal, 0, F + WALL / 2, 0);
    wall.material = paintedMetal.clone(); wall.material.side = THREE.DoubleSide;
    for (let k = 0; k < 5; k++) { // round windows all the way round (not where the door is)
      const a = Math.PI * 0.4 + k * Math.PI * 0.32, x = Math.cos(a) * (R + 0.01), z = Math.sin(a) * (R + 0.01);
      const frame = put(s1, F, new THREE.TorusGeometry(0.17, 0.035, 6, 18), darkMetal, x, F + WALL * 0.58, z); frame.rotation.y = -a + Math.PI / 2;
      const pane = put(s1, F, new THREE.CircleGeometry(0.15, 16), warm, x * 1.002, F + WALL * 0.58, z * 1.002); pane.rotation.y = -a + Math.PI / 2;
    }
    put(s1, F, new THREE.BoxGeometry(0.06, 0.7, 0.5), darkMetal, R + 0.02, F + 0.35, 0);                  // the door
    put(s1, F, new THREE.BoxGeometry(0.03, 0.06, 0.06), glowMat(0x7dffb0), R + 0.06, F + 0.38, 0.17);     // door button
    put(s1, F, new THREE.TorusGeometry(R + 0.01, 0.04, 6, 40), metal, 0, F + WALL, 0).rotation.x = Math.PI / 2; // top band
    const s2 = stage(F + WALL);                                                                            // roof dome
    const roof = put(s2, F + WALL, new THREE.SphereGeometry(R + 0.04, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), paintedMetal, 0, F + WALL, 0);
    roof.scale.y = 0.62;
    put(s2, F + WALL, new THREE.CylinderGeometry(0.22, 0.26, 0.12, 14), darkMetal, 0, F + WALL + 0.77, 0); // skylight
    put(s2, F + WALL, new THREE.CircleGeometry(0.19, 14), warm, 0, F + WALL + 0.835, 0).rotation.x = -Math.PI / 2;
    put(s2, F + WALL, new THREE.CylinderGeometry(0.03, 0.03, 0.3, 6), metal, -0.6, F + WALL + 0.6, 0.3);   // little aerial
    put(s2, F + WALL, new THREE.SphereGeometry(0.06, 8, 6), glowMat(0xffd36a), R + 0.12, F + 0.95, 0);      // lamp over the door
    g.userData.stages = stages;
  } else if (type === 'canteen') {
    // A dining hall with its kitchen at the back (-x). The glass corridor plugs into a hatch-shaped door in the front wall (+x),
    // half a metre toward -z (BUILDINGS.canteen.door). Long walls with windows, a curved metal roof, a chimney that steams
    // while the cooks are working, and inside: a serving counter with a stove, a long table with benches, and a small table.
    // Built in three stages: the deck and furniture, then the walls, then the roof. Sizes are real metres (astronauts are 1.25 m).
    g.children[0].scale.set(2.05, 1, 2.05);
    const stages = [];
    const stage = y0 => { const sg = new THREE.Group(); sg.position.y = y0; g.add(sg); stages.push(sg); return sg; };
    const put = (sg, y0, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y - y0, z); m.castShadow = true; m.receiveShadow = true; sg.add(m); return m; };
    const A = 1.75, B = 1.6, T = 0.16, F = 0.22, H = 1.65, E = F + H, RISE = 0.6, RR = B + 0.08;
    const E0 = E - RISE * Math.sqrt(1 - (B / RR) ** 2);                 // where the roof springs from, so it meets the wall tops exactly
    const roofAt = z => E0 + RISE * Math.sqrt(1 - (z / RR) ** 2);      // the roof's height above a point inside
    const DZ = BUILDINGS.canteen.door, DW = 0.36, DS = 0.38, DH = 1.0;   // door: half width, straight sides, rounded top (1.38 m clear)
    const lamp = new THREE.Group(); lamp.visible = false; g.add(lamp);    // lights and stove rings: on only while it is running
    const lampPut = (geo, mat, x, y, z, to = lamp) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); to.add(m); return m; };
    const hobs = new THREE.Group(); hobs.visible = false; g.add(hobs); g.userData.hobs = hobs; // the stove: on only while the cook is cooking
    const tableTop = new THREE.MeshStandardMaterial({ color: 0xeef0f6, emissive: 0xffd2a0, emissiveIntensity: 0.14, roughness: 0.4, metalness: 0.1 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x46588c, emissive: 0x1c2440, emissiveIntensity: 0.5, roughness: 0.5, metalness: 0.3 });
    const foods = [0x7fd36a, 0xffa04a, 0xffe07a, 0xff7a8a].map(hex => new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.25, roughness: 0.7 }));
    const plate = (sg, x, z, k) => { // a plate with a bowl of something on it, and a cup
      put(sg, 0.14, new THREE.CylinderGeometry(0.075, 0.06, 0.012, 14), composite, x, F + 0.506, z);
      put(sg, 0.14, new THREE.SphereGeometry(0.045, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), foods[k % 4], x, F + 0.512, z).scale.y = 0.6;
      put(sg, 0.14, new THREE.CylinderGeometry(0.022, 0.018, 0.06, 10), metal, x + 0.1, F + 0.53, z);
    };
    // ---- stage 1: the deck, the kitchen and the furniture ----
    const s0 = stage(0.14);
    put(s0, 0.14, new THREE.BoxGeometry(2 * A + 0.06, F - 0.14, 2 * B + 0.06), [darkMetal, darkMetal, canteenFloor, darkMetal, darkMetal, darkMetal], 0, (F + 0.14) / 2, 0);
    put(s0, 0.14, new THREE.BoxGeometry(0.1, F - 0.121, 2 * DW + 0.08), metal, A + 0.08, (F + 0.121) / 2, DZ);         // step down to the corridor floor
    const KX = -A + T + 0.23;                                                                                          // kitchen counter along the back wall
    put(s0, 0.14, new RoundedBoxGeometry(0.44, 0.5, 2.4, 2, 0.02), paintedMetal, KX, F + 0.25, 0);
    put(s0, 0.14, new THREE.BoxGeometry(0.5, 0.04, 2.46), tableTop, KX + 0.02, F + 0.52, 0);
    for (const z of [-0.9, -0.3, 0.3]) put(s0, 0.14, new THREE.BoxGeometry(0.01, 0.4, 0.52), darkMetal, KX + 0.225, F + 0.25, z); // cupboard doors
    for (const z of [-0.9, -0.3, 0.3]) put(s0, 0.14, new THREE.BoxGeometry(0.02, 0.025, 0.16), metal, KX + 0.235, F + 0.4, z);    // their handles
    put(s0, 0.14, new THREE.BoxGeometry(0.38, 0.012, 0.56), darkMetal, KX, F + 0.546, 0.78);                           // the stove top
    for (const z of [0.65, 0.92]) {
      put(s0, 0.14, new THREE.CylinderGeometry(0.075, 0.06, 0.1, 14), [metal, foods[z > 0.8 ? 1 : 0], darkMetal], KX, F + 0.61, z); // a pot of soup on each ring
      lampPut(new THREE.TorusGeometry(0.085, 0.012, 4, 18), glowMat(0xff7a3a), KX, F + 0.555, z, hobs).rotation.x = Math.PI / 2;      // the hot ring under it
    }
    for (const [z, k] of [[-0.75, 0], [-0.45, 2], [-0.15, 3]]) {                                                        // trays of food ready to serve
      put(s0, 0.14, new THREE.BoxGeometry(0.3, 0.02, 0.22), metal, KX + 0.04, F + 0.55, z);
      put(s0, 0.14, new THREE.BoxGeometry(0.24, 0.03, 0.16), foods[k], KX + 0.04, F + 0.565, z);
    }
    // the long table and its two benches (along x, on the +z side, leaving a walkway in from the door)
    const TX = 0.35, TZ = 0.6; // (room at its kitchen end for the cook to stand at the stove)
    put(s0, 0.14, new RoundedBoxGeometry(1.8, 0.04, 0.5, 2, 0.015), tableTop, TX, F + 0.48, TZ);
    for (const [dx, dz] of [[-0.8, -0.18], [-0.8, 0.18], [0.8, -0.18], [0.8, 0.18]]) put(s0, 0.14, new THREE.CylinderGeometry(0.025, 0.025, 0.46, 8), darkMetal, TX + dx, F + 0.23, TZ + dz);
    for (const bz of [TZ - 0.42, TZ + 0.42]) {
      put(s0, 0.14, new RoundedBoxGeometry(1.7, 0.04, 0.2, 2, 0.015), seatMat, TX, F + 0.27, bz);
      for (const dx of [-0.72, 0.72]) put(s0, 0.14, new THREE.BoxGeometry(0.04, 0.25, 0.16), darkMetal, TX + dx, F + 0.125, bz);
    }
    [[-0.7, -1], [0, -1], [0.65, -1], [-0.35, 1], [0.35, 1]].forEach(([dx, s], k) => plate(s0, TX + dx, TZ + s * 0.13, k));
    // a small round table for two, by the -z wall
    const RX = 0.55, RZ = -1.1;
    put(s0, 0.14, new THREE.CylinderGeometry(0.26, 0.26, 0.035, 24), tableTop, RX, F + 0.48, RZ);
    put(s0, 0.14, new THREE.CylinderGeometry(0.035, 0.035, 0.46, 8), darkMetal, RX, F + 0.23, RZ);
    put(s0, 0.14, new THREE.CylinderGeometry(0.16, 0.18, 0.02, 16), darkMetal, RX, F + 0.01, RZ);
    for (const dx of [-0.42, 0.42]) {
      put(s0, 0.14, new THREE.CylinderGeometry(0.11, 0.11, 0.04, 16), seatMat, RX + dx, F + 0.27, RZ);
      put(s0, 0.14, new THREE.CylinderGeometry(0.025, 0.025, 0.25, 8), darkMetal, RX + dx, F + 0.125, RZ);
    }
    plate(s0, RX - 0.1, RZ + 0.05, 2); plate(s0, RX + 0.06, RZ - 0.08, 3);
    // ---- stage 2: the walls, with windows and the door ----
    const s1 = stage(F);
    const roundRect = (p, x, y, w, h, r) => {
      p.moveTo(x - w / 2 + r, y); p.lineTo(x + w / 2 - r, y); p.quadraticCurveTo(x + w / 2, y, x + w / 2, y + r);
      p.lineTo(x + w / 2, y + h - r); p.quadraticCurveTo(x + w / 2, y + h, x + w / 2 - r, y + h);
      p.lineTo(x - w / 2 + r, y + h); p.quadraticCurveTo(x - w / 2, y + h, x - w / 2, y + h - r);
      p.lineTo(x - w / 2, y + r); p.quadraticCurveTo(x - w / 2, y, x - w / 2 + r, y);
      return p;
    };
    const extrude = (shape, depth) => { const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 12 }); geo.translate(0, 0, -depth / 2); return geo; };
    const doorEdge = (p, x, w, s, h, inset = 0) => { // the door's outline from its bottom left, up and over, down to its bottom right
      p.lineTo(x - w + inset, inset); p.lineTo(x - w + inset, s); p.absellipse(x, s, w - inset, h - inset, Math.PI, 0, true); p.lineTo(x + w - inset, inset);
    };
    const winGlass = new THREE.MeshStandardMaterial({ color: 0xe6f2ff, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false, emissive: 0xffd9a0, emissiveIntensity: 0.04 });
    // A wall lying along its own x, from the floor up; in the wall's frame +z is outside.
    const wall = (len, ry, px, pz, wins, doorX = null) => {
      const wg = new THREE.Group(); wg.rotation.y = ry; wg.position.set(px, 0, pz); s1.add(wg);
      const add2 = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; wg.add(m); return m; };
      const s = new THREE.Shape(); s.moveTo(-len / 2, 0);
      if (doorX !== null) doorEdge(s, doorX, DW, DS, DH);
      s.lineTo(len / 2, 0); s.lineTo(len / 2, H); s.lineTo(-len / 2, H); s.lineTo(-len / 2, 0);
      for (const w of wins) s.holes.push(roundRect(new THREE.Path(), w.x, w.y, w.w, w.h, 0.07));
      add2(extrude(s, T), paintedMetal, 0, 0, 0);
      for (const w of wins) {
        const pane = add2(new THREE.PlaneGeometry(w.w, w.h), winGlass, w.x, w.y + w.h / 2, 0); pane.renderOrder = 2; pane.castShadow = false;
        const fs = roundRect(new THREE.Shape(), w.x, w.y - 0.05, w.w + 0.1, w.h + 0.1, 0.11);
        fs.holes.push(roundRect(new THREE.Path(), w.x, w.y, w.w, w.h, 0.07));
        add2(extrude(fs, 0.03), darkMetal, 0, 0, T / 2 + 0.015);                                    // window frame, outside
        add2(new THREE.BoxGeometry(w.w + 0.16, 0.035, 0.08), metal, w.x, w.y - 0.07, T / 2 + 0.04);  // and its sill
      }
      return { wg, add2 };
    };
    const WIN = (x, w = 0.55, y = 0.7, h = 0.6) => ({ x, y, w, h });
    const front = wall(2 * (B - T) - 0.004, Math.PI / 2, A - T / 2, 0, [WIN(-0.85, 0.5)], -DZ); // (this wall's x runs toward -z)
    wall(2 * (B - T) - 0.004, -Math.PI / 2, -(A - T / 2), 0, [WIN(0, 0.7, 0.85, 0.45)]);       // back wall, a window over the counter
    wall(2 * A, 0, 0, B - T / 2, [WIN(-0.95), WIN(0.15), WIN(1.1)]);
    wall(2 * A, Math.PI, 0, -(B - T / 2), [WIN(-1.05), WIN(0), WIN(1.05)]);
    // the door: a solid metal hatch filling the doorway, with a porthole and a handle on each side, and a trim round it.
    // It slides sideways into the thick wall (a pocket door) to let the cook through.
    {
      const { add2 } = front, X = -DZ;
      const dg = new THREE.Group(); front.wg.add(dg); g.userData.pocket = dg;
      const addD = (...a) => { const m = add2(...a); dg.add(m); return m; };
      const ds = new THREE.Shape(); ds.moveTo(X + DW - 0.015, 0.005); doorEdge(ds, X, DW, DS, DH, 0.015);
      addD(extrude(ds, 0.06), canteenDoor, 0, 0, 0);
      for (const y of [0.3, 0.62]) addD(new THREE.BoxGeometry(2 * DW - 0.08, 0.05, 0.08), darkMetal, X, y, 0); // two bars across it, both sides
      const port = glowMat(0xffd9a0); port.emissiveIntensity = 0.6;
      for (const sz of [-1, 1]) {
        const c = addD(new THREE.CircleGeometry(0.085, 18), port, X, 1.0, sz * 0.031); if (sz < 0) c.rotation.y = Math.PI;
        addD(new THREE.TorusGeometry(0.095, 0.018, 6, 20), darkMetal, X, 1.0, sz * 0.034);
        addD(new THREE.BoxGeometry(0.035, 0.22, 0.035), darkMetal, X + 0.24, 0.72, sz * 0.05);
        const trim = new THREE.Shape(); trim.moveTo(X - DW - 0.06, 0); trim.lineTo(X - DW - 0.06, DS);
        trim.absellipse(X, DS, DW + 0.06, DH + 0.06, Math.PI, 0, true); trim.lineTo(X + DW + 0.06, 0); trim.lineTo(X + DW, 0); trim.lineTo(X + DW, DS);
        trim.absellipse(X, DS, DW, DH, 0, Math.PI, false); trim.lineTo(X - DW, 0); trim.lineTo(X - DW - 0.06, 0);
        add2(extrude(trim, 0.03), darkMetal, 0, 0, sz * (T / 2 + 0.015));
      }
      add2(new THREE.BoxGeometry(0.05, 0.08, 0.02), glowMat(0x7dffb0), X - DW - 0.1, 0.45, T / 2 + 0.01); // door button, inside the corridor
    }
    // ---- stage 3: the curved roof, its end walls, the chimney and the sign ----
    const s2 = stage(E0);
    const roof = put(s2, E0, new THREE.CylinderGeometry(RR, RR, 2 * A + 0.2, 40, 1, true, 0, Math.PI), canteenRoof, 0, E0, 0);
    roof.rotation.z = Math.PI / 2; roof.scale.x = RISE / RR;
    for (const sx of [-1, 1]) {
      const rim = put(s2, E0, new THREE.TorusGeometry(RR, 0.03, 6, 32, Math.PI), metal, sx * (A + 0.1), E0, 0);
      rim.rotation.y = Math.PI / 2; rim.scale.y = RISE / RR;
      const gs = new THREE.Shape(); gs.moveTo(-B, 0);                       // the end wall under the roof (kept just under it, so they never fight)
      for (let k = 1; k < 24; k++) { const z = -B + 2 * B * k / 24; gs.lineTo(z, Math.max(0, roofAt(z) - 0.015 - E)); }
      gs.lineTo(B, 0); gs.lineTo(-B, 0);
      put(s2, E0, extrude(gs, T), paintedMetal, sx * (A - T / 2), E, 0).rotation.y = Math.PI / 2;
    }
    put(s2, E0, new THREE.CylinderGeometry(0.025, 0.025, 2 * A + 0.2, 8), metal, 0, E0 + RISE + 0.02, 0).rotation.z = Math.PI / 2; // ridge rail
    const CX = -1.1, CZ = -0.6, CTOP = roofAt(CZ) + 0.55;                                          // kitchen chimney
    put(s2, E0, new THREE.CylinderGeometry(0.1, 0.1, CTOP - roofAt(CZ - 0.1) + 0.03, 14), paintedMetal, CX, (CTOP + roofAt(CZ - 0.1) - 0.03) / 2, CZ);
    put(s2, E0, new THREE.CylinderGeometry(0.15, 0.17, 0.07, 16), darkMetal, CX, roofAt(CZ) + 0.01, CZ);   // flashing round its foot
    put(s2, E0, new THREE.CylinderGeometry(0.15, 0.12, 0.05, 14), darkMetal, CX, CTOP + 0.08, CZ);        // rain cap
    for (const [dx, dz] of [[-0.09, 0], [0.09, 0], [0, 0.09], [0, -0.09]]) put(s2, E0, new THREE.BoxGeometry(0.02, 0.07, 0.02), metal, CX + dx, CTOP + 0.025, CZ + dz);
    put(s2, E0, new THREE.BoxGeometry(0.03, 0.3, 0.94), darkMetal, A + 0.015, E + 0.17, 0);              // the sign over the front
    const sign = put(s2, E0, new THREE.PlaneGeometry(0.88, 0.24), canteenSign, A + 0.031, E + 0.17, 0); sign.rotation.y = Math.PI / 2; sign.castShadow = false;
    // lights hanging inside, over the long table and the small one
    for (const x of [-0.6, 0.6]) put(s2, E0, new THREE.CylinderGeometry(0.008, 0.008, roofAt(TZ) - E + 0.08, 4), darkMetal, TX + x, (roofAt(TZ) + E - 0.06) / 2, TZ);
    lampPut(new THREE.BoxGeometry(1.4, 0.035, 0.07), glowMat(0xffd9a0), TX, E - 0.06, TZ);
    put(s2, E0, new THREE.CylinderGeometry(0.008, 0.008, roofAt(RZ) - E + 0.1, 4), darkMetal, RX, (roofAt(RZ) + E - 0.1) / 2, RZ);
    put(s2, E0, new THREE.CylinderGeometry(0.03, 0.12, 0.08, 14), darkMetal, RX, E - 0.06, RZ);                         // lamp shade
    lampPut(new THREE.CircleGeometry(0.11, 14), glowMat(0xffd9a0), RX, E - 0.105, RZ).rotation.x = Math.PI / 2;
    // steam from the chimney while the cooks are working
    const n = 18, pos = new Float32Array(n * 3), seed = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos.set([CX + (Math.random() - 0.5) * 0.12, CTOP + 0.12, CZ + (Math.random() - 0.5) * 0.12], i * 3); seed.set([Math.random(), Math.random(), Math.random()], i * 3); }
    const sgeo = new THREE.BufferGeometry();
    sgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sgeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    const puff = new THREE.Points(sgeo, animated.steam); puff.frustumCulled = false; puff.visible = false; g.add(puff);
    g.userData.stages = stages; g.userData.lamp = lamp; g.userData.steam = puff;
  } else if (type === 'storage') {
    // A big arched store shed on a 4x4 m pad, lying east to west: 3 m long, 3.5 m wide and about 2.65 m tall (a little
    // taller than the Canteen). Its roll-up door at the east end is 1.8 m wide and 1.9 m tall, so a hauler bot or a
    // suited colonist goes straight in. Crates wait by the door; three glass gauges on the west end fill up with the
    // colony's ice, algae and glow crystals. Built in three stages: floor, arched frame, then the skin, door and gauges.
    // The arch is a half ellipse: shapes of radius 1 stretched to half-width A and height V.
    g.children[0].scale.set(2.0, 1, 2.0);
    const stages = [];
    const stage = y0 => { const sg = new THREE.Group(); sg.position.y = y0; g.add(sg); stages.push(sg); return sg; };
    const put = (sg, y0, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y - y0, z); m.castShadow = true; m.receiveShadow = true; sg.add(m); return m; };
    const A = 1.75, V = 2.4, L = 3.0, F = 0.24, side = paintedMetal.clone(); side.side = THREE.DoubleSide;
    const s0 = stage(0.14);                                                                                 // the floor, and crates by the door
    put(s0, 0.14, new RoundedBoxGeometry(L + 0.2, F - 0.14 + 0.02, 2 * A + 0.16, 2, 0.03), darkMetal, 0, (F + 0.14) / 2, 0);
    for (const [z, y, r] of [[1.36, 0, 0.1], [-1.36, 0, -0.08], [1.36, 0.32, -0.05]]) {
      const c = put(s0, 0.14, new RoundedBoxGeometry(0.32, 0.32, 0.32, 2, 0.04), composite, 1.72, F + 0.16 + y, z); c.rotation.y = r;
      put(s0, 0.14, new THREE.BoxGeometry(0.33, 0.05, 0.33), metal, 1.72, F + 0.16 + y, z).rotation.y = r;   // a strap round each crate
    }
    const s1 = stage(F);                                                                                    // the arched frame
    for (let k = 0; k < 5; k++) {
      const rib = put(s1, F, new THREE.TorusGeometry(1, 0.022, 6, 32, Math.PI), metal, -L / 2 + 0.06 + k * (L - 0.12) / 4, F, 0);
      rib.rotation.y = Math.PI / 2; rib.scale.set(A + 0.035, V + 0.035, 1.6);
    }
    for (const sz of [-1, 1]) put(s1, F, new THREE.BoxGeometry(L, 0.1, 0.1), metal, 0, F + 0.05, sz * (A + 0.04)); // base rails
    const s2 = stage(F);                                                                                    // the skin, the ends, the door and the gauges
    const skin = put(s2, F, new THREE.CylinderGeometry(1, 1, L, 48, 1, true, 0, Math.PI), side, 0, F, 0);
    skin.rotation.z = Math.PI / 2; skin.scale.set(V, 1, A);
    for (const sx of [-1, 1]) { const end = put(s2, F, new THREE.CircleGeometry(1, 40, 0, Math.PI), side, sx * L / 2, F, 0); end.rotation.y = sx * Math.PI / 2; end.scale.set(A, V, 1); }
    const DW = 1.8, DH = 1.9;                                                                               // the roll-up door, with its frame
    put(s2, F, new THREE.BoxGeometry(0.06, DH, DW), darkMetal, L / 2 + 0.035, F + DH / 2, 0);
    for (let k = 1; k < 12; k++) put(s2, F, new THREE.BoxGeometry(0.02, 0.03, DW - 0.04), metal, L / 2 + 0.075, F + k * DH / 12, 0); // its slats
    for (const sz of [-1, 1]) put(s2, F, new THREE.BoxGeometry(0.1, DH + 0.06, 0.08), metal, L / 2 + 0.05, F + (DH + 0.06) / 2, sz * (DW / 2 + 0.04));
    put(s2, F, new THREE.BoxGeometry(0.1, 0.1, DW + 0.1), metal, L / 2 + 0.05, F + DH + 0.05, 0);        // the drum the door rolls up into
    put(s2, F, new THREE.BoxGeometry(0.03, 0.05, 0.5), glowMat(0xc2cfe0), L / 2 + 0.03, F + DH + 0.2, 0);   // a light over the door
    put(s2, F, new THREE.CylinderGeometry(0.14, 0.17, 0.16, 14), darkMetal, -0.7, F + V - 0.02, 0);         // roof vent
    put(s2, F, new THREE.CylinderGeometry(0.19, 0.19, 0.03, 14), metal, -0.7, F + V + 0.075, 0);
    const gaugeGlass = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.28, roughness: 0.05, depthWrite: false });
    const GX = -L / 2 - 0.18;                                                                              // the gauge board on the west end
    put(s2, F, new RoundedBoxGeometry(0.07, 1.04, 1.26, 2, 0.02), darkMetal, -L / 2 - 0.045, F + 0.76, 0);
    const gauges = [];
    [['ice', 0x7fd8ff], ['algae', 0x7dffb0], ['crystal', 0xffd36a]].forEach(([good, hex], k) => {
      const z = 0.38 - k * 0.38;
      put(s2, F, new THREE.CylinderGeometry(0.09, 0.09, 0.8, 16), gaugeGlass, GX, F + 0.76, z).castShadow = false;
      const geo = new THREE.CylinderGeometry(0.07, 0.07, 0.76, 12); geo.translate(0, 0.38, 0);       // grows up from its foot
      const fill = put(s2, F, geo, glowMat(hex), GX, F + 0.38, z); fill.material.emissiveIntensity = 0.8;
      for (const y of [0.34, 1.18]) put(s2, F, new THREE.CylinderGeometry(0.11, 0.11, 0.05, 16), metal, GX, F + y, z); // caps
      gauges.push({ fill, good });
    });
    g.userData.stages = stages; g.userData.gauges = gauges;
  } else if (type === 'geothermal') {
    // a squat turbine hall over the vent, a big glowing intake pipe, and a cooling stack that puffs steam
    add(new RoundedBoxGeometry(1.0, 0.9, 1.1, 3, 0.1), paintedMetal, -0.35, 0.6, 0);                                // turbine hall
    add(new THREE.CylinderGeometry(0.4, 0.4, 0.7, 18), metal, 0.35, 0.62, 0).rotation.z = Math.PI / 2;           // turbine casing (lying down)
    const rotor = add(new THREE.BoxGeometry(0.06, 0.66, 0.12), composite, 0.74, 0.62, 0);                          // turbine blades turning at the end
    const rotor2 = add(new THREE.BoxGeometry(0.06, 0.12, 0.66), composite, 0.74, 0.62, 0);
    spinners.push({ mesh: rotor, speed: 11, axis: 'x', owner: g }, { mesh: rotor2, speed: 11, axis: 'x', owner: g });
    add(new THREE.TorusGeometry(0.42, 0.05, 6, 20), glowMat(0xffa24a), 0.72, 0.62, 0).rotation.y = Math.PI / 2;     // hot ring round the rotor
    add(new THREE.CylinderGeometry(0.2, 0.26, 1.9, 14), paintedMetal, -0.45, 0.95, -0.55);                            // cooling stack
    add(new THREE.TorusGeometry(0.21, 0.04, 6, 14), glowMat(0xffa24a), -0.45, 1.6, -0.55).rotation.x = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.11, 0.11, 0.9, 10), metal, -0.75, 0.32, 0.45).rotation.z = Math.PI / 2;        // steam pipe down to the vent
    add(new RoundedBoxGeometry(0.42, 0.46, 0.34, 2, 0.05), metal, 0.45, 0.37, -0.62);                              // control box
    add(new THREE.BoxGeometry(0.22, 0.09, 0.03), glowMat(0xffd36a), 0.45, 0.48, -0.44);
    // steam from the top of the stack, only once it is running
    const n = 22, pos = new Float32Array(n * 3), seed = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos.set([-0.45 + (Math.random() - 0.5) * 0.2, 1.9, -0.55 + (Math.random() - 0.5) * 0.2], i * 3); seed.set([Math.random(), Math.random(), Math.random()], i * 3); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    const puff = new THREE.Points(geo, animated.steam); puff.frustumCulled = false; puff.visible = false; g.add(puff);
    g.userData.steam = puff;
  } else if (type === 'iceMelter') {
    // Fuel Refinery part 1. An insulated melting tank on a plinth; an ice hopper with an auger that feeds the tank;
    // an electric heater with its coil behind a guard; a sight glass showing the meltwater; pipe stubs with blanking caps
    // on the +x side, where the Electrolyzer will connect; and a steam vent on top. (The model's +x points along the
    // refinery row, toward the next part.) Built in three stages.
    const stages = [];
    const stage = y0 => { const sg = new THREE.Group(); sg.position.y = y0; g.add(sg); stages.push(sg); return sg; };
    const put = (sg, y0, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y - y0, z); m.castShadow = true; m.receiveShadow = true; sg.add(m); return m; };
    const bar = (sg, y0, a, b, r, mat) => { const m = strut(new THREE.Vector3(a[0], a[1] - y0, a[2]), new THREE.Vector3(b[0], b[1] - y0, b[2]), r, mat); sg.add(m); return m; };
    // something fixed to the tank's side: `a` is the angle round the tank (0 faces +z, PI/2 faces +x), `r` how far out
    const onTank = (sg, y0, geo, mat, a, r, y) => {
      const pivot = new THREE.Group(); pivot.position.set(TX, 0, TZ); pivot.rotation.y = a; sg.add(pivot);
      const m = new THREE.Mesh(geo, mat); m.position.set(0, y - y0, r); m.castShadow = true; m.receiveShadow = true; pivot.add(m); return m;
    };
    const TX = -0.05, TZ = 0.1, TR = 0.55, TB = 0.24, TT = 1.44, DOME = 0.38; // the tank: centre, radius, bottom, top, dome squash
    const HX = -0.6, HZ = -0.58;                                                 // the ice hopper
    // ---- stage 1: the plinth, and the ice hopper on its legs, already holding some ice ----
    const s0 = stage(0.14);
    put(s0, 0.14, new THREE.CylinderGeometry(0.64, 0.67, 0.1, 32), darkMetal, TX, 0.19, TZ);
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) bar(s0, 0.14, [HX + dx * 0.18, 0.14, HZ + dz * 0.18], [HX + dx * 0.18, 0.79, HZ + dz * 0.18], 0.025, metal);
    put(s0, 0.14, new THREE.CylinderGeometry(0.33, 0.12, 0.42, 16, 1, true), hopperMat, HX, 0.71, HZ);
    put(s0, 0.14, new THREE.TorusGeometry(0.335, 0.025, 6, 24), darkMetal, HX, 0.92, HZ).rotation.x = Math.PI / 2;
    put(s0, 0.14, new THREE.CylinderGeometry(0.13, 0.13, 0.06, 14), darkMetal, HX, 0.49, HZ);
    put(s0, 0.14, new RoundedBoxGeometry(0.2, 0.18, 0.2, 2, 0.03), darkMetal, HX, 0.33, HZ);           // auger motor
    for (const [x, y, z, s] of [[0, 0.88, 0, 0.1], [0.12, 0.86, 0.06, 0.08], [-0.1, 0.87, 0.09, 0.085], [0.05, 0.85, -0.13, 0.09], [-0.12, 0.84, -0.08, 0.075], [0.02, 0.95, 0.03, 0.07]]) {
      const chunk = put(s0, 0.14, new THREE.IcosahedronGeometry(s, 0), iceChunkMat, HX + x, y, HZ + z); chunk.rotation.set(x * 9, z * 7, y * 3);
    }
    // ---- stage 2: the insulated melting tank, its bands, its manway and its sight glass ----
    const s1 = stage(TB);
    put(s1, TB, new THREE.CylinderGeometry(TR, TR, TT - TB, 36), jacketMat, TX, (TB + TT) / 2, TZ);
    put(s1, TB, new THREE.SphereGeometry(TR, 36, 12, 0, Math.PI * 2, 0, Math.PI / 2), jacketMat, TX, TT, TZ).scale.y = DOME;
    for (const y of [TB + 0.07, (TB + TT) / 2, TT - 0.04]) put(s1, TB, new THREE.TorusGeometry(TR + 0.012, 0.022, 6, 44), darkMetal, TX, y, TZ).rotation.x = Math.PI / 2;
    const manway = onTank(s1, TB, new THREE.CylinderGeometry(0.17, 0.17, 0.08, 20), darkMetal, Math.PI - 0.6, TR + 0.02, 0.62); manway.rotation.x = Math.PI / 2;
    onTank(s1, TB, new THREE.CylinderGeometry(0.13, 0.13, 0.05, 18), metal, Math.PI - 0.6, TR + 0.07, 0.62).rotation.x = Math.PI / 2;
    const GA = 0.5, GR = TR + 0.09;                                               // the sight glass, on the front
    const glass = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.3, roughness: 0.05, depthWrite: false });
    onTank(s1, TB, new THREE.CylinderGeometry(0.035, 0.035, 0.86, 12), glass, GA, GR, 0.85).castShadow = false;
    for (const y of [0.4, 1.3]) { onTank(s1, TB, new THREE.CylinderGeometry(0.046, 0.046, 0.04, 12), metal, GA, GR, y); onTank(s1, TB, new THREE.BoxGeometry(0.035, 0.035, 0.1), darkMetal, GA, TR + 0.04, y); }
    const meltGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.84, 10); meltGeo.translate(0, 0.42, 0); // grows up from its foot
    const melt = onTank(s1, TB, meltGeo, new THREE.MeshStandardMaterial({ color: 0x3f9be0, emissive: 0x1a5a9a, emissiveIntensity: 0.45, roughness: 0.2 }), GA, GR, 0.43);
    melt.scale.y = 0.03;
    // ---- stage 3: the heater, the pipe stubs, the auger feed, the steam vent and the control box ----
    const s2 = stage(0.14);
    const heaterMat = new THREE.MeshStandardMaterial({ color: 0xa8643c, emissive: 0xff6a2a, emissiveIntensity: 0, roughness: 0.4, metalness: 0.6 });
    onTank(s2, 0.14, new RoundedBoxGeometry(0.4, 0.44, 0.2, 2, 0.03), paintedMetal, -Math.PI / 2, TR + 0.08, 0.56);
    const coil = new THREE.CatmullRomCurve3([0, 1, 2, 3, 4, 5, 6, 7].map(k => new THREE.Vector3((k % 4 < 2 ? -1 : 1) * 0.12, k * 0.035 - 0.1225, 0)));
    onTank(s2, 0.14, new THREE.TubeGeometry(coil, 48, 0.014, 6), heaterMat, -Math.PI / 2, TR + 0.2, 0.56).castShadow = false; // its coil (behind the guard)
    onTank(s2, 0.14, new THREE.BoxGeometry(0.34, 0.34, 0.012), darkMetal, -Math.PI / 2, TR + 0.185, 0.56);  // dark back plate
    for (const [x, y, w, h] of [[0, 0.73, 0.36, 0.03], [0, 0.39, 0.36, 0.03], [-0.17, 0.56, 0.03, 0.34], [0.17, 0.56, 0.03, 0.34], [0, 0.56, 0.36, 0.018]])
      onTank(s2, 0.14, new THREE.BoxGeometry(w, h, 0.03), darkMetal, -Math.PI / 2, TR + 0.235, y).position.x = x;           // the guard
    bar(s2, 0.14, [TX - TR - 0.1, 0.36, TZ + 0.12], [TX - TR - 0.1, 0.15, TZ + 0.12], 0.018, darkMetal);                    // its power cable
    // the outlet pipe low down, with a hand valve, and a vapour pipe higher up: both end in a flange and a red blanking cap
    for (const [y, z, r, x0] of [[0.5, TZ, 0.06, TX + TR - 0.02], [1.16, TZ - 0.26, 0.045, TX + Math.sqrt(TR * TR - 0.26 * 0.26) - 0.02]]) {
      put(s2, 0.14, new THREE.CylinderGeometry(r, r, 0.93 - x0, 14), metal, (x0 + 0.93) / 2, y, z).rotation.z = Math.PI / 2;
      put(s2, 0.14, new THREE.CylinderGeometry(r + 0.05, r + 0.05, 0.035, 18), darkMetal, 0.885, y, z).rotation.z = Math.PI / 2;
      const cap = put(s2, 0.14, new THREE.CylinderGeometry(r + 0.045, r + 0.045, 0.03, 18), capMat, 0.918, y, z); cap.rotation.z = Math.PI / 2;
      if (y === 0.5) g.userData.outletCap = cap; // (taken off once the Electrolyzer's pipe is joined on)
    }
    put(s2, 0.14, new THREE.SphereGeometry(0.085, 14, 10), darkMetal, 0.7, 0.5, TZ);                                // the valve
    put(s2, 0.14, new THREE.CylinderGeometry(0.018, 0.018, 0.16, 8), metal, 0.7, 0.62, TZ);
    put(s2, 0.14, new THREE.TorusGeometry(0.08, 0.014, 6, 18), capMat, 0.7, 0.7, TZ).rotation.x = Math.PI / 2;
    // the feed screw from under the hopper into the foot of the tank, with a welded boss where it goes in
    const ux = TX - HX, uz = TZ - HZ, ul = Math.hypot(ux, uz);
    bar(s2, 0.14, [HX, 0.4, HZ], [TX - ux / ul * (TR - 0.04), 0.4, TZ - uz / ul * (TR - 0.04)], 0.055, metal);
    put(s2, 0.14, new THREE.SphereGeometry(0.095, 14, 10), darkMetal, TX - ux / ul * (TR + 0.01), 0.4, TZ - uz / ul * (TR + 0.01));
    // the steam vent on the dome, with a rain cap
    const VX = TX + 0.12, VZ = TZ + 0.1, vy = TT + TR * DOME * Math.sqrt(1 - (Math.hypot(0.12, 0.1) / TR) ** 2);
    put(s2, 0.14, new THREE.CylinderGeometry(0.045, 0.05, 2.0 - vy + 0.04, 12), metal, VX, (2.0 + vy - 0.04) / 2, VZ);
    put(s2, 0.14, new THREE.CylinderGeometry(0.08, 0.06, 0.04, 14), darkMetal, VX, 2.06, VZ);
    for (const [dx, dz] of [[-0.05, 0], [0.05, 0], [0, 0.05], [0, -0.05]]) put(s2, 0.14, new THREE.BoxGeometry(0.012, 0.05, 0.012), metal, VX + dx, 2.02, VZ + dz);
    // the control box on a post, with a small status light
    bar(s2, 0.14, [-0.62, 0.14, 0.74], [-0.62, 0.6, 0.74], 0.03, darkMetal);
    put(s2, 0.14, new RoundedBoxGeometry(0.3, 0.34, 0.12, 2, 0.03), paintedMetal, -0.62, 0.76, 0.74);
    put(s2, 0.14, new THREE.BoxGeometry(0.2, 0.1, 0.012), darkMetal, -0.62, 0.82, 0.806);
    const lamp = put(s2, 0.14, new THREE.SphereGeometry(0.025, 10, 8), new THREE.MeshStandardMaterial({ color: 0x5a6a5a, emissive: 0x7dffb0, emissiveIntensity: 0 }), -0.62, 0.68, 0.81);
    // a faint plume from the vent while it melts
    const n = 16, pos = new Float32Array(n * 3), seed = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos.set([VX + (Math.random() - 0.5) * 0.08, 2.1, VZ + (Math.random() - 0.5) * 0.08], i * 3); seed.set([Math.random(), Math.random(), Math.random()], i * 3); }
    const sgeo = new THREE.BufferGeometry();
    sgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sgeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    const puff = new THREE.Points(sgeo, animated.steam); puff.frustumCulled = false; puff.visible = false; g.add(puff);
    g.userData.stages = stages; g.userData.steam = puff; g.userData.heater = heaterMat; g.userData.melt = melt; g.userData.status = lamp.material;
  } else if (type === 'electrolyzer') {
    // Fuel Refinery part 2, on a 2x2 m pad (its +x points along the refinery row, away from the Ice Melter). Meltwater comes
    // over from the Ice Melter's outlet in a pipe on a little stand, into the end of a long electrolysis cell stack: plates
    // clamped between two end plates by tie rods, fed by thick power cables from a rectifier box. Hydrogen and oxygen rise
    // from the stack into two gas cylinders: the hydrogen one holds about twice as much (two hydrogen for every oxygen).
    // A glass separator column shows bubbles rising while it runs, and a capped hydrogen stub points on to slot 3.
    const stages = [];
    const stage = y0 => { const sg = new THREE.Group(); sg.position.y = y0; g.add(sg); stages.push(sg); return sg; };
    const put = (sg, y0, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y - y0, z); m.castShadow = true; m.receiveShadow = true; sg.add(m); return m; };
    const bar = (sg, y0, a, b, r, mat) => { const m = strut(new THREE.Vector3(a[0], a[1] - y0, a[2]), new THREE.Vector3(b[0], b[1] - y0, b[2]), r, mat); m.receiveShadow = true; sg.add(m); return m; };
    const PY = 0.5, PZ = 0.1, PR = 0.06;                     // the meltwater pipe: height, line and radius (as on the Ice Melter)
    const SX0 = -0.62, SX1 = 0.12, SZ = PZ, SY = 0.62, SH = 0.62; // the cell stack: from x0 to x1, centre height, plate size
    const H2 = { x: 0.5, z: -0.52, r: 0.3, body: 0.7, foot: 0.42 }, O2 = { x: -0.34, z: -0.6, r: 0.24, body: 0.45, foot: 0.36 };
    // ---- stage 1: the pad, the stack's saddles, the cylinder skirts, and the pipe over from the Ice Melter ----
    const s0 = stage(0.14);
    put(s0, 0.14, new RoundedBoxGeometry(1.86, 0.1, 1.86, 2, 0.03), darkMetal, 0, 0.19, 0);
    for (const x of [SX0 + 0.12, SX1 - 0.12]) put(s0, 0.14, new RoundedBoxGeometry(0.14, SY - SH / 2 - 0.24, 0.5, 2, 0.02), paintedMetal, x, (0.24 + SY - SH / 2) / 2, SZ);
    for (const c of [H2, O2]) put(s0, 0.14, new THREE.CylinderGeometry(c.r * 0.86, c.r * 0.92, c.foot - 0.24, 24), darkMetal, c.x, (0.24 + c.foot) / 2, c.z);
    // the pipe carries on from the end of the Ice Melter's outlet pipe (3 m back along the row) into the stack's end plate
    put(s0, 0.14, new THREE.CylinderGeometry(PR, PR, SX0 - 0.04 - (-2.07), 14), metal, (-2.07 + SX0 - 0.04) / 2, PY, PZ).rotation.z = Math.PI / 2;
    put(s0, 0.14, new THREE.CylinderGeometry(PR + 0.04, PR + 0.04, 0.035, 18), darkMetal, SX0 - 0.06, PY, PZ).rotation.z = Math.PI / 2; // flange at the stack
    for (const x of [-1.5, -0.95]) { // a pipe stand in the gap, and a clamp where the pipe comes onto the pad
      bar(s0, 0.14, [x, x < -1 ? 0.0 : 0.24, PZ - 0.12], [x, PY - PR, PZ - 0.12], 0.02, darkMetal);
      bar(s0, 0.14, [x, x < -1 ? 0.0 : 0.24, PZ + 0.12], [x, PY - PR, PZ + 0.12], 0.02, darkMetal);
      put(s0, 0.14, new THREE.BoxGeometry(0.05, 0.03, 0.3), darkMetal, x, PY - PR - 0.015, PZ);
      put(s0, 0.14, new THREE.TorusGeometry(PR + 0.012, 0.012, 6, 16, Math.PI), darkMetal, x, PY, PZ).rotation.y = Math.PI / 2;
    }
    put(s0, 0.14, new THREE.CylinderGeometry(0.07, 0.07, 0.03, 12), darkMetal, -1.5, 0.015 - 0.14 + 0.14, PZ); // its foot plate on the snow
    // ---- stage 2: the cell stack and the two gas cylinders ----
    const s1 = stage(SY - SH / 2);
    const y1 = SY - SH / 2;
    for (const x of [SX0, SX1]) put(s1, y1, new RoundedBoxGeometry(0.08, SH + 0.08, SH + 0.08, 2, 0.02), darkMetal, x, SY, SZ); // end plates
    // metal cell plates, each with a dark rubber seal set a little in from its edges, so grooves run round the stack
    const cells = 16, pitch = (SX1 - SX0 - 0.08) / cells;
    for (let k = 0; k < cells; k++) {
      const x = SX0 + 0.04 + pitch * k;
      put(s1, y1, new THREE.BoxGeometry(pitch * 0.72, SH - 0.04, SH - 0.04), cellMat, x + pitch * 0.36, SY, SZ);
      put(s1, y1, new THREE.BoxGeometry(pitch * 0.28, SH - 0.09, SH - 0.09), gasketMat, x + pitch * 0.86, SY, SZ);
    }
    for (const [dy, dz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) { // tie rods with nuts
      put(s1, y1, new THREE.CylinderGeometry(0.016, 0.016, SX1 - SX0 + 0.16, 8), metal, (SX0 + SX1) / 2, SY + dy * (SH / 2 + 0.01), SZ + dz * (SH / 2 + 0.01)).rotation.z = Math.PI / 2;
      for (const x of [SX0 - 0.065, SX1 + 0.065]) put(s1, y1, new THREE.CylinderGeometry(0.03, 0.03, 0.03, 6), darkMetal, x, SY + dy * (SH / 2 + 0.01), SZ + dz * (SH / 2 + 0.01)).rotation.z = Math.PI / 2;
    }
    const cylinder = (c, mat, band) => { // a gas cylinder: rounded ends, two bands, and a valve on top
      const top = c.foot + c.r + c.body;
      put(s1, y1, new THREE.CylinderGeometry(c.r, c.r, c.body, 32), mat, c.x, c.foot + c.r + c.body / 2, c.z);
      put(s1, y1, new THREE.SphereGeometry(c.r, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat, c.x, top, c.z);
      put(s1, y1, new THREE.SphereGeometry(c.r, 32, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat, c.x, c.foot + c.r, c.z);
      for (const y of [c.foot + c.r + 0.06, top - 0.06]) put(s1, y1, new THREE.TorusGeometry(c.r + 0.008, 0.016, 6, 40), band, c.x, y, c.z).rotation.x = Math.PI / 2;
      put(s1, y1, new THREE.CylinderGeometry(0.035, 0.045, 0.12, 12), darkMetal, c.x, top + c.r - 0.01 + 0.05, c.z);
      return top + c.r + 0.11; // the top of its valve
    };
    const h2Top = cylinder(H2, h2Mat, capMat), o2Top = cylinder(O2, o2Mat, o2Band);
    // ---- stage 3: the gas pipes, the rectifier and its cables, the separator column, the H2 stub and the control light ----
    const s2 = stage(0.14);
    const elbowRun = (pts, r, mat) => { for (let k = 1; k < pts.length; k++) bar(s2, 0.14, pts[k - 1], pts[k], r, mat); for (let k = 1; k < pts.length - 1; k++) put(s2, 0.14, new THREE.SphereGeometry(r * 1.15, 12, 8), mat, ...pts[k]); };
    const stackTop = SY + SH / 2 + 0.04;
    elbowRun([[SX0 + 0.18, stackTop - 0.02, SZ - 0.12], [SX0 + 0.18, 1.48, SZ - 0.12], [SX0 + 0.18, 1.48, O2.z], [O2.x, 1.48, O2.z], [O2.x, o2Top - 0.02, O2.z]], 0.03, metal);   // oxygen
    elbowRun([[SX1 - 0.16, stackTop - 0.02, SZ - 0.12], [SX1 - 0.16, 1.98, SZ - 0.12], [SX1 - 0.16, 1.98, H2.z], [H2.x, 1.98, H2.z], [H2.x, h2Top - 0.02, H2.z]], 0.035, metal); // hydrogen
    // the rectifier box (it turns the colony's power into the strong steady current the cells need), with its cables
    const RX = 0.58, RZ = 0.58;
    put(s2, 0.14, new RoundedBoxGeometry(0.46, 0.56, 0.4, 2, 0.04), paintedMetal, RX, 0.52, RZ);
    for (let k = 0; k < 4; k++) put(s2, 0.14, new THREE.BoxGeometry(0.3, 0.02, 0.012), darkMetal, RX, 0.36 + k * 0.05, RZ + 0.205); // cooling slots
    const lamp = put(s2, 0.14, new THREE.SphereGeometry(0.025, 10, 8), new THREE.MeshStandardMaterial({ color: 0x5a6a5a, emissive: 0x7dffb0, emissiveIntensity: 0 }), RX + 0.12, 0.72, RZ + 0.205);
    for (const [x, sgn] of [[SX0, -1], [SX1, 1]]) { // thick cables from the rectifier to each end plate
      // (they hang in front of the stack, never through it, and clip on at the front edge of each end plate)
      const a = new THREE.Vector3(RX - 0.23, 0.45, RZ - 0.06 * sgn), b = new THREE.Vector3(x + sgn * 0.045, SY - 0.12, SZ + SH / 2 + 0.065);
      const mid = new THREE.Vector3((a.x + b.x) / 2, 0.3, 0.74);
      const curve = new THREE.CatmullRomCurve3([a, mid, b]); curve.points.forEach(p => { p.y -= 0.14; });
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.022, 8), sgn < 0 ? cableNeg : capMat); m.castShadow = true; s2.add(m);
    }
    // the separator column: glass, with water and rising bubbles, teed into the meltwater pipe
    const CX = -0.82, CZ = -0.32, glassMat = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.3, roughness: 0.05, depthWrite: false });
    put(s2, 0.14, new THREE.CylinderGeometry(0.075, 0.075, 0.66, 16), glassMat, CX, 0.65, CZ).castShadow = false;
    put(s2, 0.14, new THREE.CylinderGeometry(0.06, 0.06, 0.5, 14), new THREE.MeshStandardMaterial({ color: 0x3f9be0, transparent: true, opacity: 0.55, roughness: 0.2 }), CX, 0.6, CZ).castShadow = false;
    for (const y of [0.31, 0.99]) put(s2, 0.14, new THREE.CylinderGeometry(0.09, 0.09, 0.04, 16), metal, CX, y, CZ);
    bar(s2, 0.14, [CX, 0.24, CZ], [CX, 0.29, CZ], 0.05, darkMetal);
    bar(s2, 0.14, [CX, PY - 0.08, CZ + 0.07], [CX, PY - 0.08, PZ - PR], 0.025, metal);                               // the tee into the pipe
    const bubbles = [];
    for (let k = 0; k < 6; k++) { const b = put(s2, 0.14, new THREE.SphereGeometry(0.014 + (k % 3) * 0.004, 8, 6), bubbleMat, CX + ((k * 37) % 7 - 3) * 0.012, 0.4, CZ + ((k * 53) % 5 - 2) * 0.012); b.castShadow = false; b.visible = false; bubbles.push({ m: b, phase: k / 6 }); }
    // a capped hydrogen stub on to the Gas Chiller (slot 3), low on the hydrogen cylinder's +x side
    const hx0 = H2.x + Math.sqrt(H2.r * H2.r - 0.0001) - 0.02, hy = H2.foot + H2.r + 0.12;
    put(s2, 0.14, new THREE.CylinderGeometry(0.04, 0.04, 0.93 - hx0, 12), metal, (hx0 + 0.93) / 2, hy, H2.z).rotation.z = Math.PI / 2;
    put(s2, 0.14, new THREE.CylinderGeometry(0.085, 0.085, 0.035, 16), darkMetal, 0.885, hy, H2.z).rotation.z = Math.PI / 2;
    put(s2, 0.14, new THREE.CylinderGeometry(0.08, 0.08, 0.03, 16), capMat, 0.918, hy, H2.z).rotation.z = Math.PI / 2;
    // a sight glass on each cylinder, where bubbles rise while it runs: twice as fast in the hydrogen one (2 H₂ for every O₂)
    for (const [c, speed] of [[H2, 0.9], [O2, 0.45]]) {
      const dx = c === H2 ? 0.707 : -0.707, dz = -0.707, gr = c.r + 0.06, gx = c.x + dx * gr, gz = c.z + dz * gr;
      const g0 = c.foot + c.r + 0.08, g1 = c.foot + c.r + c.body - 0.05;
      put(s2, 0.14, new THREE.CylinderGeometry(0.028, 0.028, g1 - g0, 12), glassMat, gx, (g0 + g1) / 2, gz).castShadow = false;
      for (const y of [g0, g1]) {
        put(s2, 0.14, new THREE.CylinderGeometry(0.038, 0.038, 0.03, 12), metal, gx, y, gz);
        bar(s2, 0.14, [gx, y, gz], [c.x + dx * (c.r - 0.01), y, c.z + dz * (c.r - 0.01)], 0.011, darkMetal);
      }
      for (let k = 0; k < 4; k++) {
        const b = put(s2, 0.14, new THREE.SphereGeometry(0.01, 8, 6), bubbleMat, gx, g0, gz); b.castShadow = false; b.visible = false;
        bubbles.push({ m: b, phase: k / 4, speed, y0: g0 + 0.025 - 0.14, h: g1 - g0 - 0.05 });
      }
    }
    // name plates on the cylinders (on their +z faces, just off the curve, drawn on top of it so they never flicker)
    for (const [c, tex] of [[H2, h2Label], [O2, o2Label]]) {
      const plate = put(s2, 0.14, new THREE.CylinderGeometry(c.r + 0.006, c.r + 0.006, 0.16, 24, 1, true, -0.55, 1.1), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), c.x, c.foot + c.r + c.body / 2 + 0.05, c.z);
      plate.castShadow = false;
    }
    g.userData.stages = stages; g.userData.bubbles = bubbles; g.userData.status = lamp.material; g.userData.splitter = true;
  } else {
    add(new THREE.CylinderGeometry(0.2, 0.62, 0.7, 16, 1, true), paintedMetal, -0.35, 1.3, -0.3).material.side = THREE.DoubleSide; // ice hopper
    add(new THREE.CylinderGeometry(0.5, 0.5, 0.9, 16), metal, -0.35, 0.58, -0.3);                                   // melter
    add(new THREE.TorusGeometry(0.52, 0.045, 6, 20), glowMat(0xffa24a), -0.35, 0.45, -0.3).rotation.x = Math.PI / 2; // warm heater ring
    const tankGlass = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.32, roughness: 0.05, depthWrite: false });
    add(new THREE.CylinderGeometry(0.42, 0.42, 1.3, 18), tankGlass, 0.5, 0.82, 0.38).castShadow = false;             // clear water tank
    add(new THREE.CylinderGeometry(0.37, 0.37, 0.85, 18), glowMat(0x4aa8ff), 0.5, 0.6, 0.38).material.emissiveIntensity = 0.6; // the water inside
    add(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 18), darkMetal, 0.5, 1.5, 0.38);
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 8), metal, 0.08, 0.9, 0.04).rotation.z = Math.PI / 2.6;          // pipe from melter to tank
    add(new RoundedBoxGeometry(0.45, 0.5, 0.4, 2, 0.05), metal, -0.6, 0.39, 0.6);                                   // pump
    add(new THREE.BoxGeometry(0.24, 0.1, 0.03), glowMat(0x7dffb0), -0.6, 0.5, 0.81);
  }
  return g;
}

// ---------- the plan: a see-through copy of the building, shown on the spot as soon as it is placed ----------
const planMat = new THREE.MeshBasicMaterial({ color: 0x4fd8ff, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide });
const planLine = new THREE.MeshBasicMaterial({ color: 0x8ff3ff, transparent: true, opacity: 0.7, depthWrite: false });
function planModel(type, c) {
  const g = buildModel(type);
  g.traverse(o => {
    if (o.isPoints) o.visible = false;                       // no steam on a plan
    if (!o.isMesh) return;
    o.material = planMat; o.castShadow = false; o.receiveShadow = false; o.renderOrder = 3;
  });
  // a glowing outline round the ground it will stand on
  const n = BUILDINGS[type].size * TILE, w = 0.08;
  for (const [x, z, sx, sz] of [[0, -n / 2, n, w], [0, n / 2, n, w], [-n / 2, 0, w, n], [n / 2, 0, w, n]]) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.03, sz), planLine); edge.position.set(x, 0.1, z); edge.renderOrder = 3; g.add(edge);
  }
  g.position.set(c.x, 0, c.z);
  island.add(g);
  return g;
}

// ---------- conduits ----------
const tileIJ = (i, j) => grid.byKey.get(i + ',' + j) || null;
const DIR4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
// Find a run of tiles for a conduit, from beside the building's footprint to beside the hub.
// Conduits may share tiles, and prefer to (so pipes join into trunks instead of criss-crossing).
function routeConduit(footprint, avoid = []) {
  const inFoot = new Set([...footprint, ...avoid].map(t => t.i + ',' + t.j)); // (avoid: a new refinery site, kept clear too)
  const usable = t => !!t && (t.walk || t.conduit || t.corridor) && !t.reserved && !t.refinery && !inFoot.has(t.i + ',' + t.j);
  const goals = new Map(); // tile beside a hub -> that hub
  for (const hub of HUBS) {
    // any free tile right up against the hub (the hub itself covers a couple of tiles, so look in a small square round it)
    const ci = Math.floor(hub.x / TILE), cj = Math.floor(hub.z / TILE);
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      const t = tileIJ(ci + di, cj + dj);
      if (usable(t) && Math.hypot(t.x - hub.x, t.z - hub.z) < 1.9 && !goals.has(t)) goals.set(t, hub);
    }
  }
  const starts = [];
  for (const f of footprint) for (const [di, dj] of DIR4) { const t = tileIJ(f.i + di, f.j + dj); if (usable(t) && !starts.includes(t)) starts.push(t); }
  if (!goals.size || !starts.length) return null;
  // Dijkstra over tiles, 4 directions (so conduits run in neat straight lines with square corners)
  const dist = new Map(starts.map(t => [t, 0])), came = new Map(), open = [...starts];
  let end = null;
  while (open.length) {
    let bi = 0; for (let k = 1; k < open.length; k++) if (dist.get(open[k]) < dist.get(open[bi])) bi = k;
    const cur = open.splice(bi, 1)[0];
    if (goals.has(cur)) { end = cur; break; }
    for (const [di, dj] of DIR4) {
      const nb = tileIJ(cur.i + di, cur.j + dj);
      if (!usable(nb)) continue;
      const turn = came.has(cur) && (came.get(cur).i - cur.i !== cur.i - nb.i || came.get(cur).j - cur.j !== cur.j - nb.j) ? 0.15 : 0; // slightly prefer straight runs
      const d = dist.get(cur) + (nb.conduit ? 0.35 : 1) + turn;
      if (d < (dist.get(nb) ?? Infinity)) { dist.set(nb, d); came.set(nb, cur); if (!open.includes(nb)) open.push(nb); }
    }
  }
  if (!end) return null;
  const run = [];
  for (let t = end; t; t = came.get(t)) run.unshift(t);
  run.hub = goals.get(end); // which hub this conduit plugs into
  return run;
}
// ---------- corridors: homes are joined to the dome by covered glass walkways ----------
// Spurs can leave the dome along straight lines from eight ports, spread round its north, west and east sides (never
// toward the airlock or the landing pad). A spur is only built when a home needs it. Every home branches off a spur,
// or joins any corridor already built (with a T-junction), with straight runs and square corners. The corridor is worked out while the player is
// still choosing the spot, shown in the ghost, and a spot is refused if no tidy corridor can reach it.
// Corridors are built tile by tile: each tile's piece knows which sides it opens onto, so corners, T-junctions and
// crossings are single glass pieces with the right openings. Bots cannot drive through a corridor, so it may not pass
// in front of the airlock, and it may not box in any ground.
const DOME_R = 6.3, AIR_DIR = { x: 0.571, z: 0.821 }; // (the airlock's direction, as in world/colony.js)
const nearAirlock = t => { const dx = t.x - BASE.x, dz = t.z - BASE.z, d = Math.hypot(dx, dz); return d < 18 && (dx * AIR_DIR.x + dz * AIR_DIR.z) / d > 0.8; };
const quarter = a => ((Math.round(a / (Math.PI / 2)) % 4) + 4) % 4; // an angle as quarter turns 0..3 (0 = door east, 1 north, 2 west, 3 south)
const DOORS = [[1, 0, 0], [-1, 0, Math.PI], [0, 1, -Math.PI / 2], [0, -1, Math.PI / 2]]; // door side (di, dj) and the turn of the model that faces its door there
const SIDES = { E: [1, 0], W: [-1, 0], S: [0, 1], N: [0, -1] };
const OPP = { E: 'W', W: 'E', S: 'N', N: 'S' };
const YAW = { E: Math.PI / 2, W: -Math.PI / 2, S: 0, N: Math.PI };          // turns local +z to face that side
const sideOf = (a, b) => b.i > a.i ? 'E' : b.i < a.i ? 'W' : b.j > a.j ? 'S' : 'N';
const sideToward = (di, dj) => di > 0 ? 'E' : di < 0 ? 'W' : dj > 0 ? 'S' : 'N';
const tkey = t => t.i + ',' + t.j;
export const corridorTiles = new Map(); // tile key -> { tile, links: Map(side -> extra length past the tile edge), holder }
// (The first two are the original spurs. Saves made before the other ports existed are loaded with only those two and
// the old lengths, so their corridors come back exactly as they were built.)
const ALL_SPURS = [
  { side: 'N', across: BASE.x + 3.5 }, { side: 'W', across: BASE.z + 4.5 },
  { side: 'N', across: BASE.x }, { side: 'N', across: BASE.x - 3.5 },
  { side: 'W', across: BASE.z }, { side: 'W', across: BASE.z - 3.5 },
  { side: 'E', across: BASE.z - 1 }, { side: 'E', across: BASE.z - 4.5 }, // (clear of the conduit junction box east of the dome)
].map((sp, k) => ({ ...sp, k }));
const RULES = { 1: { spurs: ALL_SPURS.slice(0, 2), spurMax: 16, branchMax: 30, stepOut: 8.6 }, 2: { spurs: ALL_SPURS, spurMax: 30, branchMax: 70, stepOut: 8.6 } };
export const CORRIDOR_RULES = 2;
let rules = RULES[CORRIDOR_RULES], rulesV = CORRIDOR_RULES;
// (a saved home keeps the rules it was built under: v1 for homes from older saves)
export function setCorridorRules(v) { rulesV = RULES[v] ? v : CORRIDOR_RULES; rules = RULES[rulesV]; }
const corrUsable = t => !!t && (t.open || t.conduit) && !t.corridor && !t.reserved && !nearAirlock(t);
// The tiles a spur would run along (built or not), starting just outside the dome, and how far its first piece reaches into the dome.
function spurPlan(sp, inFoot = null) {
  const [di, dj] = SIDES[sp.side], vertical = sp.side === 'N' || sp.side === 'S';
  let t = vertical ? tileAt(sp.across, BASE.z) : tileAt(BASE.x, sp.across);
  while (t && !(corrUsable(t) || corridorTiles.has(tkey(t)))) { // step out across the dome's own ground
    if (Math.hypot(t.x - BASE.x, t.z - BASE.z) > (sp.k < 2 ? rules.stepOut : DOME_R + 1.3)) return { tiles: [], ext: 0 }; // something is built in the way (a new port never steps over it)
    t = tileIJ(t.i + di, t.j + dj);
  }
  const tiles = [];
  while (t && tiles.length < rules.spurMax && !(inFoot && inFoot.has(tkey(t))) && (corrUsable(t) || corridorTiles.has(tkey(t)))) { tiles.push(t); t = tileIJ(t.i + di, t.j + dj); }
  if (!tiles.length) return { tiles, ext: 0 };
  const off = Math.abs(vertical ? sp.across - BASE.x : sp.across - BASE.z);
  const inner = Math.abs(vertical ? tiles[0].z - BASE.z : tiles[0].x - BASE.x) - 0.5;
  return { tiles, ext: Math.max(0.2, inner - Math.sqrt(DOME_R * DOME_R - off * off) + 0.35) };
}
// Work out a home's corridor: from its door (the side that gives the shortest one) to a spur or another corridor.
// Returns { tiles: the new tiles, links, rot } or null. `links` maps tile key -> [[side, ext], ...] for every tile that
// gains an opening, new ones and ones already built (a built one opens up when the new corridor is finished).
// A small binary heap (the cheapest entry first), so long corridors are still worked out quickly while the ghost moves.
class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(v, p) { const a = this.a; a.push([v, p]); let i = a.length - 1; while (i > 0) { const u = (i - 1) >> 1; if (a[u][1] <= a[i][1]) break; [a[u], a[i]] = [a[i], a[u]]; i = u; } }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][1] < a[m][1]) m = l; if (r < a.length && a[r][1] < a[m][1]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
    return top;
  }
}
function routeCorridor(type, tile, footprint, want = null) {
  const n = BUILDINGS[type].size;
  const inFoot = new Set(footprint.map(tkey));
  const targets = new Map(); // tile key -> { spur plan, index } for spur tiles, or { built: true }
  const SPURS = rules.spurs, plans = SPURS.map(sp => spurPlan(sp, inFoot)); // (a spur stops at the new building: it never runs through it)
  plans.forEach(p => p.tiles.forEach((t, k) => { if (!inFoot.has(tkey(t))) targets.set(tkey(t), { plan: p, k }); }));
  for (const k of corridorTiles.keys()) if (!targets.has(k)) targets.set(k, { built: true });
  let best = null;
  const c = footprintCentre(type, tile), dz = BUILDINGS[type].door || 0; // (a door off the middle moves round with the model's turn)
  for (const [si, sj, rot] of DOORS) {
    if (want != null && quarter(rot) !== want) continue; // the player chose which way its door faces
    const start = tileAt(c.x + si * (n / 2 + 0.5) + dz * Math.sin(rot), c.z + sj * (n / 2 + 0.5) + dz * Math.cos(rot));
    if (!start || !(corrUsable(start) || targets.has(tkey(start))) || inFoot.has(tkey(start))) continue;
    const dist = new Map([[start, 0]]), came = new Map(), open = new Heap();
    open.push(start, 0);
    let end = null;
    while (open.size) {
      const [cur, d0] = open.pop();
      if (d0 > dist.get(cur)) continue; // (an old entry: a shorter way here was found since)
      if (targets.has(tkey(cur))) { end = cur; break; }
      if (dist.get(cur) > rules.branchMax) continue;
      for (const [di, dj] of DIR4) {
        const nb = tileIJ(cur.i + di, cur.j + dj);
        if (!nb || inFoot.has(tkey(nb)) || !(corrUsable(nb) || targets.has(tkey(nb)))) continue;
        const turn = came.has(cur) && sideOf(came.get(cur), cur) !== sideOf(cur, nb) ? 0.8 : 0; // straight runs look tidier
        const d = dist.get(cur) + 1 + turn;
        if (d < (dist.get(nb) ?? Infinity)) { dist.set(nb, d); came.set(nb, cur); open.push(nb, d); }
      }
    }
    if (!end) continue;
    const path = []; for (let t = end; t; t = came.get(t)) path.unshift(t);
    const hit = targets.get(tkey(end)), spurTiles = hit.plan ? hit.plan.tiles.slice(0, hit.k + 1) : [];
    const fresh = [...path, ...spurTiles.slice(0, -1).reverse()].filter((t, i, a) => !corridorTiles.has(tkey(t)) && a.indexOf(t) === i);
    const cost = dist.get(end) + 0.3 * spurTiles.filter(t => !corridorTiles.has(tkey(t))).length;
    if (best && cost >= best.cost) continue;
    const links = new Map(), link = (t, side, ext = 0) => { const k = tkey(t); if (!links.has(k)) links.set(k, []); if (!links.get(k).some(l => l[0] === side)) links.get(k).push([side, ext]); };
    link(path[0], sideToward(-si, -sj), 0.35);                                     // into the home, through its door
    for (let i = 1; i < path.length; i++) { link(path[i - 1], sideOf(path[i - 1], path[i])); link(path[i], sideOf(path[i], path[i - 1])); }
    if (spurTiles.length) {
      link(spurTiles[0], OPP[SPURS[plans.indexOf(hit.plan)].side], hit.plan.ext); // into the dome
      for (let i = 1; i < spurTiles.length; i++) { link(spurTiles[i - 1], sideOf(spurTiles[i - 1], spurTiles[i])); link(spurTiles[i], sideOf(spurTiles[i], spurTiles[i - 1])); }
    }
    // a built tile only needs the sides it does not have yet
    for (const [k, l] of links) { const e = corridorTiles.get(k); if (e) { const left = l.filter(([s]) => !e.links.has(s)); if (left.length) links.set(k, left); else links.delete(k); } }
    best = { tiles: fresh, links, rot, cost };
  }
  return best;
}
// Would blocking these tiles box in any open ground? (Counts the ground bots can reach from the airlock, before and after.)
function boxesIn(block) {
  const blocked = new Set(block.map(tkey)), seen = new Set();
  const count = skip => {
    const a = tileAt(BASE.x + AIR_DIR.x * 11.4, BASE.z + AIR_DIR.z * 11.4); if (!a) return 0;
    const q = [a]; seen.clear(); seen.add(a);
    while (q.length) { const t = q.pop(); for (const [di, dj] of DIR4) { const nb = tileIJ(t.i + di, t.j + dj); if (nb && nb.walk && !seen.has(nb) && !(skip && blocked.has(tkey(nb)))) { seen.add(nb); q.push(nb); } } }
    return seen.size;
  };
  const before = count(false), after = count(true);
  return before - after > blocked.size + 2;
}
// ---- the corridor pieces ----
const tubeGlass = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.3, roughness: 0.08, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false });
const corrGlow = new THREE.MeshStandardMaterial({ color: 0xffd36a, emissive: 0xffd36a, emissiveIntensity: 1.0 });
const C_KNEE = 0.32, C_ARCH = 0.5, C_TALL = 1.7, C_SPRING = 0.12 + C_KNEE, C_LIFT = (C_TALL - C_SPRING) / C_ARCH;
// Fill a tile's holder with its piece. A straight tile is a run of glass tube. A corner is a curved elbow that sweeps
// the tube round the bend. A T-junction or crossing is a tube with side branches opening out of it.
// Every piece meets its neighbours exactly at the tile edge, so the corridor reads as one smooth tube.
const ELBOW_PHI = { '1,1': Math.PI, '1,-1': Math.PI * 1.5, '-1,1': Math.PI / 2, '-1,-1': 0 }; // where a bend's sweep starts, by its pivot corner
// The T-junction's glass, made once. In its own frame the main tube runs along x and the branch leaves toward +z.
// The main tube has a hole cut where the branch joins, and the branch tube is trimmed to end exactly on the main
// tube's surface, so the two meet along a clean seam with no glass inside the tube.
let teeGeo = null;
function teeGlass() {
  if (teeGeo) return teeGeo;
  const N = 16, M = 8, HH = C_ARCH * C_LIFT, pos = [], idx = [];
  const grid = (rows, cols, at) => { // a patch of the surface: (rows+1) x (cols+1) points
    const base = pos.length / 3;
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) pos.push(...at(i / rows, j / cols));
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = base + i * (cols + 1) + j, b = a + cols + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  };
  const ring = u => { const th = u * Math.PI; return { z: C_ARCH * Math.cos(th), y: C_SPRING + HH * Math.sin(th), x: C_ARCH * Math.cos(th) }; };
  // main tube, in two strips either side of the hole (on the +z half the hole is as wide as the branch is at that height)
  for (const side of [-1, 1]) grid(N, M, (u, v) => { const r = ring(u), hole = Math.max(0, r.z); const x = side < 0 ? -0.5 + v * (0.5 - hole) : hole + v * (0.5 - hole); return [x, r.y, r.z]; });
  // the branch, from the main tube's surface out to the tile edge
  grid(N, M, (u, v) => { const r = ring(u), z0 = Math.abs(r.z); return [r.x, r.y, z0 + v * (0.5 - z0)]; });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  // the seam where the two tubes meet, as a thin metal frame
  const pts = []; for (let k = 0; k <= 24; k++) { const r = ring(k / 24); pts.push(new THREE.Vector3(r.x, r.y, Math.abs(r.z))); }
  teeGeo = { glass: g, seam: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.025, 5, false) };
  return teeGeo;
}
// Where a corridor meets the dome it ends in a doorway: a short metal frame fitted round the end of the tube, with an
// open arched hatchway (1.38 m clear) into the stairs down from the dome's raised floor, dark inside. Colonists walk
// between the dome and the corridors through it.
const VEST_R = 6.26, VEST_D = 0.5, HATCH = { w: 0.36, s: 0.38, h: 1.0 }; // the frame stands just clear of the dome's foot ring
const hatchDark = new THREE.MeshBasicMaterial({ color: 0x0b0f1c });
let vestGeo = null;
function vestibuleParts() {
  if (vestGeo) return vestGeo;
  const HH = C_ARCH * C_LIFT, F = 0.12, { w, s, h } = HATCH;
  const doorway = (p, inset = 0) => { p.moveTo(w - inset, F); p.lineTo(w - inset, F + s); p.absellipse(0, F + s, w - inset, h - inset, 0, Math.PI, false); p.lineTo(-w + inset, F); p.lineTo(w - inset, F); return p; };
  const outline = new THREE.Shape(); outline.moveTo(-0.55, 0); outline.lineTo(0.55, 0); outline.lineTo(0.55, C_SPRING);
  outline.absellipse(0, C_SPRING, 0.55, HH + 0.05, 0, Math.PI, false); outline.lineTo(-0.55, 0);
  outline.holes.push(doorway(new THREE.Path()));
  const trim = new THREE.Shape(); trim.moveTo(-w - 0.06, F); trim.lineTo(-w - 0.06, F + s); trim.absellipse(0, F + s, w + 0.06, h + 0.06, Math.PI, 0, true);
  trim.lineTo(w + 0.06, F); trim.lineTo(w, F); trim.lineTo(w, F + s); trim.absellipse(0, F + s, w, h, 0, Math.PI, false); trim.lineTo(-w, F); trim.lineTo(-w - 0.06, F);
  vestGeo = {
    body: new THREE.ExtrudeGeometry(outline, { depth: VEST_D, bevelEnabled: false, curveSegments: 14 }),
    back: new THREE.ShapeGeometry(doorway(new THREE.Shape()), 14),
    trim: new THREE.ExtrudeGeometry(trim, { depth: 0.03, bevelEnabled: false, curveSegments: 14 }),
  };
  return vestGeo;
}
// The side of this corridor tile that opens into the dome, if any.
function domeSide(e) {
  for (const [s, ext] of e.links) {
    if (!(ext > 0)) continue;
    const [di, dj] = SIDES[s];
    if (Math.hypot(e.tile.x + di * (0.5 + ext) - BASE.x, e.tile.z + dj * (0.5 + ext) - BASE.z) < DOME_R + 0.2) return s;
  }
  return null;
}
// How far from the tile's centre (toward side s) the dome doorway's front stands.
function vestibuleZ(t, s) {
  const [di, dj] = SIDES[s], dx = BASE.x - t.x, dz = BASE.z - t.z;
  const ax = dx * di + dz * dj, off = Math.abs(dx * dj - dz * di);
  return ax - Math.sqrt(VEST_R * VEST_R - off * off);
}
// The Canteen cook's walk: out of the dome through a corridor doorway, along the built corridors, in through the
// Canteen's door, and up to the stove. Points carry their floor height (y). Returns null if the corridors are not built.
export function canteenRoute(site) {
  const r = site.group.rotation.y, c = Math.cos(r), sn = Math.sin(r), A = 1.75, DZ = BUILDINGS.canteen.door;
  const W = (lx, lz, y) => ({ x: site.x + lx * c + lz * sn, z: site.z - lx * sn + lz * c, y });
  const at = W(2.5, DZ), first = corridorTiles.get(Math.floor(at.x / TILE) + ',' + Math.floor(at.z / TILE));
  if (!first || !first.holder.visible) return null;
  const came = new Map([[first, null]]), q = [first];
  let end = null;
  while (q.length) { // breadth-first along the built corridor to a tile that opens into the dome
    const e = q.shift();
    if (domeSide(e)) { end = e; break; }
    for (const s of e.links.keys()) {
      const [di, dj] = SIDES[s], nb = corridorTiles.get((e.tile.i + di) + ',' + (e.tile.j + dj));
      if (!nb || came.has(nb) || !nb.holder.visible || !nb.links.has(OPP[s])) continue;
      came.set(nb, e); q.push(nb);
    }
  }
  if (!end) return null;
  const s = domeSide(end), [di, dj] = SIDES[s], zf = vestibuleZ(end.tile, s);
  const along = (z, y) => ({ x: end.tile.x + di * z, z: end.tile.z + dj * z, y });
  const route = [along(zf + VEST_D + 0.35, -0.4), along(zf + VEST_D - 0.05, 0.12), along(zf - 0.2, 0.12)]; // up the stairs, out of the doorway
  for (let e = end; e; e = came.get(e)) {
    const ls = [...e.links.keys()], corner = ls.length === 2 && OPP[ls[0]] !== ls[1];
    if (e === end && zf - 0.2 < 0.1) continue; // (the doorway stands right at this tile's middle)
    if (corner) { // round the bend, along the middle of the curved tube
      const sx = e.links.has('E') ? 1 : -1, sz = e.links.has('S') ? 1 : -1, k = 0.5 - Math.SQRT1_2 * 0.5;
      route.push({ x: e.tile.x + sx * k, z: e.tile.z + sz * k, y: 0.12 });
    } else route.push({ x: e.tile.x, z: e.tile.z, y: 0.12 });
  }
  route.push(W(1.9, DZ, 0.12), W(1.55, DZ, 0.22), W(1.15, DZ, 0.22), W(-0.92, DZ, 0.22), W(-0.92, 0.72, 0.22)); // through the door, to the stove
  for (const p of route) p.inside = true;
  return { route, facing: Math.atan2(-c, sn), door: W(A, DZ) };
}
function buildTilePiece(e) {
  const h = e.holder; while (h.children.length) h.remove(h.children[0]);
  const sides = [...e.links.keys()], has = s => e.links.has(s);
  const straight = sides.length === 2 && OPP[sides[0]] === sides[1];
  const corner = sides.length === 2 && !straight;
  const arm = side => { const a = new THREE.Group(); a.rotation.y = YAW[side]; h.add(a); return a; };
  const put = (parent, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = mat !== tubeGlass; m.receiveShadow = true; parent.add(m); return m; };
  const rib = (parent, z) => { const r = put(parent, new THREE.TorusGeometry(C_ARCH + 0.01, 0.025, 4, 12, Math.PI), metal, 0, C_SPRING, z); r.scale.y = C_LIFT; return r; };
  // the parts that reach out past the tile edge, into the dome or into a home
  for (const s of sides) {
    const ext = e.links.get(s); if (!(ext > 0)) continue;
    const a = arm(s);
    put(a, new THREE.BoxGeometry(1.0, 0.12, ext), darkMetal, 0, 0.06, 0.5 + ext / 2);
    for (const sx of [-1, 1]) put(a, new THREE.BoxGeometry(0.07, C_KNEE, ext), paintedMetal, sx * 0.5, 0.12 + C_KNEE / 2, 0.5 + ext / 2);
    const arch = put(a, new THREE.CylinderGeometry(C_ARCH, C_ARCH, ext, 16, 1, true, -Math.PI / 2, Math.PI), tubeGlass, 0, C_SPRING, 0.5 + ext / 2);
    arch.rotation.x = -Math.PI / 2; arch.scale.z = C_LIFT;
    if (domeSide(e) === s) { // the doorway into the dome
      const v = vestibuleParts(), zf = vestibuleZ(e.tile, s);
      put(a, v.body, paintedMetal, 0, 0, zf);
      put(a, v.trim, darkMetal, 0, 0, zf - 0.03);
      put(a, v.back, hatchDark, 0, 0, zf + VEST_D - 0.01).rotation.y = Math.PI;
      put(a, new THREE.BoxGeometry(0.05, 0.08, 0.02), glowMat(0x7dffb0), 0.45, 0.75, zf - 0.01);
    }
    for (const sx of [-1, 1]) put(a, new THREE.BoxGeometry(0.04, 0.03, ext), corrGlow, sx * 0.44, 0.14, 0.5 + ext / 2);
  }
  if (corner) {
    // the bend turns about the tile corner between its two open sides; the tube's centre line is a quarter circle of radius 0.5
    const sx = has('E') ? 1 : -1, sz = has('S') ? 1 : -1, pivot = new THREE.Group();
    pivot.position.set(sx * 0.5, 0, sz * 0.5); h.add(pivot);
    const phi0 = ELBOW_PHI[sx + ',' + sz], Q = Math.PI / 2;
    const prof = []; // the arch's outline, from the outer wall over the top to the inner corner
    for (let k = 0; k <= 16; k++) { const th = k / 16 * Math.PI; prof.push(new THREE.Vector2(Math.max(0.001, 0.5 + 0.5 * Math.cos(th)), C_SPRING + C_ARCH * C_LIFT * Math.sin(th))); }
    put(pivot, new THREE.LatheGeometry(prof, 20, phi0, Q), tubeGlass, 0, 0, 0);                            // curved glass roof
    put(pivot, new THREE.CylinderGeometry(1.0, 1.0, 0.12, 20, 1, false, phi0, Q), darkMetal, 0, 0.06, 0);    // floor
    const wall = put(pivot, new THREE.CylinderGeometry(1.0, 1.0, C_KNEE, 20, 1, true, phi0, Q), paintedMetal.clone(), 0, 0.12 + C_KNEE / 2, 0);
    wall.material.side = THREE.DoubleSide;                                                                  // curved outer wall
    const strip = put(pivot, new THREE.TorusGeometry(0.94, 0.02, 4, 20, Q), corrGlow, 0, 0.14, 0);          // floor light round the bend
    strip.rotation.x = -Math.PI / 2; strip.rotation.z = phi0 - Math.PI / 2;
    const mid = phi0 + Q / 2, r = rib(pivot, 0);                                                            // one rib across the middle of the bend
    r.position.set(Math.sin(mid) * 0.5, C_SPRING, Math.cos(mid) * 0.5); r.rotation.y = mid + Math.PI / 2;
    return;
  }
  if (sides.length === 3) {
    // a T-junction: one piece, turned so its branch faces the side that is not part of the through run
    const branch = sides.find(s => !has(OPP[s])), t = arm(branch), geo = teeGlass();
    put(t, new THREE.BoxGeometry(1.0, 0.12, 1.0), darkMetal, 0, 0.06, 0);                                  // floor
    put(t, geo.glass, tubeGlass, 0, 0, 0);
    put(t, geo.seam, metal, 0, 0, 0);
    put(t, new THREE.BoxGeometry(1.0, C_KNEE, 0.07), paintedMetal, 0, 0.12 + C_KNEE / 2, -0.5);             // the wall opposite the branch
    for (const sx of [-1, 1]) {
      put(t, new THREE.BoxGeometry(0.09, C_KNEE + 0.04, 0.09), metal, sx * 0.5, 0.14 + C_KNEE / 2, 0.5);    // posts either side of the branch
      rib(t, 0).position.set(sx * 0.5, C_SPRING, 0); t.children[t.children.length - 1].rotation.y = Math.PI / 2; // frames where the run goes on
    }
    put(t, new THREE.BoxGeometry(1.0, 0.03, 0.04), corrGlow, 0, 0.14, -0.44);                               // floor light along the closed side
    for (const sx of [-1, 1]) put(t, new THREE.BoxGeometry(0.04, 0.03, 0.45), corrGlow, sx * 0.44, 0.14, 0.27); // and into the branch
    return;
  }
  put(h, new THREE.BoxGeometry(1.0, 0.12, 1.0), darkMetal, 0, 0.06, 0);                                    // floor
  for (const s of sides) {                                                                                 // half a tube out to each open side
    const a = arm(s), z0 = sides.length === 1 ? -0.5 : 0, L = 0.5 - z0;
    const arch = put(a, new THREE.CylinderGeometry(C_ARCH, C_ARCH, L, 16, 1, true, -Math.PI / 2, Math.PI), tubeGlass, 0, C_SPRING, (z0 + 0.5) / 2);
    arch.rotation.x = -Math.PI / 2; arch.scale.z = C_LIFT;
    if (straight) for (const sx of [-1, 1]) put(a, new THREE.BoxGeometry(0.04, 0.03, 0.5), corrGlow, sx * 0.44, 0.14, 0.25); // floor lights
  }
  if (straight) rib(arm(sides[0]), 0);
  else if (sides.length > 2) put(h, new THREE.TorusGeometry(0.28, 0.03, 6, 24), corrGlow, 0, 0.13, 0).rotation.x = Math.PI / 2; // light ring in a junction's floor
  for (const s of Object.keys(SIDES)) {
    if (has(s)) continue;
    const a = arm(s);
    if (sides.length > 2) put(a, new THREE.BoxGeometry(1.07, C_KNEE, 0.07), paintedMetal, 0, 0.12 + C_KNEE / 2, 0.5); // the wall along a junction's closed side
    else if (straight) put(a, new THREE.BoxGeometry(1.0, C_KNEE, 0.07), paintedMetal, 0, 0.12 + C_KNEE / 2, 0.5);    // side walls of a straight run
    if (sides.length === 1 && has(OPP[s])) { const cap = put(a, new THREE.CircleGeometry(C_ARCH, 20, 0, Math.PI), tubeGlass, 0, C_SPRING, 0.5); cap.scale.y = C_LIFT; rib(a, 0.5); } // a dead end is closed with glass
  }
}
// The pieces of a new home's corridor, in the order the builder lays them (from the home toward the dome).
function corridorPieces(cor) {
  const segs = cor.tiles.map(t => addCorridorTile(t, cor.links.get(tkey(t)) || []).holder);
  return { group: null, segs, glow: new THREE.MeshStandardMaterial() }; // (its own glow, so a paused home never dims the shared corridor lights)
}
// a new tile's piece (hidden until the builder lays it)
function addCorridorTile(t, links) {
  const holder = new THREE.Group(); holder.position.set(t.x, 0, t.z); holder.visible = false; island.add(holder);
  const e = { tile: t, links: new Map(links), holder };
  corridorTiles.set(tkey(t), e); buildTilePiece(e);
  return e;
}
// When a home's corridor is finished, the built tiles it joins open up toward it.
function openUpJoins(p) {
  for (const [k, l] of p.corrJoins) { const e = corridorTiles.get(k); if (!e) continue; for (const [s, ext] of l) e.links.set(s, ext); buildTilePiece(e); }
  p.corrJoins = null;
}
// The ghost's corridor: see-through blue pieces along the tiles the corridor would take.
const previewPool = [];
export function showCorridorPreview(tiles) {
  let i = 0;
  for (const t of tiles || []) {
    let m = previewPool[i];
    if (!m) { m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.4, 0.9), planMat); m.renderOrder = 9; island.add(m); previewPool.push(m); }
    m.position.set(t.x, 0.72, t.z); m.visible = true; i++;
  }
  for (; i < previewPool.length; i++) previewPool[i].visible = false;
}
export const corridorFor = check => (check && check.ok && check.corridor ? check.corridor.tiles : null);
// A conduit is drawn as a low casing with a glowing line along the top. Segments are revealed one by one as it is laid.
const casingMat = new THREE.MeshStandardMaterial({ color: 0x5a6184, roughness: 0.6, metalness: 0.35 });
const conduitGlows = [];
function conduitMesh(run, footprintCentre, color) {
  const g = new THREE.Group(), glow = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.0 });
  conduitGlows.push(glow);
  const pts = [{ x: footprintCentre.x, z: footprintCentre.z }, ...run.map(t => ({ x: t.x, z: t.z })), { x: run.hub.x, z: run.hub.z }];
  const segs = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], len = Math.hypot(b.x - a.x, b.z - a.z), seg = new THREE.Group();
    const casing = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, len + 0.34), casingMat); casing.position.y = 0.05; casing.receiveShadow = true;
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, len + 0.1), glow); line.position.y = 0.09;
    seg.add(casing, line);
    seg.position.set((a.x + b.x) / 2, 0, (a.z + b.z) / 2); seg.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
    seg.visible = false; g.add(seg); segs.push(seg);
  }
  island.add(g);
  return { group: g, segs, glow };
}

// ---------- the Fuel Refinery's site ----------
// The refinery is one long row: five 2×2 parts with a 1-tile pipe gap between each, 14 tiles long and 2 deep.
// Placing the Ice Melter picks the site: it stands at one end, and the row runs away from the dome (or whichever way
// fits). The rest of the row is kept for the later parts: nothing else can be built there, but bots may drive across it.
// It shows as a faint dashed outline with each future part's number and name.
export const REFINERY = [
  { type: 'iceMelter', name: 'Ice Melter' }, { type: 'electrolyzer', name: 'Electrolyzer' }, { type: 'gasChiller', name: 'Gas Chiller' },
  { type: 'fuelTanks', name: 'Fuel Tanks' }, { type: 'fuelLine', name: 'Fuel Line' },
];
const ROW = { E: [1, 0], S: [0, 1], W: [-1, 0], N: [0, -1] };
const ROW_YAW = { E: 0, S: -Math.PI / 2, W: Math.PI, N: Math.PI / 2 }; // turns the model's +x to point along the row
const SLOT_STEP = 3;
function refineryLayout(tile, dir) {
  const [ai, aj] = ROW[dir];
  const slots = REFINERY.map((p, k) => ({ ...p, k, i: tile.i + ai * SLOT_STEP * k, j: tile.j + aj * SLOT_STEP * k }));
  const i0 = Math.min(...slots.map(s => s.i)), j0 = Math.min(...slots.map(s => s.j));
  const i1 = Math.max(...slots.map(s => s.i)) + 1, j1 = Math.max(...slots.map(s => s.j)) + 1;
  const tiles = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) tiles.push(tileIJ(i, j));
  return { dir, slots, tiles, box: { x0: i0 * TILE, z0: j0 * TILE, x1: (i1 + 1) * TILE, z1: (j1 + 1) * TILE } };
}
function refineryProblem(L, restoring) {
  if (L.tiles.some(t => !t || !t.open)) return 'The Fuel Refinery needs a long strip of open snow for all 5 of its parts: 14 squares long and 2 wide. Try a bigger open space, away from other buildings.';
  if (!restoring && L.tiles.some(t => !isExplored(t.x, t.z))) return "Part of the Fuel Refinery's site is still in the fog. Scout all around it first.";
  return null;
}
// The site for an Ice Melter on this tile: the saved direction when loading, otherwise the first one that fits,
// trying the way that points away from the dome first.
function refineryAt(tile, dir, restoring) {
  const ox = tile.i * TILE + TILE - BASE.x, oz = tile.j * TILE + TILE - BASE.z;
  const order = dir ? [dir] : Object.keys(ROW).sort((a, b) => (ROW[b][0] * ox + ROW[b][1] * oz) - (ROW[a][0] * ox + ROW[a][1] * oz));
  let why = null;
  for (const d of order) {
    const L = refineryLayout(tile, d), bad = refineryProblem(L, restoring);
    if (!bad) return { ok: true, layout: L };
    why = why || bad;
  }
  return { ok: false, why, layout: refineryLayout(tile, order[0]) };
}
// The dashed outline of the site, with a numbered label over each part still to come.
const siteLine = new THREE.MeshBasicMaterial({ color: 0x8ff3ff, transparent: true, opacity: 0.55, depthWrite: false });
const siteFill = new THREE.MeshBasicMaterial({ color: 0x4fd8ff, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide });
const siteBad = new THREE.MeshBasicMaterial({ color: 0xff8a4a, transparent: true, opacity: 0.6, depthWrite: false });
const labelCache = {};
function slotLabel(k, name) {
  if (!labelCache[k]) {
    const cv = document.createElement('canvas'); cv.width = 320; cv.height = 80;
    const c = cv.getContext('2d');
    c.fillStyle = 'rgba(14,20,38,0.82)'; c.beginPath(); c.roundRect(2, 8, 316, 64, 32); c.fill();
    c.strokeStyle = 'rgba(143,243,255,0.7)'; c.lineWidth = 3; c.stroke();
    c.fillStyle = '#8ff3ff'; c.beginPath(); c.arc(40, 40, 24, 0, 7); c.fill();
    c.fillStyle = '#0e1426'; c.font = 'bold 32px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(k + 1), 40, 42);
    c.fillStyle = '#d8f4ff'; c.font = 'bold 30px system-ui, sans-serif'; c.textAlign = 'left'; c.fillText(name, 76, 42);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    labelCache[k] = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  }
  const s = new THREE.Sprite(labelCache[k]); s.scale.set(2.7, 0.675, 1); s.renderOrder = 7; return s;
}
function dashedRect(g, x0, z0, x1, z1, mat, y = 0.11) {
  const DASH = 0.32, GAP = 0.2, W = 0.06;
  for (const [ax, az, bx, bz] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]) {
    const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
    for (let d = 0; d < len - 0.05; d += DASH + GAP) {
      const l = Math.min(DASH, len - d), m = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(ux) * l + Math.abs(uz) * W, 0.02, Math.abs(uz) * l + Math.abs(ux) * W), mat);
      m.position.set(ax + ux * (d + l / 2), y, az + uz * (d + l / 2)); m.renderOrder = 3; g.add(m);
    }
  }
}
function siteGhost(L, { bad = false, labels = true } = {}) {
  const g = new THREE.Group(), line = bad ? siteBad : siteLine, pad = 0.08;
  g.userData.slots = [];
  for (const s of L.slots) {
    if (s.k === 0) { g.userData.slots.push(null); continue; } // the Ice Melter itself has its own outline
    const sg = new THREE.Group();
    const x0 = s.i * TILE + pad, z0 = s.j * TILE + pad, x1 = (s.i + 2) * TILE - pad, z1 = (s.j + 2) * TILE - pad;
    dashedRect(sg, x0, z0, x1, z1, line);
    if (!bad) { const f = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), siteFill); f.rotation.x = -Math.PI / 2; f.position.set((x0 + x1) / 2, 0.1, (z0 + z1) / 2); f.renderOrder = 2; sg.add(f); }
    if (labels) { const lab = slotLabel(s.k, s.name); lab.position.set((x0 + x1) / 2, 1.1, (z0 + z1) / 2); sg.add(lab); }
    // a dashed pipe run across the gap to the part before it
    const prev = L.slots[s.k - 1], [ai, aj] = ROW[L.dir];
    const ax = prev.i * TILE + TILE + ai * TILE, az = prev.j * TILE + TILE + aj * TILE, bx = s.i * TILE + TILE - ai * TILE, bz = s.j * TILE + TILE - aj * TILE;
    for (let f = 0.1; f < 0.95; f += 0.4) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(ai ? 0.18 : 0.08, 0.02, aj ? 0.18 : 0.08), line);
      m.position.set(ax + (bx - ax) * f + ai * 0.09, 0.11, az + (bz - az) * f + aj * 0.09); m.renderOrder = 3; sg.add(m);
    }
    g.add(sg); g.userData.slots.push(sg);
  }
  island.add(g);
  return g;
}
const dropGhost = g => { if (!g) return; island.remove(g); g.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); };
// While the player is choosing where the Ice Melter goes, the whole site is shown with it.
let sitePreview = null, previewKey = '';
export function showRefineryPreview(check) {
  const L = check && check.refineryPreview, key = L ? `${L.slots[0].i},${L.slots[0].j},${L.dir},${check.ok}` : '';
  if (key === previewKey) return;
  previewKey = key; dropGhost(sitePreview); sitePreview = null;
  if (L) sitePreview = siteGhost(L, { bad: !check.ok });
}
// The refinery site, once an Ice Melter has been placed (or null).
export const refinerySite = () => { const p = placed.find(q => q.refinery); return p ? p.refinery : null; };

// ---------- placing ----------
export const placed = []; // { type, x, z, group, conduit, state: 'planned' | 'building' | 'laying' | 'done', progress }

// The tiles a building of this type would cover if its corner tile is `tile`.
function footprintAt(type, tile) {
  const n = BUILDINGS[type].size, tiles = [];
  for (let dj = 0; dj < n; dj++) for (let di = 0; di < n; di++) tiles.push(tileIJ(tile.i + di, tile.j + dj));
  return tiles;
}
// The tiles kept clear in front of a building's door (the greenhouse has one), so colonists can walk up to it.
// It turns with the building: quarter turn 0 puts the door east, 1 north, 2 west, 3 south.
export function porchAt(type, tile, rot = 0) {
  if (!BUILDINGS[type].porch) return [];
  const n = BUILDINGS[type].size, mid = Math.floor(n / 2), r = (((rot ?? 0) | 0) % 4 + 4) % 4;
  const at = k => r === 0 ? tileIJ(tile.i + n, tile.j + k) : r === 1 ? tileIJ(tile.i + k, tile.j - 1) : r === 2 ? tileIJ(tile.i - 1, tile.j + k) : tileIJ(tile.i + k, tile.j + n);
  return [at(mid - 1), at(mid)];
}
export function footprintCentre(type, tile) { const n = BUILDINGS[type].size * TILE; return { x: tile.i * TILE + n / 2, z: tile.j * TILE + n / 2 }; }

// A later Fuel Refinery part (the Electrolyzer, ...) has its own spot in the row the Ice Melter picked: it goes there and
// nowhere else, facing along the row, and its pipe joins the part before it (so it needs no conduit of its own).
export function slotTile(type) {
  const site = refinerySite(), b = BUILDINGS[type];
  if (!site || !b || !b.slot) return null;
  const sl = site.layout.slots[b.slot];
  return tileIJ(sl.i, sl.j);
}
function checkSlot(type, tile) {
  const b = BUILDINGS[type], site = refinerySite(), at = slotTile(type);
  if (!site || !at) return { ok: false, why: `Build the Ice Melter first: it picks the Fuel Refinery's site, and the ${b.name} goes next to it.` };
  const turn = ROT_DIR.indexOf(site.dir);
  if (tile !== at) return { ok: false, why: `The ${b.name} has its own spot in the Fuel Refinery row: number ${b.slot + 1}, next to the ${REFINERY[b.slot - 1].name}.`, turn };
  const footprint = footprintAt(type, at);
  if (footprint.some(t => !t || !(t.refinery || t.open))) return { ok: false, why: `Something is standing in the ${b.name}'s spot in the refinery row.`, turn };
  return { ok: true, footprint, porch: [], run: [], source: null, slot: { dir: site.dir, k: b.slot }, turn };
}
// Can this building go here? Returns { ok, why, footprint, run, turn }. `rot` is the player's quarter turns (0..3),
// or null to let the game choose (the homes and the Canteen then take the door side with the shortest corridor).
const ROT_DIR = ['E', 'N', 'W', 'S'];
export function checkPlace(type, tile, { dir = null, restoring = false, rot = null } = {}) {
  const want = rot == null ? null : ((rot | 0) % 4 + 4) % 4;
  if (want != null && BUILDINGS[type] && BUILDINGS[type].refinery) dir = ROT_DIR[want];
  if (!tile) return { ok: false, why: 'Point at the snow.' };
  if (BUILDINGS[type] && BUILDINGS[type].slot) return checkSlot(type, tile);
  const footprint = footprintAt(type, tile);
  if (footprint.some(t => t && t.refinery)) return { ok: false, why: "That ground is kept for the Fuel Refinery's other parts. Pick open snow somewhere else." };
  if (footprint.some(t => !t || !t.open)) return { ok: false, why: 'That ground is taken. Pick open snow.' };
  const porch = porchAt(type, tile, want ?? 0);
  if (porch.some(t => !t || !t.open)) return { ok: false, why: 'The greenhouse door needs open snow in front of it. Try a spot nearby.' };
  const c = footprintCentre(type, tile);
  if (!isExplored(c.x, c.z)) return { ok: false, why: 'Scout that ground first. You can only build where the fog has cleared.' };
  const b = BUILDINGS[type], source = sourceFor(type, c.x, c.z);
  if (b.source && !source) {
    const kind = KINDS[b.source].name.toLowerCase();
    const any = spots.some(s => s.found && s.kind === b.source && !s.usedBy);
    return { ok: false, why: any ? `The ${b.name} has to be close to a ${kind}. Look for the glowing rings.` : `The ${b.name} needs a ${kind}, and you have not found a free one yet. Keep scouting!` };
  }
  if (b.corridor) {
    const corridor = routeCorridor(type, tile, footprint, want);
    if (!corridor && want != null && routeCorridor(type, tile, footprint)) return { ok: false, turn: want, why: `No corridor can reach the ${b.name}'s door on that side. Tap ⟳ Rotate to turn its door another way.` };
    if (!corridor) return { ok: false, turn: want, why: `The ${b.name} needs a covered corridor to the dome (from its north, west or east side) or to a corridor already built, and none can reach from here. Try a spot a little closer, away from the airlock and the landing pad.` };
    if (boxesIn([...footprint, ...corridor.tiles])) return { ok: false, why: 'Its corridor would wall in some ground, so the bots could not get there. Try a spot nearby.' };
    return { ok: true, footprint, porch, run: [], corridor, source, turn: quarter(corridor.rot) };
  }
  let refinery = null;
  if (b.refinery && !b.slot && !refinerySite()) { // the first refinery part picks the site for all of them
    const r = refineryAt(tile, dir, restoring);
    if (!r.ok) return { ok: false, why: r.why, refineryPreview: r.layout, turn: ROT_DIR.indexOf(r.layout.dir) };
    refinery = r.layout;
  }
  const run = routeConduit(footprint, refinery ? refinery.tiles : []);
  const turn = refinery ? ROT_DIR.indexOf(refinery.dir) : want ?? 0;
  if (!run) return { ok: false, why: 'A conduit cannot reach the base from there.', refineryPreview: refinery, turn };
  return { ok: true, footprint, porch, run, source, refinery, refineryPreview: refinery, turn };
}

// Place it: pay, reserve the ground, and hand the site to the builder bot. Returns the new site or null.
// Every building can be turned: its door (or, for the Fuel Refinery, the way its row runs) faces the player's way.
export const canTurn = type => !!BUILDINGS[type] && !BUILDINGS[type].slot; // (a later refinery part lines up with the row)
export function place(type, tile, { restoring = false, dir = null, rot = null } = {}) {
  const check = checkPlace(type, tile, { dir, restoring, rot });
  if (!check.ok || (!restoring && !canAfford(type))) return null;
  if (!restoring) for (const [good, n] of Object.entries(BUILDINGS[type].cost)) addStock(good, -n);
  const c = footprintCentre(type, tile);
  for (const t of check.footprint) { t.open = false; t.walk = false; refreshTile(t); }
  for (const t of check.run) { t.open = false; t.conduit = true; refreshTile(t); }  // still fine to drive over
  for (const t of check.porch) { t.open = false; t.walk = false; t.porch = true; refreshTile(t); }
  if (check.corridor) for (const t of check.corridor.tiles) { t.open = false; t.walk = false; t.corridor = true; refreshTile(t); } // the walkway: bots go round it
  if (check.refinery) for (const t of check.refinery.tiles) if (t.open) { t.open = false; t.refinery = true; refreshTile(t); } // kept for the later parts (still fine to drive over)
  const group = buildModel(type);
  group.position.set(c.x, 0, c.z); group.scale.set(1, 0.02, 1); group.visible = false;
  if (group.userData.stages) { group.scale.set(1, 1, 1); for (const sg of group.userData.stages) { sg.scale.y = 0.02; sg.visible = false; } }
  island.add(group);
  const plan = planModel(type, c);
  if (check.corridor) { group.rotation.y = check.corridor.rot; plan.rotation.y = check.corridor.rot; }
  if (check.refinery) { group.rotation.y = ROW_YAW[check.refinery.dir]; plan.rotation.y = ROW_YAW[check.refinery.dir]; }
  const turn = check.turn ?? 0; // quarter turns (its front, local +x, turns with it)
  if (turn && !check.corridor && !check.refinery) { group.rotation.y = turn * Math.PI / 2; plan.rotation.y = turn * Math.PI / 2; }
  if (check.source) check.source.usedBy = type; // one machine per spot
  const site = { type, tile: { i: tile.i, j: tile.j }, x: c.x, z: c.z, group, plan, worker: null, doorOpen: 0, doorShown: 0, conduit: check.corridor ? corridorPieces(check.corridor) : check.slot ? { group: null, segs: [], glow: new THREE.MeshStandardMaterial() } : conduitMesh(check.run, c, BUILDINGS[type].pipe), corrJoins: check.corridor ? [...check.corridor.links].filter(([k]) => !check.corridor.tiles.some(t => tkey(t) === k)) : null, state: 'planned', progress: 0, run: check.run, source: check.source };
  site.joinLinks = site.corrJoins; // (kept: a home that moves away closes these openings again)
  site.joinKeys = site.corrJoins ? site.corrJoins.map(([k]) => k) : []; // other corridor tiles this one opens into
  site.corridorKeys = check.corridor ? check.corridor.tiles.map(tkey) : [];
  if (check.refinery) site.refinery = { dir: check.refinery.dir, layout: check.refinery, ghost: siteGhost(check.refinery) };
  site.rot = turn;
  if (check.corridor) site.cr = rulesV;
  placed.push(site);
  return site;
}

// What cancelling an unfinished building gives back: everything if work has not started, otherwise the part of the
// cost not yet used. A building whose conduit or corridor is already being laid is finished, so it cannot be cancelled.
export function cancelInfo(site) {
  if (!site || site.state === 'done' || site.state === 'laying') return { ok: false, why: 'It is nearly finished: the conduit is being laid.' };
  if (site.from) return { ok: true, refund: {}, moved: true }; // a building on the move goes back where it was
  const later = site.refinery && placed.find(o => o !== site && BUILDINGS[o.type].slot);
  if (later) return { ok: false, why: `The ${BUILDINGS[later.type].name} is joined on to it. Cancel the ${BUILDINGS[later.type].name} first.` };
  const mine = new Set(site.corridorKeys || []);
  if (mine.size && placed.some(o => o !== site && (o.joinKeys || []).some(k => mine.has(k))))
    return { ok: false, why: "Another home's corridor runs into this one. Cancel that home first." };
  const left = site.state === 'building' ? 1 - (site.progress || 0) : 1;
  const refund = {};
  for (const [good, n] of Object.entries(BUILDINGS[site.type].cost)) { const r = Math.round(n * left); if (r > 0) refund[good] = r; }
  return { ok: true, refund, started: site.state === 'building' };
}
// Take an unfinished building away: its model, plan, conduit or corridor pieces go, and its ground is open again.
// (The caller stops the builder bot and pays back cancelInfo(site).refund.)
export function removeSite(site, { keepMeshes = false } = {}) {
  const i = placed.indexOf(site);
  if (i < 0) return false;
  placed.splice(i, 1);
  island.remove(site.plan);
  if (!keepMeshes) dropMeshes(site);
  if (site.pack) dropPack(site);
  if (site.state === 'done') closeJoins(site);
  for (const k of site.corridorKeys || []) corridorTiles.delete(k);
  const tile = tileIJ(site.tile.i, site.tile.j);
  const free = t => { if (!t) return; t.open = !t.conduit; t.walk = true; t.porch = false; t.corridor = false; refreshTile(t); };
  if (tile) { footprintAt(site.type, tile).forEach(free); porchAt(site.type, tile, site.rot).forEach(free); }
  for (const k of site.corridorKeys || []) { const [ci, cj] = k.split(',').map(Number); free(tileIJ(ci, cj)); }
  // a conduit tile goes back to plain snow unless another building's conduit shares it
  for (const t of site.run || []) if (!placed.some(o => (o.run || []).includes(t))) { t.conduit = false; t.open = true; refreshTile(t); }
  if (site.source && site.source.usedBy === site.type) site.source.usedBy = null;
  const keep = BUILDINGS[site.type].slot && refinerySite(); // a later part's spot stays kept for the refinery
  if (keep && tile) for (const t of footprintAt(site.type, tile)) if (t && keep.layout.tiles.includes(t)) { t.refinery = true; t.open = false; refreshTile(t); }
  if (site.refinery) { // the whole refinery site is given back
    dropGhost(site.refinery.ghost); site.refinery.ghost = null;
    for (const t of site.refinery.layout.tiles) if (t && t.refinery) { t.refinery = false; t.open = !t.conduit; refreshTile(t); }
  }
  return true;
}

// While a saved colony loads, every saved building's ground is reserved first, so an earlier building's conduit
// can never be routed across a later building's spot (routes can change when the rules change between versions).
const reservedTiles = [];
export function reserveGround(list) {
  for (const b of list) {
    if (!BUILDINGS[b.type]) continue;
    const tile = tileIJ(b.i, b.j);
    if (!tile) continue;
    const site = BUILDINGS[b.type].refinery && ROW[b.dir] ? refineryLayout(tile, b.dir).tiles : []; // a refinery keeps its whole row
    // a building that was being moved also keeps the spot it came from, so it can still be put back there
    const from = b.from && tileIJ(b.from.i, b.from.j), back = from ? [...footprintAt(b.type, from), ...porchAt(b.type, from, b.from.rot)] : [];
    for (const t of [...footprintAt(b.type, tile), ...porchAt(b.type, tile, b.rot), ...site, ...back]) if (t) { t.reserved = true; reservedTiles.push(t); }
  }
}
export function releaseGround() { while (reservedTiles.length) reservedTiles.pop().reserved = false; }

// Put a saved building back (already paid for). If it was finished, it appears finished, conduit and all.
export function restoreBuilding(type, tile, done, dir = null, rot = null) {
  if (type === 'radioTower') type = 'radioDish';
  let site = place(type, tile, { restoring: true, dir: ROW[dir] ? dir : null, rot });
  // older saves had a smaller greenhouse: if the new, bigger one does not fit where it stood, try a step to each side
  for (const [di, dj] of [[-1, 0], [0, -1], [-1, -1], [-2, 0], [0, -2], [-2, -1], [-1, -2], [-2, -2]]) {
    if (site || !['greenhouse', 'storage'].includes(type)) break; // (both grew bigger)
    const t = tileIJ(tile.i + di, tile.j + dj);
    if (t) site = place(type, t, { restoring: true, rot });
  }
  if (!site) return null;
  if (done) finishSite(site);
  return site;
}
// Show a building finished at once, conduit and all.
function finishSite(site) {
  site.state = 'done'; site.progress = 1;
  site.group.visible = true; site.group.scale.set(1, 1, 1); site.plan.visible = false;
  for (const sg of site.group.userData.stages || []) { sg.scale.y = 1; sg.visible = true; }
  for (const seg of site.conduit.segs) seg.visible = true;
  if (site.group.userData.plants) for (const pl of site.group.userData.plants) pl.scale.setScalar(1);
}

// ---------- moving a finished building ----------
// The player taps a building, then Move: a ghost picks the new spot (and turn) while the building still stands.
// On Move here, its ground, conduit and corridor are handed over to the new spot at once, and the builder bot drives
// over, packs the old one up (it folds down stage by stage and its conduit rolls up), carries it, and builds it again
// at the new spot. Moving is free. The old ground stays blocked until it is packed up, so nothing is built on top of it.
const siteTiles = site => {
  const tile = tileIJ(site.tile.i, site.tile.j);
  if (!tile) return [];
  const corr = (site.corridorKeys || []).map(k => { const [i, j] = k.split(',').map(Number); return tileIJ(i, j); });
  return [...new Set([...footprintAt(site.type, tile), ...porchAt(site.type, tile, site.rot), ...corr, ...(site.run || []), ...(site.refinery ? site.refinery.layout.tiles : [])])].filter(Boolean);
};
function dropMeshes(site) {
  island.remove(site.group);
  if (site.conduit.group) island.remove(site.conduit.group);
  else for (const h of site.conduit.segs) island.remove(h);
}
// A moved home's corridor no longer runs into the corridor tiles it joined: close those openings again.
function closeJoins(site) {
  for (const [k, l] of site.joinLinks || []) {
    const e = corridorTiles.get(k);
    if (!e) continue;
    for (const [s] of l) e.links.delete(s);
    buildTilePiece(e);
  }
}
// Can this building be moved at all? { ok, why }
export const refineryParts = () => placed.filter(o => BUILDINGS[o.type].slot); // the later parts, joined on to the Ice Melter
export function canMove(site) {
  if (!site || site.state !== 'done') return { ok: false, why: 'Only a finished building can be moved.' };
  if (BUILDINGS[site.type].slot) return { ok: false, why: `The ${BUILDINGS[site.type].name} is joined on to the Ice Melter. Move the Ice Melter, and the whole Fuel Refinery comes with it.` };
  if (site.refinery && refineryParts().some(o => o.state !== 'done')) return { ok: false, why: 'Wait until the builder bot has finished the Fuel Refinery part it is working on.' };
  const mine = new Set(site.corridorKeys || []);
  const other = mine.size && placed.find(o => o !== site && (o.joinKeys || []).some(k => mine.has(k)));
  if (other) return { ok: false, why: `The ${BUILDINGS[other.type].name}'s corridor runs through this one, so it has to stay. Move the ${BUILDINGS[other.type].name} first.` };
  return { ok: true };
}
// Would it fit at this spot, if it were not standing where it is now? (Checked with the building lifted off the map
// for a moment: its own ground, conduit and corridor count as free, so it can also move just a step.)
export function checkMove(site, tile, rot) {
  const tiles = siteTiles(site), snap = tiles.map(t => [t, t.open, t.walk, t.conduit, t.porch, t.corridor, t.refinery]);
  const corr = (site.corridorKeys || []).map(k => [k, corridorTiles.get(k)]);
  const at = placed.indexOf(site), used = site.source ? site.source.usedBy : null;
  placed.splice(at, 1);
  for (const [k] of corr) corridorTiles.delete(k);
  if (site.source && used === site.type) site.source.usedBy = null;
  for (const t of tiles) {
    if (t.refinery && site.refinery) t.refinery = false;
    if ((site.run || []).includes(t) && !placed.some(o => (o.run || []).includes(t))) t.conduit = false;
    t.porch = false; t.corridor = false; t.walk = true; t.open = !t.conduit && !t.refinery;
  }
  let check;
  try {
    check = checkPlace(site.type, tile, { rot });
    // with later parts standing, the new site may not overlap the old one (they are carried over one after another)
    if (check.ok && check.refinery && refineryParts().length && check.refinery.tiles.some(t => site.refinery.layout.tiles.includes(t)))
      check = { ...check, ok: false, why: 'The whole Fuel Refinery moves together: pick a spot clear of where it stands now.' };
  }
  finally {
    for (const [t, open, walk, conduit, porch, corridor, refinery] of snap) Object.assign(t, { open, walk, conduit, porch, corridor, refinery });
    for (const [k, e] of corr) if (e) corridorTiles.set(k, e);
    placed.splice(at, 0, site);
    if (site.source) site.source.usedBy = used;
  }
  return check;
}
// Move it: returns the new site (unfinished, for the builder bot), or null if it does not fit there.
export function moveSite(old, tile, rot) {
  const pre = checkMove(old, tile, rot);
  if (!pre.ok) return null;
  const from = { i: old.tile.i, j: old.tile.j, rot: old.rot ?? 0, dir: old.refinery ? old.refinery.dir : null };
  const oldTiles = siteTiles(old), walkWas = new Map(oldTiles.map(t => [t, t.walk]));
  const pack = { group: old.group, segs: old.conduit.segs, conduitGroup: old.conduit.group, x: old.x, z: old.z, type: old.type, done: false, held: [] };
  removeSite(old, { keepMeshes: true });
  const site = place(old.type, tile, { restoring: true, rot });
  if (!site) { // (it fitted a moment ago, so this should not happen: put it straight back)
    const back = place(old.type, tileIJ(from.i, from.j), { restoring: true, rot: from.rot, dir: from.dir });
    island.remove(pack.group); if (pack.conduitGroup) island.remove(pack.conduitGroup); else for (const h of pack.segs) island.remove(h);
    if (back) finishSite(back);
    return null;
  }
  site.from = from;
  const now = new Set(siteTiles(site));
  pack.held = oldTiles.filter(t => !now.has(t) && !t.conduit && !t.corridor && !t.refinery);
  for (const t of pack.held) { t.open = false; t.walk = walkWas.get(t); t.held = true; refreshTile(t); }
  site.pack = pack;
  return site;
}
// The builder bot has packed the old building up: take it off the map and free the ground it held.
export function packedUp(site) {
  if (!site.pack || site.pack.done) return;
  dropPack(site);
}
function dropPack(site) {
  const pack = site.pack;
  if (pack.done) return;
  pack.done = true;
  island.remove(pack.group);
  if (pack.conduitGroup) island.remove(pack.conduitGroup); else for (const h of pack.segs) island.remove(h);
  for (const t of pack.held) if (t.held) { t.held = false; t.open = !t.conduit && !t.corridor && !t.refinery && !t.porch; t.walk = !t.corridor && !t.porch; refreshTile(t); }
}
// Cancel a move: the building goes back where it was, finished. If that ground has been taken since (only possible
// after loading a saved game), it is finished where it was going instead. Returns the building.
export function undoMove(site) {
  const from = site.from, type = site.type, here = { i: site.tile.i, j: site.tile.j, rot: site.rot };
  removeSite(site);
  let back = place(type, tileIJ(from.i, from.j), { restoring: true, rot: from.rot, dir: from.dir });
  if (!back && !BUILDINGS[type].refinery) back = place(type, tileIJ(from.i, from.j), { restoring: true }); // (its door another way, if a corridor cannot reach the old side now)
  if (!back) back = place(type, tileIJ(here.i, here.j), { restoring: true, rot: here.rot });
  if (back) finishSite(back);
  return back;
}

export function updateBuildings(t, dt) {
  const working = p => p.state === 'done' && p.powered !== false; // built, and has power
  for (const s of spinners) if (placed.some(p => p.group === s.owner && working(p))) s.mesh.rotation[s.axis || 'y'] += s.speed * dt;
  for (const p of placed) {
    if (p.corrJoins && p.state === 'done') openUpJoins(p);
    const u = p.group.userData, running = working(p);
    const cooking = running && !!p.worker; // (the Canteen's stove and chimney only work while its cook is at the stove)
    if (u.steam) u.steam.visible = u.hobs ? cooking : u.heater ? !!p.melting : running;
    if (u.heater) { // the Ice Melter: its coil glows while it melts, the sight glass shows the meltwater, the light shows it is running
      u.heater.emissiveIntensity = p.melting ? 0.9 + Math.sin(t * 2.2) * 0.15 : 0;
      u.melt.scale.y = Math.max(0.03, Math.min(1, p.meltFrac || 0));
      u.status.emissiveIntensity = p.melting ? 1.4 : 0;
    }
    if (u.outletCap) { // the Ice Melter's outlet cap comes off once the Electrolyzer's pipe is joined on
      const e = placed.find(q => q.type === 'electrolyzer');
      u.outletCap.visible = !(e && (e.state === 'done' || e.state === 'laying' || (e.state === 'building' && (e.progress || 0) > 0.05)));
    }
    if (u.splitter) { // the Electrolyzer: bubbles rise in the separator column and its light is on while it splits water
      u.status.emissiveIntensity = p.splitting ? 1.4 : 0;
      for (const b of u.bubbles) { b.m.visible = !!p.splitting; if (p.splitting) { const f = (t * (b.speed || 0.7) + b.phase) % 1; b.m.position.y = b.h ? b.y0 + f * b.h : 0.36 - 0.14 + f * 0.5; } }
    }
    if (p.refinery && p.refinery.ghost) p.refinery.ghost.userData.slots.forEach((sg, k) => { if (sg) sg.visible = !placed.some(q => q.type === REFINERY[k].type); });
    if (u.hobs) u.hobs.visible = cooking;
    if (u.lamp) u.lamp.visible = running;
    if (u.pocket) { // the Canteen's door slides into its wall while someone walks through
      const gap = p.doorOpen - p.doorShown;
      p.doorShown += Math.sign(gap) * Math.min(Math.abs(gap), dt * 1.8);
      u.pocket.position.x = -0.72 * p.doorShown;
    }
    if (u.door) { // the sliding door eases toward open or shut
      const gap = p.doorOpen - p.doorShown;
      p.doorShown += Math.sign(gap) * Math.min(Math.abs(gap), dt * 1.6);
      u.door.position.z = p.doorShown * GH.slide;
    }
    if (u.waves) { // the radio dish: sweeps slowly while it listens; tips up to the sky and sends waves out while calling
      const calling = running && !!p.calling;
      if (running && !calling) u.aim.rotation.y += dt * 0.12;
      u.tilt.rotation.x += ((calling ? -0.12 : -0.8) - u.tilt.rotation.x) * Math.min(1, dt * 0.8);
      u.gem.material.emissiveIntensity = !running ? 0.4 : calling ? 2.2 + Math.sin(t * 9) * 0.8 : 1.2 + Math.sin(t * 2) * 0.3;
      u.waves.forEach((w, i) => { const f = ((t * 0.6 + i / 3) % 1); w.visible = calling; w.position.y = 1.1 + f * 6; w.scale.setScalar(0.5 + f * 2.5); w.material.opacity = 0.6 * (1 - f); });
    }
    if (u.gauges) for (const gg of u.gauges) gg.fill.scale.y = Math.max(0.03, Math.min(1, stock[gg.good] / capacity(gg.good))); // how full the store is
    if (u.plants && running) for (const pl of u.plants) pl.scale.setScalar(Math.min(1, pl.scale.x + dt * 0.08 * workBoost(p))); // vegetables slowly grow
  }
  for (const r of rings) r.material.opacity = 0.45 + 0.25 * Math.sin(t * 3);
  // a placed building shows as a see-through blue plan until the builder bot has finished raising it
  planMat.opacity = 0.2 + 0.08 * Math.sin(t * 3); planLine.opacity = 0.55 + 0.25 * Math.sin(t * 3);
  for (const p of placed) p.plan.visible = p.state === 'planned' || p.state === 'building';
  for (const g of conduitGlows) g.emissiveIntensity = 0.85 + 0.35 * Math.sin(t * 3);
  for (const p of placed) if (p.state === 'done' && p.powered === false) p.conduit.glow.emissiveIntensity = 0.12; // a paused machine's line goes dark
}

// ---------- glowing rings that show where a building may go ----------
const ringMat = new THREE.MeshBasicMaterial({ color: 0x7dffb0, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
const rings = [];
// Show rings round every free spot that the chosen building can use (or hide them all with null).
export function showSourceRings(type) {
  for (const r of rings) r.visible = false;
  if (!type) return;
  const kind = BUILDINGS[type].source;
  let n = 0;
  for (const s of spots) {
    if (!s.found || s.kind !== kind || s.usedBy) continue;
    let r = rings[n];
    if (!r) {
      r = new THREE.Mesh(new THREE.RingGeometry(NEAR - 0.25, NEAR, 64), ringMat.clone());
      r.rotation.x = -Math.PI / 2; r.renderOrder = 9; island.add(r); rings.push(r);
    }
    r.material.color.setHex(KINDS[kind].color);
    r.position.set(s.x, 0.15, s.z); r.visible = true; n++;
  }
}
