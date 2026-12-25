# Viewer internals

The viewer is an Astro 7 shell containing a React 19 application and Tailwind 4 styles. It
loads one versioned export, derives lookup and replay structures in memory, and renders
hash-routed pages. The engine and viewer share no executable code.

## Loading

`viewer/src/app/store.ts` fetches the selected JSON, checks it through `compat.ts`, and builds
the `World` consumed by views. The store creates maps by typed id, event lookups, the
historical `Timeline`, and other derived structures once per load.

The body is never read with `response.json()`. `jsonSections.ts` reads the export as it
arrives: it tracks only the top-level object, finds where each top-level value and each
element of a top-level array ends, and passes those complete stretches to `JSON.parse`. The
raw body and its decoded text are never held whole, so peak memory is the parsed export plus
one network chunk. On a 260 MB world, peak RSS drops from about 1.3 GB to about 540 MB. The
parsed export is still fully resident: steady heap stays about 1.3 times the file size,
because every view can reach every figure and event. The reader skips the `indices` section
of exports up to schema 56 without decoding it. It checks `schemaVersion`, the first key, as
soon as it arrives, so a file outside the readable range is refused before the rest
downloads. `node dev/measure-load.mjs <world.json>…` measures parse time, peak and steady
memory through the real loader.

The loader also counts bytes as they arrive and stops once a world exceeds what the heap can
hold: half of `performance.memory.jsHeapSizeLimit` where the browser reports it, otherwise
1 GiB. If `Content-Length` already exceeds that limit, the file is refused before it is read.
A file that is not a JSON object, ends early, or breaks inside a record fails with a
`WorldLoadError` naming the section and byte offset. The page then explains what went wrong
instead of crashing the tab.

The world URL comes from the `world` query parameter or falls back to the default export.
Keep it before the hash:

```text
/?world=worlds/example.json#/fig:1204
```

Hash routes identify overview, map, timeline, cosmology, entity lists, and individual entity
pages. Typed ids map directly to routes such as `#/civ:3`, `#/fig:1204`, and `#/set:17`.

Remote export URLs are ordinary browser fetches and need appropriate CORS headers.

## Compatibility

`viewer/src/app/types.ts` mirrors the current C# export by hand, and its `SCHEMA_VERSION`
must match `WorldExport.CurrentSchemaVersion`. `compat.ts` accepts schemas from
`MIN_SCHEMA_VERSION` (28) up to the current version, and fills in missing containers for older
files. It never fabricates missing scalar facts.

`compat.test.ts` loads checksum-pinned historical exports from `viewer/test-fixtures/compat/`
through the real loader, narration, replay, and biography derivations. Raising
the minimum readable schema is a test-coverage decision, not an inference that every
intermediate shape probably works.

When the engine adds a field, update:

- `WorldExport.cs` and `WorldExporter.cs`;
- `types.ts`;
- the schema constant and `ADDED_IN` description;
- compatibility normalization if an older file lacks a new container;
- views, tests, and the export reference.

## Historical replay

The export stores final entity state plus the event ledger. `timeline.ts` converts relevant
events into “from this year onward” spans for region ownership, settlement tier, capital,
ruler, and settlement faith. Binary search answers state at a selected year.

This avoids storing one snapshot per entity per year. It also means a new historically
changing field needs an event that fully describes each transition. Adding only a final-state
property will make past years wrong even if the final page looks correct.

`TerritoryTests` in the engine compare event replay with the exported final map. Viewer tests
cover the TypeScript reconstruction and compatibility path.

Figure pages have a separate historical-knowledge layer in `biography.ts`. It filters
relationships, memories, outcomes, and plot visibility through the selected year. The life
arc remains retrospective because it is the year navigation control; its caption states that
exception.

## Maps and rendering

The map consumes the exported raster and vector rivers, then overlays event-replayed
territory and dated entities. East/west-periodic metadata controls seam-aware lines and
geometry. Logical trade routes and physical road polylines remain separate layers.

`MapPage.tsx` holds the map's four eras. `?era=` in the hash picks one, and each mounts when first
opened and stays mounted, except the birth, which `FormationStory` tells from its start every time.
`birthOf` reads it from the export, so it needs no planet file, and an export without `formation` has no
such era. `WorldMap.tsx` is the history. `SavedPlanet.tsx` opens the planet file in one
Orogen iframe and gives its terrain to `Prehistory.tsx`. `companionName` decides whether a world has a
planet at all. `Evolution.tsx` is the full-screen view for making a world, and hands the finished history
to Reading.

The story's supercontinent comes from `public/orogen/historia-start.js`, a worker that rebuilds the plates'
first moment from the seed and `PLATE_START`, the settings `evolutionURL` uses too. It takes about three
seconds and needs no planet file. `landsOf` cuts that map into seven pieces, and each carries its part of it
from where it rises to where it belongs. A world made on quick terrain shows the land its seed would start from.
When the story lets go of a new planet, `faceLand` in `evolution-main.js` turns its globe to the same meridian,
which is also where reset returns to.

Every globe is steered by `public/orogen/historia-globe.js`, in the planet page and in
`historia-map.html`, which draws the other eras. `SharedGlobe` in `globeSession.tsx` keeps one camera
and one globe or flat map choice for the eras inside it. `MapStage.tsx` is the space they are drawn in.
Overlays count in hundredths of the stage's shorter side, from its top left corner.

The planet page always turns its globe, unless the system asks for reduced motion, and always shows it in
the world's own sky. `systemSky.ts` takes the stars from `nightSky.ts` and the star's colour and width from
`skyScene.ts`, and `PlanetFrame.tsx` hands them to the page's `sky()`. The other eras' globes have neither.

The globe's ground comes from `world.relief`. Exports without it have only the square samples, so
`useMapSurface.ts` reads the relief from the planet file instead.

The cosmology view consumes `world.cosmology`. Galaxy diagrams, system strips, bodies, and
the night-sky texture are presentation derived from exported parameters. `nightSky.ts`
renders an all-sky galactic map. It does not use `CelestialOrientation`, map location, or the
selected civic year.

The viewer should not infer facts the export did not state. Examples include physical
appearance for figures, a durable id for a disaster, local sky coordinates, and causes not
present in an event. A missing fact should produce a shorter description or a compatibility
notice.

## Development server

`viewer/dev/world-generator.mjs` is an Astro integration loaded only in development mode. It
adds:

- the `/new` page;
- endpoints for starting, continuing, polling, finishing early, and cancelling one CLI run at a
  time;
- `GET /api/worlds/birth?seed=`, which asks the CLI's `--birth` what world a seed makes, how it
  formed, its galaxy, and which star, orbits and moons it has;
- saved-world listing, header reads, streamed previews, and file management;
- no-store responses where an overwritten export would otherwise remain cached.

A run writes into a private `.run-*` directory and its files take their real names only once the
CLI has succeeded, so a failed or cancelled run leaves the library as it was. The server keeps a
bounded summary of the CLI's progress lines: the latest census, a few headlines, and a population
curve that halves its detail whenever it fills. `RunProgress.tsx` draws it for the generator, the
library and the Orogen screen. `LiveWorld.tsx` puts the reported towns on the globe. The ground
comes from `GET /api/worlds/runs/:id/land`, once per run, except on the Orogen screen, which
already holds the planet.

The generated page lives outside `viewer/src/pages`, so `astro build` excludes it and its
server endpoints. A static build can browse reachable exports but cannot generate or manage
local files.

Restart Astro after changing the integration module itself. Config reload can retain an
already-imported copy.

## Native macOS shell

`macos/HistoriaExteraApp` is a SwiftUI process supervisor around the same Astro development
server. `ViewerServer.swift` finds the runtime, uses local port 4321, starts Astro, waits for
health, and loads it in `WKWebView`. Requests bypass ordinary web caching so regenerated worlds
are visible.

The developer app built by `make macos-run` uses the checkout and installed Node/.NET tools.
The release package contains Node, a self-contained CLI, viewer source, and dependencies. At
first launch it copies the read-only bundled runtime to a versioned cache path without spaces;
worlds are kept separately in Application Support.

Closing the app stops the local server. Swift owns process lifetime only; all generation still
passes through the C# CLI and all history rendering stays in React.

## Adding a view or entity route

Start with the export contract, not the component. Confirm whether the page needs final state,
event replay, yearly series, or a new exported fact. Then:

1. add or verify the TypeScript type and id prefix;
2. add store lookup or replay derivation;
3. register the route and navigation entry;
4. render references through the shared entity-link path;
5. define older-schema behavior;
6. add focused tests and run TypeScript/Astro checks.

Keep engine facts out of viewer-only prose when they need to remain filterable, comparable, or
available to another consumer. Those belong in the export.
