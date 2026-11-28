// Glowing meltwater: each fall starts at a spring pool on the snow, runs along a short stream,
// pours over the lip of the island and arcs clear of the cliff before fading into spray.
import * as THREE from 'three';
import { drand, drr } from '../core.js';
import { island } from './island.js';
import { ice, iceBright } from './materials.js';
import { FALLS } from './layout.js';

export const waterMats = [];

// The water is a closed, lens-shaped tube, so the fall has real thickness from every side.
// Its pattern is drawn against "travel time" (how long the water took to get to each point).
// That makes the streaks run lengthwise everywhere, stretching as the water speeds up over the edge,
// instead of shearing into sideways bands at the bend.
const flowMat = () => {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.FrontSide,
    uniforms: { uTime: { value: 0 }, uLen: { value: 1 }, uLip: { value: 1 } },
    vertexShader: `attribute float aDist; varying vec2 vUv; varying float vDist; varying vec3 vN; varying vec3 vV;
      void main(){ vUv = uv; vDist = aDist;
        vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform float uTime; uniform float uLen; uniform float uLip; varying vec2 vUv; varying float vDist; varying vec3 vN; varying vec3 vV;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      // noise that repeats every 'wrap' units across, so there is no seam around the tube
      float noise(vec2 p, float wrap){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        float x0 = mod(i.x, wrap), x1 = mod(i.x + 1.0, wrap);
        return mix(mix(hash(vec2(x0,i.y)),hash(vec2(x1,i.y)),f.x), mix(hash(vec2(x0,i.y+1.)),hash(vec2(x1,i.y+1.)),f.x), f.y); }
      void main(){
        float across = vUv.x;                 // 0..1 around the tube
        float flow = vUv.y - uTime;           // travel time, sliding downstream
        float falling = smoothstep(uLip - 0.3, uLip + 1.5, vDist);
        // long lengthwise streaks plus finer strands, both carried along by the flow
        float streak = noise(vec2(across*16.0, flow*0.9), 16.0);
        float fine = noise(vec2(across*40.0, flow*2.3 + 7.0), 40.0);
        float body = 0.5 + 0.35*streak + 0.15*fine;
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float rimGlow = pow(1.0 - facing, 2.0);              // brighter, denser toward the silhouette = looks thick
        float start = smoothstep(0.0, 0.35, vDist);          // slides out from under the pool
        float end = 1.0 - smoothstep(uLen*0.6, uLen, vDist); // thins into spray at the bottom
        float ragged = smoothstep(0.2, 0.8, fine*0.6 + streak*0.4 + end*0.9); // the bottom breaks into strands
        vec3 deep = vec3(0.08, 0.50, 0.90), bright = vec3(0.62, 0.95, 1.0);
        float light = smoothstep(0.38, 0.8, streak*0.65 + fine*0.35);   // pale strands on deeper blue water
        vec3 col = mix(deep, bright, light*0.85 + rimGlow*0.2);
        float a = start*end*mix(1.0, ragged, falling*0.8)*(0.34 + 0.3*light + 0.3*rimGlow);
        gl_FragColor = vec4(col*(0.72 + 0.1*falling), clamp(a, 0.0, 0.85));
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
const AROUND = 14; // points around the tube

for (const f of FALLS) {
  const side = new THREE.Vector3().crossVectors(UP, f.out).normalize(); // along the rim
  const W = f.width;
  // ---- centre line of the water, from pool to the bottom of the fall ----
  // each point: position, width, thickness, and the speed of the water there
  const line = [];
  for (let i = 0; i <= 8; i++) { // stream across the snow: shallow, widening toward the edge
    const t = i / 8;
    const p = f.pool.clone().lerp(f.lip, t); p.y = 0.045;
    line.push({ p, w: W * (0.42 + 0.3 * t), th: 0.035 + 0.03 * t, v: 1.3 + 0.5 * t });
  }
  const o0 = 0.1; // how far past the outline the water starts to tip over
  // rounding over the lip: a smooth quarter-turn with many small steps so the bend is even
  const BEND = 10, bendR = 1.1, BEND_ANGLE = Math.PI * 0.36;
  for (let i = 1; i <= BEND; i++) {
    const ang = i / BEND * BEND_ANGLE;
    const p = f.lip.clone().addScaledVector(f.out, o0 + Math.sin(ang) * bendR).setY(0.045 - (1 - Math.cos(ang)) * bendR);
    line.push({ p, w: W * (0.72 + 0.06 * i / BEND), th: 0.065 + 0.11 * W * i / BEND * 0.6, v: 1.8 + 1.2 * i / BEND });
  }
  // free fall: keeps the direction it left the lip with, then gravity takes over, so it never touches the cliff
  const last = line[line.length - 1].p, endAng = BEND_ANGLE;
  const outStart = last.clone().sub(f.lip).dot(f.out), yStart = last.y;
  const steps = 26, G = 6, v0 = 3.6, vx = v0 * Math.cos(endAng), vy0 = v0 * Math.sin(endAng);
  const tEnd = (-vy0 + Math.sqrt(vy0 * vy0 + 2 * G * (f.drop + yStart))) / G;
  for (let i = 1; i <= steps; i++) {
    const t = tEnd * i / steps, fall = vy0 * t + 0.5 * G * t * t;
    line.push({
      p: f.lip.clone().addScaledVector(f.out, outStart + vx * t).setY(yStart - fall),
      w: W * (0.78 + 0.3 * i / steps), th: 0.11 * W * (0.6 + 0.4 * i / steps) + 0.065, v: Math.hypot(vx, vy0 + G * t),
    });
  }
  // ---- sweep a lens-shaped loop along that line ----
  const pos = [], nor = [], uv = [], dists = [], idx = [];
  let dist = 0, travel = 0, lipDist = 0;
  for (let i = 0; i < line.length; i++) {
    const cur = line[i], prev = line[Math.max(0, i - 1)], next = line[Math.min(line.length - 1, i + 1)];
    if (i) { const d = cur.p.distanceTo(prev.p); dist += d; travel += d / ((cur.v + prev.v) / 2); }
    if (i === 8) lipDist = dist;
    const tan = next.p.clone().sub(prev.p).normalize();
    const face = new THREE.Vector3().crossVectors(side, tan).normalize(); // up on the snow, outward on the fall
    if (face.dot(f.out) + face.y < 0) face.negate();
    for (let k = 0; k <= AROUND; k++) {
      const ang = k / AROUND * Math.PI * 2 + Math.PI; // seam sits on the hidden cliff-side edge
      const cs = Math.cos(ang), sn = Math.sin(ang);
      // on the snow the underside is flat; in the air the back bulges too
      const air = THREE.MathUtils.clamp((i - 8) / BEND, 0, 1);
      const depth = sn >= 0 ? cur.th : cur.th * (0.15 + 0.85 * air);
      const q = cur.p.clone().addScaledVector(side, cs * cur.w / 2).addScaledVector(face, sn * depth);
      const n = side.clone().multiplyScalar(cs * depth).addScaledVector(face, sn * cur.w / 2).normalize();
      pos.push(q.x, q.y, q.z); nor.push(n.x, n.y, n.z); uv.push(k / AROUND, travel); dists.push(dist);
    }
    if (i) for (let k = 0; k < AROUND; k++) {
      const a = (i - 1) * (AROUND + 1) + k, b = a + 1, c = a + AROUND + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aDist', new THREE.Float32BufferAttribute(dists, 1));
  g.setIndex(idx);
  const mat = flowMat();
  mat.uniforms.uLen.value = dist; mat.uniforms.uLip.value = lipDist;
  const tube = new THREE.Mesh(g, mat);
  tube.renderOrder = 3;
  island.add(tube);
  // a second, slightly smaller pass drawn from the inside faces gives the water depth where you look through it
  const inner = new THREE.Mesh(g, mat.clone());
  inner.material.side = THREE.BackSide; inner.material.uniforms.uLen.value = dist; inner.material.uniforms.uLip.value = lipDist;
  waterMats.push(inner.material);
  inner.renderOrder = 2;
  island.add(inner);

  // ---- spring pool with a ring of ice lumps (open on the side where the stream leaves) ----
  const pool = new THREE.Mesh(new THREE.CircleGeometry(f.poolR, 11), poolMat());
  pool.rotation.x = -Math.PI / 2; pool.rotation.z = drand() * 6;
  pool.position.set(f.pool.x, 0.036, f.pool.z);
  pool.scale.set(1.15, 0.9, 1); pool.renderOrder = 1;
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

  // ---- spray where the fall breaks up ----
  const end = line[line.length - 1], n = 46, sp = new Float32Array(n * 3), seeds = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = drr(-0.5, 0.5) * end.w, up = drr(0, 0.3) * f.drop;
    sp.set([end.p.x + side.x * u - f.out.x * up * 0.25, end.p.y + up + 0.4, end.p.z + side.z * u - f.out.z * up * 0.25], i * 3);
    seeds.set([drand(), drand(), drand()], i * 3);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sg.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
  const spray = new THREE.Points(sg, sprayMat);
  spray.frustumCulled = false;
  island.add(spray);
}
