# World Orogen Evolution

This directory contains the browser runtime of [World Orogen](https://github.com/raguilar011095/planet_heightmap_generation/tree/ed466f9db71292e912d8d0160e689a67a994f2d9), revision `ed466f9db71292e912d8d0160e689a67a994f2d9`, copyright © 2026 Robert Aguilar. The upstream source remains under GPL v3. See [COPYRIGHT](COPYRIGHT) and [LICENSE](LICENSE). The fonts in `assets/fonts` carry their own [SIL Open Font License](assets/fonts/OFL.txt).

## Offline runtime

The installed subset consists of `evolution.html`, its three stylesheets, local fonts, icons, and the JavaScript modules and workers reachable from the scripts in that page. It excludes the upstream labs and the separate Import and Generate tools. The unbundled source is served from the same origin as Historia. Use an HTTP server with ES modules, import maps, WebGL and compression streams.

Historia Extera changed the HTML on 2026-12-23 to point studio links to Orogen and resolve dependencies locally. The browser and workers use the following files from the published npm packages.

- `three@0.160.0` — `build/three.module.js` and `examples/jsm/controls/OrbitControls.js`, [MIT](vendor/three/LICENSE).
- `delaunator@5.0.1` — `index.js`, [ISC](vendor/delaunator/LICENSE). Its one import now points to the relative path below so that module workers need no import map.
- `robust-predicates@3.0.3` — `esm/orient2d.js` and `esm/util.js`, [Unlicense](vendor/robust-predicates/LICENSE).

Any upstream update should include the workers, their transitive imports, and the planet reader and migrations. Keep the existing file version checks. Verify the exported maps and the original saved planet in the new version before changing the pin.

## Historia integration

On 2026-12-23 Historia Extera adapted `evolution.html`, `js/support-check.js`, `v2/js/evolution/evolution-main.js` and `v2/js/view/projections.js`, and added `historia.js` and `historia.css`. The embedded page skips onboarding and world replacement. It still lets the user inspect any moment, then return to the detailed final moment for export.

On 2026-12-24 the embedded page also gained `drawn` and `hold()` in `evolution-main.js`, so that Historia can tell how the world formed while the first plates are simulated. The final moment's detail is now added while the plates play on, and its loading screen waits until they have been played.

On 2026-12-24 `historia.css` gave the embedded page the reader's colours, type and docked inspector by redefining Orogen's own design tokens, and `dockPanels()` in `historia.js` gathers its layer bar, legend and planet card into that inspector. On a phone the page keeps Orogen's bottom sheet. The upstream stylesheets are unchanged, so an update only needs the two calls in `mountHistoria()` kept.

The same day the view strip lost Auto-rotate and Stars. This page's globe always turns (`planet-view.js`) and is always in space (`enterSpace()` in `js/stage.js`), and `setSky()` in `globe-view.js`, `sky()` on the bridge, replaced the random stars with the world's own.

The same day Historia added `historia-globe.js`, which steers every globe in the reader, and rewrote `historia-map.html` and `historia-map.js` to give Prehistory and History this page's globe, grid and degree ring. `evolution-main.js` uses it and adds `globe` and `flat` to the bridge below. Visible uses of the upstream name were reworded in `evolution.html`, `js/support-check.js`, `v2/js/evolution/evolution-main.js`, `v2/js/save/migrations.js` and `v2/js/save/planet-file.js`, and "Map" became "Flat map" in `v2/js/view/layer-bar.js`. Keep the licence, copyright and source links in the panel.

On 2026-12-25 Historia added `historia-start.js`, a worker that returns the land the plates start from as a small height map, for the story of how the world formed. It repeats what `build()` in `evolution-main.js` does up to the first frame, with the same mesh seed and scene. An upstream update that changes either must change it too. The same day `faceLand()` in `evolution-main.js` made a new planet's globe open on the middle of its first land.

- Open `evolution.html?historia=1&seed=199485411&cont=30&len=1200&end=none&sim=40000&terrain=160000` in a same-origin iframe to build and play a tectonic history. The final detail pass uses 160,000 cells and a 2048 × 1024 raster on all devices.
- Read `iframe.contentWindow.historiaPlanet` on load. Its `ready` promise resolves after the final frame has all the required layers. Initialization errors that prevent creating the bridge set `window.historiaPlanetError`. Set `aria-hidden="true"` on the iframe to pause playback and drawing while exports continue.
- `ready` provides a smaller 1024 × 512 equirectangular surface for Historia, row-major from the northwest. It includes elevation in metres, annual temperature in °C, annual rainfall in mm and binary ocean and lake masks. Elevation is negative only at sea. Missing marine climate samples use 15 °C and 800 mm to keep sentinel values out of interpolation. These substitutions affect only the smaller surface.
- `save()` returns a native `.orogen` Blob with the original simulation frames, settings, mesh and detailed final planet. Open `evolution.html?historia=load`, call `load(blob)` once and await `ready` to read the saved layers without rerunning the simulation.
- The native export catalogue also includes a color map of plates and a 16-bit plate ID PNG. A zero pixel means no owner. Subtract one from each positive pixel to recover its simulation plate ID. Projection uses nearest-neighbor sampling to retain discrete IDs.

Run `node --test tools/orogen/runtime.test.mjs` from the repository root to check offline dependencies, surface sampling and plate projection. To exercise the full pipeline in a browser, save a detailed planet, reopen it and select all export rows at 1024 px. Verify the ZIP contains the plate pair, heightmaps, climate data, geology, crop layers and resource atlas.
