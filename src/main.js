import "./style.css";
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// ---------- helpers ----------
let seed = 7;
const rand = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const rr = (a, b) => a + rand() * (b - a);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const canvas = document.getElementById('scene');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); }
catch (e) { document.getElementById('err').hidden = false; throw e; }
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 2000);
camera.position.set(4, 11, 31);

const controls = new OrbitControls(camera, canvas);
controls.target.set(0, -0.5, 0);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 14;
controls.maxDistance = 60;
controls.maxPolarAngle = Math.PI * 0.82;
controls.autoRotate = !reduced;
controls.autoRotateSpeed = 0.5;

// ---------- sky ----------
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(900, 32, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {},
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 vP; void main(){
      float h = vP.y;
      vec3 low = vec3(0.03,0.20,0.22), mid = vec3(0.03,0.15,0.19), top = vec3(0.02,0.07,0.13);
      vec3 c = mix(low, mid, smoothstep(-0.5, 0.1, h));
      c = mix(c, top, smoothstep(0.1, 0.8, h));
      gl_FragColor = vec4(c,1.);
    }`
  })
);
scene.add(sky);

// stars
{
  const n = 1800, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = rand() * 2 - 1, t = rand() * Math.PI * 2, r = 800;
    const s = Math.sqrt(1 - u * u);
    pos.set([r * s * Math.cos(t), r * u, r * s * Math.sin(t)], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xdfefff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.8, depthWrite: false })));
}

// aurora curtains
const auroraMats = [];
function aurora(radius, height, y, thetaStart, thetaLen, colA, colB, phase) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uA: { value: new THREE.Color(colA) }, uB: { value: new THREE.Color(colB) }, uPhase: { value: phase } },
    vertexShader: `uniform float uTime; uniform float uPhase; varying vec2 vUv;
      void main(){ vUv = uv; vec3 p = position;
        float w = sin(uv.x*18.0 + uTime*0.4 + uPhase)*6.0 + sin(uv.x*7.0 - uTime*0.25)*10.0;
        p.x += w * 0.15 * cos(uv.x*6.28); p.z += w * 0.15 * sin(uv.x*6.28);
        gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: `uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform float uPhase; varying vec2 vUv;
      float hash(float n){ return fract(sin(n)*43758.5453); }
      float noise(float x){ float i=floor(x); float f=fract(x); return mix(hash(i),hash(i+1.),smoothstep(0.,1.,f)); }
      void main(){
        float x = vUv.x*60.0;
        float rays = 0.55 + 0.45*noise(x*1.7 + uTime*0.6 + uPhase) * noise(x*0.6 - uTime*0.3);
        float base = smoothstep(0.0, 0.12, vUv.y);
        float fade = pow(1.0 - vUv.y, 1.6);
        float ends = smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
        float band = 0.6 + 0.4*sin(vUv.x*9.0 + uTime*0.2 + uPhase);
        vec3 col = mix(uA, uB, smoothstep(0.12, 0.6, vUv.y));
        float a = rays * base * fade * ends * band * 1.0;
        gl_FragColor = vec4(col * a, a);
      }`
  });
  auroraMats.push(mat);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 128, 1, true, thetaStart, thetaLen), mat);
  m.position.y = y + height / 2;
  scene.add(m);
}
aurora(420, 260, -110, Math.PI * 0.55, Math.PI * 0.9, 0x2bff9a, 0xb04cff, 0.0);
aurora(380, 220, -80, Math.PI * 1.35, Math.PI * 0.8, 0x34ffb8, 0xff5ad6, 2.0);
aurora(450, 240, -120, Math.PI * 1.9, Math.PI * 0.7, 0x5affc0, 0x9a6bff, 4.0);

// ringed planet
const planet = new THREE.Group();
{
  const body = new THREE.Mesh(new THREE.SphereGeometry(60, 64, 32), new THREE.ShaderMaterial({
    uniforms: { uLight: { value: new THREE.Vector3(-0.6, 0.4, 0.7).normalize() } },
    vertexShader: `varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(normal); vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform vec3 uLight; varying vec3 vN; varying vec3 vP;
      void main(){
        float y = vP.y/60.0;
        float b = sin(y*22.0 + sin(vP.x*0.05)*1.5)*0.5+0.5;
        float b2 = sin(y*57.0 + 1.3)*0.5+0.5;
        vec3 peach = vec3(0.98,0.80,0.66), lav = vec3(0.74,0.66,0.90), cream = vec3(0.98,0.92,0.80), rose = vec3(0.90,0.62,0.72);
        vec3 c = mix(peach, lav, b); c = mix(c, cream, b2*0.35); c = mix(c, rose, smoothstep(0.6,1.0,abs(y))*0.5);
        float d = max(dot(vN, uLight), 0.0);
        c *= 0.35 + 0.75*d;
        float rim = pow(1.0 - abs(vN.z), 3.0);
        gl_FragColor = vec4(c*0.95 + vec3(0.5,0.6,0.9)*rim*0.15, 1.0);
      }`
  }));
  planet.add(body);
  const ring = new THREE.Mesh(new THREE.RingGeometry(78, 132, 128, 1), new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 vP; void main(){
      float r = (length(vP.xy) - 78.0)/54.0;
      float s = 0.55 + 0.45*sin(r*40.0) * sin(r*13.0+1.0);
      float a = smoothstep(0.0,0.08,r)*smoothstep(1.0,0.85,r) * s * 0.75;
      vec3 c = mix(vec3(0.95,0.78,0.70), vec3(0.78,0.72,0.95), r);
      gl_FragColor = vec4(c, a);
    }`
  }));
  ring.rotation.x = Math.PI / 2;
  planet.add(ring);
  planet.rotation.set(0.25, 0, -0.32);
  planet.position.set(150, -20, -420);
  scene.add(planet);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(9, 32, 16), new THREE.MeshBasicMaterial({ color: 0x8fa3b8 }));
  moon.position.set(40, 10, -420);
  scene.add(moon);
}

// ---------- lights ----------
scene.add(new THREE.HemisphereLight(0xa9c8ff, 0x5b4a8a, 0.8));
const moonLight = new THREE.DirectionalLight(0xdfe6ff, 1.3);
moonLight.position.set(-14, 26, 12);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(2048, 2048);
Object.assign(moonLight.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 70 });
moonLight.shadow.bias = -0.0008;
moonLight.shadow.radius = 4;
scene.add(moonLight);
const fill = new THREE.DirectionalLight(0x7fd8ff, 0.5);
fill.position.set(10, -6, -8);
scene.add(fill);

// ---------- materials ----------
const snow = new THREE.MeshStandardMaterial({ color: 0xdcdaf2, roughness: 0.95, flatShading: true });
const snowSide = new THREE.MeshStandardMaterial({ color: 0xa8c2f2, roughness: 0.7, flatShading: true, emissive: 0x2f6ad8, emissiveIntensity: 0.35 });
const ice = new THREE.MeshStandardMaterial({ color: 0x8fd4ff, roughness: 0.25, metalness: 0.0, flatShading: true, emissive: 0x2a9be0, emissiveIntensity: 0.55, transparent: true, opacity: 0.93 });
const iceBright = new THREE.MeshStandardMaterial({ color: 0xc8f0ff, roughness: 0.2, flatShading: true, emissive: 0x52d8ff, emissiveIntensity: 1.2 });
const spireMat = new THREE.MeshStandardMaterial({ color: 0xb8dcff, roughness: 0.3, flatShading: true, emissive: 0x4aa8ff, emissiveIntensity: 0.6 });
const metal = new THREE.MeshStandardMaterial({ color: 0xc9c6d6, roughness: 0.5, metalness: 0.35, flatShading: true });
const darkMetal = new THREE.MeshStandardMaterial({ color: 0x5c5a6e, roughness: 0.6, metalness: 0.4 });
const amberGlow = new THREE.MeshStandardMaterial({ color: 0xffc36b, emissive: 0xffa53a, emissiveIntensity: 2.2 });
const wood = new THREE.MeshStandardMaterial({ color: 0xb07a48, roughness: 0.8, flatShading: true });

// ---------- island ----------
const island = new THREE.Group();
scene.add(island);
const RX = 1.3;
const R = a => 10 + 1.1 * Math.sin(3 * a + 1) + 0.7 * Math.sin(5 * a + 2) + 0.45 * Math.sin(9 * a);
const rim = (a, k = 1, y = 0) => new THREE.Vector3(Math.cos(a) * R(a) * k * RX, y, -Math.sin(a) * R(a) * k);

function slab(k, depth, y, mat) {
  const sh = new THREE.Shape();
  const N = 72;
  for (let i = 0; i <= N; i++) {
    const a = i / N * Math.PI * 2, r = R(a) * k * (1 + (rand() - 0.5) * 0.03);
    const x = Math.cos(a) * r * RX, z = Math.sin(a) * r;
    i ? sh.lineTo(x, z) : sh.moveTo(x, z);
  }
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.45, bevelSegments: 1, curveSegments: 4 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y - depth, 0);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  island.add(m);
  return m;
}
// stepped ledges: snow top, then icy cliff tiers
slab(1.0, 1.4, 0, [snow, snowSide]);
slab(1.06, 1.6, -1.4, [snowSide, snowSide]);
slab(0.98, 1.8, -3.0, [ice, ice]);

// snow boulders along the rim to break the edge
for (let i = 0; i < 46; i++) {
  const a = i / 46 * Math.PI * 2 + rr(-0.05, 0.05);
  const p = rim(a, rr(0.9, 1.0), 0.1);
  const s = rr(0.5, 1.2);
  const b = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), snow);
  b.position.copy(p); b.scale.set(1.3, rr(0.45, 0.75), 1.1); b.rotation.y = rand() * 6;
  b.castShadow = b.receiveShadow = true;
  island.add(b);
}
// rim chunks on the middle tier
for (let i = 0; i < 34; i++) {
  const a = i / 34 * Math.PI * 2;
  const p = rim(a, rr(1.0, 1.08), -2.2);
  const b = new THREE.Mesh(new THREE.DodecahedronGeometry(rr(0.8, 1.4), 0), snowSide);
  b.position.copy(p); b.scale.set(1.2, rr(0.8, 1.3), 1.0); b.rotation.y = rand() * 6;
  island.add(b);
}

// hanging ice underside
for (let i = 0; i < 60; i++) {
  const a = rand() * Math.PI * 2, k = Math.sqrt(rand()) * 0.9;
  const p = rim(a, k);
  const h = rr(3, 7) * (1.25 - k * 0.8) + (k < 0.3 ? rr(3, 6) : 0);
  const r = rr(1.4, 2.8);
  const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6, 1), ice);
  c.rotation.x = Math.PI; c.rotation.y = rand() * 6;
  c.position.set(p.x, -4.6 - h / 2 + 0.5, p.z);
  island.add(c);
}
// icicles on the rim
for (let i = 0; i < 70; i++) {
  const a = rand() * Math.PI * 2;
  const p = rim(a, rr(0.98, 1.05));
  const h = rr(0.8, 2.6);
  const c = new THREE.Mesh(new THREE.ConeGeometry(rr(0.12, 0.3), h, 5), iceBright);
  c.rotation.x = Math.PI;
  c.position.set(p.x, -4.7 - h / 2 + rr(0, 1.2), p.z);
  island.add(c);
}

// glowing meltwater falls
const fallMats = [];
function waterfall(a, width, height) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float uTime; varying vec2 vUv;
      void main(){
        float s = 0.55 + 0.45*sin(vUv.x*40.0 + sin(vUv.y*6.0)) ;
        float flow = 0.6 + 0.4*sin(vUv.y*30.0 + uTime*6.0 + vUv.x*10.0);
        float edge = smoothstep(0.0,0.2,vUv.x)*smoothstep(1.0,0.8,vUv.x);
        float fade = smoothstep(0.0, 0.5, vUv.y);
        float a = s*flow*edge*fade*0.75;
        gl_FragColor = vec4(vec3(0.35,0.9,1.0)*a*1.6, a);
      }`
  });
  fallMats.push(mat);
  const p = rim(a, 1.09);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  m.position.set(p.x, -1.0 - height / 2, p.z);
  m.lookAt(p.x * 2, m.position.y, p.z * 2);
  island.add(m);
  // drips
  for (let j = 0; j < 4; j++) {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), iceBright);
    d.userData.drip = { x: p.x * 1.02 + rr(-width / 3, width / 3) * Math.sin(a), z: p.z * 1.02 + rr(-width / 3, width / 3) * Math.cos(a), top: -1.0 - height, off: rand() * 4 };
    island.add(d);
  }
}
waterfall(-1.75, 2.2, 7.5);
waterfall(-1.15, 1.6, 6);
waterfall(-0.35, 1.8, 6.5);

// ice spires (back left)
function spire(x, z, h, r) {
  const g = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5, 1), spireMat);
  g.position.set(x, h / 2 - 0.2, z); g.rotation.y = rand() * 6; g.rotation.z = rr(-0.08, 0.08);
  g.castShadow = true; island.add(g);
}
spire(-9.5, -4.5, 6.5, 1.6); spire(-8.2, -5.6, 4.2, 1.2); spire(-10.8, -3.2, 3.6, 1.1); spire(-7.4, -4.1, 2.6, 0.9);
spire(-5.2, -6.8, 3.2, 1.0);
spire(6.6, -6.5, 3.8, 1.1); spire(7.6, -6.0, 2.4, 0.8);

// snow mounds scattered
const mounds = [[-6, -1], [-8.5, 1.5], [4.5, -4.5], [9.5, 0.5], [7.5, 5.5], [-3.5, 6.5], [0.8, 7.2], [10.5, -3], [-10, 4.5], [3, -7]];
for (const [x, z] of mounds) {
  const b = new THREE.Mesh(new THREE.DodecahedronGeometry(rr(0.7, 1.3), 1), snow);
  b.position.set(x, 0, z); b.scale.set(1.4, 0.55, 1.2);
  b.castShadow = b.receiveShadow = true; island.add(b);
}

// crystals
const crystalMats = {};
function crystalMat(hex) {
  if (!crystalMats[hex]) crystalMats[hex] = new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.15, roughness: 0.15, flatShading: true, transparent: true, opacity: 0.92 });
  return crystalMats[hex];
}
const crystalGroups = [];
function crystals(x, z, hex, scale = 1, light = true) {
  const grp = new THREE.Group();
  const n = 3 + Math.floor(rand() * 3);
  for (let i = 0; i < n; i++) {
    const h = (i === 0 ? 2.2 : rr(0.9, 1.6)) * scale, r = (i === 0 ? 0.42 : rr(0.2, 0.32)) * scale;
    const c = new THREE.Group();
    const prism = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.85, h, 6), crystalMat(hex));
    const tip = new THREE.Mesh(new THREE.ConeGeometry(r, r * 1.8, 6), crystalMat(hex));
    tip.position.y = h / 2 + r * 0.9; c.add(prism, tip);
    c.position.set(i ? rr(-0.6, 0.6) * scale : 0, h / 2 - 0.15, i ? rr(-0.6, 0.6) * scale : 0);
    c.rotation.set(i ? rr(-0.5, 0.5) : 0, rand() * 6, i ? rr(-0.5, 0.5) : 0);
    prism.castShadow = true;
    grp.add(c);
  }
  grp.position.set(x, 0, z);
  if (light) { const L = new THREE.PointLight(hex, 6 * scale, 7 * scale, 2); L.position.y = 1.2 * scale; grp.add(L); }
  grp.userData.base = rand() * 6;
  crystalGroups.push(grp);
  island.add(grp);
}
crystals(-9.5, 1.8, 0xd86bff, 1.0);
crystals(-7.5, 5.2, 0x6be6ff, 1.2);
crystals(2.8, 7.8, 0xff6ad5, 1.3);
crystals(4.8, -6.2, 0xc48bff, 0.8, false);
crystals(-6.2, -7.0, 0xc48bff, 0.6, false);
crystals(12.0, 3.2, 0xd86bff, 0.8);

// ---------- habitat dome ----------
const base = new THREE.Group();
base.position.set(-1.5, 0, -1.2);
island.add(base);
{
  const DR = 2.8;
  // --- clear glass shell: faint cool tint, bright rim, lets the warm room show through
  const glass = new THREE.Mesh(new THREE.SphereGeometry(DR * 0.97, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.FrontSide,
      vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 vN; varying vec3 vV; void main(){
        float f = pow(1.0 - abs(dot(vN, vV)), 2.5);
        vec3 c = mix(vec3(1.0,0.72,0.38)*0.35, vec3(0.80,0.92,1.0), f);
        gl_FragColor = vec4(c, 0.10 + 0.45*f);
      }`
    }));
  glass.renderOrder = 2;
  base.add(glass);
  // --- warm light glowing outward from inside (strongest low and in the middle)
  const glow = new THREE.Mesh(new THREE.SphereGeometry(DR * 0.93, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec3 vP; varying vec3 vN; varying vec3 vV; void main(){ vP = position; vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 vP; varying vec3 vN; varying vec3 vV; void main(){
        float low = 1.0 - smoothstep(0.0, 2.6, vP.y);
        float core = pow(abs(dot(vN, vV)), 1.5);
        float a = (0.25 + 0.75*low) * core * 0.55;
        gl_FragColor = vec4(vec3(1.0,0.62,0.22)*a, a);
      }`
    }));
  glow.renderOrder = 1;
  base.add(glow);

  // --- geodesic frame: thick light struts with hub nodes
  const ico = new THREE.IcosahedronGeometry(DR, 2);
  const edges = new THREE.EdgesGeometry(ico, 1);
  const ep = edges.attributes.position;
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xeeedf6, roughness: 0.45, metalness: 0.3, flatShading: true });
  const strutGeo = new THREE.CylinderGeometry(0.075, 0.075, 1, 6);
  const nodeGeo = new THREE.IcosahedronGeometry(0.13, 0);
  const seen = new Set();
  for (let i = 0; i < ep.count; i += 2) {
    const a = new THREE.Vector3().fromBufferAttribute(ep, i), b = new THREE.Vector3().fromBufferAttribute(ep, i + 1);
    if (a.y < -0.05 || b.y < -0.05) continue;
    const s = new THREE.Mesh(strutGeo, frameMat);
    s.position.copy(a).add(b).multiplyScalar(0.5);
    s.scale.y = a.distanceTo(b);
    s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    s.castShadow = true;
    base.add(s);
    for (const v of [a, b]) {
      const k = v.toArray().map(n => n.toFixed(2)).join();
      if (seen.has(k)) continue; seen.add(k);
      const n = new THREE.Mesh(nodeGeo, frameMat); n.position.copy(v); base.add(n);
    }
  }
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(DR + 0.2, DR + 0.35, 0.5, 32), metal);
  foot.position.y = 0.2; foot.castShadow = foot.receiveShadow = true; base.add(foot);
  const band = new THREE.Mesh(new THREE.TorusGeometry(DR + 0.05, 0.12, 6, 48), frameMat);
  band.rotation.x = Math.PI / 2; band.position.y = 0.48; base.add(band);
  // small window lights around the foot ring
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2;
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.04), amberGlow);
    w.position.set(Math.cos(a) * (DR + 0.3), 0.22, Math.sin(a) * (DR + 0.3)); w.lookAt(0, 0.22, 0);
    base.add(w);
  }

  // --- the room inside
  const room = new THREE.Group(); room.position.y = 0.45; base.add(room);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(DR * 0.92, 32), new THREE.MeshStandardMaterial({ color: 0xc58a52, emissive: 0x7a3e10, emissiveIntensity: 0.6, roughness: 0.8 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.02; room.add(floor);
  const leaf = new THREE.MeshStandardMaterial({ color: 0x6fd86a, emissive: 0x2e7a1e, emissiveIntensity: 0.35, flatShading: true });
  const pot = new THREE.MeshStandardMaterial({ color: 0xd27d4a, roughness: 0.8, flatShading: true });
  // planter beds in a ring
  for (let i = 0; i < 5; i++) {
    const a = -0.4 + i * 0.75, r = 1.75;
    const bed = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.35, 0.5), pot);
    bed.position.set(Math.cos(a) * r, 0.18, Math.sin(a) * r); bed.lookAt(0, 0.18, 0); room.add(bed);
    for (let j = -1; j <= 1; j++) {
      const p = new THREE.Mesh(new THREE.IcosahedronGeometry(rr(0.18, 0.28), 0), leaf);
      p.position.copy(bed.position).add(new THREE.Vector3(-Math.sin(a) * j * 0.28, 0.42, Math.cos(a) * j * 0.28)); room.add(p);
    }
  }
  // a tall indoor tree in the middle
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 1.2, 6), wood); trunk.position.set(-0.3, 0.6, -0.3); room.add(trunk);
  for (let k = 0; k < 3; k++) {
    const c = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55 - k * 0.12, 0), leaf);
    c.position.set(-0.3 + rr(-0.15, 0.15), 1.2 + k * 0.35, -0.3 + rr(-0.15, 0.15)); room.add(c);
  }
  // table, stools, crates, a hanging lamp
  const table = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 12), wood); table.position.set(0.7, 0.5, 0.5); room.add(table);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6), darkMetal); leg.position.set(0.7, 0.25, 0.5); room.add(leg);
  for (const [x, z] of [[1.25, 0.6], [0.3, 0.95]]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.3, 8), metal); st.position.set(x, 0.15, z); room.add(st); }
  for (const [x, z, s] of [[-1.2, 0.8, 0.45], [-1.0, 1.15, 0.35], [-1.15, 0.85, 0.3]]) { const c = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), wood); c.position.set(x, s / 2, z); room.add(c); }
  room.children.at(-1).position.y = 0.6;
  const lampCord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.8, 4), darkMetal); lampCord.position.set(0.7, 1.9, 0.5); room.add(lampCord);
  const lampShade = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), amberGlow); lampShade.position.set(0.7, 1.45, 0.5); room.add(lampShade);
  const warm = new THREE.PointLight(0xffa64d, 22, 9, 2);
  warm.position.set(0.2, 1.3, 0.2); base.add(warm);
  const spill = new THREE.PointLight(0xffb066, 5, 7, 2);
  spill.position.set(0, 1.0, 3.0); base.add(spill);

  // entry tunnel facing camera side (+z)
  const tun = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 2.0, 16, 1, false, 0, Math.PI), metal);
  tun.rotation.set(Math.PI / 2, 0, Math.PI / 2); tun.rotation.order = 'YXZ';
  tun.rotation.set(0, 0, 0);
  const tunnel = new THREE.Group();
  const tb = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.0, 2.0), metal); tb.position.y = 0.5;
  const tr = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 2.0, 16, 1, false, -Math.PI / 2, Math.PI), metal);
  tr.rotation.x = Math.PI / 2; tr.position.y = 1.0;
  const door = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.4), amberGlow); door.position.set(0, 0.75, 1.01);
  tb.castShadow = tr.castShadow = true;
  tunnel.add(tb, tr, door);
  tunnel.position.set(1.6, 0, 2.3);
  tunnel.rotation.y = 0.35;
  base.add(tunnel);
  for (let s = 0; s < 3; s++) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.18, 0.35), metal);
    st.position.set(0, 0.09 + s * 0.0, 1.2 + s * 0.35); st.position.y = 0.3 - s * 0.12;
    tunnel.add(st);
  }

  // storage tank
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 2.0, 20), metal);
  tank.position.set(-3.6, 1.0, 0.8); tank.castShadow = true; base.add(tank);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(1.0, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), metal);
  cap.scale.y = 0.35; cap.position.set(-3.6, 2.0, 0.8); base.add(cap);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.05), amberGlow);
  stripe.position.set(-3.6, 1.3, 1.82); base.add(stripe);

  // flag
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.2, 6), darkMetal);
  pole.position.set(-2.2, 2.1, -1.2); base.add(pole);
  const flagGeo = new THREE.PlaneGeometry(1.4, 0.9, 10, 4);
  const flag = new THREE.Mesh(flagGeo, new THREE.MeshStandardMaterial({ color: 0xb7a3e8, side: THREE.DoubleSide, roughness: 0.8 }));
  flag.position.set(-1.5, 3.7, -1.2); base.add(flag);
  base.userData.flag = flag;
  const icon = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.2, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
  icon.position.set(-1.45, 3.7, -1.19); base.add(icon);

  // crate
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.7), wood);
  crate.position.set(0.0, 0.35, 3.4); crate.castShadow = true; base.add(crate);
}

// lamps
function lamp(x, z) {
  const g = new THREE.Group();
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.2, 6), darkMetal); p.position.y = 0.6;
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), amberGlow); b.position.y = 1.3;
  g.add(p, b); g.position.set(x, 0, z); island.add(g);
}
lamp(-5.5, 0.2); lamp(-1.8, 3.3); lamp(1.6, 3.8); lamp(3.2, 0.8);

// solar panels
{
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 96;
  const cx = cv.getContext('2d');
  cx.fillStyle = '#1b2a6b'; cx.fillRect(0, 0, 128, 96);
  cx.strokeStyle = '#8fb0ff'; cx.lineWidth = 2;
  for (let i = 0; i <= 4; i++) { cx.beginPath(); cx.moveTo(i * 32, 0); cx.lineTo(i * 32, 96); cx.stroke(); }
  for (let j = 0; j <= 3; j++) { cx.beginPath(); cx.moveTo(0, j * 32); cx.lineTo(128, j * 32); cx.stroke(); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const panelMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.3, metalness: 0.5, emissive: 0x1a2a66, emissiveIntensity: 0.5 });
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.0, 6), darkMetal); post.position.y = 0.5;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 1.7), [metal, metal, panelMat, metal, metal, metal]);
    panel.position.y = 1.1; panel.rotation.x = 0.55; panel.castShadow = true;
    g.add(post, panel);
    g.position.set(4.0 + i * 2.8, 0, -3.0 - i * 0.3);
    g.rotation.y = -0.15;
    island.add(g);
  }
}

// greenhouse
{
  const g = new THREE.Group();
  const bed = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.4, 1.5), wood); bed.position.y = 0.2;
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 2.8, 16, 1, true, -Math.PI / 2, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.35, roughness: 0.05, side: THREE.DoubleSide }));
  roof.rotation.z = Math.PI / 2; roof.position.y = 0.4;
  g.add(bed, roof);
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.5, 5), new THREE.MeshStandardMaterial({ color: 0x6fe06a, emissive: 0x2e8a24, emissiveIntensity: 0.5, flatShading: true }));
    s.position.set(-1.1 + i * 0.44, 0.62, (i % 2) * 0.4 - 0.2); g.add(s);
  }
  g.position.set(4.8, 0, 1.6); g.rotation.y = -0.2;
  island.add(g);
}

// ice cave with purple glow
{
  const g = new THREE.Group();
  const arch = new THREE.Mesh(new THREE.TorusGeometry(1.8, 1.0, 6, 10, Math.PI), snow);
  arch.castShadow = true;
  const back = new THREE.Mesh(new THREE.CircleGeometry(1.7, 16, 0, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x5a3aa0, emissive: 0x9a5cff, emissiveIntensity: 1.3, side: THREE.DoubleSide }));
  back.position.z = -0.6;
  const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(2.0, 1), snow);
  mound.scale.set(1.3, 0.7, 0.9); mound.position.set(0, 0.6, -1.9);
  g.add(arch, back, mound);
  const L = new THREE.PointLight(0xa66bff, 8, 6, 2); L.position.set(0, 0.8, 0.5); g.add(L);
  g.position.copy(rim(-0.15, 0.82)); g.rotation.y = 1.25;
  island.add(g);
  crystals(g.position.x - 0.4, g.position.z + 1.6, 0xff6ad5, 0.6, false);
}

// rover that drives a loop: one chunky rounded van body, six big wheels, crates on the roof
const rover = new THREE.Group();
const wheels = [];
const roverParts = {};
{
  const hull = new THREE.MeshStandardMaterial({ color: 0xb4b8e2, roughness: 0.55, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x4a4a66, roughness: 0.8 });
  const cyanGlass = new THREE.MeshStandardMaterial({ color: 0x66d8f5, emissive: 0x25b4e8, emissiveIntensity: 0.9, roughness: 0.15 });
  const orangeGlass = new THREE.MeshStandardMaterial({ color: 0xffa040, emissive: 0xff7a18, emissiveIntensity: 1.2, roughness: 0.3 });
  const redGlow = new THREE.MeshStandardMaterial({ color: 0xff5a4a, emissive: 0xff2a1a, emissiveIntensity: 1.6 });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0xd98a4a, roughness: 0.8 });
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x9a5a2a, roughness: 0.9 });
  const body = new THREE.Group(); rover.add(body); roverParts.body = body;
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); body.add(m); return m; };

  // closed outline with rounded corners (points listed clockwise or counter-clockwise)
  function roundedPoly(pts, r) {
    const sh = new THREE.Shape(), n = pts.length;
    for (let i = 0; i < n; i++) {
      const p = new THREE.Vector2(...pts[i]), a = new THREE.Vector2(...pts[(i + n - 1) % n]), b = new THREE.Vector2(...pts[(i + 1) % n]);
      const rin = Math.min(r, p.distanceTo(a) / 2.2), rout = Math.min(r, p.distanceTo(b) / 2.2);
      const s = p.clone().add(a.clone().sub(p).setLength(rin)), e = p.clone().add(b.clone().sub(p).setLength(rout));
      i ? sh.lineTo(s.x, s.y) : sh.moveTo(s.x, s.y);
      sh.quadraticCurveTo(p.x, p.y, e.x, e.y);
    }
    sh.closePath();
    return sh;
  }
  // side profile (x = forward, y = up): boxy back, flat roof, sloped windshield, short hood
  const OFF = 0.12, HALF = 0.6; // bevel puffs the outline out by OFF; flat sides sit at z = ±(HALF + OFF)
  const profile = roundedPoly([[-1.25, 0.72], [-1.25, 1.62], [0.4, 1.62], [0.95, 1.15], [1.25, 1.08], [1.25, 0.72]], 0.16);
  const hullGeo = new THREE.ExtrudeGeometry(profile, { depth: HALF * 2, bevelEnabled: true, bevelThickness: OFF, bevelSize: OFF, bevelSegments: 4, curveSegments: 6 });
  hullGeo.translate(0, 0, -HALF);
  add(hullGeo, hull, 0, 0, 0);
  const SIDE = HALF + OFF; // 0.72

  // flat panel that sits on a side wall, slightly proud of it (never coplanar)
  function sidePanel(pts, r, mat, proud = 0.02) {
    for (const s of [1, -1]) {
      const g = new THREE.ExtrudeGeometry(roundedPoly(pts, r), { depth: 0.04, bevelEnabled: false });
      g.translate(0, 0, s > 0 ? SIDE - 0.04 + proud : -SIDE - proud);
      add(g, mat, 0, 0, 0);
    }
  }
  sidePanel([[-0.12, 1.2], [-0.12, 1.54], [0.34, 1.54], [0.66, 1.27], [0.66, 1.2]], 0.06, cyanGlass);       // door window
  sidePanel([[-1.02, 1.2], [-1.02, 1.54], [-0.5, 1.54], [-0.5, 1.2]], 0.1, orangeGlass);                      // warm rear window
  sidePanel([[-1.2, 0.74], [-1.2, 0.84], [1.2, 0.84], [1.2, 0.74]], 0.04, dark, 0.012);                       // lower skirt line
  sidePanel([[-0.3, 1.02], [-0.3, 1.07], [-0.14, 1.07], [-0.14, 1.02]], 0.02, dark, 0.03);                    // door handle

  // windshield: two panes lying on the sloped face, inside its edges
  {
    const a = new THREE.Vector2(0.4, 1.62), b = new THREE.Vector2(0.95, 1.15);
    const d = b.clone().sub(a), len = d.length(), nrm = new THREE.Vector2(-d.y, d.x).normalize(); if (nrm.y < 0) nrm.negate();
    const c = a.clone().add(b).multiplyScalar(0.5).add(nrm.clone().multiplyScalar(OFF + 0.005));
    const ang = Math.atan2(nrm.y, nrm.x);
    for (const z of [-0.27, 0.27]) {
      const pane = add(new RoundedBoxGeometry(0.04, len * 0.6, 0.48, 2, 0.018), cyanGlass, c.x, c.y, z);
      pane.rotation.z = ang;
    }
  }
  // front: round amber headlights set into the nose, dark bumper
  const FRONT = 1.25 + OFF, REAR = -1.25 - OFF;
  for (const z of [-0.38, 0.38]) {
    const ring = add(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 20), dark, FRONT, 0.98, z); ring.rotation.z = Math.PI / 2;
    const lens = add(new THREE.SphereGeometry(0.14, 16, 10), amberGlow, FRONT + 0.02, 0.98, z); lens.scale.x = 0.45;
    // tail lights: flush on the back wall
    add(new RoundedBoxGeometry(0.06, 0.16, 0.24, 2, 0.025), redGlow, REAR, 1.0, z * 1.1);
  }
  add(new RoundedBoxGeometry(0.2, 0.2, 1.3, 2, 0.07), dark, FRONT + 0.03, 0.68, 0);
  add(new RoundedBoxGeometry(0.2, 0.2, 1.3, 2, 0.07), dark, REAR - 0.03, 0.68, 0);
  add(new RoundedBoxGeometry(0.05, 0.5, 0.7, 2, 0.02), dark, REAR - 0.005, 1.3, 0); // rear hatch panel
  add(new RoundedBoxGeometry(0.06, 0.26, 0.5, 2, 0.02), cyanGlass, REAR - 0.012, 1.38, 0); // rear window

  // roof rack with a strapped crate stack
  const ROOF = 1.62 + OFF;
  for (const z of [-0.45, 0.45]) {
    add(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 6), dark, -0.45, ROOF + 0.07, z).rotation.z = Math.PI / 2;
    for (const x of [-1.1, 0.2]) add(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 6), dark, x, ROOF + 0.03, z);
  }
  const c1 = add(new RoundedBoxGeometry(0.62, 0.36, 0.78, 2, 0.04), crateMat, -0.72, ROOF + 0.28, 0);
  const c2 = add(new RoundedBoxGeometry(0.56, 0.32, 0.74, 2, 0.04), crateMat, -0.1, ROOF + 0.26, 0.02);
  const c3 = add(new RoundedBoxGeometry(0.6, 0.3, 0.6, 2, 0.04), crateMat, -0.45, ROOF + 0.6, -0.03); c3.rotation.y = 0.12;
  add(new THREE.BoxGeometry(0.07, 0.38, 0.8), strapMat, -0.72, ROOF + 0.28, 0);
  add(new THREE.BoxGeometry(0.07, 0.34, 0.76), strapMat, -0.1, ROOF + 0.26, 0.02);
  add(new THREE.BoxGeometry(0.64, 0.32, 0.07), strapMat, -0.45, ROOF + 0.6, -0.03).rotation.y = 0.12;

  // six big knobby wheels with glowing orange hubs, tucked under dark arches
  const WR = 0.47, WW = 0.38, WZ = 0.74;
  const tyreGeo = new THREE.CylinderGeometry(WR, WR, WW, 20);
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x4e4c60, roughness: 0.95, flatShading: true });
  const knobGeo = new THREE.BoxGeometry(0.13, 0.09, WW + 0.02);
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xff9a3a, roughness: 0.4, emissive: 0xc85a10, emissiveIntensity: 0.55 });
  const hubGeo = new THREE.CylinderGeometry(0.25, 0.25, WW + 0.04, 16), capGeo = new THREE.CylinderGeometry(0.1, 0.1, WW + 0.1, 10);
  const archGeo = new THREE.CylinderGeometry(WR + 0.1, WR + 0.1, 0.3, 20);
  for (const x of [-0.88, 0.1, 1.0]) for (const z of [-WZ, WZ]) {
    const w = new THREE.Group();
    const tyre = new THREE.Mesh(tyreGeo, tyreMat); tyre.rotation.x = Math.PI / 2; w.add(tyre);
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2;
      const kn = new THREE.Mesh(knobGeo, tyreMat);
      kn.position.set(Math.cos(a) * (WR + 0.01), Math.sin(a) * (WR + 0.01), 0); kn.rotation.z = a + Math.PI / 2; w.add(kn);
    }
    const hub = new THREE.Mesh(hubGeo, hubMat); hub.rotation.x = Math.PI / 2; w.add(hub);
    const cap = new THREE.Mesh(capGeo, crateMat); cap.rotation.x = Math.PI / 2; w.add(cap);
    w.position.set(x, WR + 0.03, z); rover.add(w); wheels.push(w);
    // dark arch behind each wheel, sunk into the body
    const arch = add(archGeo, dark, x, WR + 0.06, Math.sign(z) * (SIDE - 0.12)); arch.rotation.x = Math.PI / 2;
  }
  rover.scale.setScalar(0.95);
  rover.traverse(o => { if (o.isMesh) o.castShadow = true; });
  island.add(rover);
  const beam = new THREE.SpotLight(0xffd9a0, 7, 8, 0.5, 0.7, 2);
  beam.position.set(1.6, 1.0, 0); beam.target.position.set(5, 0, 0);
  rover.add(beam, beam.target);
}
// tyre tracks: a faint ring on the snow along the rover path
const pathA = 6.2, pathB = 5.0, pathC = new THREE.Vector2(-1.2, 0.8);
{
  const pts = [];
  for (let i = 0; i <= 120; i++) { const t = i / 120 * Math.PI * 2; pts.push(new THREE.Vector3(pathC.x + Math.cos(t) * pathA, 0.02, pathC.y + Math.sin(t) * pathB)); }
  const curve = new THREE.CatmullRomCurve3(pts, true);
  const track = new THREE.Mesh(new THREE.TubeGeometry(curve, 200, 0.5, 3, true), new THREE.MeshStandardMaterial({ color: 0xc8c6e2, roughness: 1 }));
  track.scale.y = 0.05; track.receiveShadow = true; island.add(track);
}

// floating ice shards below and around
const shards = [];
for (let i = 0; i < 14; i++) {
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(rr(0.4, 1.1), 0), i % 3 ? ice : iceBright);
  const a = rand() * Math.PI * 2, r = rr(11, 20);
  m.position.set(Math.cos(a) * r * 1.2, rr(-14, -4), Math.sin(a) * r);
  m.userData.b = { y: m.position.y, s: rr(0.3, 0.8), o: rand() * 6 };
  scene.add(m); shards.push(m);
}

// drifting snow sparkles
let sparkles;
{
  const n = 500, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([rr(-25, 25), rr(-12, 18), rr(-25, 25)], i * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sparkles = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xe8f4ff, size: 0.12, transparent: true, opacity: 0.85, depthWrite: false }));
  scene.add(sparkles);
}

// ---------- post processing ----------
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.5, 0.88);
composer.addPass(bloom);
composer.addPass(new OutputPass());

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); composer.setSize(w, h);
  camera.aspect = w / h;
  camera.fov = w < h ? 58 : 42;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

// ---------- buttons ----------
const spinBtn = document.getElementById('spin');
const syncSpin = () => spinBtn.textContent = controls.autoRotate ? 'Pause spin' : 'Spin';
syncSpin();
spinBtn.onclick = () => { controls.autoRotate = !controls.autoRotate; syncSpin(); };
let tween = null;
function flyTo(pos) { tween = { from: camera.position.clone(), to: pos, t: 0 }; }
document.getElementById('under').onclick = () => flyTo(new THREE.Vector3(18, -16, 22));
document.getElementById('front').onclick = () => flyTo(new THREE.Vector3(4, 11, 31));

// ---------- loop ----------
const clock = new THREE.Clock();
const flagPos = base.userData.flag.geometry.attributes.position;
const flagX = Float32Array.from({ length: flagPos.count }, (_, i) => flagPos.getX(i));
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  const m = reduced ? 0 : 1;
  for (const am of auroraMats) am.uniforms.uTime.value = t * m;
  for (const fm of fallMats) fm.uniforms.uTime.value = t * m;
  island.position.y = Math.sin(t * 0.6) * 0.25 * m;
  planet.rotation.y += 0.0004 * m;
  for (const g of crystalGroups) { const s = 1 + Math.sin(t * 1.6 + g.userData.base) * 0.04 * m; g.scale.setScalar(s); }
  for (const s of shards) { const b = s.userData.b; s.position.y = b.y + Math.sin(t * b.s + b.o) * 0.6 * m; s.rotation.y += 0.004 * m; s.rotation.x += 0.002 * m; }
  island.traverse(o => { const d = o.userData.drip; if (d) { const k = ((t * m + d.off) % 2.4) / 2.4; o.position.set(d.x, d.top - k * 6, d.z); o.visible = k < 0.9; } });
  // flag wave
  for (let i = 0; i < flagPos.count; i++) { const x = flagX[i] + 0.7; flagPos.setZ(i, Math.sin(x * 4 - t * 4 * m) * 0.12 * x); }
  flagPos.needsUpdate = true;
  // rover loop (counter-clockwise ellipse)
  const rt = t * 0.18 * m + 1.2;
  const rx = pathC.x + Math.cos(rt) * pathA, rz = pathC.y + Math.sin(rt) * pathB;
  const dx = -Math.sin(rt) * pathA, dz = Math.cos(rt) * pathB;
  rover.position.set(rx, 0, rz);
  rover.rotation.y = Math.atan2(-dz, dx);
  for (const w of wheels) w.rotation.z -= 0.06 * m;
  roverParts.body.position.y = Math.abs(Math.sin(t * 7 * m)) * 0.04;
  roverParts.body.rotation.z = Math.sin(t * 3.1 * m) * 0.015;
  sparkles.rotation.y += 0.0006 * m;
  sparkles.position.y = -((t * 0.3 * m) % 6);

  if (tween) {
    tween.t = Math.min(1, tween.t + dt / 1.4);
    const e = tween.t < 0.5 ? 2 * tween.t * tween.t : 1 - Math.pow(-2 * tween.t + 2, 2) / 2;
    camera.position.lerpVectors(tween.from, tween.to, e);
    if (tween.t >= 1) tween = null;
  }
  controls.update();
  composer.render();
  requestAnimationFrame(frame);
}
frame();
window.__ready = true;
