# Architecture

## Execution path

```text
CLI or library caller
        │
        ▼
   WorldConfig ── optional ITerrainSampler, PeoplePack
        │
        ▼
 HistoryRun.Execute
        │
        ├── WorldBuilder.Create: terrain atlas, cosmology, regions, founding peoples
        ├── Simulator.Run: ordered systems, seasons, scheduled episodes
        └── WorldExporter.Build: map raster, entities, events, series
                                      │
                                      ▼
                               one JSON export
                                      │
                                      ▼
                          viewer load, replay, and rendering
```

This page is about how the code is put together. For what the simulation models, and how each part decides, see
[How the simulation works](../simulation/index.md).

`HistoryRun.Execute` is the normal library entry point. The CLI and tests both use it, so their assembly
sequence cannot drift. It validates `WorldConfig`, creates or wraps the terrain sampler in
`CountingTerrainSampler`, builds year-zero state, runs the simulator, and returns the mutable world plus run
metadata. `ToExport` performs presentation raster sampling and builds the immutable transfer document.

A saved history starts from `HistoryRun.Continue` instead, which restores a `.state.gz` file and simulates the
years that are missing. A world with authored peoples keeps no state file and cannot be continued. See
[Determinism](determinism.md#split-run-contract).

## Engine and host boundaries

| Component | Owns | Does not own |
|---|---|---|
| `HistoryEngine` | world creation, simulation decisions, factual events, cosmology, export construction, raster loading helpers | host file lifecycle, command-line parsing, browser UI, Vintage Story types |
| `HistoryEngine.Cli` | arguments, raster-manifest loading, progress, summaries, JSON output | simulation policy |
| Astro development middleware (`viewer/dev/`) | local world library, CLI process launch, cancellation, previews, file management | simulation or export interpretation |
| `HistoryEngine.LocalServer` | the same endpoints in C#, and the built viewer's pages, for the Windows app | simulation, viewer logic |
| React viewer | compatibility checks, event replay, filtering, narration rendering, maps and pages | generation or hidden mutable state |
| SwiftUI app (`macos/`) | writable paths, packaged runtime cache, local server lifecycle, `WKWebView` | simulation and viewer logic |
| `HistoryEngine.Windows` | WebView2 window, menu, settings, child processes; started with `--engine` it is the CLI | simulation and viewer logic |

A production Astro build is static and read-only, because in the viewer the generator endpoints exist only under
`astro dev`. The macOS app runs that development server as a private application process. The Windows app
carries neither Node nor Astro's server: `HistoryEngine.LocalServer` answers the same endpoints, so a change to
one side usually belongs in the other. There is no remote application server or network protocol between the
engine and viewer.

Vintage Story is a planned terrain host. No current assembly references its API, registers a
mod, adds commands, or installs handbook entries.

## World creation and terrain

`WorldBuilder.Create` creates `WorldState` in this order:

1. validate the configuration, and check that it describes the pack of peoples it was given;
2. construct the selected sampler and `TerrainAtlas`, and refuse to wrap a raster set declared flat;
3. derive the world's name, cosmology, random root, and naming service;
4. build the region grid (128-unit default), and stop if a world without a census has no land;
5. record the beginning of civic history (`WorldCreated`);
6. with a pack of peoples, plan its homelands and written history and found the peoples who start in the
   first year;
7. with a Stone Age census, place its communities and observe year 0. Otherwise choose habitable, separated
   homelands and found the remaining civilizations where possible.

A census and a pack cannot be combined, and a world where no civilization can be founded is refused with
`UninhabitableWorldException`. [Before the realms](../simulation/prehistory.md) explains how homelands and sites
are chosen, and [Land, water and sky](../simulation/terrain.md) what the ground is made of.

Simulation systems never hold an `ITerrainSampler`. They ask `TerrainAtlas`, which owns a primed coarse lattice,
bounded refinement, exact-sample memoization, landforms, and hydrology. `TerrainDisciplineTests` enforce that
boundary and sample budgets.

`ProceduralTerrainSampler` supplies height, temperature, rainfall, geologic activity,
vegetation, and lakes from deterministic noise. `RasterTerrainSampler` requires height and
can read optional climate, ecology, geology, lake, and ore planes. Fields missing from a raster are
modeled where possible but not reported as measured capabilities.

Deposits are a few pixels wide, so the 256-unit lattice steps over them. A region therefore asks the backend
itself, through the atlas, what richness a tenth of its land reaches, which costs no sample. A backend without
an ore plane answers nothing, and `Region.OreRichness` is then the region's geologic activity.

Hydrology is derived once, on first use, on the 64-unit grid. A priority-flood pass creates a drainage-only
spill surface so land depressions reach an outlet, while the actual height samples stay unchanged. D8 flow
accumulation then selects the highest-flow land cells for vector river segments.

A raster set may bring its own river lines instead. `RiverCourses` then lays them over the same
grid: the widest river in each cell gives its flow, the next cell on that line is where the water
goes, and a meeting is a point two lines share. The exported segments follow the true course. A
raster set may also declare whether it wraps, and `WorldBuilder` refuses to wrap a flat one.

## Coordinates and topology

The world is a square plane with abstract `(x, z)` units and origin `(0, 0)`. Region,
terrain, hydrology, and road grids have separate configured strides.

When `EastWestPeriodic` is false, all four edges are bounded. When true, `x` wraps and `z`
remains bounded. Terrain noise, sampling, region adjacency, hydrology, road search, simulation
distance, export metadata, and viewer lines all honor the seam. The size must align with every
grid used at the seam.

Generated climate treats the center row as the equator and the north and south edges as poles. That is a model
convention: map coordinates carry no exported latitude or longitude, no local time and no observer position.

## Time

The default civic calendar contains 360 days and four 90-day seasons. The simulator does not
run a daily loop.

- Annual systems run on day 0, the opening season.
- Seasonal systems run at the start of all four seasons.
- Closing systems run once, in the last season, when the year's seasonal work is known.
- The docket stores individual due days for work that needs finer timing.
- Due entries are resolved before the systems on the next reached season boundary.
- `LikelyDays` reads the finished log and estimates a day for what is dated by its year alone. The export has it in a field of its own.
- Series are sampled once after the final season of each year.

Three things in a step are not systems, because a world without an author must not list them in its order. In
the opening season, before the docket, `Simulator.Tick` founds authored peoples due that year, applies what is
written of the year, and lets the groups of the early centuries live. After the last season's systems, `LastDay`
ends a world whose author wrote an ending.

The docket order is `(absolute day, kind, subject index, sequence)`. Its kinds are:

| `DocketKind` | Scheduled by | Answered by |
|---|---|---|
| `SiegeResolves` | `Warfare`, when a siege begins | `war` |
| `OutbreakStep` | `plague`, while an outbreak runs | `plague` |
| `Arrival` | `plague`, when sickness is on its way to a town | `plague` |

Each kind has one owner: the `Simulator` constructor refuses two, and an entry that nobody answers for stops the
run. A system names its kinds through `IEpisodic`; `plague` and `war` do so and also tick with the clock. A
fourth cadence, `Episodic`, is for a system that only the docket wakes, and no current system uses it. Docket
state is mutable run state and is not exported, but its consequences survive as events and entity changes.

## System order

Names, order, and cadence are part of the run identity. The current default order is:

| # | Name | Cadence | Main responsibility | How it decides |
|---:|---|---|---|---|
| 1 | `crown` | annual | fade realm memories and settle effective governing values | [Realms and war](../simulation/realms-and-war.md) |
| 2 | `population` | annual | harvest, carrying capacity, population change, and famine | [People and towns](../simulation/settlements.md) |
| 3 | `plague` | annual plus docket | ignite and progress outbreaks and travel | [Calamities](../simulation/calamities.md) |
| 4 | `disaster` | annual | terrain-sensitive calamities and mortality | [Calamities](../simulation/calamities.md) |
| 5 | `settlement-lifecycle` | annual | promotion, decline, and abandonment | [People and towns](../simulation/settlements.md) |
| 6 | `specialization` | annual | settlement economic character | [People and towns](../simulation/settlements.md) |
| 7 | `expansion` | seasonal | claims and founding movement | [People and towns](../simulation/settlements.md) |
| 8 | `religion` | annual | faith creation, adoption, schism, and holy sites | [Faith and culture](../simulation/faith-and-culture.md) |
| 9 | `diplomacy` | annual | relations, alliances, and truces | [Realms and war](../simulation/realms-and-war.md) |
| 10 | `war` | seasonal plus docket | campaigns, battles, peace, and siege resolution | [Realms and war](../simulation/realms-and-war.md) |
| 11 | `unrest` | annual | revolt, secession, usurpation, and brigandage | [Realms and war](../simulation/realms-and-war.md) |
| 12 | `trade-routes` | annual | route opening, traffic, closure, and road construction | [Trade and crafts](../simulation/trade-and-crafts.md) |
| 13 | `cultural-drift` | annual | move realm baselines through contact and pressure | [Faith and culture](../simulation/faith-and-culture.md) |
| 14 | `travel` | annual | journeys, returns, mishaps, and residence changes | [People](../simulation/people.md) |
| 15 | `hardship` | closing | the year's famine, plague, sack, and disaster consequences, once its marches are known | [Calamities](../simulation/calamities.md) |
| 16 | `figure-incidents` | annual | personal wounds, quarrels, plots, and undertakings | [People](../simulation/people.md) |
| 17 | `figure-lifecycle` | annual | aging and biological mortality | [People](../simulation/people.md) |
| 18 | `succession` | annual | fill vacant thrones | [Realms and war](../simulation/realms-and-war.md) |
| 19 | `houses` | annual | marriage, birth, and household continuity | [People](../simulation/people.md) |
| 20 | `offices` | annual | appointments and court careers | [People](../simulation/people.md) |
| 21 | `ranks` | annual | military service and promotion | [People](../simulation/people.md) |
| 22 | `grades` | annual | craft careers, shop openings, and admissions to mastery | [People](../simulation/people.md) |
| 23 | `artifacts` | seasonal | artifacts, circulation, sky records, and unresolved estates | [Works and knowledge](../simulation/works-and-knowledge.md) |

A world made with `--with` runs `Simulator.SystemsFor(config)`: the list above, with a system inserted for each
feature that needs one. All ten are annual. The other features only read the finished history and add no system.

| Feature | System | Runs right after |
|---|---|---|
| `climate` | `climate` | `crown` |
| `land` | `land` | `crown`, after `climate` |
| `mines` | `mines` | `crown`, after `land` |
| `herds` | `herds` | `crown`, after `mines` |
| `fires` | `fires` | `disaster` |
| `heresies` | `heresies` | `religion` |
| `vassals` | `vassals` | `diplomacy` |
| `plots` | `plots` | `war` |
| `markets` | `markets` | `trade-routes` |
| `learning` | `learning` | `cultural-drift` |

See [Optional features](../simulation/optional-features.md) for what each does.

Later systems read state left by earlier systems in the same step, so reordering a pair can change causality
even if both implementations stay untouched. `SystemOrderHash` therefore folds in each name and every non-annual
cadence.

## State, events, and derived history

`WorldState` is the mutable owner of entity tables, chronicle, yearly series, active
outbreaks, docket, terrain atlas, and deterministic random root. Entities use typed,
dense `EntityId` values rather than object-reference identity.

The chronicle records flat facts. References remain ids, optional `data` remains structured, and prose is
produced later from exported templates. Systems must record every change that a historical consumer needs,
because final entity fields alone cannot answer who owned a region in year 120 or which ruler held a seat then.

The viewer builds spans from the event list for ownership, settlement tiers, capitals, reigns, and faith
adherence, which keeps export size proportional to changes instead of number of years times number of entities.
Tests compare replayed territory with final state.

## Cosmology and sky records

`WorldCosmology.From(seed)` runs during world creation, or `AstraSky.From` when `WorldConfig.AstraSeed` asks for
the sky of a Vintage Story save. It produces the host galaxy, star, habitable body, companions, moons, comets,
orientation, and deep-time chronology, and is deterministic and independent of run length or civilization count.

Most cosmology is descriptive and has no effect on terrain or political decisions. Comet
return schedules are the exception: `ArtifactSystem` calls `Skywatch.Record` and
`Skywatch.Answer` in the opening season, allowing simulated figures to observe returns and
make claims. The viewer's rendered night sky uses the galaxy model directly and is separate
from those historical observations.

See [Cosmology and scientific scope](cosmology.md) before changing physical formulas,
coordinate language, or sky rendering.

## Catalogs and names

Historia Extera has no runtime star, planet, comet, constellation, or content catalog loader. System bodies are
generated from the seed. Where the viewer says “catalog”, it means a saved-world listing.

Naming uses Markov models over text corpora embedded in `HistoryEngine.dll`. Each name is a
function of entity identity and a culture language seed, so request order cannot rename later
entities. A custom `INameGenerator` can be supplied to `WorldBuilder.Create`, but the standard
`HistoryRun.Execute` path does not expose that parameter.

## Caches and derived state

The engine's main cache is `TerrainAtlas`; it belongs to one `WorldState` and is populated during creation and
bounded refinement. Run inputs are treated as immutable, so there is no public cache-invalidation API, and
replacing terrain after a world is built is unsupported.

The viewer fetches an export once, normalizes it, builds id maps and replay spans, then renders from that
in-memory `World`. It does not refresh a file automatically after generation; the development flow reloads the
page when it overwrites the export already open.

The packaged macOS app copies its bundled viewer runtime and dependencies to a versioned writable
cache. Generated worlds remain in Application Support rather than in that cache or the signed
bundle.

## Where to modify a subsystem

| Change | Start here | Contract to check |
|---|---|---|
| generation inputs | `WorldConfig.cs`, CLI parser, `viewer/src/app/generate.ts` | config hash, all three default surfaces |
| terrain backend | `ITerrainSampler.cs`, `TerrainAtlas.cs` | capabilities, topology, sampling budget, provenance |
| river or road geometry | `Hydrology.cs`, `Roads.cs` | deterministic tie-breaking and periodic seam |
| simulation behavior | relevant file in `Systems/` and `Simulator.cs` | order, cadence, RNG fork, chronicle facts, golden |
| person-level history | figure entities, bonds/memories, relevant systems | year cutoff and source-event links |
| cosmology | `Cosmology.cs`, `Galaxy.cs`, `CelestialOrientation.cs` | approximation labels and deterministic math |
| comet records | `Skywatch.cs`, `SkyClaims.cs`, `ArtifactSystem.cs` | simulated observer eligibility and return schedule |
| claim transmission | `ClaimTransmission.cs`, `Tomes.cs` | derived from surviving carriers; draws no randomness |
| optional mechanic | `WorldFeatures.cs`, `Simulator.SystemsFor`, `ExportFeatures.cs` | off by default, and a world without it unchanged |
| export field | `WorldExport.cs`, `WorldExporter.cs`, `viewer/src/app/types.ts` | schema bump, compatibility, fingerprint |
| historical rendering | `viewer/src/app/timeline.ts`, relevant view | event replay and final-state distinction |
| native lifecycle | `ViewerServer.swift`, `MainWindow.cs`, build scripts | writable paths, cache identity, packaged tools |
| generator endpoints | `viewer/dev/world-generator.mjs`, `src/HistoryEngine.LocalServer/` | both sides, file names, limits |
