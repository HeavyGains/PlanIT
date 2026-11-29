// Resource spots. They lie hidden under the snow until the robot buddy scans them.
// Glacia has four kinds: ice fields (water, air and ice bricks), steam vents (power),
// algae pools (food) and glow-crystal veins (the rare material).
import * as THREE from 'three';
import { makeRand } from '../core.js';
import { island } from '../world/island.js';
import { ice, iceBright, snowP } from '../world/materials.js';
import { snowLump } from '../world/island.js';
import { claimSpot } from '../world/scenery.js';
import { BASE, BOUNDS } from '../world/layout.js';
import { block } from '../grid.js';

export const KINDS = {
  ice:     { name: 'Ice field',     gives: 'water (build a Water Station beside it) and ice bricks', color: 0x7fdcff },
  vent:    { name: 'Steam vent',    gives: 'power (build a Geothermal Plant beside it)',           color: 0xffa24a },
  algae:   { name: 'Algae pool',    gives: 'air (build an Air Maker beside it) and algae',         color: 0x6dffa0 },
  crystal: { name: 'Glow crystals', gives: 'rare glow crystals',                                    color: 0xfff09a },
};
const ORDER = ['ice', 'vent', 'algae', 'ice', 'crystal', 'vent', 'ice', 'algae', 'crystal'];

const rnd = makeRand(9001), rr = (a, b) => a + rnd() * (b - a);
export const spots = [];          // { kind, x, z, group, found, dist }
export const animated = { steam: null, beams: [], pops: [] };

// ---------- shared pieces ----------
const rockMat = new THREE.MeshStandardMaterial({ color: 0x56597a, roughness: 0.9, flatShading: true });
const steamMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { uTime: { value: 0 }, uScale: { value: 400 } },
  vertexShader: `uniform float uTime; uniform float uScale; attribute vec3 aSeed; varying float vA;
    void main(){
      float life = fract(uTime*(0.18 + aSeed.x*0.12) + aSeed.y);
      vec3 p = position; p.y += life*(2.6 + aSeed.z*1.4);
      p.x += sin(life*5.0 + aSeed.y*20.0)*0.25*life + (aSeed.x - 0.5)*life*0.9;
      p.z += cos(life*4.0 + aSeed.x*20.0)*0.25*life + (aSeed.z - 0.5)*life*0.9;
      vA = sin(life*3.14159)*0.5;
      vec4 mv = modelViewMatrix*vec4(p,1.);
      gl_PointSize = uScale*(0.35 + life*0.8)/-mv.z;
      gl_Position = projectionMatrix*mv;
    }`,
  fragmentShader: `varying float vA; void main(){
      float d = length(gl_PointCoord - 0.5)*2.0;
      float a = (1.0 - smoothstep(0.1, 1.0, d))*vA;
      gl_FragColor = vec4(vec3(0.95, 0.97, 1.0), a*0.55);
    }`
});
animated.steam = steamMat;
export function setSteamScale(pixelsPerUnit) { steamMat.uniforms.uScale.value = pixelsPerUnit; }

// A soft beam of light and a slowly turning gem above each found spot, so it can be seen from far away.
function beacon(color) {
  const g = new THREE.Group();
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform vec3 uColor; uniform float uTime; varying vec2 vUv;
      void main(){ float fade = pow(1.0 - vUv.y, 1.6); float pulse = 0.75 + 0.25*sin(uTime*2.0 - vUv.y*9.0);
        float a = fade*pulse*0.42; gl_FragColor = vec4(uColor*a, a); }`
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.55, 9, 12, 1, true), beamMat);
  beam.position.y = 4.5; g.add(beam);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.3, roughness: 0.2, flatShading: true }));
  gem.position.y = 3.6; g.add(gem);
  animated.beams.push({ mat: beamMat, gem, seed: rnd() * 6 });
  return g;
}

const mesh = (geo, mat, x, y, z, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; return m; };

// ---------- the four kinds ----------
const builders = {
  // jumbled blocks of clean blue ice
  ice(g) {
    for (let i = 0; i < 7; i++) {
      const s = i ? rr(0.5, 0.95) : 1.25, a = i / 7 * 6.28 + rr(-0.3, 0.3), d = i ? rr(0.8, 1.5) : 0;
      const b = mesh(new THREE.BoxGeometry(s, s * rr(0.7, 1.1), s * rr(0.8, 1.1)), i % 3 === 1 ? iceBright : ice, Math.cos(a) * d, s * 0.32, Math.sin(a) * d);
      b.rotation.set(rr(-0.25, 0.25), rnd() * 6, rr(-0.25, 0.25)); g.add(b);
    }
    const drift = mesh(snowLump(1.5, 1), snowP, 0.2, -0.25, -0.2, false); drift.scale.set(1.5, 0.3, 1.4); g.add(drift);
  },
  // a ring of dark rock around a warm glowing crack, puffing steam
  vent(g) {
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * 6.28 + rr(-0.15, 0.15), s = rr(0.35, 0.65);
      const r = mesh(new THREE.DodecahedronGeometry(s, 0), rockMat, Math.cos(a) * 1.05, s * 0.35, Math.sin(a) * 1.05);
      r.scale.y = rr(0.6, 1.1); r.rotation.set(rnd() * 6, rnd() * 6, 0); g.add(r);
    }
    const glow = mesh(new THREE.CircleGeometry(0.85, 14), new THREE.MeshStandardMaterial({ color: 0xff8a3a, emissive: 0xff6a1a, emissiveIntensity: 1.8 }), 0, 0.09, 0, false);
    glow.rotation.x = -Math.PI / 2; g.add(glow);
    const dark = mesh(new THREE.RingGeometry(0.8, 1.25, 16), new THREE.MeshStandardMaterial({ color: 0x3d4060, roughness: 1 }), 0, 0.08, 0, false);
    dark.rotation.x = -Math.PI / 2; g.add(dark);
    const n = 26, pos = new Float32Array(n * 3), seed = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos.set([rr(-0.4, 0.4), 0.2, rr(-0.4, 0.4)], i * 3); seed.set([rnd(), rnd(), rnd()], i * 3); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    const steam = new THREE.Points(geo, steamMat); steam.frustumCulled = false; g.add(steam);
  },
  // a meltwater pond gone green with glowing algae, ringed by snow
  algae(g) {
    const water = mesh(new THREE.CircleGeometry(1.35, 13), new THREE.MeshStandardMaterial({ color: 0x1f8f7a, emissive: 0x23d18a, emissiveIntensity: 0.75, roughness: 0.2 }), 0, 0.07, 0, false);
    water.rotation.x = -Math.PI / 2; water.scale.set(1.15, 0.9, 1); g.add(water);
    const padMat = new THREE.MeshStandardMaterial({ color: 0x8dffb0, emissive: 0x5dffa0, emissiveIntensity: 1.2, flatShading: true });
    for (let i = 0; i < 8; i++) {
      const a = rnd() * 6.28, d = rr(0.1, 1.0);
      const pad = mesh(new THREE.CylinderGeometry(rr(0.12, 0.24), rr(0.12, 0.24), 0.05, 7), padMat, Math.cos(a) * d * 1.1, 0.1, Math.sin(a) * d * 0.85, false); g.add(pad);
    }
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * 6.28 + rr(-0.2, 0.2), s = rr(0.28, 0.5);
      const lump = mesh(snowLump(s, 0), snowP, Math.cos(a) * 1.6, s * 0.2, Math.sin(a) * 1.3); lump.scale.y = 0.6; g.add(lump);
    }
  },
  // pale golden crystals growing out of a cracked rock: clearly different from the pink and violet scenery crystals
  crystal(g) {
    const base = mesh(new THREE.DodecahedronGeometry(1.0, 0), rockMat, 0, 0.1, 0); base.scale.set(1.3, 0.5, 1.1); g.add(base);
    const mat = new THREE.MeshStandardMaterial({ color: 0xfff3b8, emissive: 0xffe27a, emissiveIntensity: 0.7, roughness: 0.15, flatShading: true, transparent: true, opacity: 0.94 });
    for (let i = 0; i < 6; i++) {
      const h = i ? rr(0.7, 1.3) : 1.9, r = i ? rr(0.14, 0.24) : 0.32;
      const c = new THREE.Group();
      c.add(mesh(new THREE.CylinderGeometry(r, r * 0.8, h, 6), mat, 0, 0, 0));
      c.add(mesh(new THREE.ConeGeometry(r, r * 1.8, 6), mat, 0, h / 2 + r * 0.9, 0));
      c.position.set(i ? rr(-0.6, 0.6) : 0, h / 2 + 0.25, i ? rr(-0.5, 0.5) : 0);
      c.rotation.set(i ? rr(-0.55, 0.55) : 0, rnd() * 6, i ? rr(-0.55, 0.55) : 0);
      g.add(c);
    }
  },
};

// ---------- place them ----------
// Spread over the island in rings, so there is always something a bit farther out to go and find.
{
  const COUNT = 18;
  for (let n = 0; n < COUNT; n++) {
    const kind = ORDER[n % ORDER.length];
    const near = 24 + n * 0.7, far = near + 14; // later spots tend to be farther from the base
    const at = claimSpot(1.7, () => {
      const a = rnd() * Math.PI * 2, d = rr(near, far);
      return [BASE.x + Math.cos(a) * d * 1.25, BASE.z + Math.sin(a) * d * 0.95];
    }, { rimMax: 0.84 }) || claimSpot(1.7, () => [rr(-BOUNDS.x, BOUNDS.x), rr(-BOUNDS.z, BOUNDS.z)], { rimMax: 0.84 });
    if (!at) continue;
    const g = new THREE.Group();
    builders[kind](g);
    g.add(beacon(KINDS[kind].color));
    g.position.set(at[0], 0, at[1]); g.rotation.y = rnd() * 6;
    g.visible = false; // hidden until the buddy finds it
    island.add(g);
    block(at[0], at[1], 1.7, 'resource');
    spots.push({ kind, x: at[0], z: at[1], group: g, found: false, dist: Math.hypot(at[0] - BASE.x, at[1] - BASE.z) });
  }
  spots.sort((a, b) => a.dist - b.dist);
}

// Make a spot appear, with a little pop.
export function reveal(spot) {
  if (spot.found) return;
  spot.found = true; spot.group.visible = true; spot.group.scale.setScalar(0.01);
  animated.pops.push({ spot, t: 0 });
}
// For loading a saved game: show a found spot straight away.
export function revealNow(spot) { spot.found = true; spot.group.visible = true; spot.group.scale.setScalar(1); }
export const foundCount = () => spots.filter(s => s.found).length;

export function updateResources(t, dt) {
  steamMat.uniforms.uTime.value = t;
  for (const b of animated.beams) { b.mat.uniforms.uTime.value = t; b.gem.rotation.y = t * 1.2 + b.seed; b.gem.position.y = 3.6 + Math.sin(t * 1.6 + b.seed) * 0.18; }
  for (let i = animated.pops.length - 1; i >= 0; i--) {
    const p = animated.pops[i]; p.t = Math.min(1, p.t + dt / 0.7);
    const e = 1 + 2.2 * Math.pow(p.t - 1, 3) + 1.2 * Math.pow(p.t - 1, 2); // overshoots a little, then settles
    p.spot.group.scale.setScalar(Math.max(0.01, e));
    if (p.t >= 1) { p.spot.group.scale.setScalar(1); animated.pops.splice(i, 1); }
  }
}
