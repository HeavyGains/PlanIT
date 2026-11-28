// Sky dome, stars, aurora curtains, the ringed planet and its moon.
import * as THREE from 'three';
import { scene, rand } from '../core.js';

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

export const auroraMats = [];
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
export const planet = new THREE.Group();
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
