// Shared parts for the utility bots (hauler, builder): a tracked body in the buddy's style, and the
// driving logic that follows a path. Each bot adds its own tool on top (a cargo basket, a building arm).
//
// These models are built from simple shapes as stand-ins until generated models replace them.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const botMats = {
  shell: new THREE.MeshStandardMaterial({ color: 0xf1ece0, roughness: 0.6 }),
  // a little self-colour so warm lamplight can't turn the orange wood-brown
  trim: new THREE.MeshStandardMaterial({ color: 0xff8a2a, roughness: 0.5, emissive: 0xb8480a, emissiveIntensity: 0.45 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x4a4d68, roughness: 0.7, metalness: 0.3, side: THREE.DoubleSide }),
  screen: new THREE.MeshStandardMaterial({ color: 0x141a2c, roughness: 0.25 }),
  cyan: new THREE.MeshStandardMaterial({ color: 0x7fe8ff, emissive: 0x3fd8ff, emissiveIntensity: 1.7 }),
};

// Builds the tracked body. `accent` is the trim material (each kind of bot has its own colour).
// Returns { group, body, add, beacon, roll(distance) }.
export function makeTrackedBot({ accent = botMats.trim } = {}) {
  const { shell, dark, screen, cyan } = botMats;
  const group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  // chassis: a low, wide, rounded shell (front is +z)
  add(new RoundedBoxGeometry(0.86, 0.34, 1.26, 4, 0.14), shell, 0, 0.5, 0);
  add(new RoundedBoxGeometry(0.72, 0.09, 1.2, 2, 0.04), dark, 0, 0.3, 0);                       // underbody between the tracks
  // head: a rounded cab at the front with a dark screen face and two friendly eyes
  add(new RoundedBoxGeometry(0.7, 0.42, 0.46, 4, 0.16), shell, 0, 0.8, 0.36);
  add(new RoundedBoxGeometry(0.54, 0.26, 0.06, 3, 0.03), screen, 0, 0.82, 0.585);
  for (const sx of [-0.13, 0.13]) { const eye = add(new THREE.SphereGeometry(0.066, 14, 10), cyan, sx, 0.83, 0.6); eye.scale.z = 0.35; }
  add(new THREE.BoxGeometry(0.16, 0.035, 0.02), cyan, 0, 0.71, 0.62);                            // little mouth light
  for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 14), accent, sx * 0.37, 0.82, 0.36).rotation.z = Math.PI / 2; // ear caps
  // a short mast with a status light
  add(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 6), dark, 0.26, 1.16, 0.3);
  const beacon = add(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshStandardMaterial({ color: 0x7dffb0, emissive: 0x35e88a, emissiveIntensity: 1.5 }), 0.26, 1.35, 0.3);

  // two tank tracks: a ridged belt looped round three wheels on each side. The belt's ridges roll when it drives.
  const L = 0.86, RAD = 0.19, WIDTH = 0.22, STEP = 0.11; // straight length, wheel-loop radius, belt width, ridge spacing
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 16;
  const cx = cv.getContext('2d');
  cx.fillStyle = '#3a3d55'; cx.fillRect(0, 0, 64, 16);
  cx.fillStyle = '#5b5f80'; cx.fillRect(0, 0, 26, 16);
  cx.fillStyle = '#23263a'; cx.fillRect(26, 0, 6, 16);
  const treadTex = new THREE.CanvasTexture(cv); treadTex.colorSpace = THREE.SRGBColorSpace;
  treadTex.wrapS = treadTex.wrapT = THREE.RepeatWrapping;
  const beltMat = new THREE.MeshStandardMaterial({ map: treadTex, roughness: 0.9, side: THREE.DoubleSide });
  // belt outline (side view: z forward, y up), a stadium shape walked once around
  const outline = [], ARC = 10;
  for (let i = 0; i <= ARC; i++) { const a = -Math.PI / 2 + i / ARC * Math.PI; outline.push([L / 2 + Math.cos(a) * RAD, RAD + Math.sin(a) * RAD]); }
  for (let i = 0; i <= ARC; i++) { const a = Math.PI / 2 + i / ARC * Math.PI; outline.push([-L / 2 + Math.cos(a) * RAD, RAD + Math.sin(a) * RAD]); }
  outline.push(outline[0]);
  const pos = [], uv = [], idx = [];
  let run = 0;
  outline.forEach(([z, y], i) => {
    if (i) run += Math.hypot(z - outline[i - 1][0], y - outline[i - 1][1]);
    pos.push(-WIDTH / 2, y, z, WIDTH / 2, y, z); uv.push(run / STEP, 0, run / STEP, 1);
    if (i) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  });
  const beltGeo = new THREE.BufferGeometry();
  beltGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  beltGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  beltGeo.setIndex(idx); beltGeo.computeVertexNormals();
  // flat side plate that fills the loop, so you can't see through the track
  const plate = new THREE.Shape(); outline.forEach(([z, y], i) => (i ? plate.lineTo(z, y) : plate.moveTo(z, y)));
  const plateGeo = new THREE.ShapeGeometry(plate); plateGeo.rotateY(-Math.PI / 2);
  const wheels = [];
  for (const sx of [-1, 1]) {
    const track = new THREE.Group(); track.position.set(sx * 0.46, 0, 0); group.add(track);
    const belt = new THREE.Mesh(beltGeo, beltMat); belt.castShadow = true; track.add(belt);
    for (const px of [-WIDTH / 2 + 0.01, WIDTH / 2 - 0.01]) { const side = new THREE.Mesh(plateGeo, dark); side.position.x = px; track.add(side); }
    for (const z of [L / 2, 0, -L / 2]) { // three wheels show on the outer face: cream hub, coloured cap
      const wheel = new THREE.Group(); wheel.position.set(sx * (WIDTH / 2 + 0.012), RAD, z); track.add(wheel);
      add(new THREE.CylinderGeometry(RAD * 0.78, RAD * 0.78, 0.03, 18), shell, 0, 0, 0, wheel).rotation.z = Math.PI / 2;
      add(new THREE.CylinderGeometry(RAD * 0.34, RAD * 0.34, 0.05, 12), accent, 0, 0, 0, wheel).rotation.z = Math.PI / 2;
      add(new THREE.BoxGeometry(0.035, RAD * 1.3, 0.035), dark, sx * 0.012, 0, 0, wheel);    // a spoke, so you can see the wheel turn
      wheels.push(wheel);
    }
    add(new RoundedBoxGeometry(0.1, 0.07, L + 0.3, 2, 0.03), accent, 0, 2 * RAD + 0.04, 0, track); // mudguard over the track
  }
  // roll the tracks as if the bot had driven `distance` metres
  const roll = distance => { treadTex.offset.x -= distance / STEP; for (const w of wheels) w.rotation.x += distance / RAD; };
  return { group, body, add, beacon, roll };
}

// Driving along a path of { x, z } points. Returns { follow(path), step(dt) -> true when arrived, turnToward }.
export function makeDriver(group, speed, roll) {
  let path = [], seg = 0;
  const turnToward = (angle, dt, rate = 4) => {
    const diff = Math.atan2(Math.sin(angle - group.rotation.y), Math.cos(angle - group.rotation.y));
    group.rotation.y += diff * Math.min(1, dt * rate);
  };
  return {
    turnToward,
    follow(p) { path = p; seg = 0; },
    step(dt) {
      let left = speed * dt;
      while (left > 0 && seg < path.length) {
        const p = path[seg], dx = p.x - group.position.x, dz = p.z - group.position.z, d = Math.hypot(dx, dz);
        if (d <= left) { group.position.x = p.x; group.position.z = p.z; left -= d; seg++; continue; }
        group.position.x += dx / d * left; group.position.z += dz / d * left;
        turnToward(Math.atan2(dx, dz), dt, 7);
        left = 0;
      }
      roll && roll(speed * dt);
      return seg >= path.length;
    },
  };
}
