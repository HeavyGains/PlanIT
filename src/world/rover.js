// The cargo rover: one chunky rounded van body, six big wheels, crates on the roof. It drives a loop.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { island } from './island.js';
import { amberGlow, cargo, cargoPale } from './materials.js';
import { ROAD_SAMPLES, ROAD } from './layout.js';
import { block } from '../grid.js';

// The road is reserved: nothing gets built on it, so the rover never drives through a building.
ROAD_SAMPLES.forEach((p, i) => { if (i % 2 === 0) block(p.x, p.z, ROAD.halfWidth - 0.15, 'road'); });

export const rover = new THREE.Group();
export const wheels = [];
export const roverParts = {};
{
  const hull = new THREE.MeshStandardMaterial({ color: 0xb4b8e2, roughness: 0.55, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x4a4a66, roughness: 0.8 });
  const cyanGlass = new THREE.MeshStandardMaterial({ color: 0x66d8f5, emissive: 0x25b4e8, emissiveIntensity: 0.9, roughness: 0.15 });
  const orangeGlass = new THREE.MeshStandardMaterial({ color: 0xffa040, emissive: 0xff7a18, emissiveIntensity: 1.2, roughness: 0.3 });
  const redGlow = new THREE.MeshStandardMaterial({ color: 0xff5a4a, emissive: 0xff2a1a, emissiveIntensity: 1.6 });
  const crateMat = cargo; // hard cargo cases on the roof rack
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x3f4158, roughness: 0.9 });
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
  const c2 = add(new RoundedBoxGeometry(0.56, 0.32, 0.74, 2, 0.04), cargoPale, -0.1, ROOF + 0.26, 0.02);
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
    const cap = new THREE.Mesh(capGeo, dark); cap.rotation.x = Math.PI / 2; w.add(cap);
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
