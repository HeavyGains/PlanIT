// Fog of discovery. A low mist lies over ground the buddy has not scanned yet, so you can see at a glance
// where you have explored. Scenery still shows through it; resource spots stay hidden until a scan finds them.
//
// How it works: a small picture (the "map") remembers which ground is explored. Two thin sheets of drifting
// mist float just above the snow and fade out wherever the map says "explored".
import * as THREE from 'three';
import { touchDevice } from '../core.js';
import { island } from '../world/island.js';
import { rim, BOUNDS, BASE } from '../world/layout.js';

const W = BOUNDS.x * 2, H = BOUNDS.z * 2;          // size of the mapped area in metres
const PX = 4;                                        // map pixels per metre
const toPx = (x, z) => [(x + BOUNDS.x) * PX, (z + BOUNDS.z) * PX];

// explored map: black = unexplored, white = explored
const mapCanvas = document.createElement('canvas'); mapCanvas.width = W * PX; mapCanvas.height = H * PX;
const mapCtx = mapCanvas.getContext('2d', { willReadFrequently: true });
mapCtx.fillStyle = '#000'; mapCtx.fillRect(0, 0, mapCanvas.width, mapCanvas.height);
const mapTex = new THREE.CanvasTexture(mapCanvas);
mapTex.minFilter = mapTex.magFilter = THREE.LinearFilter; mapTex.generateMipmaps = false;

// island outline: white inside the rim, so the mist stops at the island's edge
const shapeCanvas = document.createElement('canvas'); shapeCanvas.width = W * 2; shapeCanvas.height = H * 2;
{
  const c = shapeCanvas.getContext('2d');
  c.fillStyle = '#000'; c.fillRect(0, 0, shapeCanvas.width, shapeCanvas.height);
  c.fillStyle = '#fff'; c.beginPath();
  for (let i = 0; i <= 180; i++) { const p = rim(i / 180 * Math.PI * 2, 0.965); const x = (p.x + BOUNDS.x) * 2, y = (p.z + BOUNDS.z) * 2; i ? c.lineTo(x, y) : c.moveTo(x, y); }
  c.fill();
}
const shapeTex = new THREE.CanvasTexture(shapeCanvas);
shapeTex.minFilter = shapeTex.magFilter = THREE.LinearFilter; shapeTex.generateMipmaps = false;

const sheets = [];
function sheet(height, strength, drift) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uMap: { value: mapTex }, uShape: { value: shapeTex }, uTime: { value: 0 }, uStrength: { value: strength }, uDrift: { value: drift } },
    vertexShader: `varying vec2 vUv; varying vec2 vGround;
      void main(){ vUv = uv; vGround = position.xz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform sampler2D uMap; uniform sampler2D uShape; uniform float uTime; uniform float uStrength; uniform vec2 uDrift;
      varying vec2 vUv; varying vec2 vGround;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      void main(){
        float explored = texture2D(uMap, vUv).r;
        float inside = texture2D(uShape, vUv).r;
        vec2 p = vGround*0.11 + uDrift*uTime;
        float puff = 0.6*noise(p) + 0.4*noise(p*2.3 + 5.0);       // soft drifting billows
        float edge = explored + (puff - 0.5)*0.3;                 // the mist's own billows make the boundary wispy, not a clean line
        float a = inside*(1.0 - smoothstep(0.02, 0.98, edge))*(0.35 + 0.65*puff)*uStrength;
        vec3 col = mix(vec3(0.42, 0.52, 0.80), vec3(0.62, 0.72, 0.95), puff); // kept below white so the glow effect leaves it alone
        gl_FragColor = vec4(col, a);
      }`
  });
  const geo = new THREE.PlaneGeometry(W, H); geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  m.position.y = height; m.renderOrder = 8; m.frustumCulled = false;
  island.add(m); sheets.push(mat);
}
sheet(0.55, 0.5, new THREE.Vector2(0.035, 0.02));
if (!touchDevice) sheet(1.5, 0.26, new THREE.Vector2(-0.025, 0.03)); // a second, thinner layer gives depth; skipped on tablets for speed

// Mark a circle of ground as explored. `soft` is how wide the fading edge is (0..1 of the radius).
export function clearFog(x, z, radius, soft = 0.6) {
  const [px, py] = toPx(x, z), r = radius * PX;
  const g = mapCtx.createRadialGradient(px, py, r * (1 - soft), px, py, r);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  mapCtx.globalCompositeOperation = 'lighten'; // keep the brighter of old and new, so overlapping circles stay soft at the rim instead of adding up to a hard edge
  mapCtx.fillStyle = g; mapCtx.beginPath(); mapCtx.arc(px, py, r, 0, Math.PI * 2); mapCtx.fill();
  mapTex.needsUpdate = true;
}
// Has this ground point been explored?
export function isExplored(x, z) {
  const [px, py] = toPx(x, z);
  if (px < 0 || py < 0 || px >= mapCanvas.width || py >= mapCanvas.height) return false;
  return mapCtx.getImageData(Math.floor(px), Math.floor(py), 1, 1).data[0] > 128;
}
// For saving: the explored map as a small picture. For loading: draw it back at full size.
export function fogSnapshot() {
  const small = document.createElement('canvas'); small.width = mapCanvas.width / 2; small.height = mapCanvas.height / 2;
  small.getContext('2d').drawImage(mapCanvas, 0, 0, small.width, small.height);
  return small.toDataURL('image/png');
}
export function fogRestore(dataUrl) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      mapCtx.globalCompositeOperation = 'lighten'; // keep anything already cleared (such as the landing pad) as well as the saved map
      mapCtx.imageSmoothingEnabled = true;
      mapCtx.drawImage(img, 0, 0, mapCanvas.width, mapCanvas.height);
      mapTex.needsUpdate = true; resolve(true);
    };
    img.onerror = () => resolve(false);
    img.src = dataUrl;
  });
}
export function updateFog(t) { for (const m of sheets) m.uniforms.uTime.value = t; }

// The colony knows its own neighbourhood from the start.
clearFog(BASE.x + 5, BASE.z + 0.5, 25, 0.5);
