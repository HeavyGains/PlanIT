# PlanIT

A stylized low-poly 3D colony builder that runs in the browser. Built with Vite and Three.js.

## Run it

```
npm install
npm run dev
```

Then open http://localhost:5190.

## Layout

- `index.html` – page shell (title chip, buttons, canvas)
- `src/main.js` – starts everything: camera, buttons, animation loop
- `src/core.js` – renderer, scene, camera, seeded random numbers and noise
- `src/grid.js` – the hidden building grid (tiles are "open" or "taken")
- `src/world/layout.js` – island outline, waterfall spots, rover loop
- `src/world/island.js` – ice slabs, snow surface, rim boulders, hanging ice
- `src/world/water.js` – spring pools, streams and waterfalls
- `src/world/scenery.js` – spires, snow mounds, glow crystals
- `src/world/colony.js` – dome, tank, lamps, solar panels, greenhouse, ice cave
- `src/world/rover.js` – the cargo rover
- `src/world/sky.js`, `lights.js`, `ambient.js` – sky, lighting, floating shards and sparkles
- `src/world/materials.js` – shared materials, painted textures, per-face color variation
