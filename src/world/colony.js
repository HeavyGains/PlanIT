// The starting colony: habitat dome with its room, entry tunnel, tank, flag, lamps, solar panels, greenhouse and the ice cave.
import * as THREE from 'three';
import { rand, rr } from '../core.js';
import { island, paintSnow } from './island.js';
import { snowP, metal, darkMetal, paintedMetal, amberGlow, deck, composite, cargo, cargoPale, soil } from './materials.js';
import { BASE, CAVE } from './layout.js';
import { crystals } from './scenery.js';
import { block } from '../grid.js';

export const base = new THREE.Group();
// The habitat was modelled at half size; doubling it makes the dome about 11 m across, a proper home for 1.2 m astronauts.
const HAB = 2;
base.position.set(BASE.x, 0, BASE.z);
base.scale.setScalar(HAB);
// turn a spot given in the habitat's own (half-size) measurements into a spot on the island
const hab = (x, z) => [BASE.x + x * HAB, BASE.z + z * HAB];
island.add(base);
block(BASE.x, BASE.z, 6.5);            // dome
block(...hab(-3.6, 0.8), 2.3);         // storage tank
block(...hab(0, 3.4), 0.8);            // cargo case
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
  const floor = new THREE.Mesh(new THREE.CircleGeometry(DR * 0.92, 40), deck);
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.47; base.add(floor);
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
  // furniture stays human-sized: shrink the room set, then place two of them as separate living areas
  room.scale.setScalar(0.7); room.position.x = -1.05;
  const room2 = room.clone(); room2.rotation.y = Math.PI; room2.position.x = 1.05; base.add(room2);
  const warm = new THREE.PointLight(0xffa64d, 80, 20, 2);
  warm.position.set(0.2, 1.3, 0.2); base.add(warm);
  const spill = new THREE.PointLight(0xffb066, 18, 15, 2);
  spill.position.set(0, 1.0, 3.0); base.add(spill);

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
  crate.scale.setScalar(0.55); crate.position.set(0.0, 0.2, 3.4); crate.castShadow = true; base.add(crate);
}

// lamps
function lamp(x, z) {
  const g = new THREE.Group();
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.2, 6), metal); p.position.y = 0.6;
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), amberGlow); b.position.y = 1.3;
  g.add(p, b); g.position.set(x, 0, z); g.scale.set(1.1, 1.45, 1.1); island.add(g);
  block(x, z, 0.3);
}
// lamps by the tank and greenhouse (the airlock adds its own pair)
lamp(-9.2, 4.2); lamp(8.2, 0.2);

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
    g.position.set(8.5 + i * 4.4, 0, -7.0 - i * 0.4); g.scale.setScalar(1.6);
    block(g.position.x, g.position.z, 2.2);
    g.rotation.y = -0.15;
    island.add(g);
  }
}

// greenhouse
{
  const g = new THREE.Group();
  const bed = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.4, 1.5), metal); bed.position.y = 0.2;
  const dirt = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.06, 1.3), soil); dirt.position.y = 0.41; g.add(dirt);
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 2.8, 16, 1, true, 0, Math.PI), // the top half: an arch over the bed from one long side to the other
    new THREE.MeshStandardMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.3, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }));
  // (depthWrite off: otherwise the near half of the glass hides the far half, and only one side shows at a time)
  roof.rotation.z = Math.PI / 2; roof.position.y = 0.4; roof.renderOrder = 2;
  g.add(bed, roof);
  for (const x of [-1.4, 1.4]) { // glass end walls
    const end = new THREE.Mesh(new THREE.CircleGeometry(0.75, 16, 0, Math.PI), roof.material);
    end.rotation.y = Math.PI / 2; end.position.set(x, 0.4, 0); end.renderOrder = 2; g.add(end);
  }
  for (const x of [-1.4, -0.47, 0.47, 1.4]) { // metal hoops that hold the glass
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.03, 6, 18, Math.PI), darkMetal);
    hoop.rotation.y = Math.PI / 2; hoop.position.set(x, 0.4, 0); g.add(hoop);
    // each hoop is bolted to the bed with a foot on both sides, so the frame is clearly fixed to the base
    for (const z of [-0.76, 0.76]) { const foot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 0.1), darkMetal); foot.position.set(x, 0.33, z); g.add(foot); }
  }
  // a base rail runs all the way round the top of the bed; the hoops and glass sit on it
  for (const z of [-0.75, 0.75]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.07, 0.08), darkMetal); rail.position.set(0, 0.42, z); g.add(rail); }
  for (const x of [-1.4, 1.4]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 1.58), darkMetal); rail.position.set(x, 0.42, 0); g.add(rail); }
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.8, 6), darkMetal); ridge.rotation.z = Math.PI / 2; ridge.position.y = 1.16; g.add(ridge);
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.5, 5), new THREE.MeshStandardMaterial({ color: 0x6fe06a, emissive: 0x2e8a24, emissiveIntensity: 0.5, flatShading: true }));
    s.position.set(-1.1 + i * 0.44, 0.62, (i % 2) * 0.4 - 0.2); g.add(s);
  }
  g.position.set(10.5, 0, 3.2); g.rotation.y = -0.2; g.scale.setScalar(1.7);
  block(9.3, 2.95, 1.6); block(11.7, 3.45, 1.6);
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
  g.position.copy(CAVE); g.rotation.y = 1.25; g.scale.setScalar(1.5);
  g.updateMatrix();
  block(g.position.x, g.position.z, 3.8);
  { const back = new THREE.Vector3(0, 0, -1.9).applyMatrix4(g.matrix); block(back.x, back.z, 3.3); }
  island.add(g);
  crystals(g.position.x - 0.8, g.position.z + 4.6, 0xff6ad5, 0.9, false);
}

// ---------- airlock ----------
// A proper room between the dome and the outside: 3.6 m wide, 5 m long and 3.4 m tall,
// with a pair of sliding metal doors (1.6 m x 2.2 m), portholes, a ramp and a status light.
// Built in real metres (not inside the doubled habitat group) so its sizes are exactly what they say.
const AIRLOCK = (() => {
  const dir = new THREE.Vector2(0.571, 0.821);                 // which way it points out from the dome
  const at = d => [BASE.x + dir.x * d, BASE.z + dir.y * d];    // a spot d metres out from the dome's centre
  return { dir, at, angle: Math.atan2(dir.x, dir.y), centre: at(7.6), greet: at(13.2) };
})();
{
  const g = new THREE.Group();
  const W = 3.6, L = 5, WALL = 1.6, ROOF = W / 2, END = L / 2; // local: +z points outward, y up
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x8fa3c8, roughness: 0.4, metalness: 0.45 });
  const glassDark = new THREE.MeshStandardMaterial({ color: 0x24344f, roughness: 0.1, metalness: 0.3, emissive: 0xffb469, emissiveIntensity: 0.22 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xf08a3c, roughness: 0.6 });
  const statusLight = new THREE.MeshStandardMaterial({ color: 0x7dffb0, emissive: 0x35e88a, emissiveIntensity: 1.4 });
  const add = (geo, mat, x, y, z, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; g.add(m); return m; };

  // shell: straight walls with an arched roof, on a dark skirt
  add(new THREE.BoxGeometry(W, WALL, L), paintedMetal, 0, WALL / 2, 0).receiveShadow = true;
  add(new THREE.CylinderGeometry(ROOF, ROOF, L, 24, 1, false, Math.PI / 2, Math.PI), paintedMetal, 0, WALL, 0).rotation.x = Math.PI / 2; // arched roof
  add(new THREE.BoxGeometry(W + 0.24, 0.28, L + 0.1), darkMetal, 0, 0.14, 0);
  for (const z of [-1.6, 0, 1.6]) { // structural ribs over the roof and down the walls
    add(new THREE.TorusGeometry(ROOF + 0.03, 0.075, 6, 20, Math.PI), darkMetal, 0, WALL, z);
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.15, WALL, 0.15), darkMetal, sx * (W / 2 + 0.03), WALL / 2, z);
  }
  for (const sx of [-1, 1]) for (const z of [-0.8, 0.8]) { // side portholes with a faint warm light from inside
    add(new THREE.TorusGeometry(0.3, 0.06, 6, 16), darkMetal, sx * (W / 2 + 0.02), 1.15, z).rotation.y = Math.PI / 2;
    add(new THREE.CircleGeometry(0.3, 16), glassDark, sx * (W / 2 + 0.012), 1.15, z, false).rotation.y = sx * Math.PI / 2;
  }

  // outer face: door frame, two sliding door panels with small windows, orange header, status light, keypad
  const F = END + 0.01, DW = 1.6, DH = 2.2, SILL = 0.28;
  add(new THREE.BoxGeometry(0.2, DH + 0.2, 0.16), darkMetal, -(DW / 2 + 0.1), SILL + DH / 2, F);
  add(new THREE.BoxGeometry(0.2, DH + 0.2, 0.16), darkMetal, DW / 2 + 0.1, SILL + DH / 2, F);
  add(new THREE.BoxGeometry(DW + 0.4, 0.2, 0.16), darkMetal, 0, SILL + DH + 0.1, F);
  add(new THREE.BoxGeometry(DW + 0.4, 0.12, 0.17), trim, 0, SILL + DH + 0.26, F);
  for (const sx of [-1, 1]) {
    add(new THREE.BoxGeometry(DW / 2 - 0.015, DH, 0.08), doorMat, sx * DW / 4, SILL + DH / 2, F);   // door panel
    add(new THREE.BoxGeometry(DW / 2 - 0.2, 0.06, 0.1), darkMetal, sx * DW / 4, SILL + 0.75, F);    // handle rail
    add(new THREE.TorusGeometry(0.17, 0.035, 6, 14), darkMetal, sx * DW / 4, SILL + 1.6, F + 0.045);
    add(new THREE.CircleGeometry(0.17, 14), glassDark, sx * DW / 4, SILL + 1.6, F + 0.046, false);  // door window
  }
  add(new THREE.BoxGeometry(0.03, DH, 0.09), darkMetal, 0, SILL + DH / 2, F);                       // seam where the doors meet
  add(new THREE.BoxGeometry(0.5, 0.09, 0.05), statusLight, 0, SILL + DH + 0.48, F + 0.02, false);   // green = safe to enter
  add(new THREE.BoxGeometry(0.26, 0.38, 0.06), darkMetal, DW / 2 + 0.5, SILL + 1.25, F);            // keypad
  add(new THREE.BoxGeometry(0.14, 0.1, 0.07), statusLight, DW / 2 + 0.5, SILL + 1.33, F, false);

  // ramp down to the snow, with low side rails
  const RL = 1.9, tilt = Math.atan2(SILL, RL);
  const ramp = add(new THREE.BoxGeometry(DW + 0.5, 0.1, Math.hypot(RL, SILL)), metal, 0, SILL / 2 - 0.02, END + RL / 2); ramp.rotation.x = tilt; ramp.receiveShadow = true;
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.1, 0.14, Math.hypot(RL, SILL)), trim, sx * (DW / 2 + 0.25), SILL / 2 + 0.08, END + RL / 2).rotation.x = tilt;

  g.position.set(AIRLOCK.centre[0], 0, AIRLOCK.centre[1]);
  g.rotation.y = AIRLOCK.angle;
  island.add(g);
  block(...AIRLOCK.centre, 3.0);
  block(...AIRLOCK.at(11.1), 1.4); // ramp
  // a lamp each side of the ramp's foot
  const foot = AIRLOCK.at(12.1), side = [AIRLOCK.dir.y * 1.9, -AIRLOCK.dir.x * 1.9];
  lamp(foot[0] + side[0], foot[1] + side[1]); lamp(foot[0] - side[0], foot[1] - side[1]);
}


// ---------- astronauts ----------
// Chibi colonists in cream suits with orange trim and clear bubble helmets, with a human face inside. About 1.3 tall:
// they set the scale for everything else (doors, rover, dome).
{
  const suit = new THREE.MeshStandardMaterial({ color: 0xf1ece0, roughness: 0.7 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xf08a3c, roughness: 0.6 });
  const bubble = new THREE.MeshStandardMaterial({ color: 0xdff4ff, roughness: 0.05, transparent: true, opacity: 0.16, depthWrite: false });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a1c18, roughness: 0.6 });
  const blush = new THREE.MeshStandardMaterial({ color: 0xf08a8a, roughness: 0.8 });
  const tone = hex => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.75 });
  const cyan = new THREE.MeshStandardMaterial({ color: 0x7fe8ff, emissive: 0x3fd8ff, emissiveIntensity: 1.6 });
  const part = (g, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  function astronaut(x, z, facing, { wave = false, skin = 0xf2c9a0, hair = 0x5a3a22 } = {}) {
    const g = new THREE.Group();
    for (const sx of [-0.11, 0.11]) {
      part(g, new THREE.CapsuleGeometry(0.085, 0.16, 3, 8), suit, sx, 0.24, 0);          // legs
      part(g, new THREE.BoxGeometry(0.19, 0.1, 0.26), trim, sx, 0.05, 0.03);               // boots
    }
    part(g, new THREE.CapsuleGeometry(0.21, 0.2, 4, 10), suit, 0, 0.58, 0);               // body
    part(g, new THREE.TorusGeometry(0.2, 0.035, 6, 16), trim, 0, 0.44, 0).rotation.x = Math.PI / 2; // belt
    part(g, new THREE.BoxGeometry(0.3, 0.36, 0.16), suit, 0, 0.62, -0.22);                 // life-support pack
    part(g, new THREE.BoxGeometry(0.1, 0.06, 0.03), cyan, 0, 0.66, 0.205);                 // chest light
    part(g, new THREE.BoxGeometry(0.06, 0.1, 0.03), cyan, 0, 0.72, -0.305);                // pack light
    const armL = part(g, new THREE.CapsuleGeometry(0.07, 0.2, 3, 8), suit, -0.27, 0.6, 0); armL.rotation.z = -0.35;
    const armR = part(g, new THREE.CapsuleGeometry(0.07, 0.2, 3, 8), suit, wave ? 0.31 : 0.27, wave ? 0.82 : 0.6, 0); armR.rotation.z = wave ? 2.5 : 0.35;
    part(g, new THREE.SphereGeometry(0.08, 10, 8), trim, -0.33, 0.45, 0);                   // gloves
    part(g, new THREE.SphereGeometry(0.08, 10, 8), trim, wave ? 0.42 : 0.33, wave ? 0.98 : 0.45, 0);
    part(g, new THREE.TorusGeometry(0.2, 0.04, 6, 16), trim, 0, 0.84, 0).rotation.x = Math.PI / 2; // collar ring
    // a person's head inside the clear helmet: skin, hair, eyes, rosy cheeks and a smile
    const HY = 1.02;
    part(g, new THREE.SphereGeometry(0.215, 18, 14), tone(skin), 0, HY, 0);
    const hairCap = part(g, new THREE.SphereGeometry(0.228, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), tone(hair), 0, HY + 0.012, -0.012); hairCap.rotation.x = -0.38;
    for (const sx of [-0.075, 0.075]) {
      const eye = part(g, new THREE.SphereGeometry(0.03, 10, 8), dark, sx, HY + 0.01, 0.198); eye.scale.set(1, 1.3, 0.5);
      const cheek = part(g, new THREE.SphereGeometry(0.035, 8, 6), blush, sx * 1.65, HY - 0.055, 0.178); cheek.scale.set(1, 0.7, 0.4);
    }
    const smile = part(g, new THREE.TorusGeometry(0.045, 0.011, 5, 12, Math.PI), dark, 0, HY - 0.06, 0.2); smile.rotation.z = Math.PI; // arc opens upward = a smile
    const dome = part(g, new THREE.SphereGeometry(0.31, 20, 14), bubble, 0, HY, 0); dome.castShadow = false; dome.renderOrder = 3;
    g.position.set(x, 0, z); g.rotation.y = facing;
    island.add(g);
    block(x, z, 0.4);
    return g;
  }
  astronaut(...AIRLOCK.greet, AIRLOCK.angle, { wave: true, skin: 0xf2c9a0, hair: 0x5a3a22 }); // waving just outside the airlock
  astronaut(8.0, 5.6, 2.2, { skin: 0x9c6a48, hair: 0x231a16 });                // checking the greenhouse
  astronaut(-8.6, 3.0, -2.4, { skin: 0xe9b890, hair: 0xd8a23a });              // by the storage tank
}
