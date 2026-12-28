# Viewer internals

The viewer is an Astro 7 shell containing a React 19 application and Tailwind 4 styles. It
loads one versioned export, derives lookup and replay structures in memory, and renders
hash-routed pages. The engine and viewer share no executable code.

## Loading

`viewer/src/app/store.ts` fetches the selected JSON, checks it through `compat.ts`, and builds
the `World` consumed by views. The store creates maps by typed id, event lookups, the
historical `Timeline`, and other derived structures once per load.

The body is never read with `response.json()`. `jsonSections.ts` reads the export as it arrives: it tracks only
the top-level object, finds where each top-level value and each element of a top-level array ends, and passes
those complete stretches to `JSON.parse`. The raw body and its decoded text are never held whole, so peak memory
is the parsed export plus one network chunk. On a 260 MB world, peak RSS drops from about 1.3 GB to about 540
MB. The parsed export is still fully resident, because every view can reach every figure and event, and steady
heap stays about 1.3 times the file size.

The reader skips the `indices` section of exports up to schema 56 without decoding it. It checks
`schemaVersion`, the first key, as soon as it arrives, so a file outside the readable range is refused before
the rest downloads. `node dev/measure-load.mjs <world.json>…` measures parse time, peak and steady memory
through the real loader.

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

`router.ts` parses the hash and `renderRoute` in `App.tsx` picks the page:

| Route | Page |
|---|---|
| `#/` | Overview |
| `#/map`, `#/timeline` | Both take `?year=` and `?episode=`; the map also `?era=birth`, `planet` or `prehistory` |
| `#/cosmology`, `#/formation`, `#/knowledge` | One page each; a claim is `#/knowledge/<figure>/<n>` |
| `#/civ`, `set`, `rte`, `dyn`, `fig`, `reg`, `cul`, `war`, `rel`, `hol`, `lib`, `art` | Entity lists |
| `#/civ:3`, `#/fig:1204`, `#/bat:7` | One entity. Typed ids are their own routes. Battles have no list |
| `#/plague`, `#/disaster` | Lists derived from events; one disaster is `#/disaster/<event>` or `#/fig:<n>/disaster/<event>` |
| `#/ruins`, `legends`, `nature`, `customs`, `papers`, `secrets`, `travel` | Pages of optional features; also `#/papers/<n>`, `#/secrets?part=`, `#/travel?from=&to=` |
| `#/authored`, `#/authored/<people>`, `#/authored/<a>/<b>` | Written history, one people, a tension sheet |
| `#/sheets`, `#/schedule` | Editors for peoples and for the schedule |
| `#/summary/<id>` | Summary sheet of a realm, a settlement or a figure |

`WorldNav.tsx` holds the index and leaves out the pages a world has no data for.

Remote export URLs are ordinary browser fetches and need appropriate CORS headers.

## Compatibility

`viewer/src/app/types.ts` mirrors the current C# export by hand, and its `SCHEMA_VERSION`
must match `WorldExport.CurrentSchemaVersion`. `compat.ts` accepts schemas from
`MIN_SCHEMA_VERSION` (28) up to the current version, and fills in missing containers for older
files. It never fabricates missing scalar facts.

`compat.test.ts` loads checksum-pinned historical exports from `viewer/test-fixtures/compat/` through the real
loader, narration, replay, and biography derivations. Set the minimum readable schema by what those fixtures
cover; do not infer that every intermediate shape probably works.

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

This avoids storing one snapshot per entity per year, but it means a new historically changing field needs an
event that fully describes each transition. Adding only a final-state property will make past years wrong even
if the final page looks correct.

`TerritoryTests` in the engine compare event replay with the exported final map. Viewer tests
cover the TypeScript reconstruction and compatibility path.

Figure pages have a separate historical-knowledge layer in `biography.ts`, which filters memories, outcomes, and
plot visibility through the selected year. Relationships are read through `bondAt`, which returns the state the
export kept for that year and nothing where it kept none; do not read a bond's own fields for a past year. The
life arc remains retrospective because it is the year navigation control, and its caption states that exception.

## War graph

`warGraph.ts` turns the war list into arrows from attacker to defender, and `components/WarGraph.tsx` draws them
in a circle of realms on the Wars page and on the page of any realm that faced at least two others. Only main
opponents are linked, because no battle is ever fought by an ally. Realms start in the order of the file and are
swapped while a swap removes a crossing. That order comes from the whole history, without a random draw, so
nobody moves when the year changes. The year slider, `components/YearScrubber.tsx`, is the one the world map
uses.

## Written history

`origins.ts` reads the export's `authored` section: where an entity or event comes from, which facts fall in
which era, and which wars came of an instruction. `views/Authored.tsx` draws it at `#/authored` and
`#/authored/<people>`, and `components/OriginBadge.tsx` holds the three labels. None of it appears in a world
without `authored`, where the question of origin has no meaning. An outcome sentence added to `Agenda.cs` also
needs its pattern in `origins.ts` and its French under `authoredOutcomes`.

`between.ts` gathers what passed between two realms, and `tensionSheet.ts` words it once for the page and
for the Markdown file. `adoption.ts` turns an event into the facts or the instruction that bring it about
again; its dates must stay the inverse of `HistoryLock.YearOf`. What is ticked is kept by the browser,
for each seed and configuration.

## Town plans

`town/` draws the plan of a settlement in three separate steps: `facts.ts` reads the chronicle, `layout.ts` lays
out everything the town ever had, and `state.ts` says what stands in a year. The layout is computed once for a
town, so nothing moves when the year changes. `houses.ts` places one house for five people and `countryside.ts`
the fields, woods and piers. `painted.ts` and `svg.ts` are the two looks, and `frame.ts` adds the names, the
compass and the scale, for the page or for a file. `walls.ts` holds the one rule for the years a town had walls,
which the map uses too. `town/watabou/` is a port of TownGeneratorOS and stays under GPL v3.

Both maps draw the towns themselves when they are wide enough on the screen. `onMap.ts` decides which ones and how wide,
and `TownsOnMap.tsx` draws them. Layouts are computed one at a time while the page is idle, and a town keeps its dot until
its plan is ready.

## Maps and rendering

The map consumes the exported raster and vector rivers, then overlays event-replayed
territory and dated entities. East/west-periodic metadata controls seam-aware lines and
geometry. Logical trade routes and physical road polylines remain separate layers.

`realmLabels.ts` names each realm on its largest connected part for the selected year. It depends only on
`timeline.ownersAt`, so a name moves only when land changes hands. Realm names take their places before town
names, larger realms first: centred on the land, else just above, else below, else left out. They may run over
the border, because most realms are small islands in unclaimed land. `mapLabels.ts` then keeps town names clear
of them. The flat map and the globe share both layouts.

`MapPage.tsx` holds the map's four eras. `?era=` in the hash picks one, and each mounts when first opened and
stays mounted, except the birth, which `FormationStory` tells from its start every time. `birthOf` reads the
birth from the export, so it needs no planet file, and an export without `formation` has no such era.
`SavedPlanet.tsx` opens the planet file in one Orogen iframe and gives its terrain to `Prehistory.tsx`;
`companionName` decides whether a world has a planet at all. `WorldMap.tsx` is the history. `Evolution.tsx` is
the full-screen view for making a world, and hands the finished history to Reading.

The story's supercontinent comes from `public/orogen/historia-start.js`, a worker that rebuilds the plates'
first moment from the seed and `PLATE_START`, the settings `evolutionURL` uses too. It takes about three
seconds and needs no planet file. `landsOf` cuts that map into seven pieces, and each carries its part of it
from where it rises to where it belongs. A world made on quick terrain shows the land its seed would start from.
When the story lets go of a new planet, `faceLand` in `evolution-main.js` turns its globe to the same meridian,
which is also where reset returns to.

`LifeTracker.tsx` tells life over the planet page, from `lifeStory` in `lifeStory.ts`. It reads the kind and the data of
the plate events that every planet file keeps, never their English text. The bridge gives it `plates`, `show`, `watch`
and `mark`. `plates` resolves when the plates are simulated or read, before the final moment has its detail.

Every globe is steered by `public/orogen/historia-globe.js`, in the planet page and in
`historia-map.html`, which draws the other eras. `SharedGlobe` in `globeSession.tsx` keeps one camera
and one globe or flat map choice for the eras inside it. `MapStage.tsx` is the space they are drawn in.
Overlays count in hundredths of the stage's shorter side, from its top left corner.

The planet page always turns its globe, unless the system asks for reduced motion, and always shows it in the
world's own sky. `systemSky.ts` takes the stars from `nightSky.ts` and the star's colour and width from
`skyScene.ts`, and `PlanetFrame.tsx` hands them to the page's `sky()`. The other eras' globes neither turn by
themselves nor have a sky.

The globe's ground comes from `world.relief`. Exports without it have only the square samples, so
`useMapSurface.ts` reads the relief from the planet file instead.

A relief has cells about forty kilometres wide, so the map draws finer ground than it was given.
`public/orogen/historia-ground.js` draws any window of the planet at any size, in workers: coasts that wander,
ranges with crests, hills, valleys along the rivers, and dunes. One noise on the globe serves every distance,
and each feature appears once a pixel is small enough for it. `historia-detail.js` paints the whole planet 4096
wide and what is seen from near as tiles, which the globe lays with Orogen's own patch and `flatGround.ts` draws
on the flat map. The first coarse picture stays on screen until the finer one is ready. All of this is drawing,
and nothing is read back into the chronicle.

The Biome terrain, the default of the maps, colours the ground by what grows there, with the palette and light of the
game map previews (`dev/export-game.mjs`). The engine's thirteen biomes are divided into the twenty countries of
those maps (`countries.ts`) by the climate usual around them and by the ground.

The 3D button opens `historia-land.html`, a second page for `GlobeViewport.tsx` with the same interface as the
globe's. `historia-land.js` builds the planet from square tiles, finer towards the reader, with the heights and
pictures the same workers dig. Borders, rivers and roads are painted on the tiles, and marks and names are
placed over them and hidden behind mountains. The camera turns about a place on the ground. Towns stand in it as
soon as they are 30 pixels wide, and are marks from farther away.

`TownsInRelief.tsx` chooses the towns in view and builds them one at a time while the page is idle, from the same layout
and state as their plans. `town/solid.ts` gives a plan its heights: walls, pitched roofs, ramparts, towers, gates, bridges
and trees. `townGround` in `town/painted.ts` draws the streets, fields and water under it. `historia-towns.js` puts both in
the scene, bends them with the planet and lights the windows at night. `historia-level.js` levels the ground
under every town that ever stands, at the height `town/groundAt.ts` finds, so the ground does not change with the year.
`mooring.ts` moves ports, by 95 km at most, onto the shore of the fine ground, on every map. `town/arrivals.ts` leads the
roads of the map to the nearest gate or street.

`early.ts` knows who lived on the land before the realms and beside them. A world made with early centuries has their
groups in `authored.origins.groups`. For any other world with origins it gives each inhabited place its groups, which
move about until a realm claims the ground, and finds where they met. `EarlyOnMap.tsx` draws them as patches of
colour and marks, and `CampsInRelief.tsx` as camps in 3D. `town/camp.ts` builds a camp, and `historia-camps.js` puts
each tent on the ground under it, so nothing is levelled.

The Satellite terrain, the default in 3D, shows the ground as from space. `historia-satellite.js` colours it in the same
workers, from the countries around a place, its inferred climate, its height, slope and rivers. The colours carry no
light: `historia-detail.js` adds the sun of the flat map and the globe. In 3D every terrain is painted without light, and
`historia-land.js` lights it with the slopes of each tile. `historia-sky.js` holds the sun for the chosen hour, the
shadows mountains cast, the air, and the clouds, which only the Satellite terrain has. The maps and the 3D view each
remember their own terrain.

### Keeping up on small computers

- `followCamera.ts` holds the camera the marks over a globe are drawn for. React draws hundreds of SVG marks slower than
  the globe turns, so they are drawn as often as the computer can bear, and in between their sheet follows with one CSS
  transform (`follow.ts`). A globe's `render()` must therefore give a `project` that stays as it was in that frame.
- `historia-quality.js` has the levels and lowers Automatic by the time between frames.
- `calm.ts` keeps heavy work back until the view rests. `planTown` plans towns in `town/layoutWorker.ts`.
- Shadows are cast again only once the view has gone 48 of their dots, or for new ground.
- Tiles drop their arrays once the graphics card has them. three.js must never need them again, hence the given
  `boundingSphere`.

Realms are held by squares of the world grid. `historia-borders.js` gives each square the shape its ground
suggests, once per world and in a worker, and `borders.ts` joins the lines of the selected year into realms. The
squares show only when the ground cannot be drawn, and pointing at the map finds the region by its shape. On the
globe, borders and rivers are a picture of their own, drawn again for the part in view when the globe comes to
rest. "Planet evolution" keeps the colours by height.

`ways.ts` finds the ways of a chronicle on its coarse raster, and the maps show those first. `historia-ways.js` then
looks for each again on the fine ground, once per world and in a worker, and the maps change over when it is done. A way
stays within 190 km of the line it had. Town gates and journeys still use the coarse line.

The cosmology view consumes `world.cosmology`. Galaxy diagrams, system strips, bodies, and the night-sky texture
are presentation derived from exported parameters. `nightSky.ts` renders an all-sky galactic map and does not
use `CelestialOrientation`, map location, or the selected civic year.

The viewer should not infer facts the export did not state, such as physical appearance for figures, a durable
id for a disaster, local sky coordinates, or causes not present in an event. A missing fact should produce a
shorter description or a compatibility notice.

## Coats of arms

Realms, houses and settlements bear arms, which the viewer draws and the engine knows nothing about. The page
says so beside the shield, since arms are the one thing shown that the chronicle does not hold.

- `heraldry/arms.ts` turns the facts into a plain description: outline, field, bands, figures, colours. What the
  facts leave open is rolled by `heraldry/random.ts` from the world's seed and the entity's id, never from a name or
  from the order of the pages. `armsOf(world, id)` works out all of a world's arms at the first call and keeps them.
- `heraldry/draw.ts` turns a description into SVG elements, and `heraldry/blazon.ts` into words in both languages.
  Neither reads the world, so a description written by hand draws just as well.
- `heraldry/shapes.ts` and `heraldry/charges.ts` hold the outlines and the figures. A figure needs an author and a
  licence, and its name in both language files.

A change to the rules, to a list or to the order of a list changes shields that readers know. Raise `ARMS_RULES` with
it and say so in the decision log.

## Development server

`viewer/dev/world-generator.mjs` is an Astro integration loaded only in development mode. It
adds:

- the `/new` page;
- endpoints for starting, continuing, polling, finishing early, and cancelling one CLI run at a
  time;
- `GET /api/worlds/birth?seed=`, which asks the CLI's `--birth` what world a seed makes, how it
  formed, its galaxy, and which star, orbits and moons it has;
- `GET /api/worlds/folders` and `GET /api/worlds/data`, which list folders and check one of the reader's own data;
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
local files. The one exception is a build made with `HISTORIA_APP=1`, for the Windows app: it
has the page, expects the app to answer the endpoints, and never contains `worlds/`.

Restart Astro after changing the integration module itself. Config reload can retain an
already-imported copy.

## Publishing one world

A static build can show a world to somebody who installs nothing, on any host that serves files:

```sh
cd viewer
HISTORIA_SITE_WORLD=world-s1-y300-c8-z4096-orogen.json.gz npm run build -- --base /my-site/ --outDir ../build/site
```

Put the world in `build/site/worlds/`, under the name given, with its `.orogen` planet beside it if it has one. It opens
by itself, and **Birth**, **Planet** and **Prehistory** read the planet file. The planet has the name of the world without
`-orogen.json.gz`. Where the host refuses files that large, cut it with `split -b 90m -a 1 --numeric-suffixes=1 world.orogen
world.orogen.` and put only the parts there. `HISTORIA_SITE_SOURCE` sets the address
of the source link at the bottom of the page. The license asks that it be the source of that very site.

## Native macOS shell

`macos/HistoriaExteraApp` is a SwiftUI process supervisor around the same Astro development
server. `ViewerServer.swift` finds the runtime, uses local port 4321, starts Astro, waits for
health, and loads it in `WKWebView`. Requests bypass ordinary web caching so regenerated worlds
are visible.

The developer app built by `make macos-run` uses the checkout and installed Node/.NET tools. The release package
contains Node, a self-contained CLI, viewer source, and dependencies. At first launch it copies the read-only
bundled runtime to a versioned cache path without spaces; worlds are kept separately in Application Support.

Closing the app stops the local server. Swift owns process lifetime only: all generation still passes through
the C# CLI, and all history rendering stays in React.

## Native Windows app

`src/HistoryEngine.Windows` is one program that starts in two ways. Opened normally it is a window: a short menu
above a WebView2 control. Started as `"Historia Extera.exe" --engine …` it is the command line engine, which is
how the window runs it.

`src/HistoryEngine.LocalServer` answers the pages. It is a C# counterpart of
`viewer/dev/world-generator.mjs` and `orogen-terrain.mjs`, so the app carries neither Node nor
Vite. **A change to an endpoint, a file name or a limit on one side has to be made on the
other.** Its tests run the real engine and state the shared rules:

```bash
dotnet test src/HistoryEngine.LocalServer.Tests
```

- The server listens on 127.0.0.1 only. Every request must carry a key made for that launch,
  in a cookie only the window has, and name that very address as its host. A web page open in a
  browser on the same computer can therefore neither read nor delete a world.
- It prefers one port, 47315, because the pages keep their language and quality by address.
- The engine and the WebView2 browser are separate processes in a job object. Windows ends them
  with the window, even when the window is killed. A browser left behind keeps the pages' folder,
  and the next launch waits up to ten seconds for it.
- `--force_high_performance_gpu` is passed to WebView2 unless the View menu says otherwise.
- The menu speaks the language chosen in the page.

These variables are for tests: `HISTORIA_DATA_DIR`, `HISTORIA_WORLD_DIR`, `HISTORIA_TRASH_DIR`,
`HISTORIA_VIEWER_DIR`, and `HISTORIA_OFFSCREEN=1`, which opens the window outside every screen.
Together with `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=…` they let a
script drive the real app without getting in anybody's way.

`tools/build_windows_release.ps1` makes the archive. It stops when a world, a log, or the path
of a folder of the building computer would be handed out, and warns when the source of the build
is not committed.

## Adding a view or entity route

Start with the export contract. Confirm whether the page needs final state, event replay, yearly series, or a
new exported fact. Then:

1. add or verify the TypeScript type and id prefix;
2. add store lookup or replay derivation;
3. register the route and navigation entry;
4. render references through the shared entity-link path;
5. define older-schema behavior;
6. add focused tests and run TypeScript/Astro checks.

Engine facts that need to remain filterable, comparable, or available to another consumer belong in the export,
not in viewer-only prose.
