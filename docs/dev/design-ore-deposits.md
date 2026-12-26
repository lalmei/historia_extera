# Design: the planet's own ore deposits (O1)

Status: **coded, 2026-12-24**, with the first choice of each question in section 13. What was measured and what
changed on the way is in the decision log, "The planet's own ore and rivers". Feature O1 of the source features audit
(`source-features-audit.md`, branch `docs/source-features-audit`). Line numbers refer to `main` at `c6963b96`.

## 1. Goal

On a world made from a World Orogen planet, mines stand where the planet has ore. Today the planet
knows its copper, tin, iron, gold, silver and lead, and the history never hears of them. The engine
reads ore from altitude instead: `SynthesiseGeology` turns 200 m to 2,200 m into 0 to 1
(`src/HistoryEngine/Terrain/RasterTerrainSampler.cs:383`), and anything above `OreThreshold = 0.35`
counts as ore (`src/HistoryEngine/Entities/SettlementSpecialization.cs:60`). In practice, ore is any
ground above 900 m.

Out of scope: worlds that do not come from Orogen, other generators' rasters, and any change to
Orogen's own page or to how it computes deposits.

## 2. Source, licence and credit

| Item | Fact |
|---|---|
| Source | World Orogen, already vendored in `viewer/public/orogen` (revision `ed466f9d`, see its `README.md`) |
| Author and licence | Copyright © 2026 Robert Aguilar, GPL v3 (`viewer/public/orogen/COPYRIGHT`, `LICENSE`) |
| Compatibility | GPL-3.0 and AGPL-3.0 code may be combined (section 13 of each licence). The Orogen part stays under GPL-3.0 |
| What is copied | Nothing new. The deposit code already runs in the vendored page. The engine receives numbers, not code |
| Credit | `NOTICE` already names Orogen. The local change to `historia.js` is added to the list in the Orogen `README.md` |

## 3. What the planet provides

- `depositFields` (`v2/js/geology/deposits.js:362`) computes the deposits when the final moment is
  detailed. They reach the page as `fin.raster.geology.deposits` (`v2/js/finish/finish.js:643`).
- The result is a sparse 0.25° grid: `cells` holds the grid indices and `data` holds one byte of
  richness per system or metal, 0 to 255 (`deposits.js:680`). The metal rows follow the system rows,
  in the order of `METALS` (`deposits.js:110`).
- Orogen calls richness 0.15 poor, 0.4 moderate and 0.7 rich
  (`v2/js/geology/geology-config.js:132`). The engine's 0.35 therefore sits just under "moderate".
- `deposits` can be `null` on a planet detailed before this data existed.

The page hands Historia four planes of 1024 × 512: height, temperature, rainfall and lakes
(`historia.js:14-48`, `viewer/src/app/evolution/planet.ts:49`, `viewer/dev/orogen-terrain.mjs:11`).
Deposits are not among them.

## 4. Two findings that change the audit's plan

The audit suggested filling the manifest's existing `geology` layer and rated the work S to M. Reading
every consumer and measuring on generated planets shows that this would fail twice.

### 4.1 `geology` means more than ore

| Reader | What it takes from geologic activity | Should follow ore? |
|---|---|---|
| `Systems/DisasterSystem.cs:164-171` | Eruptions and earthquakes | No |
| `World/Crafts.cs:533` | Building stone | No |
| `Systems/SpecializationSystem.cs:570` | Dramatic ground for shrines | No |
| `World/Crafts.cs:1096` | Inland brine springs, for salt | No, see question 3 |
| `World/Colonisation.cs:594-597` | Where a realm sends miners | **Yes** |
| `World/SiteSelection.cs:241, 286` | Where the camp stands, and whether it is a mine | **Yes** |
| `Systems/SpecializationSystem.cs:535-538` | Whether a town is known for mining | **Yes** |
| `World/Crafts.cs:1037` | Whether a town has its own metal | **Yes** |

Written into `geology`, a rich iron plain would erupt and shake, and a barren mountain would stop
yielding building stone.

### 4.2 The engine's lattice steps over most deposits

The simulation reads terrain on a lattice of one point per 256 units
(`Terrain/TerrainAtlas.cs:39`, `World/WorldConfig.cs:45`), and a region averages values interpolated
from it (`World/RegionGrid.cs:18, 89`). On a 4,096-unit planet world, 256 units are 22.5° of
longitude. Height and climate survive that. Ore districts, a few degrees wide at most, do not.

Measured on planets built by the vendored code under Node.js (section 9). A region "has ore" here when
a tenth of its land reaches 0.35.

| Planet seed | World size | Regions with ore | Of these, found by a plain layer |
|---|---|---|---|
| 42 | 4,096 | 89 | 12 |
| 199485411 | 4,096 | 132 | 0 |
| 42 | 8,192 | 354 | 39 |
| 199485411 | 8,192 | 456 | 49 |

So a plain layer would lose most of the ore and place the rest almost by chance.

## 5. Proposed design

### 5.1 A separate ore layer

A new optional field `ore` joins the terrain manifest, beside `geology`. Zero means none and one the
richest. It holds, for each pixel, the richest of six metals: **iron, copper, gold, silver, tin, lead
and zinc**. Left out: aluminium, nickel, platinum and chromium (no use in these histories), diamonds,
salt, and all fuels.

Disasters, stone and shrines keep reading `geology`, unchanged.

### 5.2 Regions read the raster itself

A region's ore is **the richness that at least a given share of its land reaches**. The mean is wrong
for this, since a rich district would vanish into barren surroundings. The maximum is wrong too: one
pixel would make a whole region ore country.

The raster is already in memory, so the reading covers every pixel of the region and costs no terrain
sample. It counts pixels in 256 integer bins, with no floating-point sorting, so the result is
identical on every machine.

The share sets how common ore is. Part of the land regions that count as ore ground:

| Planet seed | World size | Today, by altitude | 10% share | 15% share | 20% share |
|---|---|---|---|---|---|
| 42 | 4,096 | 39% | 33% | 22% | 13% |
| 199485411 | 4,096 | 29% | 40% | 27% | 18% |
| 42 | 8,192 | 40% | 33% | 24% | 18% |
| 199485411 | 8,192 | 25% | 34% | 25% | 19% |

At 10%, ore ground is about as common as today, in other places. The rules that decide how often a
realm sends miners were tuned on that abundance, so 10% disturbs them least.

### 5.3 The camp's exact site

Nothing changes in the method. The site search already reads exact points, scores each candidate by
its ore, and records a mine only if the chosen point has some (`World/SiteSelection.cs:286`). It will
read `ore` instead of `geology`. A camp can still end up beside the deposit, and the chronicle then
does not call it a mine.

## 6. Changes by file

| Where | Change |
|---|---|
| `viewer/public/orogen/historia.js` | `surfaceOf` adds `ore`, a `Uint8Array` of 1024 × 512, zero at sea. Absent when the planet has no deposits |
| `viewer/src/app/evolution/terrain.ts`, `planet.ts` | Optional `ore`. When present, the plane follows the lakes in the upload and the request says `ore=true` |
| `viewer/dev/world-generator.mjs`, `orogen-terrain.mjs` | Read `ore=true`, expect one more byte per pixel, write `ore.pgm` and name it in `terrain.json`. Without it, the upload and the manifest stay byte for byte what they are |
| `Terrain/RasterTerrainSampler.cs` | Optional `Ore` in the manifest, hashed into the terrain digest like every other plane |
| `Terrain/TerrainTypes.cs` | New flag `Ore = 1 << 8`. `TerrainSample` gains an ore value that **falls back to geologic activity** when no layer supplies it |
| `Terrain/ITerrainSampler.cs`, `CountingTerrainSampler.cs`, `TerrainAtlas.cs` | One new question with a default answer of "not measured": what richness does this share of the land in this rectangle reach? |
| `World/Region.cs`, `RegionGrid.cs` | `OreRichness`: the measured value, or the region's geologic activity when there is none |
| `Colonisation.cs`, `SiteSelection.cs`, `SpecializationSystem.cs`, `Crafts.cs:1037` | Read ore instead of geologic activity. Same threshold, same weights |
| `Terrain/TerrainRasterBake.cs` | Writes the ore plane when the source measures it, so a baked world reloads as itself |
| `docs/guide/cli.md`, `docs/dev/architecture.md`, `docs/dev/decision-log.md`, Orogen `README.md` | Describe the layer. Two code comments say there is no deposit map; both are rewritten |

The macOS app is not built or tested here. Its runtime uses the same middleware, according to
`viewer/src/app/orogenTerrain.test.ts`.

## 7. Determinism and compatibility

| World | Effect |
|---|---|
| Procedural world | None. Ore falls back to geologic activity in every formula, so the export is byte-identical. The golden test must pass **without being regenerated** |
| Raster world with no `ore` layer | None, same digest |
| Saved world, already generated | None. It is a finished file |
| New Orogen planet world | New history, with a new terrain digest and configuration hash. Same planet and settings give the same file every time |
| Planet saved without deposits | As today |

The export gains no field, so `schemaVersion` stays at 69. Only the existing `capabilities` text of a
planet world now ends with `Ore`.

## 8. Viewer and languages

One new label, for the terrain field shown on the world's technical page:

| Key | English | French |
|---|---|---|
| `lore.Ore` | Ore (the engine's own word) | Minerai |

It relies on `terrainFields`, added on `feature/fr-completion` (`e467029`). No new map layer is planned:
the planet page already has Orogen's Deposits view, in English as decided for that interface.

## 9. How the figures were obtained

A script outside the repository ran the vendored history, detailing and deposit code under Node.js
24.20.0, then reproduced the engine's region grid and lattice on the result. The engine itself was not
run with an ore layer, because none exists yet.

Both planets use the settings of the New World page: 40,000 simulation cells, 160,000 terrain cells,
1,200 million years, 30% continents (`planet.ts:34`). Each takes about nine minutes to build on the test
PC, two at a time. Shorter or coarser trial planets gave the same result for the plain layer, but not the
same abundance, so calibration must use full settings.

Limits: two planets, and the script imitates the engine's arithmetic. The first task of the coding
phase is to measure again with the real engine.

## 10. Tests

Only the tests that touch the change, never the full suite:

- `tools/orogen/runtime.test.mjs`: the ore plane keeps the richest of the six metals, is zero at sea, and is absent without deposits.
- `viewer/src/app/evolution.test.ts`: upload size and `ore=true`, with and without the plane.
- `viewer/src/app/orogenTerrain.test.ts`: manifest with and without `ore`. Its main test is skipped on Windows, so the staging function also gets a direct test that runs there.
- `RasterTerrainTests`: the layer loads, changes the digest, survives a bake, and is not declared when absent.
- New region test: a small rich district counts, a single rich pixel does not, and the sample count does not move.
- New rule test: ore on a plain draws miners but causes neither eruption nor earthquake.
- `SiteSelectionTests.cs:158` and `ColonisationTests.cs:55` check ore instead of geologic activity.
- `GoldenExportTests` and `DeterminismTests`: unchanged expectations.

## 11. Browser checklist

1. New World, World Orogen, build a planet and generate its history.
2. On the planet, open Orogen's Deposits view and note two metal districts.
3. On the history map, find the settlements known for mining. They stand in or beside such districts.
4. Pick a high range without deposits. No mine stands there.
5. World page, French: the terrain fields include "Minerai".
6. Reopen a planet world saved before the change. It opens and reads as before.
7. Generate an ordinary world with a seed used before. Its history is the same.

## 12. Upstream readiness

One feature branch from `main`, `feature/orogen-ore`, in three commits that each stand alone: engine
layer, planet bridge, documentation. It is useful upstream without the French work, apart from the one
label. Conflicts are possible in the bridge files, which are recent. Nothing is pushed or proposed
upstream without an explicit request.

Effort: **M**, not S. The region reading in 5.2 is the part the audit had not seen.

## 13. Decisions needed

1. **How common should ore be?** The share of a region's land in 5.2.
   A. 10% (recommended): about as many ore regions as today.
   B. 15%: about a quarter of regions. C. 20%: scarcer still, and more to fight over.
2. **Should the history know which metal it is?**
   A. Not in this step (recommended): one "ore" value, no format change.
   B. Yes: a mine is named for its metal in the chronicle and on its page. This needs one plane per
   metal, new export fields, a schema bump and French and English texts. Effort M to L.
3. **Should inland salt also come from the planet?**
   A. Not now (recommended): keep today's rule. With a 10% share, only 2 to 5% of regions would have it, so the salt trade
      would need its own calibration.
   B. Yes, with a second plane and its own calibration.
