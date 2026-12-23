# World Orogen Evolution

This directory contains the browser runtime of [World Orogen](https://github.com/raguilar011095/planet_heightmap_generation/tree/ed466f9db71292e912d8d0160e689a67a994f2d9), revision `ed466f9db71292e912d8d0160e689a67a994f2d9`, copyright © 2026 Robert Aguilar. The upstream source remains under GPL v3. See [COPYRIGHT](COPYRIGHT) and [LICENSE](LICENSE). The fonts in `assets/fonts` carry their own [SIL Open Font License](assets/fonts/OFL.txt).

## Offline runtime

The installed subset consists of `evolution.html`, its three stylesheets, local fonts, icons, and the JavaScript modules and workers reachable from the scripts in that page. It excludes the upstream labs and the separate Import and Generate tools. The unbundled source is served from the same origin as Historia. Use an HTTP server with ES modules, import maps, WebGL and compression streams.

Historia Extera changed the HTML on 2026-12-23 to point studio links to Orogen and resolve dependencies locally. The browser and workers use the following files from the published npm packages.

- `three@0.160.0` — `build/three.module.js` and `examples/jsm/controls/OrbitControls.js`, [MIT](vendor/three/LICENSE).
- `delaunator@5.0.1` — `index.js`, [ISC](vendor/delaunator/LICENSE). Its one import now points to the relative path below so that module workers need no import map.
- `robust-predicates@3.0.3` — `esm/orient2d.js` and `esm/util.js`, [Unlicense](vendor/robust-predicates/LICENSE).

Any upstream update should include the workers, their transitive imports, and the planet reader and migrations. Keep the existing file version checks. Verify the exported maps and the original saved planet in the new version before changing the pin.
