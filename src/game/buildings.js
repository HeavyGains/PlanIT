// Buildings the player can place, the utility hub at the base, and the conduits that link them.
//
// A machine like the Air Maker stands on its own, but it has to reach the colony: a conduit runs from it
// along the snow to the utility hub beside the dome. Conduits lie flat, so bots drive straight over them.
// Nothing else can be built on a conduit tile.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { island } from '../world/island.js';
import { metal, darkMetal, paintedMetal, composite, soil } from '../world/materials.js';
import { BASE } from '../world/layout.js';
import { grid, block, TILE, refreshTile } from '../grid.js';
import { stock, addStock } from './inventory.js';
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
  // ---- special buildings: each one is unlocked by sampling one of the special crystals, and goes up in stages ----
  radioTower: {
    name: 'Radio Tower', icon: '📡', cost: { ice: 16, crystal: 1 }, size: 3, pipe: 0xff7fb0, source: null,
    unlock: 'rose', limit: 1, buildTime: 20,
    stages: ['pouring the foundation and building the radio hut', 'raising the lower mast', 'raising the upper mast and the dish', 'fitting the Rose Spar crystal at the top'],
    blurb: 'A tall tower that calls shuttles from far away, so two more colonists come to live here. Build it on any open, scouted snow.',
    fact: 'Radios send messages as invisible waves that travel at the speed of light. Real radios keep perfect time with a tiny crystal that wobbles millions of times every second!',
  },
};
// The walk-in greenhouse's sizes, shared with the colonists who walk in and out of it.
export const GH = { floor: 0.22, doorW: 0.95, doorH: 1.8, ramp: 0.6, slide: 0.92 };

// Jobs: one colonist can work at each of these. Anyone helps a little; the right specialty helps most.
export const JOBS = {
  greenhouse:   { best: ['botanist'],              does: 'tends the plants',      to: 'tend the plants' },
  airMaker:     { best: ['botanist'],              does: 'looks after the algae', to: 'look after the algae' },
  waterStation: { best: ['geologist', 'engineer'], does: 'runs the ice melter',  to: 'run the ice melter' },
  geothermal:   { best: ['engineer', 'geologist'], does: 'runs the turbine',     to: 'run the turbine' },
};
export const BOOST = { any: 1.25, best: 1.5 };
export const isBestFit = (type, specialty) => !!JOBS[type] && JOBS[type].best.includes(specialty);
// How much faster a building works with its worker: 1 with nobody, 1.25 with anyone, 1.5 with the right specialty.
export const workBoost = p => !p.worker ? 1 : isBestFit(p.type, p.worker.specialty) ? BOOST.best : BOOST.any;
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
// East, north and west of the dome (the airlock faces south-east, the storage tank sits south-west).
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
// a straight bar from point a to point b (for lattice masts and frames)
function strut(a, b, r, mat) {
  const d = new THREE.Vector3().subVectors(b, a), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 6), mat);
  m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  m.castShadow = true; return m;
}
const glowMat = hex => new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.2, roughness: 0.3 });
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
  } else if (type === 'radioTower') {
    // A 6 m lattice mast with a dish and a glowing Rose Spar crystal at the top, and a little radio hut beside it.
    // It is built in four stages; each stage is its own group, grown upward from its own base height.
    g.children[0].scale.set(1.5, 1, 1.5);                                                              // bigger foundation pad
    const stages = [];
    const stage = y0 => { const sg = new THREE.Group(); sg.position.y = y0; g.add(sg); stages.push(sg); };
    // put a part into a stage, at its height on the finished tower (a ready-made part keeps its own position)
    const put = (sg, y0, geo, mat, x, y, z) => { const m = geo.isObject3D ? geo : new THREE.Mesh(geo, mat); if (!geo.isObject3D) { m.position.set(x, y - y0, z); m.castShadow = true; m.receiveShadow = true; } else m.position.y -= y0; sg.add(m); return m; };
    const MX = 0.35, MZ = -0.35, TOP = 5.4;                                                            // where the mast stands
    const legAt = (k, y) => { const r = 0.78 - (0.78 - 0.22) * (y / TOP), a = k * Math.PI * 2 / 3 + 0.5; return new THREE.Vector3(MX + Math.cos(a) * r, y, MZ + Math.sin(a) * r); };
    const accent = glowMat(0xff7fb0);
    // stage 1: footings, the radio hut and the cable tray
    stage(0); const s0 = stages[0];
    for (let k = 0; k < 3; k++) { const p = legAt(k, 0); put(s0, 0, new RoundedBoxGeometry(0.42, 0.24, 0.42, 2, 0.04), soil, p.x, 0.2, p.z); }
    put(s0, 0, new RoundedBoxGeometry(1.1, 0.95, 0.9, 3, 0.08), paintedMetal, -0.78, 0.6, 0.78);       // radio hut
    put(s0, 0, new RoundedBoxGeometry(1.2, 0.08, 1.0, 2, 0.03), darkMetal, -0.78, 1.1, 0.78);          // its roof
    put(s0, 0, new THREE.BoxGeometry(0.36, 0.62, 0.03), darkMetal, -0.78, 0.45, 1.24);                 // door
    put(s0, 0, new THREE.BoxGeometry(0.26, 0.08, 0.03), accent, -0.42, 0.85, 1.24);                    // status light
    put(s0, 0, new THREE.BoxGeometry(0.03, 0.2, 0.36), glowMat(0x9fe8ff), -0.22, 0.7, 0.78).material.emissiveIntensity = 0.7; // window
    put(s0, 0, new THREE.BoxGeometry(0.9, 0.06, 0.14), metal, -0.05, 0.2, 0.2).rotation.y = -0.8;      // cable tray to the mast
    // stage 2 and 3: the lattice mast, three legs with zig-zag bracing
    const mast = (sg, y0, y1, n) => {
      for (let k = 0; k < 3; k++) put(sg, y0, strut(legAt(k, y0), legAt(k, y1), 0.045, metal));
      for (let i = 0; i < n; i++) {
        const ya = y0 + (y1 - y0) * i / n, yb = y0 + (y1 - y0) * (i + 1) / n;
        for (let k = 0; k < 3; k++) {
          put(sg, y0, strut(legAt(k, ya), legAt((k + 1) % 3, yb), 0.02, darkMetal));
          put(sg, y0, strut(legAt(k, yb), legAt((k + 1) % 3, yb), 0.022, paintedMetal));
        }
      }
    };
    stage(0.14); mast(stages[1], 0.14, 2.9, 4);
    stage(2.9); mast(stages[2], 2.9, TOP, 4);
    const s2 = stages[2];
    // a little platform halfway up, and the dish (it slowly turns once the tower is running)
    put(s2, 2.9, new THREE.CylinderGeometry(0.62, 0.62, 0.05, 6), darkMetal, MX, 2.92, MZ);
    const dish = new THREE.Group(); dish.position.set(MX, 4.2, MZ);
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.62, 20, 8, 0, Math.PI * 2, 0, 0.75), paintedMetal);
    bowl.rotation.z = Math.PI / 2; bowl.position.x = 0.55; bowl.castShadow = true; dish.add(bowl);
    const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 6), darkMetal); horn.rotation.z = Math.PI / 2; horn.position.x = 0.4; dish.add(horn);
    const feed = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), accent); feed.position.x = 0.15; dish.add(feed);
    put(s2, 2.9, dish);
    spinners.push({ mesh: dish, speed: 0.4, owner: g });
    // stage 4: the crystal cradle, the Rose Spar crystal, a whip aerial and a blinking light
    stage(TOP); const s3 = stages[3];
    put(s3, TOP, new THREE.CylinderGeometry(0.26, 0.3, 0.12, 12), darkMetal, MX, TOP + 0.06, MZ);
    const gem = put(s3, TOP, new THREE.OctahedronGeometry(0.2, 0), glowMat(0xff5c9a), MX, TOP + 0.45, MZ); gem.scale.set(1, 1.9, 1);
    put(s3, TOP, new THREE.TorusGeometry(0.28, 0.025, 6, 20), metal, MX, TOP + 0.4, MZ).rotation.x = Math.PI / 2;
    put(s3, TOP, new THREE.CylinderGeometry(0.012, 0.02, 0.9, 5), metal, MX + 0.2, TOP + 0.5, MZ + 0.12);
    const blink = put(s3, TOP, new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshStandardMaterial({ color: 0xff5050, emissive: 0xff2020, emissiveIntensity: 0 }), MX + 0.2, TOP + 0.97, MZ + 0.12);
    // radio waves: rings that spread out from the crystal once it is running
    const waves = [];
    for (let i = 0; i < 3; i++) {
      const w = new THREE.Mesh(new THREE.TorusGeometry(1, 0.03, 6, 40), new THREE.MeshBasicMaterial({ color: 0xff9ac4, transparent: true, opacity: 0, depthWrite: false }));
      w.rotation.x = Math.PI / 2; w.position.set(MX, TOP + 0.45, MZ); w.visible = false; g.add(w); waves.push(w);
    }
    g.userData.stages = stages; g.userData.gem = gem; g.userData.blink = blink; g.userData.waves = waves;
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
function routeConduit(footprint) {
  const inFoot = new Set(footprint.map(t => t.i + ',' + t.j));
  const usable = t => !!t && (t.walk || t.conduit) && !t.reserved && !inFoot.has(t.i + ',' + t.j);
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

// ---------- placing ----------
export const placed = []; // { type, x, z, group, conduit, state: 'planned' | 'building' | 'laying' | 'done', progress }

// The tiles a building of this type would cover if its corner tile is `tile`.
function footprintAt(type, tile) {
  const n = BUILDINGS[type].size, tiles = [];
  for (let dj = 0; dj < n; dj++) for (let di = 0; di < n; di++) tiles.push(tileIJ(tile.i + di, tile.j + dj));
  return tiles;
}
// The tiles kept clear in front of a building's door (the greenhouse has one), so colonists can walk up to it.
export function porchAt(type, tile) {
  if (!BUILDINGS[type].porch) return [];
  const n = BUILDINGS[type].size, mid = Math.floor(n / 2);
  return [tileIJ(tile.i + n, tile.j + mid - 1), tileIJ(tile.i + n, tile.j + mid)];
}
export function footprintCentre(type, tile) { const n = BUILDINGS[type].size * TILE; return { x: tile.i * TILE + n / 2, z: tile.j * TILE + n / 2 }; }

// Can this building go here? Returns { ok, why, footprint, run }.
export function checkPlace(type, tile) {
  if (!tile) return { ok: false, why: 'Point at the snow.' };
  const footprint = footprintAt(type, tile);
  if (footprint.some(t => !t || !t.open)) return { ok: false, why: 'That ground is taken. Pick open snow.' };
  const porch = porchAt(type, tile);
  if (porch.some(t => !t || !t.open)) return { ok: false, why: 'The greenhouse door needs open snow in front of it. Try a spot nearby.' };
  const c = footprintCentre(type, tile);
  if (!isExplored(c.x, c.z)) return { ok: false, why: 'Scout that ground first. You can only build where the fog has cleared.' };
  const b = BUILDINGS[type], source = sourceFor(type, c.x, c.z);
  if (b.source && !source) {
    const kind = KINDS[b.source].name.toLowerCase();
    const any = spots.some(s => s.found && s.kind === b.source && !s.usedBy);
    return { ok: false, why: any ? `The ${b.name} has to be close to a ${kind}. Look for the glowing rings.` : `The ${b.name} needs a ${kind}, and you have not found a free one yet. Keep scouting!` };
  }
  const run = routeConduit(footprint);
  if (!run) return { ok: false, why: 'A conduit cannot reach the base from there.' };
  return { ok: true, footprint, porch, run, source };
}

// Place it: pay, reserve the ground, and hand the site to the builder bot. Returns the new site or null.
export function place(type, tile, { restoring = false } = {}) {
  const check = checkPlace(type, tile);
  if (!check.ok || (!restoring && !canAfford(type))) return null;
  if (!restoring) for (const [good, n] of Object.entries(BUILDINGS[type].cost)) addStock(good, -n);
  const c = footprintCentre(type, tile);
  for (const t of check.footprint) { t.open = false; t.walk = false; refreshTile(t); }
  for (const t of check.run) { t.open = false; t.conduit = true; refreshTile(t); }  // still fine to drive over
  for (const t of check.porch) { t.open = false; t.walk = false; t.porch = true; refreshTile(t); } // the ramp: kept clear, and bots keep off it (colonists step on it to reach the door)
  const group = buildModel(type);
  group.position.set(c.x, 0, c.z); group.scale.set(1, 0.02, 1); group.visible = false;
  if (group.userData.stages) { group.scale.set(1, 1, 1); for (const sg of group.userData.stages) { sg.scale.y = 0.02; sg.visible = false; } }
  island.add(group);
  const plan = planModel(type, c);
  if (check.source) check.source.usedBy = type; // one machine per spot
  const site = { type, tile: { i: tile.i, j: tile.j }, x: c.x, z: c.z, group, plan, worker: null, doorOpen: 0, doorShown: 0, conduit: conduitMesh(check.run, c, BUILDINGS[type].pipe), state: 'planned', progress: 0, run: check.run, source: check.source };
  placed.push(site);
  return site;
}

// While a saved colony loads, every saved building's ground is reserved first, so an earlier building's conduit
// can never be routed across a later building's spot (routes can change when the rules change between versions).
const reservedTiles = [];
export function reserveGround(list) {
  for (const b of list) {
    if (!BUILDINGS[b.type]) continue;
    const tile = tileIJ(b.i, b.j);
    if (!tile) continue;
    for (const t of [...footprintAt(b.type, tile), ...porchAt(b.type, tile)]) if (t) { t.reserved = true; reservedTiles.push(t); }
  }
}
export function releaseGround() { while (reservedTiles.length) reservedTiles.pop().reserved = false; }

// Put a saved building back (already paid for). If it was finished, it appears finished, conduit and all.
export function restoreBuilding(type, tile, done) {
  let site = place(type, tile, { restoring: true });
  // older saves had a smaller greenhouse: if the new, bigger one does not fit where it stood, try a step to each side
  for (const [di, dj] of [[-1, 0], [0, -1], [-1, -1], [-2, 0], [0, -2], [-2, -1], [-1, -2], [-2, -2]]) {
    if (site || type !== 'greenhouse') break;
    const t = tileIJ(tile.i + di, tile.j + dj);
    if (t) site = place(type, t, { restoring: true });
  }
  if (!site) return null;
  if (done) {
    site.state = 'done'; site.progress = 1;
    site.group.visible = true; site.group.scale.set(1, 1, 1); site.plan.visible = false;
    for (const sg of site.group.userData.stages || []) { sg.scale.y = 1; sg.visible = true; }
    for (const seg of site.conduit.segs) seg.visible = true;
    if (site.group.userData.plants) for (const pl of site.group.userData.plants) pl.scale.setScalar(1);
  }
  return site;
}

export function updateBuildings(t, dt) {
  const working = p => p.state === 'done' && p.powered !== false; // built, and has power
  for (const s of spinners) if (placed.some(p => p.group === s.owner && working(p))) s.mesh.rotation[s.axis || 'y'] += s.speed * dt;
  for (const p of placed) {
    const u = p.group.userData, running = working(p);
    if (u.steam) u.steam.visible = running;
    if (u.lamp) u.lamp.visible = running;
    if (u.door) { // the sliding door eases toward open or shut
      const gap = p.doorOpen - p.doorShown;
      p.doorShown += Math.sign(gap) * Math.min(Math.abs(gap), dt * 1.6);
      u.door.position.z = p.doorShown * GH.slide;
    }
    if (u.waves) { // the radio tower: blinking light, glowing crystal, and radio waves spreading out
      u.blink.material.emissiveIntensity = running && (t % 1.6) < 0.25 ? 3 : 0;
      u.gem.material.emissiveIntensity = running ? 1.4 + Math.sin(t * 3) * 0.5 : 0.4;
      u.waves.forEach((w, i) => { const f = ((t * 0.45 + i / 3) % 1); w.visible = running; w.scale.setScalar(0.4 + f * 4.5); w.material.opacity = 0.55 * (1 - f); });
    }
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
