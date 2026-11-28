// Glowing meltwater: each fall starts at a spring pool on the snow, runs along a short stream,
// pours over the lip of the island and arcs clear of the cliff before fading into spray.
import * as THREE from 'three';
import { rand, drand, drr } from '../core.js';
import { island } from './island.js';
import { ice, iceBright } from './materials.js';
import { FALLS } from './layout.js';

// The first look sample used 36 layout random numbers here. Use them up so everything
// built after this file lands exactly where it did in the approved sample.
for (let i = 0; i < 36; i++) rand();

export const waterMats = [];

const flowMat = () => {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uLen: { value: 1 }, uLip: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float uTime; uniform float uLen; uniform float uLip; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      void main(){
        float d = vUv.y;                                   // distance travelled along the water
        float falling = smoothstep(uLip - 0.2, uLip + 1.2, d);
        float speed = mix(1.6, 5.0, falling);
        // long streaks that slide downstream, plus broken foam
        float streak = noise(vec2(vUv.x*9.0, d*mix(1.4, 0.55, falling) - uTime*speed*0.5));
        float foam = noise(vec2(vUv.x*22.0 + 4.0, d*2.2 - uTime*speed));
        float body = 0.55 + 0.45*streak;
        float edge = smoothstep(0.0, 0.16, vUv.x)*smoothstep(1.0, 0.84, vUv.x);
        float lip = exp(-pow((d - uLip)*1.8, 2.0));        // white water where it tips over the edge
        float start = smoothstep(0.0, 0.35, d);             // slides out from under the pool
        float end = 1.0 - smoothstep(uLen*0.55, uLen, d);   // thins into spray at the bottom
        float ragged = smoothstep(0.15, 0.75, foam + end*0.9);   // the bottom breaks into strands
        vec3 deep = vec3(0.10, 0.55, 0.92), bright = vec3(0.62, 0.95, 1.0);
        vec3 col = mix(deep, bright, smoothstep(0.45, 1.0, streak*0.7 + foam*0.35 + lip*0.5));
        float a = edge*start*end*mix(1.0, ragged, falling*0.85)*(0.38 + 0.42*body + 0.25*lip);
        gl_FragColor = vec4(col*(0.82 + 0.25*lip + 0.12*falling), clamp(a, 0.0, 0.9));
      }`
  });
  waterMats.push(m);
  return m;
};

const poolMat = () => {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float uTime; varying vec2 vUv;
      void main(){
        float r = length(vUv - 0.5)*2.0;
        float rings = 0.5 + 0.5*sin(r*16.0 - uTime*2.2);
        float core = 1.0 - smoothstep(0.0, 0.8, r);
        vec3 col = mix(vec3(0.12,0.62,0.95), vec3(0.75,1.0,1.0), core*0.8 + rings*0.18*(1.0-r));
        float a = (1.0 - smoothstep(0.82, 1.0, r))*0.92;
        gl_FragColor = vec4(col*(0.8 + 0.25*core), a);
      }`
  });
  waterMats.push(m);
  return m;
};

const sprayMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uScale: { value: 1 } },
  vertexShader: `uniform float uTime; uniform float uScale; attribute vec3 aSeed; varying float vA;
    void main(){
      float life = fract(uTime*(0.22 + aSeed.x*0.2) + aSeed.y);
      vec3 p = position;
      p.y -= life*(2.2 + aSeed.z*1.6);
      p.xz += (aSeed.xz - 0.5)*life*1.6;
      vA = sin(life*3.14159)*0.5;
      vec4 mv = modelViewMatrix*vec4(p,1.);
      gl_PointSize = uScale*(0.16 + aSeed.z*0.2)/-mv.z;
      gl_Position = projectionMatrix*mv;
    }`,
  fragmentShader: `varying float vA; void main(){
      float d = length(gl_PointCoord - 0.5)*2.0;
      float a = (1.0 - smoothstep(0.2, 1.0, d))*vA;
      gl_FragColor = vec4(vec3(0.55,0.95,1.0)*a, a);
    }`
});
waterMats.push(sprayMat);
export function setSprayScale(pixelsPerUnit) { sprayMat.uniforms.uScale.value = pixelsPerUnit; }

const UP = new THREE.Vector3(0, 1, 0);

for (const f of FALLS) {
  const side = new THREE.Vector3().crossVectors(UP, f.out).normalize(); // along the rim
  // ---- centre line of the water, from pool to the bottom of the fall ----
  const line = []; // { p, w, bulge }
  const W = f.width;
  const streamLen = f.pool.distanceTo(f.lip);
  for (let i = 0; i <= 6; i++) { // stream across the snow, widening toward the edge
    const t = i / 6;
    const p = f.pool.clone().lerp(f.lip, t); p.y = 0.04;
    line.push({ p, w: W * (0.42 + 0.3 * t), bulge: 0.015 });
  }
  const o0 = 0.2; // how far past the outline the water tips over
  for (const [o, y] of [[0.12, 0.035], [0.3, 0.0], [0.5, -0.1], [0.68, -0.3]]) // rounding over the lip
    line.push({ p: f.lip.clone().addScaledVector(f.out, o0 + o).setY(y), w: W * 0.78, bulge: 0.05 * W });
  const steps = 22;
  for (let i = 1; i <= steps; i++) { // free fall: drifts outward as it drops, so it never touches the cliff tiers
    const d = 0.3 + (f.drop - 0.3) * Math.pow(i / steps, 1.25);
    const o = o0 + 0.68 + 0.9 * (Math.sqrt(d) - Math.sqrt(0.3));
    line.push({ p: f.lip.clone().addScaledVector(f.out, o).setY(-d), w: W * (0.78 + 0.34 * i / steps), bulge: 0.11 * W });
  }
  // ---- build a gently curved ribbon along that line ----
  const ACROSS = [-1, -0.5, 0, 0.5, 1];
  const pos = [], uv = [], idx = [];
  let dist = 0, lipDist = 0;
  for (let i = 0; i < line.length; i++) {
    const cur = line[i].p, prev = line[Math.max(0, i - 1)].p, next = line[Math.min(line.length - 1, i + 1)].p;
    if (i) dist += cur.distanceTo(prev);
    if (i === 6) lipDist = dist + 0.5;
    const tan = next.clone().sub(prev).normalize();
    const nrm = new THREE.Vector3().crossVectors(side, tan).normalize(); // faces up on the snow, outward on the fall
    if (nrm.dot(f.out) + nrm.y < 0) nrm.negate();
    for (const u of ACROSS) {
      const q = cur.clone().addScaledVector(side, u * line[i].w / 2).addScaledVector(nrm, line[i].bulge * (1 - u * u));
      pos.push(q.x, q.y, q.z); uv.push((u + 1) / 2, dist);
    }
    if (i) for (let k = 0; k < ACROSS.length - 1; k++) {
      const a = (i - 1) * ACROSS.length + k, b = a + 1, c = a + ACROSS.length, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const mat = flowMat();
  mat.uniforms.uLen.value = dist; mat.uniforms.uLip.value = lipDist;
  const ribbon = new THREE.Mesh(g, mat);
  ribbon.renderOrder = 3;
  island.add(ribbon);

  // ---- spring pool with a ring of ice lumps (open on the side where the stream leaves) ----
  const pool = new THREE.Mesh(new THREE.CircleGeometry(f.poolR, 11), poolMat());
  pool.rotation.x = -Math.PI / 2; pool.rotation.z = drand() * 6;
  pool.position.set(f.pool.x, 0.036, f.pool.z);
  pool.scale.set(1.15, 0.9, 1); pool.renderOrder = 2;
  island.add(pool);
  const outAngle = Math.atan2(f.out.z, f.out.x);
  const lumps = 9;
  for (let i = 0; i < lumps; i++) {
    const a = outAngle + (i + 0.5) / lumps * Math.PI * 2;
    const gap = Math.abs(Math.atan2(Math.sin(a - outAngle), Math.cos(a - outAngle)));
    if (gap < 0.55) continue; // leave the outlet open
    const s = drr(0.16, 0.3);
    const lump = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), i % 3 ? ice : iceBright);
    lump.position.set(f.pool.x + Math.cos(a) * (f.poolR * 1.08 + s * 0.3), s * 0.25, f.pool.z + Math.sin(a) * (f.poolR * 0.95 + s * 0.3));
    lump.scale.y = drr(0.5, 0.8); lump.rotation.set(drand() * 6, drand() * 6, 0);
    lump.castShadow = true;
    island.add(lump);
  }
  const glow = new THREE.PointLight(0x58dcff, 1.4, 4, 2);
  glow.position.set(f.pool.x, 0.6, f.pool.z);
  island.add(glow);

  // ---- spray where the fall breaks up ----
  const end = line[line.length - 1], n = 46, sp = new Float32Array(n * 3), seeds = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = drr(-0.5, 0.5) * end.w, back = drr(0, 0.35) * f.drop;
    sp.set([end.p.x + side.x * u, end.p.y + back + 0.4, end.p.z + side.z * u], i * 3);
    seeds.set([drand(), drand(), drand()], i * 3);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sg.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
  const spray = new THREE.Points(sg, sprayMat);
  spray.frustumCulled = false;
  island.add(spray);
}
