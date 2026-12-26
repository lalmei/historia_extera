# Design: the planet's own rivers, and its edges (O2 and O3)

Status: **coded, 2026-12-24.** What was measured and what changed on the way is in the decision log,
"The planet's own ore and rivers". Features O2 and O3 of the source features audit
(`source-features-audit.md`, branch `docs/source-features-audit`). Line numbers refer to `main` at `c6963b96`.
To be coded after the ore deposits (O1), which open the same path from the planet to the engine.

## 1. Goal

On a world made from a World Orogen planet, the rivers of the history are the rivers of the planet. Today Orogen computes them
with rain, evaporation, snow and lakes, then the engine ignores them and works out others from a reduced height map
(`src/HistoryEngine/Terrain/Hydrology.cs:110`).

Rivers decide a lot: where towns are founded, which ones are ports or stand at a meeting of rivers, trade by water, floods, clay, water mills, holy places and
the defence of a province.

Out of scope: worlds that do not come from a planet, lakes as a source of water, floods by season, and any change to how Orogen computes rivers.

## 2. Source, licence and credit

| Item | Fact |
|---|---|
| Source | World Orogen, already vendored in `viewer/public/orogen` (revision `ed466f9d`) |
| Author and licence | Copyright © 2026 Robert Aguilar, GPL v3 (`viewer/public/orogen/COPYRIGHT`, `LICENSE`) |
| Compatibility | GPL-3.0 and AGPL-3.0 code may be combined (section 13 of each) |
| What is copied | Nothing new. The river code already runs in the page. The engine receives numbers, not code |
| Credit | `NOTICE` already names Orogen. The change to `historia.js` is added to the list in the Orogen `README.md` |

## 3. What the planet provides

`hydrology` (`v2/js/finish/finish-hydro.js:135`) returns the rivers as lines. Each point has a latitude, a longitude, a discharge in m³/s and a regime:
steady, with floods, seasonal, or dry most of the year. A river is traced from 8 m³/s (`finish-config.js:128`). They reach the page as `fin.rivers`
(`v2/js/evolution/evolution-main.js:674`) and are saved with the planet (`v2/js/save/planet-file.js:20`).

The page gives Historia four planes of 1024 × 512: height, temperature, rainfall and lakes (`historia.js:14-48`). Rivers are not among them.

## 4. What was measured

Two planets with the settings of the New World page. The engine itself was run on each, then its rivers were compared with the planet's own
on the engine's 64-unit grid.

| Planet seed | World size | Engine river cells | On one of the planet's main rivers | By chance | Ten wettest river cells found |
|---|---|---|---|---|---|
| 42 | 4,096 | 60 | 2% | 4% | 0 of 10 |
| 199485411 | 4,096 | 67 | 19% | 4% | 1 of 10 |
| 42 | 8,192 | 234 | 21% | 4% | 5 of 10 |
| 199485411 | 8,192 | 256 | 22% | 4% | 6 of 10 |

"Main rivers" are the planet's wettest cells, as many as the engine marked.

### 4.1 Why: the engine's rivers are at the poles

| Planet seed | World size | Engine river cells beyond a polar circle | Colder than 0 °C on average |
|---|---|---|---|
| 42 | 4,096 | 59 of 60 | 59 |
| 199485411 | 4,096 | 62 of 67 | 62 |
| 42 | 8,192 | 111 of 234 | 120 |
| 199485411 | 8,192 | 203 of 256 | 220 |

The engine counts how many cells drain to each place, and keeps the top 4% (`Hydrology.cs:43, 368`). On a flat map of a globe, the poles are stretched
over the whole width, so polar land gets far more cells than its true area. Rain does not count either. The result, at the
default size of 4,096, is a frozen shore full of rivers and almost none where people live.

### 4.2 Would a simpler correction do?

The engine's method was replayed outside the engine, with the same result cell for cell, then weighted differently. Share of river cells on a main
river of the planet:

| Weight of each cell | 42, 4,096 | 199485411, 4,096 | 42, 8,192 | 199485411, 8,192 |
|---|---|---|---|---|
| None, as today | 2% | 19% | 21% | 22% |
| Rain | 13% | 39% | 28% | 39% |
| Rain and true area | 18% | 35% | 28% | 41% |
| Rain less evaporation, and true area | 21% | 41% | 31% | 43% |

Better, but still wrong more often than right. The reduced height map no longer holds the valleys. The rivers have to be handed over.

## 5. Validated design

### 5.1 The river lines are handed over

A new optional field `rivers` joins the terrain manifest. It names a small file of **lines**: each river stretch as a list of points in the direction of the water,
with the position on the map and the **relative width** at each point. That width is the square root of the discharge over the
largest discharge of the planet. All values are whole numbers from 0 to 65,535.

- A river's width grows about as the square root of its discharge, so the file also makes sense for other generators.
- The engine gets the strength back with one multiplication, without any logarithm that could differ between machines.
- Stretches that are **dry most of the year** are left out. Seasonal ones are kept.
- The two planets hold 27,000 and 36,000 points, a few hundred kilobytes.

### 5.2 Why lines and not an image

`DESIGN.md:628` speaks of a flow layer, and the first version of this document proposed an image like the other planes. Drawing the result showed a fault. An image does not
say where the water goes, so each cell must guess its next cell. A winding river touches cells on both sides, and each of them becomes a small
false branch.

| Planet seed, world 4,096 | Meetings of two main rivers on the planet | Found from an image |
|---|---|---|
| 42 | 0 | 16 |
| 199485411 | 4 | 12 |

This is not only a matter of looks: a meeting of rivers attracts towns (`World/SiteSelection.cs:247`) and gives them their trade
(`Systems/SpecializationSystem.cs:435`).

### 5.3 How the engine reads the lines

When the file is there, `Hydrology.Build` keeps its grid and replaces three steps:

| Step | Today | With the lines |
|---|---|---|
| Amount of water in a cell | Number of cells that drain into it | The widest river that passes through it |
| Which cells are rivers | The top 4% of the land | The same 4%. Never a cell without a river |
| Where the water goes next | Steepest slope | The next cell along the line of its widest river. Nowhere if the river ends in a desert or a lake |

A meeting of rivers is a cell where two lines above the same width really join. River mouths and distances to water are computed as today. Keeping 4%
keeps rivers as common as the rules for towns and trade expect.

### 5.4 How rivers are drawn

The world file already stores rivers as a list of short pieces: two ends and a strength (`WorldExport.cs:459`). Three ways to fill it, drawn
from the real data of both planets:

| | Straight, from cell to cell | True course | Cell to cell, rounded in the viewer |
|---|---|---|---|
| Look | Stiff, at 45 or 90 degrees | Natural bends | Softer, still off the true course |
| Distance from the true course | 11 to 12 units for half of the points, up to about 20 for nine in ten | None | About the same as straight |
| Pieces in a 4,096 world | About 60 | 460 to 500 | About 60 |
| Pieces in an 8,192 world | About 250 | About 940 | About 250 |
| World file format | Unchanged | **Unchanged**, more pieces in the same list | Unchanged |
| Work | None | Small | Small, viewer only |
| Procedural worlds | As today | As today | Would change too |

In all three, towns are placed by the same 64-unit grid. With the true course, a town "on the river" can stand up to about one cell away from the drawn line, as it already can today.

### 5.5 O3: the ocean mask is already there

The audit planned an ocean mask, because `DESIGN.md:628` asks for one. Reading the bridge shows that planets do not need it: `surfaceOf` already forces
every ocean pixel below zero and every other pixel to zero or above (`historia.js:33`). The engine reads the sea from that sign.
Near coasts, 1% of the grid cells differ because heights are blended between pixels. A mask would not change where history happens.

It would only help a map from another generator with dry land below sea level. None is used here.

### 5.6 O3: the east-west wrap

A planet is round, and the New World page already switches the wrap on for it (`viewer/src/app/views/NewWorld.tsx:47`). But nothing in the terrain says
so, and a flat map is accepted with the wrap on: the terrain trial produced trade routes across an edge that did not exist (`docs/dev/decision-log.md`, "No topology").

- The manifest gains an optional `eastWestPeriodic`. The bridge writes `true` for planets.
- Declared `false` and wrap requested: the engine refuses, with a clear message.
- Declared `true`: the loader compares the two edges. It refuses if the mean height step across them is more than three times the mean step between neighbouring columns.
  On the two planets it is 138 m against 143 m, and 91 m against 170 m. Two unrelated columns give about 3,000 m.
- Declared `true` and wrap not requested: allowed, since the page offers that choice.
- Not declared: as today.

## 6. Changes by file

| Where | Change |
|---|---|
| `viewer/public/orogen/historia.js` | `surfaceOf` adds `rivers`, taken from `fin.rivers`. Absent when the planet has none |
| `viewer/src/app/evolution/terrain.ts`, `planet.ts` | Optional block of lines in the upload, after the ore plane, with its length announced by the request |
| `viewer/dev/world-generator.mjs`, `orogen-terrain.mjs` | Check and read the block, with a size limit, write the river file, name it and the wrap in `terrain.json` |
| `Terrain/RasterTerrainSampler.cs` | `Rivers` and `EastWestPeriodic` in the manifest, edge check, flag `Rivers` declared for the first time |
| `Terrain/ITerrainSampler.cs`, `CountingTerrainSampler.cs`, `TerrainAtlas.cs` | One new question with a default answer of "not measured": the river lines |
| `Terrain/Hydrology.cs` | The three steps of 5.3, and the pieces of 5.4 |
| `Terrain/TerrainRasterBake.cs` | Decides what a baked copy of such a world contains. It must reload as itself |
| `World/WorldBuilder.cs`, `HistoryEngine.Cli/Program.cs` | Refusal of 5.6 |
| `docs/guide/cli.md`, `docs/dev/architecture.md`, `docs/dev/decision-log.md`, `DESIGN.md`, Orogen `README.md` | Description. The three wishes of `DESIGN.md:628` are updated |

The engine's rule against direct terrain sampling stays: the lines are read through `TerrainAtlas` only. The macOS app is not built or tested here.

## 7. Determinism and compatibility

| World | Effect |
|---|---|
| Procedural world | None. The export is byte-identical, and the golden test must pass **without being regenerated** |
| Raster world without the new fields | None, same digest |
| Saved world, already generated | None. It is a finished file |
| New planet world | New history, with a new terrain digest. Same planet and settings give the same file every time |
| Planet saved without river data | As today |

The export gains no field, so `schemaVersion` stays at 69. If this ships together with O1, planet worlds change once instead of twice.

## 8. Viewer and languages

No new screen. The world's technical page lists "Rivers" among the measured fields, which reads "Rivières" in French
since `feature/fr-completion` (`e467029`). Two new messages can reach the New World page if a planet is refused:

| English | French |
|---|---|
| This terrain is declared flat and cannot wrap from east to west. | Ce terrain est déclaré plat et ne peut pas se refermer d'est en ouest. |
| The east and west edges of this terrain do not meet. | Les bords est et ouest de ce terrain ne se rejoignent pas. |

## 9. How the figures were obtained

A script outside the repository ran the vendored history and detailing code under Node.js 24.20.0, then wrote the same four planes as the bridge.
`historia-extera` was run on them for three years with the wrap on, and its exported rivers were compared with `fin.rivers`. Settings: 40,000 simulation cells, 160,000 terrain cells, 1,200 million
years, 30% continents. Each planet took about 13 minutes, two at a time.

**Not measured**: the effect on towns, trade and wars over centuries. That needs the feature itself.

## 10. Tests

Targeted only:

- Engine: a small hand-made file with a river, a meeting of two, a mouth and a river that ends inland. Exact cells, links and mouths are checked.
- A winding river gives **no** false branch and no false meeting.
- Never a river cell without a river in the file, and never one in the sea.
- A raster set without the file gives the same digest and the same rivers as before. The golden test is unchanged.
- Wrap: declared flat and refused, edges that do not meet, a river that crosses the edge.
- Baking a world and loading it again gives the same rivers.
- Bridge: upload with and without each optional plane, wrong size, planet without rivers (`orogenTerrain.test.ts`, `tools/orogen/runtime.test.mjs`).
- Three planet seeds over 300 years, before and after: number of towns, share beside a river, river ports, wars. The figures go to the decision log.

## 11. Browser checklist

1. Make a planet world. Compare the main rivers on the planet page and on the history map.
2. No crowd of rivers along the frozen edges.
3. Several towns are said to stand on a river or at a river mouth, and the map agrees.
4. Open a planet world made before this change. It still looks the same.
5. Reopen a saved planet and run a new history from it.

## 12. Upstream readiness

This is the feature closest to upstream's own plans (`DESIGN.md:628-630`). Two branches from `main`, after O1:
`feature/terrain-topology` for the wrap (**S**), then `feature/planet-rivers` (**M**). Upstream may be working on the same ground, so its
branches and issues are checked before coding. Nothing is pushed or proposed without an explicit request.

## 13. Decisions

| Question | Choice, 2026-12-24 |
|---|---|
| Where do the rivers come from? | From the planet |
| How many rivers? | As many as today, the wettest 4% of the land |
| Ocean mask? | Left out, since planets do not need it |
| How are rivers drawn on the history map? | Along the planet's true course, see 5.4 |
