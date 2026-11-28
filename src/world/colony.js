// The starting colony: habitat dome with its room, entry tunnel, tank, flag, lamps, solar panels, greenhouse and the ice cave.
import * as THREE from 'three';
import { rand, rr } from '../core.js';
import { island, paintSnow } from './island.js';
import { snowP, metal, darkMetal, paintedMetal, amberGlow, deck, composite, cargo, cargoPale, soil } from './materials.js';
import { rim } from './layout.js';
import { crystals } from './scenery.js';
import { block } from '../grid.js';

export const base = new THREE.Group();
base.position.set(-1.5, 0, -1.2);
island.add(base);
block(-1.5, -1.2, 3.25);   // dome
block(0.1, 1.1, 1.5);      // entry tunnel
block(0.65, 2.6, 0.7);     // tunnel steps
block(-5.1, -0.4, 1.15);   // storage tank
block(-1.5, 2.2, 0.55);    // crate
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
  const floor = new THREE.Mesh(new THREE.CircleGeometry(DR * 0.92, 32), deck);
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.02; room.add(floor);
  const leaf = new THREE.MeshStandardMaterial({ color: 0x6fd86a, emissive: 0x2e7a1e, emissiveIntensity: 0.35, flatShading: true });
  const stem = new THREE.MeshStandardMaterial({ color: 0x4fae58, roughness: 0.7, flatShading: true });
  // planter beds in a ring
  for (let i = 0; i < 5; i++) {
    const a = -0.4 + i * 0.75, r = 1.75;
    const bed = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.35, 0.5), composite);
    bed.position.set(Math.cos(a) * r, 0.18, Math.sin(a) * r); bed.lookAt(0, 0.18, 0); room.add(bed);
    for (let j = -1; j <= 1; j++) {
      const p = new THREE.Mesh(new THREE.IcosahedronGeometry(rr(0.18, 0.28), 0), leaf);
      p.position.copy(bed.position).add(new THREE.Vector3(-Math.sin(a) * j * 0.28, 0.42, Math.cos(a) * j * 0.28)); room.add(p);
    }
  }
  // a tall indoor tree in the middle
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 1.2, 6), stem); trunk.position.set(-0.3, 0.6, -0.3); room.add(trunk);
  for (let k = 0; k < 3; k++) {
    const c = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55 - k * 0.12, 0), leaf);
    c.position.set(-0.3 + rr(-0.15, 0.15), 1.2 + k * 0.35, -0.3 + rr(-0.15, 0.15)); room.add(c);
  }
  // table, stools, crates, a hanging lamp
  const table = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 12), composite); table.position.set(0.7, 0.5, 0.5); room.add(table);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6), darkMetal); leg.position.set(0.7, 0.25, 0.5); room.add(leg);
  for (const [x, z] of [[1.25, 0.6], [0.3, 0.95]]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.3, 8), metal); st.position.set(x, 0.15, z); room.add(st); }
  for (const [x, z, s] of [[-1.2, 0.8, 0.45], [-1.0, 1.15, 0.35], [-1.15, 0.85, 0.3]]) { const c = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), s > 0.4 ? cargo : cargoPale); c.position.set(x, s / 2, z); room.add(c); }
  room.children.at(-1).position.y = 0.6;
  const lampCord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.8, 4), darkMetal); lampCord.position.set(0.7, 1.9, 0.5); room.add(lampCord);
  const lampShade = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), amberGlow); lampShade.position.set(0.7, 1.45, 0.5); room.add(lampShade);
  const warm = new THREE.PointLight(0xffa64d, 22, 9, 2);
  warm.position.set(0.2, 1.3, 0.2); base.add(warm);
  const spill = new THREE.PointLight(0xffb066, 5, 7, 2);
  spill.position.set(0, 1.0, 3.0); base.add(spill);

  // entry tunnel facing camera side (+z)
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
    const st = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.18, 0.35), composite); // pale moulded steps
    st.position.set(0, 0.09 + s * 0.0, 1.2 + s * 0.35); st.position.y = 0.3 - s * 0.12;
    tunnel.add(st);
  }

  // storage tank
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 2.0, 20), paintedMetal);
  tank.position.set(-3.6, 1.0, 0.8); tank.castShadow = true; base.add(tank);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(1.0, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), paintedMetal);
  cap.scale.y = 0.35; cap.position.set(-3.6, 2.0, 0.8); base.add(cap);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.05), amberGlow);
  stripe.position.set(-3.6, 1.3, 1.82); base.add(stripe);

  // flag
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.2, 6), darkMetal);
  pole.position.set(-2.2, 2.1, -1.2); base.add(pole);
  const flagGeo = new THREE.PlaneGeometry(1.4, 0.9, 10, 4);
  // the emblem is painted onto the cloth, so it ripples with the flag
  const cv = document.createElement('canvas'); cv.width = 224; cv.height = 144;
  const cx = cv.getContext('2d');
  cx.fillStyle = '#b7a3e8'; cx.fillRect(0, 0, 224, 144);
  cx.fillStyle = 'rgba(255,255,255,0.14)'; cx.fillRect(0, 0, 224, 18); cx.fillRect(0, 126, 224, 18);
  cx.strokeStyle = '#ffffff'; cx.lineWidth = 13; cx.beginPath(); cx.arc(118, 72, 27, 0, Math.PI * 2); cx.stroke();
  const flagTex = new THREE.CanvasTexture(cv); flagTex.colorSpace = THREE.SRGBColorSpace;
  const flag = new THREE.Mesh(flagGeo, new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.8 }));
  flag.position.set(-1.5, 3.7, -1.2); base.add(flag);
  base.userData.flag = flag;

  // crate
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.7), cargoPale);
  crate.position.set(0.0, 0.35, 3.4); crate.castShadow = true; base.add(crate);
}

// lamps
function lamp(x, z) {
  const g = new THREE.Group();
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.2, 6), metal); p.position.y = 0.6;
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), amberGlow); b.position.y = 1.3;
  g.add(p, b); g.position.set(x, 0, z); island.add(g);
  block(x, z, 0.25);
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
    block(g.position.x, g.position.z, 1.3);
    g.rotation.y = -0.15;
    island.add(g);
  }
}

// greenhouse
{
  const g = new THREE.Group();
  const bed = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.4, 1.5), metal); bed.position.y = 0.2;
  const dirt = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.06, 1.3), soil); dirt.position.y = 0.41; g.add(dirt);
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 2.8, 16, 1, true, -Math.PI / 2, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.35, roughness: 0.05, side: THREE.DoubleSide }));
  roof.rotation.z = Math.PI / 2; roof.position.y = 0.4;
  g.add(bed, roof);
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.5, 5), new THREE.MeshStandardMaterial({ color: 0x6fe06a, emissive: 0x2e8a24, emissiveIntensity: 0.5, flatShading: true }));
    s.position.set(-1.1 + i * 0.44, 0.62, (i % 2) * 0.4 - 0.2); g.add(s);
  }
  g.position.set(4.8, 0, 1.6); g.rotation.y = -0.2;
  block(4.1, 1.45, 0.9); block(5.5, 1.75, 0.9);
  island.add(g);
}

// ice cave with purple glow
{
  const g = new THREE.Group();
  const arch = new THREE.Mesh(paintSnow(new THREE.TorusGeometry(1.8, 1.0, 6, 10, Math.PI)), snowP);
  arch.castShadow = true;
  const back = new THREE.Mesh(new THREE.CircleGeometry(1.7, 16, 0, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x5a3aa0, emissive: 0x9a5cff, emissiveIntensity: 1.3, side: THREE.DoubleSide }));
  back.position.z = -0.6;
  const mound = new THREE.Mesh(paintSnow(new THREE.DodecahedronGeometry(2.0, 1)), snowP);
  mound.scale.set(1.3, 0.7, 0.9); mound.position.set(0, 0.6, -1.9);
  g.add(arch, back, mound);
  const L = new THREE.PointLight(0xa66bff, 8, 6, 2); L.position.set(0, 0.8, 0.5); g.add(L);
  g.position.copy(rim(-0.15, 0.82)); g.rotation.y = 1.25;
  g.updateMatrix();
  block(g.position.x, g.position.z, 2.5);
  { const back = new THREE.Vector3(0, 0, -1.9).applyMatrix4(g.matrix); block(back.x, back.z, 2.2); }
  island.add(g);
  crystals(g.position.x - 0.4, g.position.z + 1.6, 0xff6ad5, 0.6, false, 1);
}
