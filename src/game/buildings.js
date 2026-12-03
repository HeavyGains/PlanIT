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
import { grid, block, TILE, refreshTile, tileAt } from '../grid.js';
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
  habitat: {
    name: 'Habitat Pod', icon: '🏠', cost: { ice: 12, algae: 2 }, size: 3, pipe: 0xffd36a, source: null, buildTime: 12, home: 2, corridor: true,
    stages: ['laying the floor ring', 'raising the round walls', 'fitting the roof dome'],
    blurb: 'A cosy round home for 2 colonists, joined to the dome by a covered glass corridor. Build it on open, scouted snow near the base.',
    fact: 'A dome is a strong shape: it spreads the weight of snow all the way round, like an igloo. Round homes also have less wall for heat to escape through, so they stay warm.',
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
  const usable = t => !!t && (t.walk || t.conduit || t.corridor) && !t.reserved && !inFoot.has(t.i + ',' + t.j);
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
// ---------- corridors: homes are joined to the dome by a covered glass walkway ----------
// The corridor leaves from the home's door (on whichever side gives the shortest walk), runs in straight lines
// with square corners, and ends at the dome wall or joins another corridor. Bots cannot drive through a corridor,
// so it may not pass in front of the airlock, and it may not box in any ground.
const DOME_R = 6.3, AIR_DIR = { x: 0.571, z: 0.821 }; // (the airlock's direction, as in world/colony.js)
const nearAirlock = t => { const dx = t.x - BASE.x, dz = t.z - BASE.z, d = Math.hypot(dx, dz); return d < 18 && (dx * AIR_DIR.x + dz * AIR_DIR.z) / d > 0.8; };
const DOORS = [[1, 0, 0], [-1, 0, Math.PI], [0, 1, -Math.PI / 2], [0, -1, Math.PI / 2]]; // door side (di, dj) and the turn of the model that faces its door there
function routeCorridor(type, tile, footprint) {
  const n = BUILDINGS[type].size, mid = Math.floor(n / 2), c = footprintCentre(type, tile);
  const inFoot = new Set(footprint.map(t => t.i + ',' + t.j));
  const usable = t => !!t && (t.open || t.conduit) && !t.corridor && !t.reserved && !inFoot.has(t.i + ',' + t.j) && !nearAirlock(t);
  const atDome = t => Math.hypot(t.x - BASE.x, t.z - BASE.z) < DOME_R + 1.3;
  const joins = t => DIR4.map(([di, dj]) => tileIJ(t.i + di, t.j + dj)).find(nb => nb && nb.corridor) || null;
  let best = null;
  for (const [si, sj, rot] of DOORS) {
    const start = tileIJ(si > 0 ? tile.i + n : si < 0 ? tile.i - 1 : tile.i + mid, sj > 0 ? tile.j + n : sj < 0 ? tile.j - 1 : tile.j + mid);
    if (!usable(start)) continue;
    const dist = new Map([[start, 0]]), came = new Map(), open = [start];
    let end = null;
    while (open.length) {
      let bi = 0; for (let k = 1; k < open.length; k++) if (dist.get(open[k]) < dist.get(open[bi])) bi = k;
      const cur = open.splice(bi, 1)[0];
      if (atDome(cur) || joins(cur)) { end = cur; break; }
      if (dist.get(cur) > 40) continue; // homes are built near the base
      for (const [di, dj] of DIR4) {
        const nb = tileIJ(cur.i + di, cur.j + dj);
        if (!usable(nb)) continue;
        const turn = came.has(cur) && (came.get(cur).i - cur.i !== cur.i - nb.i || came.get(cur).j - cur.j !== cur.j - nb.j) ? 0.6 : 0;
        const d = dist.get(cur) + 1 + turn;
        if (d < (dist.get(nb) ?? Infinity)) { dist.set(nb, d); came.set(nb, cur); if (!open.includes(nb)) open.push(nb); }
      }
    }
    if (!end || (best && dist.get(end) >= best.cost)) continue;
    const tiles = [];
    for (let t = end; t; t = came.get(t)) tiles.unshift(t);
    const door = { x: c.x + si * 1.15, z: c.z + sj * 1.15 }; // just inside the round wall, so the tube meets it with no gap
    const other = joins(end);
    let last;
    if (other && !atDome(end)) last = { x: other.x, z: other.z };
    else { const dx = end.x - BASE.x, dz = end.z - BASE.z, l = Math.hypot(dx, dz); last = { x: BASE.x + dx / l * (DOME_R - 0.4), z: BASE.z + dz / l * (DOME_R - 0.4) }; }
    best = { tiles, cost: dist.get(end), rot, join: !!(other && !atDome(end)), pts: [door, ...tiles.map(t => ({ x: t.x, z: t.z })), last] };
  }
  return best;
}
// Would blocking these tiles box in any open ground? (Counts the ground bots can reach from the airlock, before and after.)
function boxesIn(block) {
  const blocked = new Set(block.map(t => t.i + ',' + t.j)), seen = new Set();
  const count = skip => {
    const a = tileAt(BASE.x + AIR_DIR.x * 11.4, BASE.z + AIR_DIR.z * 11.4); if (!a) return 0;
    const q = [a]; seen.clear(); seen.add(a);
    while (q.length) { const t = q.pop(); for (const [di, dj] of DIR4) { const nb = tileIJ(t.i + di, t.j + dj); if (nb && nb.walk && !seen.has(nb) && !(skip && blocked.has(nb.i + ',' + nb.j))) { seen.add(nb); q.push(nb); } } }
    return seen.size;
  };
  const before = count(false), after = count(true);
  return before - after > blocked.size + 2;
}
const tubeGlass = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.3, roughness: 0.08, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false });
// A corridor is made of straight glass tubes between round junction hubs. There is a hub at every corner, and where
// it joins another corridor, so the tubes never cross or overlap: each one stops inside a hub's solid wall.
const HUB_R = 0.8, TUBE_W = 1.0, HUB_IN = 0.62; // a tube reaches this far into a hub (its corners are then hidden inside the wall)
function corridorMesh(rawPts, color, joinsAnother) {
  const g = new THREE.Group(), glow = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.0 });
  conduitGlows.push(glow);
  // straight runs only: drop the points in the middle of a straight line
  const pts = rawPts.filter((q, i) => {
    if (i === 0 || i === rawPts.length - 1) return true;
    const a = rawPts[i - 1], b = rawPts[i + 1];
    return Math.abs((q.x - a.x) * (b.z - q.z) - (q.z - a.z) * (b.x - q.x)) > 1e-6;
  });
  const hubAt = i => (i > 0 && i < pts.length - 1) || (i === pts.length - 1 && joinsAnother);
  const KNEE = 0.32, ARCH = TUBE_W / 2, TALL = 1.7;
  const segs = [];
  const tube = (a, b, startHub, endHub) => {
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), ux = dx / d, uz = dz / d;
    const s0 = startHub ? HUB_IN : 0, s1 = d - (endHub ? HUB_IN : 0), L = s1 - s0;
    if (L <= 0.05) return null;
    const seg = new THREE.Group();
    const part = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = mat !== tubeGlass; m.receiveShadow = true; seg.add(m); return m; };
    part(new THREE.BoxGeometry(TUBE_W + 0.1, 0.12, L), darkMetal, 0, 0.06, 0);                               // floor
    for (const sx of [-1, 1]) {
      part(new THREE.BoxGeometry(0.07, KNEE, L), paintedMetal, sx * TUBE_W / 2, 0.12 + KNEE / 2, 0);        // low walls
      part(new THREE.BoxGeometry(0.04, 0.03, L), glow, sx * (TUBE_W / 2 - 0.06), 0.14, 0);                   // floor lights
    }
    const arch = part(new THREE.CylinderGeometry(ARCH, ARCH, L, 16, 1, true, -Math.PI / 2, Math.PI), tubeGlass, 0, 0.12 + KNEE, 0);
    arch.rotation.x = -Math.PI / 2; arch.scale.z = (TALL - 0.12 - KNEE) / ARCH;                              // glass roof
    // metal ribs, evenly spaced and kept back from the ends
    const n = Math.max(1, Math.round(L / 0.9));
    for (let k = 0; k < n; k++) {
      const rib = part(new THREE.TorusGeometry(ARCH + 0.01, 0.025, 4, 12, Math.PI), metal, 0, 0.12 + KNEE, -L / 2 + (k + 0.5) * L / n);
      rib.scale.y = (TALL - 0.12 - KNEE) / ARCH;
    }
    const mid = (s0 + s1) / 2;
    seg.position.set(a.x + ux * mid, 0, a.z + uz * mid); seg.rotation.y = Math.atan2(dx, dz);
    return seg;
  };
  const hub = q => { // a round junction: solid walls, a domed roof with a glowing skylight, and a light ring at the foot
    const h = new THREE.Group();
    const part = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; m.receiveShadow = true; h.add(m); return m; };
    part(new THREE.CylinderGeometry(HUB_R + 0.06, HUB_R + 0.1, 0.14, 24), darkMetal, 0.07);
    part(new THREE.CylinderGeometry(HUB_R, HUB_R, 1.2, 24), paintedMetal, 0.14 + 0.6);
    part(new THREE.TorusGeometry(HUB_R + 0.04, 0.03, 6, 32), glow, 0.18).rotation.x = Math.PI / 2;
    part(new THREE.TorusGeometry(HUB_R + 0.01, 0.04, 6, 32), metal, 1.34).rotation.x = Math.PI / 2;
    part(new THREE.SphereGeometry(HUB_R, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), paintedMetal, 1.34).scale.y = 0.62;
    part(new THREE.CylinderGeometry(0.2, 0.24, 0.08, 14), darkMetal, 1.34 + HUB_R * 0.62 - 0.02);
    part(new THREE.CircleGeometry(0.17, 14), glowMat(0x9fe8ff), 1.34 + HUB_R * 0.62 + 0.025).rotation.x = -Math.PI / 2;
    h.position.set(q.x, 0, q.z);
    return h;
  };
  // pieces in the order the builder lays them: tube, hub, tube, hub ...
  for (let i = 1; i < pts.length; i++) {
    const t = tube(pts[i - 1], pts[i], hubAt(i - 1), hubAt(i));
    if (t) { t.visible = false; g.add(t); segs.push(t); }
    if (hubAt(i)) { const h = hub(pts[i]); h.visible = false; g.add(h); segs.push(h); }
  }
  island.add(g);
  return { group: g, segs, glow };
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
  if (b.corridor) {
    const corridor = routeCorridor(type, tile, footprint);
    if (!corridor) return { ok: false, why: `The ${b.name} needs a covered corridor to the dome, and one cannot get there from here. Try closer to the base, away from the airlock.` };
    if (boxesIn([...footprint, ...corridor.tiles])) return { ok: false, why: 'Its corridor would wall in some ground, so the bots could not get there. Try a spot nearby.' };
    return { ok: true, footprint, porch, run: [], corridor, source };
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
  for (const t of check.porch) { t.open = false; t.walk = false; t.porch = true; refreshTile(t); }
  if (check.corridor) for (const t of check.corridor.tiles) { t.open = false; t.walk = false; t.corridor = true; refreshTile(t); } // the walkway: bots go round it // the ramp: kept clear, and bots keep off it (colonists step on it to reach the door)
  const group = buildModel(type);
  group.position.set(c.x, 0, c.z); group.scale.set(1, 0.02, 1); group.visible = false;
  if (group.userData.stages) { group.scale.set(1, 1, 1); for (const sg of group.userData.stages) { sg.scale.y = 0.02; sg.visible = false; } }
  island.add(group);
  const plan = planModel(type, c);
  if (check.corridor) { group.rotation.y = check.corridor.rot; plan.rotation.y = check.corridor.rot; }
  if (check.source) check.source.usedBy = type; // one machine per spot
  const site = { type, tile: { i: tile.i, j: tile.j }, x: c.x, z: c.z, group, plan, worker: null, doorOpen: 0, doorShown: 0, conduit: check.corridor ? corridorMesh(check.corridor.pts, BUILDINGS[type].pipe, check.corridor.join) : conduitMesh(check.run, c, BUILDINGS[type].pipe), state: 'planned', progress: 0, run: check.run, source: check.source };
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
  if (type === 'radioTower') type = 'radioDish';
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
    if (u.waves) { // the radio dish: sweeps slowly while it listens; tips up to the sky and sends waves out while calling
      const calling = running && !!p.calling;
      if (running && !calling) u.aim.rotation.y += dt * 0.12;
      u.tilt.rotation.x += ((calling ? -0.12 : -0.8) - u.tilt.rotation.x) * Math.min(1, dt * 0.8);
      u.gem.material.emissiveIntensity = !running ? 0.4 : calling ? 2.2 + Math.sin(t * 9) * 0.8 : 1.2 + Math.sin(t * 2) * 0.3;
      u.waves.forEach((w, i) => { const f = ((t * 0.6 + i / 3) % 1); w.visible = calling; w.position.y = 1.1 + f * 6; w.scale.setScalar(0.5 + f * 2.5); w.material.opacity = 0.6 * (1 - f); });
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
