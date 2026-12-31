# Historia Extera — Decision Log

Historia Extera is a world-history generator and viewer designed with a possible future
Vintage Story terrain adapter in mind. This is the detailed record of what was chosen,
measured, rejected, and later revised. It preserves milestone-era assumptions and status
snapshots; the concise current design lives in the repository root as `DESIGN.md`, and the
current implementation remains authoritative.

!!! warning "Historical document"
    Statements such as “in progress,” “every system is annual,” and “hydrology has no
    depression filling” describe the checkout at that point in the log. Use the current
    architecture, configuration, export, and integration pages for present behavior.

**Status at the time of this snapshot:** Milestones 0–17 complete. Real naming languages, a settlement lifecycle that
runs its full course rather than only ever growing, rulers who inherit from a family
tree instead of appearing from nowhere, realms that fall to conquest as well as to the
weather, faiths and pestilence that cross the borders those realms draw, a map that
can be scrubbed to any year of the run to watch all of it happen, a world that can be
built on terrain the engine did not generate, and — since M12 — realms whose decisions
answer to whoever is governing them and to what has lately happened to them, rather
than to a culture fixed at worldgen and never revisited. Since then: grievance that
finally bites — a town that rises, breaks away, or whose governor marches on the seat
(M15); people the chronicle follows given a trade, journeys they return from, and the
wars they stood in (M16); and a host star — and, later, a host galaxy — rolled from the
seed that the world's own tomes can describe (M17).

The four most recent milestones — M15 unrest, M16 figure lives, M17 cosmology and tomes
— are recorded below as design and contract. Their measurement sweeps are marked pending
where they have not yet been run, in the same spirit as the "Numbers still to sweep" notes
the earlier sections carry.

---

## Phasing

| Phase | Terrain backing | State |
|---|---|---|
| 1 | Noise-based placeholder | **current default** |
| 2 | Open-source 2D terrain generator | reachable — raster route built in M9 |
| 3 | Vintage Story worldgen | designed for, not built |

The architectural consequence that drives everything: the simulation runs against an
abstract terrain interface, and the backend is swapped without touching simulation
code. Phase 2 is the proving ground — if the abstraction is wrong, that surfaces on
terrain we control rather than inside the game.

---

## Decisions

### Solution layout

```
src/HistoryEngine/         class library, net7.0;net10.0 — pure simulation, zero deps
src/HistoryEngine.Cli/     console runner (`historia-extera`)
src/HistoryEngine.Tests/   xunit — determinism, discipline, serialization
viewer/                    Astro + React + TS + Tailwind
```

`HistoryEngine` has **no NuGet dependencies at all**. Everything it needs is in the
BCL on both targets. That keeps the assembly that eventually loads into Vintage Story
free of version conflicts with the game or other mods.

### Target frameworks: multi-target `net7.0;net10.0`

> **Superseded on 30 December 2026.** The game runs on .NET 10 since 1.22, so the engine targets `net10.0` alone.

net7.0 is the framework Vintage Story mods load. It is also out of support upstream,
so `CheckEolTargetFramework` is disabled deliberately rather than accidentally.

Multi-targeting rather than net7-only means the net7 build breaks *immediately* if a
net10-only API creeps into the engine, instead of years from now when the mod is
assembled. Tests run on net10 against the net10 build, so they execute on the same
runtime they compile against.

> **Phase 3 note:** re-confirm the TFM against the Vintage Story version actually
> being targeted. VS may well have moved off net7 by then; treat this as a
> decision to revisit, not a fact.

### Determinism

The contract: **identical seed + config produces an identical history**, byte for
byte, across processes and machines.

- **Forked RNG substreams.** `Pcg32.Fork(purpose, discriminator)` derives a child
  stream from the parent's immutable *seed*, never its position. A single global RNG
  would be deterministic but brittle in the way this project will actually be
  stressed: adding one die roll to the war system would shift every name, birth and
  battle downstream of it, so every golden test would fail on every unrelated change
  — which trains people to regenerate goldens without reading them. Convention is one
  fork per system per year.
- **No `Dictionary`/`HashSet` iteration.** Enumeration order depends on insertion
  history and capacity. It is usually stable within a process, which is what makes it
  dangerous. `DetMap` (sorted, binary-searched) and `EntityTable` (dense, id-indexed)
  are the ordered alternatives.
- **Ordinal comparers, always.** `Comparer<string>.Default` is culture-sensitive, so a
  sorted structure keyed by string would order differently under a different locale
  and change the export's bytes. `DetMap` special-cases string keys to
  `StringComparer.Ordinal` for exactly this reason.
- **No transcendentals on decision paths.** IEEE 754 guarantees correct rounding for
  `+ - * /` and `sqrt` only. `Sin`/`Cos`/`Pow`/`Exp`/`Log` may differ by an ULP across
  runtimes, and one ULP next to a `Chance(score)` comparison forks the entire history.
  `DetMath` provides polynomial equivalents; the mortality curve is quadratic rather
  than Gompertz for this reason alone.
- **No `string.GetHashCode()`.** Randomised per process. `Hash.OfString` (FNV-1a) is
  the only string hash the engine uses.
- **Strictly sequential tick loop.** No parallelism. At this scale (a few centuries in
  well under a second) the cost of making parallel work deterministic exceeds the
  benefit. If a future milestone needs it: collect-then-apply in a fixed order, never
  parallel mutation.
- **System order is part of the run's identity.** Swapping two systems changes the
  history as much as changing the seed, so `SystemOrder` is hashed and exported.
- **Versioning the file is not part of the run's identity.** The fingerprint clears the
  engine release, the schema version and the narration syntax version before hashing. The
  digest answers one question — did the history for this seed change? — and none of those
  three is a fact about a history. Only the engine release was excluded at first, and the
  omission cost exactly what the config-hash asymmetry above predicts: four consecutive
  milestones each added exported fields and each bumped the schema, so the golden moved
  five times for four changes in behaviour and no reviewer could tell by looking which
  move was which. Adding a field still moves the digest, and should — a world carrying new
  facts is a new export. Renumbering the contract that describes those facts does not.

Enforced by `DeterminismGuardTests`, which scans engine source for these constructs.
Escape hatch: a trailing `// det:ok` comment. The point is to make using one a
deliberate, annotated decision.

### Terrain: `ITerrainSampler` and `TerrainAtlas`

The single most important boundary in the codebase.

**`ITerrainSampler` stays dumb.** Answer the point asked about, declare what you can
measure via `TerrainCapabilities`, offer `SampleBatch` if you can amortise setup. No
caching, no interpolation, no cleverness.

**`TerrainAtlas` owns everything else**, and the simulation talks only to it — three
tiers:

1. `SampleCoarse` — bilinear interpolation of a primed sparse lattice. **Costs
   nothing.** The overwhelming majority of queries: is this region habitable, which
   way is warmer.
2. `Refine` / `RefinedPoints` — batch-samples a small rectangle at a finer stride,
   for comparing candidate sites. Bounded, per-decision.
3. `SampleExact` — one true sample, memoised forever. Only for coordinates that become
   permanent: a settlement's position, a battlefield.

`RefinedPoints` exists as one call because refining and then scoring at coordinates
off the refined grid would miss the cache on every point — the exact mistake the
tiering prevents, made while apparently using it correctly.

**Why this is Milestone 1 work and not Phase 3 work.** Phase 1's sampler is free to
call, so nothing about the code's behaviour reveals a query pattern that would be
catastrophic at 1–2ms per sample. `CountingTerrainSampler` wraps every run — including
every test run — and `TerrainDisciplineTests` asserts:

- a full 300-year run stays under a **12,000 sample budget** (currently ~5,700, ≈8.5s
  of in-game worldgen);
- sampling scales with **decisions, not years** — a 10× longer run may found more
  settlements, but must not cost per-year;
- nothing under `Systems/` so much as mentions `ITerrainSampler`. World construction
  legitimately needs the raw sampler to build the atlas, which is why `WorldBuilder`
  lives under `World/`.

### Rivers are derived, on their own grid

A point sampler cannot answer "is there a river here" — the answer depends on the
whole upstream catchment. Vintage Story's sampler does not report rivers at all unless
the Watersheds sampler is installed. So hydrology is **derived from elevation** by D8
flow accumulation, which means rivers exist identically in all three phases and are
guaranteed consistent with the terrain they cut through.

**Corrected during M1:** hydrology was first built on the simulation lattice, which
made it free. It also made it useless — at the lattice's 256-unit stride a 4096-unit
world is 17×17 cells, and flow accumulation over that produced **four disconnected
fragments**. Drainage is a finer-grained phenomenon than the regional scoring the
lattice exists for, so it gets its own grid at `HydrologyStride` (default 64 → 65×65,
~4,200 samples). One bulk batch at world creation, memoised. Phase 3 can lower it
deliberately.

Rivers are exported as **line segments following the flow graph**, not as a raster
plane: a per-cell flag rasterises to a block the size of the grid stride, which renders
as a scatter of squares that read as lakes.

### Terrain raster interchange

Phase 2's backend reads terrain from rasters rather than binding to a generator's code,
so any generator that can export a heightmap is usable for the cost of one conversion.

**PGM (netpbm), not PNG.** The engine has no NuGet dependencies by design and the BCL
decodes no image format at all, so the interchange format has to be one that is a hundred
lines to parse. PGM is that, both encodings are accepted on read, and 16-bit is written —
eight bits over a 3,300-metre range quantises to 13-metre steps, which flattens the
coastal gradient that decides where a town goes.

**A JSON manifest carries everything a raster cannot.** A PGM knows its samples run
0..65535 and nothing else, so the manifest declares, per layer, what the extremes mean in
the field's own units, and for height additionally the normalised value that is the
shoreline:

```json
{
  "worldSize": 4096,
  "height":      { "file": "height.pgm", "min": -900, "max": 2400, "seaLevel": 0.2 },
  "temperature": { "file": "temperature.pgm", "min": -25, "max": 32 },
  "rainfall":    { "file": "rainfall.pgm" },
  "water":       { "file": "water.pgm" }
}
```

Only `height` is required, and it is the only field that cannot be inferred from the
others. `seaLevel` is what makes the datum contract hold: the range below it maps onto
`[min, 0]` and the range above onto `[0, max]`, two linear pieces meeting exactly at
zero, so a generator's own shoreline convention is honoured rather than approximated.
Layers with a natural [0, 1] range may omit `min`/`max`; temperature may not, because
0..1 °C is not a world.

**Absent layers are modelled, never claimed.** Missing fields are derived from latitude
and elevation and deliberately excluded from `TerrainCapabilities`, which is the first
time in this project that the flag set has had a backend declaring less than everything.

**The manifest and every plane it names are digested into `WorldConfig.TerrainSource`**,
because a file path is not the pixels and the determinism contract has to keep covering
the terrain. It contributes to `ConfigHash` only when set — an empty source means the
procedural backend, whose inputs are hashed already.

`TerrainRasterBake` writes this format from any `ITerrainSampler`, which is how the
round trip is tested and how a reference set is produced for comparison.

### Site selection: a score that describes the site, not the region

> **Built** as M10. The measurements below are of the world before it landed; *M10: the ground
> decides* in the milestones records what the build produced and the five places it disagreed
> with this design.

`SiteSelection.Best` refines an 8×8 grid of candidates inside a 128-unit region and ranks them
on fertility, a river flag, a coast flag and a height penalty. Measured over eight seeds and
542 settlements, here is what those terms are worth *across the 64 candidates of a single
decision* — which is the only place they do any work, since the choice is between them:

| Term | Spread within one decision |
|---|---|
| fertility and the height penalty, together | 0.071 |
| the river and coast premiums | 0.184 |

**The score has almost nothing to say about a site.** Fertility is built from climate
interpolated off a 256-unit lattice, so within a 128-unit region it is very nearly constant —
median spread 0.068 over a whole region. What is left is one boolean, quantised to the 64-unit
hydrology grid, worth two and a half times everything else. So a siting decision reads: *if a
river cell falls inside this region, stand on it; otherwise take the largest of 64 numbers that
differ in the third decimal place.* A quarter of decisions have no water variation at all and
are settled entirely by that noise. The premiums are not too small. They are the only thing
there, and they describe the region rather than the site.

**Nothing in the score knows whether the ground can be built on.** Those same eight seeds put
**19.6% of settlements on a grade steeper than 1-in-2, and the steepest on 2:1** — a cliff face.
That is not a mistuned weight, because there is no slope term: the question is never asked. And
the ground is not mute. A median land region spans 33 m of relief, and half of all land regions
contain a 16-unit step steeper than 1-in-2. The information is there and unread.

So M10 is not "raise the river premium". It is: **give the score terms that vary at the scale of
the decision it is making.**

#### Everything the new terms need is already paid for

`Hydrology.Build` calls `TerrainAtlas.SampleGrid(64)`, which memoises every point into the same
cache the three access tiers use. A full-world height grid at 64 units therefore already exists
before any settlement is sited, along with the flow graph, the drainage accumulation and the
submerged mask derived from it. This is the quiet consequence of hydrology getting its own grid
in M1, and M10 is the first thing to spend it on.

That fixes where each measure belongs. Anything varying at the scale of a *landscape* is derived
once on the 64-unit grid at world creation and costs nothing. Anything that has to distinguish
two candidates 16 units apart comes from the refinement the siting decision already performs, and
also costs nothing. **No new terrain samples.**

| Measure | Where derived | From | Read by |
|---|---|---|---|
| `IsConfluence` | 64-unit grid | ≥2 river cells draining into one | siting, specialization |
| `IsEstuary` | 64-unit grid | a river cell meeting the submerged mask | siting, specialization |
| `Shelter` | 64-unit grid | how enclosed by land the adjacent water is | siting, specialization, trade |
| `RiverDistance`, `CoastDistance` | 64-unit grid | integer chamfer transform over the grid | siting, habitability |
| `Ruggedness`, `IsPass` | 64-unit grid | neighbour height spread; saddle test on the 8-ring | siting, habitability |
| local grade, prominence | the decision's own 16-unit refinement | the refined candidates themselves | siting |

Two of these deserve their reasoning stated, because the obvious version of each is wrong.

**A coast cell is not a harbour.** Whether a place is worth landing at depends on whether the
water beside it is sheltered, which is a property of the water, not of the shore. So enclosure is
computed for each *water* cell — the fraction of its neighbours that are land — and a shore cell
takes the best enclosure among the water it touches. A headland and the bay behind it are both
"coastal" today and score identically; under this they separate, because the bay's water is
ringed by land and the headland's is not.

**Distance, not adjacency.** Every water term becomes a distance rather than a flag, because a
flag on a 64-unit grid cannot rank sixteen candidates that all fall inside one cell — which is
precisely the defect measured above. An integer 3-4 chamfer transform gives every point in the
world a continuous distance to fresh water and to the sea, relaxed with a FIFO worklist so it is
correct across the east/west seam and free of floating point in the propagation.

#### The character a site was chosen for

The chosen site keeps the reason it won, as one categorical value on the settlement:

```csharp
public enum SiteCharacter
{
    Plain = 0,      // unremarkable ground, taken for its soil
    Riverside = 1,
    Confluence = 2, // two rivers meet
    Estuary = 3,    // a river meets the sea
    Harbour = 4,    // sheltered water
    Coastal = 5,    // open shore
    Spur = 6,       // defensible high ground
    Pass = 7,       // the way through high country
}
```

A categorical value rather than the score vector, and for the same reason a chronicle records
that a city stands at a confluence rather than recording six weights: the numbers decide, the
category is what history refers to. It goes into the export at schema version 12 and gives the
viewer a sentence it could not previously write.

#### Standards this has to meet, or be cut

Held to the bar `Consort` was held to in M11 — a term nothing reads is decoration, and here a
term that changes no outcome is worse than decoration because it costs a golden regeneration.

- **The sample budget does not move.** Every new measure is derived from grids already sampled.
  If the budget rises, the design was wrong, not the budget.
- **Fertility keeps deciding *which region*.** These terms rank sites within a region; they must
  not become large enough to send a civilization to a barren defensible coast. `Region.Habitability`
  grading on real water access is in scope; inverting the relationship between soil and site is not.
- **Nothing may require a field only the noise sampler can produce.** Every measure here comes from
  height and the drainage derived from it, so a height-only raster backend gets all of it — which is
  what makes M9's "almost any generator" claim keep meaning something.
- **Each term must move an outcome.** Measured the same way the M8 faith-in-diplomacy coefficient
  was: run the seeds with the term zeroed and with it, and report the difference. A term that moves
  nothing gets deleted rather than kept for flavour.

**Rejected.** Floodplain modelling and river navigability by discharge class — both want a channel
model, and this grid resolves valleys, not channels. Defensibility from anything but ground: walls,
garrisons and fortification are a settlement's own doing and belong to whatever eventually reads
`IsFortified`, not to the choice of where to stand.

Every history changes, so the seed-42 golden is regenerated. That is the intended consequence of
altering a scoring curve, not a bug — see *Working notes*.

### Founding as a need: why a party was sent, not only where it stood

> **Built** for the ore, and only for the ore. The four other needs sketched below are designed and
> deliberately not built — see *What is not built, and why that is the point* at the end.

M10 gave the engine a score that could describe a site. It left untouched the question one step
above it: **which country a realm wants, and what for.** Expansion ranked unclaimed neighbours by
`Region.Habitability`, habitability is fertility with water and footing on it, so every settling
party ever sent out was a farming party. Nothing failed. The map simply had no reason in it — ore
was a thing settlements were retrospectively found to be *near*, never a thing anybody went
anywhere *for*.

**The shape is need first, then search, with farming as the usual need.** The crown's effective
values and fortunes pick the need; the search then looks for what that need wants, at a distance
that need justifies. The named founding leader is who gets *sent*, not who decided the realm was
short of metal.

| Need | When the realm wants it | What it searches for | Distance |
|---|---|---|---|
| **Land** (default) | people packed, empty neighbour, ordinary expansion | fertility, water, buildable ground | adjacent |
| **Ore** | few mines, a mercantile crown, geology sitting unused | geologic activity, height, ruggedness | worth walking past a farm cell — 3 hops |
| *Quarry* | walls going up, little stone, mountains unused | height and ruggedness, not ore | as above |
| *Harbour* | mercantile realm with no port, coast in reach | shelter, estuary, confluence | adjacent |
| **Frontier post** | hostile neighbour, recent war, a bellicose crown | the region between the two realms, and broken ground in it | close to the threat — 2 hops |

Mining was built first because it is the case the habitability sort is most wrong about, the
geology is already on the region, and `SiteCharacter.Mine` was already reserved.

#### The need reaches the ground twice

Once in the **search**, which is the part a habitability sort cannot do: a breadth-first walk out to
three regions, ranking on the deposit rather than the soil, crossing its own ground and empty ground
but never a neighbour's. Adjacency-only would have made an ore need nothing but a re-ranking of the
same candidates.

Once in the **siting**, where four weights move and nothing else does. Soil drops to a third,
per-candidate geologic activity comes in at nearly what soil is worth to everybody else, and the
thin-air penalty is cut to a third because altitude is a thing mining country simply is. **Slope
stays a penalty and is never inverted** — relaxed from 0.90 to 0.55, because miners live on a
terrace and walk to the face, and a camp on a cliff is as impossible as a town on one. That is the
M10 finding held to: use slope as buildability, never as a mining magnet.

The geology the site is scored on comes from the refinement the decision already performs, so a camp
stands on the best of the ore rather than merely inside the patch containing it — and **the sample
budget does not move**, because both searches read region fields derived once from the primed
lattice. 8,766 samples per run before, 8,722 after, against a 12,000 ceiling.

#### What it produced

Eight seeds, 300 years, against the same eight with the need switched off:

| | before | after |
|---|---|---|
| settlements | 532 | 541 |
| founded for a stated purpose | 0 | **58 (10.7%)** |
| settlements known for mining | 17 (3.7% of specialised) | **51 (10.8%)** |
| median region habitability under a mine | — | **0.568**, against 0.688 elsewhere |
| median geologic activity under a settlement | 0.452 | 0.461 |
| settlements on a grade steeper than 1-in-2 | 0.9% | 2.6% |
| terrain samples per run | 8,766 | 8,722 |

The habitability row is the one that matters: mine sites stand on measurably worse land than
everything else, which is the whole claim of a purpose founding and the one thing a ranking could
never produce. The steepness row is the price, and it is the relaxed penalty doing exactly what it
was relaxed to do — 14% of mine camps sit on 1-in-2 ground against 1.3% of everything else, and the
world figure stays well inside the 12% ceiling `SiteSelectionTests` guards.

#### Where the build found something

**A camp founded to work ore was being recorded as a farming village, and nothing noticed.**
Specialization scores soil and geology and has no idea anybody was sent anywhere, and farming opens
at 0.30 plus three quarters of the region's fertility — a lead mining has to climb to from geology
alone. With no prior, **5.8%** of ore camps were later known for mining and **81%** became farms. The
map said *mine* and the chronicle said *farming*, which is worse than either alone.

A prior of 0.35 at the specialization decision takes that to 72% mining, 24% farming, 4% market
town. It is deliberately not larger: at 0.55 it reaches 96%, which is `SiteCharacter` dictating
`Specialization` under another name. **The two are kept apart on purpose** — one is why they stood
there, the other is what the place became known for — and a seam that ran out while the valley
turned out to grow wheat is a history worth being able to have.

**Every realm that becomes a state gets its first mine; the crown decides the rest.** The appetite
is a share of the realm's own settlements, so below one whole settlement's worth it compares against
zero and any realm past three settlements with ore in reach will plant one. What the crown actually
decides is the second and the third: realms of eight settlements or more holding two or more mines
have a median mercantile value of **0.75**, against **0.51** for those holding fewer. That is the
measurement `ColonisationTests` pins, because it is the difference between the need being the
crown's decision and being a rule of the map.

#### What is not built, and why that is the point

- **The farming search is untouched.** Adjacent is correct for it: a party walking to the next
  valley for the soil has no reason to pass good ground to reach other good ground. Skipping cells
  already served by a neighbour's hinterland is a real improvement and a separate measurement —
  it moves every ordinary founding in the world, where this moved one in ten.
- **No separate deposit map** (until the planet's own deposits, below, 24 December 2026).
  `Region.GeologicActivity` above `Specializations.OreThreshold` is
  what "there is ore here" means, and that constant is now shared by all three decisions that ask —
  the search, the site's character, and the trade. Three copies of 0.35 would eventually drift into
  camps founded to work ore that can never be known for it.
- **No single minimum distance for all needs.** Farms want unused hinterland, forts want the border,
  mines want the deposit even when it is awkward. What going far costs a mine is already paid by
  supply: a camp beyond the roads is fed by `ImportReliance` and fails when the routes do.
- **Quarry, harbour and frontier post wait** for evidence that purpose search actually moves the
  map. One in ten foundings is the whole budget for *all* purposes if ordinary colonisation is to
  stay ordinary, and mining has taken it.

**Numbers still to sweep.** These were set by argument and one round of measurement, not by a sweep,
and each is a candidate for tuning later without redesigning anything: the ore appetite band
(0.03–0.14 of a realm's settlements), the three-hop reach and its 0.10-per-hop falloff, the four ore
siting weights, and the 0.35 specialization prior. The measured effects above are what a sweep would
have to beat.

Every history changes, so the seed-42 golden is regenerated.

### Settlement lifecycle: what made decline possible

The M4 deliverable was specialization and abandonment. Specialization was easy; making
abandonment *reachable* took six wrong answers, and each one is worth recording because
each looked correct in isolation and each passed its own tests.

**The chain of bugs, in the order they were found:**

1. **Fixed carrying capacity.** Capacity was a function of regional fertility alone, so
   headroom was always positive and every settlement grew monotonically to its ceiling.
   Fixed by making capacity move with the harvest.
2. **Fertility saturated at 1.0.** The measure was a product of three clamped ramps that
   each read 1.0 across their whole comfortable range, so every temperate lowland scored
   exactly 1.0. Settled regions clustered at fertility 1.000 and capacity was effectively
   uniform. Fixed with `DetMath.Bump`, a unimodal curve with one optimum rather than a
   plateau of them.
3. **The world was uniformly hospitable.** Rainfall added a large constant to every warm
   region, putting a floor under temperate rainfall, so median land fertility was 0.85 and
   marginal land did not exist. Fixed by making temperature *scale* rainfall rather than
   offset it, and adding a broad arid-belt noise field. Median land fertility is now 0.26.
4. **The decline counter measured the wrong thing.** It counted consecutive shrinking
   years, but collapse and recovery are wildly asymmetric — a settlement sheds people at
   ~17% a year and regrows at under 2%, so it spends five years falling and forty slowly
   climbing back. The counter peaked at five and then decayed. Replaced with
   `YearsDepressed`: consecutive years below half the peak, which accumulates *during* the
   long recovery instead of being erased by it.
5. **Populations never reached their ceiling.** The one that mattered most. At 1.6% annual
   growth a settlement founded with seventy people needed 269 years to approach a capacity
   of five thousand — so for essentially the whole run every settlement sat far below its
   ceiling with positive headroom, and a failed harvest merely slowed growth. Raising
   growth to 3.8% brings settlements to their ceiling in ~110 years, after which they live
   at the mercy of the harvest for two centuries. That is the regime the whole lifecycle
   was designed around, and nothing else worked until it held.
6. **An absolute floor beside the relative test.** Found much later, from the opposite
   direction: a thousand-year world kept growing and never lost anything. `FatalDeclineFraction`
   deliberately measures a settlement against *its own* peak, for the reason recorded below —
   an absolute headcount cannot be calibrated against a carrying capacity that varies by an
   order of magnitude across the map. A `FatalDeclineCeiling` of 400 people then sat directly
   beside it, and reintroduced exactly that failure. The relative test fires at 45% of peak;
   the ceiling demanded very much less, so anything that had ever grown past roughly nine
   hundred people could not be abandoned however far it fell. Over one five-century run,
   twenty-one settlements met the decline criterion — several below half their peak for a
   hundred and forty years — and **all twenty-one were held back by that constant alone**.
   Replaced with a tolerance that scales on peak population: a hamlet is given up after
   fifteen years of decline, a great city after two or three generations, and both can die.

   Why it survived so long: abandonment was not *zero*, so no test caught it. It still fired
   once or twice a run on places that never grew large enough to be vetoed, and
   `OnlyDiminishedSettlementsAreAbandoned` asserted only that the count was above zero — true
   the entire time the feature was broken. What was false is that decline could ever finish a
   real town. `ACityCanBeGivenUpAndNotOnlyAHamlet` pins the distinction.

   The consequence reached much further than settlement counts. Plague, famine, disaster and
   war all reduce population and none of them removes a settlement directly — they hand that
   to the lifecycle, which could not act on any of it. Four systems' worth of destruction had
   nowhere to land, so a world's settlement count only ever went up, and the map at a thousand
   years was a thousand years of accumulation with no mortality in it.

The lesson worth keeping: every one of these was a *calibration* fault presenting as a
missing feature. `SettlementLifecycleTests` now asserts the outcomes appear — promotions,
specializations, famines, tier declines — rather than that the code paths exist, because
the code paths existed the whole time.

**Harvest** is two noise fields, not one: weather on a ~9-year period and regional in
extent, plus climate on a ~70-year period covering a large part of the map. Weather alone
could not kill anything, because a settlement always recovered before a drought moved on.
Historical abandonments follow multi-decade climate shifts, so the slow component is the
one a village cannot outlast.

**Specialization** is chosen once, when a settlement outgrows a hamlet, from terrain with
culture as a thumb on the scale. Terrain proposes and culture disposes: a pious realm
founds more shrines, but nothing can put a fishing village inland. Each specialization then
carries its own fertility weight, flat capacity, harvest sensitivity and supply dependence —
which is what makes a bad decade empty the farming villages and leave the mining town
standing.

**Culture traits are now load-bearing.** Aggression drove fortification and Expansionism
drove expansion already; M4 adds Mercantile (town capacity, trade siting), Piety (shrine
siting and shrine capacity) and Tradition (how long a people clings to a dying town). M5
gives three of them a second job in the dynastic systems, where they are far more visible:
Tradition chooses among the monarchical succession laws, Aggression sets how often a
succession is contested and how the loser fares, and Mercantile decides how outward-looking
a people is about marriage — so a trading culture's family tree reaches across the map while
an insular one marries its neighbours.

### Settlement density: what actually sets it

Prompted by a thousand-year map that looked like an explosion of settlements. It was not an
explosion. Founding is close to linear at a fixed expansion chance — cumulatively 23, 63, 108,
154, 208, 311 and 433 settlements at years 100 through 1000 — and the apparent burst is simply
a straight line seen at five times the usual length of a run. **Nothing was being removed**,
for the reason recorded as bug 6 above.

Two separate quantities were being confused, and they have different controls:

- **Whether the stock has an equilibrium at all** is the abandonment gate. Without it the count
  is monotonic and no amount of rate tuning changes that shape; with it the curve decelerates and
  the world acquires ruins, dead cities and territory that changes hands. This is also what makes
  plague, famine, disaster and war matter to the map rather than only to the chronicle.
- **Where that equilibrium sits** is `ExpansionSystem.BaseChance`. Measured at 1000 years with
  abandonment working, settled land is ~52–55% of land regions at `0.10` and ~26–39% at `0.06`,
  across seeds 42, 7 and 99.

So the honest answer to "is the expansion rate too high" is that it was the wrong question on its
own — but not a wrong change. Lowering the rate without fixing the gate only rescales a line that
still never bends; fixing the gate without lowering the rate leaves a land-rich world at half its
regions settled. The two are complementary and both are kept.

The ceiling on all of this is **land**, not time: a settlement claims a region, so a world cannot
hold more settlements than it has habitable regions, and every seed saturates in proportion to how
much land it has. A world that feels crowded is usually a world with a lot of land in it, which is
why the density target is expressed against land regions rather than as an absolute count.

### Where the people go when a town is given up

Making abandonment reachable exposed a second fault immediately behind it. Abandonment set a year
and released a region, and left the population sitting on the dead settlement where nothing counts
it again. While only settlements under four hundred people could be abandoned this was a rounding
error. Once cities could be, it was not: over a thousand years it silently discarded **4% to 25% of
a world's living population**, in single steps of up to six and a half thousand people.

The argument for moving them rather than capping the loss is that **the dying has already
happened**. Population, plague, disaster and war take their toll across the decades that drive a
settlement to 45% of its peak; that toll is the reason abandonment fires at all. Whoever remains at
the end is a survivor, and survivors walk. Deleting them was killing the same people twice, and it
corrupted the realm population that war and diplomacy both read.

- **Sixty percent arrive.** Not a conservation law, which would be a false precision — the far
  larger loss is the unattributed slide from peak to abandonment, which goes nowhere at all. The
  remainder die on the road or scatter to steadings below the size this engine models.
- **Shares go by the size of the receiving settlement**, a gravity model in miniature. Splitting by
  rank or distance alone lets a hamlet of fifty absorb a city and become one overnight.
- **Arrivals may exceed the receiver's capacity, deliberately.** That is what a refugee influx is,
  and the logistic decline sheds the excess over the following years — which can push the receiver
  into its own depression and occasionally finish it too. Seed 99 shows exactly this: seven
  settlements given up between years 617 and 621, a regional collapse travelling through the places
  that took each other's people in. That cascade is the behaviour, not a bug to cap away.
- **Own realm first, a neighbour's only when nothing of the people's own is in reach.** The faith
  does not travel with them; whether arrivals convert their hosts is the religion system's question,
  and it already reads the map this leaves behind.

Measured at a thousand years, the unaccounted population falls from 25% to 9.3% (seed 42), 20% to
5.7% (seed 99) and 4% to 1.9% (seed 7), and living population rises correspondingly because the
survivors are now somebody's.

### Dynasties: one traversal, two questions

The M5 deliverable was replacing "a successor is a new adult figure from nowhere" with a
real line of descent. Almost all of it reduces to one function, `Succession`, and the two
questions asked of it.

**The traversal.** From the last ruler, walk their descendants depth-first with the eldest
line exhausted before the next child is considered — so a king's grandson by his eldest son
outranks his own second son, which is what primogeniture *means* and what a sorted list of
relatives gets wrong. Only when that line is spent does the walk climb to the ruler's parent
and descend again, picking up siblings and their lines, then the grandparent for uncles and
cousins, and so on to the founder.

**Climb through the house, descend through anyone.** The upward climb stops at the first
ancestor who is not blood of the ruling house, because a claim originates in a house. The
downward walk is not house-bounded, because a daughter's children belong to their father's
house and still inherit under every law but the agnatic one — which is exactly how a crown
passes between houses without anyone dying out. House-bounding the descent is the tempting
simplification and it silently converts every such succession into an extinction.

**Two consumers.** `Claimants` answers who may take the throne. `Kin` answers who is close
enough to it for the chronicle to keep following. Same walk, different filter.

**The second question is what makes the milestone tractable at all.** A house where everyone
marries and every couple has children grows exponentially — three children a generation over
ten generations is fifty thousand people per realm. Capping births bounds the count and
produces implausibly small families. What is capped instead is *proximity to the throne*: a
figure is married off, and a couple has children, only while they stand near the front of
their house's line. As the ruler's own children are born, cousins are pushed down and quietly
stop being written about. That is not a claim about who had children; it is a claim about
whose children a chronicle bothers to name, which is the right thing for this engine to
model, and it makes the figure table grow with the number of reigns rather than with the
number of generations.

**Four laws, one tree.** Agnatic, male-preference, absolute, seniority and election are five
traversals of the same structure, derived from government form with Tradition choosing among
the monarchical variants. Republics and oligarchies additionally hold office for a *term*,
which is the one place government form changes the rhythm of a chronicle rather than its
vocabulary — a republic electing a consul every eight years holds four times the successions
of a monarchy over the same span.

**Where the calibration fights back.** Two failures were the same shape as M4's, and both
looked like sound modelling right up until a long run was inspected:

- **A house out of power stopped existing.** Ranking only against thrones currently held
  meant a house that lost one could never marry, never have children, and so could never
  return — five of eight founding houses froze at one or two members. Dormant houses now get
  a much smaller budget: followed at the head of their line and nowhere else.
- **Per-court ranking is a runaway; per-house ranking starves.** Ranking a house once per
  throne it holds gives a house with five crowns five times the fertile couples, and since a
  larger house wins more elections, that compounds — three centuries ended with two families
  of two hundred and everyone else extinct. Ranking once per *house* fixes that and creates
  the opposite failure: houses consolidate, the number of houses falls, and with it the whole
  tracked population — eight centuries ended with two houses and fifty living people in the
  world. The budget has to be per court, so the world follows a number of people
  proportional to the number of realms; the compounding is dealt with where it actually
  happens, in the ballot, which passes over a house that already rules elsewhere. That is
  also why historical elective monarchies balanced against dominant houses.

**Extinction is detected at the graveside**, not when a throne next falls vacant. A house
that has already lost power is never asked for an heir again, so leaving the check to
succession means the houses that fade quietly — much the commonest way a family ends — are
never recorded as ending at all. Note the distinction the check turns on: a house with no
*eligible* claimant is not extinct. An agnatic house reduced to daughters has plenty of
living members and still cannot produce a king, and those daughters carry their father's
claim into another house's nursery.

**Mortality is now the young end of the curve as much as the old.** Rulers were the only
people who existed before M5, so the curve started at twenty. A flat curve through infancy
means every heir born survives to inherit, so no house ever fails and no throne passes
sideways — the succession machinery would be entirely correct and never exercised. Roughly a
fifth in the first year and a quarter before five, where pre-modern populations actually sat,
is what makes an heir predeceasing their father happen at a believable rate. The adult rate
sets reign length and through it the whole event volume of a chronicle.

### Figure deaths: provenance before variety

The first mortality model answered *when* figures died and barely answered *how*. Every
living figure faced the age curve every year; a death below fifty-five was labelled illness
and one above it old age. Plague used the same illness label, disasters touched anonymous
population only, and battles could kill only the current ruler. On seed 42 that produced
800 illness-or-age deaths out of 825, while assassination and accident existed as enum values
with no path that could ever produce them. The output was internally consistent and much less
varied than the world it described.

**A cause now belongs to the system that caused the death.** Plague records `Plague`, a
capital disaster records `Disaster`, a commander lost after a battle records `Battle`, and
personal incidents happen before the biological mortality pass. The lifecycle does not roll a
death and decorate some fraction of its results with colourful labels. That would change the
story without changing the model; provenance makes the story a report of what actually ran.

The categorical cause remains deliberately small and filterable. A separate optional detail
carries the particular form when the originating system knows it — the named plague, wildfire,
or a riding accident. This is why export schema 8 adds `deathDetail` rather than multiplying
the enum into one value per plague name and disaster kind.

**Exceptional deaths require exposure:**

- Figures have a realm residence, not a continuously simulated street address. A disaster
  therefore reaches them only when it strikes the capital, the one settlement where the court
  can honestly be placed. Its population severity becomes a much smaller per-courtier risk, and
  the disaster event links every named casualty so their page retains the event that killed them.
- Political violence considers the ruler, a regent and the strongest adult resident claimant,
  and only where a credible claimant exists. Aggressive and wartime courts are more dangerous.
  Poisoning is likelier at restrained courts and direct assassination at aggressive ones. A
  murder names a suspect only from people the court already had reason to fear — the claimant,
  a lately disgraced officer, or an enemy ruler in a war being fought — and even then some
  deaths stay as unknown hands. Living spouse, parents, children and siblings are indexed on
  the death so it appears in their chronicle; they carry a short blood-debt that keeps the
  same plot dangerous to them, and a named suspect at that court may later be executed for it.
  The realm takes it as a grievance, not a calamity: this was done inside the court.
- Adult figures face a very small accident risk, scaled by the culture's martial and travelling
  tendencies. Accident details are flavour attached to an event the system actually rolled.
- When a ruler does not command in person, the court may appoint an adult resident dynast.
  Commander fatality remains 14% for a defeated commander and 3% for a victor, so more figures
  can acquire military lives without every engagement becoming a dynastic decapitation.

The calibration target is not equal shares. Most people in a multi-century court record should
still die of illness or age; battles, disasters and murder are memorable partly because they
are exceptional. The test contract is that all supported causes are reachable across several
standard seeds, exceptional deaths are visible but bounded, and ordinary mortality remains the
majority.

Measured across seeds 2, 7, 11, 42 and 99 at 300 years: **4,363 deaths, 92.7% illness or
old age and 7.3% exceptional** — 82 in childbed, 70 by accident, 58 in battle, 37 by named
plagues, 36 executions, 20 assassinations, 9 poisonings and 8 in disasters. Of 604 named
battle commands, 216 went to figures who were not rulers at the time. Seed 42 itself records
every supported cause and remains close to the aggregate at 7.9% exceptional deaths.

### Regnal numbers, and what M5 did to naming

M3 accepted that names are not unique, reasoning about "a culture's few dozen settlements".
M5 took a world from eighty named people to over a thousand, and that reasoning no longer
covers the regime: **over half of all figures now share a name with someone else in their
culture**, and in an 800-year run **43% of reigns belonged to a realm that had already had
another ruler of the same name**. A line of succession reading *Stein, Gunn, Stein, Vella,
Stein* is unreadable.

The fix is the one every real chronicle uses. A ruler who shares a name with a predecessor of
the same realm is numbered at accession, and the first of the name is numbered retroactively
when the second appears — which costs nothing, because events carry ids and resolve names
when they are rendered. Numbering depends on who ruled rather than on the order names were
requested, so it keeps the property `INameGenerator` exists to protect.

It deliberately fixes only the case that matters. Two unrelated cousins sharing a name is
what real onomastics looks like, and the viewer distinguishes them by dates and house.

### Offices: what a court does with the people it already has

> **Built**, after M12. The measurements below were of the world before either landed, and the
> numbers attached to the proposal were estimates; *What it cost* at the end records what the
> build actually produced and the four places it disagreed with this design.

M5's attention budget breeds a court full of people and finds work for exactly one of them.
On seed 42 at 300 years the chronicle holds 1,107 figures, of whom 831 reach sixteen and
**658 — 79% of the adults — never hold an office of any kind**. Three hundred and eighty of
those are dynasts: the cadets the budget deliberately produces so that houses do not fail, and
then has nothing to do with. Between them they live 20,813 recorded years past sixteen in
which nothing happens but a marriage, some children, and a death. The entire title vocabulary
is six strings — Chief 59, Archon 51, Consul 41, King 23, Hierarch 16, Regent 8 — and every
one of them is a head of state or a stand-in for one.

So this is not a request for more people. It is a use for the people the world has already
paid for, and the reason to expect it to be cheap.

**An office has to change what some other system does.** The standard is the one
`CultureValues.Tradition` failed until M4: a field read by nothing is decoration, and
decoration in a chronicle reads as noise. Four offices earn a place, each because some system
is currently answering its question badly or has no way to ask it.

| Office | Held over | Read by | What it replaces |
|---|---|---|---|
| **Marshal** | a realm | `Warfare.Commander` | a fresh roll over kin at every battle, so nobody accumulates a military life |
| **Governor** | a settlement | disasters, plague, sackings, expansion | figures having no address finer than a realm, so only the capital can reach them |
| **High Priest** | a faith, within a realm | `ReligionSystem` | `Preacher` — "the oldest living adult not on the throne", which is a placeholder and reads as one |
| **Consort** | a realm | `Diplomacy.MarriedIntoTheHouseOf`, regency | a dynastic tie that counts the same whether it is the king's marriage or a third cousin's |

Rejected for exactly the reason they are tempting: steward, chancellor, spymaster, court
physician. Nothing would read them, and an office nothing reads is a title generator.

**Consort is the weakest of the four and should be held to a stated bar.** Two hooks justify
it, and if neither survives implementation it should be cut rather than kept for flavour.
First, a *crowned* consort's tie to their birth house counts for more than any other marriage
between the two houses, which turns today's all-or-nothing dynastic warmth into something that
tracks whose marriage it actually was. Second, a crowned consort who outlives the ruler is the
dowager, and a dowager regent is an *appointing authority* — the queen mother naming her own
kin marshal is the sort of thing chronicles are made of, and it falls out of this design
without an intrigue model to support it. Note also what the office explains by its absence: a
republic does not crown a consul's wife, so a republic's chronicle has no queens, and that is
content rather than an omission.

#### The record: an office, not a string

`TitleHolding(Title, CivilizationId, FromYear, ToYear)` is nearly the right shape and cannot
express the four things this needs: what kind of office it is, what body it is held over, who
granted it, and why it ended. It becomes:

```csharp
public sealed record OfficeHolding(
    OfficeKind Kind,        // what systems read
    string Title,           // what the chronicle says: Marshal, Strategos, Warlord
    EntityId CivilizationId,// the realm the office sits in — never None
    EntityId ScopeId,       // the settlement or faith, where the office is over one
    EntityId GrantedBy,     // the ruler or regent who named them, None if chosen internally
    string Claim,           // "by the king's mandate", "by the town's own council"
    int FromYear,
    int? ToYear);
```

The string title stays, because "Marshal" in one culture and "Warlord" in another is the
cheapest character this engine buys. The enum is what systems branch on, and the split is
load-bearing rather than tidy: `EntityPages.tsx:618` currently identifies a reign with
`titles.find((title) => title.title !== 'Regent')`, and that line silently starts returning
marshalships the day a second non-ruling office exists. `Lists.tsx:841` has the same problem
with its Ruled / Never ruled filter. Adding offices without adding a kind would not break the
viewer loudly; it would make it quietly wrong, which is worse.

`Claim` is borrowed from `Houses.Enthrone` deliberately. A coronation is far more readable for
saying which rule produced it, and an appointment is the same: "by the king's mandate" and "by
the town's own council" are the whole difference between two governorships that are otherwise
identical rows.

#### Three ways a seat is filled

This is the substance of the design, and the part that makes two realms' appointment histories
read unlike each other.

- **Mandated.** The ruler names a holder from the court. The appointment is personal to the
  ruler who made it and lapses when their reign does — new king, new marshal.
- **Internal.** The body chooses its own: a town's notables, a faith's clergy. The holder is
  usually not a dynast, and serves until death.
- **Customary.** The office runs in a family. The last holder's heir takes it and the crown's
  part is to acquiesce; it ends only on death or on that line failing.

Defaults by office, before circumstance moves them:

| Office | Leans | Because |
|---|---|---|
| Marshal | mandated | an army is the one thing no ruler delegates by custom |
| Governor | contested — this is where the interesting decision lives | see below |
| High Priest | internal, customary at high Tradition | a faith that lets the crown name its priests is a faith the crown has absorbed |
| Consort | mandated by definition | it is the ruler's own marriage being recognised |

**What decides a governorship** is four things the engine already knows and one it does not.
The crown's inclination to mandate rather than delegate rises with the ruler's own hand
(below), falls with the culture's Tradition — a people attached to its own customs resents an
appointee — rises while the realm is at war, falls with distance from the capital, and rises
sharply for a settlement taken in war within living memory. A city is worth a court
appointment and a village is not worth the journey, so the office is only filled at all above
a size threshold, plus wherever the crown has a specific reason. That threshold is the same
line `MaybeFortify` already draws at Town, which is not a coincidence worth hiding: it is the
size at which this engine starts treating a place as somewhere that has interests.

The capital is governed by whoever holds the throne, in person. It gets no governor.

#### One dial for the ruler, and not a personality system

"Depending on that leader's desires" needs a leader who has any. Figures have no traits at
all today; behaviour is entirely cultural, which explains why *realms* differ and leaves
nothing to explain why one reign differs from the next in the same realm.

One scalar: `Figure.Centralism`, in [0, 1] — how much this person insists on choosing. Rolled
in `Houses.NewFigure` from a fork keyed on the figure's own id, the
`rng.Fork("faith", id.ToDiscriminator())` pattern, so it cannot depend on how many people were
born before them. Its mean comes from government form (a chiefdom's chief has little machinery
to appoint with; a monarchy or theocracy has plenty; a republic distributes by construction)
and the figure varies about that mean by a modest spread.

**One field, and the discipline is in refusing the second.** A five-trait personality record is
the obvious next thought and nothing would read the other four. Anchoring to the culture's mean
rather than rolling free is the other half: independent rolls per ruler make a line of
succession read as uncorrelated noise, where an anchored roll reads as "this people centralises,
and this king unusually so", which is the sentence worth being able to write.

#### Candidates are the people the chronicle already follows

The pool for a mandated office is kin — adult, living, resident in the realm, not the ruler —
which is the same walk `Warfare.Commander` already does through `Succession.Kin`.

**Standing below the front of the line is a qualification, not a disqualification.** The heir
is needed at home; a fourth son is precisely who gets an army or a colony. That inverts the
rank test the household system uses to decide who stops being written about, and it is the
whole reason this feature pays for itself rather than costing: the same 380 idle dynasts the
budget already produces become the candidate pool, at no addition to the figure table.

**A body invents its own only when the court will not do.** An internally-chosen governor is
by definition not a court dynast, so where no candidate exists — or the fill mode says the town
chooses — a local notable is created, of no house, exactly as `MatchAtHome` already invents
consorts. That cannot compound: `HouseholdSystem.Marriageable` refuses anyone with
`DynastyId.IsNone` already, so invented notables hold an office, die, and are replaced without
ever entering a nursery. The guard exists; this design only has to avoid reaching around it.
The bound is one holder per seat, so invented figures scale with settlements above the
threshold and faiths, neither of which compounds.

#### An office never moves a figure between realms

`Figure.CivilizationId` is untouched by this entire system. That is an invariant rather than a
detail: `HouseholdSystem.WhoMoves` documents what happened the last time a figure was moved
carelessly — three realms in a three-century run governed by a corpse for over a century each,
and nothing in the chronicle said so because the events simply stopped.

What an office over a place changes is a new field, `Figure.ResidenceSettlementId`, defaulting
to the realm's capital. This is what a posting *means*, and it repairs a compromise already
recorded above under *Figure deaths*: a disaster reaches a figure only when it strikes the
capital, "the one settlement where the court can honestly be placed". A governor can honestly
be placed in the town they govern. A governor therefore dies in the sack of their own city, in
their own city's plague, and in its earthquake — three exposures that exist and cannot currently
reach anyone outside a capital.

#### Founding parties

`ExpansionSystem` conjures 70 settlers from nowhere and nobody leads them. Three changes, all
of which the user-facing feature needs anyway:

- The party is **drawn from a real parent settlement** — the nearest active one of the realm to
  the target region — and deducted from its population. Expansion currently costs nothing,
  which is why a realm can seed a continent without ever feeling it.
- It is **led by a named figure** where the court can spare one: an adult dynast ranked below
  the fertile front of the line, or, failing that, a notable of the parent town.
- The leader becomes the colony's first governor, `Claim` = "by the founding of the town".

The founding stays one `SettlementFounded` event with the leader in `extra` and two new data
keys, mirroring what `SettlementAbandoned` already does with `resettled` and `refuge`:

```
"{subject} was founded[ by {object}][, {data:settlers} of them out of {data:from}]."
```

The `OfficeGranted` for its first governor follows immediately, so the two read consecutively —
the same pattern `SettlementPromoted` and `SettlementSpecialized` already rely on.

**The second-order effect is the one worth wanting and is deliberately not built here.** A
cadet planted in a colony, whose children are born there, is a branch of a house with a seat
that is not the capital — which is where a breakaway realm comes from. This design creates that
state and does nothing with it. Naming it now is what stops someone modelling secession later
by inventing a rebel from nowhere.

There is also a pleasing loop available and worth taking: a court with adult dynasts and no
offices to put them in has a reason to send one out. Expansion pressure currently comes only
from population per settlement, and "the king has three grown brothers and one throne" is a
historically better answer than most of what is already in that formula.

#### When an office ends, and what gets written down

Four endings: the holder dies (already handled — `Figure.EndAllTitles`, and M8 has already paid
for getting that wrong once); a mandated appointment lapses with its granter's reign; a holder
is dismissed in disgrace; or the body itself ends — the settlement is abandoned, the faith
fades, the realm falls.

**An appointment lapsing with its granter is not an event.** This is the volume decision and it
should be made before anything is written, not after the first run is inspected: recording both
ends of every office roughly doubles the events this feature adds and the second one carries no
information the next grant does not. Deaths already have an event. Only grants and dismissals
are recorded.

Dismissal wants a cause the model actually has: a marshal who loses badly, a governor whose
town is sacked or falls into famine. Scaled by the court's aggression, as political violence
already is — and a disgraced marshal is then exactly the kind of figure `FigureIncidentSystem`
should be able to reach, which is the connection that makes `Execution` reachable for somebody
who is not a failed claimant.

Two new event kinds, in the figures block, leaving 322–329 free:

```
OfficeGranted = 320   "{subject} was made {data:office}[ of {object}][ at {location}][, {data:claim}]."
OfficeRevoked = 321   "{subject} was stripped of the office of {data:office}[ of {object}][, {data:cause}]."
```

#### What it costs the chronicle

Seed 42 at 300 years currently writes 3,590 events across 190 coronations and 64 term endings.
**Estimated**, on one holder per seat and the lapse rule above: roughly 200 marshalships, 250 to
400 governorships, 80 high priests and 90 consorts — **600 to 800 grants, or +17% to +22% on
today's event count**. That is affordable and it is not negligible, so the levers should be
known in advance: the governor size threshold, whether term-limited governments re-appoint on
every term (they should not — eight-year churn across every office is the single likeliest way
this reads as bureaucracy), and whether internal appointments are recorded at all in places the
crown never touched.

#### Where the calibration will fight back

**Predictions, not measurements.** Five, in the order they seem likely to bite:

1. **Republics and oligarchies churn.** A consul standing down every eight years re-appointing
   every office is four times a monarchy's turnover, and offices are the wrong place for a
   government form to express itself — it already expresses itself in the succession rhythm.
   Term governments should lean internal, which is also the historically apt answer.
2. **A standing marshal collapses the variance of who commands.** Today 216 of 604 named
   commands went to non-rulers, spread across whoever the per-battle roll found. One marshal per
   realm concentrates that onto one person who either dies in his first season or appears
   undefeated for thirty years. The marshal should be a strong candidate in
   `Warfare.Commander`, after the existing government-and-aggression roll for the ruler taking
   the field in person — not a short circuit past it.
3. **Governor grants drown the chronicle.** Thirty-eight settlements at Town or above at the end
   of a 300-year run, each turning over every twenty years, is the largest single contributor to
   the estimate above and the least informative event in it.
4. **Offices become a second attention budget, competing with the first.** The rank map is built
   once a year and read by marriage and birth; an office pass that also walks `Succession.Kin`
   for every realm is a second traversal with its own idea of who matters. They must agree, or a
   cadet will be simultaneously too remote to marry and close enough to command an army.
5. **The viewer's figure filters silently change meaning.** "Ruled" becomes "held any office" and
   nobody notices for a milestone. This is the cheapest of the five to prevent and the easiest
   to forget, because nothing fails.

#### The test contract

- Every office kind is reached across the standard seeds, and every fill mode with it — a purely
  mandated world means the culture inputs are not connected to anything.
- No grant to a dead, absent, under-age or already-seated holder; no two holders of one seat.
- Offices close on death — extend the existing `MortalityTests` check that no title outlives its
  holder, which is the assertion that caught the three-century regent.
- No office-holder's `CivilizationId` changes as a result of holding it.
- Invented notables never acquire children, which is the assertion that the existing
  `Marriageable` guard is still doing its job.
- Figure-table growth stays linear in reigns: the count at 600 years is within a stated factor
  of the count at 300, as it is today.
- `DeterminismGuardTests` covers any new per-realm map, which must be a `DetMap`.

Export schema goes to 9: `ExportTitle` gains `kind`, `scopeId`, `grantedBy` and `claim`, keeping
`civilizationId` so existing viewer reads survive; `ExportFigure` gains
`residenceSettlementId` and `centralism`. The golden fingerprint changes and must be
regenerated — this alters every history from year one, since `Houses.NewFigure` draws a
disposition for everyone born.

#### What this deliberately does not do

No councils and no factions. No competence or skill ratings on office-holders — a marshal who
wins is a marshal who was lucky, and the chronicle cannot tell the difference either. No
factional intrigue: an office roster is still not evidence of a plot. Murders later gained a
bounded form of it from state the court already had — a claimant, a disgrace, a wartime enemy —
without turning offices into factions. No revolt, no secession, no provinces spanning several
settlements. Each of those wants this state to exist first, which is the argument for building
it plainly now rather than in the shape some later feature might want.

#### What it cost, as built

Seed 42 at 300 years: **451 grants and 18 disgraces against 4,162 events, 11% of the chronicle**
— inside the 600–800 estimate and at the low end of it, because the fill roll spreads a reign's
appointments over several years rather than filling every vacancy the moment it opens. The world
is otherwise unmoved: across six seeds, cities 102 → 103, active settlements 356 → 354, realms
standing 37 → 36. Figures rise 13.8%, which is the one-time cost of the seats themselves and not
a change in growth rate — doubling the run still only doubles the count, as it did before.

The offices are read, which was the standard set for them. Of 64 named commands on seed 42, 20
went to a sitting marshal; four governors died of plague in the towns they governed, a death
that could not previously reach anyone outside a capital; and schisms are now preached by a
realm's own senior cleric rather than by whichever adult happened to be oldest.

Four places the build disagreed with the design:

- **Founding parties needed a floor on the town they leave.** Deducting settlers made expansion
  cost something, which was the point — but without a minimum left behind, a realm reduced to one
  struggling village would send parties out of it until the abandonment threshold finished it.
  Expansion is meant to be a symptom of success, and it had become a way for a failing realm to
  kill itself.
- **A colony's first governor breaks the size threshold on purpose.** Governorships are for towns
  and a colony of seventy is not one, but somebody led those people there and is who a chronicle
  names. When they die the place governs itself until it grows into the threshold, which turns out
  to be the honest shape of frontier administration rather than the exception it looked like.
- **A governed town promoted to capital kept its governor.** Capitals move — the succession system
  repoints a realm whose seat was abandoned or taken to its largest surviving settlement, which is
  exactly the town most likely to have had one sitting in it. The lapse pass now checks for it.
- **Two test invariants were stated too strongly and failed correctly.** A crown is inherited
  rather than served, so the service-age requirement cannot apply to a child on a throne under a
  regent. And a figure of no house holding an office is not necessarily an invented notable: a
  widowed consort made regent for her own child is exactly the dowager path this design wanted,
  and she has children by definition.

One prediction landed and one did not. Governor grants are indeed the largest single contributor
to the volume, as expected. But the marshal did **not** collapse the variance of who commands —
capping a standing marshal at three fields in four left non-rulers a wide spread of commands,
because a realm fights on more than one frontier and a marshal cannot be at both.

#### What a review of it found

Six things, and the pattern in them is worth more than any of them individually: **every one was
invisible to a green test suite**, and three were invisible because a test asserted something
adjacent to what it claimed.

- **A governor was never reached by anything.** The exposure a residence exists to create was
  wired to disasters alone, which fire roughly once in three worlds on a governed town — across
  five seeds no governor had ever died of one. The test said otherwise because it counted deaths
  by "disaster *or plague*", and plague is modelled at the realm level and had been reaching
  governors since long before offices existed. It passed on a mechanism it was not testing.
  Sacking, which the design named first and which had been left out entirely, is the right
  exposure: a sack is aimed at a particular town by an army that has just carried it, so it
  coincides with a governor far more often and reads better when it does.
- **A fallen realm kept its officers.** `Realms.Fall` ended the ruler's office and nothing else,
  and the release pass walks only standing realms — so a dead realm's marshal and governors held
  their posts for the rest of the run. Exactly the shape of the regent who was recorded as
  governing for three centuries after he died, and found the same way: an invariant test noticing
  a figure holding an office of a realm they no longer lived in.
- **Two sovereigns married to each other kept their own courts, and the consort office claimed one
  of them anyway.** `Enthrone` makes a deliberate exception for a spouse who holds a throne of
  their own; recognising them as a consort regardless gave one figure an office of a realm they
  had never lived in, re-granted every year as the release pass threw it straight back. The
  release pass was also scanning only each figure's *newest* open office, which is unambiguous
  only while nobody can hold two — a property of the grant rules rather than of that loop.
- **The consort's second hook was never built.** The design set an explicit bar — two consequences
  or cut the office — and shipped one. A crowned consort's tie to their birth house now outweighs
  a third cousin's marriage, which is what turns all-or-nothing dynastic warmth into something
  that tracks whose marriage it actually was.
- **Wartime never entered the fill decision**, though the design named it among the inputs.
- **`ResidenceSettlementId` was never exported**, though the design said to export it.

**And residence is now kept for everyone, not only for office-holders.** "At court" used to be
inferred from the absence of an address, which answers the question exactly as long as nothing
needs to know where an ordinary figure is. It follows a birth, a marriage, a crown and a posting;
a recalled governor takes his household back with him. Reading it goes through
`WorldState.ResidenceOf` rather than the field, because the stored value is allowed to go stale —
a town can be abandoned or taken with people living in it, and making every system that moves a
settlement chase its residents is the coupling the resolver exists to avoid.

**What was still open, and is not now:** `FillMode.Customary` was a value nothing produced, because
an office cannot run in a family until raised notables have one. M14 gave them one, and the third
mode is produced by `Offices.HeirTo` — see the section below.

### Notable households: what an office raises out of the population

> **Built**, in M14. The careers landed with M11; the families and `FillMode.Customary` landed
> together, because neither is worth anything without the other — an office cannot run in a family
> that was never allowed to exist. What the build changed about the plan is recorded at the end of
> this section.

**An office is filled from a house or from the ordinary population, and the population is the
larger door.** Of 279 appointed office-holders on seed 42, 104 came from a house and 175 were
raised. That ratio is right and worth keeping: a realm's marshals should not all be the king's
cousins, and the whole point of `Offices.Courtiers` skipping the front of the line is that the
people it does supply are cadets nobody else had a use for.

**What was wrong with the raised half.** They were invented at 26–45 whatever the office was, so a
high priest and a town's headman were the same age on average, and neither had done anything to
get there. An office is the end of a career and the age band is how long that career took: a
marshal has served (32–52), a high priest has risen through a temple (38–62, the slowest ladder),
a governor is established in their own town (30–55). Each now carries the door they came through
— soldiery, clergy, townsfolk — which is the difference between a figure and a placeholder.
Measured after: median age at appointment 52 for priests against 42 for governors.

**There is no birth event for these people and there cannot be.** The chronicle is append-only in
non-decreasing year order, so a birth forty years before the appointment that introduced them
cannot be inserted — the constraint `Houses.NewFigure` already records for anyone created grown.
What they have is a real birth year, worked back from the office, so a reader sees a life rather
than an entrance. Anything more would need the chronicle to accept back-dated entries, which is a
much larger change than it looks and would cost the property that events can be replayed in order.

#### The families, and the bound they need

**This is the one part of the offices design that can break M5's linearity, and it needs the same
trick M5 used.** `HouseholdSystem.Marriageable` refuses anyone of no house, which is exactly why
175 raised notables cost nothing today: they hold an office, die, and are replaced. Give each of
them a spouse and two or three children and the figure table gains about 56% — and if those
children then marry and breed, the growth is exponential, which is the failure the attention
budget exists to prevent.

M5 did not cap fertility; it capped *proximity to the throne*. The same move works one level down:
**a notable's household is followed while they hold office, and for a generation after it ends.**
Their children are recorded and are themselves extended only if one of them takes an office. The
extra population is then a level shift — one spouse and a few children per seat — rather than a
growth rate, and the same sentence justifies it that justified the original budget: this is a
claim about whose children a chronicle bothers to name.

**The generation of grace is the part worth arguing for.** Following a family only while the
office is held makes them vanish the year the holder dies, which is both wrong and useless: a
local family's standing outlives the post that gave it to them, and the whole reason to track
them is what happens *between* appointments. Twenty-five years is a child growing up, which is
the interval that matters, because it is the one in which the next holder could come from the
same household.

**And that is what makes `FillMode.Customary` reachable.** The third mode is "the office runs in a
family: the last holder's heir takes it and the crown's part is to acquiesce". It has been
unbuildable because raised notables had no heirs. With households it becomes the natural third
branch of `ChooseMode`, weighted by the culture's Tradition — which is where a hereditary local
gentry comes from, and eventually the pressure a centralising ruler pushes against.

**Where it will fight back**, in advance:

- **The share of raised holders is itself a dial.** Households make the raised path more
  expensive, so if the figure count runs hot the first lever is not the family model but the
  balance between `Courtiers` and `Notable` — a court that fills more of its own seats needs
  fewer invented families.
- **Customary succession can ossify a realm.** An office that always passes to the last holder's
  son stops being a decision, and a realm whose every seat is hereditary has no appointments left
  to read about. Tradition must weight it, not decide it.
- **Two attention budgets that disagree.** The rank map and the office-proximity rule will both
  be walked every year and must not contradict each other, or a person will be simultaneously too
  remote for the chronicle to marry off and close enough to inherit a governorship.

#### As built, and the three places the build disagreed

**One window, not two.** The design's sharpest warning was that the rank map and the office-proximity
rule would be walked every year and could contradict each other — "a person simultaneously too remote
for the chronicle to marry off and close enough to inherit a governorship". The build removes the
possibility rather than testing for it: `Offices.GraceYears` is one constant, `Offices.HeadsAHousehold`
is one predicate, and notable heads are ranked **into the same `DetMap` the houses are ranked into**.
There is one attention budget, and the same lookup answers for a king's fourth son and for a governor
raised out of a provincial town.

**Only the head is ranked, and that is the whole bound.** The spouse needs no rank, because `Bear`
already asks whether *either* parent is near enough; the children get none, so they are recorded, grow
up, and are not themselves extended. A child who takes an office becomes the head of a household in
their own right — the one door out, and the one the design named. The second guard is
`FindPartner`, which now refuses anyone of no house outright: a notable married into a dynasty would
put their children in a line of succession, after which they are ranked by proximity to a throne
rather than by the window that raised them, and the bound passes out of the office system's hands.

`FillMode.Customary` is tried only where the crown did not name somebody, which is what makes "the
crown acquiesces" true of the model rather than only of the prose — a ruler who wanted the seat has
already taken it. Tradition weights it from 0.15 to 0.70 and the governing person's Centralism scales
it down to as little as 0.35 of that.

Where the build disagreed with the plan:

- **The cost estimate was right, and arrives far more slowly than a level shift should.** The design
  budgeted "about 56%" more figures. Measured on seed 42 against the same seed without households:
  **+17.7% at 300 years, +40.5% at 600, +56.8% at 1200.** The reason is that notables scale with
  *seats* while dynasts scale with *realms*, and a world is still founding towns for most of a run —
  so the shift lands as the map fills rather than at once. The doubling ratios say it is a shift and
  not a bend: 2.23 at 150→300, 2.57 at 300→600, 2.42 at 600→1200, rising while the households fill in
  and then falling back. `OfficesRaiseTheFigureCountWithoutBendingItsCurve` moved its ceiling from
  2.6 to 2.9 for that transient, and still fails on a household that compounds.

- **The dial the design reached for first was not needed.** "If the figure count runs hot the first
  lever is the balance between `Courtiers` and `Notable`." It ran hot and the lever stayed where it
  was, because `HeirTo` turned out to be the same lever from the other end: a seat filled by an heir
  continues a household instead of minting one. The raised share fell from 175 of 279 appointments to
  154 of 301 without anything being tuned.

- **Ossification was the wrong thing to fear.** The design worried that an office always passing to
  the last holder's child stops being a decision. The measured share of appointments that run in a
  family is **2.8%** (45 of 1,617 across five seeds) — a rarity rather than a gentry, and the ceiling
  never binds. The limit is heir supply, not the roll: a notable enters the record *at* their
  appointment, at 30–62, so they marry late and their children are usually still short of sixteen when
  the seat next falls vacant. Giving a raised notable a family on arrival — which the same argument
  supports that gave them a career, since a marshal of forty-five with no wife and no children is the
  placeholder problem in a different place — would make the third mode ordinary rather than rare. It
  is not built, because it spends the figure budget this milestone has already spent.

### Rulers who react: a people, a person, and a recent past

> **Built**, ahead of *Offices* above and against the order originally planned. `Centralism`
> moved here with it: `Disposition` is the record both milestones read, so landing it once
> avoided building the same field twice. What follows is the design as written; *What it cost*
> at the end records where the build disagreed with it.

Offices decide who holds what. This decides how the holder behaves, and it is the larger of the
two. Today every decision a realm makes is read off its culture, which is fixed at worldgen and
never changes: `culture.Values.Aggression` decides whether war is declared, whether a city is
sacked, how hard the levy squeezes and whether a king takes the field in person. So a warlike
people declares war at the same rate in its first century and its ninth, under thirty different
rulers, having won every war or lost every war. There is no reign in the chronicle that reads
unlike the reign before it except by accident of dice.

**Three layers, in order: who they are, who this one is, what just happened.**

```
Effective(civ) = culture.Values
                   .BlendToward(ruler.Disposition, Latitude(civ, ruler, year))
                   .ShiftedBy(civ.Fortunes)
```

#### The worked example, because it is the whole design

An aggressive people, a king who is not, and a war just lost. Culture aggression 0.78. The
king's own, 0.31. Latitude for a monarchy, mid-Tradition people, a king twenty years on the
throne and inclined to insist: 0.42. Blended: **0.58**. Ten years of weariness from two lost
battles and a sacked city: 0.6, which discounts aggression by a third of itself. Effective
aggression: **0.46**.

`DiplomacySystem`'s war roll is `Lerp(0.3, 1.6, aggression)`. At the culture's own value that
multiplier is 1.31; at the effective one it is 0.90. **The realm declares roughly a third fewer
wars while this king lives and the memory holds** — and climbs back when he dies and a warlike
nephew is crowned, or sooner if the weariness decays before he does. That is a chronicle beat
that cannot happen today at all.

#### One disposition record, and it is the culture's own shape

The ruler's dials are *the same dials the culture has* — Aggression, Expansionism, Piety,
Tradition, Mercantile — plus `Centralism` from the offices design and one addition below. This
is the decision the rest of the design hangs off, and the alternative is worse in a way worth
stating: a separate ruler-trait vocabulary (Bold, Cruel, Scholarly, Pious…) means every system
that wants to consult it needs a new branch mapping traits onto behaviour, and thirty such
branches is thirty places to disagree about what "bold" does.

Same shape means the blend is one function and **no system needs a new branch at all**. The
call sites change from `world.CultureOf(civ).Values` to `world.ValuesFor(civ)` and every one of
them becomes reign-aware in the same commit.

**`Learning` is the sixth dial, added to both culture and disposition**, and it is what "books
because they want knowledge" requires. `ArtifactSystem.Appetite` currently reads Tradition and
Piety, and `Choose` treats a tome as one of three things an ordinary town might make — so books
in this world are essentially a dice roll with no motive behind them. Learning gives commission
of tomes a patron, biases `Choose` toward tomes at a scholarly court, and raises the copying
rate in `Tomes.Distribute`. It is the one new axis; the other five already exist.

#### What a ruler may move, and what belongs to the people

There are 30-odd live reads of `culture.Values` in the engine, and **they must not all become
effective values**. The line to draw:

> A ruler moves **decisions**. A people carries **dispositions**.

| Takes the ruler's hand | Stays the culture's |
|---|---|
| `DiplomacySystem:430` declaring war | `PopulationSystem:183,186` how a people farms and trades |
| `Warfare:545` sacking a taken city | `ReligionSystem:126,150,262` conversion pull, resistance, schism |
| `Warfare:480` taking the field in person | `SettlementLifecycle:158` patience with a dying town |
| `Diplomacy:219` the levy fraction | `SuccessionLaw` — see below |
| `ExpansionSystem:56` founding a colony | `ReligionSystem:505` a new faith's fervour |
| `SettlementLifecycle:205` raising walls | `TradeRouteSystem:229` whether merchants use a road |
| `ArtifactSystem:91` commissioning things | `DiplomacySystem:236,246,247` relation drift |
| `ReligionSystem:353,359` founding holy sites | `FigureIncidentSystem` court violence |
| `DiplomacySystem:488,507` relic claims, holy war | |

**`SuccessionLaw` must stay cultural, and it is not a close call.** It derives from government
form with Tradition choosing among the monarchical variants. A ruler who could move Tradition
could change how their own successor is chosen, mid-reign, by having opinions — agnatic one
year and absolute the next. Constitutional change is a real thing to model one day and it is
not a side effect of a personality.

Relation *drift* stays cultural for a calibration reason rather than a philosophical one:
relations are slow accumulators read every year by every neighbour, and letting each new
coronation jolt every bilateral standing in reach would make alliances unreadable. The
*decisions* taken on the back of those relations are where the ruler shows up.

#### Latitude: how far one person can bend a people

```
latitude = Base(government)                        // chiefdom .45 → republic .20
         * Lerp(1.25, 0.65, culture.Tradition)     // a traditional people bends less
         * Lerp(0.50, 1.00, min(1, reign / 15))    // a new ruler has bent nothing yet
         * Lerp(0.75, 1.25, ruler.Centralism)      // and some insist harder than others
```
capped so no reign displaces more than about 60% of the distance to the culture's value. A
consul serving eight years in a traditional republic barely moves the realm; a chief of a
pragmatic people, thirty years in and centralising, moves it a long way. That is the same
`Centralism` the offices design introduced, which now has two consumers and clears the
read-by-nothing bar on its own.

**During a regency the regent's disposition applies, at reduced latitude** — which is what
makes a dowager regent's decade legible as her decade rather than as a gap between reigns.

#### Fortunes: the recent past, kept by the systems that caused it

Four decaying scalars on the civilization, in the spirit of `DeathCause` — written by whichever
system caused them, at the moment it happens, rather than inferred afterwards by walking the
chronicle:

| | Fed by | Meaning |
|---|---|---|
| `Weariness` | battles lost, own casualties, settlements sacked | the realm has been bled and knows it |
| `Calamity` | plague, disaster and famine deaths | the realm has been hurt by something it cannot fight |
| `Triumph` | battles won, territory taken | it is going well and everyone can feel it |
| `Grievance` | territory lost and not regained | the humiliation that outlives the exhaustion |

All four decay geometrically on a living-memory half-life of about twelve years, so a defeat
governs a decade and is a footnote in three. **Weariness and Grievance are deliberately
separate** and pull opposite ways: being beaten exhausts a realm and being humiliated angers
it, and a model with one scalar has to pick one, which is why "we lost, so we will never fight
again" and "we lost, so we will fight until we get it back" are both wrong on their own.

The shifts, applied after the blend:

- Weariness pulls Aggression down and Mercantile up — a spent realm trades.
- Grievance pulls Aggression up.
- Calamity pulls Expansionism down and **Piety up** — which is the first time a disaster or a
  plague in this engine has any consequence beyond the people it kills, and it is the correct
  one: catastrophe drives people to the temple.
- Triumph pulls Expansionism and Aggression up, mildly. Success is its own argument.

#### One answer per year

Effective values are computed once at the top of the year and stored on the civilization,
exactly as `StateReligionId` already is and for the same reason recorded there: every judgement
made within one year should be made against the same answer. A war declared in spring and a
colony founded in autumn are judged by the same king in the same mood.

The consequence to accept deliberately: a ruler crowned in autumn takes effect the following
spring, because succession runs late in the tick and the year's values were settled before it.
That is a year's lag on a thirteen-year average reign, and the alternative — recomputing
mid-year — reintroduces exactly the ordering hazard the annual sync exists to remove.

This wants a new first system in the order, `crown` or `disposition`, running before
`population`. It is cheap: a handful of lerps per realm per year.

#### The electorate votes for the ruler it wants

This is where the user-facing request lands most directly. The realm has a **wanted
disposition**, derived and stored nowhere:

```
wanted = culture.Values
           .ShiftedBy(civ.Fortunes)         // the same shifts, applied to what a people asks for
           .PiousBy(state faith's Fervour)  // a fervent establishment wants a devout ruler
           .CentralisedBy(Weariness + Calamity)   // crisis wants a strong hand
```

`SuccessionSystem.Elect` currently draws over `BallotWeights = {0.45, 0.27, 0.17, 0.11}` by
claim order alone. It becomes `BallotWeights[i] × Affinity(candidate.Disposition, wanted)`,
where affinity is one minus the mean absolute distance across the dials, mapped into a modest
multiplier — roughly 0.5× for a candidate the realm does not want to 1.6× for the one it does.

**Affinity must not overwhelm claim order, and this is the sharpest calibration risk in the
whole design.** Push the multiplier range too wide and an elective realm stops being dynastic:
the ballot becomes pure trait-matching, the fourth-placed claimant wins routinely, and the
entire M5 apparatus of houses and lines of descent stops mattering in exactly the governments
that were meant to showcase it. Claim strength must remain the dominant term with affinity as
the thumb on the scale.

**Monarchies get the same effect through the machinery that already exists.** A disputed
succession currently resolves on a flat `StrongerClaimPrevails = 0.7`; nudging that by the
rival's affinity means "the realm backed the brother who promised war" happens under
primogeniture too, without a second system and without a peasant ever casting a ballot in a
kingdom.

#### The loop this leaves open on purpose

Divergence — how far a reign's effective values sit from its culture's — is derived, stored
nowhere, and currently read by nothing. It is named here because it is what a revolt system
reads, and because the deferred half of the user's request has two halves, not one:

- **The people push back.** Sustained divergence, plus sustained Weariness and Grievance, is
  unrest. A ruler far from their people for long enough is deposed by them rather than by a
  rival claimant — which is a kind of `RulerDeposed` the engine can already record and has no
  way to produce.
- **Or the people come round.** A culture's values could drift slowly toward a long line of
  rulers who all pulled the same way: nine generations of warlike kings make a warlike people,
  and the culture that was fixed at worldgen stops being fixed.

Those two are the same feedback loop seen from either end, and building either one without the
other gives a world that only ever revolts or only ever converges. Neither is in scope here.
What is in scope is producing the divergence they both read.

#### Where the calibration will fight back

**Predictions.** Four, and the first is the one that decides whether this feature is worth
having:

1. **Reign-to-reign whiplash.** Every dial re-blends on every coronation, and with a
   thirteen-year mean reign a realm could change character six times a century. That is not
   history, it is noise. The controls are latitude's reign-length term — a new ruler starts
   near their culture and diverges as they hold on — and the cap. If a chronicle reads as a
   realm with multiple-personality disorder, that term is where to look first.
2. **Fortunes as a death spiral.** Weariness lowers aggression, which lowers levies, which
   loses battles, which raises weariness. Every feedback loop in this engine so far has needed
   its sign checked; this one is negative on the war side and wants a floor.
3. **Every realm converges on the mean.** Blending toward a rolled disposition whose mean is
   the culture's own value is, over many reigns, a random walk that averages out — so the
   world's realms could end up more alike than they started, which is the opposite of the
   intent. Dispositions should be rolled with real spread and low latitude, not small spread
   and high latitude, even though both produce the same average displacement.
4. **The elective-realm failure above**, which is the one that quietly destroys an existing
   feature rather than merely failing to add one.

#### The test contract

- Effective values stay in [0, 1] and never sit further from the culture's than the cap allows.
- The succession law of a realm never changes while its culture is unchanged.
- Fortunes decay to negligible within a stated span of quiet years, from any starting value.
- A realm with high Weariness declares measurably fewer wars than the same realm at rest —
  asserted against the seed's own baseline rather than an absolute rate.
- Across the standard seeds, at least one reign diverges materially from its culture, and the
  distribution of realm characters at 300 years is no tighter than at year one (the convergence
  failure above, made into an assertion).
- Elections still favour the strongest claim in the majority of cases.
- Determinism: `Fortunes` is state on `Civilization` and exported; dispositions come from a fork
  keyed on the figure's own id, so they cannot depend on birth order.

Export goes with the offices bump: `ExportFigure` gains its disposition, `ExportCivilization`
gains fortunes and the year's effective values. The viewer can then show a realm's dials as
three numbers rather than one — *the people 0.78, the king 0.31, and 0.46 today* — which is
probably the single most legible thing this design produces for a reader.

#### What it cost, as built

Landed in four steps, the first two of which changed no history at all. `Pcg32.Fork` derives a
substream from the parent's immutable seed and consumes nothing from it, so both new rolls —
`Learning` on the culture's own stream, a figure's disposition on their id — could be added with
**all 3,590 events of seed 42, and its settlements, civilizations and dynasties, byte-identical**.
That is worth stating because it inverts the usual order of work: the fork discipline that exists
to stop unrelated changes perturbing each other also let the whole foundation be built and
inspected before anything was allowed to move.

Only the third step moved the world, and it moved it less than expected: **3,590 events to 3,645**
on seed 42, no realm lost, nothing runaway. Measured across twelve seeds when the succession
weighting landed on top: realms standing 81 → 84, houses standing 69 → 67, figures up 3.8%. Seed
42 itself loses a realm it previously kept, which is inside that variance rather than a signal.

Three places the build disagreed with the design:

- **`Learning` had to redistribute artifact patronage rather than add to it.** Adding a sixth
  positive term to `ArtifactSystem.Appetite` raised every realm's output by about a tenth, and
  the tome-circulation calibration caught it: making more books late in a run lowers the share
  that have had time to circulate. Lowering the floor by half of Learning's mean contribution
  keeps world volume where it was, so the dial changes *who* commissions rather than *how much*
  gets commissioned. A dial that silently doubles as a volume knob is not the dial it claims.
- **The claim-dominance invariant is about the extremes, not adjacent places.** The first version
  asserted that no claimant could be lifted over the one ahead of them, and it failed immediately
  — correctly. Preference *must* be able to lift the second claimant over the first, or the model
  cannot change the outcome it exists to change. What must never invert is the far ends: the best
  claim in the realm, unwanted, still outweighs the remotest of the four who is everything the
  realm hoped for. The test asserts it over the constants, so it holds for candidates no seed has
  produced yet.
- **A seed-pinned test went stale, as that kind of test does.** `FlavourTests` checked that a
  faith can be forgotten on seed 11, which lost exactly one; the perturbation stopped it. Faith
  fading is undiminished — five of twelve seeds lose one, seed 8 loses nine of sixteen — so the
  check moved to seed 8. A seed chosen for having a single qualifying event is testing that one
  history has not changed, not that a mechanism works.

Of the four predicted calibration failures, none has yet appeared. That is not the same as their
being wrong: reign-to-reign whiplash and convergence to the mean are both properties of a long
run rather than of a 300-year one, and neither has been looked for over eight centuries.

### Diplomacy and war: reach, not borders

The M6 deliverable was relations, alliances, named battles, territory transfer and
sackings. All five were written and correct for a day before a single war was declared,
and the reason is the most useful thing this milestone produced.

**Contact was defined as a shared border, and that is far too strict for these worlds.**
Eight civilizations on a 4096-unit map hold ninety-odd regions out of a thousand. On
seed 42 the first two territories to actually touch did so in **year 201**, and half the
pairs that ever met did so after year 245 — so a three-century chronicle contained
perhaps eighty civilization-years in which a war was even possible, and rolled none. The
mechanism was not mis-tuned; nobody could reach anybody.

It is also wrong on its own terms. Two realms with a day's ride of empty forest between
them knew exactly who each other were and fought accordingly: empty land is something
armies march through, not a wall. **Contact is now the distance between the nearest
settlements of two realms**, with friction full out to a few regions and fading to
nothing at 1600 units — a little under the range a realm can already supply a colony
over. On the same seed, seven of eight realms are in contact from year one and the
eighth sits alone across the map with an empty diplomacy page for three centuries, which
is exactly the right chronicle for where it was founded.

Everything downstream follows from the same change. The *front* is the enemy's territory
ordered by distance from ours, so battles are fought and provinces are ceded at the near
edge of a realm whether or not the two share a border, and one ordering answers both
questions.

**Relations are pulled toward a level, not accumulated.** Each pair has a natural
standing set by the things that do not change year to year — a shared culture, how close
they stand, a marriage between the two houses, how much each lives by trade, whether
they fear the same third party — and the opinion drifts toward it at 6% a year. A war's
terms are a step change on top, which then fades. That is what makes a grudge a grudge:
felt sharply, spent within a generation, leaving the two realms back at whatever their
geography always said. The first attempt summed yearly deltas instead; any constant
pressure saturates that at ±1 within a few decades, after which every neighbour is
permanently at war with every neighbour.

**Relations are directed.** Each realm keeps its own view and the two rarely agree. The
peace terms are where it earns its keep: the loser's opinion of the winner falls twice as
far as the reverse, which is what sends a beaten realm back for its province a generation
later. Note what that does *not* claim — the loser is not the colder of the two
afterwards, because the winner is usually the more aggressive realm and so structurally
the colder both before and after. What is asymmetric is the movement, not the level. A
test asserting the level was written first and fails; the one asserting the movement is
in `WarTests`.

**Alliances needed a term that is about somebody else.** Every civilization is founded
with a culture of its own, so the kinship term never applies, and warmth from trade and
marriage alone never reached the threshold — a milestone listing alliances among its
deliverables swore none in three centuries. Two terms fixed it, and both are the reason
alliances exist at all rather than padding: realms warm to each other for each **common
enemy** they both regard as hostile, and warm further while **fighting the same war on
the same side**. A pact sworn because two realms fear the same third one is a pact that
means something when the third one declares, because that is precisely who it will be
called against. Defenders' allies answer at 80%, aggressors' at 30% — a pact to defend is
the one everybody signs, and a pact to join somebody else's invasion is the one that gets
ignored.

**Wars had to stop being an oscillator.** Initiative was first given to whichever side
was ahead, which reads well and is wrong: the side attacking is the side giving up the
defender's advantage, so it is the side likely to lose the next battle, and the score is
shoved back across zero every time it crosses. Four wars in six ran to the exhaustion cap
and one of them fought seventeen battles. The aggressor now presses until it is a clear
battle behind, and only then does the defender counter-attack — so a war has a direction,
and whoever is winning goes on winning.

**Wars end two ways, and only one of them was implemented.** A decisive war ends because
somebody won. An indecisive one ends because both sides have had enough, and with only a
hard cap standing in for that, every indecisive war lasted exactly the cap. An exhaustion
ramp of 3.5 points a year gives the spread instead: median war length is six years, a
fifteen-year war is remarkable, and the cap survives only as a backstop for two realms
that cannot reach each other at all.

**A battle is not a peace.** Winning a siege sacks a town; it does not take it. Borders
move at the treaty and nowhere else, which is both how it worked and what makes the peace
the event a war is remembered for. Fortification finally does something: walls are worth
half again a defender's strength, which turns Aggression — which drives wall-building —
into a defensive trait as well as an offensive one, and gives a small realm a way to
survive a large neighbour.

**Armies are 4% of a realm's people, and only 55–100% of that reaches any given field.**
The levy fraction is what makes a large realm beat a small one, and therefore the only
thing that makes conquest run in one direction rather than being a coin toss. The
commitment spread is what stops it being arithmetic: without it two realms of similar
size fight the same battle every year and the larger eventually wins every war by
inevitability, which is most of what makes a war not worth reading about. A war's score
moves by the *margin* of each battle rather than by who won it, so one decisive siege can
settle a war that a dozen skirmishes would not.

**Casualties are spread over settlements, capped per settlement.** A levy is drawn from
everywhere, but proportional arithmetic will happily empty a hamlet that contributed
forty men, so no settlement loses more than a fifth of itself to one battle. Without the
cap a lost battle abandons villages that were never near it.

**Three calibration faults, all the same shape as M4's:**

- **Realms declared war as hamlets.** Four percent of a population of two hundred is
  eight men, and the first five battles in the world were fought at that scale — one
  ending in the sack of a hamlet by an army of eight. A realm now needs two thousand
  people behind it, which a founding seventy reaches in about sixty years, so the opening
  decades read as what they are: realms establishing themselves.
- **Everything got sacked.** Sacking on every victory at any settlement made a sack more
  common than one per two battles, which is precisely backwards for the thing a war
  should be remembered for. A settlement must be worth taking, and a war may sack a given
  place once — a town besieged year after year was otherwise sacked year after year, each
  entry smaller than the last, which reads as a loop rather than as a war.
- **A place was renamed mid-war.** Naming sieges after the town and field battles after
  the region meant a town sacked out of its tier stopped qualifying as a siege, and the
  next engagement at the same walls appeared under the region's name — so the chronicle
  read as though the war had moved. Battles are named for the settlement when there is
  one, and the ordinal counts engagements at the *place* rather than under an exact
  wording.

**Wars and battles are named by composition, not by a naming language.** Nobody names a
war in advance; chronicles call it after the province it ruined or the succession it
settled, and both are already entities the reader can follow. Battle names are therefore
not globally unique, because settlement names are not — two towns eight centuries apart
can both be Puolijoki, and a battle at each is genuinely the Battle of Puolijoki. That is
the same trade M3 made deliberately, and real geography makes it constantly.

**A realm ends the same way whichever thing killed it.** `Realms.Fall` is shared between
the settlement lifecycle, which ends a realm whose last village emptied against a failing
climate, and the peace table, which ends one whose last town was ceded. Two copies would
eventually disagree about releasing a dead realm's territory or closing its ruler's
title, and the symptom would be a chronicle that quietly stops rather than an error
anybody can find.

**None of it costs a terrain sample.** Every question these two systems ask about the
land — how far apart two realms are, how defensible a province is, which frontier is
worth taking — is answered from region statistics derived once when the world was built.
`WarTests` pins it by running the same world with the war systems removed and comparing
sample counts, because the obvious implementation of "how defensible is this ground"
reaches straight for the sampler.

### Events: flat records plus narration templates

```csharp
record HistoryEvent(int Id, int Year, EventKind Kind,
                    EntityId Subject, EntityId Object, EntityId Location,
                    IReadOnlyList<EntityId>? Extra, DetMap<string,string>? Data);
```

Flat rather than a class-per-kind hierarchy. A hierarchy is the more natural object
model and the wrong shape here: it needs discriminated JSON and a viewer that knows
every subtype. Flat means a uniform array, trivial indexing, no deserialisation
ceremony at either end.

Three *named* slots rather than a participant list, because fixed names are what let
each kind have one prose template. **Templates ship inside the export**, so the viewer
renders event kinds it has never heard of. This paid for itself in M6: seven new kinds —
declarations, battles, sackings, cessions, alliances — appeared in the timeline, in its
filter list and on every entity page with **no viewer change at all**, correctly narrated
and correctly cross-linked. The alternative is a per-kind switch kept in sync across a
language boundary, which it would not be. M8's plagues will land the same way.

The slots are used pragmatically rather than literally, and that is deliberate. A war
declaration puts the aggressor in `subject`, the defender in `object` and the *war* in
`location`, because three entities matter and there are three slots — and every one of
them becomes a cross-link and an entry in that entity's page index. `Extra` takes the
overflow: a war's whole coalition, a battle's commanders.

Template grammar (`Narration.SyntaxVersion`, mirrored in `viewer/src/app/narrate.ts`):

- `{subject}` `{object}` `{location}` — entity slots, become cross-links
- `{data:key}` — plain text from the payload
- `[ ... ]` — optional segment, dropped whole if any placeholder inside is absent

The optional segment is what keeps prose grammatical: `"{subject} was born[ in
{location}]."` renders "Aeda was born." rather than "Aeda was born in ." An earlier
attempt inferred optionality from comma positions; it worked until an event had two
absent slots in one clause.

**Append-only** is a real constraint, not a description. A war's outcome is a new event,
never an edit to the declaration. And events are appended in non-decreasing year order
— asserted, because the timeline and year index both depend on it, and back-dating a
figure's birth would silently break both.

### Entity ids

`EntityId` is a `(kind, index)` pair serialising as `"civ:3"` / `"fig:1204"`. Costs a
few bytes per reference and buys three things worth more: the JSON stays greppable when
a history looks wrong, viewer URLs are readable (`#/fig:1204` — the id *is* the route),
and a mistyped cross-reference fails loudly as a bad kind instead of resolving to some
unrelated entity.

**Ids are never recycled.** An entity that leaves history — a ruler dies, a settlement
is abandoned, a civilization falls — keeps its slot and is marked inactive. Every event
that referenced it still resolves. A chronicle whose references decay is not a
chronicle.

### Export format

A single self-contained `world.json`. This file is the **entire** contract between
engine and viewer: no shared code, no server, no schema negotiation.

- **No timestamp anywhere.** The export is a pure function of seed and config, so
  identical inputs produce byte-identical files — which is what makes the golden-hash
  test possible. Provenance is carried by `seed` + `configHash` instead.
- **Denormalised indices built on load, not written out** (schema 57). Without them every
  entity page scans the whole event list on each navigation — fine at a thousand events,
  visibly slow at the 300k a long world reaches — so the viewer still has them; it builds
  them itself in `buildWorld`. They were in the file until they were measured: 272 ms to
  rebuild all three on a 310,746-event world, against 3.0 s to parse the file they arrived
  in and 0.8 s to read it off disk. Carrying them cost more to read than rebuilding them
  costs to compute, and the section grew with the chronicle. Values are integer indices into
  `events`, and event ids *are* their indices (asserted) — which is the property the rebuild
  depends on, so its test moved to `HistoryEvent.References` rather than leaving with them.
- **Numbers written at the precision they are read at** (schema 57). `System.Text.Json`
  round-trips a double's bits, so a disposition arrived as `0.7269980808848671` — seventeen
  digits the viewer draws as a bar. Three decimals, extended below 0.1 until three
  significant digits survive, because a flat three would have written a comet's mass away.
  Rounding is in the *writer*: the simulation's doubles are untouched, so this describes the
  export rather than changing the history. The place count is chosen against a table of
  literals rather than with `Math.Log10`, which is not required to return the same bits on
  every platform and would otherwise make a world file differ by machine.
- **Empty containers omitted** (schema 57). Twenty-five thousand `"campaigns":[]` per world
  across thirty-one keys. An absent container and an empty one say the same thing, and the
  viewer's compatibility layer already filled missing lists for older exports — so the fill
  became the general case rather than the historical one, and its table now has to name
  every container in the export instead of only the ones some version introduced.
  Together the three took the standard world from 18.67 MB to 17.62 MB raw, and from
  1.79 MB to 1.48 MB gzipped — an 18% cut to the number that matters once compression lands.
- **A guild mastery names its trade** (schema 58). `OfficeKind.GuildMaster` was declared with
  the other offices and never granted, so no export had ever carried one: a town had not one
  undifferentiated guild master but none. What was missing was the thing the seat is over, and
  a craft on a figure supplied it. The craft sits beside `scopeId` rather than inside it,
  because two masteries of one town share a scope and differ in nothing else — an id that
  sometimes meant a settlement and sometimes a trade would be the same mistake as identifying a
  reign by its title text. It also made the first seat that kind and scope alone cannot tell
  apart, so the one-holder invariant's key had to take the craft too.
- **A craft has a ladder inside it** (schema 59). `grades` on a figure: the stages of a working
  life — bound, made free of the trade, admitted to keep a shop — each with its year and the town
  whose company admitted them, shaped like `service` and for the same reasons (no `toYear`, since
  a grade is not laid down, and the current stage is the last entry so a stored copy cannot
  disagree with the history). The town rather than the realm, because a company is a town body.
  Two things read it, which is the standard a new dimension is held to: a maker named on an object
  must be a master, and a mastery seat is elected only from a company's masters.
  The second cost #248 most of its seats — 53–201 masteries a world became 16–42, and towns
  holding two or more trades' masteries 7–29 became 4–9 — and that is the right trade. Letting the
  election confer the mastery was tried first and made 60–69% of every world's craftsmen masters,
  because the number of seats turning over in three centuries is of the same order as the number of
  craftsmen the chronicle names at all, so nearly every one of them was elected to something. With
  the two decoupled, masters are 24–31% of recorded craftsmen and journeymen the majority
  everywhere.
  The number of shops a trade has room for is read off the **town's population** rather than the
  recorded members, since recorded figures are a thin sample — the argument `Levies` already runs
  on — so a city's loom trade is not sized like a hamlet's. Admission is then a yearly probability
  rather than a cap on that sample: a cap over two recorded weavers can only allow none or one,
  which is either no masters anywhere or half the company in a shop.
  Named makers went **up** rather than down — 33 made objects across the panel to 42, or 1–11 a
  world to 0–14 — because a town whose recorded potters are all journeymen is a town whose masters
  were never written down, which is the case the levy exists for. What changed is not how many
  objects are signed but who signs them: every one is now a man entitled to.
  A journeyman also travels (`JourneyKind.Wandering`), which is what the word meant: one trade-route
  hop to a town whose ground supports his craft, including towns that do not practise it yet, at
  ten times a merchant's rate of settling there. 625 wanderings across the panel and 52 new homes,
  with the world-level share of journeys ending in emigration still under 1.5%. It is deliberately
  not an undertaking — the arc kind a journey falls back to is an embassy, and a craftsman's road
  recorded as a diplomatic mission is a false fact on his page — and it is the transmission path
  #251 asks for rather than a second one invented beside it.
- **Raster as raw byte planes**, base64, not PNG. A PNG would bake in a colour ramp;
  the viewer wants its own ramp, with height/biome/rivers as composable layers. The
  height range ships alongside so metres are recoverable.
- **`schemaVersion`** is checked by the viewer, which refuses politely rather than
  misrendering a file it does not understand. The check is a *range*, not equality: every
  change since v21 has added fields rather than moved or reinterpreted them, so an older
  export is a file with less in it and the viewer opens it, fills the containers a later
  schema introduced, leaves absent values absent, and says on screen which version wrote it.
  Equality was the cheap version of that promise and it cost more than it saved — a perfectly
  readable eight-thousand-event history was refused because a later milestone had added a
  field it never had a chance to carry. Outside the range it still refuses. **v5** records the
  particular relic and the two faiths behind religious causes of war; v3 added wars, battles,
  and the relations, alliances and truces on a civilization; v2 added dynasties and family
  links.
- Enums serialise as **strings** — numeric values would silently change meaning the
  first time someone inserted a value mid-enum.
- **Relations are a list of pairs, not an object keyed by id.** Everything else in the
  file is an array of records, and a map keyed by entity id would be the one thing the
  viewer had to iterate in an order it did not choose.

Property declaration order in the DTOs *is* the file's byte layout (System.Text.Json
writes POCOs in declaration order).

### Naming: per-culture Markov chains over public-domain corpora

Chosen over procedural phonology, and built in M3.

**Corpora are public-domain and self-authored only.** Eight families — celtic, finnic,
hellenic, latin, norse, semitic, slavic, turkic — authored for this repository after
the public-domain historical record, all CC0. Zero attribution or share-alike
obligations, so `Naming/Corpora/` stays clean to redistribute inside a mod
indefinitely. Wiktionary's CC BY-SA lists were the faster route to broad coverage and
were rejected for exactly that reason: share-alike is awkward to unwind once it is
inside a published mod. They are embedded resources, so the assembly carries its own
training data.

**A family is not a culture.** No generated world contains "the Norse civilization".
Two mechanisms keep it that way:

- **Blending.** Each culture draws on 1–3 families with weights, blended at the level
  of transition *counts* rather than by alternating outputs — so the model learns that
  `-us` and `-vik` are both endings for the same name-shape and invents forms neither
  corpus contains. Weighted toward two-family blends: one stays recognisably a real
  tradition, three averages out bland. The first family dominates so a blend has a
  clear primary character. Eight families give 92 distinct palettes.
- **Sound shifts.** 1–3 curated substitutions (`th→v`, `s→sh`, `b→p`) applied to every
  name the culture ever produces. That consistency is what reads as a language: a
  culture that turns every `th` into `v` does so for its kings, its cities and its
  dynasties alike.

**Order 3, specifically.** Order 1–2 produces mush; order 4+ on corpora this size
mostly reproduces the training data, because each context has one or two continuations
and generation degenerates into recall.

**Novelty is enforced.** `MarkovNameModel` rejects any candidate present in its
training set. Not a nicety — the corpora are modelled on the historical record, so a
reproduced training name can be a real person's name.

**Names depend only on their entity id**, never on the order names are requested in.
So adding a system, or founding one more settlement earlier in a run, cannot alter any
existing name. The cost is that names are not guaranteed unique: deduplicating would
make settlement 40's name depend on what settlements 1–39 took, reintroducing exactly
the order-dependence the rest of the design removes. Collisions are rare across a
culture's few dozen settlements, real geography repeats place names freely, and the
viewer keys on ids regardless.

**Regions are named in a world-level language** derived from the world seed, not by
whoever claims them. Also the more truthful model: a river valley has a name older than
the realm that holds it. It shows in the chronicle — a Slavic-Semitic civilization
expands into `Bergajarvi` and `Ormsholmadal`.

`INameGenerator` is the seam. `PlaceholderNameGenerator` is retained after M3 because
numbered labels make simulation tests far easier to read, and skip Markov training.

Three defects found by reading generated output rather than by tests:

- `s→sh` fired on text already containing `sh`, emitting `shh` — "Vladishhovovo".
  A shift now skips text already in its target form.
- Ethnonyms built from place roots ran to 18 characters ("Lundfjordalilaiset"), and a
  civilization's name is the most-repeated string in the chronicle. Roots are now
  capped, cutting at a vowel.
- Root/suffix seams produced stutters ("Ilibalimim") and consonant pile-ups. `Join`
  drops repeated letters, resolves hiatus, and inserts a linking vowel.

**Lexicons are exported** per culture — the corpus blend, the sound shifts, and six
sample names each for people and places. The brief asks for per-culture name lexicons;
shipping the trained tables would be large and unreadable, whereas the recipe plus
sample output is what actually answers "why do this culture's names look like that".
The viewer renders it, so `slavic + semitic, b→p` sits next to `Ekallatograd`.

### World identity: a name for the history, unique to the seed

The chronicle used to open on an unnamed world. A list of exports was a list of filenames
and seed numbers, which is how you reproduce a history and not how you remember one.

The world is now named once from the seed, in the same world-level language as its
regions, and composed into a designation:

- a planet: "The planet Borion", or "The planet Borion of the Vathri system" when a
  second draw gives the world a system of its own
- a moon: "Ithil, the 3rd moon of Endor"

Two proper nouns is what keeps two seeds from sharing a label: a single Markov place
name repeats, and "The planet Vratislavl" was the first collision the uniqueness test
caught. The short form "the 3rd moon of Endor" was tempting and is exactly the shape
the feature asked for, but parent-plus-ordinal collides the same way; the moon's own
name is what makes that phrase a unique history rather than a class of them.

That roll is flavour. It does not feed terrain, founding, or any later system. The
stream is forked from the seed under `world.flavour`, never from `WorldState.Root`, so
adding it cannot shift a civilization's traits or a battle's outcome. The proper nouns
come from `INameGenerator.ForWorld`, which depends on the seed and a role (`Body` /
`Parent`) the same way a region name depends on its id — stretching a run, or asking for
more civilizations, cannot rename the world.

The designation is unique to the seed across the sampled range; collisions would make two
histories share a label, which is the failure the test is watching for. The seed still
travels in `ExportMeta` and in the overview, because that is what you type to get the
same history again. Schema 20 carries the identity at the front of `ExportWorld` so a
catalog that only reads the file header — cutting before the raster — still knows what
to call the world.

Rejected: putting the seed inside the designation ("Borion-42"). That would make every
name unique by construction and would also make the flavour a serial number. The seed
already sits next to the name wherever the name is shown.

Rejected: drawing the name from `WorldState.Root`. Cheaper, and it would have renamed
every founding the moment this shipped.

`WorldFlavourTests` pins seed-stability, uniqueness across 256 seeds, that both planet
and moon forms arise, and that the `WorldCreated` event and the export agree with the
world in memory.

### Viewer: Astro shell, React island, client routing

Astro **could** read `world.json` at build time and statically emit a page per entity —
faster first paint, real URLs. Rejected: it would couple viewer builds to world
generation, so every regenerated history would need a site rebuild before it could be
looked at. The export is meant to be the whole contract, so the viewer is built once
and any world file drops into `viewer/public/worlds/`.

One Astro route hosts a React app with **hash-based routing**. Hash rather than History
API so the built bundle works straight off disk with no server rewrites. Navigation
never reloads the document, so cross-links never re-fetch and re-parse a file that can
run to tens of megabytes — and cross-linking is the product.

Map rendering is canvas (terrain raster via `ImageData`) plus SVG overlays (rivers,
territory, settlements), deliberately ignorant of what produced the terrain.

### Running a seed from the viewer, in development only

The loop the viewer was missing is the short one — pick a seed, look at it, pick another —
and it needs a process spawn, which a static bundle with no server behind it cannot do.

An Astro API route is the obvious shape and was rejected: a non-prerendered route makes the
build want an adapter, which is precisely the coupling the static shell exists to avoid.
An **Astro integration** (`viewer/dev/world-generator.mjs`) instead injects `/new` and a
Vite dev middleware only for `astro dev`. The page lives outside `src/pages/`, with a React
island for the form and static Astro around it, so neither route nor island enters the
production graph. The feature is not hidden in a production build, it is **absent** from
it, and the built viewer still opens straight off disk.

The endpoint takes three numbers — seed, years, civilizations — bounded, and handed to
`spawn` with no shell between them. `--size` and `--raster` are deliberately not exposed
and stay at the CLI's defaults, so a world generated in the page is the same file the same
seed gives through `make generate`. Runs are serialised, because concurrent `dotnet run`
invocations contend over one `obj/`; a poll every 600ms carries the CLI's own summary back,
which is what actually answers "was that seed worth looking at"; and cancelling signals the
process group rather than the launcher, which is the difference between stopping a
simulation and orphaning it.

The generator does not become a second viewer. When a run finishes, `/new` navigates to
the ordinary viewer with the export in `?world=`; parsing and indexing the chronicle stays
the viewer's job, and the generator island does not load megabytes just before leaving.

Serving the result took one more piece. Vite lists `public/` once at startup, so a world
written after that is a 404 — which was already true of `make generate OUT=…` into a
running dev server, and had always been fixed by restarting it. The same middleware serves
`public/worlds/` per request, so both routes work now.

### Territory over time: replayed, not snapshotted

The export ships **final** state — a region's last owner, a settlement's last tier. A map
that answers "what did this world look like in 187?" needs every year, and there were two
ways to have them.

Shipping a snapshot per year was rejected on arithmetic: a thousand regions times eight
hundred years is most of a megabyte of ownership alone, on a file that is already 4.5 MB at
that length, to carry a value that changes perhaps thirty times per region. The viewer
instead **replays the chronicle** and stores one entry per actual change.

That trade only works if the log is complete, and it was not. Three transfers of land were
happening silently, because none of them went through the expansion system that records
claims: the homeland a realm takes at its founding, the provinces a fallen realm releases,
and the region given up when its last settlement is abandoned. Each was a border move with
no event behind it, so a replay drifted from the exported map — a dead realm's colour still
sitting on land a neighbour had since taken.

The fix is three events rather than a viewer that special-cases them, because the gap was
in the record and not in the reader. `RegionReleased` joins `RegionClaimed` and
`RegionCeded` in the territory block, and the founding claim is now recorded like any
other. It costs +9 events on the standard seed and changes no simulation behaviour: the
same world, more completely written down. Fjordvik's page now names who held it before
Heraanes took it, which is exactly the sort of thing the chronicle should always have said.

**`TerritoryTests` is the contract.** It asserts across three seeds that replaying the log
reproduces the exported map exactly, that every realm claims its homeland in its founding
year, and that no land is ever attributed to a realm that has already ended. The property
belongs to the engine, so the test lives there — a Milestone 8 system that moves a border
without recording it fails in the engine's own suite rather than by drawing a plausible
and wrong map three layers away. The viewer additionally checks the replay against the
final map on load and warns, which covers a world file written by a newer engine than the
viewer reading it.

### Time: seasons on the year, and days where they are earned

> **Built** as M13, staged so that every part of it that could land without moving a history did
> so first. The first three stages were inert and each was verified as inert before cadence or
> scheduled work was allowed to change a world:
>
> 1. **The clock.** `Stamp`, `Calendar`, `Docket` and a `Cadence` on every system. Nothing used
>    any of it; the fingerprint proved so.
> 2. **The record learns a day.** `HistoryEvent` gained `Day` and kept `Year`, and the chronicle
>    is told which step is open so that several hundred recording calls did not have to name a
>    day none of them has. Every system is still `Annual`, so every day in every world is zero.
>    The export moved to schema 17 and the fingerprint with it; the history did not.
> 3. **Step ordering.** A step's events are sorted into `(day, system index, sequence)` order
>    when it closes, so system order and the calendar can disagree within a step and be
>    reconciled by it. The seed-42 fingerprint is byte-identical across that change.
>
> 4. **War left the year.** The tick loop steps the year in seasons; `war` is `Seasonal` and
>    every other system is still `Annual`, running in the opening season only. Campaigns are
>    seasonal, peace is annual and settled in the closing season, and the campaigning season is
>    read from the defender's ground rather than from a world clock. This is the first stage that
>    moved a history, and it moved one system's worth of it: across five seeds, wars 71 → 70 and
>    battles 290 → 240, the missing sixth being northern winters. No capital sits on ground shut
>    all year; the 12% of land that is, is arctic.
>
> 5. **The docket can wake a system.** `IEpisodic` declares which `DocketKind` a system answers
>    for; the simulator drains due work in the docket's own order and routes each entry to its
>    owner. Inert again — nothing schedules anything yet, so the fingerprint did not move.
>
> **Why the simulator dispatches rather than each system draining for itself**, since this was
> the one architectural decision the milestone had left: `Docket.TryTakeDue` hands back whatever
> is due, of *any* kind, so a system draining for its own work would take everybody else's out of
> the queue on the way past. Filtering by kind at the call site fixes that and puts the same total
> order at the mercy of which system happened to ask first. One drainer, dispatching by a declared
> owner, is the only arrangement in which the queue's order remains a property of the queue.
> Ownership is declared by the interface rather than by cadence, because a system may legitimately
> do both — a plague igniting once a year and stepping its outbreaks on their own schedule is
> exactly that shape — so `Cadence.Episodic` now means only that the clock never ticks it.
>
> 6. **The plague travels.** `DocketKind.Arrival`'s first consumer, and the first model that
>    needed a day rather than merely being able to carry one. Infection now takes days to reach
>    the next town — six plus one per twenty-two units — so a jump along a trade route lands
>    seasons after it left, where a year made every jump simultaneous however far it went.
>
> It was chosen over a siege or a settling party because it is the only one of the three that is
> *additive*: the same arrivals happen and no rate is converted, they are merely displaced in
> time. One consequence still had to be answered. Reach per outbreak left its 2–5 budget for 5.46,
> because several carriers now set out before any of them lands and each reads a `Reached` the
> others have already made stale — so the quarantine damping arrived too late. Counting what the
> plague is travelling *toward* alongside what it has reached restores the budget, and is the
> truer model: a town closes its gates on the news, not on the disease.
>
> 7. **Every plague keeps its own clock.** `OutbreakStep`'s consumer. An outbreak steps on its own
>    docket entry at its own interval — thirty days for the most virulent, a hundred and twenty for
>    the mildest — and every per-year rate the step applies is scaled by that interval against the
>    calendar, so the change buys granularity and never the annual total. The annual tick keeps
>    only ignition, which is a question about the world rather than about any running epidemic.
>
> This is the row that "what a year cannot say" opened with, and the measurement is the shape
> rather than the budget: on seed 42 the Wasting Fever begins on 157.0 and is over by 157.89 — an
> epidemic that arrives, peaks and burns out inside one year — while the Summer Contagion still
> grinds through seven. Durations are continuous instead of quantised to whole years, and the
> plague budgets held without a constant being touched.
>
> **Two ordering bugs came out of it, both found by tests rather than by reasoning.**
> `Calendar.Plus` now carries the year: adding to `Stamp.Day` overflowed once steps chained off
> each other, and `AbsoluteDay`'s deliberate tolerance for a day past the end of its year — which
> the docket needs in order to sort — is not a licence for the *record* to claim year three for
> something that happened in year four. And the step sort compares the whole stamp rather than the
> day, because scheduled work means a step can now hold two years at once.
>
> 8. **Expansion left the year, on the second attempt.** A settling party sets out for ground it
>    can arrive on, read from the region being settled rather than the realm settling it.
>
> **The season decides when, not how often, and that is the difference from war.** A war runs
> continuously and a closed season genuinely removes chances to fight, so the north fights less
> over a year — battles fell a sixth and that was the point. Colonising is a decision of state
> taken when pressure builds, and pressure does not evaporate over the winter: the settlers wait
> for spring. So a frontier open two seasons in four gets half as many chances at twice the odds,
> the yearly weight is preserved, and only the timing moves.
>
> The first attempt was reverted, and what it got wrong was not the rate. Gating on the season
> alone stalled any realm whose best frontier was frozen the year round — it waited for a spring
> that never came. Seed 7 lost 22% of its colonies and the population that should have gone to them
> concentrated into cities until a third of its settlements were one; compensating the rate fixed
> that and then failed the same test from the other side on long runs. Ground with no open season
> has no better season to wait for, so it is now settled whenever it is settled, and the long-run
> size distribution holds without a constant being tuned to make it.
>
> **`crown` was listed for a season and should not have been.** It fades a realm's memory by a year
> and settles the values that memory produces — a slow accumulator, which is the case the
> three-tier argument explicitly reserves for the year. Dividing a yearly fade by four gives the
> same answer through four times the arithmetic and informs no decision a season could. The spring
> in "a crown made in the reign of a ruler crowned this spring" belongs to `artifacts` running
> after the houses, and is already true of the ordering.
>
> 9. **A siege lasts.** `SiegeResolves`, the last declared docket kind, now has its consumer. A
>    seasonal campaign at a walled or town-sized settlement begins an investment, commits its two
>    forces and commanders, and schedules the decision forty-five to one hundred and fifty days
>    out. The war spends no second campaign elsewhere while that army is invested: a later campaign
>    is the relief force coming to meet it. A closed campaigning season or a peace can lift it first,
>    and stale docket entries then do nothing rather than resolving the same siege twice.
>
> This is the stage that needed state rather than only a re-phasing. A battle now keeps its opening
> and ending stamps and one explicit siege outcome — ongoing, carried, relieved, or lifted — and
> schema 18 carries those facts to the viewer. The event log keeps both ends: `SiegeBegan`, then
> either the deciding `BattleFought` or `SiegeLifted`; it never edits the beginning after learning
> the end.
>
> Across seeds 2, 7, 11, 42 and 99, 73 wars produced 114 immediate field battles and 143 siege
> episodes. Of the sieges, 53 were carried, 76 relieved, and 14 lifted without a deciding battle —
> ten by the season and four by the peace. Their median span was 90 days and the longest 150. The
> important calibration is what did *not* inflate: 243 engagements were actually fought, against
> the 240 measured when war first became seasonal. The extra fourteen records are investments that
> ended without pretending a pitched battle occurred.

The year is the atom, and it is the last load-bearing choice in this engine that was never
argued for. `IYearSystem.Tick(world, year)` is the only entry point a system has,
`Chronicle.Record` takes a year, `HarvestModel.QualityAt` takes a year, and the RNG convention
is one fork per system per year. Everything that happens *within* a year is expressed as
**system order** — a single total order over seventeen systems, fixed for the whole run, and
identical in every realm at every latitude.

That was enough for twelve milestones. It is now the thing standing between four models and
the behaviour they are already described as having. `Simulator.DefaultSystems` reaches three
times for a calendar it does not have — "a war declared this spring is fought this summer", "a
province taken in a spring campaign", "a crown made in the reign of a ruler crowned this
spring". None of those springs exists. They are the doc-comment describing what the ordering
*would* mean if the year had parts, which is the clearest possible signal that the model wants
them.

#### What a year cannot say

| | Today | What the year forbids |
|---|---|---|
| **War** | one campaign roll per war per year, `WarSystem.cs:91` | a siege cannot last, be lifted, or be relieved; there is no closed season, so a war in the far north is fought exactly like a war on the equator |
| **Plague** | one spread step per outbreak per year, `PlagueSystem.cs:112` | an epidemic that arrives, peaks and burns out inside eight months has one tick to do it in, so the shape of an outbreak is a calibration constant rather than a consequence |
| **Harvest** | one quality per region per year, `HarvestModel.cs:80` | a campaign fought across a region cannot cost it the harvest, because the harvest has no date to be interrupted before |
| **The record** | events carry a year and nothing finer | two events in one year have no order but the order the systems ran in, and a ruler crowned in autumn governs from the following spring — recorded, and accepted, under *One answer per year* |

The fourth is also the Phase 3 seam. Vintage Story keeps a calendar in months and days, and a
mod that hands a player a history will be asked what date something happened on.

#### Rejected first, because it is the obvious answer

**A uniform finer tick — every system ticked every day, or every month.** At 360 days a
300-year run is 108,000 ticks against today's 300. The M9 table puts a run at ~253 ms, so the
naive daily loop is somewhere around a minute and a half per world, and it lands on the whole
suite at once, much of which runs full worlds. Monthly is 12× and still buys a suite that takes
twelve times as long.

The arithmetic is the smaller half of the objection. The larger half is that **most systems
have nothing to say on most days**. Population growth of 3.8% a year divided across 360 days is
arithmetic noise with a random number attached; a diplomatic relation that drifts 6% a year does
not want 360 dice where it currently has one. A uniform clock pays its full cost on every system
in order to give a finer answer to the four that asked.

#### Three tiers, and the same argument `TerrainAtlas` makes

The terrain design's organising idea is that resolution is bought where a decision needs it and
nowhere else: a coarse lattice for the majority of queries, a bounded refinement per decision, an
exact sample only for coordinates that become permanent. **Time gets the same treatment.**

1. **The year** stays the spine — the unit of the harvest, of growth, of a culture, of a
   figure's age, of every slow accumulator. Most systems never see anything else.
2. **The season** is the standing sub-year cadence, four to the year. It is what a system ticks
   on when its subject has a rhythm: campaigning, sowing, the closing of a mountain pass.
3. **The day** is never looped over. It is reached two ways only — as a **stamp** on something
   that happened, and as a **due date** on something scheduled. A siege that will resolve in
   forty days costs one queue entry, not forty ticks.

The consequence to state plainly, because it is the whole reason the cost is affordable:
**nothing in this design iterates days.** Cost scales with the number of episodes in play rather
than with the length of the run — the same property `TerrainDisciplineTests` already asserts for
terrain sampling, and it should be asserted here for the same reason.

#### The calendar

```csharp
public sealed record Calendar(int DaysPerYear = 360, int SeasonsPerYear = 4);
```

Twelve months of thirty, so a season is ninety days and both divisions are exact. It is
**config, and therefore hashed** — the calendar changes how many steps a year has and how far a
party travels in one — so `WorldConfig.HashedFieldCount` goes 21 → 23 and `ConfigHashTests`
covers it.

> **Phase 3 note.** Vintage Story configures its year as months × days-per-month, and its
> default year is materially shorter than 360 days. Confirm the figure against the version
> actually targeted and set `DaysPerYear` to it; the point of the field is that matching the
> game's calendar is configuration rather than a change to the model.

**A season is local, not global.** This world already has latitude-driven temperature and a
region knows its own climate, so "the campaigning season" is a property of the ground being
fought over rather than of the world clock. Winter in the north is high summer in the south, and
a realm on the equator has no closed season at all — which is a real asymmetry the model is
about to acquire, and it is listed below among the things that will need calibrating rather than
hidden here as flavour.

#### `Stamp`: a year that kept a day

```csharp
public readonly record struct Stamp(int Year, int Day) : IComparable<Stamp>;
```

`HistoryEvent` gains `Day` and **keeps `Year`**. That is the migration decision, and it is the
one schema 9 already made when `ExportTitle` gained four fields and kept `civilizationId`: every
existing read survives. `eventsByYear`, the viewer's timeline slider, the year filters and the
territory replay all continue to work untouched, and `day` is additive detail they can adopt
when there is a reason to.

**The chronicle keeps reading in order, and this is the sharpest structural consequence in the
design.** Events are appended in non-decreasing year order today — asserted by
`ExportTests.cs:59`, relied on by the timeline and the year index, and named in `Houses.cs:28`
as the reason back-dating a birth is not available. Once events carry days, system order and the
calendar can disagree: `succession` runs after `war` in the system list, so a king who died on
day 40 would be recorded after a battle fought on day 200.

Two rules keep the invariant, and both are cheap:

- **A system may only stamp inside the step it is running in.** A seasonal system ticking the
  summer step stamps days within that summer. It is a discipline, and it is checkable.
- **A step's events are put into stamp order when it closes**, sorted on
  `(day, system index, sequence)` — a total order, so it is deterministic. One sort of a short
  list per step.

  *Built as a sort in place rather than the buffer-and-flush this originally said, and the
  difference matters.* `Tomes.Annals` reads the log **during** a step to write a settlement's
  annals, so holding a step's events back until it ended would hide the year's own entries from
  the tome being written in it — a change of history rather than of plumbing, and one that would
  have arrived disguised as a refactor. Appending as before and reordering afterwards leaves
  every mid-step read seeing exactly what it sees today, which is what let the change land
  against a byte-identical fingerprint.

Nothing in the engine stores an event id on an entity — a tome's passages carry entity ids, not
event ids — so reordering within a step is safe, and ids go on encoding position in the log.

#### The docket: scheduled work, in stamp order

```csharp
world.Docket.Schedule(due: stamp, kind: DocketKind.SiegeResolves, subject: battleId);
```

A sorted list with binary-search insert, in the shape of `DetMap` and for the same reason:
enumeration order has to be a property of the keys and not of insertion history. The total order
is `(absolute day, kind, subject index, sequence)` — all integers, no floating point anywhere in
the ordering. It lives on `WorldState`, which is what makes it survive the `Advance`-versus-`Run`
split test, the strongest determinism test the suite has and one that gets stronger here because
a run can now be split mid-year.

The docket is **not exported**, on the argument `Outbreaks` already carries: it is state a system
holds between steps rather than something history refers to afterwards. What survives it is the
events it wrote.

It is also, incidentally, the escape hatch `IYearSystem.cs:22` already names — "buffer intents
and apply them in a separate phase" — arriving for a different reason than the one it was written
down against.

#### RNG: one rule per kind of work

The convention today is `world.Root.Fork(Name, year)`. It becomes three, and the split is what
preserves the fork discipline's central property — that adding a die roll to one system cannot
perturb another:

| Work | Forks on | Why |
|---|---|---|
| an annual system | the year, exactly as today | a system that did not change cadence produces the identical stream |
| a seasonal system | the absolute step index | monotone, unique, and independent of how many steps any other system took |
| a scheduled episode | its own subject's id, `Fork(kind, id.ToDiscriminator())` | a siege's dice must not depend on how many other sieges were scheduled before it — the rule M12 used for dispositions, for the same reason |

The third is easy to get wrong and expensive to find. An episode forked on its due date, or on a
queue position, makes every outcome depend on unrelated scheduling — precisely the failure the
fork convention exists to prevent.

#### Cadence is part of the run's identity

`SystemOrderHash` folds in the system list because reordering two systems changes the history as
much as changing the seed. **Changing a system's cadence does exactly the same thing**, so the
hash folds in each system's cadence alongside its name. `IYearSystem` becomes `ISystem` with a
declared `Cadence` and `Tick(WorldState, Stamp)`; `WorldState.Year` stays as a property derived
from `WorldState.Now`, so the great majority of call sites do not move at all.

Most systems stay annual. That is the design working rather than a shortcut:

| Cadence | Systems | Note |
|---|---|---|
| **Annual** | `population`, `settlement-lifecycle`, `specialization`, `religion`, `diplomacy`, `figure-incidents`, `figure-lifecycle`, `houses`, `offices`, `artifacts`, `disaster` | growth is realised at the harvest step; the rest keep today's rhythm and gain only a stamp |
| **Seasonal** | `crown`, `war`, `expansion` | values resettle each step, campaigns run in the season the front allows, parties leave in spring |
| **Episodic** | `plague` advance, `succession`, sieges, arrivals | woken by the docket, so an outbreak that is not running costs nothing |
| **Unchanged** | `trade-routes` | already every five years; seasonal corridor closure is a term inside it, not a cadence |

`diplomacy` staying annual is deliberate, and it is M12's argument reused: relations are slow
accumulators read by every neighbour, and jolting them four times a year makes alliances
unreadable. The *decisions* taken on the back of a relation become seasonal; the relation does
not.

`succession` becoming episodic is the quiet repair in that table. The system order's tightest
coupling exists because "deaths must precede succession or a realm spends a year without a ruler
for no reason the chronicle can explain" — a death that schedules its own succession states that
requirement directly instead of encoding it as an adjacency in a list.

#### What each of the four gets

**War acquires a season and a siege.** The campaign roll moves from once a year to once per
campaigning step, with the chance *converted* rather than repeated — `1-(1-p)^(1/n)` — because
the first thing a seasonal war system will do if left alone is quadruple every war in the world.
The bar is stated in advance and it is the M6 measurement: **15.5 wars, 59 battles, 11 sackings
and 10 provinces ceded per 300-year world across eight seeds, median war six years.** A seasonal
model that moves those has mis-converted its rates, whatever else it got right.

What is genuinely new is the siege. A siege becomes an episode with a start stamp and a
resolution scheduled weeks out, which can be **lifted by the season turning or by a relief force
arriving first** — the first mechanic in this engine that a year cannot express at all, rather
than one it expresses coarsely. Winter quarters then give indecisive wars a shape the flat
3.5-a-year exhaustion ramp cannot: a war can be *stalled* rather than merely slow.

**Plague gets its own timescale, and travel becomes time.** An outbreak steps roughly
fortnightly while it is running and disappears from the cost model when it is not — perhaps
twenty entries over eight months, against 360 ticks. M8's bounding term, the one line that
separated a regional catastrophe from a world-ending one, was that people react: a plague two
towns away closes gates. With travel time modelled, that term stops being a fudge and becomes
what it describes, because **news has a speed** and the gates close after it arrives.

That needs one new constant, and it is the most consequential number in the milestone:

```
UnitsPerDay = 64      // a 4096-unit world is ~64 days across
```

A neighbour at the 1600-unit contact horizon is then about twenty-five days away, a region is two
days wide, and news crosses a continent in a season. Everything that already moves gets a
duration for free: settler parties arrive, looted relics arrive, tome copies arrive. It is
**hashed**, and it should be measured against the settlement equilibrium before it is believed —
see the predictions.

**The harvest acquires a date, and with it a causal loop.** `QualityAt(region, year)` stays a
*year's* number and stays stateless: its noise fields run on nine-year and seventy-year periods,
and sampling them per day would be inventing detail the model does not have. What changes is that
the year's quality is **realised at the harvest step**, discounted by what happened to the region
during sowing and growing — a campaign fought across it, a siege sat on it, a sacking in it. One
multiplier accumulated per region per year.

This is the first time in this engine that a war can cause a famine. Note what it does *not*
change: growth stays 3.8% a year applied once, because the whole settlement lifecycle was
calibrated around settlements reaching capacity in ~110 years and then living at the mercy of the
harvest, and dividing that rate across four steps is the fastest available way to lose the regime
that made decline reachable at all.

**The record gets dates, and one recorded compromise expires.** *One answer per year* accepted
that "a ruler crowned in autumn takes effect the following spring", with the alternative —
recomputing mid-year — rejected for reintroducing the ordering hazard the annual sync exists to
remove. Under a seasonal `crown` system the answer is resettled at each step boundary, so the lag
falls from a year to a season **without anything being recomputed mid-step**: the invariant that
every judgement inside a step is made against the same ruler in the same mood is preserved
exactly as written. It is the cheapest win in the milestone, and it comes from the clock rather
than from new code in `CrownSystem`.

Disasters get seasons almost free, since every one of them is already drawn from the ground it
struck: storms in autumn, wildfire in a dry summer, floods at the melt. No new terrain data, one
new term.

#### The sample budget does not move

Every question in this design is asked of region statistics, the harvest field and the hydrology
grid — all derived once at world creation. **A four-times-finer clock must not cost one
additional terrain sample**, and the existing budget test is where that is caught. It matters
more after M10 than it would have before: that milestone spent the headroom, taking a run from
5,798 samples to 8,969 against a ceiling of 12,000, so there is no longer room for a time
milestone to be careless and be caught later. `TerrainDisciplineTests` asserts today that
sampling scales with decisions rather than years; the assertion extends to steps, and if it fails
the design is wrong rather than the budget.

#### Staging, because M12 showed what it is worth

M12 landed in four steps, the first two of which changed no history at all, and recorded that
this inverted the usual order of work: the foundation could be built and inspected before
anything was allowed to move. The same is available here and is worth more, because this
milestone touches every system in the engine.

1. **The clock, at one step per year.** `Stamp`, `Calendar`, `Docket`, `ISystem` with cadences —
   every cadence annual, every stamp day zero, every fork still on the year. **Byte-identical
   histories.** The golden does not move, and the whole mechanical change is reviewable against a
   fingerprint proving it changed nothing.
2. **Dates in the export.** Schema 13: `day` on events. The simulation is still unmoved; the
   export gains a field, so the fingerprint moves once, deliberately, for a reason written down.
3. **Seasons on.** `crown`, `war` and `expansion` re-phased, rates converted. Every history
   changes, and the calibration work lands here.
4. **Days.** The docket's first three consumers: sieges, outbreak steps, arrivals.

**Sequence this after M10.** Both regenerate the seed-42 fingerprint, and two milestones' worth
of change under one golden regeneration is exactly the situation that test exists to prevent —
nobody can tell by looking which move was which.

#### Where the calibration will fight back

**Predictions, not measurements.** Six, in the order they seem likely to bite:

1. **Everything happens four times as often.** Any per-year Bernoulli re-rolled per season
   quadruples its outcome unless converted, and the dangerous cases are the ones where the fix is
   not a conversion at all: an exhaustion ramp measured in points per year, a decline counter
   measured in consecutive years, a truce measured in years. Grep for the rates, not only for the
   rolls.
2. **The chronicle inflates without gaining anything.** M11's governorships are the precedent —
   the largest contributor to event volume was also the least informative event in it. A seasonal
   system that records must not record four times a year. **Estimated** cost of the genuinely new
   events, sieges and arrivals, is +150 to +300 on a run that currently writes 4,162 — so +4% to
   +7% — and the lever if it lands higher is recording an arrival only where the arrival is the
   point.
3. **Equatorial realms acquire a structural advantage.** No closed season means more campaigning
   steps a year, permanently, for every realm near the equator. This is a *new* asymmetry the
   seasonal model introduces and the annual one could not have; it wants a floor on the
   campaigning window rather than a literal reading of the climate.
4. **A north–south war has no shared season.** Two realms whose windows do not overlap can be at
   war for a decade without a battle. The front's own season should govern rather than either
   homeland's — which is also the truthful answer, since the front is where the armies are.
5. **Travel time collapses the colonisation range.** Settled land currently reaches 52–55% of
   land regions at `BaseChance = 0.10`. Making a distant founding take a season may quietly move
   that, and the failure mode is a world that stops expanding rather than an error anybody sees.
   `UnitsPerDay` is the dial, and that equilibrium is what it should be measured against.
6. **The suite gets slower and nobody notices until it is annoying.** **Estimated** at 1.5× to
   2.5× today's wall clock — roughly 5,100 system-ticks per 300-year run becoming roughly 7,200
   plus the docket. The bar: **under 3×**, and if a stage exceeds it, the cadence table is where
   to look before the code is.

#### The test contract

- The split-run determinism test extends to splitting **mid-year**: advancing by seasons, and by
  days, must produce the identical history to one `Run`. It is the strongest test in the suite
  and this milestone makes it stronger.
- Every event's stamp lies inside the step that wrote it, and the chronicle is non-decreasing in
  `(year, day)` — the existing `ExportTests` assertion, strengthened.
- Stage 1 reproduces the pre-milestone golden exactly. A temporary test by design: it is deleted
  when stage 3 lands, having done its job.
- Terrain samples do not rise, asserted against the same budget by running one seed at four steps
  per year and at one.
- War, plague and famine volumes stay inside the M6 and M8 envelopes quoted above, asserted
  against the seeds' own baselines rather than against absolute rates.
- The docket is covered by `DeterminismGuardTests` — no `Dictionary`, no floating-point ordering
  key — and an episode's outcome is unchanged by scheduling an unrelated episode before it.
- `Calendar` and `UnitsPerDay` reach `ConfigHash`; `HashedFieldCount` moves 21 → 23.

#### What this deliberately does not do

No daily loop, in any form, for any system: the moment one exists, the cost model is the rejected
design above wearing a different name. No hourly time and nothing below a day. No per-day
weather — the harvest keeps its two noise fields and its year. No positional armies marching
along paths; an army remains a levy attached to a war, and roads stay deferred where the
trade-route design left them. And no real-time coupling to a running Vintage Story server:
aligning the calendar is Phase 3's requirement, while simulating history live against a game
clock is a different project that this one should not pre-empt.

---

### M15: grievance that finally bites

The fortunes model measured a settlement's hardship densely — a sack, a lost war, a foreign
garrison, a famine each raised the grievance, weariness and calamity a realm carries — and until
M15 nothing downstream read a *settlement's* own copy of it. A place could be stormed, occupied
and starved and go on paying its taxes as if content. `UnrestSystem` is the consumer that pressure
was missing.

**Per-settlement fortunes first.** M12 gave realms the four-measure fortunes; M15 gives every
settlement its own, written by the same systems at the moment they happen — a sack, a plague, a
siege, an occupation — and faded once a year with the realm's. They shift no one's values; they are
read, sampled and exported so a town's page shows its own years rather than only its owner's. This
is the substrate the rest of the milestone reads.

**Two speeds, then two political endings.** Most discontent never becomes a rising: it festers as
`Settlement.Banditry`, a standing tax on the trade through a place that dims on its own once its
cause fades, and is written to the chronicle only when it erupts from a quiet country into a lawless
one — not each year it lingers. Only real pressure boils over into a revolt, which resolves the year
it breaks out rather than looping: a crushed rising vents the grievance that fed it, so the same town
does not rise every spring.

A rising that wins is not one outcome but several, and they are kept apart on purpose, because mixing
them in one roll produced chronicles that could not tell which had just happened:

- against a **garrison**, the town is freed back to its owner — the one relief an occupation can end
  in that no treaty wrote;
- against its own realm, the province **defects** to a rival in reach, or, with none close enough,
  **breaks away** as a realm of its own;
- a **capital** that throws off its own crown is a deposition, not a secession — the seat cannot
  break away from itself;
- and a mandated **governor** may instead march on the seat and **usurp** the throne, taking it or
  settling for independence when the march never quite arrives.

Wanting the throne and wanting out of the realm are opposite war aims, so `RevoltUsurped` and
`RevoltSeceded` are separate endings of the same pressure rather than one rising with interchangeable
outcomes.

**Placement is causal.** `unrest` runs after `war` so a campaign's grievance is felt the year it is
earned, and before `trade-routes` so the brigandage a rising raises suppresses that year's traffic.
Adding it is a behaviour change and moves the fingerprint, which is the point of it.

**Numbers still to sweep.** The pressure weights, the revolt threshold and scale, the muster
fractions, the defect and march distances, and the usurpation gate were set by argument, not by a
sweep. Each is a candidate for tuning against a seed panel — how many risings a century, what share
of them a crown can actually put down, and how often a world ends a run holding a realm born of
secession — without redesigning anything.

### M16: the lives the chronicle follows

M5 breeds a court full of people and M11 found work for one of them. M16 gives the rest a life on the
page without adding anyone to the figure table.

**An occupation, chosen once.** Everyone who reaches majority has an `Occupation` — soldiery, clergy,
townsfolk, a craft, trade, the court, office, or letters. Raised notables arrive with the career their
office implies; children of a recorded household choose from their disposition the year they come of
age, weighted by a blend of their people's values and their own and pulled — not compelled — toward a
parent's trade. The vocabulary lines up with the offices a court fills, so a marshal is raised from
soldiery and a governor from the standing of a town, and the appointment model reads a career without
a second mapping every consumer would have to keep honest. An office is a posting, not a new birth:
taking one puts a figure in the career the seat is, and laying it down restores the one they had.

**Journeys, not moves.** `TravelSystem` sends recorded adults out for a year and brings them back — a
merchant along a standing route, a cleric on mission or fetching copies from a monastery, a pilgrim to
a holy place of their faith, a courtier as a guest of an ally. Residence stays where they live; a
journey is a trip. The distinction is load-bearing: changing residence would make a merchant vanish
from their town every year they used a route, and the disasters that reach a residence would miss them
for no reason the chronicle could defend. Travel runs after `trade-routes` so the corridor a merchant
walks is actually open, and its journeys are marked `Routine` — the life page wants the itinerary; the
world's spine does not.

**Campaign memory.** A figure keeps the wars and engagements they stood in — a soldier the battles
they reached, a ruler the wars their realm fought, anyone living in an invested town the siege itself —
each settled with whether their side prevailed once the thing ends, the same late-filled pattern as an
office's `ToYear`. Commanders were already named on the battle; this is how the rest of a life keeps
the same facts.

**The figure page needs a second voice.** A world event ("X declared war on Y") reads wrong on a
person's own page. M16 adds a `.self` narration layer: a second template per kind, keyed `Kind.self`,
telling the same fact as something they did ("Declared war on Y"), with role tests (`{as:ruler}`,
`{self:extra}`, `{not:victor}`) that let one template serve every witness of an event and drop the
segments that do not apply to the reader. Kinds without a `.self` template keep the world wording.

**Numbers still to sweep.** The occupation weights and family pull, the four journey probabilities and
their disposition coefficients, and the office affinities were set by argument. What a sweep would pin:
the occupation mix across a seed panel (that no single trade dominates), that journeys stay a minority
of figure-years, and that raised notables' careers match the offices they were raised for often enough
to be worth the coupling.

### M17: the seed's cosmology, and tomes that read it

**Flavour with a physics.** `WorldCosmology` rolls a host star and a habitable body from the seed
before any history begins: spectral class, mass, radius and luminosity; the habitable-zone edges and
the body's orbit within them; surface gravity, escape velocity, albedo, greenhouse and surface
temperature; and, for a habitable exomoon, the parent giant, the Roche limit and the tidal day. It is
flavour — it feeds no simulation decision, exactly as the world's name does — and it travels in the
export. A set of `CosmologyCheck`s records whether the rolled system is self-consistent, so an
implausible draw is visible rather than silently shipped. The host galaxy was added later, on its
own stream, so the local system did not reshuffle — see the follow-up after M19.

**Why a book can now be about the sky.** The one place cosmology reaches the simulation's output is
`Tomes`: a learned faith may compose a cosmology codex, and it draws on the same rolled system rather
than inventing stars per book — so two codices of one world agree about its heavens the way two
codices of one religion already agree about its gods.

**Tomes and treasures, enriched.** Alongside cosmology, M17 widens what a book can be about and what an
artifact remembers: tomes compose from the figures, campaigns and faith known when they are written (a
chronicle written mid-war still says the outcome was uncertain); treasures gain owners and provenance;
and `ArtifactRevised` records a work continued by a later hand. Contents are composed once and stored
on the artifact, so later history cannot rewrite a book that was already closed.

**Numbers still to sweep.** The cosmology check thresholds and the tome-kind weights — how often a
faith reaches for cosmology over a campaign or its own annals — were set by argument. A sweep would
confirm the check pass-rate across seeds and that no one tome kind crowds out the others.

---

### M18: a people that changes

**The half of the loop M12 left open.** Ruler dispositions gave a realm values that bent for a reign
and fortunes that shifted them for a decade, but both worked from a baseline fixed at worldgen. A
people was therefore exactly what it was founded as under thirty rulers and eight wars, and three
centuries read as a fixed culture with per-reign noise on top. `Civilization.BaseValues` is that
baseline made a realm's own: seeded at founding from the culture, moved a little each year by
`cultural-drift`, and read by `crown` as the thing a ruler bends. `Culture.Values` stays immutable —
the founding seed and the identity anchor — so a people can change without its culture being
rewritten underneath the succession law derived from it.

**Per realm, not per culture.** Two realms of one founding culture diverging is the entire point, and
a breakaway carries the parent's baseline *as it then stood* rather than the founding culture's, which
is what makes a secession the start of a related people rather than a reset to the ancestral one.

**Three pulls and an anchor, no dice.** Drift reads state and draws no random numbers, like `crown`.
Contact pulls a realm toward its neighbours' baselines, weighted by proximity and by the square root
of their population, normalised so the step is bounded however many neighbours there are; sustained
weariness and grievance pull aggression toward a war target; a state faith pulls piety toward its own
fervour; and a weak pull back toward the founding culture keeps the whole thing from running away.
Every term is a fraction of the distance to a target, so nothing needs clipping. It runs late in the
year — after diplomacy, war, trade and religion have settled — and writes the baseline that next
year's `crown` reads first.

#### Where the build found something

**Opinion is the wrong sign for culture.** The first version took affinity straight from
`Relations`, pulling toward realms that liked each other and away from realms that did not. It made
neighbours *diverge*: most contact relations in this engine sit mildly negative — the diplomacy model
bunches opinions below zero by construction — so the common case was a push apart, and friendly
cross-culture neighbours ended 0.46 apart on the six dials having begun at 0.33. The fix is a
statement about what a frontier is: culture spreads down a shared border and a trade road whether or
not the two realms are fond of each other, so contact is convergent by default (`ContactBias`) and
opinion only tilts it. An *active war* is what reverses it into a people defining itself against its
enemy.

**Convergence with no counterweight is a monoculture.** With contact made convergent, a small densely
settled world collapsed: on seed 2 the two most different realms in the world ended 0.16 apart on a
scale where their founding cultures began at 0.28. Convergence is a fixed point at "everyone holds
the average", and nothing in the model resisted it. The anchor back to the founding culture
(`RootsRate`) is what makes the equilibrium sit *partway*, which is the behaviour actually wanted: a
crowded frontier becomes a region of related-but-distinct peoples rather than one people. Its first
value over-damped in the other direction — mean drift fell to 0.09 and nothing moved — and half of it
is the current setting.

**Measuring drift by distance from founding hides the mechanism.** The obvious test — connected realms
should drift further from their origin than isolated ones — failed, and was wrong rather than the
code. War and faith move *every* realm, isolated ones included, so distance-from-founding is dominated
by terms that have nothing to do with contact. The social pull's actual signature is that *neighbours
grow alike*, and it is only legible on the four traits contact spreads: expansionism, tradition,
mercantile and learning. Aggression and piety are what war and faith drive a realm's own way, and
including them measures the two forces fighting each other.

#### What it produced

Five seeds (2, 7, 11, 42, 99) at 300 years:

| | |
|---|---|
| mean baseline shift from founding, per dial | **0.118 – 0.176** (max 0.293) |
| friendly cross-culture neighbours, adopted traits | **0.348 → 0.225** apart per dial |
| realms of different founding cultures, at the end | **0.22** apart per dial — distinct, not merged |
| a realm under sustained war, against itself at peace | **+0.05 or more** aggression over a century |

The third row is the one that matters, and it is the one the two failures above were each a way of
losing: a world that converges without homogenising. `CulturalDriftTests` pins all four, and the
war row is measured as the same world twice with the only difference being what happened to one
realm — a realm's fortunes have faded by the end of a run, and the drift they caused has not.

#### What it cost, and what that measurement actually showed

The social pull needs to know how near two realms are, and proximity — every settlement of one realm
against every settlement of another — is the most expensive question this engine asks in a year.
Drift asks it a few systems after diplomacy has already asked it, so diplomacy now publishes its
contact map on `WorldState`, keyed to the year it describes, and drift reads that instead of
recomputing. A reader in a later year, or in a run whose system list has no diplomacy in it, is told
nothing and computes its own, which keeps this an optimisation rather than a dependency between two
systems. The seed-42 fingerprint is byte for byte what it was before the change — the property that
makes a performance fix reviewable at all.

**The honest numbers are smaller than the first reading of them.** The duplicate proximity looked
like it had tripled the suite, because `NoLandIsHeldByARealmThatHasEnded` — five seeds by eight
hundred years — was taking 8m45s. Sharing the map took it to 8m18s *measured the same way*, about
five percent. The much larger figure first attributed to the fix came from timing that test **alone**
on an idle machine (1m32s) and comparing it against a run under full parallel contention: two
different conditions, not a before and after. What actually dominates that test is the contention of
twenty other heavy tests, not this system.

**Drift does not make a run slower or a world bigger.** Seed 42 at eight hundred years, with the
system and without it: 5.9s against 7.4s elapsed, 132 settlements against 128, 6,090 figures against
6,077. What it does change is how much war there is — **33 wars and 163 battles against 25 and
129** — which is the war pull doing what it was built to do over eight centuries, and the first
number to watch if a later sweep decides the world has become too warlike.

**Numbers still to sweep.** `SocialRate`, `ContactBias`, `RootsRate`, `WarRate`, `PeaceAggression` and
`FaithRate` were set by argument and two rounds of measurement, not by a sweep. The ratio that
actually decides the world's character is `SocialRate` against `RootsRate` — convergence against
identity — and it is the one worth sweeping first.

**Deliberately not built.** Language and naming drift (a separate Markov concern). A drifted people
becoming a *newly named* culture: drift moves values, not identity, and a values-schism that reads as
a new people is a follow-up that would want the naming system in the same breath. Per-person drift
beyond `Disposition`, which already rolls around the culture and now rolls around a culture that moves.

---

### M19: the road has a cost

**What reading the chronicle showed.** M16 gave recorded people journeys, and by seed 42 they were
the third-largest event class in the world — 1,250 of 7,051 — and every single one of them ended the
same way. Nobody was robbed, nobody drowned, nobody failed to come home. A merchant's life page was
forty identical lines saying he had been to the same town again. Travel was the only thing in this
world with no downside, and the shape of that failure was familiar: brigandage had been raised by
unrest since M15 and nothing but the trade ledger had ever read it, so a country could go lawless
without a single traveller noticing.

**A journey now rolls against the road.** The floor is set by the journey's kind, ordered by how much
company the traveller keeps — a merchant moves with a caravan along a corridor somebody's soldiers
nominally patrol, a guest of an allied court travels under that court's protection, a missionary and
a pilgrim have neither. On top of that go the lawlessness of the worse of the two ends, the distance,
and a war at the far end. A mishap kills 28% of the time by land and 55% by water, more past 55, and
a robbery that spares the traveller may still take something they personally owned — the only way an
artifact leaves a settlement in this engine without an army arriving.

**The unsafest end, not the average.** The same rule the trade system already applies to a route's
security, for the same reason: a road is as safe as its worst stretch and nobody is robbed on average.
When one end is lawless enough that the chronicle has already told the reader so, the robbery is
pinned on it — "set upon by brigands out of Tamasqa" is the one line in the world that ties a robbery
to the grievance that produced the robbers.

**Residence is still untouched.** A journey remains a trip. Being robbed does not relocate anyone,
and the mishap is recorded as its own event rather than a field on the itinerary, so a life page reads
"travelled to Shche" in most years and "came to grief on the way to Shche" in the year that mattered.

#### The first consumer of a road

DESIGN has been asking since M17 for something to read road geometry, on the condition that it read
something the route's traffic does not already say. Safety is that consumer, and the term has two
halves. A cut track leaves 80% of the land hazard and a paved road 62% — bridges instead of fords are
most of what the engineering bought. Then the line the road *had to take* gives some of it back: the
ratio of its length to the straight distance between the two towns measures how hard the country in
between is, and hard country is dangerous country. Traffic cannot supply that. Traffic says how much
is carried; it says nothing about how far round the carrying has to go.

Measured before the term was written, because a term that cannot distinguish its cases does not get
kept: the seven roads built on seed 42 have detour ratios from 1.00 to 1.41, and the term reaches 85
of 1,472 journeys with multipliers spread over 0.62 to 0.97. A paved road across easy country makes a
journey a third safer; a track dragged 45% the long way round is worth almost nothing. Nothing here
samples terrain — the path was searched once when the road was built, and its length has been sitting
on the route ever since.

#### What it produced

Seed 42, 300 years: **48 mishaps, 31 survived and 17 fatal**, against 5 battle deaths and 3
assassinations in the same run. Rare enough to be remarkable, common enough to appear — a High Priest
lost in a storm on pilgrimage, a Consul caught by weather in the hills, a merchant of 74 taken by
armed men on a road he had walked for forty years.

**The cause is carried twice, and that is not redundancy.** The clause that reads well in the
chronicle — "came to grief on the way to Shche, when the ship was driven aground" — reads as "died, of
when the ship was driven aground" in an obituary a line later. One string in both slots produces one
good line and one bad one, which is exactly the sort of defect that survives a demo.

#### What it disturbed

Three tests failed that were not about travel at all, and one of them was a real bug.

**A newcomer could be ordained on their wedding day after all.** M18's celibacy work closed three
doors and `BarredFromOrders` still had a fourth open: it asked what faith the *figure* professed, and
a spouse invented for a wedding professes none. So the guard saw a person of no faith and barred them
from nothing — the exact person the rule exists for. The vow that binds is the one held by the temple
standing where they live, and that is what it asks now.

**Two assertions were reading proxies.** A standing realm was required to have a seated ruler at the
final tick, but a ruler can die on a scheduled day after succession has made its pass for the year;
the same run carried one year further seats an heir. And a frontier post was required to stand in a
realm that had fought a war, when the model's own threat test also counts a live truce — and a truce
is sworn between a parent realm and a province that secedes from it. Seed 15 builds a post on exactly
that provocation. Both assertions now ask for their subject rather than for a stand-in that agreed
with it on the sample they were written against.

#### Deliberately not built

**A journey that ends in staying.** The most interesting thing a traveller could do is not come back
*and not be dead* — a merchant's family relocating to the partner city, a missionary who stays among
his converts. It is also a residence change across a realm boundary, which touches houses, offices
and civilization membership, and it belongs in a change that can be reviewed as being about migration
rather than smuggled into one about hazard.

**Pirates.** Lawlessness is a fact about the country around a town, and following it out to sea would
be borrowing a number from a place it does not describe. The sea has its own hazard and no brigands.

**Folding the routine itinerary.** Forty "travelled to Megalophura" lines are still forty lines. The
mishap gives the class a spine, but whether a merchant's standing circuit should collapse into one
recorded fact is a question about the chronicle's shape, not about travel, and it wants measuring
against the viewer's own filters first.

#### The follow-up: a journey that says what it was for

Landed immediately after, because the hazard made the class worth reading and then the class still
would not say anything. A journey rendered as *"travelled to Kaarikkagrad, on pilgrimage"* — a
destination and a category — and the export had held the answer since M16 in `Journey.ViaId`: a
route for trade, a holy site for a pilgrimage, a faith for a mission, a realm for a visit. Only the
template dropped it.

**A new grammar slot rather than a name in `Data`.** `{extra:kind}` resolves the first entity of a
short kind prefix among an event's extra ids, and renders as a cross-link like the named slots. The
alternative — writing the name into `Data` at record time, as `RevoltBroke` does for its leader —
needed no syntax version bump and would have produced dead text. A faith or a shrine named in a
chronicle line is a thing the reader should be able to click, so the grammar route won and
`SyntaxVersion` went to 3.

**One template, four errands.** The slot is absent when the event carries nothing of that kind,
which is what lets mutually exclusive clauses live in one template — exactly one of `{extra:hol}`,
`{extra:rel}` and `{extra:civ}` can hold for any given journey. `purpose` now ends in its own
preposition and the clause supplies the rest, so the four errands read:

> Tanislavius travelled to Sandomicenik, **on pilgrimage to the Shrine of Volaticula**.
> Imilk travelled to Tamattim, **to fetch copies from the Monastery of Gebalisarshalim**.
> Hranislavena travelled to Roshtau, **to preach among the Turovneans**.
> Kleon travelled to Akkaros, **on trade**.

**Trade names nothing, on purpose.** The route is carried and deliberately not printed: "traded to
Shche along the Aigionanvos–Shche route" tells a reader nothing the line already said. A slot exists
so that a template *may* use it, not so that every template must.

**The copying errand stopped lying.** `PickScriptorium` falls back to an ordinary town of the same
communion when no monastery is reachable, and the old wording said "to request copies" either way.
The errand now carries the monastery (`Tomes.ScriptoriumAt`, the same question `HasScriptorium`
asked, answered with the house instead of a yes) and is recorded as what it actually is — a circuit
among co-religionists — when there is no library to send anyone to. It fires in 11 of 12 seeds;
seed 42 is the exception, because both its monasteries are founded after year 267.

**No behaviour changed.** Verified rather than asserted: seed 42 exports the same 6,919 events with
identical `(year, kind, subject, object, location)` skeletons, the same 38 settlements, 1,365
figures, 5 wars and 63 routes. The 574 events that differ are the non-trade journeys, and they
differ in their purpose text and one via id. The fingerprint moved because the recorded facts moved,
which is the case the golden is meant to catch and approve rather than forbid.

---

### Follow-up: the host galaxy (M17, not a new milestone)

M17 rolled a star and a habitable body from the seed and stopped at the system. Astra Extera later
grew a host galaxy around the same idea — morphology, a habitable annulus, an observer's site,
metallicity enough for an iron core and ores — and Historia now carries that layer too. It is the
same contract one scale up: flavour, unique to the seed, visible in the export and the cosmology
tomes, and unread by any simulation decision.

**Its own stream, so the sky does not jump.** The galaxy is rolled from `world.galaxy.morphology`,
`world.galaxy.elliptical` and `world.galaxy.spiral`, never from `world.cosmology`. Adding it cannot
reshuffle the host star or the habitable body, which is the same isolation the world's name already
has from the history. The local-system checks still pass; two new ones record whether the site sits
in the galactic habitable annulus and whether the crust can hold iron and ores.

**Spirals are the common case; giant ellipticals are rare.** About one world in forty is an
elliptical. Spirals take a metal-rich ring outside a crowded inner disk, two or four arms, and a
thin disk a few hundred parsecs thick. Ellipticals are more massive, have no arms, and keep their
habitable shell farther out in a spheroid — the core is dynamically hostile. A site is rejection-
sampled until it has [Fe/H] high enough for an iron core (≥ −0.50) and ores (≥ −0.30), a supernova
rate no worse than 2.5× the solar neighbourhood, and a radius inside the annulus.

**Schema 31.** The export grows `cosmology.galaxy`. Cosmology tomes gain a "The host" section that
agrees about the galaxy the way they already agree about the star. The cosmology page draws the
galaxy face-on and edge-on, with the habitable ring and this world's mark. Schema 32 later added
comets on `world.cosmology.comets` and painted Astra's night sky — unresolved disk glow plus
resolved stars — from the same observer site, still unread by the simulation.

**Numbers still to sweep.** Elliptical frequency was set to 2.5% by argument, matching Astra. A
panel across seeds would confirm the rate, that no site falls through the metallicity floors, and
that the independent stream really does leave star class and orbit untouched — the tests already
assert the last two on 250 seeds.

---

### Personal quarrels: what a grievance does when it cannot start a war

The world could already produce a wrong done to a named person — an office taken away, a succession
lost, a relative murdered, a plot exposed and a name given to the court — and #128 gave those wrongs
somewhere to live, as a directed grievance on a bond. What none of it could do was be *acted on*.
Between not speaking at dinner and raising an army there was nothing, so two people who hated each
other for forty years produced exactly as much history as two people who had never met.

**The four causes are the whole permission.** A quarrel is opened by the event that caused it, not
by an annual survey of who dislikes whom. `Offices.Revoke`, the surviving loser of a contested
succession, an exposed conspiracy and a murdered relative each offer one; nothing else can, and a
grievance below 0.30 is not offered at all. That is deliberately a narrow door. A model that can
find hostility by scanning pairs will find a great deal of it, all of it plausible and none of it
about anything, and the export becomes a list of courtiers who dislike each other for no year.

**The ladder is visibility, not anger.** Grudge, insult, charge laid, satisfaction demanded. A rung
cannot be skipped, so a duel always has the record of the years it took to get there, and each rung
is harder to step back from than the one below it — the withdrawal chance is braked from 1.00 at a
grudge to 0.45 at a challenge. Climbing reads the grievance already in the bond, the anger derived
from memory, both dispositions and the realm's aggression; pulling back reads piety, custom,
whether anyone with standing is available to judge it, and rank.

**Rank is why this system is not the conspiracy system.** A subject with a grievance against their
own reigning ruler cannot call them out, so a power gap adds up to 0.30 of restraint and the quarrel
cools, is judged, or goes where such things went historically. `Conspiracies` and `Disputes` read
the same bonds and the same grievances and deliberately answer different halves of the same anger:
one is what you do to someone you can face, the other is what you do to someone you cannot. A
regression across the panel holds duels against reigning rulers at or below duels between equals.

**One wound model.** A duel wound goes through `LifeStories.Injure` — the same severity draw,
recovery years and permanent tail as a battle wound — and a duel death goes through `Houses.Die`
with `DeathCause.Duel`, so succession, offices, estates and bereavement all follow from it without
a private path. `FigureInjury.BattleId` became `CauseId` with a `SourceKind` beside it, which is the
only honest way to say that the cause is a battle in one case and a person in the other.

**Both pages, one record.** The two parties share the object rather than each holding a copy; the
viewpoint is derived at the export edge from which side is being read. Two copies of a quarrel is
two chances to disagree about what happened in it.

**Measured across seeds 2, 7, 11, 42 and 99.** Five to nine quarrels per 300-year world among
1,100–1,350 adults, the longest running 8–17 years, and 13–23 chronicle lines out of 9,000–16,000
events — 0.08% to 0.20% of the timeline. All four causes appear. Across the panel the outcomes are
20 lapsed (death or distance took a party first), 10 reconciled, 2 judged, 3 ending in a wound and
1 in a death. The tests hold the count under one per twenty adults and the event share under 2%,
which is the bound this system most needs: a world with two hundred feuding courtiers is not a
livelier world, it is a timeline in which nothing else can be read.

**Schema 35.** Figures gain `disputes[]` and an injury names its cause rather than its battle.

**Three latent faults it shook loose.** Moving every history is also a sweep, and it found three
things that were reachable before and simply had not been reached. A realm whose seat was taken in
a season after `succession` had run for the year kept a null capital until the following spring —
and for ever if it happened in the last year — so its living people exported as living nowhere;
`Realms` now reseats at the moment of the transfer instead of leaving the repair to an annual pass
that has already gone by. A figure who married and took orders in a realm professing nothing broke
no rule doing it, and a celibate faith arriving in their town twenty years later made them a
married priest of it retroactively; `ConvertTheFaithless` now declines to enrol them rather than
rewriting a career or a household after the fact. Reseating in turn had to release the governorship on the town it
promotes, for the same reason and with the same timing: a capital is governed by whoever holds the
throne in person, the office system drops such a posting on its yearly pass, and a seat promoted
after that pass has run would otherwise leave a governor sitting in a capital. And the road
ceiling, a per-world share, was being asked of an eighteen-route network where one road moves it
six points — it is now asked only where the share carries information, with the pooled bound doing
the work it always did.

The common shape of the first three is worth naming, because it is the same one the artifact
system's estate settlement hit a milestone earlier: an annual repair cannot see damage a seasonal
system does after it has run for the year, and in the last year of a run it never sees it at all.
Where the repair is cheap, doing it at the moment of the damage is strictly better than moving
another system onto the season.

---

### The sky is a thing that can be wrong about (M20, first slice)

M17 rolled comets on real orbits and left them as flavour: exported, unread, feeding no decision.
The interesting part was always their periods. Seed 11 carries one on 74.8 years and one on 160.7,
so a three-century run sees the first four times and the second twice — long enough for the same
object to be seen by people who never met, which is the only reason an interval can be noticed at
all.

**The schedule is derived, never stored, and never rolled.** `Skywatch.Apparitions` computes returns
from the orbit and the argument of periapsis, which serves as the phase so that no comet arrives in
year one merely because that is when the chronicle starts. A world simulated for three centuries and
one never simulated at all agree about every return, and a test asserts it. That property is the
whole point: a prediction made in year 152 can be checked against something the simulation knew
before the realm existed, rather than against a roll.

**A faint comet has to be rare.** Brightness alone admitted seed 7's ten-year visitor, which returned
thirty times and was written down a hundred and forty-eight times — a chronicle of the weather. A
bright comet earns its line at any period; a faint one needs twenty-five years, so that most people
who see it are seeing it once. Seed 7 went from 33 chronicled returns to 2.

**Looking up is not universal.** A realm records a return only if somebody there keeps records — a
scribe or a priesthood — and the odds read the realm's learning, the brightness, and whether it was
at war. Across the panel: seed 42 has nothing in its sky for three centuries, seed 99 has one
apparition ever, seed 11 has seventeen. The character of a world's astronomy falls out of the seed,
which is a better argument for the cosmology roll than anything M17 could make on its own.

**The best thing here was not designed in.** The interval an observer derives is what their own
realm's register held, so a realm that missed a return counts from the one before and gets a clean
whole multiple of the truth. Across the panel, thirty intervals are the real period and sixteen are
two, three, five or seven times it. Someone with a century and a half of honest evidence about a
seventy-five-year comet will name the wrong year, and the sky will refute them. That is a real error
mode of real astronomy arriving for free, and it is pinned by a test, because every claim #147 will
adjudicate rests on it.

**Where it runs.** In the artifact pass rather than a system of its own: an observation is a made
record like the tomes beside it, it needs the year's offices and households settled to know who keeps
the register, and a system of its own would change the order hash for a pass that writes a handful of
lines a century.

**Schema 36.** The cosmology gains the true schedule and figures gain what they wrote down, including
the realm whose register it went into — recorded rather than read off the observer later, because
people change realms and a book does not follow them.

---

### Letting the sky answer back (M20, second slice)

The observations of the first slice were only worth having if somebody drew a conclusion from them
and the world could say whether the conclusion held. This is that: a claim, in one of two registers,
and an adjudication that reads the rolled orbit and nothing else.

**Two wrong turns, both worth recording.**

The first was a phase bug with a lesson in it. `Apparitions(sky, from, to)` measures the phase from
its first argument, because that argument is normally the year the history opens. Asking it "did
anything return around here" by passing a three-year window silently re-anchors the entire sky to
that window and reports returns that never happened — which is what the adjudication did, and every
verdict it produced was noise. The fix is a `ReturnsIn` that always anchors at the history's start,
and a docstring on the other one saying why it cannot be used for that question.

The second was the design, and it is the more interesting one. Checking only *did the comet arrive
in the year you named* makes refutation unreachable. Every interval anybody derives is a whole
multiple of the true period, so a man who believes the comet returns every hundred and fifty years
looks up in the right year and sees it. His prediction is correct. His theory is not, and what shows
it is **the return in between** — the one his period says cannot happen. Refutation by an unpredicted
return is how a period is actually falsified, and it turns the doubled intervals of the first slice
from a curiosity into the failure mode they deserve to be. Seed 11 carries the case: someone derives
fifty-six years for a comet on twenty-eight and is caught out twenty-eight years later.

A third correction followed from the second. The rival a refuted claimant falls out with cannot be
required to be *vindicated*, because an early return arrives before anybody else's prediction has
come due. Nobody is shown up by a verdict the world has not delivered yet. They are shown up in
front of the person who disagreed with them, which is who they have to look at afterwards.

**The claimant is usually dead.** Across the panel every verdict lands after its author is gone,
because a period worth deriving is longer than the rest of a life. This is left exactly as it is: a
prediction that outlives its author and is then borne out is the best thing the system produces, and
it is what happened to Halley, who died sixteen years early. The living case gets a focused test
rather than a tuning knob.

**Measured across seeds 2, 7, 11, 42 and 99.** Forty-one claims, thirty-one mythic and ten measured;
four confirmed, one refuted, five never tested because the year they named lies past the end of the
record. Under one line in a hundred of the timeline, and two of the five worlds produce no claims at
all because their skies have nothing in them.

**Schema 37.** Figures carry what they held, the evidence it rested on, the year it named and the
verdict.

**Two things the wider suite caught that the panel could not.** A claimant can outlive their realm,
and when the sky answered, the residence lookup correctly returned nowhere and the memory had neither
a person nor a place to be about — one bug arriving as ten failures. Memories of a verdict now name
the realm, which is also the truer answer: a claim is entered in a realm's register and answered in
front of it, not in a particular building. And the plague reach band, 2–5 settlements per completed
outbreak, turned out to be a property of that test's five seeds rather than of the model: measured
across twelve, a completed outbreak reaches 2.1 to 7.0 and the pooled figure is 4.3, so the panel's
own pooled value sat a hair under a ceiling no measurement supported. Widened to the spread the model
has, with the abandonment share left to do the work it was written for.

### Three invariants that were always broken and never reached (M30, prerequisite)

The craftsman levy raises people, which advances the figure id counter, which re-forks every
disposition after it — so it moves every history in the engine. That is expected for a change that
adds people to a world. What it also did was roll the dice enough times to land on three latent
defects that no sampled world had ever hit. All three were confirmed against a control: with the
levy's single call site neutered, the engine reproduced the pre-change fingerprint **exactly**, and
all three tests passed on it. So these are bugs the levy *exposed*, not bugs it caused — and that
distinction is the reason they are fixed here, ahead of it, rather than worked around.

**A crown with no ground left.** `Realms.TransferResidents` refuses to hand over the losing realm's
sitting ruler, and sends them home to their own capital instead. Written for a realm that loses a
province and keeps a seat; applied to the transfer that takes a realm's *last* town, it strands the
word literally. `MoveRegion` has already cleared the capital and `Reseat` found nothing to replace
it with, so the ruler is settled at nowhere and stays recorded, for ever, living in the town of the
realm that finished him. Seed 16 carries the case: civ:3, no capital, no settlements, not active,
and its last king still resident in a town flying civ:1's flag. A crown with no ground is not a
crown anybody is a subject of, so its last ruler now goes with the town like everyone else in it.

**A governor of a realm that no longer holds the town.** The same pass moves a resident's realm and
touches nothing else, so a governor handed to the winner along with the province he governed went on
holding the loser's governorship of it. Every office in this engine is required to belong to the
realm its holder belongs to, and this was the one way to hold one that did not. Offices of the realm
left behind now end with the leaving — silently, and deliberately not through `Offices.Revoke`,
because a revocation is a disgrace that writes an event and opens a grievance. Nobody dismissed this
man; the ground moved under him, and the cession three lines above already says so.

**A reading lost from the town its author had already left.** A claim holding records where its
carrier sat when the pass last looked. For a book that is the answer — a book is where the holding
says it is, and everything that moves or burns one goes through that same file. For an author it is
not, because the carrier walks and the holding is re-seated only on years the claimant is alive.
Somebody posted to a governorship in one year and dead before the next spring had their reading
recorded as lost from the town they were posted *away* from: the last address the yearly refresh
managed to see. Two cases in one seed, both the same shape — a `Posting`, then a death the following
year. A loss by an author now reads the author's own residence history at the year the pass compared
against, and falls back to the holding wherever that history has nothing to say.

**And one test that was asking a weaker question than it thought.** `EveryCandidateTradeIsReachable`
ran a single millennium and asserted all eight trades appeared in it — which cannot tell "the engine
cannot make a shrine town" from "this world did not happen to", and that distinction is the entire
reason the test exists. Measured across twenty-four standard worlds, the trades are reachable at very
different rates: farming in 22 and mining in 21, against a shrine town in 8, fishing in 6 and
pastoral in 5. A one-world sample of a one-in-three event is a coin toss that gets re-tossed by every
change that moves a history. It now asks the millennium first, exactly as before, and only sends the
search on to further worlds for what that one missed — so the ordinary case costs what it always did
and a reshuffle no longer reads as a missing trade. The skew those rates describe is #275's business,
not this change's.

---

### The craftsman a year needs, raised out of the population (M30)

Giving guildsmen trades and giving objects makers were both landed before this, and together they
produced a disappointment worth writing down: across the five-seed panel at three hundred years,
**4 of 49 objects could name a maker**. The model was right and the sample was too thin. Recorded
figures are a handful per town of thousands, so the ordinary case is that the trade is plainly
there — the ore, the fuel, the wealth — and nobody in the record holds it.

**The door already existed and nothing had walked through it.** `FigureOrigin.Guild` has been
declared since crafts landed. Offices solved this exact problem years earlier: `IsAppointed` marks
the seats a court can fill from the population, `Notable` works a birth year back from a plausible
career, and a marshal who did not exist last year exists now because the realm needed one. A
craftsman is the same shape of fact, so the levy is deliberately the same shape of code.

**Demand pulls and nothing else does.** The levy fires at exactly one call site — the moment
`ArtifactSystem` asks for a maker by name — and nowhere else. There is no background trickle of
guildsmen. A world that makes nothing raises nobody, and the test that states this asks the record
rather than the code: every levied craftsman is the maker of something recorded in the very year he
was introduced. A levy that ever fired on anything but a need would leave someone with no object
against their name.

**Finding and raising are kept in separate files, and that is not tidiness.** `Makers` was written
with an explicit claim — "the maker is found, never invented" — and the honest response to changing
that was to leave it true of `Makers` and put the other half in `Levies`, which calls it first,
always. A town holding a goldsmith uses him rather than acquiring a rival. Keeping both in one place
would also have destroyed the distinction the provenance question turns on: a maker already in the
record is a different kind of fact from a maker the record went and found.

**The gate is asked unchanged, which is the whole risk this feature carried.** A levy that invented
its own eligibility rule would be a back door around the thing that makes crafts geographic — the
failure mode the issue named first. `Crafts.Supports` is the single place that says what a trade
needs from the ground, the water and the road, and the levy asks it exactly as someone coming of age
does. A jewel from a town with no wealth still names nobody. What changed is only *which* towns are
silent: the ones that could not have held the trade, rather than the ones whose craftsmen were never
written down.

**Age bands per craft, argued the way `CareerAge` is.** A master goldsmith has served an
apprenticeship and is not twenty-two; a sailor can be. Four groups: the long apprenticeships on
materials too dear to practise on (goldsmith, glassblower, armourer, shipwright, bookbinder, opening
in the thirties), the trades needing a shop of one's own (smith, mason, miller, dyer, brewer,
wheelwright, late twenties), the broad trades entered early and practised by many (weaver, potter,
baker, tanner, cooper, carpenter, charcoal burner, mid-twenties), and the sailor alone at 20–42,
because the sea took boys and did not keep old men.

**Three independent bounds, none of which compounds.** A levy fires only where no craftsman was
found, so a town never raises a second of a trade it holds; objects are capped per town by the
treasury limit, so demand is finite; and a town may hold one levied craftsman per 900 inhabitants —
the population at which a settlement becomes a town — counted over the living, because the question
reopens when the man it answered for dies. The attention budget is respected by construction rather
than by a rule: a levied craftsman holds no appointed office, so `Offices.HeadsAHousehold` already
answers no for him and the chronicle does not follow him into a nursery. That is asserted rather than
assumed, because "by construction" stops being true the moment somebody gives the levy a seat to go
with the trade — which is exactly what #248 proposes to do.

**Measured, and the measurement is the point.** Objects that can name their maker went from 4 of 49
across the panel before this series to **42 of 53 after it — 8% to 79%**. Regalia in particular is
now 21 of 21: every crown in the panel names the goldsmith who made it. The cost, against a stated
ceiling of one percent of a world's recorded people:

| seed | 300y figures | levied | share | 1000y figures | levied | share |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 1,164 | 1 | 0.09% | 3,287 | 6 | 0.18% |
| 7 | 1,921 | 10 | 0.52% | 15,536 | 79 | 0.51% |
| 11 | 1,529 | 8 | 0.52% | 5,490 | 28 | 0.51% |
| 42 | 1,743 | 12 | 0.69% | 8,345 | 65 | 0.78% |
| 99 | 1,789 | 6 | 0.34% | 15,922 | 55 | 0.35% |

The millennium column is what the ceiling was for, and it is the only part of this measurement that
argues anything. A world at a thousand years holds between three and sixteen thousand recorded
people against one to two thousand at three hundred — an order of magnitude more — and the levy's
share of them does not grow with it: 0.09–0.69% at three centuries, 0.18–0.78% at ten. Flat under a
tenfold increase in the thing it would have to compound against is what a sampling door looks like;
a second birth rate would have climbed. Seed 42 is the worst case at both lengths and moves from
0.69% to 0.78%, which is the width of the band rather than a trend.

The thousand-year figures are measured rather than tested: a five-seed millennium panel would have
been the slowest thing in the suite, and #185 exists because that mistake was already made once. The
one-percent ceiling is asserted at three hundred years, where it costs eighteen seconds.

**The golden moves.** Raising figures advances the id counter, and a figure's disposition is forked
on its own id — so every history after the first levy differs. This is a deliberate behaviour change
and the fingerprint is regenerated for it.

---

## Milestones

| # | Deliverable | State |
|---|---|---|
| M0 | Repo, solution skeleton, DESIGN.md | done |
| M1 | Vertical slice + terrain discipline | done |
| M2 | Determinism hardening | done (landed with M1) |
| M3 | Markov naming languages | done |
| M4 | Culture traits + settlement lifecycle depth | done |
| M5 | Figures: dynasties, succession, marriages | done |
| M6 | Diplomacy & war: named battles, territory transfer | done |
| M7 | Viewer depth: territory rendering, richer filters | done |
| M8 | Flavour: religions, artifacts, plagues, disasters | done |
| M9 | Phase 2 spike: raster-backed `ITerrainSampler` | done |
| M10 | Phase 2 proper: site selection with teeth on real terrain | **done** |
| M11 | Offices: appointments, governors, founding parties | **done** |
| M12 | Rulers who react: dispositions, realm fortunes, trait-aware elections | **done** |
| M13 | Sub-year time: seasons, dated events, scheduled episodes | in progress |
| M14 | Notable households: families for the figures an office raises | **done** |

M12 landed first. `Disposition` is the record both milestones read, so building it once — rather
than landing `Centralism` alone with M11 and folding it in a milestone later — was the cheaper
order, and the foundation went in without changing a single existing history. M11 and M10 remain
independent of each other: no terrain dependency one way, no figure dependency the other.
See *Offices: what a court does with the people it already has* and *Rulers who react: a people,
a person, and a recent past* above.

M13 follows M10 rather than running beside it, and the reason is the golden: both regenerate the
seed-42 fingerprint, and a single regeneration covering two milestones' worth of change is
exactly what that test exists to prevent. It touches every system in the engine and is therefore
staged so that the first step of it changes no history at all — see *Time: seasons on the year,
and days where they are earned* above.

Unrest and cultural drift — a people that deposes a ruler it has diverged from, or slowly
becomes what a long line of them wanted — are the two halves of the loop M12 leaves open, and
are not scheduled.

### As built

Sixteen yearly systems, in order (the order is hashed). `crown` settles first — each realm's
fortunes fade by a year and the values it will be governed by are fixed before anything reads
them, so every judgement made within one year is made against the same ruler in the same mood.
Then: `population` → `plague` →
`disaster` → `settlement-lifecycle` → `specialization` → `expansion` → `religion` →
`diplomacy` → `war` → `trade-routes` → `figure-incidents` → `figure-lifecycle` →
`succession` → `houses` → `artifacts`. Reads as a causal chain: populations change against the
harvest, pestilence and the land take their share, settlements acquire character, pressure moves
borders and faiths, neighbours judge each other, wars are fought, commerce responds to the
resulting peace, exceptional hazards and then biological mortality empty thrones, succession
fills them, houses continue, and what the survivors made is written down.

Diplomacy follows expansion so an opinion is formed about the frontier that exists rather
than last year's, and war follows diplomacy so a war declared this spring is fought this
summer. The last three remain the tightest coupling in the list, and war now leans on the
same property: deaths must precede succession or a realm spends a year without a ruler for
no reason the chronicle can explain — as true of a king killed at a siege as of one who
died in bed — and succession must precede the houses or a new king's brothers are still
ranked as heirs on the day he is crowned, and marry accordingly.

Measured on seed 42, 300 years, 8 civilizations, 4096-unit world:

| | M1 | M4 | M5 | M6 | M7 | M8 | M9 |
|---|---|---|---|---|---|---|---|
| Wall clock | ~65 ms | ~67 ms | ~215 ms | ~250 ms | ~233 ms | ~240 ms | ~253 ms |
| Events | 359 | 950 | 3,299 | 3,216 | 3,225 | 3,083 | 3,083 |
| Settlements | 96 | 96 (15 cities), 1 abandoned | 96 (15 cities), 1 abandoned | 91 (15 cities), 1 abandoned | 91 (15 cities), 1 abandoned | 75 (13 cities), 1 abandoned | 75 (13 cities), 1 abandoned |
| Figures | 81 | 81 | 1,072 | 1,033 | 1,033 | 919 | 919 |
| Houses | — | — | 16 (8 standing, 8 died out) | 15 (6 standing, 9 died out) | 15 (6 standing, 9 died out) | 15 (4 standing, 11 died out) | 15 (4 standing, 11 died out) |
| Wars / battles | — | — | — | 10 / 38 | 10 / 38 | 10 / 40 | 10 / 40 |
| Faiths / artifacts | — | — | — | — | — | 13 / 27 | 13 / 27 |
| Civilizations fallen | 0 | 0 | 0 | 2 | 2 | 3 | 3 |
| Simulation samples | 6,050 | 6,050 | 6,050 | 5,990 | 5,990 | 5,798 | 5,798 |
| Export size | 0.73 MB | 0.73 MB | 1.36 MB | 1.36 MB | 1.36 MB | 1.31 MB | 1.31 MB |
| Tests | 100 | 100 | 114 | 129 | 134 | 145 | 164 |

**M9's column is M8's column, and that is the result.** A milestone that added a second
terrain backend moved nothing but the test count, because the export fingerprint for seed 42
is unchanged — the same history, byte for byte, which is the only proof that the new backend
was added *beside* the simulation rather than *into* it.

**Terrain sampling went down.** Two systems that both reason about geography added nothing
to the budget — every question they ask is answered from region statistics derived once at
world creation — and the small fall is fewer settlements being founded, because conquest
took two realms out of the expansion business. A milestone about war costing negative
terrain samples is the discipline working.

**One seed is a poor sample of a stochastic process**, so the war figures are quoted
across eight. Per 300-year world: **15.5 wars, 59 battles, 11 sackings, 10 provinces
ceded, 4.8 alliances sworn, 5.4 calls to arms answered, 1.6 civilizations conquered.** The
spread is the point — seed 1 fights five wars and loses nobody, seed 99 fights
twenty-four — and worlds have characters rather than a common rate. Wars run a median of
six years and rarely past fifteen. All four grievances occur: 46 conquests, 39 border
disputes, 21 wars of revanche, 18 pressed dynastic claims. Aggressors win about four times
as often as defenders, which is what choosing when and whom to fight is worth, and two
wars in five settle nothing at all.

**Civilizations now fall, and it took conquest to do it.** Climate alone never could: a
capital sits on the best land its realm could find and carries a capacity bonus, so a
realm sheds its marginal holdings and keeps its seat. Through M5 a three-century world
lost nobody. It now loses one or two, and an 800-year world with fifteen realms ends with
seven — eight fallen, seven of them conquered outright.

**Event volume fell, and that is the trade rather than a regression.** 3,299 → 3,216 at
three centuries, and 19,257 → 15,890 over 800 years with 15 civilizations. War adds a few
hundred events of its own and removes the realms that were generating thousands: a
conquered realm holds no more courts, and courts are what produce births, marriages and
successions. Approaching the brief's 50k target now depends on M8's flavour systems and on
longer runs rather than on more realms surviving. The viewer is built for 50k regardless.

**One aggressive culture can dominate a world, and the chronicle says so plainly.**
Heraanes on seed 42 rolls Aggression 0.97, declares nine of the world's ten wars,
extinguishes two realms and takes five provinces across three centuries — every province
any realm took from another that run. That is not a runaway to tune out — it is the trait
doing exactly what it is for, and it is the most legible thing in the export.

**Houses consolidate over long runs, and war accelerates it** — an 800-year world now ends
with four houses standing and twenty died out, against seven and eighteen before M6. A
conquered realm is a court that stops producing heirs, so the houses that were following
it stop being written about; the mechanism is the same one that always drove
consolidation, with conquest supplying more of the input. Two rules slow it without
stopping it, and neither should stop it: an elective ballot fields one candidate per house
rather than a whole line, and passes over a house that already rules elsewhere.
A handful of great houses spread across neighbouring realms by marriage is what
late-medieval Europe actually looked like.

**Government form is legible in the shape of a ruler list.** Over three centuries the two
chiefdoms hold 18 and 19 reigns between one and two houses; the three realms that elect a
ruler for a fixed term hold 25, 28 and 41 across five to seven. A theocracy that elects for
life sits between them at 13 across three. The office changes hands on a schedule, and it
changes families while doing so — which is exactly the difference the law was meant to make
and the thing that was invisible before the ballot fielded one candidate per house.

**Abandonment is rare by design** — one settlement in 300 years, more over longer runs.
Marginal settlements are only founded once a civilization has run out of good land nearby,
and on a 1024-region world that takes centuries.

The martial spine of one world, seed 42 — every declaration, sacking, cession and peace
in three centuries. Note that the same world's dynastic spine now reads differently from
the one M5 produced: conquest changed which courts existed to have successions in.

```
 75  Heraanes declared war on Tyroslenses, in naked conquest. So began the War of Fjordvik.
 76  Calatae was sacked by Heraanes, losing 415 people.
 79  Fjordvik was ceded to Heraanes, and with it Calatae.
 79  The War of Fjordvik ended after 4 years, in victory for Heraanes.
 79  Tyroslenses came to an end after 78 years, its last holdings taken in war by Heraanes.
125  Heraanes declared war on Smolenovtsi, in naked conquest. So began the War of Sland.
127  Sandomice was sacked by Heraanes, losing 140 people.
130  Sland was ceded to Heraanes, and with it Sandomice.
130  The War of Sland ended after 5 years, in victory for Heraanes.
130  Smolenovtsi came to an end after 129 years, its last holdings taken in war by Heraanes.
187  Heraanes declared war on Lundfjilaiset, in naked conquest. So began the War of Taipalsvik.
197  The War of Taipalsvik ended after 10 years, with neither side prevailing.
212  Calatates declared war on Juvaltavaki, over the frontier. So began the War of Draugrad.
222  Puolijoki was sacked by Calatates, losing 113 people.
224  The War of Draugrad ended after 12 years, with neither side prevailing.
231  Heraanes declared war on Lundfjilaiset, in naked conquest. So began the Second War of Taipalsvik.
235  The Second War of Taipalsvik ended after 4 years, with neither side prevailing.
241  Heraanes declared war on Calatates, in naked conquest. So began the War of Asgarnesberg.
246  Falerienum was sacked by Heraanes, losing 667 people.
246  Mordvik was ceded to Heraanes, and with it Falerienum.
246  The War of Asgarnesberg ended after 5 years, in victory for Heraanes.
250  Heraanes declared war on Lundfjilaiset, pressing a claim through marriage. So began the War of the Lykos Succession.
256  Mordaljoki was ceded to Heraanes, and with it Eldfellirvik.
256  The War of the Lykos Succession ended after 6 years, in victory for Heraanes.
269  Calatates and Ilibalim swore an alliance.
274  Heraanes declared war on Lundfjilaiset, in naked conquest. So began the Third War of Taipalsvik.
276  Eldfellir was sacked by Heraanes, losing 551 people.
278  Taipalsvik was ceded to Heraanes, and with it Eldfellir.
278  The Third War of Taipalsvik ended after 4 years, in victory for Heraanes.
290  Heraanes declared war on Juvaltavaki, in naked conquest. So began the Second War of Draugrad.
293  Puolijoki was sacked by Heraanes, losing 273 people.
297  The Second War of Draugrad ended after 7 years, with neither side prevailing.
299  Heraanes declared war on Lundfjilaiset, in naked conquest. So began the War of Skoghaboenes.
300  Snorranes was sacked by Heraanes, losing 108 people.
```

Everything M6 was for is legible in that list without knowing anything about the model.
Heraanes is the world's aggressor and has been since it rolled its culture. Lundfjilaiset
is the neighbour it cannot finish, attacked four times in a century — twice to a
standstill, once on a marriage claim and once for a province. Two realms end. The wars
that settle nothing are as visible as the wars that do, which is what stops the
chronicle reading as a scoreboard.

### M7: the map in time

The only figure M7 moved is the event count, +9 on the standard seed, and that is the
milestone working as intended: it is a viewer milestone, and the engine changes it needed
were three missing records rather than any change to what happens.

**Territory is drawn as realms, not as the cells it is stored in.** One filled path per
realm and an outline only where the neighbouring cell belongs to somebody else. The
per-region rectangles it replaced made every realm look like graph paper and made a
frontier between two realms indistinguishable from the seam between two provinces of one —
on a map whose subject is where the borders are.

**Every political layer is drawn for a selected year**, replayed from the chronicle:
borders, which towns existed and at what size, who sat which throne, and the battles fought
that year. The slider plays. Scrubbing an 800-year world of 15,909 events costs ~7 ms a
step, so playback runs at its full rate on the largest history the engine currently
produces — the cost is one binary search per region rather than a snapshot per year, which
is also why the export did not have to grow.

**It changes what the world file is worth reading for.** Seed 42's flat final map shows
Heraanes holding 22 regions. Scrubbed, it shows how: one region for its first thirty
years, four by 79, and 22 by 286 — of which **18 came from settling empty land and five
were taken at a peace table**, in 79, 130, 246, 256 and 278. Every one of those five years
is the last year of a war it declared, and its page shades the years it spent at war
behind the extent curve, so the five steps that sit on a shaded band separate themselves
from the eighteen that do not. The realm that reads as a runaway in the summary reads as
nine declarations and a great deal of ordinary expansion in the history, which is the
difference the viewer exists to make.

**Filters are faceted, and the counts are the point.** Each list carries filters built from
what is actually in the world, and each option shows how many rows it would leave —
counted against every other filter but its own, so narrowing to cities tells you how many
are known for mining rather than repeating that there are ninety settlements. It answers
the comparative questions the tables were already sorted for: which wars moved a border
(5 of 10), which houses ruled more than one realm, which figures married in rather than
being born to a house.

### M8: flavour, and what it cost

Four systems — plague, disaster, religion, artifacts — and one order change. The year now
reads: population → **plague** → **disaster** → lifecycle → specialization → expansion →
**religion** → diplomacy → war → figure-lifecycle → succession → houses → **artifacts**.
Plague and disaster follow growth so a year's mortality applies to a settlement that has
already grown, and precede the lifecycle so a town gutted this year is judged this year.
Religion sits between expansion and diplomacy for the reason diplomacy sits after
expansion: an opinion should be formed about the frontier *and the faith* that exist now.

**Faith is held by settlements, not realms.** A state religion would have been one field
and a decree, with nothing happening between decrees. Per settlement, a faith crosses a
border before it crosses a throne, a realm can be religiously divided, and a schism has
somewhere to start. A realm's own faith is derived — whatever its capital follows —
which means a realm can change religion having converted nobody, by losing the capital it
had. Six such changes on seed 42.

**Faith now leaves architecture and geography behind.** Every new faith establishes a holy
site, and established congregations sometimes raise another as they convert. A temple, church or
shrine inside a town shares its settlement coordinate; a monastery or sanctuary beyond the walls
is a first-class location with its own exact coordinate in the surrounding region. The distinction
matters because an independent pilgrimage site is not a settlement — it has no invented population
or owner — while both kinds remain on the map after the faith fades or the nearest town empties.
Remote sites reuse the exact terrain grid refined when their nearby settlement was founded, so
religious geography does not introduce a per-year terrain-sampling cost.

**Plagues had to be bounded, and finding out how was the milestone's real work.** The
first cut spread along distance and traffic with no other term, and produced five
pandemics in three centuries that each reached *every inhabited settlement in the world*:
eighteen abandonments against M7's one, five cities left of fifteen. The flavour milestone
had become the dominant force in the model. What was missing is that people react — a
plague two towns away closes gates and turns travellers back — so the spread chance now
decays against how far the outbreak has already got. One line, and it is the difference
between a regional catastrophe and a world-ending one. Across eight seeds a world now sees
**5 plagues per 300 years, each reaching about three settlements and killing 12,300 people
between them**.

**Every disaster is drawn from the ground it struck**: floods need a river, storms a coast,
eruptions violent geology and height, wildfire a dry warm biome with something to burn. So
the map explains the chronicle — the mining town in the mountains is shaken and the coastal
trading city is wrecked by storms — and it costs nothing, because every trait consulted is
a region statistic derived once at world creation. `FlavourTests` asserts the property
directly: no settlement is ever struck by a disaster its terrain cannot produce.

**The one term that changes M6 rather than adding beside it is faith in diplomacy, and it
was measured rather than assumed.** Running eight seeds with the coefficient zeroed and
again at its chosen weight: **16.9 wars and 64.5 battles without it, 20.4 and 78.1 with**
— about a fifth more war, with settlements, cities and figures unchanged to within noise.
M8 deliberately stopped there. The later war-cause pass kept that pressure and added two
narrow grievances on top: a devout realm can name one relic in a neighbour's treasury, or
a sufficiently fervent faith can make a war against another faith explicitly religious.
Difference alone is still only a thumb on the diplomatic scale.

**Two pre-existing bugs surfaced, both found by plague deaths reaching code that had never
seen a death.** A figure holding two offices at once — a regency and a throne — had only
the most recent closed when they died, leaving a regent recorded as governing three
centuries after their death; deaths now close every open title. And a realm could be
declared upon while already fighting, because the declaring side checked whether *it* was
at war and never whether its target was: on seed 99, Vladane was called into an ally's war
in 296 and declared upon in 297. Both were reachable before M8 and neither occurred in any
tested seed, which is the argument for adding systems that push on the ones already there.

**Seed 42 is a harsh draw and the table above says so.** Six plagues killed 22,670 people
there against a mean of 12,300, which is why it ends with 75 settlements and 13 cities
where the eight-seed mean is 100 and 27. Abandonment stayed rare as designed — 0.1 per run
across seeds, one on seed 42, unchanged from M4 through M7.

**Looting is the most evocative thing here and the rarest**: 0.9 artifacts carried off per
world. It needs a sack of a settlement that happens to hold one, and with 24 objects spread
across a hundred settlements the overlap is thin. It is left alone rather than tuned up,
because the objects are meant to be famous and a world where everything portable changes
hands every generation makes them inventory. Seed 42's single instance is exactly the page
the model was built for: Reykholmasalmi held two relics, made in 71 and 96, and when the
place was sacked in 142 one was carried off to Aigionanvos and the other did not survive
the night. Both facts are on both objects' pages, and neither needed an event kind of its
own — a sack already knew how to happen.

**A tome contains the history available when it was written, not the final export's
omniscience.** Books choose among a ruler's life, a commander's service in one war, the
settlement's faith and its own local annals, then preserve several linked passages on the
artifact. A campaign account written before the treaty continues to say that the outcome
was unsettled even after the simulation knows the victor. Rites and teachings are the one
invented part: they are derived from the faith's identity rather than from the individual
book, so two codices of one religion agree about what its followers do.

### A figure's own faith

Congregations are still settlements. A person is not. Before this, the only faith a figure
had was whichever church their town or their realm currently named — so a high priest of a
fading church was indistinguishable from their neighbours, and a child raised after a
conversion was rolled as if the sermon had never happened.

**`Figure.ReligionId` is personal.** Assigned at birth from the birthplace, then a parent,
then the realm. Living people born before any faith existed pick one up the year it reaches
their residence, without rewriting the disposition already rolled. A town that converts does
not convert its people: that is the whole reason the field exists. If it always matched the
residence it would be denormalised data.

**The faith tints the disposition, and does not consume the roll.** `Disposition.Roll` still
draws around the culture from a fork on the figure's id. `FaithCharacter.Inclines` is the
teaching — dogma onto the six cultural dials, authority onto centralism — and
`Disposition.TintedBy` blends toward it by a piety-weighted pull. A worldly sibling of a
devout one drew the same numbers; the devout one moved further. No further dice, so adding
the tint cannot shift any other stream.

The same teaching is the second consumer of `Inclines`: a fervent establishment's
`Succession.Wanted` blends toward it, so a church of warfare asks for a warlike ruler and
not merely a pious one.

Holy office reads the person. A courtier of another church is not eligible for this one's
seat; taking the seat is how a faithless one enters it.

**Schema 16** carries `religionId` on each exported figure.

### Faith character: what a religion is, not only how hard it presses

M8 gave every faith a name, a founder, a fervour, and a congregation. That was enough to
spread, schism and fade, and not enough to tell two churches apart. Fervour is how hard a
faith presses *outwards*; it does not say how many gods it admits, who may speak for it,
whether it will coexist, or how readily it splits. Those are now a `FaithCharacter`,
rolled once at founding from the culture it arose among — piety colours the gods and the
church, tradition the clergy, learning a monastic bent — and never revised. A later
congregation that believes something else is a schism, not an edit.

**The dials besides fervour each move an outcome in the religion tick.**

| Dial | Moves |
|---|---|
| **Fervour** | Conversion press (unchanged role) |
| **Zealotry** | How hard a congregation holds what it already believes |
| **Tolerance** | Damps conversion of a neighbour that already believes something else; gates religious war |
| **Schism proneness** | Per-faith split chance, further weighted by authority |
| **Syncretism** | Kinship conversion (parent/child, or the same gods when both sides are syncretic); how close a splinter stays to its parent |

**Structure is not flavour.** Deity structure *admits* holy-site dedications, it does
not merely bias them: a monotheism raises houses to a God or a saint, never to a nature
spirit or an ancient god; an animism does the reverse. Authority admits the form of the
house — a church is a hierarchical (or monotheistic) word, and an animism will not
raise one — and how readily the crown names a high priest. Wealth practice tilts
independent sanctuaries (mendicant) against landed temples. Offerings follow dietary
rules, so a dry congregation is not described leaving wine. Clergy admission is read
when a high priest is invented or chosen from court: a male-only faith does not raise
a priestess, a bloodline faith prefers a dynast, and a celibate clergy is refused
marriage for as long as they hold the seat.

**Cosmology, dogma and observance are the identity tomes already promised.** Rites and
teachings used to be a random pick forked on the faith's id, which made two books of one
religion agree without either of them describing *this* religion. They now pick from
tables keyed on deity, afterlife, dogma, diet, dress and festival season. The festival is
a season because the world's calendar has four; it is named in the books and is not yet
a yearly tick.

**Schism inherits.** Cosmology usually survives a split — people leave a church over who
may speak for it, not over whether the soul transmigrates. Authority and dogma are the
seats of the argument. A syncretic parent keeps its children closer.

Bloodline clergy made high priests out of dynasts, who enter the marriage pool that
invented clergy never do. A sitting officer who moved realm on marriage left their seat
in one civilization and their person in another — the M5 class of bug, now also covering
every office below the throne. `HouseholdSystem.WhoMoves` will not move a sitting officer;
a foreign officer is not a marriage candidate.

Fervour itself is still the first draw on the faith's own stream, so the number that
already fed diplomacy, succession and religious war did not move to make room for the
rest. The character stream is a fork of that one.

#### What this does not yet do, and where it should land

These are stored so a later system can read them rather than invent a second vocabulary.
None of them should grow a parallel "religion flavour" table.

| Term | Belongs to | Why it is not wired yet |
|---|---|---|
| Tithes / landed wealth as an economic fact | `PopulationSystem` / harvest | A tithe that moved carrying capacity would be the first religion term to change M4's demography. Measure it the way the M8 faith-in-diplomacy coefficient was measured, or do not add it. |
| Festival as a yearly gathering | a calendar tick; then trade and opinion | Would boost traffic on routes into a holy site's region in that season, and perhaps standing between co-religionists. Needs a seasonal pass that does not currently exist — the year is the tick. |
| Daily prayer / dress / diet as settlement modifiers | population happiness, if that ever exists | Observance is currently chronicle-facing. A happiness dial would be a new system, not a new religion field. |
| Hereditary priesthood as true office succession | `OfficeSystem` / `FillMode.Customary` | **Built in M14.** `Offices.HeirTo` gives the last holder's child the seat, weighted by Tradition and pushed down by the ruler's Centralism. Bloodline clergy still prefers a dynast from court and is tried first: drawing every priest from the ruling house is a different claim from one family keeping one seat. |
| Tolerance as a diplomatic standing term | `DiplomacySystem.NaturalStanding` | Faith-divide is still the measured M8 coefficient (piety × same/different). Replacing "different" with a tolerance-weighted distance would rewrite war volumes. Measure it before substituting. Tolerance currently only gates whether a fervent faith will *name* the war religious. |
| Syncretism absorbing neighbour traits in place | religion tick | Absorbing would mutate a living faith, which this model forbids: change is schism. A later "local rite" overlay on a settlement is the honest version — the faith stays, the town's observance drifts. |
| Holy sites as pilgrimage magnets | conversion pull / trade | Sites already exist as geography. Weighting conversion pull by a nearby shrine, or founding a seasonal fair, is the next use of that geography. |

**Schema 14** carries the character on each exported faith. The golden moves because
conversion, schism, holy-site form, appointments and tome text all read it.

**Written works circulate without becoming a pile of new artifacts.** A tome's copying
ceiling is fixed when it is written: tradition, mercantile culture, religious subject matter,
city and capital scriptoria, and trade, craft or shrine specializations make duplication more
likely. Some manuscripts remain unique, most reproducible ones allow one or two additional
settlement copies, and a hard ceiling of four preserves scarcity. The ceiling is only potential;
an actual copy takes a later yearly roll and passage within a realm, along the tome's faith, or
over a persistent trade route. Each copy records its destination and the settlement
whose exemplar it used, so distribution can branch gradually without giving every copy the full
provenance and fame of a singular treasure.

### M9: terrain from somewhere else

The claim the whole three-phase plan rests on is that the simulation runs against an
abstract terrain interface and the backend can be swapped without touching simulation
code. Until this milestone that claim had never been tested, and could not be: the only
backend in existence was written alongside the interface, by the same hand, and produced
every field the interface asks for. M9 is the first time something else answers.

**Rasters, not a library.** Of the three routes in the Phase 2 notes, the raster one is
built. A backend that consumes heightmap and climate planes binds to no generator's
codebase, so Azgaar's Fantasy Map Generator, a WorldEngine export, a GIS raster and a
painted heightmap are all the same amount of work — one conversion. The format is PGM,
which is not a fashionable choice and is the correct one: the engine takes no NuGet
dependencies so that the assembly which eventually loads into Vintage Story cannot
conflict with the game, and the BCL decodes no image format whatsoever. PGM is the one
raster format that is a hundred lines to parse, and everything writes it.

**Sea level is zero by construction, not by arithmetic.** The datum rule was written in
M1 — heights are metres relative to a sea level of exactly 0, no backend defines its own
— and a foreign heightmap is the first thing that could break it. Generators put the
shoreline where they like; Azgaar's is 20 on a 0..100 scale. Mapping such a plane through
a single linear range puts the coastline wherever the arithmetic lands, and every coastal
settlement in the world with it, in a world that still looks entirely plausible. So the
manifest names the shoreline value and the loader scales the two sides of it separately.
The join is exact, which turns the contract from something a manifest author has to get
right into something the loader cannot get wrong.

**`TerrainCapabilities` finally has a backend that declares less than everything.** The
flag set was written in M1 against a stated fear: Phase 1's noise sampler produces six
fields as easily as one, so code written against it would silently assume everything is
always available. That fear was untestable for eight milestones. Real generators export a
heightmap and, with luck, one climate layer — so the raster backend requires only height,
models the rest from latitude and elevation, and leaves the modelled fields **out of its
declaration**. A bare heightmap runs a full world and reports honestly that five of its
six fields are inferred. The CLI prints the split, because a world built on a heightmap
should say so rather than present six numbers as though they were all observed.

**Interpolation inside a backend is not the interpolation the contract forbids.**
`ITerrainSampler` tells implementations to stay dumb — no caching, no interpolation — and
a raster sampler does bilinear reads. That rule is about not duplicating `TerrainAtlas`,
which decides *which* points are worth paying for. Reading between the values of a finite
raster is how this backend answers the point it was asked about at all; nearest-neighbour
would quantise every coastline to the raster stride and put settlements on a visible grid.
The distinction is worth stating because the rule as written does not make it.

**The engine exports the format it consumes, which is what made the proof possible.**
`--emit-terrain` bakes Phase 1's noise world out as a raster set. That gives the test
suite the same world by two completely different routes — evaluated as noise, and read out
of a file — reachable from a seed rather than from a multi-megabyte fixture nobody dares
regenerate. It also gives anyone wiring up a real generator a reference manifest to
compare theirs against.

**The terrain crosses intact. The history does not, and cannot.** Baking seed 42's
4096-unit world and reading it back:

| Bake resolution | Units per pixel | On disk | Worst height error | Mean | Shoreline disagreement | Events |
|---|---|---|---|---|---|---|
| 128 | 32 | 256 KB | 40.9 m | 0.43 m | 0.12% | 3,874 |
| 256 | 16 | 928 KB | 19.8 m | 0.19 m | 0.05% | 3,489 |
| 512 | 8 | 3.5 MB | 6.2 m | 0.14 m | 0.03% | 3,571 |
| 1024 | 4 | 14 MB | 3.8 m | 0.13 m | 0.02% | 3,253 |
| *noise, direct* | — | — | — | — | — | *3,083* |

At 1024 the reconstructed world is within four metres of the original at its worst point,
a tenth of a metre on average, and agrees about land versus sea at 99.98% of points. It
still produces a different three centuries. Nothing is wrong: a candidate site's score
moves by a fraction, one founding lands a region over, and three hundred years compound
it. The history converges toward the noise world as resolution rises and never arrives.

That result is worth more than a matching one would have been, because it is what forced
the provenance work. **A world file that recorded only the seed and the numeric config
would have claimed those five runs were the same history.** A raster backend's input is a
set of files, and a file path is not the pixels — re-export the map and the same path is a
different world. So `WorldConfig.TerrainSource` carries a content digest of the manifest
and every plane it names, and the config hash folds it in. The five rows above have five
different config hashes.

**It is folded in only when it is set**, which is a deliberate asymmetry rather than a
shortcut. An empty source means the procedural backend, whose inputs are already hashed;
appending it unconditionally would have changed the config hash of every world generated
before Phase 2 existed, and with it the golden fingerprint, for a run whose history had
not changed by one event. That is precisely the reflex the golden test exists to
discourage — regenerate often enough for reasons that are fine and you will regenerate the
one time it was not.

**The sample budget did not move**, which is the quieter half of the result. A history over
rasters spends 5,870–6,098 samples against noise's 5,798, across every resolution tested.
The budget is a property of how the simulation asks its questions rather than of who
answers them — and if swapping the backend had moved it, the three-tier access pattern
would have been measuring the noise sampler rather than the simulation all along.

**What the spike does not prove.** A raster read is an array lookup, so nothing here
exercises the cost model that the tiering exists for; that remains asserted by
`CountingTerrainSampler` against a hypothetical 1–2ms sample. And no external generator has
been driven through the route end to end by a person — the round trip proves the format and
the contract, not that Azgaar's export ranges are what its documentation says. Both are
Phase 2 work rather than spike work, and site selection growing teeth on real terrain
(M10) is the natural place for them.

M10 did the first and **not** the second. The second was finally done on its own, against
WorldEngine — see *The Phase 2 terrain trial* below for what held and the six things that
leaked. The cost model is still asserted against a hypothetical sample, because a raster
read is an array lookup whichever generator wrote the array.

### M10: the ground decides

The score `SiteSelection` used could not describe a site. Across eight seeds its fertility and
height terms spread **0.071** over the 64 candidates of one decision while its river and coast
booleans spread **0.184** — so the choice was made by one flag, quantised to a grid four times
coarser than the choice itself, and a quarter of decisions had no water variation at all to go on.
Nothing asked whether the ground could be built on, so **19.6%** of settlements stood on a grade
steeper than 1-in-2 and the worst stood on 2:1.

**What it produced.** Water became a distance and shelter a weight; confluences, river mouths and
passes became worth something; slope became a quadratic penalty; and region habitability stopped
treating a river through the middle the same as a headwater at the corner.

| | before | after |
|---|---|---|
| settlements on a grade steeper than 1-in-2 | 19.6% | **5.6%** |
| p90 grade under a settlement | 0.779 | **0.437** |
| worst site in eight worlds | 2.081 | 2.038 |
| settlements / cities | 542 / 189 | 555 / 213 |
| terrain samples per run | 5,798 | 8,969 |

Every site now records what it was chosen for, and the rare characters are the ones that make
cities: **64% of harbours, 60% of open-coast sites and 47% of river mouths reach city size, against
34% of unremarkable ground**. That is the milestone's real result — not that towns moved, but that
where a town is now explains how large it got.

#### Where the build disagreed

**A col is not a mountain.** Passes were specified as saddles that are themselves high and steep.
Both conditions are backwards: measured over eight seeds a saddle's median height is 58–344 m
against a 520 m base land height, and its grade is consistently *lower* than the land around it —
which is exactly why anyone crosses there. Under the original gates seed 42 found 87 saddles and
called none of them a pass. What has to be formidable is the barrier either side, not the gap.

**A shore is half-enclosed by definition.** Harbour shelter, counted over the eight touching cells,
put every shore in every world between 0.38 and 0.83 with the bulk within a few hundredths of a
half — because what it actually measures is "this water is beside a shoreline", which is as true of
a headland as of a bay. It needed a three-cell radius and stretching over the range a shore really
occupies. The same trap `Fertility` fell into in M4, in a different costume.

**A linear slope penalty cannot work.** Two linear versions moved the median site grade by
hundredths and left the worst site on 2.8, because a linear response has to choose between ignoring
cliffs and punishing hillsides. Squaring it separates the two: ordinary slope costs almost nothing
and unbuildable ground costs more than any other term returns.

**Defensibility was tried four ways and cut.** It was one of the four ingredients this milestone
was named for, and at the resolution a siting decision can see, prominence and steepness are not
merely correlated — they are the same measurement, so rewarding one is rewarding the other:

| | on 1-in-2 ground | median grade | sites called a spur |
|---|---|---|---|
| no defensibility term | **8.4%** | 0.231 | — |
| rise above the touching ring | 12.8% | 0.262 | 0 |
| rise above the ring beyond it | 14.8% | 0.283 | 16 |
| the same, gated on buildable ground | 13.1% | 0.283 | 7 |

The best case bought a label on 3% of settlements for six points of exactly the defect the milestone
existed to remove. Held to the bar the design set — a term that does not earn its place is cut
rather than kept for flavour — it went. Defensibility as a property of *ground* is what failed;
walls and garrisons remain open to whatever eventually reads `IsFortified`.

**The sample budget moved, and the design said it must not.** It rose 55%, from 5,798 to 8,969 per
run against a 12,000 ceiling. The cause was not the new measures — those are all derived from grids
already paid for, exactly as planned — but expansion's refinement, which was 4×4 where a capital's
is 8×8, on the reasoning that a colony is a smaller bet. At 32-unit spacing the ground a settlement
stands on is not visible: colonies were sited on a grade steeper than 1-in-2 21.1% of the time
against a capital's 10.9%. **Nine in ten settlements in a finished history are colonies**, so this
was never a cheap decision made rarely — it was the decision, made at half the resolution of the one
nobody minded paying for. The bet is smaller; the ground is the same ground.

#### Four tests failed that M10 had not broken

Worth recording, because three of them were passing by luck and one was wrong.

- `DispositionTests` asserts that realms are governed both more and less aggressively than their
  cultures. Divergence is not symmetric — downward is common, upward rare — so at five seeds it was
  asserting a rare event appeared in a sample of about 25 surviving realms. New histories, no
  upward case. Widened to ten seeds; thresholds untouched.
- `DynastyTests` needed a world containing an agnatic realm, and seed 42 stopped producing one. Now
  checked over five worlds, which also tests the invariant harder.
- Two sample-budget comparisons carried tolerances in *samples* that were calibrated when a founding
  cost 16 of them. Restated in foundings.
- `WarTests` compared who won a relic against **who owns the holding town at the end of the run**,
  so it quietly asserted that no relic-winner ever subsequently lost the town. Not a property of the
  relic system, and not true. It now replays region ownership from the chronicle to the year the
  peace was signed — the same discipline the engine already applies to territory, and to the relic
  one line above.

### Trade routes: topology before roads

**Commerce now has an identity of its own.** A route is an undirected pair of settlements with
a founding year, optional closure year, present and peak traffic, economic status, and a preferred
overland, river, or coastal corridor. It is not recomputed into existence whenever a system wants
to move something. Closed routes remain in the world, and a later reopening is a new entity, so a
chronicle can distinguish an old road's memory from the trade that returned a century later.

**The graph is deliberately sparse.** Every five years the engine scores viable settlement pairs
by distance, size, specialization, mercantile culture, political standing, and water access, then
fills a small capacity per endpoint from strongest to weakest. Villages can sustain one link,
towns three, and cities five. The bound is both an economic claim and a presentation constraint:
a route network should reveal hubs and corridors rather than collapse into a complete graph.

**Decline is slower than interruption.** Abandonment and war close a route immediately. Ordinary
weakness has to persist for eight years, so one failed harvest does not erase an established
connection. Prosperity and decline are recorded as transitions rather than annual events; the
entity keeps the continuous traffic measure while the chronicle keeps only the changes worth
reading.

**This is the input to roads, not a substitute for them.** The viewer draws straight endpoint
links and labels them as logical connections. No route stores a polyline or claims a pass, ford,
bridge, or paved segment. A future road network can pathfind the overland routes, choose which
traffic merits construction, share road segments among several routes, and reroute physical
infrastructure without changing the commercial relationship it serves.

Tome circulation now uses active routes instead of inventing a nearby trade centre at the point
of copying, and plague spread gets the same shared traffic network. That is the first payoff of
making routes state: two systems that mean “ordinary travellers moved between these places” now
mean the same thing.

### Physical roads: geometry hung off the topology

The demand the entry above was waiting for exists — tome circulation, plague spread, carrying
capacity and figure travel all consume the route network — so the busiest land routes now have a
way over the ground.

**A road is a fact about a route, not a route of its own.** `TradeRoute.Road` holds a polyline, the
year it was cut, the year it was bridged and paved if it ever was, and its length along the way.
The route's id, founding year, traffic record and chronicle are untouched by anything that happens
to the surface, and an upgrade carries the original `BuiltYear` forward. The alternative —
a `Road` entity with its own id — was rejected because it would give the world two records of the
same relationship that could disagree about which settlements it joins.

**Where is a terrain question, so it lives under `World/`.** `TradeRouteSystem` decides *when* a
link has earned a road, from traffic it already holds; `World/Roads.cs` cuts the path.
`TerrainDisciplineTests` forbids anything under `Systems/` from naming `ITerrainSampler`, and the
split is the same one `SiteSelection` already makes for founding.

**Free, and measured to be free.** The search runs over the 64-unit grid `Hydrology` primes at
world creation, re-read through `TerrainAtlas.SampleGrid`, which memoises. Simulation samples
across seeds 2/7/11/42/99 are 5,414 / 9,494 / 7,334 / 7,574 / 10,214 — **byte-identical to the same
five runs before roads existed**. `RoadTests.CuttingARoadSamplesNoTerrain` pins it: deriving the
planes and cutting twenty roads moves the counter by zero.

**Cost scales with construction, not with years.** A path is computed when a road is built or
upgraded and never again. `TradeRoute.RoadSurveyed` records the one attempt, including a failed
one: two towns can trade across a strait — the route system measures straight-line distance, not
walking distance — and without the flag a pair no road can reach would pay for a graph search every
year it stayed busy. No qualifying pair across the five seeds was actually unreachable, so that is a
guard against a world that can happen rather than a fix for one that did.

**Integers, and a total order on the frontier.** Every toll is an integer, and the priority queue is
keyed on `cost × cells + index` so the minimum is unique. Dijkstra is then reproducible whatever
heap the runtime implements, which matters because the engine compiles for net7.0 and its tests run
on net10.0. A float cost with ties broken by pop order is the classic version of this bug: correct
on the machine it was written on, quietly different elsewhere.

**Prioritised by sustained traffic, and the threshold was measured, not chosen.** Peak traffic over
the five seeds runs min 0.50, median 0.59–0.65, max 0.79–0.89. At `BuildThreshold = 0.68` the
roaded share of *land* routes is 4/13, 42/108, 3/13, 15/53 and 31/130 — 23% to 39%, which draws
trunks and spurs. At 0.62 it is roughly half the network and no corridor stands out from any other;
at 0.76 the sparsest seed keeps one road.

**What the geometry buys, in numbers.** Mean detour over the straight line is 1.00, 1.15, 1.00, 1.15
and 1.17 by seed; over roads longer than 256 units it is 1.10–1.23, with a worst case of 2.17. Mean
ruggedness along a road against the same endpoints' straight line: 0.033 vs 0.040 (seed 42), 0.124
vs 0.152 (99), 0.131 vs 0.135 (7) — the road picks gentler ground by up to 18%. Cut in `River` mode
the path stays nearer the water than the same endpoints cut overland, in **every** seed measured:
mean distance-to-river 98 vs 129 units (42), 83 vs 98 (99), 132 vs 156 (11), and nearer on 46 of 57
individual pairs.

**Seeds 2 and 11 are the honest caveat.** Their roaded routes join towns 128 units apart — two
cells on the hydrology grid — so their paths are straight lines and their detour is exactly 1.000.
Road geometry is known to 64 units because that is the finest grid the world has; a road shorter
than a few cells has nothing to say, and inventing a finer grid for it would be per-decision terrain
sampling the budget cannot afford (a 16-unit corridor refinement for 40 roads is ~14,000 samples
against a 12,000 budget for the whole run).

**Coastal routes were deliberately left without geometry.** A coastal route is sailed, and the
engine has no hulls, no ports beyond access, and no sea lanes; a polyline hugging the shore would be
geometry nothing in the simulation earned. It also keeps "an overland road never crosses water" a
real invariant rather than a special case. The cost is that a maritime seed has commerce with few
roads on it — seed 11 has 48 routes and 3 roads — which is the truthful picture of such a world.

**Rejected: roads feeding back into the model.** Capacity already takes live route traffic, and a
road exists *because* that traffic was high; adding a road term would count the same fact twice.
Armies moving along roads is a standing non-goal. So roads are presentation and record for now, and
the first system to consume one should arrive with a measurement showing the road says something the
traffic does not.

#### Paving: judged on the wrong measure, then fixed on the right one

The paving tier was first held to whether it moved the *line*, and by that measure it barely earned
its place: across five seeds the engineered way differs from the track in only **2** of 18 cases. The
recommendation was to delete it. That was the wrong test. Paving's output is not a polyline, it is a
dated fact in a chronicle — a road that a town has used for three generations being bridged is
history whether or not the course shifts a cell. `RoadGrade` is kept, and the question of whether a
term earns its place is asked of the chronicle as well as of the geometry.

Reading the chronicle instead of the digest found two faults a fingerprint cannot show:

- **Thirteen of nineteen pavings landed the year after the road was cut.** `PeakTraffic` is a
  high-water mark that only rises, so a link crossing `BuildThreshold` had usually crossed
  `PaveThreshold` by the following spring. "Cut in 182, paved in 183" is not a road anyone has lived
  on; it is the same decision made twice. Paving now requires the track to have *stood*.
- **A flat minimum then made the floor the mode** — thirteen gaps of exactly the minimum, nine lines
  all reading "after 40 years of use". So the wait is a reason rather than a constant:
  `PavingWait` scales from the minimum by how mercantile the keener of the two ends is, giving
  culture a second job and the chronicle a spread. Over eight centuries the gaps are now 28, 31, 31,
  36, 38, 38, 38, 42, 43, 44, 44, 45, 46, 65, 72, 86, 94, 136 and 200 years — **15 distinct values
  across 19 pavings**, against a single value covering thirteen of them before.

**The minimum was then set by what a default-length world shows, not by what sounded right.** Forty
years read better in isolation and was worse in practice: at forty, two of the five standard seeds
finished three centuries with no paved road at all. Twenty-five — a generation, about two reigns —
keeps the generational feel and does not make the tier invisible at the run length everything else
is measured at. The measurement also corrected the diagnosis: the binding gate on those two seeds is
not the wait but `PaveThreshold`, which their trade never reaches. Thin-trade worlds not paving
roads is the model being right, not a fault to tune away.

The chronicle that comes out of it reads as a record of use rather than of construction: *"The road
between Mendosene and Caereslinum was bridged and paved after 200 years of use, shortening the way
by 12%."*

**The narration said everything twice.** The build line read "A road was cut between A and B, giving
the A–B route a way over the ground" — the viewer names an unnamed route by its endpoints, so the
sentence carried the same two names twice. Both lines now name the towns once.

**Numbers still to sweep.** `MinimumTrackYears` and `PavingPatienceYears` were set from the five
standard seeds at two run lengths and want a wider sweep, as does `PaveThreshold` — it, not the wait,
is what decides whether a world paves anything at all. Also unswept: whether the pass discount changes which saddle a
road crosses often enough to be worth its own constant, and whether the ford toll should scale with
the river's drainage rather than being flat.

**One limitation, recorded rather than hidden.** Only the current line is stored. A road paved in
year 400 is drawn on its engineered course in year 300 too, because the track it replaced is not
kept. The grade *is* replayed by year, so the viewer never shows a paved road before it was paved,
and the year a road was first cut is what gates it appearing at all.

---

### The Phase 2 terrain trial: WorldEngine end to end

> The full writeup, with every measurement, is *Terrain trial* in the developer docs. This
> records the decisions and the verdict.

M9 built the raster route and tested it against the engine's own baked output, and said so
plainly: the round trip proves the format and the contract, not that a real generator's
export is what its documentation claims. This closes that. **WorldEngine 0.20.0** (MIT —
plate tectonics, erosion and climate) generates a 512x512 world; a script converts its
protobuf into PGM planes and a manifest; a 300-year history runs on it. No engine code
changed and the suite stayed green, which is the acceptance criterion and also the least
interesting part of the result.

**The conversion is a script, deliberately outside everything.** `HistoryEngine` takes no
NuGet dependency, and neither does the docs toolchain: `make terrain-worldengine` runs the
generator through `uv run --no-project --with` in a throwaway environment, and the
converter is a PEP 723 script carrying its own inline dependencies. Nothing about
WorldEngine is committed to this project except a version number in a Makefile. That is
the shape any future adapter should take — the interchange is four files and a manifest,
and the generator stays on its own side of it.

**What held.** The two-piece datum map put WorldEngine's shoreline — 1.00 on its own
unitless −0.40..12.59 scale — at exactly 0 m, which is the one thing the design anticipated
completely. `TerrainCapabilities` declared `Height, Temperature, Rainfall, Lakes` and the
CLI reported three modelled fields, correctly, without anyone checking by hand. The
content digest works on terrain nobody here made: flipping one bit of `height.pgm` moves
the digest, the config hash and the export fingerprint, and deleting the whole set and
regenerating it from the generator's seed reproduces it byte for byte. The sample budget
moved 5%.

**The result that matters is a defect, and it is not in the format.** `Hydrology` has no
depression filling. On WorldEngine's eroded terrain, **26 of 41 river cells are D8 sinks**
— cells with no downhill neighbour — against 15 of 69 on the procedural bake. Flow
accumulation piles into undrained pits, the top-4%-by-drainage rule then names those pits
rivers, and a sink exports no segment: 15 river segments where the reference produces 54.
Two-thirds of this world's rivers are puddles. Phase 1's noise is smooth by construction
and never produced enough sinks to notice; Vintage Story's terrain will not be smooth
either. A priority-flood pass before flow directions is the fix, and it belongs before the
Phase 3 adapter rather than after it.

Compounding it: `Hydrology` reads height at a 64-unit stride from an 8-unit raster — one
pixel in sixty-four — and `ITerrainSampler` is a point query, so there is nowhere to ask
for the mean over a cell. Box-averaging the same data before the D8 pass cuts the sinks
from 35 to 20 and raises the segments from 15 to 21, while barely moving the procedural
world at all. Aliasing costs a band-limited noise field nothing and costs real terrain
half its drainage. This is the trap `TerrainAtlas` guards against in the cost dimension,
turning up in the signal dimension where nothing was watching.

**Four leaks are the manifest being too thin**, and each has a shape:

1. *No ocean mask.* WorldEngine decides ocean by flooding in from the border, so 1,999
   cells here are dry land below its shoreline value. The engine calls anything under 0 m
   ocean and the `water` layer only marks lakes *on land*, so the mask has to be flattened
   into the height and the converter has to choose which way to be wrong. Drowning the
   basins invents inland seas and takes the coastal sites from 14 to 23; filling them
   creates flat plateaus at exactly 0 m that are themselves sinks, 35 against 20.
   `WaterKind` already distinguishes ocean from lake; the format does not.
2. *Units the generator does not have.* Elevation is unitless and temperature is a
   normalised field with quantile thresholds, so the metres and the degrees are invented
   by the conversion — and they matter. The same pixels with `max` at 404 m rather than
   2,920 m produce 45 settlements rather than 55 and 3 coastal sites rather than 14, with
   the river structure untouched, because D8 ranks heights and siting reads metres.
   Nothing tells you that you chose badly.
3. *No rivers.* WorldEngine simulates them and `TerrainCapabilities.Rivers` is unreachable
   through the raster route, so the engine rederived them and only partly agreed: 36.6% of
   the cells it names as river are within 64 units of a WorldEngine river, against 23.4%
   for land cells generally — enriched, not matching. A flow layer in the manifest is the
   cheapest of these fixes and probably the most valuable, because Algernon's Watersheds
   sampler is the identical situation.
4. *No topology.* WorldEngine fades its borders to ocean, so its maps do not wrap.
   `--east-west-periodic` accepted the set anyway and produced a perfectly plausible
   history with 64 active trade routes against 43, several of them crossing a seam that
   does not exist. The manifest should declare topology and the loader should check the
   seam.

**Verdict.** The abstraction held where it was designed to — datum, capabilities,
provenance, budget — on data the engine did not make, and the simulation never knew. What
leaked leaked either from a manifest that carries too little, or from hydrology tuned
against smooth noise. The second is the one to fix first, because it produced a world that
looked entirely reasonable and was quietly wrong, which is the failure mode Phase 3 cannot
afford to discover inside the game.

---

### Depression filling: rivers that leave the map

The Phase 2 trial found it and the trial doc records the measurement; this records the fix
and the four things it moved that were not rivers.

**The defect.** D8 gives a cell its steepest downhill neighbour or nothing at all, and
`Hydrology` had no answer for "nothing at all". That is not a lost cell. Flow accumulates
*into* a sink, so the wettest cells on a map are its pits, and `ClassifyRivers` names the
wettest 4% of the land. On WorldEngine's eroded terrain 26 of 41 river cells were sinks:
two thirds of that world's rivers were puddles. On the engine's own baked noise it was 15
of 69 — bad, but not bad enough that anyone looked in eight milestones. That is the whole
argument for having built the trial: the failure was invisible against a single backend
because the single backend was smooth by construction.

**Priority flood, with an epsilon.** The sea is the outlet; the flood works inward from it,
always from the lowest frontier cell, and raises each cell it reaches to at least the level
the water arrived at. Real relief is untouched — a cell higher than the arriving level keeps
its own elevation — so only the hollows fill. The epsilon is the half of it that is easy to
leave out: filling a basin *flat* trades a sink for a plateau, and every cell on a plateau
has no downhill neighbour either. Raising each cell a micrometre above the one that reached
it leaves a monotone ramp instead, so the network is connected by construction rather than
by luck. Over the longest path a lattice this size can hold, the accumulated tilt is
millimetres — orders below what raster quantisation already costs.

**The filled surface is a drainage construct and does not escape.** Only
`ComputeFlowDirections` and `ComputeAccumulation` see it. Height, submersion, coast, shelter
and coast distance all read the real elevation, so a basin floor is still at its real height
for siting and fertility. There is a test for exactly that, because the tempting version of
this change is to fill `heights` in place.

**Determinism.** `PriorityQueue` promises nothing about equal priorities and a lattice is
mostly ties — a flat sea floor is thousands of them. The comparer orders by level and then
by index, which is a total order, so the flood visits cells in one sequence whatever the
heap does. No extra terrain samples: this is post-processing on a grid already paid for.

| at the 64-unit stride | procedural bake | WorldEngine |
|---|---|---|
| Land cells with no downhill neighbour | 25 → **0** | 35 → **0** |
| River cells that are sinks | 15 → **0** | 26 → **0** |
| Segments exported | 54 → **63** | 15 → **36** |
| Connected components | 18 → **2** | 10 → **6** |
| Largest component | 8 → **50** nodes | 6 → **20** nodes |

The reference world's rivers went from eighteen fragments to essentially one network. Both
figures were reproduced by an independent re-implementation outside the engine before the
change was believed.

**The prefilter is cut, on the measurement that motivated it.** The trial's other hydrology
finding was aliasing: reading height at a 64-unit stride from an 8-unit raster is one pixel
in sixty-four, and box-averaging first halved the sinks. After filling, those sinks are
identically zero, and box-averaging moves what remains from 33.3% to 32.4% agreement with
WorldEngine's own rivers, which is noise. A 3×3 kernel would take hydrology from ~4,225
samples to ~38,000 against a 12,000 budget for the whole simulation. Paying three times the
simulation's entire budget for an effect that no longer measures is the wrong trade.

**What moved that was not a river.** Before the fill, pits were scattered across the land,
so river access was near-ubiquitous: 42% of land on the procedural world sat within 128
units of a "river", and 60% on WorldEngine's. Now it is 28% and 35%. Rivers became a
scarcity, which is what they are supposed to be — and the consequences are real:

- **Fewer settlements.** Seed 42 seats 33 rather than 43 over three centuries. Site scores
  were being inflated everywhere by a river premium that almost everywhere qualified for.
- **Riverside siting falls and coastal siting rises**, which follows from the same thing.
- **M10's premiums are now calibrated against a distribution that no longer exists.** The
  river and coast weights were swept when 42% of land counted as river-adjacent. They want
  re-sweeping; that is recorded as outstanding rather than guessed at here.
- **Roads move**, because `Roadbed` prices a ford. Across five seeds, 85 paved roads: 17
  shorter than the track they replaced (one by 29%), 67 identical, one longer by 1.6%.

**Four tests failed and none of them was this change breaking something.** Worth recording,
because "the change is fine, the tests were wrong" is the most self-serving sentence
available and it needs its evidence attached.

- `GoldenExportTests` — the seed-42 fingerprint. Expected: rivers moved, so the history
  moved. Regenerated deliberately, as its own commit.
- `PavedRoadsAreNeverLongerThanTheirTracks` asserted length where `Roadbed.Cut` minimises
  **cost**. Paving lowers the price of slope and of fording, not of distance, so the
  engineered line may buy a slightly longer route to cheaper ground — one road in 85 did, by
  1.6%. The test now holds the ceiling per world, requires the population to shorten on net,
  and says why an exact bound would be asserting that the cost function is distance.
- Two unrest tests and one dynasty test failed with "this never happened". Measured: a town
  secedes in **8 of 259** consecutive seeds, and before the change the 22-seed sample
  contained exactly **one** occurrence. So they were passing on a single event at a 3% rate —
  a coin flip that any change to world layout would have flipped. The rate is unchanged;
  seeds known to carry the event were added and the rate written down, so the next person can
  tell a resample from a regression.
- `RoadsAreBuiltOnlyForTheLinksThatEarnedThem` asserted a per-world roaded share above 5%,
  and seed 2 is a sea world with six land routes in total. A share over six items has a
  resolution of one sixth. The ceiling — the assertion the test's own comment calls the one
  that matters — stays per world; the floor is now pooled.

---

### The vow binds the priesthood, not the seat

`HouseholdSystem.VowedToCelibacy` asked whether a figure held `OfficeKind.HighPriest`. That
was right while clergy were only ever an office — one person per faith, and the rule reached
all of them. M16 made the priesthood a population through `Occupation.Clergy` and the vow did
not follow, so every ordinary priest was exempt from a rule the faith's own generated
scripture asserts. Measured across six worlds: 20 of 267 clergy in celibate faiths had a
spouse, and the chronicle contained a man taking holy orders and marrying in the same year.

**A vow that fires in one direction is not a vow.** Refusing the marriage of someone already
in orders closed less than half of it. Three doors had to shut, and each was a separate way in:

1. **The marriage.** `VowedToCelibacy` now reads `Occupation.Clergy` against the figure's own
   `ReligionId`, and still reads the seat for a high priest — whose faith may be the realm's
   rather than one they professed.
2. **The ordination.** `Occupations.Choose` zeroes the weight on `Occupation.Clergy` for a
   married figure of a celibate faith, and `Offices.EligibleCleric` refuses them the seat.
   Without the second, an appointment is a back door into orders, because the seat carries the
   occupation with it. The weight is zeroed rather than the option removed, so the roll makes
   the same number of draws for everyone and one married figure cannot shift the careers of
   everyone chosen after them.
3. **The restore.** Holding an office overwrites the career, so a cleric who was crowned reads
   as Court for the length of the reign — long enough to marry without the vow noticing — and
   `Occupations.Sync` was handing the orders back on the way out. That was the last remaining
   violation in the panel, one figure in 214, and it is the whole reason the target was zero
   rather than "nearly none": at 3.6% it looked like acceptable residue, and it was a bug.

**A spouse invented for a wedding now takes their trade after it.** `MatchAtHome` creates a
partner and called `Occupations.Ensure` before `Wed`, so the career was chosen for someone who
was single for two more lines. That was the largest single source once the vow itself was
fixed. An existing partner is untouched — they had a life already.

**Zero, and a counterweight.** Nobody in the panel is now both in orders and married where the
faith forbids it. That number is only worth having next to the one that stops the lazy version
of this fix: barring the married from orders removes people from a pool, and barring too many
satisfies the vow by abolishing the priesthood. Clergy were 11.5% of recorded figures before
and are 11.0% after, and both tests are in `OccupationTests`.

**Two things the issue proposed that measurement did not support**, recorded because not doing
them was a decision:

- *`FigureOrigin.Clergy` implies a hereditary priesthood.* It does not — the enum means "rose
  through a temple", which a celibate faith does as readily as any other.
- *`ClergyAdmission.Bloodline` contradicts celibacy.* It does not, quite. A priestly caste can
  be drawn from particular families whose lay members are the ones who reproduce, which is a
  real arrangement rather than an oversight. It occurs in 4 of 26 celibate faiths and is left
  alone.

**Still open: leaving orders as an event.** The restore rule above is a resignation in
substance — a former ruler who married does not get their priesthood back — but the chronicle
does not say so. *"Left holy orders, and married"* is a line worth writing, and it needs an
event kind and narration rather than a rule change.

---

### The march: a founding that is about somebody else

The third need, and the first that is not a fact about the ground. Land and ore are answers to
what a region has; a frontier post is an answer to who is next to it, and it could not have been
built at M11 because nothing then knew that a particular realm was a particular realm's problem.
M15's wars, truces and grievance are what made the question answerable.

**The threat is read from two signals that cover the same fact from either side.** An active war
is the obvious one; a live truce is the more useful, because a truce exists precisely because a
war has just been settled, which is when frontier posts actually get built. Between them, plus a
twenty-five-year memory on ended wars, they answer "have we lately had trouble with these people"
without a hostility score nothing else would read. The most recent war wins, ties break on the
lower realm id, and nothing draws a number.

**The appetite floor is zero, and that is the difference from ore.** Every realm that becomes a
state plants a first mine if there is ore in reach, because ore is wealth and every crown wants
wealth. A peaceable crown facing a neighbour it has fought answers by *not* building forts, and
the model should let it. So the frontier appetite runs 0.00 to 0.08 against Mercantile — and
`WorldState.ValuesFor` has already folded the fortunes in, so grievance spurs this and weariness
damps it without either being named in the need.

**Two walks, deliberately different.** One measures how near each region lies to the threatening
realm and crosses anything, because distance to somebody is a fact about the map rather than a
route anybody takes. The other gathers candidates outward from this realm's own territory and
crosses only its own ground and nobody's — the rule the ore search already gives, since planting a
post beyond another realm's territory is a claim about borders that expansion is not entitled to
make. A candidate has to be in both; when nothing is, the threat is on the other side of the world
and the caller falls through to the ordinary needs.

Measured over twenty-four seeds:

| | frontier post | everything else |
|---|---|---|
| Share of settlements | 5.3% | mines 11.3%, ordinary 83.4% |
| Regions to the nearest realm that is not theirs | **1** (median) | 3 |
| Region ruggedness | **0.155** | 0.109 |
| Median aggression of the realms holding one | **0.517** | 0.442 |
| Posts in realms that never fought anybody | **0** | — |

#### Both siting terms were built and both were cut

The design above said the need should reach the ground twice, as ore does — once choosing the
region and once scoring the sites inside it. It reaches it once. Two terms were written for
`SiteSelection` and neither survived its own measurement, which is the M10 bar applied to work
done under it.

- **A raised pass bonus (0.45 against 0.12) never fired once.** Across 74 frontier posts, not one
  of the regions a post was sent to contains a pass *anywhere in it*. The design assumed a
  frontier post holds a pass. On this map a march is the settled country between two realms and
  passes are in high broken ground that nobody borders — so the term was a weight on a quantity
  that is identically zero everywhere it was ever asked.
- **A lowered soil weight (0.60 against 1.00) moved the median fertility under a post from 0.8015
  to 0.8026** — a thousandth, in the wrong direction. `SiteSelection` says at the top that within
  one region soil barely varies and everything else does; this is that, measured. It is also why
  the ore need had to move four weights before it was visible at all.

So the need picks the region and the ordinary score picks the spot in it, which is defensible on
its own terms: a garrison still wants the best ground on the march it was sent to hold. The
difference a reader can see — a post a region nearer the border, on rougher country — is entirely
the region search's doing.

**Defensibility is still not a term, and this is the second time that has been the answer.** The
tempting version of a frontier post rewards steep ground, which is exactly the formulation M10
measured four ways and cut for putting settlements on ground nobody could build on. The slope
penalty is therefore at full strength for a march — ore relaxes it, this does not — and
`SiteCharacter.Fortress` stays unfilled. `Strategic` says why the party was sent, not that the
ground is steep.

**The character is the errand, unconditionally**, which is one step further than `Mine` goes.
Mine's claim is about the ground and has to be checked against it: a party sent for ore can arrive
and find none. A post's claim is about why it was sent, which is true by construction. It costs
the "astride the pass" line for a post that holds one — but letting `Pass` win would make the
character mean "sent for the march, unless the march had a pass in it", after which no reader and
no test could count the posts.

### Conspiracies: a plot people run, not a roll a court passes

`FigureIncidentSystem` already spoke the language of plots — a claimant, a disgraced officer, a
named suspect, a blood debt — but no plot existed anywhere in world state. An assassination was one
annual probability check that went from motive to corpse inside a single tick, and #130's
conspiracy was an undertaking with two extra floats bolted to it. Nothing between wanting a ruler
dead and a ruler being dead was representable: no recruitment, no access, no failed attempt, no
discovery, no defection, and no decade of a court knowing something was wrong.

**A plot is now a record with an objective and a cause.** `FigurePlot` carries a leader, a target,
the realm, an objective (the ruler's death, or the ruler unseated), the grounded cause it began
from, the members and what recruited each of them, secrecy, suspicion, access, phase, progress, and
how it ended. Four causes can open one — a succession lost, an office taken away, a murdered
relative, and a quarrel rank forbade its holder to answer — and nothing else can. A realm passing an
annual chance is not a cause, which is the entire difference from what this replaced.

**The fourth cause is where #132 empties into this system.** `Disputes` says that a subject cannot
demand satisfaction of their own reigning ruler, and that the anger goes where such things went
historically. It now actually goes there: an open or lapsed quarrel with the person on the throne is
a plot's most specific possible origin, and it is asked for first.

**Recruitment is tested, or nobody joins.** An obligation to the leader, trust in the leader, the
recruit's own grievance against the target, or a claim of their own — each is read off a bond or the
claimant list before any roll is made, and the tie that did it is stored on the member. There is
deliberately no fallback branch. A plot of one is a legitimate plot and a better history than three
courtiers picked because three were wanted. Loyalty to the target vetoes every reason to join, which
is what keeps plots small. The one member who need not believe in anything is the household member
whose access is used without their knowing what it was for: recorded in the retrospective truth,
absent from their own page, and carrying no memory of a thing they were never told.

**The chronicle gets what got out, and nothing else.** A plot writes no event while it is secret. An
abandoned one — the commonest ending — leaves no trace in the timeline at all, so a reader of that
year sees exactly what a contemporary saw, and `PublicYear` plus a per-act `Known` flag is how the
export says which facts only a later reader has. This is the first place the engine deliberately
knows more than its own chronicle, and the split has to live in the data rather than in a viewer
convention, or the first consumer to forget it narrates a secret in the year it was kept.

**Endings reuse the paths that already exist.** A murder goes through `Houses.Die` with the named
suspect, the family's `KinMurderedYear`, `RealmFortunes.MurderAtCourt` and the bereavement quarrels
it opens; the accusation it leaves is what makes the incident system's scaffold reachable. A
deposition vacates the throne exactly as a rising does, records `RulerDeposed`, disgraces rather
than kills the deposed ruler — which puts them on the same road as any other fallen office-holder —
and leaves the leader on the throne only where they could lawfully have held it. Where they could
not, the seat is empty and the ordinary succession decides, which is what makes a plot a political
act rather than a private promotion.

**Two objectives, not seven.** Assassination and deposition are enough to prove the lifecycle
carries an objective rather than assuming one, and they end the world differently — a corpse and a
succession, or a living man with a grievance and no office. Poisoning stays the manner of a murder
rather than a third objective, because it changes the death detail and nothing else.

**Forks are keyed on the pair.** Every decision a plot makes forks from leader, target, year and
question, so adding a courtier elsewhere in the realm cannot reshuffle a plot already running —
the same rule `Disputes` follows and for the same reason.

**Measured across seeds 11, 16, 22, 42 and 43.** Forty-six plots over five 300-year worlds, four
to seventeen per world, the longest running 10 years, with 52 people recruited into them. Every
ending is represented: 21 abandoned, 7 exposed by the court, 7 betrayed from within, 4 attempted
and missed, 7 successful — 4 murders and 3 depositions. Half never became public at all. Three of
the four causes appear at this length; `KinMurdered` needs a murderer who later reigns, which is
reachable and rare. Plots write 3 to 6 lines into timelines of 10,000 to 15,000 events, because
almost everything they do is secret. The panel test holds plots under one per forty adults, which
is the bound this system most needs — a court that is nothing but conspirators is not a livelier
world.

**A throne can be vacated after the annual pass has run, and in the last year it never runs again.**
A plot whose target abdicates, stands down at the end of a term, is unseated by a rising, or loses
the realm out from under them has to close where the damage happens, not next spring — the same
shape as the three faults personal quarrels shook loose, and it was caught by the invariant test
rather than by reading the code. `Conspiracies.EndAtLossOfThrone` is called from each of those four
places for the same reason `EndAtDeath` is called from `Houses.Die`.

**Four seed panels were resampled, and one of them found a real gap.** Political murder is now the
ending of a plot rather than an annual roll, so it lands in different worlds; the mortality, quarrel
and sky panels were resampled against the current checkout and the secession tail with them — 4 of
the first 140 seeds, 2.9%, the same rate that list has measured twice before. The quarrel panel then
failed on a cause it had never seen: `SkyClaims` has been opening disputes from a refuted public
claim since #131, and no seed in the old panel carried one, so the test's list of permitted origins
had been incomplete for two milestones without failing. Resampling is the cost of asserting that a
rare path exists at all; occasionally it is also what finds one.

**Schema 38.** Figures gain `plots[]`; `UndertakingKind.Conspiracy` and the `secrecy`/`access`
fields the inline version borrowed from `FigureUndertaking` are gone, because a plot is now a
record with somewhere of its own to put them.

### Upbringing: a few grounded ties, not an annual childhood simulation

A recorded child now receives a guardian only when a parent's death leaves no living, available
parent. Selection is deterministic and evidence-constrained: living kin first, then a person tied
to a parent, then a reachable office or faith institution. Guardian and ward share one bounded
record and reciprocal bond. The duty closes at majority or either person's death, and a dead
guardian can be replaced without rewriting the first relationship.

**Mentorship is one weighted interruption at majority.** Thirty-two per cent of eligible children
test for a mentor; the candidate must be at least eight years older, alive, practising a real
occupation, and share either a place or a career-relevant institution. Arms, faith, trade/craft and
letters/office are broad pulls on the first-career weights, not an inherited occupation. The
standard panel proves that distinction: 681 of 1,002 apprentices finished outside the mentor's
career family.

**A siege can be childhood without becoming childhood event spam.** A named minor already caught
inside a siege receives one salient siege memory from that battle. At majority its decayed
intensity and the person's aggression shift the martial and settled-career weights in opposite
directions; the event is not replayed every year and the test compares the weights with and without
that consumer.

**Raised adults begin where the record begins.** An office-created notable carries the year they
were introduced, a real origin settlement, the broad career path, the actual institution and any
actual grantor. None of that becomes a synthetic birth, training or battle event. The panel rejects
any chronicle reference before introduction and verifies that every exported link names an entity
that exists.

**Measured across seeds 2, 7, 11, 42 and 99.** The five 300-year worlds produced 496
guardianships, 1,002 apprenticeships (613 arms, 112 faith, 112 trade/craft and 165 letters/office),
750 grounded raised-adult backgrounds and 310 retained childhood-siege memories. Eight
guardianships remained active only because their wards were still minors at the export boundary;
every other record ended at majority or death. The same panel checks both sides of every shared
record, living/reachable participants at its start, all four career families, and a measurable
mentor and siege pull.

**Schema 40.** Figures gain `background`, `guardianships[]` and `mentorships[]`; bonds gain
guardian/ward roles, and memories gain the childhood-siege kind.

### Causal biographies: a reading layer with its receipts attached

The figure page is no longer seven ledgers followed by a longer ledger. It opens with current or
last occupation, office and place, grounded upbringing, the strongest visible relationships,
formative memories and wounds, open concerns, and at most three completed episodes. Diversity is
intentional: after the strongest episode, the selector prefers a different causal kind before
repeating one. Every episode retains entity ids, years and the ids of the chronicle events that
support it; where the structured record has no public event, the UI says that its evidence is the
structured life record instead of inventing a citation.

**The year control is an honesty boundary.** A future bond mutation or memory reinforcement cannot
be reconstructed as an earlier snapshot, so that fact is hidden rather than shown with its final
reading. Undertakings and quarrels are truncated to their known steps, later outcomes and recovery
dates disappear, and a plot does not enter a historical cut until it became public. The final-year
page remains explicitly retrospective, preserving #133's complete leader/member record — including
a secret plot that ended — while a revealed target receives the same plot through an explicit
target viewpoint.
That target-side export was the integration defect found while reviewing #133; schema 39 replaced
the old `led` boolean with leader/member/target.

**Compression never deletes evidence.** Routine returned journeys with the same kind, endpoints
and grounding route or institution become one dated range. A waylay or loss is always its own line.
The complete event list remains behind **Show chronicle** and is filtered by the same year, so the
summary and its evidence cannot disagree. Exact-year input supplements the slider for keyboard use,
and a phone-width viewport forces a remembered expanded world index back to its usable icon rail.

**Measured on seed `2786531018`.** The review sample was the twenty figures with the most indexed
events. Their 317 journey lines became 107, a 66% reduction, while all eight waylaid or lost
journeys remained separate. A 104-event ruler, a one-event raised adult and a two-event infant were
read at 1440px and 390px; the narrow page retained the year controls and links without horizontal
overflow. Moving the ruler to year 210 removed later family state and capped the disclosed
chronicle at 210. Pure viewer fixtures separately lock stable ordering, source-event ids, journey
exception handling, and the four future-leak boundaries.

### The fourth resample, and one assertion that was never about the field

Upbringings move every history, so the pinned rare-event panels were checked rather than assumed.
Six of the seven failures were absence in a panel and one was not, and separating them was the
whole of the work.

**`CampaignTests` was asserting something it did not mean.** A wounded figure must not take the
field while recovering; the assertion excluded `EnduredSiege` and nothing else, so a `Ruled`
memory — a ruler whose realm entered a war while they were laid up — read as a violation. Ruling
through a war and enduring a siege are both things that happen to a person where they already are.
The same test already skips `BattleId.IsNone || Role == Ruled` in its main loop, so the assertion
disagreed with its own file rather than with the engine; `Commanded` and `Fought` are still fully
asserted. This is the one change here that makes a red test green by editing the test, which is
worth saying plainly.

**One sweep, not two hunts.** Scoring 160 seeds in parallel for quarrel causes, outcomes, duels,
secessions and post-start foundings at once took 90 seconds — the engine holds no mutable static
state, so per-seed worlds are independent — and it replaced resampling each panel by trial. It also
priced the phenomena: three of the four dispute causes are near-universal, while `KinMurdered`
appears in 37 of 160 seeds, because a murdered relative needs a murderer the chronicle can name.
The old dispute panel kept its death and lost both its wound and that cause.

**Panels are now chosen with margin.** The dispute panel is five seeds that each carry all four
causes, with a wound in three and a death in two, rather than five seeds that clear the bar
exactly. `ExportCarriesTheQuarrelOnBothPages` had pinned seed 2 independently of the panel and
seed 2 no longer quarrels at all; it reads `Seeds[0]` now, so it resamples with the panel instead
of drifting on its own.

**Secession measured 3 of 160, 1.9%.** That is the lowest of four readings — 3%, 2.5%, 2.9%, 1.9% —
but three occurrences cannot separate it from 2.9%, and the rule the panel states for itself is
about whether the path is carried at all, not about the point estimate. It is carried, so the tail
moved from 8, 94, 107 and 136 to 40, 104 and 149.

**Four resamples in four milestones is the cost worth watching.** Each one is half an hour of
compute and a judgement about whether absence means moved or broken. A directed generator would
test the secession path without the drift, but it would stop asserting that secession *arises*,
which is the only reason these tests are seed panels. Recorded here rather than acted on.

**The golden moved to `689a2afd`.** Regenerating in Debug reproduced the Release value byte for
byte, which is the determinism claim holding across configurations and is also what makes a
Release sweep valid evidence for a Debug panel.

### Hardship: the join between a town's bad year and the people standing in it

Famine, plague, disaster, sack and siege were modelled carefully and recorded carefully, and the
people living in those settlements were never told. The gap was a join, not a model: the episodes,
the residence, the memory model, the wound lifecycle and the central death path all existed already.

**Reading the code first changed the scope, twice, and both times downward.** The issue proposes
death, wound and memory for four families. But two of the four already reach recorded people —
a sack through `Warfare.ResidentCasualties`, a disaster through `DisasterSystem.CourtCasualties` —
and a third, plague, kills figures through `PlagueSystem.Cull` across every afflicted realm. A
first implementation added a plague death here as well, and the tests caught it: that is precisely
the second mortality model the issue forbids, and it would have been invisible, because both deaths
carry the same cause and the same central path. Famine is now the only family this pass may kill
through, on the merits — before it, a famine could not kill a named person at all. The other three
get what none of them had: what happens to everyone who lived.

**One severity scale across four families.** Every caller already computes the share of the town's
people the episode cost, so that share is what is passed in and nothing new is measured. Monotonicity
in severity then holds by construction rather than by sampling, which matters because a sampled world
cannot prove a monotonicity — it can only fail to find a counterexample. The regression asserts it on
the curves directly, for every family and four age bands.

**The exclusion the residence field cannot express, and the ordering it needed.** Someone recorded as
away that year was not there. The first implementation checked it at the episode, and the test failed
on the first seed: `population` and `plague` run near the top of the year and `travel` near the
bottom, so the year's journeys do not exist yet when a famine is written. Consequences are therefore
buffered and drained by a `hardship` phase placed immediately after `travel` — the buffered-intent
escape hatch `ISystem` describes, taken for the reason it describes. It draws no dice of its own; its
position in the order decides only what is known when the consequences land.

**Bounded on both sides.** The failure mode is a world in which everyone is a survivor of something,
which is exactly as uninformative as one in which nobody is. A floor of 4% of a town lost keeps the
commonest famine — the one that just clears the chronicle's own recording bar — from marking
everybody, ceilings keep any one episode from being certain to reach anyone, and recall stops short
of certainty even for a catastrophe so the memory model does not spend its twelve slots on weather.

**Measured across seeds 2, 7, 11, 42 and 99.** Hardship reaches 14–23% of adults, holding 171–306
memories per world. The share of adults carrying no memory outside the domestic set — born, married,
a trade, a journey, a relative's death — falls from 67–74% to 56–62%, a movement of 6 to 16 points.
The absolute figure depends on where that line is drawn and the movement does not, which is why the
panel reports both. The test bounds the reach above as well as below: above 5% of adults or the join
is not working, below 45% or being a survivor has stopped meaning anything.

**Schema 41,** for one memory kind. No new event kinds: a hardship memory cites the famine, plague,
sack or disaster event the chronicle already wrote, so the timeline does not grow at all.

**Two defects the tests found, both worth the run.** The first was the plague death above. The
second was prose: `LifeStories.InjuryDetail` had a single weapon vocabulary, because until now every
wound in the engine came from a weapon — so the first survivor this system pulled out of a collapsed
building was recorded as carrying a deep spear wound. Severity, recovery and the permanent tail stay
shared, as they must; only the description forks, on an `InjuryCause` the caller passes. A sack is
violence and takes the old words; a disaster takes fire, water and falling stone. Both lists are the
same length at every severity, so the choice draws the same dice and cannot shift the stream.

**One defect fixed in passing.** The biography page committed earlier in this session carried a type
error `npm test` could not see, because the viewer's test script does not run `tsc`. Worth noting as
a gap in the gate rather than as a typo.

### Residence: a history rather than a field, and two silent relocations

`TravelSystem` models journeys and not moves, and that reasoning stands. But the world moved people
anyway, in six places, and it moved them silently: residence was one assignable field with no
history, and the export carried its final value alone. A life page could show a trade taken at one
town, a marriage at a second and a siege endured at a third with nothing to join them up.

**One helper, or it comes back.** `Houses.Settle` is now the only thing that may change where
somebody lives, which is what keeps the field and the history from disagreeing. The household rule —
a governor recalled to court does not leave his wife in a provincial town to be counted among its
casualties — lived in one of the six callers and was missing from the other five; it now lives with
the move. A test asserts the invariant rather than the implementation, because a seventh caller
assigning the field directly is the failure that would be invisible in review.

**The measurement refused the significance rule the issue proposed.** It asked for `Notable` where
an office or a throne caused the move, and for the count to be measured against the timeline in the
same breath. Postings and recalls alone put 744 removals into a 16,430-event history, 4.5% of
everything that happened. They are also redundant there: the office grant, the recall and the
accession are each already on the spine and each already say where the person went. Every removal is
`Routine`. A removal is what makes the life page answerable, not what makes the news.

**Two relocations the engine asserted and never recorded.** This is what the acceptance bullet about
sieges was really pointing at, and neither the issue nor I saw it at first. `WorldState.ResidenceOf`
falls back to the realm's capital when a figure's recorded address is inactive or no longer their
realm's, and `Campaigns.NoteBesieged` selects the besieged by that resolved answer — so people were
being placed at sieges, famines and disasters they were never recorded arriving at. Two paths reach
it: a town changing hands without the sitting ruler the transfer refuses to hand over, and a town
being abandoned, where `Disperse` had always sent the unnamed population to a refuge and left the
named people standing in the ruin. Both now record the move, with `RealmChangedHands` and `Flight`.

**`RealmChangedHands` was removed and then restored, which is the useful part.** Reading `Realms`
showed that the people in a transferred town change realm *with* it and go nowhere, so the reason
looked like a value with no site and was cut. It has a site after all — just not the one the issue
implied. Nobody is relocated because the border moved; exactly one person is relocated because the
border moved *and the transfer would not hand them over*.

**A married child is not part of the household.** Found by the household invariant on the first run:
a governor's grown, married son was being dragged to the province with his father, leaving his own
wife behind — splitting a household one generation down in the act of keeping another together. The
helper's own comment already said a child who has married out keeps their address; the code did not.

**What the panel could not prove.** Presence at a past siege cannot be reconstructed from final
state, because the fallback depends on which realm held a settlement at the time and on that realm's
capital at the time, neither of which survives in the export. The assertion is therefore the
strongest true one — where the fallback is not in play, an arrival must exist — and with both
silent paths closed, no seed in the panel needs the exemption.

**A tolerance in the wrong unit.** `SkyClaimTests` asserts that a claim refuted before its own
predicted year was a whole multiple of the comet's true period — honest arithmetic on a register
with a gap in it. It allowed 0.05 in *turns*, and the resampled panel produced a 34-year claim for
a 17.44-year comet: 0.88 years off a double return, and refused. But an apparition is recorded at
`Math.Round` of its true date, so an interval measured between two of them can sit a full year off
the multiple it came from — the allowance needed is in years, and a fixed one in turns scales it
with the period, at 0.9 years for a 17-year comet and 4 years for an 80-year one. It is now one
year, which is stricter than what it replaced everywhere except the short periods where the old
rule was rejecting honest claims.

**The fifth resample, and what margin actually buys.** Secession measured 5 of 180 seeds, 2.8% —
back in the middle of the range, which retires the question the fourth resample raised about its
1.9% reading. The dispute panel is more interesting: the previous resample deliberately chose five
seeds that each carried all four causes, three of them with a wound, precisely so the next shift
would not empty it. The next shift emptied it anyway, of every wound. Margin per seed buys less
than it appears to, because the thing that empties a panel moves all five seeds at once rather than
each of them independently — which is the argument for a directed generator, recorded here for the
third time and still not acted on.

**Schema 42.** Figures gain `residences[]`; `residenceSettlementId` stays as the last entry so a
reader that only wants the current address does not walk the list.

### A journey that ends in staying, and the membership question it forced

M19 gave a journey three outcomes, two of which are misfortunes. The third way a trip can fail to
end at the traveller's own hearth is that they arrive and do not leave, and it was not modelled — so
the only reasons anybody in this world left the town they were born in were administrative: a
marriage, a posting, a recall, an accession, a regency.

**The open question had an answer in the code, not in taste.** The issue asked whether residence or
membership should follow an emigrant, and left it open as the reason the work was not folded into
M19. `WorldState.ResidenceOf` settles it: a figure whose recorded address is not held by their own
realm is resolved back to their realm's capital. Settling somebody abroad while leaving their
membership behind would therefore write an emigration the engine immediately declines to honour —
the exact silent relocation the residence work had just finished removing. Membership follows
residence, which is also the precedent `Realms.TransferResidents` sets in the other direction: when
a town changes hands, the people standing in it change realm with it.

**Because membership is load-bearing, the guards are wide.** Changing realm takes a person out of
their old realm's succession pool and out of reach of its offices. So nobody stays who holds an
office, sits a throne, acts as regent, or belongs to the ruling house — a claim is as much a tether
as an office — and nobody married stays either, because a household moves as a household and that
rule is `HouseholdSystem`'s. A visit is excluded outright: a guest of an allied court goes home, and
admitting it there would make every diplomatic courtesy a coin flip over whether the realm keeps its
envoy.

**Two defects, both found by the panel rather than by reading.** The first: the outcome was written
before the move was attempted, and `Houses.Settle` declines a move to an address the figure already
holds — which the resolved check cannot see when raw and resolved disagree. One traveller per five
worlds was recorded as having stayed somewhere without going anywhere. The move is now attempted
first and the membership change rolled back if it fails. The second was in the test, not the engine:
it read the office ledger at final state and caught a merchant who stayed in the spring and was a
consort by the winter. `travel` runs ahead of `household`, `succession` and `office`, so an office
beginning in the journey's own year was granted after the traveller had already gone.

**A third defect, in a test two milestones old.** The resampled stream produced a posthumous child,
and `ConspiracyTests` asserts that every member of a murdered ruler's immediate family carries the
bereavement year. `Succession.ImmediateFamily` is read at final state, so it included a daughter
born the year *after* her father was killed. The assertion now covers only kin alive at the time.
Whether a posthumous child should later inherit that grievance is a real question and a possible
piece of work; it is not something an assertion about the household present at the death should be
quietly deciding.

**Measured across seeds 2, 7, 11, 42 and 99.** Between 0.70% and 1.13% of journeys end in staying —
19 to 32 per world, 17 to 28 people — reached by trade, mission and pilgrimage and never by a visit.
Nine to eighteen of those settle outside the realm they were born in. Ten to nineteen people per
world now die in a town they chose, having neither been born there nor been posted to it, which is
the measurable point of the whole change.

**The viewer needed nothing.** `biography.ts` already treats any outcome other than `Returned` as
non-routine, so a stay is never folded into a compressed range of repeated journeys — it gets its
own line, which is what it deserves.

**Schema 43.** `JourneyOutcome` gains `Stayed`; `ResidenceReason` gains `Settled`.

### Journey time consumes the way that was built

`Road.Length` already affected a journey's hazard, but the trip still occupied the same coarse
year whether it crossed a valley or half the world. The missing conversion could not be inferred:
world coordinates have no metres-per-unit contract. `WorldConfig.UnitsPerTravelDay` declares it at
**12 units per ordinary overland day**, enters `ConfigHash`, and is validated as finite and
positive. River travel multiplies that pace by 1.25, coastal travel by 1.70, and a paved surface by
1.25. Duration reads the road length where a way existed at departure and straight-line distance
where it did not. The same-length paved-road assertion is monotonic by construction.

**The duration is a round-trip itinerary.** That keeps trade, pilgrimage, mission and visit values
comparable, including a traveller later lost on the road. A dated return carries the calendar
arithmetic; a stayer actually ends at the destination and therefore keeps its one-way duration. A
one-way arrival that would fall in another year is not allowed to move residence early — doing so
would make somebody a citizen of a place they had not reached. Deferring such a move belongs to a
future scheduled-arrival model, so for now that traveller returns rather than being backdated.

**Presence is one question now.** `WorldState.IsPresentAt` combines resolved residence with the
dated journey interval. The hardship pass asks it at year end, campaign siege exposure asks it at
the current seasonal stamp, and travel refuses a second departure while a prior journey is still
underway. That replaces the two former approximations: every journey excluding a resident for its
whole departure year, and a siege ignoring travel entirely.

**The resample found a residence defect outside travel.** Seed 99 produced a widowed emigrant who
settled in `set:27`, then remained a subject of `civ:7` after the region was ceded permanently to
`civ:5`. Revolt and defection transfers already called `TransferResidents` and recounted both
realms; treaty cessions called the shared town-moving helper but omitted those two consequences.
The treaty path now performs the same resident transfer and recount, and the residence panel pins
that no living person is stranded across a permanent border change. Temporary occupation remains
the deliberate exception because ownership has not changed.

**Measured across seeds 2, 7, 11, 42 and 99.** The declared pace produced:

| Seed | Journeys | Median days | P90 days | Range | Wintered |
|---:|---:|---:|---:|---:|---:|
| 2 | 3,012 | 27 | 59 | 1–157 | 0 |
| 7 | 3,619 | 84 | 319 | 3–645 | 205 |
| 11 | 3,060 | 52 | 255 | 1–463 | 22 |
| 42 | 1,673 | 48 | 205 | 1–630 | 140 |
| 99 | 3,585 | 67 | 253 | 2–536 | 34 |

That is 14,949 journeys: a typical trip is measured in weeks, not hours, while 401 (2.68%) cross a
year boundary. The long tail comes from missions and pilgrimages that are allowed to choose beyond
a direct trade partner; it is exactly where a winter away is plausible rather than decoration.

The deterministic shift moved the dispute rare-event panel again. Seeds 7, 26, 104, 134 and 158
each retain all four dispute causes and a wound; seed 104 retains a death, and violent meetings
number five between equals against one involving a reigning ruler. This is the fourth resample of
that panel, and keeps the earlier warning intact: seed fixtures are evidence about reachability, not
stable identities for a particular story.

**Schema 44.** Journeys gain departure day, duration days, and optional return year/day. A lost
traveller has no return date; a stay records the arrival at the destination.

### A dedication cites the life it praises

Holy-site prose used to infer a biography from a person's type. Any cleric could become the sage
who mapped the wandering stars and any townsman the saint who opened the granary, even when the
person's own page recorded neither act. The correction starts from the chronicle and asks the
opposite question: **what dated act already makes this person fit to honour?**

No generic `DeedDone` event was added. Since the issue was written, the engine gained the concrete
events it needed: a ruler has `RulerCrowned`, a martyr has `FigureDied`, a guardian has
`GuardianAssigned`, an observer or theorist has `ApparitionRecorded` or `SkyClaimMade`, an author
has the `ArtifactCreated` event for their tome, and a deified founder has `ReligionFounded`.
Calling those all `DeedDone` would discard the exact cause and entity each already carries. The
dedication index instead admits those events as typed evidence and keeps the most specific sage
record — a claim before an observation before a book — with deterministic year/id tie breaks.

Candidate order still comes from the figure table; dictionaries are lookup only. Real dedication
prose is rendered from the selected event, and `dedicateeEventId` carries that event into the holy
site export so the viewer can show the dated record beside the honour. When there is no qualifying
record, `dedicateeId` and `dedicateeEventId` are both absent and every prose path says **legend**.
That is not a lesser fallback: it is the honest register for a god, spirit, ancient ruler or saint
whose story the contemporary chronicle does not contain.

**Measured across standard seeds 2, 7, 11, 42 and 99.** Thirty-five of 57 sites cite a dated life;
22 remain explicit legends. The panel asserts both paths stay reachable, that every stored event
precedes its site, references the named figure, and belongs to the deed family the dedication
claims. No new routine-event stream was created, so the narrative spine's volume is unchanged.

**Schema 45.** `HolySiteDescription` gains the optional `dedicateeEventId`; the viewer renders the
referenced chronicle line as the recorded deed.

---

### The system gets a face

The galaxy layer was already at parity with the star charts it was ported from; the system inside
it was not. Every giant was a mass and an orbit, the shepherd had no moons, and a planet world had
no moon at all — which quietly meant a planet world's nights were stars and nothing else, and no
calendar could be hung on a month. That is a strange thing for a chronicle engine to be missing,
since a month is one of the few pieces of astronomy every pre-modern people actually keeps.

**Giants are accidents, and are sampled as such.** A giant's obliquity, its banding, the storm
parked between two of its jets, and whether it kept its rings are not settled by any habitability
argument the way the star's mass and the habitable zone are. They are drawn from ranges the solar
system's own four giants bracket — rotation from eight to twenty hours, obliquity from Jupiter's
few degrees to Uranus lying on its side, rings common but rarely Saturn's. The one place the face
feeds back into physics is brightness: an open, icy ring measurably lifts a planet's magnitude, so
`RingBrightnessBoostMagnitudes` is derived from ring area, optical depth, albedo and openness
rather than asserted.

**Moons, in two families.** A giant's moons are spaced geometrically from just outside the Roche
limit — and outside its own ring, since ring debris is what never managed to become a moon — out
to a fraction of the Hill sphere. A planet world's own moons are drawn as *months* rather than as
orbits, because a month is what the ground sees, and evenly in the logarithm so the close,
sky-filling ones stay the minority they should be. Sixteen per cent of planet worlds get none.
That is authored rather than papered over: a world whose nights are only stars is a real world,
and the tomes now say so.

**Iron is spent twice.** The galaxy already ruled out sites too metal-poor for a terrestrial
crust. The body now spends that iron: a bulk iron fraction and a core fraction are rolled around
Earth's, and the density that implies shrinks or swells the radius the mass–radius relation gives.
An iron-rich world is the smaller world for its mass, and so the one with the higher escape
velocity — which the habitability checks then re-test rather than assume.

**A spin axis pointing somewhere in particular.** `CelestialOrientation` draws a pole uniformly
over the sphere, on its own stream. Nothing requires a planet's pole to line up with its galaxy,
and the consequence is visible from the ground: the angle between the celestial pole and the
galactic plane decides whether the band of light wheels overhead each night or lies nearly fixed
along the horizon, which is the difference between a people who navigate by it and a people who do
not. The transforms both ways are exercised as a round trip.

**Deterministic transcendentals, at last written down.** A uniform pole, a coordinate change and a
ring's reflected light are genuinely transcendental; none can be made polynomial the way a scoring
curve can. `DetSeries` gives the engine range-reduced series for `Exp`, `Log`, `Pow`, `Cbrt`,
`Sin`, `Cos`, `Asin` and `Atan2` in the four correctly rounded operations, so two runtimes take the
same path to the same bits. It is checked against the runtime's own `Math` to about 1e-11 — tests
may compare against those answers; engine code still may not use them, and `DeterminismGuardTests`
continues to enforce that.

**Schema 46.** The cosmology gains `meanDensityEarth`, `bulkIronMassFraction`, `coreMassFraction`,
`homeMoons` and `orientation`; companions gain a `roleLabel`, an `appearance` and their own
`moons`; moons gain a `name`. `CompanionRole` gains `OuterGasGiant`, the second gas giant that
trails the shepherd the way Saturn trails Jupiter. The viewer draws each giant's banded disc, its
storm and its tipped rings, and a cosmology tome now has a section on the wanderers — including
the ring, which a pre-telescopic faith records as an oddity it cannot account for, or, if it is
careless, strikes out as an error of the pen.

### Ranks: a career for the commonest life in the world

Soldiery was the career most recorded people chose and the only one that never went anywhere. A
figure took to arms at sixteen, was drawn to the odd battle by `Campaigns.NoteSoldiers`, and was
exactly what they had always been when they died at sixty — unless a court happened to make them
marshal, which is one soldier in a generation. The office model's own standard says an office has
to change what some other system does; the same standard applied to soldiery said there was
nothing there to change.

**Five rungs, and each realm names its own.** `MilitaryRank` is recruit, soldier, file leader,
captain, commander — short enough that a career can finish inside a life at the promotion rates
used, long enough that finishing it is rare. What a realm calls each rung is `Culture.RankTitle`,
written out per government rather than assembled from a rank word and an adjective, because
"Sworn Spear" and "Legionary" are the same rung and share no part of speech. A chiefdom raises
spear-leaders out of sworn spears; a republic commissions centurions. That is the same cheap
character `TitleFor` buys for the seats, carried down below them.

**An army is a shape, not a queue.** The establishment allows a realm one commander, a captain per
four recorded soldiers and a file leader per two, counted at or above the rung so a commander
occupies a captain's place as well as his own. The divisors are set against a measurement — the
median realm has four living recorded soldiers, not four thousand — because the muster here is the
people the chronicle follows, not the levy. Without a ceiling every soldier who lived long enough
would end a commander and a realm's chronicle would be men promoted past each other into the same
job.

**The marshal's seat is above the ladder, not the top of it.** He stands in the realm's one
commander's place and in none of the places below it. Counting him into those as well starved the
ladder outright, and visibly: five worlds produced 566 commanders and two captains, because a
muster of four has a single captain's place and the marshal was standing in it. The establishment
also governs promotion rather than existence — a marshal arrives at the top rung by appointment,
and an officer who took a governorship and came back to arms brings his rung with him. Refusing
either costs more than the excess allows: the first gives a realm a marshal outranked by his own
captains, the second resets a career every time somebody serves a term.

**The way up is the field, and weighting the odds was not enough to make that true.** The first
shape of the model let seasoning open each rung and let renown weight the yearly chance. It
produced a ladder renown had no effect on at all: soldiers the field had noticed finished at an
average rank of 4.06 and soldiers it never had at 4.08. The reason is scarcity working the wrong
way round — places kept falling vacant, so merit only ever decided which of two men took one in
the same year, and in a muster of four that almost never happens. What decided rank was living
long enough. Two changes fixed it. Renown now *gates* the upper rungs rather than only hurrying
them: a captaincy needs a soldier the field has noticed once, the host needs one it has noticed
twice, and waiting remains a qualification only for the rungs below. And where several soldiers
are due for one place, the place goes to the best of them rather than to the oldest — the pass
walks the rungs from the top down, since a vacancy at the top is what opens the one under it.
Measured again on the rung soldiers *climbed* to, ignoring commissions: 3.24 for the decorated
against 2.72 for the unnoticed.

The loop closes because rank buys fields: `Ranks.Turnout` puts an officer on more of them than a
recruit, more fields are more renown, and more renown is the next rung. `ranks` therefore runs
after `war`, so a hard summer visibly produces officers in the same year it produces casualties,
and after `offices`, so the establishment is counted against a marshal the court has already
seated.

**What the shape came out as.** Across five standard worlds the climb is 1,152 men sworn in, 959
made soldiers of the line, 655 raised to file leader, 52 to captain and one to commander — a
pyramid whose top rung is, correctly, almost never climbed into, because a realm that has a
marshal has no commander's place free. The commander's rung is therefore mostly an office and the
captaincy is where a soldier's own career tops out, which is both the historical shape and the one
the establishment describes.

**Read back by three systems, or it would be decoration.** A realm's ranking officer now takes the
campaigns its ruler stays home from and its marshal cannot reach — which displaces "whichever
adult cousin the court could spare", the substitution the whole model exists to stop making. What
a commander is worth on the field is his rung rather than a flat eight per cent, so a realm that
kept its captains alive fights the next battle better. And a court weighing a marshalcy adds rank
to renown, denominated in the same units: a captain is worth about one commanded victory, so the
army's own senior officer beats a courtier noticed once and loses to one noticed three times.

**Two latent bugs the new histories surfaced**, both older than this change and neither caused by
it. A household move dragged along an unmarried child who held a governorship of his own, leaving
the engine holding a governor resident in a town he did not govern; `Houses.Settle` now refuses to
move a member whose own posting pins them, which is the rule it already applied to a married
child. And retroactive regnal numbering left stale strings behind: names written into event data
by `NamePerson` — a battle's captain, a war's declaring ruler, the hand a court named in a murder
— were correct when written and wrong once a second of that name was crowned. `Houses.Restyle`
now brings those in line, over the events that already reference the person and only where no
other person the same event names is going by the old style.

**The sixth resample.** `UnrestTests.RareSeeds` pins seeds known to secede, and this moved every
history again: 5 of the first 320 seeds, 1.6%, against a rate the five earlier samples put between
1.9% and 3.0%. The net was widened from 180 to 320 precisely to tell low from empty — two in the
first 180 could not be told from noise, five in 320 can.

**Schema 47.** A figure gains `service`, the rungs they were raised to with the year, the realm
and that realm's name for the rung. The viewer shows the current rung beside the occupation and
the whole climb as a career, and reads it out of the export like any other list — no viewer change
was needed for the new event kind, which is what the narration table is for.


### M25: the half of the social graph nobody had built

**The finding.** `BondKind` has declared `Friend` and `Lover` since the first life-story pass, and
a search for their write sites returns nothing. Everything the engine could actually record was
institutional — kin, marriage, parent, child, sibling, patron, client, mentor, apprentice, guardian,
ward — or hostile: rival, enemy, co-conspirator. The single exception was `Companion`, written only
by `LifeStories.ResolveBattle` for two people who stood in the same line. So the only ways two
people could end up close were to be born related, to appoint each other, or to fight side by side,
and a life with no war, no office and no enemy had nothing in it that anybody had chosen. That is
not a sparse life honestly recorded, which the design explicitly allows; it is a category of
experience the model could not represent.

**Contact is a precondition, not a roll.** The quarrel model's central discipline is that nothing
surveys a realm for two people who might dislike each other, and it buys the property that a
quarrel between two people resolves the same way whoever else was born that year. A friendship
model cannot inherit that outright, because proximity is the question being asked. It gets as close
as the question allows: residents are bucketed by resolved residence in one pass, and each
co-resident pair's chance is forked from the two people and the year, so whether two people meet
does not depend on who else was in the room. The one place iteration order decides anything is the
capacity check — three open friendships per person — and what it decides is which of two possible
friendships happened, never whether either could. Sharing a realm is not contact: that is the
mistake `Disputes` refused, and it produces a great deal of friendship that means nothing.

**The ladder is what has been risked**, where the quarrel ladder is public visibility. Known to
each other; a good turn done; a confidence given; a tie both would name. One rung a year at most
and none skipped, so the export always shows the years it took. Reaching the top does not close the
record — a friendship that stands is the good ending — and what keeps it standing is co-residence:
the stale clock is reset while the two live in the same town and runs when they do not. That is the
first question put to residence history that residence history alone could answer, and it is why
`Warm` exists: a year in which two friends went on being friends is not an event and must not write
one.

**The favour is the only asymmetric rung.** Warmth lands on both, obligation lands on the person who
received it, and the memory reuses `Gratitude` rather than adding a kind, because a good turn done
and an office granted are the same experience to the man who got them. Who gives is decided by
standing rather than by a coin, since a good turn is mostly the ability to do one.

**Memory pressure was the risk worth taking seriously.** The list is twelve long and holds
bereavements, wounds and hardships; a new category arriving loud would evict them and the pages
would get worse rather than richer. A favour is remembered at 0.34 against patronage's 0.55, a
friendship at 0.52, and a standing friendship is *reinforced* rather than re-added, which moves its
clock without adding an entry. Measured on the panel, friendship is well under a quarter of all
memories and bereavement still leads it; both are asserted.

**A betrayal needs something to betray.** It is reachable only from the two upper rungs and only
where the world already wrote a reason between these two people: a grievance in the bond above the
same floor a quarrel needs, an open quarrel between them, or a plot the betrayer is running against
the friend's life. There is no annual chance that a friend goes bad. It is the second way into
`MemoryKind.Betrayal` and the first that does not require having joined a plot — until now the only
person who could be betrayed was a conspirator informed on by their own accomplice, so the
experience was reserved for people who had already put themselves outside the law. `BondKind.Friend`
survives the betrayal, for the reason `Rival` survives a reconciliation.

**What the measurement found, and what was not done about it.** Across the first forty seeds a
world produces 1,100–2,250 friendships, of which roughly a quarter reach the top rung, and the
outcome mix is dominated by death (about two thirds), then cooling and parting in similar numbers.
Betrayal appears in five worlds of forty and never twice in one. That rate is a property of the
gate, not of the odds, and it is a real structural finding: **the engine's wrongs are all vertical**
— a ruler and the man he dismissed, an heir and the claimant he beat, a court and the man it named
— while friendships are horizontal, partly because rank is one of the terms that stops two people
becoming friends. Two peers in the same town have, in the current model, nothing to fall out over.
The fix is a wrong between equals rather than a larger number: the obvious candidate is the post
that two friends both stood for, which offices grant constantly and which is the classic shape of
the thing. Raising the chance instead would produce exactly the disconnected flavour roll this
whole model exists not to be, so it was left alone and written down here.

**Three consumers, so the state is read and not only exported.** A friend restrains a quarrel by the
same mechanism kinship does. A friend of a plot's target has privileged access to them and the least
of the motive — the two terms are deliberately not exclusive, since somebody who *was* a friend and
is now an enemy carries both flags and is exactly the person the motive term should not excuse. And
conspiracy recruitment already tested obligation and trust, so friendships thicken it with no code
at all.

**Schema 48.** A figure gains `affinities`: the other party, whether this page sought them, the
circumstance, the rung, the outcome, the betrayer where there was one, and the dated acts. Both
parties hold the same object and read it from their own side, as they do a quarrel. No viewer change
was needed for the four new event kinds, which is what the narration table is for — the viewer's
figure page does not yet render the record itself.


### M26: a wrong between equals

**The problem M25 left.** A betrayal needs a wrong the record already holds between the two people
in it, and measurement found that friendships almost never had one: across forty seeds a world
carries about ninety grievance-bearing bond sides, of which **two to ten involved a pair who were
also friends and nought to four a friendship that had reached the rung where trust had been given**.
Betrayal therefore appeared in five worlds of forty. The reason was structural rather than
numerical: every cause a quarrel could have needed a difference in power — a crown dismissing a
man, an heir beating a claimant, a court naming a hand — while a friendship is horizontal by
construction, partly because rank is one of the terms that stops two people becoming friends at all.
Peers had nothing to fall out over.

**The fifth cause.** A post that went to somebody standing beside them. It is the first wrong in
the engine between two people of comparable standing, and it was chosen over the alternatives
because appointments already compute everybody the decision was made about: nothing has to be
looked for afterwards.

**Only two people have a claim, and both were already known to the appointment.** The candidate the
court's own measure ranked next — `PickCandidate` scores marshals on renown and rank, so the
runner-up is a fact rather than an opinion, and where the court fills a seat by `Pick` it applied no
measure and nobody was ranked second. And the heir of the family that held this very seat, whom a
mandate stepped over; that one is asked only on the mandated path, because every other path tries
the heir first and finding none is nobody's doing. **Mere eligibility is not a claim** — an
appointment passes over every courtier in the realm, and if all of them were wronged the wrong would
mean nothing.

**Most people take it.** The grievance is gated on a roll forked from the pair and the year and
weighted by how much of the post this person thought was theirs, so the ordinary outcome is that
nothing happens: 25 grievances from 408 grants on seed 42, about six per cent. The grievance is
0.36, below a dismissal's 0.52 and a lost succession's 0.58, which is the right order — they lost
something they never had.

**Who it went to is part of the injury.** The first version read only the disposition of the person
passed over, and it moved the betrayal rate from five worlds in forty to seven, because being
wronged and being friends remained two independently sampled sparse processes that had to coincide.
The term that fixed it is the one that should have been there from the start: a person passed over
in favour of somebody they trusted takes it harder than one who lost to a stranger, because they
expected better of the person and not of the court. That is the only term reading the relationship,
it consumes state the engine already holds rather than adding a roll, and it is what lets an
appointment reach a friendship rather than only a roster.

**Measured, over the first forty seeds.**

| | Before M26 | After |
|---|---|---|
| Quarrels across forty worlds | ~100 | 404 |
| Worlds carrying a betrayal | 5 of 40 | 11 of 40 |
| Betrayals | 5 | 14 |

The quarrel model is the larger of the two results and was not the goal: roughly half of all
quarrels now come from the new cause, because appointments happen every year while the other four
causes need a crown to act. Both of `DisputeTests`' ceilings — quarrels against adults, quarrel
lines against total events — still hold with room, which is what says the gate on who minds is
doing its work rather than the bound being generous.

**What is still true.** A betrayal remains rare, and deliberately: at roughly one world in four it
is a thing a chronicle keeps. It cannot be made common without either cheapening the grievance or
manufacturing the coincidence, and the arithmetic says so plainly — twenty-five passings-over a
world against four hundred friendships among sixteen hundred people will intersect a handful of
times whatever the odds inside that intersection.

**Schema 49.** `DisputeCause` gains a fifth member and the chronicle a `OfficePassedOver` line,
Routine and written only where somebody actually minded.


### M27: the other tie somebody can be inside

**The gap.** M25 could betray a friendship and nothing else, because `Affinities` bars
`BondKind.Spouse` from the ladder — correctly, since a marriage is not a friendship and must not
climb one. The effect was that the person with the most trust and the most access in the whole
model was the one person who could not turn: `Conspiracies` has always counted `Spouse` among the
privileged ways to reach a target, so a consort could join a plot against their crowned husband and
the marriage recorded nothing about it. That is the betrayal a chronicle most wants.

**One gate, two ties.** The decision worth writing down is that the gate was extracted and shared
rather than copied — the same reason a duel and a battle share one wound model. A spouse is given
no discount for being a spouse: the pull is the wrong the record already holds, and what holds
somebody back is read from the bond, so a marriage is harder to turn on only because a marriage
bond carries more obligation than a friendship's. That is a fact about the bond and it reads the
same either way, which is what a shared gate is for.

**It does not end the marriage.** There is no divorce in this engine and this is not one under
another name. The two remain married; one of them now holds an enmity and the other a wrong they
will carry, and where that goes is already answered by `Disputes` and `Conspiracies`.

**`BondKind.Betrayer`, and why a flag rather than a memory.** A friendship's betrayal is stopped
from recurring by its own record being closed. A marriage has no such record, so the question "has
this person already been turned on by their husband" had to be answerable from durable state. The
first candidate was the memory, and the test that asserted it **failed**: the betrayed party had
buried three relatives since, and a bereavement at 0.94 evicts a betrayal from a twelve-slot list.
The second was `BondCause.Betrayal`, which the next material change to the bond overwrites. So the
fact is a flag on the wronged party's side of the bond, never cleared — and the friendship path
gets it too, which makes a betrayal legible on the bond rather than only on the record.

**Measured, over the first forty seeds:** a marriage is turned on in 14 worlds, 19 times, against
15 betrayed friendships in 11 worlds. Comparable, and the reason is legible: there are about as
many marriages as friendships that reach the top rung, and spouses are courtiers and dynasts, which
is precisely the population that accumulates grievances — a good share of them from M26's passing
over, since two dynasts married to each other are exactly two people who can stand for the same
post. The causes that appear include an open quarrel and a design on the other's life.

**The panel was resampled** to the five seeds of the first forty that carry both kinds of betrayal
(17, 19, 22, 32, 39). A panel picked on the scarcest thing is the one that notices when the
scarcest thing stops happening.

**Schema 50.** A new `BondKind` member and a `SpouseBetrayed` line, Notable — the rarest thing
either ladder produces, and the one a chronicle would still be repeating a century later.

---

### Knowledge: three records, one history

**Where it started.** The first sketch of a knowledge section was a taxonomy — Nature, Making,
Society, Ideas — scored in three columns: *observed*, *understood*, *practiced*. The taxonomy is a
reading aid and survives as one. The columns did not. "Understood" is a progress model wearing a
different word: to score it the engine has to hold a correct answer about disease, or matter, or the
heavens, and grade a civilization's distance from it. That is a hidden modern worldview with a
number attached, and it is the one thing `SkyClaims` was written to avoid.

**What replaced it** is a classification by *what can settle the thing*: Claim, Practice, Doctrine.
It reads almost the same on the page and means something entirely different underneath. A claim is
adjudicated by a fact the world already contains. A practice is adjudicated by whether the thing can
be made, which is state and not a proposition. A doctrine is adjudicated by nothing at all, and the
engine says so rather than quietly grading it. The columns now describe the epistemics of the model
instead of the rank of a civilization.

**A verdict is not a belief, and the two must not be one field.** A measured claim can be objectively
wrong and culturally successful — those are independent facts and the export carries both. If a
figure derives a year of 312 days where the world holds 299, the engine knows the error exactly and
that error does not become anyone's score; and a refuted reading of a comet can keep its copies, its
teachers and its patrons for two centuries afterwards. `ClaimVerdict.Refuted` therefore describes a
claim's relationship to measurable reality at a named year, and never its standing among people.
Adoption and opposition are separate exported facts, never derived from the verdict.

**Two hard rules on movement**, both chosen because they buy provenance for free:

> Knowledge moves only when the chronicle can explain how it moved.
> Knowledge disappears only when the chronicle can explain why its carriers disappeared.

A copy travelled, a scholar travelled, a teacher had a student, a town changed hands, craftspeople
migrated, a faith established itself. There is no diffusion coefficient and no abstract contact term.
The alternative — a spread rate over trading pairs — is cheaper to write and produces a claim
appearing in a realm that nothing carried it to, which is exactly the untrustworthy export the
`copies` record was built to prevent. The same rule inverted gives loss: a claim ends when its last
surviving copy does, a practice when its last holding town or lineage does, and neither needs a roll.

**Not one record.** The tempting move, given that a sky-shaped claim record already exists, is to widen it until
everything fits: a capability becomes a claim with no verdict, a doctrine becomes a claim that is
permanently `NotTestable`. #149 argued for exactly this on good grounds — no domain should get a
bespoke mechanism of its own. The refinement is that the thing worth sharing is the *historical*
machinery, not the record: provenance, carriers, and transitions are common, and the three records
are not. A bronze-working capability held by four towns is not a malformed proposition, and forcing
it to carry `RestsOnYears` and a verdict it can never have teaches a reader the wrong thing about
what it is. Shared infrastructure, separate concepts.

**Historiography moved up the list.** The most striking thing available is not a second scientific
domain — it is that the engine already keeps two records of the same past. `TomeContents` fixes its
sections at the year of writing, deliberately, so a campaign still under way when a codex was written
cannot acquire its peace settlement thirty years later; and a continuation adds sections rather than
rewriting earlier ones. That means *what happened* and *what surviving texts said had happened* are
already distinct, and the difference between them is exportable without inventing a second truth
model. A copied account can perpetuate an incomplete war long after a better one exists. This is
disagreement, staleness and perspective out of machinery that shipped in M17.

**Order.** Generalise the claim record with astronomy as its only measurable domain and `SkyClaims`
behaviour unchanged; then provenance, transmission and loss over existing carriers; then
historiography, moved earlier if it proves as cheap as it looks; then practice; then doctrine. The
knowledge section is built around content that exists rather than around an ontology of empty
categories, which is also why the overview shows only the rows and columns the export populates.

**Two constraints recorded before any of it starts.** Acquisition and loss are exported as
transitions, following the rule territory already follows — per-realm, per-claim, per-year snapshots
multiply out to nothing anyone can ship. And this is new exported fact, so it moves the fingerprint
and the schema, currently 51.

### Claims widened: a subject, a stated number, and the error nobody stores

**What Phase A actually changed.** `SkyClaim` became `Claim` and gained two things: a `ClaimSubject`
— a kind and an index, addressable so every claim ever made about one quantity can be gathered — and
a `ClaimQuantity`, the number the claimant stated. Nothing else. No new system, no new domain, no
viewer surface, and no behaviour: the whole of seed 42's export is identical to the one before the
change except for `schemaVersion`, and seed 11's 35 claims are byte-identical once the three new
fields are stripped out.

**`IntervalYears` is derived now, not stored.** It was the one place a stated number lived; it is now
a read of `Quantity`, so there is exactly one storage location and the comet view cannot drift from
the general one. The cast to `int` is exact by construction — an interval is counted between two
years — which is what keeps it safe in `Fall`'s comparison, the one decision path that reads it.

**The true value stays with the orbit.** A claim does not carry the answer it is wrong about. The
comet's period is already in the exported cosmology and the world's year is already beside it, so
error is a division a reader can do and nothing in the engine performs, stores or sums. This is the
whole reason the record can hold a measurement without becoming a scoreboard, and it is asserted:
`NoExportedFieldScoresWhatAnybodyKnows` reflects over every export record and fails on a knowledge
field or on a claim-shaped type that acquires a score, a level or an accuracy.

**`TheClaimRecordHoldsOnlyWhatAClaimNeeds`** pins the public surface of `Claim` to an explicit list.
The cheap way to house practice and doctrine is to widen this class one nullable field at a time
until it means nothing in particular; the test makes that cost a conversation instead of a commit.

**What the numbers say, now that they can be asked.** Over the claim panel's five seeds (6, 17, 29,
46, 47) there are 58 measured claims. 36 are within 5% of the true period and 16 are out by more than
50% — the doubled and tripled intervals a realm derives in perfectly good faith after missing a
return, at 100.6% and 301.2%. The measured/mythic split is unchanged because nothing about claiming
changed.

**The finding worth keeping** is the cross-tabulation, which is the first evidence that verdict and
accuracy are genuinely different axes rather than the same one twice: 40 claims are confirmed and
within 5%, but **six are confirmed and out by 5–50%**, and every claim out by more than 50% is
refuted or still untested. No badly wrong claim is ever confirmed, and that is `Settle` working as
documented — a doubled period is caught by the return in between, before the year it named arrives.
So the sky filters the worst of them, and accuracy still says something the verdict does not.

**Seeds 2, 7, 11, 42 and 99 were measured as the issue asked** and are a thin panel for this: 9, 2,
35, 0 and 2 claims, only seed 11 with any measured ones. Seed 42 records no apparition at all in
three centuries, which is why the golden fingerprint did not move and why the claim tests keep their
own panel.

**Schema 52**, and the fingerprint deliberately unmoved: the digest clears `schemaVersion`, seed 42
carries no claim, and so a world that gained three fields nobody in it filled hashes exactly as
before. `CometIndex` and `IntervalYears` stay in the export beside `Subject` and `Quantity` because
the compat layer's rule is that a schema change adds fields rather than reinterpreting the ones
already in the file.

### Transmission: a reading travels in a book, and nothing rolls

**The rule, enforced by an absence.** `ClaimTransmission` contains no `IRng`, no `Chance`, no
`Fork`, and a test reads the file to say so. A claim reaches a realm because a copy the circulation
model had already decided to make arrived in a town that model had already chosen, and it stops
being held when the things holding it up stop surviving. The tempting alternative — a spread rate
over trading pairs — is four lines and produces a claim in a realm nothing carried it to, which is
the one outcome the whole design is shaped to prevent.

**Holding is recomputed, not accumulated.** Each year the pass derives who holds what from carriers
that exist, and writes down only the differences. Nothing can drift: a realm cannot hold a reading
after the last thing carrying it is gone, because the holding was never stored in the first place.
Loss falls out of the same rule read backwards and needs no destruction mechanic of its own.

**Two carriers.** A living claimant carries their own reading; a written work carries it afterwards,
wherever a surviving exemplar sits. That is why a claim can be lost the year somebody dies, and why
writing it down is the only thing that ever saves one.

**Which books carry a reading, and the measurement that decided it.** The first cut was
`Cosmology` alone, on the reasoning that an account of the heavens is where a reading belongs. It
produced **zero** transmission across the claim panel, and the reason is more interesting than the
rule: five of the six seeds do write cosmologies, but they are written in the realm and the year
they are written in, and that realm frequently holds no reading at the time. Seeds 11, 17 and 46
each have one or two cosmologies and put no claim in any of them. Meanwhile seed 29, which writes no
cosmology at all in three centuries, is the seed that carries the most — through its annals and its
realm chronicle. So the kinds that carry are `Cosmology`, `Annals` and `RealmChronicle`, on the
better reasoning that the register a claim rests on is the register a claim is written into.

**Continuation is how a reading outlives its author**, exactly as #148 proposed. A later scribe
adding a dated section enters what the realm holds now, so a court can write down a reading whose
claimant is already dead. Seed 29 produces the case the issue asked for: Praxithene made a claim in
`civ:3` in 128 and died in 173; `civ:2` came by it in 186, thirteen years after their death, in a
book. Every text-carried acquisition in the panel is cross-realm.

**Transmission is scarce, and that is the design.** Six seeds produce between zero and six claims
written into books. A copy is expensive, the works that carry a reading are a minority of a small
library, and a panel that demanded transmission in every world would be measuring the wrong thing —
so the tests count the cases and require the panel as a whole to produce a crossing and a
posthumous arrival, rather than requiring either of any single seed.

**Not yet reachable: losing a reading that was written down.** Across the panel there are no losses
of a text-carried holding, because a copy is only lost when the town holding it is abandoned, and
nothing sacks a library. Every loss so far is an author dying. That is the fuel the lost-knowledge
panel wants and it is filed rather than faked.

**The collision, and the guard that now exists.** The two new event kinds were numbered by taking
the next values after the block they were added to — 339 and 340 — which were already
`ConspiracyAttempted` and `GuardianAssigned`. C# accepts a duplicate enum value silently as an
alias, so nothing failed to compile, the narration table's later entry overwrote the earlier one,
and a hundred and two events in seed 42 quietly changed what they said. The golden fingerprint
caught it, which is the entire reason that test is written the way it is. `NoTwoEventKindsShareANumber`
now asserts uniqueness against the file itself, since `Enum.GetValues` collapses aliases and cannot
see the fault.

**Schema 53, and the golden regenerated with the diff to justify it.** With the collision fixed,
seed 42's export differs from the previous one by additions and nothing else: eighteen empty
`carries` arrays, one empty `claimTransitions`, four narration keys, and the version number. No
event, figure or value changed. The digest still moves, and should — a world carrying new facts is a
new export — but the regeneration is auditable rather than a reflex, which is the standard this
file's own fingerprint entry asks for.

**A holding has to be moved onto whatever is carrying it now.** The first cut recomputed who holds
what each year and then wrote down only arrivals and departures — which is right — but left the
stored holding exactly as it was recorded on arrival. So a realm went on being held by the carrier
it *first* had, and the loss, when it came, named that one. The visible half was the town: a loss
was placed where the claimant had been standing when the realm came by the reading, not where they
were living when it went. Seeds 11 and 29 put four losses in the wrong settlement between them,
each naming a town the claimant had already left — two of them because the claimant had moved to
another realm entirely, which is what took the reading away from the first one. The latent half is the carrier itself — an author dies, the books they left
take over, and the eventual loss blames a person a century in the ground for a copy that burned —
and it stays latent only because nothing yet sacks a library, per the entry above.

`Reseat` now moves a holding onto the current carrier while keeping the year the realm came by it.
It writes nothing to the chronicle: the realm never stopped holding the reading, so this is not an
arrival, and the transition stream still alternates and still folds. Acquisitions are left exactly
as they were recorded, because an acquisition says how a realm came by something in the year it did,
and that is not a fact later years get to rewrite. Seed 42 is untouched and the golden did not move.

### A library is among what a town loses

Transmission landed and loss worked, but only one of its two paths was ever taken. Across the claim
panel (seeds 6, 11, 17, 29, 46, 47) **every recorded loss was an author dying** — not one loss of a
holding a book was carrying, in six worlds and eighteen centuries. `ClaimTransmission` was not the
problem; it derives loss correctly from carriers that stop surviving. The problem was that nothing
in the engine ever destroyed a library. A town could be stormed, burned, halved by plague and given
up, and its books came through all of it. Writing a reading down was therefore the end of its
story rather than the middle of it, and the lost-knowledge panel had exactly one story to tell.

**Nothing new destroys anything.** A copy is destroyed by the sack, the fire and the abandonment
that were already happening, in the same year and for the same reason a treasury loses what it was
holding. `Tomes.LoseCopies` is called from `Warfare.MaybeSack` beside `Treasures.Loot`, from
`SettlementLifecycleSystem` beside `Treasures.LoseAll`, and from the burning half of a disaster
beside `Treasures.LoseOne`. No copy is ever rolled against on its own account, and
`ClaimTransmission` still contains no `IRng` — the guard test still reads the file for one.

**The odds belong to the event, not to the book.** A sacked town keeps a given copy 55% of the
time, worse than the treasury's 65%, which are the odds of being *carried off* rather than of
surviving: regalia is what an army came for and a scriptorium is what it burns. A fire that reached
a treasury keeps 60%. An abandonment keeps none and draws nothing at all, which keeps it out of the
sack's random stream.

**A lost copy is dated, not deleted.** The record stays in `Copies` with a year and a cause. A copy
made in 180 and burned in 240 is a different history from one never made, the chronicle needs the
cause to say what ended a reading, and a reader replaying the world to 200 has to find the copy
still standing. `TomeCopy.SurvivedTo` is the one question transmission asks of it.

**An abandonment was already silently doing this, and could not say so.** `Note` skipped copies in
inactive settlements, so a given-up town's library stopped carrying with no record that it had ever
stopped. That is why the abandonment path shows up as a large number below without changing much:
what it buys is a cause, not a behaviour. The sack is the new behaviour.

**What the numbers say.** Over eight seeds (2, 3, 5, 7, 8, 11, 42, 99) at 600 years and ten
civilizations, copies destroyed went from **0 to 252** — 207 abandonments the record previously
could not name, and 45 sacks that previously could not happen. Two claim losses in that set are now
attributed to a sack: a realm that had a reading in writing and lost it when the town holding the
last copy was stormed, which is the case the milestone asked for and the engine could not produce.
Text-carried losses overall are unchanged at this scale (20 before, 18 after — divergent worlds,
not a signal), because the binding constraint is upstream: across the claim panel only **six
written works in six worlds carry a reading at all**, with eight copies between them. That scarcity
is circulation's, deliberately left where it was, and it is why the panel at 300 years still shows
no text-carried loss while the same seeds destroy eleven copies (six abandonments, four sacks, one
wildfire). Making a reading lose its last copy needs more books carrying readings, not more fires.

**`ClaimLost` now names what ended it**, read back off the thing that went rather than decided at
the point of loss: the copy says it burned in a sack, the work's provenance says how it was lost,
and an author's death is already named by the carrier. The key is omitted where nothing recorded a
cause, because a key with nothing behind it reads as a cause the chronicle knows and declines to
give.

Schema 54 adds `lostYear` and `lostCause` to a tome copy. Seed 42's fingerprint moved, as any
change to what a sack does must.

---

### Arrival is not adoption

Transmission answered whether a realm has a reading, and that single fact was quietly doing the
work of two: the reading is present, and the reading is believed. A realm that received a book and
put it in a cupboard was indistinguishable from one that taught out of it, so two realms could not
hold incompatible accounts of one comet, a doctrine had no patrons to have, and "a refuted claim
can stay influential for centuries" was an invariant the design recorded and nothing exercised.

**Standing is the second fact, and it belongs to the realm.** `ClaimStandings` weighs each holding
once a year into received, taught, disputed or set aside, and writes down only the changes — the
same shape the transitions have, for the same reason: the disposition at a year folds out of the
two streams together, and a change says the thing a snapshot cannot, which is why it moved.
Presence is untouched; `ClaimTransmission` still derives holding from carriers alone and never
reads a standing.

**The inputs are the ones that already decide these things.** A realm's inclination is its
effective learning against its piety, tempered by its state faith's zealotry — `SkyClaims`'
weighing of a person, read off the realm — plus the friction a faith puts in the way of an account
of the lights that came out of another faith. Nothing rolls, and the same guard test the
transmission file has asserts there is no `IRng` in this one either.

**Never from the verdict, asserted the way the randomness rule is.** `NoStandingIsDerivedFromAVerdict`
reads the source and fails on the words `Verdict`, `Refuted`, `Confirmed` and `SettledYear`
appearing in it at all. Sampling outcomes would pass by luck; a single `if (verdict == Refuted)`
would turn the model into one where being wrong makes people stop believing you, which is not what
happens and not what the section is for.

**Two bands, not one threshold.** A realm's effective values drift a little every year, and a
standing that flipped whenever they crossed a line would be noise wearing the costume of a change
of mind. A realm takes a reading up at 0.50 and stops teaching it below 0.40; it shelves one at
0.15 and takes it back up above 0.22. Across the claim panel (seeds 6, 11, 17, 29, 46, 47) that is
96 standing changes in eighteen centuries — taught 74, disputed 10, set aside 8, back to merely
held 4 — which is a record of realms making up their minds rather than a per-year weather report.

**A dispute is about the other reading.** Two accounts of one comet cannot both be the account a
realm teaches, so a reading is disputed where the realm teaches another that contradicts it: same
subject, different register or different number. The floor goes to the reading the realm is most
inclined toward, ties to the older claim, and the whole pass is weighed against a snapshot of what
was taught before any of the year's disputes were settled, so no reading is spared by another
having been demoted first. Readings that agree are one account held twice and dispute nothing.

**Contradiction is now reachable, which was the point.** Seed 6 has `civ:5` teaching that the light
burns for something no one alive knows, in the same year `civ:0` teaches that it returns every
forty-seven years; the panel produces 92 such years, and neither reading is marked correct
anywhere.

**What a verdict costs a reading: nothing, and the numbers say how much of nothing.** Seed 29 holds
a refuted reading for 429 years after the sky answered it and teaches one for 37 — decades, not the
century the issue sketched, and that is the honest shape rather than a shortfall. Teaching is a
realm's continuing disposition and it lapses for the reasons dispositions lapse: the values drift,
another reading is taught against it, the town that taught it goes. None of those is the sky's
doing, which is the whole claim. The test asserts both halves — still held two centuries on, still
taught a generation on — because they fail differently: a reading that stopped being *held* would
mean the answer was taking carriers away, and one that stopped being *taught* would mean a realm
was reading the verdict over the register.

Schema 55 adds `claimStandings`. Seed 42's export differs from the previous one by that empty array
and the version number and nothing else — it has no claims to have standings about — so the golden
was regenerated with a diff that justifies itself. The viewer folds each change into the span of possession it
happened inside — a realm that loses a reading and comes by it again centuries later starts at
received again, because arrival is not adoption the second time either — and the claim page names
the standing beside the years.

---

### A library is not a treasury, and a court is not the only place with one

A world of two hundred towns and six thousand people wrote about fifty books in six centuries, and
the cause was not a rate anybody had calibrated. It was two caps, both answering a question that
was not being asked.

**A book was competing with a crown.** `ArtifactSystem` counted books against `TreasuryLimit`,
alongside regalia, weapons, relics, idols, jewels, clothing and armour. The cap's own comment — "a
treasury of twenty is a warehouse, not a legend" — is exactly right about famous objects and a
category error about books: a town holding a crown, a sword and a relic would never write anything
again, for ever. The two are now counted apart, because they are two scarcities wearing one number.
Fame is scarce, and three objects per town is the cap that keeps a world's legends legendary; a
library is scarce because writing is expensive, which is a different constraint with different
inputs, and a library of twenty is a library. `LibraryLimit` is 12. The treasury limit is untouched
at 3.

**The cap now has to be asked after the choice, not before it.** Which limit applies is not known
until the place has said what it would make, so `Choose` runs first and the roll is spent whether
or not the result clears. Every world's fingerprint moves for that alone; the golden was
regenerated in the same change.

**And only a capital could commission.** `Tomes.Commission` walked realms, not towns, took the seat,
and stopped at three held objects — so a realm's entire literary output was three volumes from its
capital. Every town of the tier is now asked, and `WritingAppetite` decides how often it says yes
on grounds the export can name: a seat pays a scribe out of a treasury (1.0), a monastery comes
closest because copying is already the ordinary work of the house (0.5), and a trade or craft town,
or any town with somebody in letters living in it, comes next (0.2).

**The scribe clause is not decoration — it is most of the effect.** A first cut read only
`IsBookHub`, which wants a Trade, Crafts or Shrine specialization. In seed 99 that is 10 of 123
settlements at town tier or above: 113 of them farm. The franchise had been widened on paper and
left a capital's privilege in fact, and books rose 45 → 70 almost entirely because the freed
capitals could write again. Reading `Occupation.Scribe` off the residents took it to 80, with the
share coming from towns that are not seats.

**Somebody there has to pay for it, and that is the throttle.** Away from the seat the patron must
be a resident — a scribe, a merchant, a house, a clergyman of that town — which is both the honest
answer and the reason a wider franchise does not turn every town into a scriptorium. The court's
own patrons stay realm-wide, since the court sits at the seat by definition, and the throne is not
on the list anywhere else: a ruler commissioning from a town he does not sit in is the capital's
decision wearing another town's name. The residents are indexed once a year in one pass over the
living, because the old patron lookup was a scan of every figure per realm and asking it per
settlement instead would have multiplied that by the number of towns in the world.

**Measured at 600 years, eight civilizations, across the six seeds the flavour panel uses:**

| Seed | Settlements | Books | Towns with a book | Copies | Non-book artifacts |
|---|---|---|---|---|---|
| 2 | 19 | 10 → **23** | 4 → **6** | 17 → **42** | 8 → 11 |
| 3 | 166 | 33 → **71** | 21 → **35** | 51 → **114** | 36 → 36 |
| 7 | 163 | 37 → **59** | 19 → **29** | 65 → **96** | 38 → 37 |
| 11 | 56 | 12 → **30** | 9 → **13** | 18 → **48** | 17 → 19 |
| 42 | 106 | 47 → **75** | 28 → **34** | 79 → **117** | 30 → 35 |
| 99 | 187 | 45 → **80** | 26 → **40** | 73 → **141** | 40 → 39 |
| **Total** | | 184 → **338** | 107 → **157** | 303 → **558** | 169 → **177** |

Books and the copies that carry them both up 84%; non-book artifacts up 4.7%, which is the noise a
changed random stream makes and not a change of behaviour. The per-town distribution is the number
that matters and it moved the right way: the ceiling rose from 5 books in a town to 12, but the
median town that holds any still holds one, so this is more towns with a library rather than a few
towns with a warehouse.

**The mix stays legible.** No `TomeContentKind` takes a larger share than it did: the largest single
kind was 32–58% of a world's output before and is 30–50% after, and biography and itinerary trade
the lead between seeds as they did.

**And it does what it was filed to unblock.** Claim-carrying works across the panel went from 0 to
7. Transmission has been reading thin not because the model was wrong but because there were
almost no books for a reading to travel in, which is what #148, #206 and #212 were all sitting
behind.

**One test was wrong and the extra books found it.** `ADestroyedCopyStopsCarryingAndStaysInTheRecord`
asserted that a reading lost on a copy must be dated at or after that copy burned, guarding only
the case where the copy never burned at all. Seed 11 now produces the pair it could not distinguish:
`civ:4` loses a reading in 185 because Seirkieramna revolted into `civ:3`, and the copy sitting
there burns forty years later for reasons of its own. The guard now reads the copy's fate *by that
year* rather than its fate, and the half keeps its teeth by counting the losses that really were
caused by a burning and failing if there are none.

**Out of scope, deliberately.** Copying and how far a work travels are untouched, so this is
measurable on its own. Literacy as a quantity is what should eventually decide these numbers; here
the point was to remove a cap answering the wrong question.

---

### The giant overhead was not one of the planets

Forty-two per cent of seeds put the history world in orbit around a gas giant, and in every one of
them that giant existed only as three loose numbers on the cosmology — `ParentGiantMassEarth`, the
moon's orbital distance, and a Roche limit. `PlaceCompanions` rolled inner rocky worlds, a shepherd
past the snow line and whatever ice giants the disk had left, and the largest, nearest, most
conspicuous body in the sky was in none of it. The dynamics already knew about it: the whole
companion pass is handed `habitableMass = giantMass`, so every Hill separation was measured against
a body that had no entry anywhere.

**It is a `CompanionPlanet` now, with a role of its own.** `CompanionRole.HostGiant` sits at the
habitable orbit, carries the mass the moon family was rolled against, and holds that family — the
history world among its moons, which is the one place in the engine where a companion's moon is
habitable. A separate role rather than a second `ShepherdGiant` because two things read the role
and would have been wrong: `PlaceComets` takes the shepherd's orbit as the scattering source, and
the shepherd is the body past the snow line, not the one the world stands on. The scalar fields
stay exactly as they were, so nothing that read them has to change.

**It is placed before the rest of the system, and everything after has to clear it.** The host is
built outside `PlaceCompanions` — it is not rolled, it is already fixed by the habitable orbit —
and handed in as the first entry of the placed list. That makes the second gas giant and the ice
giants Hill-separate from it, which they were not checked against before. Only moon seeds move;
a planet world rolls exactly what it rolled yesterday.

**The ring is the thing that gives way.** Everywhere else a giant's moons are pushed outside its
ring, because the ring is what never became a moon. Here the family exists first — the habitable
moon is what the entire climate balance was solved for — so the order inverts and the ring is cut
back to the innermost moon's orbit, or dropped when what is left is narrower than 0.15 planet
radii. `PlaceMoonFamily` starts its innermost moon at 1.12 × the Roche limit, which is 1.37 giant
radii, so almost nothing fits: 8 of 430 moon worlds in the first 1024 seeds keep a ring, and each
is a narrow band at the giant's shoulder, 1.11–1.27 radii. That is the honest answer for a giant
whose moons reach its Roche limit, and it comes out of the geometry rather than a rule, so a
family that ever starts further out will get its rings back. What the host giant does keep is the
rest of the face — tilt, banding, and a storm in 353 of those 430.

**Ice does not survive in the liquid-water belt.** A host giant stands where the world does, inside
the snow line, so `SampleRing` gives it a lower ring chance than its cold cousins (0.50 against the
shepherd's 0.72) and `SampleComposition` weights what is left toward rock and dust rather than the
bright ice a cold ring keeps.

**And the body a moon world orbits does not wander.** `Tomes.Wanderers` scans the companions for a
ringed body, so a moon world could previously only ever find the distant shepherd. It finds the
host first now — it is the innermost giant — which made the existing sentence wrong in a way worth
catching: a tidally locked moon sees its primary standing unmoving overhead, not wandering. The
ringed-body line is written both ways, and the roll that decides whether the copies disagree is
made in the same place either way.

**Downstream.** The viewer counts planets as `companions.length + (kind === 'Planet' ? 1 : 0)`,
which is now right for both kinds without touching it: a moon world's host is in the list, and the
world itself is a moon. The orbit map keeps the host out of the companion glyphs, since it is
already drawn as the parent of the moon system, and passes its appearance down so the rare ring is
drawn where the giant actually is. Seed 42's fingerprint moves, and the golden is regenerated here.

---

### The angle that was never measured against a horizon

`CelestialOrientation` exported two numbers for the sky's geometry and only ever knew one.
`PoleTiltFromGalacticPoleDeg` was `90 - |b|`, and `GalacticPlaneInclinationDeg` was `90 -` that,
which is `|b|` again: a second scalar that told a reader nothing the first had not. Worse, the
name was on the wrong quantity and the comment on neither. The inclination of one plane to
another is the angle between their normals, and the normals here are the two poles — so the
galactic plane's inclination to the celestial equator *is* the pole tilt, Earth's familiar 63°,
while the field called "plane inclination" was computing 27°. The comment attached to it claimed
something else again: the angle the band of light makes with the horizon for an observer on the
equator. There is no observer. There is no geographic latitude and no sidereal time. Nothing in
the engine can compute an angle to a horizon, and the one that named itself for one was off by
the complement and backwards besides — it said the band "wheels overhead" at 90°, which is the
case in which the band coincides with the celestial equator and does not move at all.

**One angle, documented as what it is.** The tilt keeps its name and its fold, and now says why
it folds: the angle is to whichever galactic pole is nearer, because which of the two the spin
axis points at is the sign of `PoleGalacticLatitudeRad` and does not belong in a magnitude. Two
tests hold the reading in place — one rebuilds the pole vector and takes the angle itself, the
other puts the galactic pole through `ToEquatorial` and checks it stands at the declination the
tilt implies, which is where the plane-against-equator reading actually lives.

**The viewer says it in words.** "Band 27° to the horizon" is gone from the night-sky overlay and
from both orientation lines. What a reader wanted from that number was what the band does over a
night, so that is what is written: the band holds its place, the night swings it across the sky,
or the night carries it pole to pole, keyed to the tilt. The sky texture stays in galactic
coordinates, as it always was, and no longer carries a mark implying it is a view from the ground.

**Schema 61.** The export drops `orientation.galacticPlaneInclinationDeg`. No fact leaves with it
— it was the complement of a field that stays — so it is declared in the viewer's
`CHANGED_NO_FACTS` rather than its version history, the way schema 57's dropped `indices` was.
Older exports still carry the field and are read without it. No formula changed and no history
moved, so seed 42's fingerprint stands.

---

---

## Notes for Phase 2

Three routes were listed here, in rough order of expected fit. **The first is built** —
see *Terrain raster interchange* above and *M9* for what it proved. The other two are
still open, and are now alternatives to a working route rather than to nothing:

1. ~~**Raster exports consumed via `ITerrainSampler`**~~ — built in M9. Any generator's
   heightmap and climate planes, via one conversion to PGM. It was indeed the pragmatic
   winner, and the pragmatism was mostly in not binding to a codebase.
2. **Custom pipeline on FastNoiseLite** — C#-native, MIT, no interop. Now worth
   considering mainly for worlds generated *in situ* rather than imported, since the
   raster route already covers import.
3. **WorldEngine-style plate tectonics + climate**, ported or adapted. Its output can
   reach the engine as rasters today, which is an argument for adapting rather than
   porting.

What `ITerrainSampler` needs from any of them: height in metres relative to sea
level (sea level is exactly 0 by contract — no backend defines its own datum),
temperature, rainfall, and an honest `TerrainCapabilities` declaration. Rivers are
*not* required; hydrology derives them. If a backend does supply real rivers, declare
`TerrainCapabilities.Rivers` and hydrology becomes the fallback rather than the only
path.

M9 relaxed one of these in practice: only height is genuinely required. Everything else
is modelled from elevation and latitude when absent, and left out of the declaration —
which is what makes "almost any generator" true rather than aspirational, since almost
none of them export six fields.

~~Phase 2 is also where site selection should grow teeth — river confluences, harbour
quality, mountain passes, defensibility from real slope.~~ Done in M10, three of the four:
confluences, harbour quality and passes all landed, and defensibility was cut on measurement
rather than deferred — see *M10: the ground decides*. It did belong in `SiteSelection`, and being
one function is what made it a single change rather than four.

~~What is left of Phase 2 is the piece that needs a file rather than a decision: driving a real
external generator through the raster route end to end.~~ Done, against WorldEngine — see
*The Phase 2 terrain trial* above. It found one implementation defect, the original lack of
depression filling, which was fixed after the trial. It also found four places where the
manifest remains too thin to describe somebody else's map.

## Notes for Phase 3

Primary candidate: **Algernon's Terrain Sampler Lib**
(<https://mods.vintagestory.at/algernonsterrainsampler>,
source <https://github.com/Algernon733/AlgernonsTerrainSampler>). Samples height
anywhere including ungenerated chunks, and as of v1.3.0 also rainfall, temperature,
geologic activity, forest density and shrub density — which maps closely onto
`TerrainSample`.

Constraints to design around, and how M1 already addresses them:

| Constraint | Handled by |
|---|---|
| ~1–2ms per sample; first sample in a fresh region slower | `TerrainAtlas` three-tier access, primed in bulk; asserted by sample-budget tests |
| Server-side, accessed by assembly reflection | Backend detail behind `ITerrainSampler`; engine has no VS reference |
| Tracks specific major game versions (terrain gen changes each update) | Pin the version; `configHash` records the inputs a world was built from |
| No rivers unless the Watersheds sampler is present | Hydrology derives rivers from elevation in every phase |
| Does not reflect terrain-modifying mods | `TerrainCapabilities` declares what is genuinely measured |

Two open questions for Phase 3:

- **Map raster cost.** ~60k samples is ≈90s in game. It is presentation-only and
  budgeted separately from the simulation for exactly this reason: lower the
  resolution, build it off-thread, or skip it and let the game render its own map.
- **Hydrology grid cost.** ~4,200 samples ≈6s. Acceptable as one-off worldgen, but it
  is the one place where the simulation's own sampling is not negligible, so it is the
  first dial to turn if worldgen time becomes a problem.

---

## Working notes

Generate a world (writes where the viewer reads it):

```bash
dotnet run --project src/HistoryEngine.Cli -- --seed 42 --years 300 --civs 8
```

Run the viewer:

```bash
npm run dev --prefix viewer
```

Build a world on terrain from elsewhere. `--emit-terrain` bakes the noise world out as a
raster set, which is both the round trip the tests use and the reference manifest to
compare a real generator's export against:

```bash
dotnet run --project src/HistoryEngine.Cli -- --seed 42 --emit-terrain build/terrain
dotnet run --project src/HistoryEngine.Cli -- --seed 42 --terrain build/terrain/terrain.json
```

Tests:

```bash
dotnet test
```

When the golden fingerprint test fails, it means the history for seed 42 changed. That
is not automatically a bug — deliberately altering a growth rate, a system order or a
scoring curve changes every history, and the golden must be regenerated:

```bash
dotnet run --project src/HistoryEngine.Cli -- --seed 42 --years 300 --civs 8 --size 4096 --raster 64 --fingerprint > src/HistoryEngine.Tests/Goldens/standard-seed42.sha256
```

If it changes when you did *not* intend to change simulation behaviour, that is the bug
the test exists to find.

## Craft requirements: a trade stands on the crafts it cannot run without — issue #253 (4 October 2026)

**A trade was free.** `SpecializationSystem` picked a town's trade from terrain and culture, and the
curves in `Specializations` then paid out whether or not anybody there could work it.
`Specializations.RequiredCrafts` now names the crafts each trade needs: mining needs smiths and
charcoal burners, trade needs coopers, a craft town needs weavers, and a garrison needs smiths.

**Held means supplied, not recorded.** A craft is held where `Crafts.Supports` says the place could
keep it: iron and fuel by ground or road, wood for the burner, timber and a road for the cooper.
Recorded guildsmen are too thin a sample to answer the question, since before the levy only 4 of
49 objects could name a maker. Reading the supply also means crafts are lost the way a place
actually lost them: when the road that fed the forge closed. They come back when it reopens.
The test for that cuts and restores a mine's routes.

**A drag, not a veto.** `Crafts.Shortfall` is the share of required crafts a place cannot hold.
`PopulationSystem.SupportFor` scales the trade's own two terms, `SiteCapacity` and
`ImportReliance`, by `1 − 0.40 × shortfall`. The land term is never touched, because the fields
feed a town whatever it is known for.

**Only crafts with no tier floor.** Every required craft is one a village may hold, so a
shortfall is never just a village being small. A port's shipwright and a market's wheelwright
both want a town, and asking them of a trade chosen at village tier would drag every port until
it had already grown without them.

**Empty lists, on purpose.** Farming feeds itself. Herding and fishing are still the rarest
trades after the #275 rebalance (23 and 48 of 859 settlements across the panel at 1000 years),
and a requirement would push them back toward the absence that issue was about. A shrine stands on its pilgrims.

**Founding parties carry crafts.** A party sent for ore (`SiteCharacter.Mine`) records the
crafts its purpose needs on the founding event (`data.crafts`, "smiths and colliers"). The
template reads "…was founded, with smiths and colliers among the settlers". Whether the place
can keep them is the supply's question every year after. Founding is a recorded fact here and
adds no separate failure chance; the drag does that work once the trade is chosen.

**Cost.** The supply gate walks a settlement's routes several times. The yearly pass surveys
them once into `RouteNeighbours`, indexed by dense settlement index; a test checks it answers
exactly what the route table does.

**Calibration.** This is a calibration change. Five-seed panel (2, 7, 11, 42, 99), standard
worlds, on top of #254 and #255, before → after:

| Trade, 1000y | settlements | survived | mean population |
|---|---|---|---|
| Trade | 80 → 80 | 67.5% → 75.0% | 3,748 → 2,993 |
| Military | 40 → 31 | 60.0% → 41.9% | 1,384 → 1,296 |
| Mining | 107 → 103 | 82.2% → 78.6% | 1,616 → 1,541 |
| Crafts | 34 → 41 | 73.5% → 82.9% | 3,098 → 3,298 |
| Farming | 377 → 369 | 45.6% → 43.9% | 2,012 → 2,038 |
| World population | | | 992,609 → 930,922 (−6.2%) |

At 300 years the world holds 492,173 → 476,436 people (−3.2%), and the mean trade town falls
from 3,663 to 2,908. The cooper is the trade town's whole list, so a market on treeless ground
loses two fifths of what its roads bring. Trade-town survival rose rather than fell; the
mechanism has not been isolated from the run-to-run divergence a changed history brings. The
garrison loses the most survival, and its only requirement is the smith. Both are reported, not
tuned: the penalty is one number, and moving it toward a target is a decision for the next pass
rather than this one.

`MortalityTests` was resampled: the four Poisoning witnesses lost theirs to the changed
histories, while a 60-seed sweep shows the rate unmoved (14 Poisoning deaths before and after).

The craft-only seed-42 fingerprint was `c38ccac25f9aa59d86a253f9bedf6afc4492d70b55aff355e78f86637f690f73`.
With the closing-season hardship fix, the seed-42 fingerprint is `62a8f2dfe262978f9fc847d1b4219698c954f6bc8292cdcc1b5a5f8c0b779e88`.


## Rerun eligibility — issue #195 (28 September 2026)

Schema 62 adds versioned generation eligibility to the export header. It records the
original initial civilization count and external terrain identity. A default `WorldConfig`
with only the form's five inputs replaced must equal the actual configuration before a
viewer rerun is offered. Custom configuration remains identified by `configHash` and is
explicitly refused; a hash does not restore it. Custom raster resolution is refused too.
Legacy exports require the original invocation. Filenames never supply missing settings.

The catalog and loaded-export helper share one eligibility check. Query inputs outside the
safe integer range remain invalid rather than falling back to another seed. The viewer
rejects unsafe numeric seeds before building a world, while C# continues exporting the
exact `ulong`. This chooses the issue's explicit-refusal option rather than adding a new
full-width-seed form and URL contract.

Validation used the composed workspace, including the existing celestial-orientation and
hardship branches. Seed 42, 300 years, eight civilizations, size 4096, raster 64 matched the
before-export exactly after removing the new recipe and restoring the old schema number.
A one-year, three-civilization export renamed to `renamed.json` reran through the live
endpoint to an identical export. Browser checks verified its form values and Continue
settings, disabled legacy/custom reruns, and the unsafe-import explanation.

The golden was already failing before this work: committed
`eb7f8fcae207ec3931f07692bef400ca0f1e41989b437e6a862d13696faf3c2a`, measured
`69d81f7a61a22ad8f6dac640da84c3594dd08e765eb899f6b6dd1bf71332c9af`.
The additive recipe changes the composed export fingerprint to
`f6baf10185311fc933572139582e1f72e9e391895eb010e19aa81ecc8441c408`.
The committed golden is deliberately left untouched: refreshing it here would also accept
unresolved baseline drift from outside this session. Reconcile that baseline before
refreshing the pin. The focused engine run passed 33 tests and failed only that pin.
Astro check also reports four errors in untouched biography/narration files; the production
viewer build, viewer tests, and strict documentation build pass.

## Narration: one fact per line, and the words a register would use (29 September 2026)

A 400-year world (seed 7, ten civilizations) was read end to end through the export's own
templates before anything was changed. Variety was not the first problem. The eight commonest
kinds were 73% of the chronicle and each had one wording, but the worst lines were wrong rather
than repetitive, and every one came from what the engine put into a template rather than from
the template.

**A pilgrimage was told three times.** "Undertook a pilgrimage to K", "travelled to K, on
pilgrimage to the Sanctuary", "completed a pilgrimage to K, after 0 years": one fact, the same
year, twelve thousand lines. The journey that opens or closes an undertaking now says so in its
own voice (`JourneyMade.pilgrimage`, `.tradeopen`, `.embassyclose`, …), and the undertaking
writes no line of its own for that leg. The arc, its steps and its outcome are all still on the
figure, so only the chronicle lines change. A vow made at a graveside still gets its own line, because it
happens years before the journey. The events of seed 7 fell from 43,392 to 35,526.

To say "and so kept the vow" honestly, the journey line must know the road's verdict before
the line is written, but the waylaying must still follow the journey in the chronicle.
`TravelSystem.Resolve` is split into `Roll`, which draws the hazard and records nothing, and
the resolution that records. Both use the same streams in the same order, so no draw moved. The
whole seed-7 world was diffed outside `events`, and only text differed: death details, undertaking
outcome strings, tome prose, and the event ids that the tomes and holy sites cite.

**Kind-specific voices, not "opened"/"closed".** A pilgrim keeps a vow, a merchant settles a
trade and an envoy concludes an embassy. A generic voice would have to repeat the errand's
name to say which, and repeating a name is what the "bound for Shche" fix already removed.

**Voices have numbered wordings.** `Kind.voice.1`, `Kind.voice.1.self`, chosen on the event
id by the same mix as `Kind.1`. Both `Narration.TemplateFor` and `narrate.ts` changed. The
grammar did not, so `SyntaxVersion` stays at 4: an older viewer reading a newer file takes a
voice's first wording, which is still the right sentence.

**Defects fixed at the source, not in the template:**

- *"after 0 years"* (1,752 lines). `Undertakings.Complete` now leaves out a zero span, as
  every other span in the chronicle already did.
- *"Governor of Ardagheraun at Ardagheraun"* (723). When an office's seat is the thing it is
  over, `Offices.Grant` adds the `seated` voice. The seat stays in its slot, because that is
  what indexes the grant on the town's page.
- *"died at the age of 41, of for the death of Drusius"*. An execution's detail is a
  reason, not a cause. It now goes under `reason` with the `executed` voice ("was put to death,
  for …"), and `Tomes` makes the same distinction.
- *Failure causes read as pasted fields.* The world line takes the figure page's "because"
  frame, and the strings were rewritten to fit it. "Death came first" carries no pronoun,
  because a data string cannot agree with a subject it cannot see.

**What a register would have written.** `Ailments` names an ordinary death by age bracket
(cradle fevers and croup; spotted fever and throat distemper; fluxes, quinsy and festering
wounds; palsies, dropsy and failing hearts), with ague on wet ground, the miner's cough by a
mine and gaol fever in a city. It is flavour on its own stream and decides nothing. Deaths also carry `aged`
("in infancy", "as a child of 6"); the bare number stays in `age`. Battles now name the loser
and the odds when the strengths are far apart. Promotions give a rounded head count
(`reckoned`: "some 4,000", with the exact figure left in `population`). Friendship steps choose
their verb from how the pair met and whether the actor holds office. Each of these picks its
words from a fork of its own.

**Tests.** `ChronicleProseTests` reads three seeds for each defect above and for the journey
fold, and checks that the commonest kinds are not all told the same way. `SkyClaimTests`
now allows one sky line in eighty rather than one in a hundred: the sky lines are unchanged,
but a fifth of the denominator is gone.

**Not fixed here.** `HardshipTests.SomeoneWinteringOverTakesNoConsequenceForBeingAtHome`
fails on the unmodified base (seed 7, fig:573) and is left for its own change. The golden
fingerprint was already stale on the base: committed `eb7f8fca…`, while the base produces
`92200a11…`. Following the entry above, it is not refreshed here. With this change, seed 42
produces `d3a13e8464a9962b1eaff2cf76c1a4dc681c97da5eb5d6934559b44737cf557a`.

## Bynames, local seasons, and a figure's own words (29 September 2026)

Follows the entry above. Three additions, all flavour: none of them feeds a decision, and
each chooses its words from a hash or a fork of its own.

**Epithets, earned at the grave.** `Epithets.Judge` reads a finished life and returns a
byname and the reason for it, or nothing. Schema 64 exports it as `figures[].epithet`, and an
`EpithetEarned` line (kind 352) follows the death: "Passed into memory as Ertashtu the
Victorious, for two wars won and none lost." Deeds come before temper. The first draft
named from temper alone ("the Wise, for learning"), which gave bynames to 131 of 192 dead
rulers in seed 7, most of them for things nobody could have seen. Temper now needs a deed behind it: piety needs a pilgrimage and
learning needs a sky reading or a scribe's career. That brought seed 7 to 109 of 192, and every
reason names something in the record. The viewer shows the byname beside the name only once
the page is read at or past the death year. A king in his twenties was not yet anybody's "the Old".

The byname is deliberately kept out of `name`. The role tests (`{as:victor}`) compare a
name written into data against the reader's name, and a byname appended after the fact would
make every line written before the death stop recognising its own subject.

**Seasons belong to the ground.** `Seasons.Name` reads the same latitude wave as
`Seasons.Warmth`. The first quarter is winter in the north and summer in the south. A winter
below the campaign floor is "the depth of winter", and a high latitude has "high summer". The
tropics get no season name, because wet and dry are a rainfall question this world does not
model, and saying nothing is better than borrowing a northern winter. Only lines written by
seasonal systems carry a season (battles, sieges, sacks, occupations, plague). Annual systems
stamp day 0, and naming a season for them would present the clock's default as a fact.

**A figure's own page varies too.** `.self` lines now take numbered wordings the way world
lines do (`Kind.1.self`), for moves, occupations, offices, ranks, marriages, crafts, journeys
and deaths.

**Found while checking the page in the browser.** An artifact made with no patron named its
owner as both the object and an `extra`, so the owner's page read "Had Reliquary of Kolophone
made at Kolophone.Came into Reliquary of Kolophone at Kolophone." Both role branches fired and
ran together with no space between them. `Treasures` now leaves the keeper out of `extra` whenever they are
already the object.

Seed 42 now produces `d307608e3686046faf32ceb30b93dbe52741378835754e0204d46c5a0f4028c9`. The
committed pin is still left alone, for the reason given in the entry above.

## Drowned worlds: lower the sea, or refuse the world — issue #350 (6 December 2026)

Seed 2710258877 came out all ocean at every size the generator form offers. The run then
simulated every year of an empty planet, exited 0, and the viewer presented it as ready. This
was not a rare seed. The continent field's wavelength (`ContinentScale`, 6000) is wider than a
standard 4096-unit world, so a whole world can sit inside one trough. Over seeds 1–300 at 4096
units, 5% of worlds were entirely water and 7% had no habitable region (15% and 17% with the
east–west seam).

**Lower the sea, only for a drowned world.** `ProceduralTerrainSampler` measures its own
continent noise on a 64×64 grid when it is built. This reads noise, not terrain samples, so no
budget moves. When under 1% of the world stands above water, the sea level becomes the value
that leaves 25% above it. Otherwise it is exactly `0.0`, so every other world keeps its terrain
bit for bit and the golden is unchanged. The choice is a pure function of seed, bounds and
settings, so it needs no place in the config hash.

Retuning the field would have fixed the terrain properly, but it would have changed every
seed's world. A floor on land fraction only changes worlds that were already broken. Over
8,000 worlds (seeds 1–2000, 1024 and 4096 units, with and without the seam), 2,124 fell under
it. Of those, 2,106 had no habitable region at all, and 2,090 have one once the sea is lowered.
Two (seed 1808 bounded and seed 1946 periodic, both at 4096) had two habitable regions and trade
them for a continent. The lowest world above the floor that could seat anybody stood at 1.03%.
Small worlds are where this matters most: at 1024 units, 41% of seeds were drowned. Seeds 2, 11,
13, 17, 21 and 123 at 1024 units or below are among them, and so is seed 11 at the 256- and
512-unit sizes the raster round-trip tests use. Those tests had been round-tripping an all-ocean
map without noticing.

**Refuse what still cannot hold anybody.** `WorldBuilder` now throws
`UninhabitableWorldException` in two cases: when no region is land, which a raster set drawn all
ocean can still produce, and when civilizations were asked for but no region is habitable enough
to seat one. A partial shortfall is still reported by the CLI as before. Only "none at all" is
refused. The message names the seed or the terrain source and what to change. The CLI prints it
as `error: …` and exits 1, and the viewer's generator now shows that sentence rather than the
exit code. In the panel, 0.7% of bounded and 2% of periodic 4096-unit worlds reach this error;
before, they reached an empty history.

The CLI's terrain summary says `sea level  lowered — …` for a recovered world, so a reader
comparing it with its neighbours knows why it has land that its seed did not raise.

## The goldsmith: gold is worked where somebody brought the craft — issue #256 (6 December 2026)

The goldsmith was a wealth gate and nothing else. Any capital, city, or town on two trade
routes kept goldsmiths from its first year, whatever realm it was in and however far from any
other workshop. On the five-seed panel at 1000 years that gave 162 jewels, four of them
unattributed, and 37 regalia. Gold was worked everywhere at once, which is the opposite of the
history #251 asks for. This is the first slice of #251, with the goldsmith as its only learned
craft.

**Two gates.** `Crafts.GroundAllows` is the old question: the ground and the market. The new
gate is the knowing, held by settlements as `PracticeHolding`s. `Crafts.Supports` asks both. So
a wealthy town that has never worked gold raises no goldsmith, levies none, and names none on
its work. `Crafts.Weight` stays the single gate, and every caller that asked `Supports` inherits
the new rule without a change. The one exception is a wanderer choosing where to go
(`TravelSystem`). It asks `GroundAllows`, since a journeyman carrying the craft is exactly who
should walk into a town without it.

**Roots.** Half of the founding capitals hold it from the start (`FoundingShare`). Each draws on
its own fork keyed by the town, so no worldgen stream moves. Two roots with nothing between
them are what independent origin means (#210), and they need no rule to detect.

**Transmission.** The craft arrives in two ways, each dated and written to the chronicle as
`PracticeArrived`.

- *Carried.* A journeyman or master goldsmith in the record comes to live in a town that could
  keep a workshop but doesn't know the craft. The arrival names them and the town they came
  from. This rides on every path a recorded person already moves by: a wanderer (#250), a
  marriage, a posting, a household.
- *Followed a route.* For each trade route out of a town that keeps a company of goldsmiths,
  there is a 2% chance a year (`SpreadChance`) that one of them sets up at the other end. It
  takes at most one per town a year, and never from a holding that arrived that same year. The
  arrival names the town it came from and no person.

Carrying alone barely moved the craft: 22 roots and 11 arrivals in a thousand years across the
panel, and seed 99 lost it everywhere by year 500. The recorded goldsmiths are a handful, and a
craft that could only travel with one of them did not travel.

**Why the route arrival names nobody.** The first version raised the company's journeyman
through `Levies.Raise` and moved them, so that every arrival had a named carrier. That broke the
levy's two stated rules. A levy answers an object being made, and the levy costs under 1% of a
world's recorded people. Seed 7 reached 2.53% at 300 years, and the panel's recorded goldsmiths
rose from 314 to 839 — a second birth rate wearing a trade. The company is in the population,
not in the record, which is the same reason a town does not lose the craft when its last
*recorded* goldsmith dies. So nobody in the record made the journey, and nobody is named.

**Loss.** A holding is lost in three ways, each dated and recorded as `PracticeLost` with its
cause:

- when the town is abandoned;
- when a sack takes at least a third of it (`SackShare`);
- when it spends a generation without the market to keep a workshop (`DeclineYears`, 30).

The holding stays on the settlement with its loss, so a town that lost the craft is never read
as one that never had it.

**Regalia.** A crown commissions regalia only when some town of the realm can make it
(`Practices.RealmCanMake`). If the seat has no master, the crown sends for one from another of
its towns, or raises one there through the levy, since that is an object being made. The patron
and the maker stay apart. Jewels are made only where gold is worked. Elsewhere the mining,
crafts and trade arms fall back to weapons or tomes.

**Measured** on seeds 2, 7, 11, 42 and 99 at 1000 years:

| Seed | Roots | Carried | Followed a route | Held at year 1000 |
| ---: | ---: | ---: | ---: | ---: |
| 2 | 6 | 2 | 6 | 5 |
| 7 | 2 | 5 | 257 | 152 |
| 11 | 5 | 0 | 22 | 13 |
| 42 | 3 | 0 | 61 | 29 |
| 99 | 6 | 2 | 248 | 114 |

Holdings were lost 312 times: 187 to abandonment, 70 to decline and 55 to a sack. Every one of
the 143 jewels and 36 regalia was made by a named master goldsmith, and one of the regalia by a
master sent for from elsewhere in the realm. Recorded goldsmiths number 299, against 314 before
the gate. Seed 2 is the quiet case: six roots, little trade between them, and the craft stays
where it started. Seed 7 is the loud one: two roots and most of the continent by the end.

**A hardship found while testing this.** The goldsmith panel turned up events out of order in
the chronicle, on seeds 11 and 99 before this change. A sack late in the year is resolved off
the docket at the next year's first step, stamped at its own day. Its hardship episode, though,
waited for the next closing pass, so the wound landed after events from the year that followed.
`Hardships.Record` now resolves an episode at once when its year has already closed
(`WorldState.HardshipsClosedThrough`). That fix is committed on its own and moves seed 42 to
`3ca3ee42c811b7b096d2964869bce18f314c6ac16f9b5a132129be1111c05f3b`.

With the goldsmith on top, seed 42 produces
`d05107def55103d12e5179412ecce7fe30d189341d4bf61a63f7d5169e942551`, and the pin moves to it.
Two seed-bound tests moved with the history:

- The rare-event panel was resampled a tenth time. Secession occurs in 20 of 960 seeds (2.08%),
  and its tail in `UnrestTests` moves from 91, 145, 189 and 215 to 91, 145, 158 and 175.
- The delayed-departure fixture in `TravelTests` left seed 99, where the case no longer occurs.
  It is about one world in forty, and it is now seed 65's Derball, wounded in 385.

## The charcoal burner: fire trades stand on fuel — issue #265 (6 December 2026)

Metal was one flag: ore under the town or on a road, and timber under it or on a road. A town
whose charcoal came by cart paid nothing for it. Worse, it came out ahead. A wooded ore town also
supports carpenters, colliers, coopers and potters, and a craft's share of a town is its weight
over the weights of every craft the town supports, so the forest town's smiths were diluted and
the carting town's were not. On the five-seed panel at 1000 years, ore towns whose only wood was
on a road kept 11–12.5 smiths per thousand people against 6–7 in ore towns with their own woods.
The issue's acceptance asks for the opposite.

**Fuel is its own input.** `Crafts.Supply` now carries `Ore` and `Fuel` (`None`, `Carried`,
`Local`) in place of the one flag, and `Metal` is read off both. Local means woods under the
town; carried means woods in a town a trade route reaches. The colliers stay the woods' own
trade, as before.

**Carted fuel is a smaller furnace.** Every trade that burns charcoal — the smith, the armourer,
the potter and the glassblower — takes its full weight on local fuel, `CarriedFuel` (0.35) of it
on carted fuel, and none without. 0.35 is the value that puts carted-fuel ore towns clearly
below wooded ones on every panel seed, without taking the forge out of them. Fuel was decided
where furnaces stood: a smelter moved to the woods sooner than the woods moved to it.

**Measured.** At 300 years, pooled over the panel and grouped by `Fuel` as the engine computes
it, ore towns on local fuel keep 6.34 smiths per thousand (158 towns), on carted fuel 5.00 (22
towns), and with no fuel none (22 towns). 61 charcoal burners were bound, every one in wooded
country. At 1000 years, grouped by the probe's cruder test (an ore town with woods on a road and
none of its own):

| Seed | Own woods, before | Carted, before | Own woods, after | Carted, after |
| ---: | ---: | ---: | ---: | ---: |
| 7 | 6.72 | 11.57 | 6.69 | 4.26 |
| 11 | 6.11 | 12.55 | 6.47 | 4.65 |
| 42 | 7.03 | 11.89 | 7.00 | 4.61 |
| 99 | 6.49 | 11.09 | 6.20 | 4.24 |

Seed 2 has no ore town. World population moves from 902,520 to 894,166 (−0.9%).

Not done here: the issue's model has colliers living apart from the towns they supply. That is
not in its acceptance and is left to a later slice.

## The glassblower: the second learned craft — issue #266 (6 December 2026)

The glassblower was a timber-and-wealth gate, and like the goldsmith before #256 it was worked
everywhere the ground allowed from the first year. It is now the second learned craft, on the
practice machinery #256 built.

**Material and knowing.** The glasshouse needs sand (a coast, a river, or desert), fuel
(`Fuel` is not `None`), and a town of wealth, and those are `Crafts.GroundAllows`. It also needs
the knowing, as a `PracticeHolding`, and `Crafts.Supports` asks both. `Crafts.MaterialAt` asks
whether a founding capital could hold it at all.

**Roots and spread.** A quarter of founding capitals with sand and fuel hold it from the start
(`GlassFoundingShare`), each on its own fork keyed by the town and the craft, so the goldsmith's
roots do not move. Spread along a route is `GlassSpreadChance`, 0.2% a year per route, a tenth of
the goldsmith's. Glasshouses kept their recipes closer than any trade. Carry by a recorded
glassblower who moves is the goldsmith's rule unchanged.

**The realm's first and last.** A practice arrival or loss now carries the town's realm in
`extra` when the town is the first of its realm to hold the craft, or the last to lose it. The
event then stands on the realm's page as well as the town's, and the narration adds "the first
town of {realm} to know it" or "the last town of {realm} to hold it". This holds for gold as
well as glass. A town that changes realm takes its holding along without an arrival, so a
realm that gains the craft by conquest has no first-holder event; the conquest is the record.

**Calibration.** At a quarter of the goldsmith's spread chance (0.5%), glass at year 1000 was
held in 68 of 201 towns on seed 7, 41 on seed 99, and was still climbing at the end on most
seeds. Nearly every holding came by route, not by a glassblower moving (4 carried across the
panel), so the route chance is the lever. At 0.2%, at 1000 years:

| Seed | Glass roots | Glass held at end | Glass peak | Gold held at end | Living towns |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 2 | 2 | 3 | 5 | 16 |
| 7 | 1 | 13 | 13 | 152 | 225 |
| 11 | 2 | 5 | 8 | 9 | 54 |
| 42 | 3 | 9 | 12 | 27 | 62 |
| 99 | 2 | 6 | 7 | 108 | 151 |

At 300 years the panel's widest decades sum to 21 glass holdings against 262 living towns
(8.0%), and gold's to 106. `GlassblowerTests` holds glass below 15% of the panel's towns and
below gold on every seed; a single small world can swing higher (seed 42 at 300 years holds
glass in 7 of 28 towns, three of them from its founding), which is why the share is read on the
panel.

Seed 42 produces `11ef21094eadefe97f7e0f5be513987f8304258c09a97f753d83b2bed4540281` with both
changes, and the pin moves to it. Two seed-bound tests moved with the history:

- The mortality panel lost its Poisoning witnesses (6, 11 and 27). A 60-seed sweep found the
  rate unmoved: 21 Poisonings in 15 seeds before, 19 in 16 after, exceptional deaths 12.4% both
  times. The panel is now 5, 12, 13, 14 and 33.
- The delayed-departure fixture left seed 65. One world in 120 scanned carries the case now:
  seed 53's fig:1299, wounded in 206 and kept home in 207.

The rare-event panel in `UnrestTests` still holds and was not resampled.

## The smith is not the commonest craft, and that is recorded rather than tuned — issue #254 (6 December 2026)

The smith shipped in 8e4fff0f with every acceptance line met but one: "the smith should be the
most common craft in the world." A census on main at 8c44dfea (`TestWorlds.Long`, 1000 years,
seeds 2, 7, 11, 42, 99, 508 living settlements) says it is not, on any reading:

| Measure | Smith | Rank | Leader |
| --- | ---: | ---: | --- |
| Settlements where `Crafts.Supports` holds | 391 | 5th | weaver 482 |
| Villages | 87 of 122 | 6th | weaver 122 |
| Company (`Crafts.Practitioners`) | 5,234 | 3rd | weaver 6,242 |

The ore gate binds. Iron on the town's own ground or one route away leaves the smith out of a
third of seed 99's towns and out of all of seed 2's. The smith has the top weight, so it is
large where it stands; it just stands in fewer places than cloth, stone and timber. Meeting the
line would mean widening the ore gate or re-weighting the weaver and the mason. That is a
calibration of the whole craft table, not a fix to the smith, and it is left to its own issue.
#254 is closed with this departure.

## The shipwright: the third learned craft, and the hulls a coast trades on — issue #259 (6 December 2026)

Every sea route in every world was sailed in hulls nobody built. The shipwright was a ground
gate (sheltered water, local timber, a town) and nothing read it.

**Three gates.** `Crafts.Weight` now asks for sheltered water (`Shelter`), timber within reach
(`Supply.TimberInReach`), a town, and the knowing (`Supply.Shipwork`). Timber within reach is
the reading `Fuel` already makes: wooded country under the town or one route away. Frames were
cut where the oaks stood and floated to the slip, and asking for local timber as well as a
harbour made the gate narrower than the history. `Crafts.MaterialAt` asks a founding seat for
shelter and its own woods, since there are no roads at worldgen.

**Roots and spread.** Half of the founding capitals with that ground hold it from the start
(`ShipFoundingShare`), on the per-craft fork the glassblower introduced, so the gold and glass
roots do not move. Spread is `ShipSpreadChance`, 1% a year per route, between the goldsmith's 2%
and glass's 0.2%. A yard's knowledge was held close, but it travelled on the hulls it built. The
receiving town must itself have the ground, so in practice the spread runs port to port. Carry by a
recorded shipwright and loss by abandonment, sack or decline are the goldsmith's rules unchanged.

**Hulls are the realm's.** `TradeRouteSystem` reads, once a year before measuring any route, which
realms have a town where `Crafts.Supports(…, Shipwright)` holds. A route's sea access counts only
if a realm at either end has a yard; otherwise a coast carries what its river would. A ship that
calls at a quay need not have been built by the quay's crown, which is why either end will do. River
boats are anybody's and are not asked about. This is a drag in the sense of #253, not a veto. The
water term is 0.09 of a route's worth, so a route loses at most that. Because the yards are read
every year, a yard lost in one year is gone from the next year's traffic.
`ShipwrightTests.LosingTheYardsCostsTheCoastsTheirTrafficTheNextYear` closes every yard on the
panel and watches 18 routes fall while 152 stay as they were: inland, river, or between realms
that had no yard to lose.

This is a coupling on traffic rather than an entry in `Specializations.RequiredCrafts`. The #253
entry above keeps tier-floored crafts out of that list, since a port's shipwright asked of a trade
chosen at village tier would drag every port until it had grown without one. Traffic already
feeds `ImportReliance`, so a port without hulls is poorer by the same road.

**Measured** on the five-seed panel. On main, without the practice gate, `Supports` is the
ground gate:

| Seed, 1000y | Roots | Followed | Carried | Held at end | Peak | Lost | Realms with a yard (main → this) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0/3 → 0/2 |
| 7 | 0 | 0 | 0 | 0 | 0 | 0 | 2/7 → 0/7 |
| 11 | 1 | 0 | 0 | 0 | 1 | 1 | 2/5 → 0/4 |
| 42 | 2 | 6 | 0 | 2 | 5 | 6 | 3/6 → 1/7 |
| 99 | 1 | 7 | 1 | 4 | 5 | 5 | 2/8 → 2/8 |

The 12 losses were 10 abandonments, 1 sack and 1 decline. Panel totals, main → this:

| | 300 years | 1000 years |
| --- | --- | --- |
| World population | 495,106 → 513,355 | 936,013 → 923,148 (−1.4%) |
| Coastal routes | 36 → 40 | 53 → 49 |
| Mean coastal traffic | 0.623 → 0.595 | 0.658 → 0.645 |

The 300-year population rise is run-to-run divergence, not the mechanism: seed 42's history
moved enough to leave 44 towns standing where main had 28. The coastal traffic falls at both
lengths, which is the mechanism.

**Seeds 2 and 7 never build a hull.** Neither world founds a capital on sheltered water with its own woods,
and a learned craft starts only at founding capitals, so a seed-7 world of 206 towns trades by sea at river
rates for a thousand years. That is the model the goldsmith set (#210 keeps independent
invention after the founding out of scope), and it is the shipwright's strongest effect. It is
recorded here because it is the first learned craft whose absence a whole world feels.

Seed 42 produces `f8162a33f8fb1ddaa437bdd4a8b7ef04add18d396cee2f474efb8c6f8060bf32`, and the pin
moves to it. Four seed-bound tests moved with the history:

- Conquest left the panel. Seed 42 was the only panel world with a realm conquered out of
  existence, and it has none now. A 59-seed sweep of standard worlds (seed 31 is refused as
  uninhabitable) finds the rate unmoved: 25 worlds with a conquest before and after, 41 conquests
  before and 38 after. `WarTests.ARealmCanBeConqueredOutOfExistence` and
  `TerritoryTests.NoLandIsHeldByARealmThatHasEnded` add seed 18, which has three realms conquered
  both before and after.
- The delayed-departure fixture left seed 53. Three worlds in 160 scanned carry the case now. The
  fixture is seed 11's fig:714, wounded in 151 and kept home in 152.
- `SpecializationTests.EveryCoastGetsAFisherAndEveryDryCountryGetsAHerder` armed its dry-ground
  branch on seed 7 again. The one dry settlement is a garrison village founded in 946 on a
  `Strategic` site. That ground was chosen by the realm, as a mine camp's is, so the opportunity
  count now leaves it out alongside mine camps. Seed 7 records no Pastoral settlement anywhere, on
  main or here.

## A harbour city may raise a yard of its own — issue #259, follow-up (7 December 2026)

The shipwright entry above records seeds 2 and 7 never building a hull, because a learned craft
started only at founding capitals. That was too narrow for this craft. A great harbour's
boatwrights are where seagoing hulls were worked out, and a world whose first seats stood inland
still grows harbour cities.

**The rule.** Each year, an active `City` with the shipwright's ground (sheltered water, timber
within reach, a market) that holds no shipwrights comes to the craft on its own with chance
`Practices.ShipArisingChance`, 0.2%. The holding's origin is the new `PracticeOrigin.Arose`. It
names no carrier and no town it came from, and the chronicle reads "came to … among its own
boatwrights". It is asked after spread and carry, so a city reached by road or by a person in the
same year is not also said to have found it. It runs on its own fork keyed on the city and the
year, so no other stream moves.

This is the first origin after the founding, and #210's independent invention as that issue
describes it: a second root of the same craft, with nothing linking it to the first. It applies
only to the shipwright. Gold and glass keep founding roots only, because their scarcity is the
point of those crafts.

The rate is low on purpose. A harbour city on a route to an existing yard should usually get the
craft from that yard's journeymen first, at 1% a year per route, well before it works the craft out
alone.

**Measured** on the five-seed panel at 1,000 years, before → after:

| Seed | Arose (year) | Realms with a yard | Peak towns holding |
| ---: | --- | --- | ---: |
| 2 | — | 0/2 → 0/2 | 0 → 0 |
| 7 | 171, 421 | 0/7 → 1/7 | 0 → 4 |
| 11 | — | 0/4 → 0/4 | 1 → 1 |
| 42 | — | 1/7 → 1/7 | 5 → 5 |
| 99 | 897 | 2/8 → 2/8 | 5 → 5 |

Seed 7's first yard, Inchcleran in 171, passed the craft down two routes. Three of its yards were
later abandoned, and one still holds at the end. Seed 2 has no living town with the shipwright's
ground at the end of either run, so no rule about who may start a yard reaches it. Seeds 11 and 42 do
not move, and the seed-42 fingerprint is unchanged. Panel population at 1,000 years is 923,148 →
927,814.

## The sailor: voyages along the passages hulls sail, and a death only the sea gives — issue #260 (7 December 2026)

Sailors were a craft with a gate: a coast and any route at all. Nobody in the record ever went to
sea. Across the five-seed panel at 1,000 years, 298 figures took the trade, and none of their 744
journeys was a voyage.

**Bound only where a passage is sailed.** `Seagoing` now asks for a live coastal route out of the
town on which somebody's hulls sail (`TradeRoutes.Sailed`). The trade system sets
`TradeRoute.Hulled` every year it measures a route, from the same reading of the yards that
decides the route's sea term (#259). A port whose passages close, or whose realm and partners lose
their yards, binds no new sailors. Sailors already bound keep the trade, since a craft is not
unlearned, but have nowhere to sail. This ties sailors to the yards on purpose: a coast without
hulls is a beach.

**Voyages.** A sailor of any grade with a sailed passage goes to sea in 65% of years
(`SailChance`), as `JourneyKind.Voyage`, along one passage from his home port and back. The
voyage carries a one-leg itinerary on that route, not the cheapest path over the network, so the
ship sails the passage it was loaded for and any mishap falls on the water. It opens no
undertaking: the ship goes where its cargo goes. A sailor paid off abroad stays at a small
rate. The chronicle reads "shipped out for … along the … route".

**Loss at sea.** `DeathCause.LostAtSea` is any journey whose mishap fell on water and killed,
whether the traveller was a merchant or a sailor. Before this such a death was `Accident` with the
wreck in its detail. `VoyageHazard` is 0.012, below the merchant's base, because the distance toll
and the passage's ground sit on top of it and a sailor sails most years. At the merchant's 0.016
the first measurement lost 3.9% of voyages and two sailors in five.

**Grades.** The sea keeps its own ladder in the chronicle and the viewer: ship's boy, mariner,
master mariner.

**Measured** on the five-seed panel at 1,000 years, before → after:

| Seed | Sailors | Voyages | Lost at sea |
| ---: | ---: | ---: | ---: |
| 2 | 83 → 0 | 0 → 0 | — |
| 7 | 14 → 4 | 0 → 24 | 1 |
| 11 | 93 → 25 | 0 → 382 | 6 |
| 42 | 82 → 15 | 0 → 183 | 3 |
| 99 | 26 → 10 | 0 → 52 | 0 |

The stated rate: 10 voyages in 641 lost, 1.6%. About one sailor in five dies at sea. Their mean
age at death is 41, against 51 when nobody sailed. Lost voyages are 10 of 46,800 deaths (0.02%),
and the mean age at death of every figure moves 42.78 → 42.91, which is within the run-to-run
divergence. Mortality is not distorted. `LostAtSea` as a whole is larger, 136 of 7,102 deaths at
300 years (1.9%), because it also names the merchants drowned on coastal legs. Those deaths are
not new: they were filed as `Accident` before.

**The strongest effect is the gate, not the voyage.** Sailors fall from 298 to 54. Seed 2 never
builds a yard and keeps no sailors at all, where it kept 83 when any route would do. Seed 7 binds
its first sailors only after Inchcleran's yard arises. That is the coupling to #259 working as
chosen, and it is recorded here because it removes a trade from a whole world.

Seed 42 produces `aadd0b7f07152f568015efc76f04a588c29f87a68675ac9939becc37fe80ae3e`, and the pin
moves to it. Three existing tests moved:

- `LifeStoryTests.EveryJourneyIsAStepInAnUndertakingWithACausalEnding` leaves voyages out of the
  journeys that must open an undertaking, as it already left out wanderings and marches.
- `TravelTests.SomeJourneysEndBadly` accepts `LostAtSea` beside `Accident` for a journey lost.
- The delayed-departure fixture left seed 11. A 160-world scan finds three worlds with the case,
  the same rate as before, and the fixture is seed 50's fig:2394, wounded in 315 and kept home in
  316.

Schema 67 adds `JourneyKind.Voyage` and `DeathCause.LostAtSea`. The viewer labels both, adds the
missing `Duel` death label beside them, and names a sailor's grades.

## The weaver: a cloth town makes the garments its looms are known for — issue #261 (7 December 2026)

`ArtifactKind.Clothing` had a maker and no producer. `Makers.CraftsFor` named the weaver,
`Specializations.RequiredCrafts` already called a craft town a cloth town, and nothing in
`ArtifactSystem.Choose` ever asked for a garment. On the five-seed panel at 1000 years that was
0 garments out of 1,087 objects.

**The gate was already there.** `Crafts.Supply.Wool` is the hinterland the issue asks for: a
herding neighbour one route away, farming country wet enough for sheep, grassland, or flax on wet
river ground. `WeaverTests.WoolIsTheLoomsGate` pins it, and pins the craft town's requirement on
the weaver.

**Only the craft town makes garments.** A craft town that can keep a loom splits what used to be
its book's share between a garment and a book, on the same `jewelOverTome` dial the jewel uses.
So a learned realm still leans to writing. The jewel's draw comes first and is untouched, so a
craft town makes the same gold work it did. No other kind of town draws anything new, and the
seed-42 golden at 300 years is unchanged (`aadd0b7f…`): nothing in that world that commissions
an object is a craft town with a loom.

**The herding town does not, and that was measured rather than chosen.** The first version also
gave pastoral towns a 45% share of cloth. The baseline census found no living pastoral
settlement of a town's size on any panel seed at 1000 years, and nothing below a town
commissions anything. The branch could never fire, so it came out. A herding town's wool reaches
the record through the craft town's supply, by road.

**Losing the hinterland takes effect the same year.** The issue asks for a stated number of
years, and it is none. Nothing stores the gate. It is read when someone is apprenticed, when the
levy raises a craftsman, and when a town chooses what to make, and `TradeRouteSystem` closes a
road the year either end is abandoned or a war closes the way. So a town whose wool came down
one road loses its weavers, its levy for them and its garments the year that road closes. For a
craft town, `Crafts.Shortfall` goes to 1 that same year. Recorded weavers keep their trade for
life, as every craft does, so the last of them is gone within a working lifetime.
`WeaverTests.LosingTheWoolHinterlandEndsTheLoomAtOnce` closes every road to a herding town and
reads the gate again. At 300 years the panel has one town that stood on such a road and five
with wool of their own.

**Names.** The nouns were the kind's own words ("the Clothing of …"). They are now Mantle, Robe,
Cloak and Vestment, and the chronicle's label is "a garment". The viewer gains `Clothing` in
`ArtifactKind` with the label "Garment". The export schema is unchanged, because the enum value
has existed since the kind was declared.

**Measured** on seeds 2, 7, 11, 42 and 99 at 1000 years, before → after:

| Seed | Garments | Craft towns with a loom | Books | Objects other than books |
| ---: | ---: | ---: | ---: | ---: |
| 2 | 0 → 0 | 0 → 0 | 43 → 43 | 13 → 13 |
| 7 | 0 → 25 | 21 → 21 | 202 → 204 | 196 → 211 |
| 11 | 0 → 0 | 0 → 0 | 73 → 73 | 26 → 26 |
| 42 | 0 → 7 | 6 → 7 | 136 → 132 | 103 → 102 |
| 99 | 0 → 10 | 8 → 10 | 179 → 222 | 116 → 132 |

All 42 garments name a weaver. Seeds 2 and 11 have no craft town that can keep a loom, and every
column the census reads is unchanged. In the other three, history diverges after the first garment, so book counts
move both ways and are not a like-for-like comparison. Recorded weavers go from 891 to 962.

**One interaction with the levy, kept.** Unattributed jewels go from 0 to 3. Two are in a
seed-7 mining town that never made cloth; they belong to the diverged history. The third is the
case this change makes possible. Radogostron (seed 99) is a craft town of 1,584 people, which
the levy allows one raised craftsman (`Levies.PeoplePerLevy`, 900). It had already made a
garment, whose weaver the levy raised, so the jewel it made in 847 most likely found that one
place taken, and went out without a goldsmith's name. That is the levy's ceiling working as
written, so it stands. A town that keeps a recorded goldsmith still uses him first.

**Two seed-bound tests moved.** The delayed-departure fixture in `TravelTests` left seed 50,
where the case no longer occurs. A 160-world scan finds it in two worlds, against three before,
and the fixture is now seed 113's fig:2503, wounded in 354 and kept home in 355.

`ColonisationTests.AMercantileCrownWorksMoreOre` fails and is left failing. It compares the
median mercantile value of grown realms (8+ settlements) holding two or more mines against those
holding fewer, over seeds 1–24, and asserts only that the order holds:

| Engine | Seeds 1–24 | Seeds 1–48 |
| --- | --- | --- |
| before | 0.518 (n=59) vs 0.510 (n=46) | 0.556 (n=115) vs 0.512 (n=96) |
| after | 0.498 (n=59) vs 0.535 (n=47) | 0.529 (n=120) vs 0.522 (n=92) |

The test's remarks quote 0.601 against 0.471, but before this change the gap was already under
a hundredth. Garments only perturb who lives in a few worlds, and that was enough to tip the
order. Widening the panel to 48 seeds would pass by 0.007, so it would not show that the crown's
appetite still reaches the decision. Whether it does is left as an open question rather than
answered by a wider panel.

## The salter: salt where the ground allows, a catch that needs it, and a reason for a route — issue #272 (7 December 2026)

The salter already existed as a craft with a `SaltGround` gate. Nothing in the world needed salt,
and the `Fishing` town's catch kept forever. This pass makes three changes.

**The gate, corrected.** The pan half of the gate read `Region.Temperature` as if it were a share
("above 0.6"). That field is in degrees, so the gate put salt pans on any dry coast a degree above
freezing. Seed 2, a cold island world whose median town sits at 0.2 °C, had a pan. The gate now
asks for a coast above `PanWarmth`, 12 °C, with rainfall under 0.40. Twelve degrees is about the
coolest coast whose summers worked a pan: the Atlantic salt marshes ran at about that, the
Mediterranean's at fifteen and more. The brine-spring half (geology above 0.55, rainfall under
0.35) is unchanged. The gate moved into `Crafts.HasSaltGround(Region)` so the route system can
read it too. At 300 years, pan towns across the panel went from 23 to 13. Seeds 2, 7 and 99 have
no settled salt ground at all. Seeds 7 and 99 hold about a hundred dry brine regions each, but
nobody lives on them.

**A catch needs salt reaching it, per #253.** `Specializations.RequiredCrafts(Fishing)` is now
`{ Salter }`. A salter can be bound only on salt ground. The fishing trade, though, does not need a
salter in the town. It needs salt. So `Crafts.Shortfall` asks `Crafts.Serves(craft, supply)`,
which for the salter is the new `Supply.SaltReaches`: the town's own pans or springs, or a salt
town one route away. Every other craft is served, as before, only where the town could keep it.
The field is the last one in `Supply` and defaults to false. The result is the #253 drag (40% of
what the catch earns, the land untouched), not a veto. Fishing is chosen exactly as before. The
`RequiredCrafts` remark that kept fishing's list empty, to protect its rarity, now records the
exception and the count: 26 fishing towns at 300 years with the requirement, against 24 without.

**Salt is a reason for a route.** `TradeRouteSystem.Strength` gains a ninth term, on top of the
eight that already sum to one: `Salt(a, b) × 0.08`. `Salt` is zero unless exactly one end stands
on salt ground. It is 1.0 when the end without salt is a fishing town, because its trade stands on
salt, and 0.5 for any other buyer. The term reads the ground rather than the recorded salters,
because the ground is what the road was for. No other pair is rescored: the test checks that every
pair without salt scores identically with and without the term.

**Measured: the term on its own, on the same worlds.** On each panel world at 300 years, every pair
of living towns with trade capacity was scored with the term and without it (`saltWeight: 0`).
The worlds were the same, so the history cannot diverge:

| Seed | Salt pairs | Worth a route, without → with | To a fishing town, without → with |
| ---: | ---: | ---: | ---: |
| 2 | 0 | — | — |
| 7 | 0 | — | — |
| 11 | 119 | 41 → 67 | 20 → 41 |
| 42 | 124 | 20 → 26 | 3 → 3 |
| 99 | 0 | — | — |
| panel | | **61 → 93** | **23 → 44** |

Weights of 0.04 and 0.12 gave 55 and 70 on seed 11, and 23 and 28 on seed 42. The response to
0.08 is about two thirds of the way to saturation, which is why 0.08 was chosen.

**Measured: through the history.** Five-seed panel at 300 years. *Before* is main. *Gate* is the
corrected gate alone. *After* is the whole change. "Fish salt" is the fishing towns with salt of
their own / by one route / with none.

| Seed | Population before → gate → after | Salt towns | Fishing towns (pop) before → after | Fish salt after | Routes ever touching salt, before → after | Live routes touching salt |
| ---: | --- | ---: | --- | --- | --- | --- |
| 2 | 24,679 → 24,679 → 13,500 | 1 → 0 | 6 (15,350) → 6 (10,402) | 0/0/6 | 2/22 → 0/13 | 1/13 → 0/10 |
| 7 | 151,323 → 151,323 → 148,679 | 0 → 0 | 3 (11,443) → 3 (8,868) | 0/0/3 | 0 → 0 | 0 → 0 |
| 11 | 56,723 → 59,916 → 53,024 | 19 → 11 | 10 (33,318) → 12 (27,071) | 3/5/4 | 26/53 → 16/48 | 15/27 → 10/25 |
| 42 | 81,773 → 81,773 → 97,707 | 7 → 5 | 4 (9,255) → 4 (10,423) | 2/1/1 | 18/91 → 8/91 | 11/41 → 7/42 |
| 99 | 188,027 → 188,027 → 187,984 | 0 → 0 | 1 (776) → 1 (714) | 0/0/1 | 0 → 0 | 0 → 0 |

Counted across runs, routes touching salt fall from before to after. That is the gate: there are
fewer salt towns. With the gate held fixed, the route term moves seed 11's and 42's counts by a
few routes either way. Those differences are within history divergence, which is why the same-world
table above is the measurement of record. Salters bound in a run (all on salt ground, as the test
asserts): 6 → 2 at 300 years.

**The drag, in the worlds that have no salt.** In seeds 2, 7 and 99 no fishing town has salt in
reach, so every one carries the full drag. Gate → after, fishing population falls 32% on seed 2,
22% on seed 7 and 8% on seed 99. Seed 7's total moves 1.7% and seed 99's not at all. **Seed 2
loses 45% of its people.** It is a 16-town cold island world built on fishing. As its fishing towns
shrink, they drop tiers and route capacity (22 routes ever → 13), and the loss cascades through
trade traffic to every town. This is the requirement doing what it says in a world with no salt
anywhere. It is recorded here because it reshapes a whole panel world.

**Census at 1,000 years, after.** One run per seed, `Years = 1000`:

| Seed | Towns | Population | Salt towns | Salters bound | Fishing (own/route/none) | Routes ever touching salt | Live touching salt | Salt–fishing routes ever |
| ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| 2 | 17 | 11,341 | 0 | 0 | 7 (0/0/7) | 0/29 | 0/7 | 0 |
| 7 | 210 | 386,022 | 0 | 0 | 2 (0/0/2) | 0/691 | 0/263 | 0 |
| 11 | 48 | 48,991 | 14 | 6 | 12 (4/5/3) | 75/141 | 18/27 | 46 |
| 42 | 74 | 116,176 | 27 | 7 | 8 (4/1/3) | 62/287 | 25/73 | 5 |
| 99 | 152 | 360,371 | 0 | 0 | 2 (0/0/2) | 0/738 | 0/204 | 0 |

On seed 11, salt towns are 29% of the living towns and touch 67% of the live routes. On seed 42 the
figures are 36% and 34%.

**Follow-ups named, not done.**
- *A cold coast's catch.* Stockfish was dried in the wind without salt, and northern coasts boiled
  sea water over fuel. Either would give a cold world like seed 2 a way to preserve its catch other
  than pans. This is the honest fix for seed 2's 45%. It was left out because the issue makes the
  catch depend on salt.
- *A salt specialization.* The numbers do not justify one yet. There are 16 salt towns of 265
  living at 300 years and 41 of 501 at 1,000, concentrated in two of five worlds, with 13 salters
  bound across the panel in a millennium. Revisit if a cold-coast preservation rule lands and salt
  stops being the only way to keep a catch.
- *Same unit slip elsewhere (not salt's).* `Crafts.HasTimber` asks `Temperature > 0.20` and
  `DisasterSystem` asks `region.Temperature > 0.3`. Both read degrees as a share, as the pan gate
  did.

The seed-42 fingerprint moves, since fishing capacity and route scoring both changed. The golden is
the lead's to re-pin.

## The apothecary: present at the deathbed, changing nothing, recorded anyway — issue #274 (7 December 2026)

**Decision.** The apothecary becomes the fourth learned craft (#251). Its gate is now the
knowing, a road, the wealth gate and a town: `Physick && Connected && Wealth && Tier >= Town`, at
the weight it already had (0.18). `Supply.Physick` (defaulting to false) is whether the town holds
the trade. Half of the founding capitals hold it from the start, and it spreads at 1% a year per
trade route. Where a town keeps apothecaries, the chronicle writes them down in two places. One is
`DeathbedAttended` (380), at the death in bed — of age or illness — of someone in power in the
town. The other is `PlagueAttended`
(381), when a plague breaks out in or reaches the town. Each record names the town's company, and
names a person only when the record already holds an apothecary living there. Nothing reads
either record. Both are written after the death or toll they stand beside, and both draw no
random numbers.

**Why no mechanical effect.** The issue states the reason, and it binds: making apothecaries lower
plague mortality would recalibrate the engine's largest killer on no historical evidence. An
apothecary changes who was present and what was written down, not who lived. The claim is tested
rather than argued. `ApothecaryTests.RecordingTheApothecariesChangesNoDeath` re-runs each panel
world with `WorldState.RecordsAttendance` off. It finds the same figures, the same death year and
cause for each, the same toll for each plague and the same final town populations. That covers
7,066 deaths, compared against 427 attendance records.

**Why learned, and why the wealth gate.** Remedies were everywhere, but the craft is a shop that
compounds carried simples and spices to a written receipt. That shop belonged to the great towns
and was taught. The wealth gate is not a new idea here. `Practices` takes a learned craft away from
a town that goes a generation without wealth. A looser gate would have raised apothecaries in
towns where that rule then says nobody could keep a shop.

**The numbers.**
- *Founding 0.5, the goldsmith's share.* The trade is as old in the first seats as gold is. I
  measured a quarter first. At a quarter, seeds 2 and 11 held no apothecary at the end of 300
  years: seed 11 rooted nowhere, and seed 2's one root was lost to decline.
- *Spread 0.01 a year per route*: half the goldsmith's, five times the glassblower's. Nobody
  guarded a receipt the way a glasshouse guarded its furnace. Receipts were copied and travelled
  the spice roads. A shop's custom is what held them back, and the gate already asks for that at
  the far end. The result is a trade that follows gold and stays a step behind it.

**Measured, five-seed panel, 300 years** (`TestWorlds.Standard`):

| seed | towns holding at end | recorded apothecaries | notable deaths in bed attended | plague arrivals attended |
|---:|---:|---:|---:|---:|
| 2 | 5 | 21 | 93 / 197 | 11 / 23 |
| 7 | 26 | 2 | 227 / 436 | 44 / 107 |
| 11 | 8 | 1 | 97 / 288 | 4 / 11 |
| 42 | 9 | 4 | 195 / 315 | 17 / 28 |
| 99 | 28 | 2 | 173 / 352 | 24 / 43 |

**Narrowed at integration.** The table above counted every plague death as a deathbed, which put
10,657 deathbed lines into the 1000-year panel — a plague year wrote the same company beside each
victim, hundreds of times, on top of the one `PlagueAttended` line already saying they were there.
A deathbed is now a death in power from age or illness; plague is the plague record's alone. With the salter
beside it, at 300 years, that is 555 of 1,320 deaths in power attended, and 89 of 194
plague arrivals, with the no-death test unchanged and passing.

Towns holding the trade at year 300 against goldsmithing: 76 against 101 across the panel.

**1000 years** (`TestWorlds.Long`, one census):

| seed | towns holding at end (gold) | arrivals: founding / followed / carried | losses: abandoned / decline / sacked | recorded apothecaries / craftsmen | deathbeds attended (named) | plague arrivals attended (named) |
|---:|---:|---:|---:|---:|---:|---:|
| 2 | 4 (4) | 4 / 7 / 1 | 2 / 4 / 2 | 41 / 369 | 402 / 679 (72) | 61 / 109 (8) |
| 7 | 92 (106) | 2 / 190 / 0 | 66 / 23 / 11 | 24 / 2063 | 4069 / 6456 (42) | 873 / 1681 (5) |
| 11 | 7 (10) | 1 / 23 / 0 | 5 / 4 / 8 | 18 / 721 | 663 / 1233 (40) | 70 / 167 (1) |
| 42 | 39 (41) | 6 / 62 / 1 | 19 / 6 / 5 | 29 / 1293 | 1873 / 2473 (59) | 326 / 566 (5) |
| 99 | 97 (103) | 5 / 228 / 1 | 97 / 27 / 13 | 33 / 2086 | 3650 / 5244 (44) | 744 / 1254 (13) |

The trade does not always trail gold. In seed 42, six founding capitals hold it against gold's
three at year 1. From the second sixth of the millennium on, every seed holds it in no more towns
than gold.
Notable deaths come mostly in capitals, which is where the founding roots sit. So the
apothecaries are on the record at a half to three quarters of them. Plague arrivals reach small
towns as well, so they are attended about half the time.

**Mortality before and after**, 300 years: the base commit against this change, with attendance
recording on.

| seed | deaths per 1000 figure-years, before → after | plague deaths | plague toll (people) |
|---:|---:|---:|---:|
| 2 | 22.33 → 22.33 | 16 → 16 | 6,103 → 6,103 |
| 7 | 21.31 → 21.31 | 94 → 94 | 76,681 → 76,681 |
| 11 | 21.62 → 21.38 | 19 → 18 | 7,084 → 9,215 |
| 42 | 21.39 → 21.39 | 38 → 38 | 32,052 → 32,052 |
| 99 | 21.43 → 21.11 | 40 → 41 | 69,052 → 70,763 |

Seeds 2, 7 and 42 are identical. In seeds 11 and 99 the history drifts, because which guildsmen
become apothecaries changes once the trade must be learned. That changes ladders and journeys,
which changes who is born, and those runs have 24 and 25 more figures. Plague's own model is
untouched: ignition, spread and lethality read nothing new. The recording itself is shown above
to move no death.

**What moved.** Craft assignment moved: a town with no apothecaries in it no longer raises them.
The goldens and seed-pinned fixtures move with it, and the lead re-grounds those. Plague code,
mortality code and every existing random stream are unchanged. The two new records sort after
`FigureDied`, and after the plague's own events and hardship, inside the same step.

**What was left.**
- *A named apothecary is rare.* Recorded apothecaries are a thin sample: 0 to 21 per seed at 300
  years, 18 to 41 at 1000. So most records name the town's company and no one in it. Raising a
  figure to name would add people who can die, which breaks the claim the craft rests on, and
  would act as a second birth rate under `Levies`. That was not done.
- *A plague treatise as a `TomeContentKind`* is a follow-up for #240. Tomes are out of this
  branch's hands. The natural shape: a town's apothecaries who attended a plague write its
  treatise. The trade could also travel with the book, so a town holding such a tome is easier to
  reach.
- *Arising on its own.* Unlike the shipwright, the trade has no independent arising in a city.
  The founding share does that work. Remedy shops did arise separately in several urban
  traditions, so a rare arising chance could be argued later.
- *Physicians* remain a separate learned career under the scholar's ladder (#242), as the issue
  says.

## The dyer: running water, a road to the dyestuff, and a garment that says it was dyed — issue #262 (7 December 2026)

The dyer was already in the craft table. Its gate was wool, running water and a town's size, at
weight 0.24. So every town that could keep a loom beside a river kept dyers, whether anybody had
taught them or not. Nothing arrived by road, and nothing the dyers did reached an object. This
change does four things:

- makes fine dyeing a learned craft, the fourth after gold, glass and ships;
- puts the weaver under it;
- adds the dyestuff as a road;
- writes whether a garment was dyed on the garment.

**The gates.** `Crafts.Own` for the dyer now reads `Dyework && DyeReaches && WaterPower &&
Tier >= Town`. `Crafts.Requires(Dyer)` is `{ Weaver }`, the first row in the #253 table. That
makes the wool a requirement instead of a repeated input: the dyer works the town's own weavers'
cloth, and falls when the loom does. `WaterPower` is the running water the vats rinse in and
drain to. It is the same reading the miller and the tanner use, so no new field was needed.
`DyerTests.EveryGateIsAsked` takes each gate away in turn from a town that has everything.

**The dyestuff comes by road, and only by road.** `Supply.DyeReaches` is true when a settlement
one route away is farming ground: its trade is farming, or its soil is fertile enough for grain
(`Crafts.IsFarmGround`, the same two readings `SupplyAt` gives a town's own grain). Woad, madder
and weld were field crops grown for sale and sent to the vats as balls and bales. What a town's
own garden gave was the local plant colours of homespun, and no treasury kept those. So the town's
own fields do not count. This is the issue's "reaches by route", and it is what makes a closed road
visible. The route carries the dyestuff because one end grows it, the same thing ore and fuel
already say (#254). Alum, the mordant, is not modelled separately. Out of scope, with the
individual dyestuffs.

**Fine dyeing is learned (#251).** `Supply.Dyework` is `settlement.Holds(Craft.Dyer)`.
`Crafts.IsLearned` names the dyer, and `GroundAllows` sets `Dyework = true`, as for the other
three. In `Practices`:

- **Founding share** (`DyeFoundingShare`): 0.35, asked only of a capital whose own ground has
  running water and a fleece (`Crafts.MaterialAt`). A founding seat has no roads, so it holds
  the knowing and waits for the cart.
- **Spread chance** (`DyeSpreadChance`): 0.004 a year per route. That is a fifth of the
  goldsmith's and twice the glassblower's.

The spread chance was measured. At 0.01, half the goldsmith's, the craft held 30 of the 39 towns
that could keep it in seed 7 at 300 years, and 28 of 48 in seed 99. That is a commonplace, not a
famous colour. At 0.004 it holds 14 of 39 and 15 of 48, while the goldsmith holds about four in
five of its towns and the glassblower two to four towns a seed. A closed road does not take the
knowing: a dyer does not forget his recipes. The craft is lost the way every learned craft is,
by abandonment, a heavy sack, or a generation without the market.

**Where the record says it: a flag on the garment.** `Artifact.Dyed` is set once, in
`Treasures.Create`, as `kind == Clothing && Crafts.Supports(world, town, Craft.Dyer)` in the year
the garment is made. It is exported as `dyed: true` on `ExportArtifact` and absent otherwise, and
the viewer's `Artifact` type gains `dyed?: boolean`. The artifact page's eyebrow reads
"Garment · dyed · made 412".

Four alternatives were weighed and rejected:

- **The maker.** `Makers.CraftsFor(Clothing) = { Dyer, Weaver }` would copy the armourer-before-
  smith pattern and need no new field. But it is the wrong fact: the dyer worked another man's
  cloth by the piece and signed nothing. It also fails the route test. A town that loses its
  dyestuff still has recorded master dyers for the rest of their lives, and `Makers.Find` would
  go on naming them on undyed cloth. The garment stays the weaver's, and #261's
  `EveryGarmentNamesTheWeaverWhoMadeIt` still holds.
- **A name noun.** Out of scope as colour, and it would be the only thing a reader could check.
- **The creation event's data.** A string the viewer would have to parse back out of the
  chronicle to say what an object is.
- **A flag on the object.** This is the option taken: it is what #252 calls "a quality on the
  artifact rather than on the person", and this is the smallest true instance of it. It is one
  bit, fixed at making, and survives the town and the maker.

The flag has no consumer yet. Survival, gifts and inheritance reading it is #252's question,
and #252 is still open.

**Losing the road ends dyed cloth that year.** As with the weaver's wool, the stated number of
years is none. `DyerTests.LosingTheRoadToTheDyestuffEndsDyedCloth` takes every dyeing town on
the 300-year panel and closes only its roads to farming country. It then checks four things:

- `DyeReaches` is false;
- `Supports` is false and `Practitioners` is 0;
- a garment made now is not dyed, where one made a moment before was;
- the town still holds the craft.

Reopening the roads restores the vats. All 33 dyeing towns on the panel lost only the dyestuff,
and kept their wool and wealth.

**Distinguishable in the record.** `DyerTests.DyedClothIsDistinguishableInTheRecord` asks every
weaving town on the 300-year panel to make one garment through `Treasures.Create`. That gives 33
dyed and 98 undyed, and the export carries `dyed: true` exactly on the first. The panel's own
history has 3 garments at 300 years and none of them dyed, too few to test on, so the
thousand-year counts are below. The same test checks that every dyed garment in the panel's own
history came out of a town that held the craft in that year.

**Measured** on seeds 2, 7, 11, 42 and 99 at 1000 years (with #261 underneath):

| Seed | Garments | Dyed | Craft towns with a loom | of them dyeing | Towns holding dyeing / could keep it | Ever held | Arrivals | Losses | Recorded dyers | Recorded weavers |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 0 | 0 | 0 | 0 | 0 / 0 | 0 | 0 | 0 | 0 | 129 |
| 7 | 24 | 8 | 18 | 10 | 60 / 112 | 93 | 93 | 33 | 13 | 263 |
| 11 | 0 | 0 | 0 | 0 | 3 / 7 | 6 | 7 | 4 | 2 | 122 |
| 42 | 4 | 0 | 4 | 0 | 7 / 20 | 8 | 8 | 1 | 5 | 229 |
| 99 | 10 | 1 | 7 | 3 | 38 / 92 | 91 | 94 | 56 | 13 | 242 |

Nine dyed garments in 38, every one naming its weaver. Seed 7 is the cloth world: 10 of its 18
loom towns dye at the end, and a third of its garments are dyed. In seed 42 the craft never
reached a craft town, which is the learned gate doing what it says. Seeds 2 and 11 have no craft
town with a loom, as under #261. Garments go from 42 (#261's census) to 38: 25 → 24, 7 → 4 and
10 → 10. History diverges once the dyer draws move, so this is not a like-for-like comparison.
Arrivals can exceed "ever held" because a town that lost the craft can be reached again.

At 300 years, before → after, recorded dyers fall from 1/8/0/3/4 to 0/4/0/0/2. Dyers are no
longer in every wool-and-river town, only in the ones the craft has reached by founding or by
road.

**What moved.** The seed-42 golden moves, as expected, because dyers leave towns that never knew
the craft. `CraftTests.EveryCraftTheGroundSupportsIsPractisedSomewhere` now fails at 300 years:
glassblowers are supported in 15 settlements across the panel and practised by nobody on it.
Glass is the rarest learned craft. Its recorded practitioners are a handful of draws a world,
and the panel's history diverges once dyers stop being drawn in most towns. Taking the dyer's
0.24 weight out of most towns makes no glass town's draw less likely to land on glass, so this
reads as the panel's luck rather than a structural loss. Over the long run glass is still practised: the thousand-year census has 5 recorded glassblowers across the panel (1, 0, 2, 0, 2). It is left failing and
reported, not re-grounded. No other test in the craft, learned-craft, maker, export or
requirement classes moved.

**Not done.** A within-town placement rule ("downstream of the town") is not modelled: the engine
has no within-town geography, and the issue says "if the engine ever wants one". Fulling and
individual dyestuffs are out of scope. Schema: `ExportArtifact.Dyed` (`dyed?: boolean`) is a new
optional field in schema 68, the one bump for the batch. No new `EventKind`s were needed: a dyeing town's
arrivals and losses are written by the existing `PracticeArrived` and `PracticeLost` with
`craft: "dyer"`.

## The carpenter: timber is a stated rule over the biome — issue #258 (7 December 2026)

**Timber reads the biome, in three clauses.** `Crafts.HasTimber` already looked at `Biome`, but as a
filter under a rainfall and temperature test, and that test refused part of the forest. It is now the
explicit rule the issue asks for:

1. Forest is timber: `TemperateForest`, `Taiga`, `TropicalForest`, whatever the rain and the cold.
2. Above the tree line or on frozen ground there is none: `Alpine`, `Glacier`, `Tundra`, open water.
3. Anywhere else the rain and the warmth decide: rainfall ≥ 0.38 (the classifier's own line between
   steppe and grassland) and a mean temperature above 0.2 °C. Grassland always meets it, the wetter
   savanna and a warm marsh do, and steppe and desert never do, by how the classifier draws them.

`BiomeClassifier`'s remark that biome is "presentation and flavour" now names the exception: what a
place can put in a craftsman's hands. The issue calls this the first decision to read `Biome`; by
the time it landed the wool, clay and sand gates and the wildfire table already did. Timber is the
one that is now written down as a rule.

**Units.** `Region.Temperature` is the region's mean in °C (worldgen averages the terrain samples,
and the classifier's bands are in °C: tundra below −2, taiga below 6). So `TimberWarmth = 0.20`
means "above freezing", and it is kept: under the new rule it is read only for the margins, where
grassland (6–20 °C) and savanna (20 °C and over) are warm by definition, so the line falls only on a
marsh between −2 and 0.2 °C. No settlement in the panel stands in a marsh, and any value from 0 to
6 measures the same. The old rule is where the unit did harm: it asked forest for 0.2 °C too, and so
refused the colder edge of the taiga.

**What moved in the rule.** On the five-seed panel at 300 years, 6 of 34 taiga settlements (seeds 2
and 11) were refused timber by the old rule and now have it, and 11 wet-savanna settlements (seeds 7,
11, 42, 99) gain it under clause 3. Through `Fuel`, that is more local fuel for every fire trade in
those towns.

**Carpenters where timber reaches a village.** The carpenter now stands wherever timber is in reach
— the town's own woods, or a wooded town one route away (`Supply.TimberInReach`, the shipwright's
reading since #259) — at village tier and above, as the issue says. On carted wood the weight is
`CarriedTimber` (= `CarriedFuel`, 0.35) of the 0.95: without a price for the cart the treeless town
comes out ahead per head, which is the trap #265 found for the forge. A hamlet keeps no recorded
carpenter; that is the tier floor the issue names, and it is the same reasoning that floors the baker
and the dyer at a town.

**Requirement rows (#253).** Cooper, shipwright and miller now require the carpenter:

| Row | Settlements supporting, old gate → with row | Why it moved |
|---|---|---|
| Cooper → Carpenter | 186 → 186 | Its own gate already asks for local timber and a road or a town; no connected hamlet with woods existed. |
| Shipwright → Carpenter | 5 → 5 | Its gate already asks for timber in reach and a town. Not narrowed further, as asked. |
| Miller → Carpenter | 185 → 164 (300 y, carpenter-only run); 180 → 150 on the final world | Mills leave hamlets and treeless ground. A mill is a carpenter's machine, and a hamlet's grain went to the village mill. |

The cooper keeps its own local-timber gate rather than reading timber in reach. Staves did travel,
but widening it would lift the #253 drag off most treeless markets (trade requires the cooper), and
that is a calibration for the cooper's own issue.

**Measured** (five seeds, 300 years; "before" is the base commit, "after" the carpenter alone):

| | before | after |
|---|---:|---:|
| Active settlements | 274 | 262 |
| Timber in own region | 207 | 220 |
| Timber one route away only | 35 | 21 |
| No timber in reach | 32 (11.7%) | 21 (8.0%) |
| Village or larger with no timber in reach | 10 | 4 |
| Settlements supporting a carpenter | 207 | 215 |
| Carpenters per thousand, own woods / carted (pooled) | — | 6.64 / 7.77 |
| World population | 502,525 | 498,044 |

Per seed, carted-wood towns keep fewer carpenters per head than wooded ones on seeds 7 (3.49 vs
6.12), 11 (4.96 vs 6.47) and 42 (5.96 vs 7.19); seed 99 has no carted-wood town. Seed 2 is the
exception (20.95 vs 12.94): a tundra and taiga world whose carted-wood towns keep almost no other
trade, so the carpenter's share of their workshops is large at any weight. On the final world
(after all three issues) the pooled figures are 6.71 and 6.56. The fraction of settlements lacking
timber is 25 of 257 (9.7%) in `CarpenterTests` on the final engine. Seed 2 lacks it in 6 of 17
settlements, seed 11 in 15 of 35, seed 42 in 4 of 38, and seeds 7 and 99 in none.

Out of scope and untouched: deforestation, timber as a stock, a timber specialization.

## The wheelwright: carts are made where roads meet or a market is held — issue #268 (7 December 2026)

**A chained gate.** `Crafts.Requires(Wheelwright)` is `{Carpenter, Smith}`: timber and iron come
through the chain (#253), and the wheelwright's own gate keeps only where it stands, which is a live
route plus a junction (three or more live routes, `Supply.Junction`) or a market (`Supply.Market`:
a town, or a place whose trade is trade at any size). `WheelwrightTests` asserts the chain, failing
it each way: no iron (smith falls), a hamlet (carpenter falls), no wood in reach (both fall).

**Overland trade depends on it, through the requirement and not the route system.** `Trade` now
requires the wheelwright beside the cooper, so a market that cannot keep one carries the #253 drag
(0.40 × its share of missing crafts on the trade's site and import terms). TradeRouteSystem is not
touched. The requirement cannot see a route's mode, so a sea-only market is asked for a wheelwright
too. Six of 32 trade towns at baseline had no land or river route; a port still had carts on its
quay. The other half of the issue's model, inland towns whose `ImportReliance` assumes goods come by
road, is a follow-up: adding the wheelwright to the mining, craft and garrison lists would drag most
of the world and needs its own calibration.

**Why a market and not a town.** The first cut floored the wheelwright at a junction or a town.
`CraftRequirementTests.NoRequiredCraftHasATierFloor` then failed, rightly: trade villages at the
end of one road were short a craft for being small, which is the thing #253 rules out. Counting a
trading place as a market at any size fixes it. A market is now short of a wheelwright only for
want of iron, timber or a road. The test samples seed 42 for a village holding each required craft,
and seed 42 has no village that is a junction or a market with iron. So it now asks the gate: a
village of each trade, with every input, must hold every craft its trade requires. **This rewrites
an existing test; the lead should review it.**

**Measured** (five seeds, 300 years):

| | base commit | first cut (junction or town) | final (junction or market) |
|---|---:|---:|---:|
| Settlements supporting a wheelwright | 95 | 103 | 113 |
| of which at a junction (3+ routes) | 88 | 92 | 93 |
| of which town or city | 95 | 99 | 102 |
| below town tier | 0 | 4 | 11 |
| Trade towns keeping one / all trade towns | 17 / 32 | 17 / 28 | 25 / 30 |
| Trade towns' mean shortfall | 0.219 | 0.268 | 0.133 |
| Trade towns' mean population | 3,059 | 3,330 | 3,520 |

Under the old gate (`Timber && Metal && Town`), the final world would hold 94 wheelwright
settlements. The new gate adds carted-timber towns and junction and trading villages. In the final
panel, trade towns that keep a wheelwright have a mean shortfall of 0.02, and the 5 that cannot keep
one have 0.70. History diverges from run to run, so the trade towns' populations and survival are
reported here, not tuned.

## The mason: a built work names its masters, and masters travel to it — issue #257 (7 December 2026)

**What a built work is.** The engine already records two things a mason raised: a town's walls
(`SettlementFortified`) and a house of worship (`HolySiteFounded`). A house counts as a built work
when it is not a shrine and is of middle size or larger. The engine keeps no building material (the
style strings are prose), so tradition is not asked. `Undertakings` are personal arcs (pilgrimage,
trade, embassy, revenge) and have nothing built in them, so they are not what a mason attaches to.

**Masters are found or called.** `Masons.Raise` runs when the work is recorded. It names the
town's senior recorded master mason if the record has one. (As first written it otherwise raised the
master the population implies through `Levies`; that was taken out at integration — see *Changed at
integration* below.) A work whose town gives it no master, or a major work (a city's
walls, or a house of the largest scale), calls the master of the nearest other town on stone within
`MaxWorksDays` (45 one-way travel days). Nearness comes from the route search a host's march uses,
with the lower id breaking ties, and nothing rolls. The called master makes a `JourneyKind.Works`
journey there and home, recorded the way a march is: one journey, one `JourneyMade` line with voice
`works`. Each master gets a `WorkRaised` line (EventKind 360): subject the master, object the work
(the town, or the holy site), location the town, the year the work went up. If he was called, his
home town is in the extras ("…was master of the works on the walls of X, called from Y").

**Walls do not wait on masons.** Fortification depending on masons is out of scope, and a wall with
no master in reach still rises. It is recorded without one.

**A garrison without masons is worse off, per #253.** The quarry specialization was removed (#249),
so the "major undertaking" this asks of is the fortress. `Military` now requires the mason beside the
smith. The requirement reads the town's own supply, not the travelling master. A fortress's works are
never finished and need a standing lodge, while a single work can send for one master. A garrison off
stone loses 0.40 × ½ of its trade's site and import capacity. `MasonTests` checks that for every
off-stone settlement made a garrison.

**Measured** (five seeds, 300 years, final engine):

| | seed 2 | 7 | 11 | 42 | 99 | total |
|---|---:|---:|---:|---:|---:|---:|
| Walls raised | 7 | 45 | 20 | 29 | 42 | 143 |
| naming a master | 0 | 45 | 19 | 29 | 23 | 116 |
| with a called master | 0 | 7 | 1 | 2 | 6 | 16 |
| Built houses raised | 3 | 24 | 4 | 2 | 24 | 57 |
| naming a master | 0 | 19 | 4 | 1 | 14 | 38 |
| with a called master | 0 | 18 | 4 | 1 | 12 | 35 |
| Works journeys | 0 | 25 | 5 | 3 | 18 | 51 |
| one-way days, median / max | — | 15 / 45 | 23 / 26 | 17 / 35 | 20 / 45 | 16 / 45 |

- 154 of 200 works name a master. The 46 that do not are in towns off stone with no stone town
  within 45 days: all ten of seed 2's (16 of its 17 settlements are off stone), and 19 walls of seed
  99 (50 of its 87 settlements are off stone).
- Settlements supporting masons: 203 of 274 before, 193 of 267 after; the gate is unchanged.
- Recorded masons ever, panel: 99 → 229. Almost all of the rise is the levy naming the masters of
  works.
- Garrisons: 9 at 300 years, of which 2 cannot keep masons.
- World population: 502,525 → 508,533 (+1.2%), inside the run-to-run divergence.

**Left undone.** Masons do not live apart from their lodges. A called master goes home. He does not
settle at the work, and nobody works a whole building season there. A quarry has no settlement trade
to carry it (#249). Fortification still does not depend on masons, as scoped. A work names only the
masters the record already holds.

**Changed at integration: a work does not levy its master.** With every craft of the batch in, the
full suite failed `LevyTests.TheLevyCostsLessThanOnePercentOfARecordedWorld` (seed 7: the levy
added 72 of 1,782 recorded people, 4.04%, against a stated ceiling of 1%),
`EveryLeviedCraftsmanAnsweredANeedInTheYearHeAppeared` (a levied mason made no object), and
`GoldsmithTests` (a seed-42 ring named no maker). All three are one cause. The levy's ceiling holds
because it fires only on an object, and objects are capped per town by the treasury; walls and
great houses have no such cap, so a master raised for each one is the second birth rate the levy's
budget exists to refuse — and it spent the town's one levied place (`Levies.PeoplePerLevy`) before
the goldsmith could. A work now names a recorded master only, its town's or the nearest one called
from within 45 days, and otherwise names none; the three tests pass unchanged. The measured counts
above were taken before this change and overstate the named masters; the integrated census is in
*The remaining crafts together* below.

**Export.** New: `EventKind.WorkRaised = 360` and `JourneyKind.Works = 7` (viewer `JourneyKind`
union and label added; schema 68, the one bump for the batch). New `Crafts.Supply` fields, at the end
and defaulted: `Junction`, `Market` (internal, not exported).

## The timber and stone crafts at a thousand years — issues #257, #258, #268 (7 December 2026)

One 1000-year census on the final engine, five-seed panel (after only; the before/after tables above
are at 300 years):

| | value |
|---|---:|
| Active settlements | 519 (457 village or larger) |
| Timber own / carted only / none in reach | 439 / 28 / 52 (10.0% lacking; 16 villages or larger, 3.5%) |
| Carpenters per thousand, own woods / carted | 6.90 / 4.93 (seed 2 the exception, 22.96 vs 12.76) |
| Supporting, old gate → new, on this world | miller 351 → 319, cooper 400 → 400, shipwright 16 → 16, wheelwright 259 → 297 |
| Wheelwright settlements | 297: 277 at junctions, 276 town or city, 42 trade towns |
| Trade towns | 74, 73.0% surviving, mean shortfall 0.148, mean population 3,421 |
| Garrisons | 39, 59.0% surviving, mean shortfall 0.283, mean population 1,309 |
| Walls raised / naming a master / with a called master | 704 / 552 / 42 |
| Built houses raised / naming a master / with a called master | 262 / 183 / 129 |
| `WorkRaised` lines; `Works` journeys | 849; 171 (median one-way 9–16 days by seed, max 45) |
| Recorded masons ever | 1,214 |
| World population | 959,374 |

#253 recorded garrisons at 31 settlements and 41.9% survival at 1000 years, but that was on an
earlier engine, so the comparison is indicative only. At 300 years the mason row drags 2 garrisons
in 9. At 1000 years the census records only the mean shortfall (0.283) and does not split the mason
from the smith.

## The miller: grain is ground where it meets power, falling water or a horse in a town — issue #269 (7 December 2026)

The miller was already in the table, on grain and falling water (`WaterPower`). The issue asks
for millers wherever grain and power meet, for a test of the power gate, and for the miller to be
what the grain-victualling crafts stand on (#253). That last requirement is what showed the gate
was too narrow.

**Water alone left cities without bread.** Once the baker requires the miller (#270), any grain
town without falling water has no bakers. On the five-seed panel at 300 years that was 27 of the
129 grain towns. One was a city of 12,844 (seed 42). Four were the whole of seed 2's grain towns, a world
with no falling water anywhere. Letting flour come from a mill one route away, as fuel and ore
do, saved 14 of the 27. That still left 13 towns, the city among them, eating grain nobody
ground.

**Decision: a town can grind with a horse.** `Crafts.Own` now gives the miller its full weight
(0.80) on falling water at any tier. A town with grain and no fall gets `HorseMill` (0.35) of
that weight, from a horse or ass walking a gin. A village with no fall gets nothing: it grinds on
a quern at home, which is a chore and not a trade. History backs both halves. The Roman *pistor*
kept an animal mill behind his ovens, and a town that could feed the animal could keep the mill.
A horse mill ground roughly a third of what a wheel on a good fall did, so a town that relies on
one keeps fewer millers for its size; 0.35 matches `CarriedFuel` for the same reason. Wind is the
power the issue names for later. It needs open, flat, windy country, and nothing on `Region` says
that yet.

**Follow-up, not built: the lord's monopoly.** The water mill was the one piece of industrial
plant a village had, and the lord usually owned it. Suit of mill (tenants made to grind at the
lord's mill and pay multure for it) is why milling appears in the record mostly as a grievance.
The engine has the machinery: `Disputes` for a town against its lord, `Unrest` for the grievance
building over the years. A possible slice: a mill owned by the house holding the settlement adds
a small standing grievance, and a hard year (#270's follow-up below) brings it to a dispute. Mills as buildings or property, and milling as a food
throughput, stay out of scope as the issue says. `HarvestModel` is unchanged.

Tests: `MillerTests` (the power gate on a hand-built supply; every living settlement on the panel
supports a miller exactly when it has grain and either falling water or town tier).

## The baker: a town's trade on flour from the mill and fuel for the oven — issue #270 (7 December 2026)

**Decision.** The baker requires the miller (`Crafts.Requires`, flour) and adds fuel
(`Fuel != None`) to its own gate, at town tier: a village bakes at home. Weight stays 0.66. Fuel
is any that reaches the town, without the carted-fuel discount the charcoal trades pay. An oven
burnt brushwood and faggots, which towns bought by the cartload anyway, and a bakehouse was sized
by the bread a town ate, not by how far the wood came. With the horse mill (#269) every grain town
has flour, so in a real world the requirement only falls together with the grain. It is there
because it is the chain. The gate that binds is the fuel, which keeps bakers out of a grain town
with no woods on any road (one town on the panel, Paalpekkasalmi in seed 11).

**Phrasing.** Every place the record names a trade goes through `Crafts.Label`/`Company`, so the
baker reads "was set to the trade of baker", "was made a master baker", "by the admission of the
Bakers of …", and a guild master is "… of the Bakers". `BakerTests` checks these strings directly.
It also renders every `CraftTaken` and `CraftAdvanced` line about a baker on the panel (119 lines)
and checks every mastery title (10). The viewer already labels the craft ("Baker", fr
"Boulanger").

**No mechanical effect. Follow-up: hardship to bread to unrest.** `HardshipSystem` already marks
bad years, and `UnrestSystem` already accumulates grievance. Bread price is the classic link: a
failed harvest raises the price of the loaf before it raises deaths, the town assize fixes the
loaf's weight against the price of grain, and a town whose bakers are suspected of short weight
riots. A possible slice: in a hardship year, a town that keeps bakers (`Crafts.Practitioners`
> 0) gains extra unrest in proportion to the hardship's severity and the town's size. That would
make towns, not villages, where bad harvests turn political, which is the historical pattern. Bread
price, assizes and food as a quantity stay out of scope as the issue says.

## The brewer: grain, water, fuel and casks, all four or no brewhouse — issue #271 (7 December 2026)

**Decision.** The brewer's own gate is grain, good water (`WaterPower`: a river, not a well),
fuel (`Fuel != None`) and town tier. Its requirements (#253) are the cooper, for casks, and the
miller, for malt. Malt was ground before it was mashed, at the same mill as the corn and under
the same lord's right to grind it. Fuel used to read the town's own woods (`Timber`); it now reads
any fuel that reaches the town, the same as the baker. In practice nothing moves, because the
cooper needs the town's own timber, so the brewer stays in wooded country exactly as before. The
gate was always this four-way conjunction under the surface. What changed is that it is now
stated as one and proven by a test.

**The conjunction test.** `BrewerTests.RemovingAnyOneOfTheFourRemovesTheBrewer` takes a town
with everything, removes grain, water, fuel or cooperage one at a time, and asserts two things:
the brewer falls, and the other three inputs still stand. So it is that input, and nothing it
dragged with it, that closes the brewhouse. Removing water leaves the miller standing on its horse
mill, which is what isolates the brewer's own water. Cooperage is removed by taking the town's
timber while fuel still comes by cart.

**Who brews.** The issue asks this to be stated. Nothing in craft assignment reads sex.
`Occupations.Weights` (whether someone enters a guild) and `Crafts.Weights` (which trade) read
none, and `Levies.Raise` draws a levied craftsman's sex evenly. Guild-master elections read
none either: `Guilds.Title` uses sex only for the word. So every trade, the brewer included, is
practised by men and women in the proportion they come of age. On the panel, 50.8% of guildsmen
are women. Among brewers it is 4 of 16, a sample too small to read as anything but the draw. For
brewing in particular the record argues against the default assumption: before it was a guild's,
ale was the alewife's, brewed for sale from her own hearth. An even draw is closer to that than a
man at the mash tun would be. The statement sits on the brewer's arm of `Crafts.Own`.
Sex-specific weighting for any trade would be its own issue.

## The tanner: hides, running water and oak bark, at village tier — issue #263 (7 December 2026)

**Decision: bark is implemented, not dropped.** The tanner's gate was hides and falling water.
It now also needs woods in reach (`Supply.TimberInReach`, the same reading the shipwright uses
for frames). Tanning liquor is oak bark steeped in pits. Bark was stripped where the oaks were
felled and carted in by the load, so woods under the town or one route away is the right test.
This makes the tanner the second craft, after the shipwright, that needs the forest. The cost is
small: on the panel at 300 years, 2 places with hides and water have no woods in reach, both in
seed 11.

Water stays `WaterPower`, running water. The pits drained into a river that carried the stink
and the lime away. Still water (`Clay`) would put tanneries beside ponds, which is what towns
legislated against.

**Leather requirements.** "Crafts requiring leather cannot run without one" is met by the table,
and `TannerTests.EveryLeatherCraftFallsWithTheTanner` walks `Requires` for every craft that
needs the tanner, directly or through a chain, and checks it falls with each of the tanner's
three inputs. On this branch that list is empty. The bookbinder's row (#273) is another branch's
and joins the test when it merges. Of the existing crafts, only the bookbinder truly needs
leather. Harness, boots and scabbards are the saddler's, the cordwainer's and the sheather's,
and none of them is a trade here. The armourer was considered and left off. The leathers that
articulate a harness were a small, light, bought-in part. Measured before any of this batch, a
tanner requirement would have taken the armourer out of 5 of 44 towns in seed 7, 7 of 12 in
seed 11 and 11 of 21 in seed 42, gating a costed craft on a strap.

**Siting note.** The tanner was the trade every town wanted and no town wanted nearby. Tanneries
were put outside the walls and downstream of everyone, often by ordinance, because of the smell,
the lime and dung of the pits, and the fouled water. The engine cannot say this yet: a settlement
has no inside, no wall line and no downstream. The water gate is the part of it the engine can
express. The rest is recorded here, and on the tanner's arm of `Crafts.Own`, for when a town has
a plan. If it ever does, the tannery is the first trade to place, at the downstream edge, and
the first to name in a complaint.

## Measured: the grain and leather crafts across the panel (7 December 2026)

Recorded guildsmen of each trade as a share of all guildsmen, on the five-seed panel. "Before"
is 5bc114cd (#253, empty requirement table) at 300 years; "after" is this branch with all four
issues. The 1000-year column is after only (one long census was allowed). The base has no weaver
commit (#261), so no garments are in these worlds.

| Seed | Guildsmen 300y before / after / 1000y | Miller | Baker | Brewer | Tanner |
| ---: | --- | --- | --- | --- | --- |
| 2 | 138 / 135 / 412 | 0 → 2 → 11 | 11 → 9 → 28 | 0 → 0 → 0 | 0 → 0 → 0 |
| 7 | 247 / 247 / 2113 | 21 → 21 → 192 | 10 → 10 → 138 | 6 → 6 → 61 | 15 → 15 → 115 |
| 11 | 212 / 212 / 695 | 18 → 18 → 51 | 18 → 13 → 45 | 2 → 0 → 7 | 6 → 7 → 21 |
| 42 | 252 / 260 / 1372 | 11 → 14 → 90 | 22 → 20 → 144 | 1 → 1 → 22 | 15 → 14 → 48 |
| 99 | 173 / 173 / 1912 | 11 → 11 → 170 | 4 → 4 → 131 | 7 → 7 → 61 | 11 → 11 → 124 |
| **Panel share** | 1022 / 1027 / 6504 | 6.0% → 6.4% → 7.9% | 6.4% → 5.5% → 7.5% | 1.6% → 1.4% → 2.3% | 4.6% → 4.6% → 4.7% |

Where the gates stand (living settlements at the end of the run, `Crafts.Supports`):

| | 300y before | 300y after | 1000y after |
| --- | ---: | ---: | ---: |
| Miller sites (of them horse mills) | 190 (0) | 217 (27) | 433 (81) |
| Baker towns | 129 | 128 | 326 |
| Towns meeting all four brewing conditions | 95 | 94 of 133 (70.7%) | 233 of 332 (70.2%) |
| Tanneries (hides and water but no bark) | 193 (3, not yet gated) | 189 (2) | 336 (23) |

The brewing fraction by seed, after, at 300 / 1000 years: seed 2 0 of 7 / 0 of 4 (no falling
water at all), seed 7 38 of 44 / 109 of 147, seed 11 2 of 15 / 3 of 16, seed 42 6 of 19 / 15 of
46, seed 99 48 of 48 / 106 of 119. Taking the conditions in order, water binds
most. Of the 99 towns at 1000 years that miss at least one: 6 have no grain, 81 have grain but no falling water, none fails on fuel alone, and 12
have the other three but no cooperage.

Women at 1000 years: 81 of 151 brewers (53.6%) and about 50.6% of all guildsmen. At 300 years
the panel has only 16 brewers (4 women), and that difference is the draw, not a weighting.

What moved, and why:
- **Miller.** Up by the horse mills: 27 towns at 300 years and 81 at 1000. Seed 2, which had no
  miller anywhere before, keeps one in every grain town (11 recorded by 1000 years).
- **Baker.** Practically unchanged where it stands. One grain town lost its bakers to the fuel
  gate (seed 11). The recorded share fell 0.9 points at 300 years (65 to 56),
  which is within a re-drawn history (−5 in seed 11, the seed whose town weights changed most:
  8 of its 14 grain towns gained a horse mill). At 1000 years bakers are 7.5% of
  guildsmen, second to the miller among these four.
- **Brewer.** The same towns as before, by construction; see #271.
- **Tanner.** Bark bites little at 300 years (2 places, seed 11) and more at 1000 (23 places, 19
  of them in seed 42). The share holds at
  4.6–4.7%.

**One existing test fails on a thin sample:** `CraftTests.EveryCraftTheGroundSupportsIsPractisedSomewhere`
now finds the glassblower supported (15 places) and never practised at 300 years. At 5bc114cd the
whole panel bound only 2 glassblowers, both in seed 42. Nine of the panel's 16 glass towns are
grain towns with no falling water, so the horse mill adds a miller's weight to exactly those
towns, and the miller commit alone is enough to redraw those two figures. The test was not
widened and the horse mill was not tuned to it. A learned craft bound twice in five worlds needs
a longer horizon or a larger weight, which is the glassblower's question, not the mill's.

Expected failures not re-grounded here: the seed-42 golden (`GoldenExportTests`) moves, since
assignment draws over different weights; see the report. No existing statistical test was
widened.

## The bookbinder: books are copied only where a binder can be reached — issue #273 (7 December 2026)

`Tomes` was the most developed system in the engine, and nothing in it was made of anything. A scribe
looked at an exemplar and a copy appeared in another town. The bookbinder was a craft with a gate
(hides, a town, wealth), and no binding ever depended on it.

**The gate.** The bookbinder is now the fourth learned craft, on the practice machinery of #251. It
needs four things:

- the knowing, as a `PracticeHolding` (new `Supply.Bookwork`);
- a house to work for (new `Supply.Library`): a temple, church or monastery at the town, a
  monastery out in its region (the same reading `Tomes.HasScriptorium` makes), or books the town
  keeps (an extant tome held there, or a surviving copy). Shrines and sanctuaries do not count,
  because neither keeps a book room;
- a town of wealth;
- the tanner, through `Crafts.Requires` (#253). Parchment is leather with a different finish. The
  binder does not restate the tanner's gate; it follows whatever the tanner stands on. Paper (rag
  and water) is not modelled, so parchment is the only material.

Both new `Supply` fields are at the end with defaults of `false`, so every existing `new Supply(...)`
still compiles. `Library` is read only at town tier and above, because it walks the world's holy
sites and books.

**Roots.** Every founding capital whose own ground would keep a tanner holds the craft from the
founding (`BookFoundingShare` = 1.0). A seat holding it binds nothing until it has a temple, a
monastery or a book. At the goldsmith's half share, seed 42 drew no root on any of its three seats
with a tanner's ground and copied no book in 300 years, against 67 copies before. The seat is where
a realm's first books are written. What has to be learned is every town after the seat.

**Spread.** The goldsmith's 2% a year per route (`BookSpreadChance`), plus carry by a recorded binder
who moves, unchanged. There is also a second kind of root beside the shipwright's (#259): a town with
a scriptorium, holding no binders but with the binder's ground, comes to the craft on its own at 1% a
year (`BookArisingChance`). This runs on its own fork keyed on the town, the year and the craft, so
the shipwright's rolls do not move. The chronicle says it came "in its own scriptorium".

**Copying has a geography.** `Tomes.Distribute` now copies a work only from an exemplar town that
reaches a binder: its own binders, or a town one live route away that keeps them. That is the same
single hop a craft's materials travel. Any other town keeps its books but cannot reproduce them, and
other towns can still copy the work from elsewhere. Every exemplar town is still kept out of the
destinations, so a town that has lost its original can receive a copy later, but no town receives a
second one. Who binds for whom is read once per town per year. The annual copy chance and the route
scoring are unchanged, but they are read over the copying towns only.

**Illumination.** `TomeCopy.Illuminated` (exported as `illuminated: true` and absent when plain).
A copy can be illuminated only if the binder's town also keeps goldsmiths (`Crafts.Supports`, the
knowing included), because gold leaf is a goldsmith's work. Where it does, the copy is gilded with
chance 0.20, or 0.40 for a religious work. This runs on its own fork (`tome.illumination`, keyed on
the work and the year), so it changes nothing about where or whether a copy is made. The
`ArtifactCopied` event carries `manner = "illuminated in gold and colour"`, which the narration
appends. A plain copy's event is unchanged. This is the smallest representation that lets the
record tell a treasure from a working text. Who did the gilding (a named illuminator, a sister
craft) is not modelled.

**Measured** on the five-seed panel at 300 years, before → after (the "before" is the base commit
5bc114c):

| Seed | Tomes | Works copied | Copies | Illuminated | Towns keeping binders (end) | Towns holding the craft (ever) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 19 → 17 | 18 → 0 | 31 → 0 | — → 0 | 4 → 0 | — → 0 |
| 7 | 34 → 29 | 30 → 23 | 54 → 41 | — → 8 | 42 → 19 | — → 21 |
| 11 | 30 → 21 | 25 → 11 | 59 → 24 | — → 4 | 13 → 3 | — → 4 |
| 42 | 35 → 34 | 31 → 14 | 67 → 30 | — → 4 | 20 → 4 | — → 6 |
| 99 | 24 → 24 | 19 → 18 | 40 → 38 | — → 8 | 46 → 15 | — → 18 |
| **All** | 142 → 125 | 123 → 66 | **251 → 133** | 24 | | |

**This is a calibration change, and it is large.** Panel copy volume falls 47% (1.77 → 1.06 copies
per tome), and the share of works ever copied falls from 87% to 53%. Before this change, "towns
keeping binders" was the bare hides-town-wealth gate, and no copy depended on it. "Before" holdings
are dashes because the craft was not learned.

- **Seed 2 copies nothing.** No town in the world supports a tanner (hides and water power), so no
  binder can stand there. This is the requirement chain working: a dry world with no tannery has no
  parchment. It depends on the tanner's gate, which is being refined separately. If that gate widens,
  this row follows it with no change here.
- Seeds 7 and 99 barely move, because their realms' seats have the tanner's ground and the craft
  spreads along their roads. Seeds 11 and 42 lose half their copies: fewer roots, and towns that
  hold books far from any binder.

`FlavourTests.TomeCirculationIsCommonButBounded` (seeds 1–8; bands 0.45–0.90 of works distributed,
0.70–2.60 copies per tome) still passes unchanged, as does `MostSystemsLeaveATrace` (copies > 0
across its seeds).

**At 1,000 years** (after only; one census was allowed and the base was not re-run at this length):

| Seed | Tomes | Works copied | Copies | Lost with their towns | Illuminated | Towns keeping binders / holding / ever held | Towns / living settlements |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 43 | 0 | 0 | 0 | 0 | 0 / 0 / 0 | 3 / 18 |
| 7 | 233 | 197 | 399 | 160 | 93 | 49 / 51 / 103 | 146 / 211 |
| 11 | 60 | 30 | 62 | 28 | 11 | 4 / 5 / 8 | 16 / 58 |
| 42 | 161 | 80 | 170 | 55 | 40 | 14 / 15 / 25 | 47 / 93 |
| 99 | 192 | 155 | 338 | 139 | 86 | 48 / 51 / 120 | 125 / 159 |

Over a millennium the craft is a history rather than a given: seeds 7 and 99 hold it in about a third
of their towns, after it reached a hundred-odd towns and lost about half of them again. Seed 11 never
holds it in more than five. 230 of 969 copies are illuminated (24%), and the rest are working texts.

**Tests moved.**

- `ShipwrightTests.AHarbourCityMayComeToTheCraftOnItsOwn` asserted that every `Arose` holding is a
  shipwright. The binder now arises too, so the test reads shipwright arisings only. Every assertion
  about them is unchanged. `BookbinderTests.BindingArisesOnlyInAScriptorium` covers the binder's.
- `ClaimTransmissionTests.ADestroyedCopyStopsCarryingAndStaysInTheRecord` failed with "a reading was
  lost in 178 on a copy made in 183" (seed 11). The engine is right. The Testament of Asculenses was
  held as the original at set:6 until it was plundered to set:3 in 177. The realm lost the reading in
  178 ("the original work left the realm"). In 183 a copy from another exemplar reached set:6. The
  test matched the loss to a copy by settlement alone, so it took the later copy as the loss's seat.
  It now skips a change whose only copy in that town is later than the change when the original was
  held there by then. A town holding a work twice, original then copy, was always possible; this
  change made it happen on the panel. Every other assertion is unchanged.
- `GoldenExportTests.StandardWorldMatchesItsCommittedFingerprint` fails as expected; the pin is the
  lead's to move.

**Left out, and why.** Commissioning a new book does not ask for a binder. The issue's acceptance
asks only that copying depend on one, and gating authorship would move the realm-chronicle and
claim-registering works that #148's transmission rests on. That is a follow-up if a book's first
binding should be costed too. Paper, literacy (#237) and printing are out of scope.

## The remaining crafts together: what only showed when they met — issues #257, #258, #262, #263, #268–#274 (8 December 2026)

The eleven crafts above were built in six groups at once, each on its own branch over the #253 seam
and the weaver (#261), and picked onto one branch in the order salter, apothecary, dyer, carpenter,
wheelwright, mason, miller, baker, brewer, tanner, bookbinder. Every textual conflict was two groups
appending to the same list — a `Supply` field, a learned craft, a `Requires` row, an `EventKind` —
and was resolved by keeping both. What follows is what the groups could not see from their own
branches.

**The requirement table composes.** `Requires` now holds rows from four groups: dyer → weaver;
cooper, shipwright, miller → carpenter; wheelwright → carpenter, smith; baker → miller; brewer →
miller, cooper; bookbinder → tanner. Because `Weight` walks the rows, chains nobody wrote by hand
hold: a baker falls when no timber reaches the town (miller → carpenter), a brewer's casks go with
its fuel (cooper → carpenter, and fuel is wood), and a binder stands only where a tanner's hides,
water and bark do. `CraftTests.RequirementsFormNoCycle` holds over the combined table.

**A work does not levy its master.** The mason as first written raised a master through `Levies`
for every wall and great house. Combined with the other crafts the full suite caught it three ways —
the levy's 1% ceiling (seed 7 at 4.04%), a levied mason who made no object, and a seed-42 ring that
named no maker because the mason had spent the town's one levied place. A work now names a recorded
master only; see *Changed at integration* under #257.

**Narrowed: the apothecary's deathbed.** Every plague death counted as a deathbed, which wrote the
same company beside each victim, 10,657 times in the 1000-year panel, beside the one
`PlagueAttended` line already saying so. A deathbed is now a death in power from age or illness.

**Units.** `Region.Temperature` is in degrees Celsius. The salt-pan gate read it as a share (`> 0.60`)
and now asks for a coast above 12 °C; the timber gate's `> 0.20` turned out to mean "above freezing"
and is kept and documented. `DisasterSystem` has a similar `Temperature > 0.3` comparison, left
untouched here and named as its own question.

**Salt and seed 2.** At 300 years the salt requirement on fishing cost seed 2, a cold, saltless
island world, 45% of its people. On the integrated engine at 1,000 years seed 2 holds 16,908 people
against 16,225 before the batch: the loss is a passage, not the world's fate. The cold-coast
alternative — stockfish dried in the wind, as the salt section names — stays a follow-up; the issue
makes the catch depend on salt, and the long run does not ask for the exception.

**Measured: 1,000 years, five-seed panel, before (seam and weaver) → after (all of it).**

| Seed | Population | Chronicle events | Deaths (mean age) | Tome copies (illuminated) | Masters named / works journeys | Deathbeds / plague attended | Dyed garments |
|---:|---|---|---|---|---|---|---:|
| 2 | 16,225 → 16,908 | 38,314 → 32,199 | 3,321 (42.6) → 3,000 (43.2) | 74 → 0 | 0 / 0 | 303 / 36 | 0 |
| 7 | 428,060 → 431,005 | 157,252 → 160,262 | 15,806 (42.5) → 14,803 (42.4) | 385 → 297 (62) | 14 / 10 | 1,691 / 694 | 4 |
| 11 | 55,439 → 43,853 | 60,184 → 50,542 | 5,077 (43.9) → 4,594 (43.5) | 142 → 92 (22) | 4 / 3 | 335 / 77 | 0 |
| 42 | 130,137 → 119,515 | 85,990 → 71,770 | 7,990 (43.5) → 6,931 (43.7) | 250 → 129 (22) | 11 / 9 | 1,041 / 227 | 0 |
| 99 | 337,657 → 370,240 | 177,116 → 171,707 | 15,832 (42.5) → 14,575 (43.5) | 384 → 325 (89) | 6 / 5 | 1,890 / 663 | 0 |

- The chronicle does not grow: four of five worlds write fewer events, and the apothecary's lines
  are about one in a hundred of seed 7's.
- Copying falls by a third (1,235 → 843), all of seed 2's for want of a tanner; a fifth of what is
  copied is illuminated.
- Living guildsmen by trade: the weaver is still the commonest at 12.3% (15.3% before), under the
  25% ceiling. The wheelwright rises from 1.0% to 5.0% (junctions and markets, not towns), the miller
  from 7.0% to 11.1% (horse mills). The dyer (2.1% → 0.8%), the bookbinder (1.7% → 0.4%) and the
  salter (1.7% → 0.0% living, 18 ever) become the rarities their gates say they are.
- Masters named on works fall from the mason section's 300-year count once the levy no longer raises
  them: 35 named across the panel in 1,000 years, 27 of them called from another town.
- Population moves both ways, from −21% (seed 11) to +10% (seed 99), with mean age at death within
  a year everywhere. The census cannot separate the crafts' share of seed 11's fall from the
  divergence every change brings; seed 11 is the world where the warmth gate takes the most salt
  towns (19 → 11 at 300 years), which makes it the first place to look.

**Tests the combination moved.** Seed-42 golden: `bfc5c794…`, regenerated and stable on a second
run. Re-grounded or made seed-independent:
- `TravelTests.DelayedDepartureBelongsToTheVentureThatEventuallyMadeTheTrip`: none of seeds 1–160
  carries the case any longer; three of 161–480 do, and seed 288's (a wound in year 24) is pinned.
- `WeaverTests.LosingTheWoolHinterlandEndsTheLoomAtOnce` and
  `CraftTests.EveryCraftTheGroundSupportsIsPractisedSomewhere` keep the panel and, only while the
  thing they look for has not turned up, go on to further seeds — the glassblower, recorded twice on
  the panel before the batch, is the craft the second one waits for.
- `CraftRequirementTests.NoRequiredCraftHasATierFloor` asks the gate of a village of each trade
  instead of sampling seed 42.
- `MillerTests`, `BrewerTests`, `CarpenterTests`, `TravelTests.AJourneyNamesWhatItWasFor` and
  `LifeStoryTests.EveryJourneyIsAStepInAnUndertakingWithACausalEnding` state the chains and the
  `Works` journey the groups wrote without seeing each other's.

**Export.** Schema 68, one bump for the batch: `ArtifactKind.Clothing`, `Artifact.Dyed`,
`TomeCopy.Illuminated`, `JourneyKind.Works`, and `EventKind` `WorkRaised` (360), `DeathbedAttended`
(380) and `PlagueAttended` (381).

## A cold coast keeps its catch without salt — the #272 follow-up (9 December 2026)

The salter (#272) made a fishing town's catch depend on salt reaching it, and named the cold coast
as the follow-up: stockfish was dried in the wind on racks and never saw salt. Seed 2, a cold
island world with no salt ground anywhere, carried the full drag in every fishing town. This
settles that.

**The rule is one predicate.** `Crafts.DriesInTheWind(Region)` holds on a coast below
`DryingCold`, 6 °C. `Supply.WindDries` carries it. `Crafts.Serves(Salter, …)` is now
`SaltReaches || WindDries`, so a cold coast meets fishing's salter requirement as salt reaching the
town would. The salter's own gate is untouched: no salter is bound off salt ground, and
`HasSaltGround` does not move.

- *The coast is the wind.* `Region` has no wind field, and the racks stood on open shore in the sea
  wind wherever stockfish was made. A harbour-exposure proxy would fail the data anyway: Eretrick,
  a tundra fishing town on seed 2, has harbour 0.75.
- *No floor.* Below freezing the rack freeze-dries what the wind does not, which is how the Arctic
  kept fish too. The coldest fishing town on the panel stands at −8.1 °C.
- *The route term follows.* `TradeRouteSystem.Salt` pulled a fishing town toward salt at 1.0
  "because its trade stands on salt". A town whose catch dries in the wind now pulls at the table's
  0.5. Without this the term would contradict `Serves`. Only seed 11 has a cold fishing town and a
  salt town on the same map, so only seed 11 feels it.

**Why six degrees.** `Region.Temperature` on settled coasts, five-seed panel:

| Seed | Settled coastal regions at 300 y (<−2 / −2–2 / 2–4 / 4–6 / 6–12 / ≥12 °C) | Fishing towns at 300 y, °C |
| ---: | --- | --- |
| 2 | 4 / 2 / 2 / 0 / 1 / 0 | −8.1, −5.3, −2.4, 0.2, 0.4, 6.1 |
| 7 | 0 / 2 / 1 / 0 / 1 / 5 | 3.5, 12.2 |
| 11 | 2 / 1 / 1 / 1 / 3 / 16 | −3.5, −2.6, −0.6, 3.1; then 10.8 and up |
| 42 | 0 / 0 / 2 / 0 / 7 / 12 | 9.1, 15.3, 17.7, 20.7 |
| 99 | 0 / 0 / 0 / 1 / 3 / 9 | 18.7 |

- The settled coasts split in two. The nearest fishing towns on either side, at 300 or 1,000
  years, stand at 3.5 °C and 6.1 °C, so any line in that gap gives the same panel. The line is not
  a knife-edge a town balances on. Six is chosen within the gap for the next two reasons.
- Six is the classifier's own boreal line: taiga, tundra and cold steppe below, temperate at and
  above.
- It is also the history. Lofoten, Finnmark and Iceland dried stockfish at means of about 0–5 °C.
  Bergen, at 7–8 °C, sold it and did not make it.
- It leaves seed 2's largest fishing town out. Placentiae sits at 6.1 °C on grassland and still
  needs salt. A 6.5 °C line would rescue it, but that would fit the rule to the outcome.

**Measured: population and fishing population, before → after.** *Before* is
`leo/remaining-crafts`. It was reproduced exactly by running this change with the predicate forced
false: all ten census lines matched.

| Seed | 300 y population | 300 y fishing (towns) | 1,000 y population | 1,000 y fishing (towns) |
| ---: | --- | --- | --- | --- |
| 2 | 15,460 → **20,432** | 10,515 (6) → 14,165 (6) | 16,908 → 15,901 | 9,295 (4) → 14,560 (7) |
| 7 | 133,896 → 136,682 | 8,585 (2) → 10,138 (2) | 431,005 → 421,183 | 4,156 (2) → 5,006 (3) |
| 11 | 53,699 → 54,469 | 28,305 (13) → 25,839 (11) | 43,853 → 47,722 | 23,027 (11) → 25,987 (13) |
| 42 | 81,572 → 81,572 | 10,161 (4) → 10,161 (4) | 119,515 → 119,515 | 23,879 (14) → 23,879 (14) |
| 99 | 188,534 → 188,534 | 635 (1) → 635 (1) | 370,240 → 370,240 | 2,522 (1) → 2,522 (1) |

Seeds 42 and 99 have no fishing town below 6 °C, so their histories do not move. The seed-42 golden
stays `bfc5c794…`, and `make golden` is stable.

**Seed 2, century by century.** The 1,000-year cell alone reads as a loss, so the trajectory was
measured too (`Long(2) with { Years = n }`):

| Years | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | 1,000 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Before | 6,841 | 15,223 | 15,460 | 17,885 | 18,498 | 14,833 | 13,596 | 11,656 | 14,095 | 16,908 |
| After | 10,398 | 17,728 | 20,432 | 20,706 | 19,216 | 15,583 | 16,618 | 15,986 | 14,925 | 15,901 |

- Seed 2 is ahead at every century up to 900 years. Averaged over the ten checkpoints it holds
  16,749 people against 14,500 (+15%).
- Its fishing population is ahead at every checkpoint, the thousandth included.
- The 1,000-year total falls in a downswing of a world that swings by a quarter between centuries on
  its own: before the change it moved by a fifth from 500 to 600 years, and again from 800 to 900.
- The 45% the salter recorded at 300 years was measured on the salter's own branch, before the
  other crafts joined it. This engine has no pre-requirement figure to set beside it, so the gain
  here (+32% at 300 years) is not stated as a share of that loss.
- The world leans on its fishery. At 1,000 years 92% of seed 2's people live in fishing towns,
  against 55% before, and it keeps seven fishing towns rather than four.

**Seeds 7 and 11.** Seed 7 has one cold fishing town, Inchcleran at 3.5 °C (4,826 → 6,225 at 300
years). The total stays within 6% of before at every century except 800 years (+19%), and ends 2%
down. Seed 11 moves through both the
shortfall and the route term. The trajectory runs either way by century, from −26% at 800 years to
+25% at 500. The census cannot separate this change's share from the divergence any change brings.

**Tests.** `SalterTests.AColdCoastKeepsItsCatchWithoutSalt` checks the predicate and `Serves` on
stated ground. It then takes every living saltless coastal town in seed 11, makes it a fishing town,
and cuts its routes. Each cold coast (6) carries no shortfall and each warm one (10) carries all of
it. `AFishingTownsCatchNeedsSaltToReachIt` no longer expects a cut-off cold coast to fall short.
SalterTests, CraftTests, CraftRequirementTests, SpecializationTests and GoldenExportTests pass:
24 of 24.

**Left out.** Boiling sea water over fuel, the other northern way to salt, stays out. It would make
salt, which is a salter's gate question rather than a fishing one, and it would put salt towns on
cold coasts that the route term would then read.

## Killing winters and fire seasons read temperature in degrees (9 December 2026)

`Region.Temperature` is a mean in degrees Celsius, and has been since the scaffold:
`ProceduralTerrainSampler.TemperatureAt` blends 29 °C at the equator to −17 °C at the poles, adds
variance and subtracts a lapse rate. `DisasterSystem` was written against it as if it were a share
in [0, 1]. A killing winter needed `Temperature <= 0.3` and was at full strength at 0 °C. A fire
season ramped from 0.35 to 0.85, so it was full for any place above 0.85 °C. The salt-pan gate had
the same mistake and is fixed on the crafts branch (`PanWarmth = 12.0`). A grep of
`src/HistoryEngine` finds no other comparison of a region or terrain-sample temperature against a
fraction on main. `Biome.cs` and `Seasons.cs` already work in degrees. The timber gate
(`> 0.20`) is left to the crafts branch, which kept it as above freezing.

**What the panel's temperatures look like.** Across the five seeds at 300 years, 279 regions were
ever settled. Their mean temperature runs from −8.6 °C to 28.2 °C, with p5 0.4, p10 3.5, p25 7.9,
median 13.2, p75 17.9 and p90 21.6. 48 of them (17%) lie below 6 °C: 35 taiga, 10 tundra and 3 cold
steppe. The old winter gate reached only the 14 below 0.3 °C, so 34 boreal settlements had no
winter hazard at all. The old fire ramp gave about 95% of settled places full warmth, so wildfire
was a test of dryness alone.

**The new bounds sit on lines `BiomeClassifier` already draws**, so the disaster reads the same
climate the map is coloured by:

- `WinterMildest = 6.0`: the taiga line. Above it, no killing winter.
- `WinterKilling = -2.0`: the tundra line. The taiga band is the ramp, so a settlement at the
  boreal edge carries a small risk and one on the tundra carries the full 0.55.
- `FireSeasonNone = -2.0`: also the tundra line. Every burnable biome lies above it, so warmth
  scales the fire season and never gates it. Whether there is anything to burn stays the biome's
  question.
- `FireSeasonFull = 20.0`: the tropical line, where dry land becomes savanna.

The hazard weights (0.55 and 0.75) and the rainfall ramp are unchanged.

**Measured** on the five-seed panel at 300 years (`TestWorlds.Standard`), recorded disasters by
kind, before → after:

| Seed | Earthquake | Flood | Storm | Wildfire | Killing winter | Total | Court deaths |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 0 → 0 | 0 → 0 | 3 → 2 | 1 → 0 | 5 → 8 | 9 → 10 | 0 → 0 |
| 7 | 3 → 3 | 15 → 15 | 2 → 2 | 4 → 3 | 0 → 0 | 24 → 23 | 1 → 1 |
| 11 | 1 → 2 | 0 → 0 | 6 → 6 | 10 → 5 | 4 → 4 | 21 → 17 | 5 → 6 |
| 42 | 2 → 3 | 1 → 1 | 8 → 6 | 2 → 0 | 0 → 0 | 13 → 10 | 3 → 4 |
| 99 | 1 → 2 | 26 → 26 | 3 → 3 | 1 → 0 | 0 → 0 | 31 → 31 | 7 → 7 |
| **All** | 7 → 10 | 42 → 42 | 22 → 19 | 18 → 8 | 9 → 12 | 98 → 91 | 16 → 18 |

No eruption occurs in either run. The counts are chronicle entries, so a small strike on a hamlet
that took fewer than eight people is not in them.

The characteristic hazard of each settled region (the one `Worst` picks) moves the same way.
Wildfire falls from 83 regions to 65, and killing winter rises from 13 to 21. Earthquake goes 52 → 56,
flood 74 → 76 and storm 52 → 56, as temperate places whose fire season shortened pass to the next
danger on their ground. Five regions have no hazard in either run. The settled sets differ by a few
regions between runs because the histories diverge.

**Wildfire halves, and that is the point.** It had been the characteristic danger of 30% of
settled regions only because the warmth term was always 1. It now concentrates where the land is
both dry and warm: seed 11, the warmest panel world (settled median 20 °C), keeps five.
Temperate seeds 42 and 99 lose theirs to storms, earthquakes and floods. Seed 2, a cold world with
every settlement below 6.1 °C, turns its two boreal fire regions into winter regions, and its
killing winters rise from 5 to 8.

`FlavourTests.DisastersMatchTheGroundTheyStruck` now reads the four constants instead of
repeating the old fractions.

**Measured on main, landed on the crafts.** The change was made and measured on main, where seed
42 produced `12aebff9…` and the delayed-departure case in `TravelTests` left seed 50 for seed 8
(a 160-world scan found it in seeds 8 and 38). It lands stacked on the remaining crafts
(#257–#274) and the cold-coast catch, which re-grounded that fixture on seed 288 first. On the
combined history seed 288's case still stands — fig:25, wounded in 24 and kept home in 25 — so
the fixture stays there, and the seed-42 pin is
`40dbf41672c9e71f4227176c7ff26cd4ae012f81ec8f5d11ba296041b2de91a9`, stable across two runs. The
full suite on the combined history passed 804 of 805. The one failure was
`MortalityTests.ExceptionalDeathsAreReachableButRemainExceptional`: the crafts had left one
Poisoning on its panel (seed 14), and this change took it. A 60-seed sweep before and after
found the rate unmoved — 16 Poisoning deaths in 14 seeds against 18 in 14, 27 and 29
Assassinations, exceptional deaths 12.4% and 12.7% of about 90,100 — so the panel is resampled
to 6, 12, 15, 16 and 33, three of which carry a Poisoning on their own.

## Four misreadings on a figure's page (9 December 2026)

A read of seed 42's figure pages found four ways a correct history was told wrongly.

**Relationship roles were read from the wrong side.** The engine records each directional bond
kind as the holder's own role: a mother's bond to her son carries `Parent`. The viewer labelled
the other person with it, so Amoshtaret's parents read "Child" and his mentor "Apprentice".
`otherRole` in `types.ts` flips the four pairs (parent/child, patron/client, mentor/apprentice,
guardian/ward) wherever a label sits beside the other person. `Betrayer` is already written from
the other side and passes through. The engine's meaning of the flags is unchanged.

**A cause of death has to read after "of".** `Hardships.Detail` already set this rule, but battle
deaths still carried "at Third Siege of…" and duel deaths "over an accusation…". They read "died,
of at…" and "was slain, of over being passed over for a post". They now read "wounds taken at
the Third Siege of…" and "wounds taken in a duel over…". `ChronicleProseTests` checks the rule
across the panel, with executions exempt because their detail says why. Because those causes now
say how, a relative's page says "died" for battle and duel deaths. "Was slain" is kept for
assassination, poisoning and execution, where the cause names the hand.

**"Bred to" is said only of the young.** It was the third member of the numbered
`OccupationTaken` family, chosen by hashing the event id, so an eparch of 39 "was bred to office".
It is now the `young` voice, alongside "was put to", and goes only to careers entered by
`MajorityAge + 4`. Adults keep "took to" and "turned to". Because the numbered family shrank
from three wordings to two, some adult lines change wording. On seed 42, two annals that quote
the chronicle changed wording, and nothing else in the export moved.

**The standing sentence lower-cased its pronoun** after an interpretation line, which always ends
with its own full stop: "…long and faithfully. he was still carrying…".

The simulation did not change. Seed 42's export was compared against the previous engine with
the reworded strings and the new `voice` key normalized away: figures, events, wars, series and
every other section matched, and only the two annals' quoted lines differed. The seed-42 pin
moves from `40dbf416…` to
`3bbed2bfde746163812b3723a9c1b59419fa0f5bbc6867524d94a3b5602057d2`. The full engine
suite passed 807 of 807, and the viewer's 150 tests passed with one skipped.

## Names by sex, from a stock, with bynames for namesakes (9 December 2026)

**Women and men are named from different lists.** Each corpus had a single `[given]` section
with women's names appended to men's, so a woman could be called Krasomir and a man Atilia. Each
file now has a `[given.female]` section, filled out to at least forty names per family, and
`NamingLanguage` trains a men's and a women's model alongside the mixed one. Houses, shrine
dedicatees and the lexicon's samples still use the mixed model: a family name comes down from
both parents, and a sample of a tongue should not be half of it. A few names were in the wrong
half (Ainnle and Codal are Ulster men; Ainikki, Mielikki and Tellervo are Finnic women). They
were moved.

**People are named from a stock, picked evenly.** The order-3 walk on one family's sixty names
can only produce forty to a hundred and eighty new names. It also takes the likeliest path
again and again, so a Slavic culture had 92 names for 245 people and twelve Jaroslavs.
Each language now settles a stock of 200 distinct names per sex from a stream forked off its seed,
and a figure picks evenly from it by id. A name is still a pure function of id, sex and language.
The women's stock excludes anything in the men's.

To fill 200, the stock is walked loosely. At each letter there is a 15% chance the next letter
is chosen from the last two letters instead of the last three, after the first two letters. A
loose walk must also end on a three-letter ending some training name of that sex ends on,
because a pair can end anywhere and gave women's names like "Mstisla". Plain order 3 everywhere
else is untouched: looseness zero draws nothing extra. At 0.3 the names start breaking off
mid-word.

**A strict walk no longer returns a real name when it can only recall.** After 24 walks that each
reproduced a training name, `Generate` used to hand back the last one regardless, so a Latin house
could be named Caelius. It now tries a loosened walk before the length-forcing fallback. This
surfaced because the longer Latin list (Aemilius beside Aemilia) recalls more often.

On the 400-year review world: 1,391 distinct names instead of 911, the commonest borne by 6
instead of 34. Figures sharing a name with a contemporary of their culture fell from 908 to 466.

**The viewer tells namesakes apart.** A namesake is a figure who shares a name with someone of
their own culture alive at the same time. Such figures get a byname in the figure list, the
page header and the link tooltip. The byname is the first of these that no namesake shares:
epithet ("the Bold"), parent ("daughter of Pratislav"), birthplace ("of Gradets"), trade ("the
smith"), and failing those the birth year. Names a reader would see are compared, not ids, so
two fathers both called Miroslav tell nobody apart. Trade was added after measuring: most
people are born in the capital and few grown arrivals have a recorded parent. Without trade,
78 of the 466 fell through to a birth year; with it, 11 do. French nouns take the figure's sex
("la soldate").

The simulation did not change. Seed 42's golden export was compared against the previous engine
with each figure's name mapped to its new one. Both have 1,566 figures and 13,531 events, and
nothing else differed except text built from names: house names, regnal numerals (different
names make different runs of namesakes), war names that quote a ruler, shrine dedicatees and
annals that quote people. The seed-42 pin moves from `3bbed2bf…` to
`39fe2d0bfa9e8068ac8b8461523c5a3bd57e8143c60dfe9e488ffa0bec4b276c`.

## A circle of realms shows who fought whom (24 December 2026)

The Wars page and the realm pages draw wars as arrows between realms, with a year slider. The idea
comes from `WarfareGraph.vue` in [LegendsViewer-Next](https://github.com/Kromtec/LegendsViewer-Next)
(MIT). No code was taken: that view relies on Vue and three graph libraries, and a world has few
enough realms for a plain circle in SVG. The reasoning is in
[the design](design-war-graph.md).

**Allies stand apart.** On seed 7 two realms were named in wars without ever being a main opponent.
They have no arrow, and calling them "never at war" would contradict their own pages, so they are
listed under the circle as allies.

## Which town knew which craft, in the file and on the page — issue #210 (24 December 2026)

Schema 70 exports each settlement's `PracticeHolding`s as `settlements[].practices`. The events were
not enough to rebuild them: `PracticeArrived` names the source town as text and gives the origin only
through an English phrase. A realm still holds nothing, in the engine and in the file. The viewer works
out what its towns knew by crossing each holding with whoever held the ground that year. That is how a
craft gained by conquest shows at all, since nothing arrived and no event was written.

The Knowledge page used to stop when a world held no claim about the sky. Seed 42 holds none, so its
crafts would have been hidden. It now shows a crafts row whose only filled cell is Practice. Holdings
stay out of the claim record, for the reason `TheClaimRecordHoldsOnlyWhatAClaimNeeds` gives.

**Six learned crafts, measured** on the exports of seeds 2, 7, 11, 42 and 99 at 1000 years. The table
under #256 above was taken before later changes to these histories and is left as it was.

| Craft | Founding | Arose | Carried | Followed a route | Lost: abandoned | Lost: sacked | Lost: decline | Held at year 1000 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Goldsmith | 22 | 0 | 9 | 579 | 189 | 64 | 70 | 287 |
| Glassblower | 10 | 0 | 3 | 42 | 17 | 4 | 6 | 28 |
| Shipwright | 5 | 5 | 1 | 15 | 7 | 2 | 2 | 15 |
| Dyer | 8 | 0 | 8 | 179 | 70 | 10 | 16 | 99 |
| Apothecary | 18 | 0 | 12 | 541 | 183 | 50 | 55 | 283 |
| Bookbinder | 20 | 26 | 1 | 196 | 91 | 19 | 18 | 115 |
| **All** | 83 | 31 | 34 | 1,552 | 557 | 149 | 167 | 827 |

| Seed | Arrivals | Lost | Held at year 1000 | Towns that ever held one |
| ---: | ---: | ---: | ---: | ---: |
| 2 | 41 | 30 | 11 | 11 |
| 7 | 666 | 293 | 373 | 244 |
| 11 | 79 | 38 | 41 | 32 |
| 42 | 187 | 85 | 102 | 64 |
| 99 | 727 | 427 | 300 | 246 |

Crafts move along trade routes: 1,552 of 1,700 arrivals. Loss is common, 873 of 1,700. Seed 2 never
had a shipwright, a dyer or a bookbinder.

The simulation did not change. With `practices` and the schema number taken out, the exports of all five
seeds at 300 years, and of seeds 42 and 99 at 1000 years, are byte for byte those of the engine before.
The list adds 79 kB at most, to a file of 153 MB. The seed-42 pin moves from `3ee1e053…` to
`113ef6090fe11a02f19faefa2c6986870c93c7a04d43d22d2fe8eef4953c2fea`.

## A relationship keeps its past — issue #190 (24 December 2026)

The export carried each relationship as it stood at the end, so the viewer had to hide any that
changed after the year being read: about three quarters of them, for about three quarters of the
years they existed. Schema 71 adds `earlier`, the state at the end of each year that wrote to the
relationship.

**States, not differences.** Readings are clamped, so changes do not add up to what followed.
`FigureBond.BeginChange` sets the old state aside before anything moves, and is the only way to date a
bond: the setters are private. The two readings adjusted after the fact, the obligation a betrayal
clears and the fear a violent death leaves, then land on the present state with no special case.
Changes that moved nothing are kept, because "guardianship ended" is worth reading. Several changes in
one year leave one state, which is all a viewer that reads by year can use.

**Weddings.** The viewer dated a marriage from the start of the relationship, so friends who married
eleven years on were shown as married throughout. It now takes the first year the relationship had the
role. The count of rulers somebody knew also stopped including people who had not yet taken a throne,
which reading more past years would have made much more common.

**What it costs**, compact JSON and gzip at level 6:

| Seed | 300 years | gzip | 1000 years | gzip |
| ---: | ---: | ---: | ---: | ---: |
| 2 | 14.1 → 17.4 MB | +18.6% | 39.6 → 49.4 MB | +19.8% |
| 7 | 19.2 → 22.8 MB | +13.8% | 150.6 → 173.3 MB | +10.1% |
| 11 | 17.2 → 21.2 MB | +17.4% | 68.1 → 84.3 MB | +18.3% |
| 42 | 14.8 → 18.2 MB | +16.2% | 71.4 → 85.3 MB | +14.1% |
| 99 | 16.6 → 19.4 MB | +12.2% | 152.8 → 175.3 MB | +10.1% |

Zeros and the place are left out of past states. Rows without field names would cost about half as
much, and are left to #231, which proposes them for every large list at once.

The simulation did not change. With `earlier` and the schema number taken out, all ten of these exports
are byte for byte those of the engine before. The seed-42 pin moves from `113ef609…` to
`a1391e9b547c6d106b86cd00cca546375ea660432e51fe1a0c365f4bb8ac406f`.

## Craftsmen and scribes begin and finish works — issue #144 (24 December 2026)

No craftsman the chronicle was already following had ever made anything. On seeds 2, 7, 11, 42 and
99 at 300 years, all 41 makers named on an object had been raised to make it, because the town's
yearly roll decides that a thing is made and then looks for a hand. That roll stays, for work by
people nobody wrote down. `Commissions` starts from the recorded person instead.

**Three goals.** A master in a town may be asked for an object (2% a year) by the first who has a
reason: the ruler without regalia, an officer who fought within twenty years, a cleric of the town's
faith, somebody married within five years, an officeholder living there. A scribe in a town may begin
a book (0.3% a year) about a patron, mentor, friend or relative, the ruler failing those, or
a treasure the realm lost. A journeyman whose admission roll succeeds makes a masterpiece for one to
three years, and is admitted on it. No reason, no work, and the reason must be an event in the
chronicle.

**A work can fail.** It ends with its maker's death or removal, with the town, at its deadline, or
when a dead sponsor's heir will not pay. Work in hand counts against the town's three objects and
twelve books, or the limits would be passed as works end. Nobody begins a second work for ten years.

**A book asked for by a ruler, a priest or a merchant names the town's scribe as its author**, where
there is one, and the line that records the book is on both their pages. The asker was recorded as
author before.

Measured on the same five seeds, before and after:

| | Before | After |
|---|---|---|
| Objects | 53 | 70 |
| ...by a master already in the record | 0 | 16 |
| Books | 131 | 151 |
| Scribes who wrote one | 32 | 84 |
| Biographies | 43 | 72 |
| ...written by the person they are about | 15 | 8 |
| Masters admitted by their company | 230 | 180 |
| Guild adults with no goal in their life | 709 of 908 | 573 of 950 |
| Pilgrimages by guild members | 634 | 697 |
| Chronicle lines | 75,950 | 76,464 |

The accepted ceiling was half as many works again, so 79 objects and 196 books. Of 29 commissions
20 were finished, 31 of 44 books (one is still open), and 180 of 230 masterpieces (eight open). The
company refused 17 pieces. Death, removal and one deadline took 25 more, so 42 of the 222 judged or
ended were lost, under the one in five allowed. With 10% of pieces refused, 23% were lost,
so the rate was lowered to 6% and the company waits three years longer than a sponsor would.

**The share of adults with nothing of their own did not move: 47% before and after.** The design
expected the masterpiece to lower it. It cannot, because 209 of the 230 admitted masters already had
an office, a campaign or a wound, most often a seat in their guild. What fell is the number of
craftsmen who never had a goal. A lost treasure is a possible subject, but none of the 44 books
begun on these seeds took one.

The history of a given seed changes. The seed-42 pin moves from `3ee1e053…` to
`6d0179ec9987e2ad11f0ffac8bc19cef754b87e514e3ef96030d7b4dafee9a62`, once, for the whole issue.

## Lost things, and the people who go after them — issue #229 (24 December 2026)

A lost crown was gone for good, and the record did not say whether it had burned or was still lying
in the old palace. Now every loss has one of three fates. What is lost in a sack is destroyed or left
behind, half and half; what stood in an abandoned town was left behind; what was robbed on the road was
taken. Only what was left behind can return, and it returns as the same object.

**Two choices.** The people of a new town may come on what lies under it, rarely and by chance, and
quests go there too: most towns that were given up have another on the same ground later. What a
written people lost may return unless its history forbids it; those peoples are on another branch, and
the design says where the check goes.

**A seeker knows only what their tie proves.** Each thing left behind has 0.5% a year of calling
somebody: a descendant, then a friend, then a cleric or a scribe. They ask, read or travel one leg at
a time, and search once when the trail reaches the last town that kept the thing. A first search
succeeds one time in five, and each earlier one there adds one in ten, up to half. The trail is read
back from the steps of every earlier quest, so nothing is stored that a reader cannot see.

**Nobody of 55 or more sets out.** The first version sent the lowest id in a family, which is its
oldest member, and 36 of 131 quests ended in the seeker's death. With the limit, 9 of 103 did.

Measured on seeds 2, 7, 11, 42 and 99, all five together:

| | 300 years before | 300 years after | 600 years before | 600 years after |
|---|---|---|---|---|
| Objects | 70 | 70 | 260 | 258 |
| Books | 151 | 152 | 407 | 430 |
| Things lost (copies apart) | 48 | 48 | 255 | 241 |
| ...destroyed | not said | 4 | not said | 22 |
| ...left behind | not said | 41 | not said | 201 |
| ...taken | not said | 3 | not said | 18 |
| Found by chance | 0 | 0 | 0 | 5 |
| Brought back by a quest | 0 | 1 | 0 | 20 |
| Quests begun | 0 | 7 | 0 | 103 |
| ...failed | 0 | 4 | 0 | 70 |
| ...ended by the seeker's death | 0 | 1 | 0 | 9 |
| ...still open at the end | 0 | 1 | 0 | 4 |
| Chronicle lines | 76,464 | 76,355 | 238,890 | 241,123 |
| Export, MB | 82.04 | 81.89 | 230.47 | 232.99 |

The ceilings of #144 hold (79 objects and 196 books at 300 years). Of the 99 quests that ended, 20
succeeded, which is the one in five aimed for. There are 21 quests per world of 600 years where the
design guessed 25, unevenly: 3 on seed 2 and 38 on seed 99. Of 35 quests after a thing somebody had
already looked for, 9 succeeded.

**A world of 300 years shows almost nothing**, as the design warned: three of the five seeds have no
quest at all. **Most seekers belong to a great house**, 78 of 103, because crowns, jewels and arms
pass through those families; 25 ruled at some time in their life. No copy came back, because a copy
is sought only when nobody can read the work anywhere, and no reading returned with a book: a built
world proves both.

Schema 71. The history of a given seed changes. The seed-42 pin moves from `6d0179ec…` to
`171105b4dc73f27835b0729297db0cf7502091b8274c8f629882e5e9175dbb75`, once, for the whole issue: the
fates are written in the export, and a seeker on the road is not at home doing something else.

## Who can read — issue #237 (24 December 2026)

First step of the chain in `design-issues-237-242-books.md`.

**A share of each town can read, and what the town has decides it**: its size, trade, monastery, scribes and
books, by how far its realm honours learning. The share closes one fiftieth of the gap each year, so it moves
over decades. It is kept on the settlement, because a number worked out afresh each year would jump. No random
draw is made.

**A sack lowers it at once**, by the share of people lost, on top of losing the people themselves: clerks flee
first.

**Readers replace fixed bonuses in copying.** How likely a book is to be copied, and how many copies a realm
wants, follow its readers. The flat limit of five copies becomes one, plus one possible for every 400 readers
in the realm's towns, eight at most. That eight guards the size of the export.

**Books make readers and readers make copies.** Two bounds hold the pair: only eight books count towards a
town's share, and only eight copies are ever made. At 600 years, on seeds 7 and 42, no town passes 25%.

Measured on seeds 2, 7, 11, 42 and 99 at 300 years:

| | Before | After |
|---|---|---|
| Books | 152 | 152 |
| Copies | 188 | 268 |
| People who could read, by world | not known | 9 to 14% |
| Highest share in one town | not known | 24% |

The first version wanted a further copy half the time and made 323, over the accepted 290; three times in ten
holds it. Copies before are those counted for #144. Towns that keep a book read twice as much as towns of the
same size that keep none: 8% against 4%.

The yearly curve needs no new schema: a measure is a name the viewer already draws. The seed-42 pin moves from
`171105b4…` to `2f781cd79a6c8457981980563de0e4d8c2e14df75690fc5c72bdb36e0124c3c6`.

## A life is written by somebody, from something — issue #238 (24 December 2026)

A biography in a book was a list: born, held these offices, died. It read the same whoever wrote it.
It is now composed from the evidence, rules and selection behind a figure's own page, cut down to
what the writer could have had.

**Three bases.** A writer who knew the person is a `Witness`: up to four turning points, a few
friends, and years off by two at most when memory slips. A writer who did not, in a town whose books
name the person, works from the `Record`: two turning points, off by five. Anyone else has `Hearsay`:
one turning point, no dates of office, off by twelve, and a line that says little was known. The rolls
are still `Misremembers`, with more or less learning behind them. The basis is exported (schema 71).
A life that was itself hearsay is not a record, or a second scribe would know more than the book they
had read.

**Nothing secret.** `PublicRecord` holds the chronicle's lines about one person up to a year. A plot
counts from the year it came out, and a quarrel, a friendship or a betrayal once the chronicle tells
of it. A test takes the undiscovered plots out of the world and gets the same book, word for word.

**The page's sentences are not reused.** They speak of "the record" and "the chronicle" to a reader
outside the world. A scribe is inside it, so `WrittenLives` has its own, each one a plain template the
viewer can translate later.

Measured on seeds 2, 7, 11, 42 and 99 at 300 years, before and after:

| | Before | After |
|---|---|---|
| Books | 151 | 151 |
| Biographies | 72 | 72 |
| References in one, summed over its sections | 11.6 | 18.5 |
| ...counting each entity once | 9.5 | 10.7 |
| Characters in one | 311 | 567 |
| Witness, Record, Hearsay | – | 46, 1, 25 |
| Export, five files | 80.80 MB | 80.84 MB |

**One life in 72 rests on a record.** Most lives are asked for by kin, and the few towns that own a book
about a stranger mostly own hearsay. The basis works and is tested on a small case, but it will stay
rare until towns keep more books.

No draw outside the books moved: between the two exports of each seed, only the contents of
biographies and the schema number differ. The seed-42 pin moves from `6d0179ec…` to
`d55d90341954e357da18523d37e3c1c568a6bfd836db444c18a0330e5b44b722`, once.

## Books that teach a trade — issue #240 (24 December 2026)

A captain who stood at a siege, a master of ten years and a merchant with three good ventures can now
leave a manual. The first two decide once, between 45 and 55, if they can read at all, and the book is
then a `Composition` like any other. The merchant's replaces the itinerary they would have ordered, once.

**A practice, not a claim.** The issue asks for a claim in a practice register. `ClaimRef` is about the
sky and has a verdict, so a manual has a record of its own, `TomeTeaching`: the craft, and the sieges,
works or roads behind it. It gives no town a craft, since that would change what happens.

**One decision in a life.** Whether somebody reads, whether they would write and at what age come from a
fork of their own. Rolling them each year would have made everybody an author in the end. A master is
twice as likely to read as the town and an officer 0.7 times.

Measured on seeds 2, 7, 11, 42 and 99 at 300 years:

| | Before | After |
|---|---|---|
| Books | 153 | 165 |
| Copies | 272 | 288 |
| Siege manuals, craft manuals, route books | – | 4, 8, 9 |
| Itineraries | 41 | 30 |
| Manuals begun and not finished | – | 6 |

Both are measured with the houses of letters (#241) in place. A manual is copied once at most: whoever
wants a handbook of glazing blows glass. Copied like any other book, the manuals took the copies to 298,
over the accepted 290.

## Libraries and universities — issue #241 (24 December 2026)

Second step of the chain in `design-issues-237-242-books.md`.

**A town with books may be given a house for them.** Three kinds: a monastery library, a library, a university.
Each is founded by a named person over some years, and is a record of its own, not the first of a general one
for public buildings. A house raises how many works its town may keep, draws copies, and teaches.

**The limit counts works, copies included.** A town without a house stops at 12 and a full town is sent no
copy. A work whose original and copy are in one town is counted once.

**A house is lost whole or not at all.** It rolls once, at the odds the disaster already used for each copy. If
it falls, the number of works saved is drawn evenly from none to all. One event names every work lost.

**Where this departs from the design:**

- One house stands in a town at a time. A greater one takes in the lesser, whose record ends as `Raised`.
- A monastery library adds nothing to the share who read: the monastery was already counted for that.
- A war pauses the work. The deadline ends it if the war lasts.
- A patron is learned from 0.60. The design gave no number, and 0.55 made 22 libraries where it expected 19 at
  most.
- In a sack, a book the army does not carry off waits for the roll of the house, with the rest.

Measured on seeds 2, 7, 11, 42 and 99, all five together, and on seeds 7 and 42 at 600 years:

| | 300 years before | 300 years after | 600 years before | 600 years after |
|---|---|---|---|---|
| Books | 152 | 153 | 232 | 230 |
| Copies | 268 | 272 | 629 | 618 |
| Towns keeping a book | 88 | 85 | 111 | 98 |
| Most works in one town | 22 | 23 | 26 | 34 |
| People who could read, by world | 9 to 14% | 9 to 16% | 10 and 12% | 11 and 14% |
| Highest share in one town | 24% | 35% | 25% | 33% |
| Monastery libraries founded | 0 | 7 | 0 | 5 |
| Libraries founded | 0 | 17 | 0 | 42 |
| Universities founded | 0 | 6 | 0 | 13 |
| Houses abandoned with their town | 0 | 2 | 0 | 10 |
| Houses destroyed | 0 | 0 | 0 | 2 |
| Chronicle lines | 76,449 | 76,510 | 100,674 | 100,742 |
| Export, MB | 80.94 | 81.01 | 94.71 | 94.85 |

The ceilings hold (196 books and 290 copies at 300 years). **Books gather**: fewer towns keep one, and those with
a house keep more. **No town passed 25% at 600 years before; now one reaches 33%**, which is the university's
nine hundredths at work. **Universities are more common than the guess** of one per world at most: seeds 7 and 42
have two each. **No house burned in 300 years**, as the design warned, and two did in 600, so a small built world
proves the burning: of 200 fires 80 took the house, and 47% of its works were saved on average.

Schema 73; 72 is left to a branch in progress. The history of a given seed changes. The seed-42 pin moves from
`2f781cd7…` to `572829956052c01eb9f780a2d4299a1a1621cd14a4736908fdb921d1ade1c965`, once, for the whole issue: the
houses are written in the export, books copy differently towards them, and more people read beside them.

## A ladder for letters — issue #242 (24 December 2026)

Third step of the chain in `design-issues-237-242-books.md`.

**Five rungs, and the upper three are places in a house.** A copyist is a secretary after eight years, in a town.
A library has one keeper. A university has three masters and one rector. The two lower rungs write no event, make
no roll and change nothing else: seed 2, which has no library, keeps every event it had.

**A post can be lost.** It ends with its house, or when its holder moves away or leaves letters. They are a
secretary again, on a step of their own, so the record shows somebody who ended below their peak. This is why it
is not a `RankStep`, which is never laid down.

**An author's post weighs on the yearly chance of a copy**, by 0.02, 0.03 or 0.04, inside the clamp that was there.
A bonus in the route score would have been the same for every destination and changed nothing.

**What the design left open:**

- Renown is one point for each book written and one for each copy made of one. A keeper needs none, a master one
  and a rector two, as in the upper rungs of the army. Asking a keeper for a book left 17 of 32 houses with nobody
  ever in a post: few scribes write, and fewer in a town with a library.
- A secretary waits five years for a post and a master eight for the rector's place.
- A keeper goes with the library into the university, as a master, whatever they have written.
- A monastery's keeper is its armarian, whatever the form of government.
- A town that passes to another realm ends the post of a keeper who does not go over with it.
- Somebody who leaves letters and comes back keeps the years they had served.
- A people written by an author can name the five rungs.

Measured on seeds 2, 7, 11, 42 and 99, all five together, and on seeds 7 and 42 at 600 years:

| | 300 years before | 300 years after | 600 years before | 600 years after |
|---|---|---|---|---|
| Books | 165 | 165 | 262 | 262 |
| Copies | 288 | 290 | 638 | 639 |
| Careers in letters | – | 869 | – | 1,238 |
| Posts given: keeper, master, rector | – | 56, 9, 5 | – | 135, 24, 12 |
| Houses that ever had somebody in a post | – | 25 of 32 | – | 51 of 60 |
| People who reached a post | – | 59 | – | 148 |
| ...and ended below their peak | – | 14 (24%) | – | 33 (22%) |
| Posts lost with their house | – | 0 | – | 4 |
| Books by somebody with a post | – | 7 | – | 17 |
| Chronicle lines | 76,594 | 76,682 | 102,938 | 103,149 |
| Export, MB | 98.43 | 98.57 | 113.21 | 113.44 |

**The copies are exactly at the accepted 290**, so the next change that adds one has to take one away. **The weight
of an author is hardly felt**: seven books in five worlds have it. Of the 70 posts given in 300 years, 39 ended with
their holder's death and 16 were lost: nine to another career, and seven to a move.

Schema 74. The history of a given seed changes. The seed-42 pin moves from `4b21ef00…` to
`cf6a92e2b058dad91d1b979340c18d95ae956c4d9d885723462f7799d8493ec9`, once: the careers are written in the export,
and posts have their events.

## Faiths and endings in the author's words

Authors asked for faiths identical to the ones they wrote, and for a last year that is the end of their world.

- **A written faith can be closed** (`only`). The engine spreads, splits and replaces faiths, which is what an
  author who wrote one religion for one people does not want. Closed both ways: nobody else takes it up.
- **The engine's doctrines are hidden beside written beliefs.** Diet, dress or festivals that nobody wrote would
  read as canon. For the same reason a written holy place has no composed description, and books quote the author.
- **A realm hemmed in by closed faiths finds its own six times sooner**, or it could stay without any for centuries.
- **The last day is applied after the last year**, not simulated in it. The years before it are the same with or
  without it, which a test holds.
- **No town outlasts it, some people may.** Who reached a boat is all that is recorded: what comes after is not
  this history.
- **Things lost that day have no event each.** Hundreds of lines saying the same would bury the day.
- **A throne that may not pass by blood keeps the realm's first house.** The house of each chosen ruler used to be
  shown as the ruling one.

Schema 76. The history of a world without a pack does not change:
the seed-42 pin moves only for the schema number, `description.byAuthor` and the new sentences.

## Tales of the long dead — issue #239 (24 December 2026)

Two scribes in five who begin a book now look first at what their town holds. If a work there names somebody dead
for 50 years or more, they may write that person's legend. Whoever more works and copies in the town name is
likelier to be chosen. Rank is not asked.

**A tale starts from the book.** Each life now keeps the few facts it told (`LifeTold`): one turn with its year, a
motive, a companion, an ending. A legend takes those of the last account in the town and changes one or two. A new
deed or companion comes from the scribe's own realm. The next legend starts from this one. Where the book only
mentions the person, the tale has the heaviest moment whose people and places that book names, or none.

**It is said to be a tale, and never graded.** The book opens with "This is a tale about". The viewer puts a note
above it and shows a person's later accounts apart from what they did. It says when only retellings remain, which
it works out by following the sources back. Nothing says which account is right.

**What an author wrote is not retold.** Nobody an author cast becomes a legend or a companion in one, and no battle
of a written war is lent to anybody. In a world with a written history a tale gives no year of its own for a turn
or an ending, since any year could be one the author wrote something in.

**Where this departs from the design:**

- A legend is a new kind of book, `TomeContentKind.Legend`. The design spoke of a second biography, but a reader
  must be able to tell a tale from a life at once. A second legend of one person is a Tale, then a Lay, a Saga.
- The 50 years are counted from the last account of any kind, wherever it is kept.
- A legend is no record for a later biographer, as a life from hearsay is not.
- `Told` is on every biography, so the page can compare lives with tales.

Measured on seeds 2, 7, 11, 42 and 99 at 300 years, and on seeds 7 and 42 at 600:

| | 300 years before | 300 years after | 600 years after |
|---|---|---|---|
| Books | 165 | 165 | 259 |
| Copies | 288 | 288 | 620 |
| Lives | 70 | 61 | 91 |
| Legends | 0 | 9 | 22 |
| Legends begun | 0 | 11 | 29 |
| Export, five files | 98.431 MB | 98.437 MB | – |

The nine legends stand in for nine lives, and no other event moved. The design guessed 14: fewer towns than it
supposed hold a book that names somebody long dead. **Three accounts of one person are rare**: none of the nine
subjects had a life of their own, and at 600 years one person has four accounts. So a small built world proves that
each retelling starts from the last.

Schema 75. The seed-42 pin moves from `4b21ef00…` to
`4b7867d784d549859f8428ed904128ce4fd7552f266fb0ff5558e0c18156b972`, once.

## Letters, legends and the last day together (24 December 2026)

The three branches are joined at schema 76. Seeds 2, 7, 11, 42 and 99 at 300 years give 165 books and 290 copies
between them, against ceilings of 196 and 290. The ceiling on copies is then raised to 320, to leave some room.

**Whoever outlives the last day leaves their post**, since its house fell. The end is on their career and has no
event, as with things lost that day. Somebody who died in it keeps the post they died in.

The seed-42 pin is made again once for the three: `daa690c07cfab236cdbfce18dc2e5f43e80044b62ae7553cd6409da69ffabfcb`.

## Town plans (24 December 2026)

Coded from `design-town-plans.md`, sections 1 to 11: a plan on the page of every settlement, for every year, in two looks,
with a file to save. Nothing changes in the engine or the export.

**The port keeps the geometry of TownGeneratorOS and none of its coin tosses.** Walls, citadel, market, temples, trades
and gates come from the chronicle. Its files stay under GPL v3 in their own folder.

**What the design left open or got wrong:**

- A river runs along the edges of the wards. Three wards meet at a corner, so a street that reached the bank had nowhere
  to go on the far side. Two corners are joined wherever a street comes from each side, and the bridge stands there.
- A wall beside a river stands on the bank. There is no wall on the side of the sea.
- Gates have to be on the right side of the town. When 12 tries find no such plan, a road may go round. Then the citadel,
  the river, the sea and the gates are given up in this order.
- **A faith its author wrote gets only the temples its author gave it.** Some have none on purpose.
- Ships do not leave by a gate, so a coastal route has none.
- The slider opens on the last year, except in a world its author ended: every town would open as a ruin.
- A disaster is written "an earthquake" in the chronicle, and only an earthquake or an eruption can take walls.

The world map now hides the walls of a town from the year they fell.

Measured on three worlds of 41, 76 and 63 towns: every town has a full plan, in 14 tries at most, and two have a road that
goes round. The walls of the last year agree with the export everywhere. In a test of 450 difficult cases, fewer than 3%
leave something out.

## Town plans: houses, painting and maps (24 December 2026)

Section 13 of `design-town-plans.md`. The first plans filled each ward with blocks. They are replaced by single houses, one
for five inhabitants, and towns now appear on both maps when zooming in (section 12).

- **A house is a rectangle against its street.** Trimming the sharp corners of a plot still left odd angles. The largest
  rectangle that fits the plot is used instead, and the rest is yard.
- **A river needs two banks in the street network.** With one shared corner, streets ended in the water and bridges stood
  askew. Each bank has its own point, and a bridge goes straight across.
- **Streets may not follow the shore for nothing, but they may follow it.** Forbidding the shore cost one town all its
  roads. It is dearer, and the street is moved inland.
- The painted look is ours. The generators that inspired it are closed, and none of their code was used.
- The map draws a town between 1.5% and 4.6% of its own width, never over a neighbour. True to scale it could not be seen.

## The planet's own ore and rivers (24 December 2026)

A world made from a World Orogen planet now has the planet's mines and the planet's rivers. The terrain manifest gains
`ore`, `rivers` and `eastWestPeriodic`. The designs are `design-ore-deposits.md` and `design-planet-rivers.md`.

**Nothing else moves.** Seeds 2, 7, 11, 42 and 99 at 300 years give the same fingerprints as before, and the seed-42
pin is not made again. The export has no new field, so the schema stays at 76.

Three whole planets, history seed 42, 300 years, 4,096 units, before and after both changes:

| | Planet 1 | Planet 2 | Planet 3 |
|---|---|---|---|
| Land regions with ore, by altitude, then by deposits | 25%, 25% | 39%, 31% | 31%, 31% |
| Drawn river pieces beyond a polar circle | 72%, 11% | 21%, 2% | 97%, 17% |
| Settlements | 45, 49 | 44, 50 | 22, 26 |
| Of these, within 96 units of a drawn river | 4, 11 | 7, 24 | 2, 12 |
| Known for mining | 2, 7 | 4, 7 | 2, 4 |
| Wars | 7, 4 | 13, 14 | 6, 2 |

The first line was counted outside the engine, from the planes. The rest comes from the exports.

**Where this departs from the designs:**

- The deposits' grid is one degree on a planet of 160,000 land cells, not a quarter of a degree. The bridge reads
  whatever step the planet has.
- The river file is JSON, not a packed block, so somebody else's generator can write one by hand. The server reads it
  and writes it again before the engine sees it.
- Two rivers meet only where they share a point **and** the water goes on. Two that end in the same lake do not meet.
- A planet's manifest always says that it wraps. So the terrain digest of a planet without ore or rivers changes too.
  Its history does not depend on the digest.
- A baked copy now also keeps the latitudes of its source, which it used to lose.

## Coats of arms (24 December 2026)

Realms, houses and settlements have a coat of arms, drawn by the viewer from the world's facts and described in words
in English and French. The design is `design-coats-of-arms.md`, with option A for its three questions. The engine, the
export and the schema do not change, and worlds already written get arms too. These are rules number 1 (`ARMS_RULES`).

**A shield can be read.** The outline is the people. A town's upper band is the colour of the realm that founded it,
even after a conquest, and the figure is its trade or, failing that, its ground. A realm born of a revolt has the old
arms in other colours inside a border. A realm that leaves that one has a label as well.

Over 1,000 seeds of twelve realms each, two of them born of a revolt, no two realms share a field and a figure, and a
figure never lies on a colour of its own kind. The code weighs 32 kB minified and the words 4 kB in each language, for a
target of 60 kB before compression.

**Where this departs from the design:**

- A figure on a field of two colours takes on each part the colour of the other. It is the only way to keep light
  on dark over both.
- Patterns and most bands are for houses. A realm has one large figure, so houses and realms do not look alike.
- A realm is known by a colour and never by silver or gold, which are only two. That is the colour its towns carry.
- The tower stands for a fortified town with no trade on open ground. The file has no "strategic height" to show.
- A town with neither trade, special ground nor walls gets a geometric figure at random.
- Ten shield outlines are kept. The kite and the pavise were too narrow for three figures.
- Thirteen bands and eleven divisions, not fifteen and twelve.
- The viewer has a dark theme only. The shields were also looked at on a light page, outside the viewer.

## Maps for a Vintage Story world (24 December 2026)

`viewer/dev/export-game.mjs` draws a planet, or a part of it, as the pictures that a converter turns into a playable world. The design is
`design-game-maps.md`. The engine, the viewer and the schema do not change.

- The converter sets the height of the world and the sea and makes the rivers, lakes and rocks. River beds dug into the
  ground were coded, looked at and removed.
- Hills come from Azgaar's generator, ported in one file that keeps its MIT licence. Its rounding down to whole numbers is
  what ends a hill, and had to be ported too: without it some hills never stopped growing.
- Orogen's dunes are 3 km apart, a crest every 30 blocks in the game. They are replaced by wider ones.
- Great rivers get a valley that never rises on the way to the sea. This is not a river bed: the converter still makes the
  water. Rivers often join in the middle of a line, so heights are worked out for each shared point and not for each line.
- `--desert` changes the climate of the map around a realm's towns and nothing in its history.

## Histories that stream to disk and can be continued (24 December 2026)

**The export is written as it is built.** The exporter used to assemble every row, then the whole
JSON text, before writing a byte. Figures and events, nine tenths of a file, are now projected one
at a time into the output stream. Seed 42 at 1,000 years peaked at 484 MB before and 199 MB after.
Files are written under a `.partial` name and moved into place, so a crash cannot leave half a
world where a whole one was.

**The chronicle stays in memory.** Dropping events once written was the first idea. It does not
survive contact with the systems: tomes and holy sites search old events, and a restyled house
rewrites its name in them. So a continued world's file is rewritten rather than appended to.

**The state file leaves out what the export already holds.** Events and yearly series are read back
from the world file, and only the rest of `WorldState` goes in `.state.gz`: 2.45 MB beside a 5.42 MB
world at 1,000 years. Continuing that world by 100 years restores in 1.5 s instead of simulating
the first thousand years again.

**The state is a snapshot, not a format.** It is a reflection walk over private fields, valid only
for the engine build that wrote it. A versioned format would need a migration for every field any
system adds. A mismatch falls back to running the seed again, which was the only behaviour before.

**A longer world replaces the shorter one, unless the engine started over.** The longer file
contains every year of the shorter. When the state could not be used, the history came from a
possibly different engine, so the original is kept.

**A bug this exposed.** `SkyClaims` compared a prediction's year with the end of the run and marked
the late ones untested during the simulation. That changed later behaviour, so a 300-year run was
not always the start of a 400-year one. The verdict is now worked out by the exporter. The seed-42
pin did not move.

**Watching must not change what is watched.** The progress screen shows the world on a globe while
it is simulated, so the CLI draws the export's map before the first year. Every ordinary terrain
read is counted and cached, and both reach the export and the state. The preview therefore reads
beneath the counter, through `TerrainAtlas.Glance`. A test compares both files with those of a run
nobody watched.

Not done: many yearly systems still walk every figure who ever lived, so a year gets slower as a
history grows. An index of the living would address that separately.

## An index of the living, so a year does not cost more the longer a history runs (24 December 2026)

**What was slow.** Seed 42 with 5 civilizations levels off at about 300 people alive, but 26,057 have
lived by year 3,000. Every yearly pass over people walked all of them, and one realm's offices
walked them several times over. The last 500 years cost nine times the first 500.

**One list, in id order, on `WorldState`.** `LivingFigures` gives the same people in the same order
as walking the table and skipping the dead. Whether somebody is alive is read from the figure at
the moment they are reached, so a death part-way through a pass behaves as it always did. New
people are taken in when the list is next asked for, and the dead are dropped only between years,
because passes nest. Nothing that ends a life has to report it, so a forgotten call could cost
time but could not change a history. The state file leaves the list out, and a continued world
rebuilds it.

**The dead stay on it for a generation.** A vacant seat asks who last held it, within 25 years, and
the answer is usually somebody dead. Coming of age also has to see the lately dead: somebody who
grew up and died in the same year is still given a trade.

**Some passes never checked for the dead and now rely on there being nothing to find.** Quarrels,
plots, friendships, undertakings and offices are all closed by the death itself.
`LivingFiguresTests` checks that every year, since one left open would now never be closed.

Simulation only, thread CPU seconds, old and new engine run side by side on a busy machine:

| Seed 42, 5 civilizations | Before | After |
|---|---|---|
| 1,000 years | 17.2 | 11.9 |
| 3,000 years | 142.4 | 63.2 |
| Years 2,501–3,000 | 44.6 | 16.6 |
| `offices`, 3,000 years | 37.4 | 2.3 |
| `figure-incidents`, 3,000 years | 28.9 | 7.1 |

The exports of both runs are byte-identical to the old engine's, as are 400-year runs of seeds 7 and
1234 with 8 civilizations. The seed-42 pin did not move.

**Not converted.** Passes that ask about the whole past still walk the table: comet sightings, claims
and the dedications of holy sites. So do war, disaster and abandonment, which cost too little to
matter.

**Not solved.** A year still gets slower, about four times over 3,000 years instead of nine. What is
left is mostly not this walk: ranking a house descends its whole family tree, dead branches
included, and working out what a town can make reads every holy site and artifact ever made.

## One map for a world's three eras (24 December 2026)

A World Orogen world had two maps. The library's **Planet & exports** opened Orogen full screen, with
its own look, its own prehistory and a second yearly replay. Reading had the map of the history.

**Reading's Map now holds all three.** **Planet**, **Prehistory** and **History** are eras of one page,
kept in the address (`#/map?era=planet`). Each has the globe in the middle, an inspector docked on the
right and time at the bottom. Worlds without a planet file show only the history, with no choice of era.

**The full-screen view is only for making a world.** It has the whole window because there is no
chronicle to go back to yet. Its finished history opens in Reading, so the second replay is gone. The
map's inspector took over what that replay showed: the year's census and its main events.

**Orogen keeps its own code.** `historia.css` redefines Orogen's design tokens with the reader's
colours and type, and `dockPanels()` moves its controls into one panel. Its map colours are data, so
they did not change.

**An era loads when it is first opened and then stays.** A planet file is over a hundred megabytes,
and opening one era must not wait for another's.

**Prehistory is always a new simulation.** It runs the current model on the saved terrain, and most
older worlds were never started from one. A note on the page says which case this is.

**A saved planet's prehistory opens on the Stone Age.** It used to open on the emergence of
intelligence, whose time bar replayed only itself, so the spread of people looked like it was gone.
The two parts are now a switch, and choosing **Stone Age** plays it.

## One globe for the three eras (24 December 2026)

The three eras shared a page but not a globe. Planet and History had Orogen's, in boxes of different
sizes. Prehistory had its own software renderer, with other colours, limits and buttons. Changing era
lost the view.

**Planet's globe is the standard.** Its limits on turning and its degree ring were the ones worth
keeping, so Prehistory, History and the live view of a run now use the same renderer, home view, 15°
grid, ring and buttons. The software renderer is gone. The camera and the choice of globe or flat map
follow the reader from one era to the next.

**The engine exports the planet's relief.** History had 256 samples a side of eight bits, too coarse
for a globe, so the reader fetched the 140 MB planet file only to repaint it. `world.relief` is up to
1024 × 512 cells of whole metres. On the planet measured it added about 590 KB compressed, and the map
with 345 towns was ready in 0.2 seconds without the planet file. It is written from the raster and
samples nothing, so histories and the golden are unchanged. The field is optional and the schema stays
at 69.

**Older worlds are not converted.** They still read the planet file.

**Orogen's name is off the interface, not off the work.** Titles, buttons and messages speak of the
planet. The licence, copyright and source links stay in the planet's panel, and exported map files
still credit it, because the GPL and fairness both ask for it.

**Not solved.** Planet's flat map keeps its own projections, so it is not the square the other two show.

## Telling how the world formed (24 December 2026)

A world's page had its physics and its cosmic dates but nothing between the dust and the plates. Making a
world opened on a spinner.

**The engine writes the account and the viewer words it.** The viewer must not infer facts the export
does not state, and both the page and the generator have to tell the same story. `--birth` prints it from
the seed alone, before there is a world.

**It is worked out at export, not stored on the world.** Saved states are untouched and can still be
continued. The golden moved because the export has a new field. With the field blanked the old digest
came back, so no history changed. The field is optional and the schema stays at 69.

**The story buys time for the plates.** The simulation runs behind it, and the terrain of every moment is
built as it arrives instead of only the next ten, so playback starts with moments in hand.

**Playback is no longer cut short.** It used to jump to the final moment when the simulation ended. The
final detail is now added while the plates play on, and Prehistory opens when they end.

**The dust is staged, not simulated.** The first stages play over a disk that clears and clumps at the
system's real orbits, then closes on our world, by way of its giant if it is a moon. `--birth` sends the
orbits and masses. Distances are squeezed so that near and far orbits both show. A grain's place depends
on the time alone (`dustScene.ts`), so a slow frame moves nothing.

**The collision makes the moons the world has.** The other body has the mass in the account, and widths go
by the cube root of mass. Each piece of debris is given its end when it is thrown: it falls back, escapes
or is caught by one of the moons, whose order and sizes are the engine's. Their distances are squeezed.
On a world that is itself a moon nothing stays up, because the engine gives it no moons.

**The same world goes on to its supercontinent.** The later stages were still pictures. The body the collision
melted now crusts over, closes under steam, rains out its seas, is struck, grows land, greens, rusts and
clears (`surfaceScene.ts`). The first frame repeats the melt's own pattern, so there is no cut. Each
continent carries its own coast as it moves. The levels and places are staged by the time alone, like the
dust: the engine dates these stages but does not say where anything was, so the supercontinent is not the
one the plates start from. Seas are green with iron until there is oxygen, and land is bare throughout.

**It stays in its own system.** `--birth` also sends the star's class, radius and luminosity and the
planets' radii. The star's colour follows from the heat the last two imply, and it is as wide in the view
as in the world's own sky, so a red dwarf looms and a sun is a point (`skyScene.ts`). The planets go on
along the orbits the dust left them on, as points whose brightness follows from their size and distances;
their angles from the star are squeezed to fit. One liberty: a star behind the world would leave us its
night side, so the world is lit from the star's side of the picture but a little towards us.

**It is drawn in a worker.** Laying out a planet freezes the page for seconds, and the dust would stop with
it. Without `OffscreenCanvas` or WebGL 2, the pictures are used.

**The birth is asked for before the plates start,** for up to three seconds. Beside them it took 11 seconds,
and 1.5 alone.

## Stone Age traditions with a character (25 December 2026)

A Stone Age "culture" was fifteen skill levels and a number. On a planet with three homelands, one of them held
270 of the 325 regions of its continent after 100,000 years, from the ice to the desert. The word is now
"tradition" on every page. The code and the census keep `culture` as the field, so older censuses still read.

`traditions.ts` holds what is new. Eight leanings replace four. Kinship needs a like way of life as well as
contact, and reaches 2,200 km from the homeland. Attention to one kind of work takes time from the others, so
its mean stays near 1 and population does not move.

| After 100,000 years, seed 11 | Before | After |
|---|---|---|
| Living traditions | 13 | 128 |
| Regions of the largest | 270 | 128 |
| People | 1.24 million | 1.24 million |

Customs and names are drawn by hash from the tradition's own number, date and region. They take nothing from the
random stream, so they never move a migration. A changed custom makes a new record, and earlier millennia
keep the old one.

A history that starts here has one realm for each living tradition, so it now starts with more of them. Its
cultures keep the names their people had. Their political values stay neutral, as before: what people ate and
how they buried the dead says nothing of how they would be ruled.

## Several homelands, and the one on record (25 December 2026)

The Prehistory tab always drew its homeland anew, over the whole planet. A world whose own record put its
first people on one continent could therefore show them on another. `cradles.ts` now reads the record first:
the roots of the census, the oldest culture of a pack's origins, or the oldest town of a written people.

Several homelands are an option and never the default. Each is a founder band of 120 with a root tradition of
its own. Lands less than 600 km apart, from the centre of a region to the next, are taken as one, because
canoes join them within a few millennia. `StoneAgeCensus` accepts more than one root if all begin in year 0.


## Bringing the two lines together (25 December 2026)

Thirty upstream commits were merged into the branch with authored peoples, ore, rivers, town plans and
game maps. Most of it was additive. These points needed a choice.

**A world with authored peoples is not saved to be continued.** What the author wrote is dated against the
last year, up to the day the world ends. More years would need another plan. `HistoryRun.CanContinue` says
so, and the CLI writes no state file for such a world.

**A census and a pack exclude each other.** Both found the first realms. The CLI refuses `--prehistory`
with `--peoples`, and `WorldBuilder` refuses the pair as well.

**Two farming models remain.** Prehistory now has cultivation of its own, which the viewer shows and hands
to a history. `dev/find-origins.mjs` still uses `farmingModel.ts`, which also knows herds and flooded plains,
because the origins of a pack are written in its terms. It turns the other one off, so that nobody eats twice.
Origins found before the merge are not found again: the Stone Age underneath has changed.

**Origin is one more filter of the timeline.** `eventChoices` counts and applies it, and it is kept and reset
with the others. What an author wrote or asked for is never hidden as routine.

**The planet upload carries both sets of layers.** In order: the census, the four planes, ore, rivers, the archive.

The schema stays at 76. What upstream added to the export is optional, and upstream did not raise it either.

## What the whole suite found before publication (25 December 2026)

All 1,098 engine tests were run on the joined line. Three failed.

**A party that never left had its site surveyed.** Expansion chose the ground first, sixty terrain reads, and
only then found that the nearest town could not spare settlers. Seed 42 spent 75 surveys on 70 towns in 540
years, 64.3 reads a town where 64 is the limit. The waste was always there; our histories have a few more such
parties. The ground is now chosen once somebody is going. Six worlds were compared field by field before and
after: only the count of reads and the time estimated from it differ, and the golden moved for those two numbers
alone.

**Two tests stood on one lucky event.** A reading lost with its last copy came from a single world of sixteen,
and a sailor who stayed abroad from two voyages in seven hundred and thirty. Books that travel further moved both
elsewhere. The rules hold as before, so each panel gained worlds where the event does happen: 33 and 52 for the
copy, 17 for the sailor.

A fourth test passed but took over twenty minutes, against one before. It read every figure of the export for every
reading held, every year, and a millennium now keeps 837 readings held instead of 76. It reads each holding once.

## The trades of a town (25 December 2026)

The chronicle names about one craftsman for two villages, so a village page showed no smith, no miller and no
ploughman. `TownTrades` works out the rest: 137 trades in fifteen families, each with what it is worth and what it
asks of the place.

**Nothing in the history rests on them.** They are read from the town after the population is known, take no draw
from a stream that anything else uses, and emit no event. Counts would be false precision, so they are written in
round figures. The alternative, letting trades feed wealth and growth, would have made every world another one.

**What a place can hold is asked of the engine's own readings.** The needs are a closed list: ore, fuel, wool,
running water, a market, walls. No trade can stand on something the world does not have.

**A trade needs enough people to keep it.** Shared by weight alone, a village had 34 trades, one shop of each. Every
trade now has a least number of places due before it opens, by tier. On six standard worlds a hamlet has 6 trades
(median), a village 18, a town 58 and a city 108, and each of the 137 is found somewhere.

**A named craftsman may keep a narrower trade**, a locksmith among the smiths. It is chosen from the trades the town
offers within the craft, from a stream of its own.

Six worlds, with and without: the same history field by field, apart from the two new fields. The files grow by one
to two percent. The schema goes to 77 and the golden moves with it.

### Trades an author changes

A pack can rename, forbid and add trades (`trades` in `pack.json`, or `trades.json`). Each world has a `TradeTable`: the
engine's, or the engine's with the pack's changes. Without the section the table is the shared one and nothing is written.

- **Still no event.** Whatever the pack says, the history is the same field by field but for `trades`, `specialty`,
  `authored.tradeNames` and the config hash, which covers the pack.
- **A recorded craft cannot be forbidden.** The chronicle would go on naming smiths in a world without smiths, and stopping
  it would change the history. It can be renamed.
- **A forbidden trade keeps its row and is worth nothing**, so what stands on it goes too, and the craftsman who would have
  had it as a specialty draws among the rest.
- **Not for one people.** A town changes hands and keeps its shops, so a list by people would need a rule for every conquest.

## Ways drawn over the ground (25 December 2026)

The map joined trading towns with straight strokes, over the roads the engine had cut. Of 589 land links in five
worlds 36 crossed water, and 53 of 85 sea links crossed land.

**The viewer finds the ways.** Every world file holds the ground, the rivers and the years of the shipyards, so
worlds made before this are drawn like new ones, and no history changes. Finding them takes 0.2 to 0.7 seconds for 70
to 310 routes, once. A line the engine recorded is kept to within one of its own cells.

**A way depends on earlier ones only.** Used ground is cheaper and the ground beside it dearer, which makes trunks
and forks instead of strands. Routes are taken in the order they opened, so a year never shows a way that follows a
road not yet there.

**The high sea needs forty years of a yard** in one of the two ports. Ships go back to the coast if the yard is lost.

**A plan faces what the map shows.** Its shore is the straight line that best parts sea from land around the town.
The nearest wet cell, used before, had turned the median port of one planet by 86 degrees. Gates open where the ways
leave. On a globe the plan is turned as well, because the map stretches east and west.

**Ports are moved to the shore in the drawing only.** The engine calls a town coastal when a neighbouring cell of 64
units is sea, and some stood 150 units inland on a finer map. Moving them in the engine would have changed histories.

### The map draws finer ground than the export holds

A planet's relief is at most 1024 cells around, and older worlds have 256 square samples. On a screen each cell was a
visible square. A finer export would cost every world file megabytes and could not help the worlds that exist, so the
viewer invents what lies below a cell: a coast that wanders inside it, ranges on uneven ground, valleys along the
rivers, dunes in the desert. The same relief always gives the same ground.

- Towns and ways keep their places. A coast stays within a cell or two of where the relief has it.
- Every distance is drawn by one function. A picture for the globe and another for near views would disagree as the
  reader comes closer.
- Twenty countries are drawn where the engine knows thirteen biomes. An export has no temperature or rain, so the climate
  is read from the biomes around a place. The chronicle still names the thirteen.
- A lake of one cell must survive, so shores are read by the weighted share of the four nearest cells, not by a spline.
- Colour follows the biome by default, as on the game maps, because heights alone paint a frozen north green.

### The relief is a globe too

The 3D view could have been a flat patch of land around the reader. It is the whole planet in tiles instead, so that
flying on never reaches an edge, and the horizon and the view from space come by themselves.

- The ground comes from the function that draws the maps, so a mountain is in the same place in all of them.
- Heights are drawn ten times too tall at first, and a slider goes from their true height to twenty times. On a planet,
  a true mountain seen from a few hundred kilometres is a crease.
- A tile gives way to finer ones only when all of those in view are ready, so the ground never has holes.

### Seen from space

World Orogen has a Satellite view, but it needs the climate of a finished planet, which a chronicle does not carry. The
reader's own takes its palette and rules from it and reads the climate it already infers for the twenty countries.

- Countries blend into each other, since on a photograph no line parts a steppe from a desert. Biome keeps its lines and
  stays the default of the maps, where the question is what grows here.
- The hour is that of the place looked at, so the light does not change as the reader flies on. Near the poles the sun is
  that of a lower latitude, or those countries would stay in the dusk.
- Clouds belong to no year and no weather of the chronicle. They can be hidden, and other terrains never have them.
- Nothing moves by itself. The clouds drift with the hour, so a still view costs the graphics card nothing.

### Borders follow the ground

A square of the world grid is hundreds of kilometres wide on a planet, and merged squares still look like squares. Each
one now has a shape: its heart and its towns are its own, and the land between hearts goes to whichever reaches it more
easily. Rivers and crests are dear to cross, so borders come to rest on them, and the sea belongs to nobody.

- Settled squares set out first and empty ones later, so that inhabited land reaches into the wild up to an obstacle.
- A square that is mostly sea and has no town leaves its strip of shore to the land behind it.
- This is drawing. Who holds which square, and so every war and founding, is unchanged. Doing it in the engine would
  change every history already written.
- The shapes depend on the ground and on the whole chronicle, not on the year, so a border only moves when land changes
  hands.

### Roads follow the ground

The ways above go from cell to cell of a raster whose cells are about 100 km wide on a planet. On the finer ground that
gave straight lines over hills. The viewer now looks for each way again on places 5 km apart:

- A kilometre costs more on a slope, uphill or down, and in forest, marsh, sand and high mountains. A river costs a bridge.
- Ways are laid in the order they were first used. A later one goes along an older one and over its bridges where that is
  not much longer, so roads join instead of running side by side.
- A fork moves, by 130 km at most, to where the ways that meet in it cost least together. Towns stay where they are.
- Boats follow the bends of a river, and ships keep a little off the shore.
- The cost varies a little from place to place, because nobody walks straight over a plain either.

It is drawing only. Journeys take as long as before, and the export does not change. The search took 4 s for 142 ways and
10 s for 381, in a worker, after the ground had been dug. Until then the map shows the coarse ways.

### Towns stand in the relief

The 3D view now builds the towns whose plans the map already draws:

- They are larger than life, or nobody would find them: about 13 km for a hamlet and up to 60 km for a great city.
  Neighbours too close for that are drawn smaller so that they do not overlap.
- Relief drawn twenty times too high would tilt every street, so the ground is level under a town and slopes back to
  the relief around it. It is level in every year, even before the town is founded, so the land keeps its shape.
- The chronicle knows a port only by a coarse cell. On the fine ground some lay up to 60 km out at sea, so they are moved
  to the shore and kept apart.
- At most 26 towns stand at once, and only the 7 nearest have every detail.
- Windows are lit in the evening for as many houses as have people in them. Ruins stay dark.

It is drawing only, and the export does not change. A road may still cross the river of a plan without a bridge where no
gate can be reached on dry ground. How smoothly the view runs was not measured on a real graphics card.

## First peoples on the map, and gatherings (25 December 2026)

A history with written peoples knows who lived where when it began, but the map stayed empty until the first town.

**Drawn from what is known.** Each inhabited place gets one to five groups. Gatherers move every few years, herders less
often and farmers rarely. A group is gone from the map in the year a realm takes the ground it lives on. The same file
always gives the same groups, and nothing is added to the history.

**One scale.** The first eras count everyone on the land, and the chronicle counts the people of its towns. Ten million
beside a hundred thousand read as a mistake. The places are brought to a hundred people each on average, in the
proportions they had and twelve at least. The map can then add groups and towns up, and the Prehistory page gives its own
total on both scales. The least of twelve makes the emptiest places a little too full.

**Gatherings change the Stone Age.** Bands within reach of each other meet at the best place among them: a shore, a lake,
the way of the herds, a rich valley or the border of several peoples. Those who met go on visiting, so skills,
marriages and customs pass between them. About half the places held for two thousand years are marked for good. On one
planet, after 100,000 years, as many people lived as without gatherings, in 26 traditions instead of 37, and 85
regions were mixed instead of 58. A saved history keeps the origins it was made with. Origins found from now on
differ, because the model does.

## Real ways, as an option (25 December 2026)

Journeys and marches were charged the straight distance wherever no road was built, across bays and ranges alike.
`WorldConfig.RealWays` (`--real-ways`) charges the way the ground offers. It is off by default and enters `ConfigHash` only
when on, so no existing recipe changes its history. Seeds 2, 7, 11, 42 and 99 have the same fingerprint as before.

**Travel and war only.** Trade strength, plague and expansion keep the straight line. Distance feeds a route's strength, so
charging the way there too would redraw every trade network, and that is a separate decision.

**One search for roads and ways.** `GroundGrid` holds the search that was in `Roadbed`; roads come out the same. `Wayfinder`
gives it the costs of a way. It reads the grid hydrology already paid for and samples nothing.

| Cell | Cost (flat dry ground is 10) |
|---|---|
| Rugged ground | up to + 90, a third of it on a pass, as for a track |
| Above the country around it / in a valley | up to + 20 / down to - 3 |
| Glacier 40, marsh 14, alpine 6, tropical forest 6, desert 5, tundra 5, taiga 2, temperate forest 2 | added |
| River to cross | + 60, and up to + 90 more with its size |
| River to follow, on a river route | 4 in all |
| Lake | closed, or 60 for a town that stands in it |
| Sea beside land / open sea, following the coast | 10 / 14 |
| Sea, for ships of the high sea | 10 |
| Ground between a port and its landing | 30, three cells at most |

**The limit is on each crossing.** The search remembers how many cells ago it last had land beside it: one open cell for a
coaster, five for a ship of the high sea. A limit on the distance from land would have let a coaster sail a whole ocean one
cell too far out.

**Forty years after a yard.** A town that has kept shipwrights for forty years sends its ships across. Losing the craft
sends them back, and a new yard starts the count again. The yard has to be in one of the two towns, unlike the hulls of the
realm that decide whether a coast carries trade.

**With no route, a march crosses the country.** One search from the battlefield serves the whole host. Where water parts
the two places the straight line stays.

Measured over 300 years, 4,096 units, 8 realms. "Five" are seeds 2, 7, 11, 42 and 99; "twenty" are twenty others.

| | Five, off | Five, on | Twenty, off | Twenty, on |
|---|---:|---:|---:|---:|
| Journeys | 16,041 | 16,875 | 59,298 | 58,379 |
| Mean days, there and back | 107.6 | 128.1 | 129.8 | 155.1 |
| Deaths on the road | 295 | 286 | 975 | 953 |
| Marches | 826 | 712 | 3,797 | 3,447 |
| Mean days of a march | 114.6 | 126.7 | 123.3 | 156.8 |
| Wars | 64 | 61 | 262 | 246 |
| Battles | 261 | 242 | 1,158 | 1,150 |
| People at the end | 490,175 | 503,870 | 2,674,417 | 2,591,216 |
| Towns at the end | 254 | 253 | 1,290 | 1,272 |

Over the five, a way by land is 1.15 times the straight line, along the coast 1.77 and by the high sea 1.63. Journeys take
a fifth longer and marches 10 to 27% longer. In both panels there are 9 to 14% fewer marches, since a soldier who lives
further away is called less often, and about 5% fewer wars. Deaths on the road, people and towns hold. A world takes about a
tenth longer to simulate.

One route in the twenty-five worlds had no way: its ports are parted by more open water than a coaster crosses, no yard was
old enough, and no land joins them. It keeps the straight distance.

## The early centuries, as an option (25 December 2026)

A pack with origins starts its history in a country full of people. The chronicle then said nothing of them except the year
a realm absorbed each population. `WorldConfig.EarlyCenturies` (`--early-centuries`) follows them year by year. It is off by
default and enters `ConfigHash` only when on, so the exports of all other worlds stay byte-identical.

**It reads the history and never writes it.** Groups draw from random streams of their own, use the lattice hydrology already
paid for, and no other system sees them. A test compares the two exports with the additions taken out.

**The events are put in at the end.** The first version recorded them as they happened. An event's id picks the wording of
its line, and books in the world quote those lines, so the texts of tomes changed. The events are now kept apart and put in
their place in the chronicle when the run is over. Ids shift, and the ids kept in the export are renumbered with them. A
viewer that picks a numbered variant from the id may word an old event differently; its facts and all recorded texts are the
same.

**Few people, on purpose.** Origins estimate millions, while a town of the chronicle has hundreds. A population counts for
`max(12, round(100 × people × populations / everybody))`, so one of the middle size is 100 people, in one to five groups.

**What happens to a group.** All rates are integers, and groups are visited in order of id.

- Gatherers move most often, then herders, then farmers.
- Above 90 people a group may split. Below 14 it looks for a neighbour, and below 10 it may die out.
- A bad year takes a whole neighbourhood. Quarrels need two groups within reach of each other.
- A meeting place needs at least two groups. One that has stood for thirty years with four groups or more may get a monument.
- When a realm takes the country, its groups join in the year the chronicle already gives.

**Nothing is made up about an author's people.** Groups have no names, and nothing is told of a country reserved for a
people that has not appeared yet.

**A written ending ends them too.** In the year a pack's `ending` falls, every group left dies and every meeting place is
left, so that nobody camps beside the ruins of a world that is over. No event tells it: the ending is its author's.

**Schema 77 stays.** The new fields are optional and appear only with the option, as with real ways.

Measured on one world of 900 years with 712 groups at the start: 846 events, 289 of them in the first 310 years, of which 26
are Notable. 37 meeting places and 30 monuments. 216 groups joined a realm, 61 merged, 38 split, 1 died out and 558 were
still living at the end. The file grew by about 1.2 MB before compression.

## Small computers (25 December 2026)

Measured at 948 × 998 pixels on the world of 900 years with 45 towns, in the development server, with the view moving all
the time. The laptop has two graphics cards, and its browser uses the slow one unless told otherwise.

| Frames a second | Intel UHD 630, before | after | GTX 1050 Ti, before | after |
|---|---:|---:|---:|---:|
| Globe, near | 6 | 29 | 17 | 55 |
| Globe, whole | 22 | 58 | 31 | 59 |
| 3D, 300 km off | 10 | 51 | 13 | 52 |
| 3D, 40 km off | 14 | 44 | 19 | 43 |

The memory of the graphics process in 3D went from 1250 MB to between 510 and 650 MB, the latter at the lowest level. With the processor
slowed four times, at the lowest level, flying near towns went from 49 to 162 frames in six seconds, and the longest
stop from 2.2 to 0.9 seconds.

**The marks were the cost, not the ground.** Hiding the SVG over the globe took it from 7 to 36 frames a second. No single
layer was to blame. Drawing the marks on a canvas would have meant a second copy of every symbol, so they stay SVG and
their sheet follows the ground between drawings. An affine transform is fitted to nine places of the ground. It is exact
enough for the tenths of a second it stands in, and the marks are drawn anew as soon as the view rests.

**Automatic only goes down.** The time between frames never falls below that of the screen, so it cannot show that there is
room to spare. The level found is kept for that graphics card, and the reader can always choose another.

**A page cannot choose the graphics card on Windows.** `powerPreference` was tried and had no effect in Edge 159. The page
names the card instead and says where to change it.

## A Windows app (25 December 2026)

One program in a folder to unzip: the window, the engine and the pages.

**A server in C#, not Node in the box.** The macOS app carries Node and runs the development server. That would have been
less work here too, but it means a second runtime to ship, sources copied to a cache at first launch and a compiler
running while somebody reads. The built pages need a file server and a dozen addresses. The price is that those addresses
exist twice, in `viewer/dev` and in `HistoryEngine.LocalServer`. On the same folder of seven worlds both gave the same
catalogue, down to a rounding of one millisecond in file dates.

**One program, not two.** The engine is linked into the window's program and started from it with a switch. Two programs
would each have carried the .NET runtime, or shared it among some three hundred loose files.

**The engine still runs apart.** In the window's own process a history could not be stopped at once, and one that runs out
of memory would take the reader's page with it.

**A key for each launch.** An address on the loopback is open to every program of the computer, and a web page can send
requests to it. This server deletes files, so it answers only the window that holds the key.

**The faster graphics card.** The page could only advise it. The app asks for it when it starts WebView2.

Measured on the laptop of the section above: first page in 0.8 to 1.4 seconds, the GTX 1050 Ti in use without touching any
Windows setting, 60 and 59 frames a second in 3D at 300 and 40 km on the high level at 1584 × 837. The standard
world has its pinned fingerprint, in 6.9 seconds against 7.6 for the plain command line. The archive is 65 MB.

**Left for later:** an installer, a signature, and builds for ARM.

## Traditions, gatherings and character together (25 December 2026)

Two changes to the Stone Age were written side by side: traditions with names, customs and gatherings, and ice ages,
depletion, character and limited skills. Both are kept.

**Two leanings, one skill.** What a people does most (`traditions.ts`) and what a community can keep up
(`focus` in `stoneSkills.ts`) both weigh on how fast a skill grows. They multiply.

**Each homeland has a character of its own.** With several homelands the first keeps the character it has when it
is alone, and the others draw theirs.

**Those whom fields feed leave the wild alone.** `farmingModel.ts` hands its harvest to `century` as `grown`. Depletion
at first counted everyone as a gatherer, so farmers emptied the land around them and the farming age fed a tenth of
the people it did before. Pressure on the wild now compares people with all their food.

**Fewer people before the record.** On the test planet the Stone Age ends with 466,000 people instead of 889,000, and
80 centuries of farming bring them to 3.7 million instead of 7.3, from one seed each. The difference comes from slower
skills and depletion. A chronicle still brings its places to a hundred people each on average, so its map keeps its scale.

## Stone Age voyages over open sea (24 December 2026)

People could never leave their first continent if more than 60 km of sea lay around it. On the planet
measured (seed 199485411) they filled 154 of 2,141 habitable regions by year 50,000 and stayed there.
79% of 400 other seeds on that terrain began on the same small continent.

**Range grows with skill.** The weaker of boat building and navigation takes it from 60 to 300 km.

**Lower ice-age seas were measured first and would not have helped.** With the sea 150 m lower no new land
joined up, because the shelves are too narrow.

**The limit is on a hop, not on the journey.** The first version crossed one stretch of water and gained
one region. The way across is a chain of islands, most of which miss the centre of a grid region and so
count as uninhabitable. Crews now land and rest on them. Effort and danger still count all the sea.

**Sailors may launch from a neighbour's beach.** The search gives each beach to its nearest region. On the
island halfway, the beaches facing the next continent belonged to people with too few fish to keep boats,
and the sailors beside them could not use the shore.

**Voyages only join lands that nothing else joins.** Bays keep their overland routes, so travel within a
continent works as before.

**Leaving for land out of sight is an assumption.** Willingness falls by a factor of e every 120 km. In ten
trials the 695-region continent was reached in three at 80 km, five at 120 and seven at 160. The middle was
kept, so that the crossing is neither certain nor negligible.

**Not solved.** The largest landmass, about 1,300 km off, stays empty. Prehistory replayed on a saved planet
can differ from the one its history began with. The recorded history does not change.

## Written history opens on city-states (24 December 2026)

An inherited history used to turn every occupied Stone Age region into a town and every culture into
a realm. On the planet measured (seed 1866866964, year 100,000) that was 531 towns in 14 realms, and
minutes of simulation. A written record begins with farming, cities and government, so it now opens on
at most six city-states.

**Only farming communities qualify.** The others are left out, not merged into the cities, and their land
has no owner. They remain in the exported census. If nobody farms yet, the largest communities are used,
so that a reader can still start early.

**The most populous, but well apart.** The richest land is one block of neighbouring regions, and five of
the six largest communities sat in it. The cities are spaced by the rule that already placed the
founders of a noise world. On that planet it gives six cities of 16,000 to 34,000 people.

**A realm to a city.** Two cities may share a culture and still be rivals, so realms no longer follow
cultures. A culture with a farming city draws any government but a chiefdom.

**Existing histories are unchanged.** Rerunning one from its census gives a different history.

## Ice ages, depletion, character and limited skills (24 December 2026)

Every Stone Age skill but navigation was invented within 5,000 years, farming began by year 30,000, and
almost no region ever emptied. Once people had spread, nothing moved them.

**Herds recover from what is left.** Stocks used to regain a fixed share of their loss, so the worst-ruined
land recovered fastest and depletion settled into a constant. Growth is now logistic.

**Ice ages end before history begins.** The planet's rasters are the climate recorded history uses. The census
passed on still counts food in that climate.

**The first six traits are the engine's own.** Aggression, wanderlust, piety, tradition, trade and learning
match `CultureValues`, which every people from a Stone Age still starts at 0.5. They can be joined later.
Stewardship and sharing are prehistoric only. The importer checks for exactly four `traits`, so character is a
separate field.

**Experience must push both ways.** The first version only ever raised piety, trade, stewardship and sharing.
All four rose in all 16 test runs whatever the start.

**A focus, not a fixed list.** Foragers excel at two to four skills and farmers at up to six. The numbers are
assumptions, as no published figure was found. Neglected skills rust to 35%, above the 28% prerequisite, or the
whole tree would collapse. Attention follows what the land has left, or farming never begins.

**Crops must free attention early.** Tied to full farming, the two extra skills never came, because fields
themselves need three mastered crafts. In seven of eight trials nobody became a farmer. A quarter of the work
now suffices, growers practise storage daily, and specialists learn up to four times faster.

**Voyages became rarer.** Slower skills and limited focus leave crews less time at full range. The second
continent was reached in five of ten trials before, and one of ten now.

## One supercontinent, told and simulated (25 December 2026)

The story of a world's birth ended on a supercontinent of random discs, and the plates then opened on another.

**Rebuilt from the seed, not taken from the planet.** The story also plays from saved worlds, whose planet file
is over a hundred megabytes. The first moment of the plates depends only on the seed and fixed settings.

**Real heights, not crust.** The coast shown by the plates comes from their terrain step. Crust alone, which counts
shelves as continent, differs on about 1% of the surface.

**The map is cut up and put back.** Seven pieces of the real land rise apart and join, so the last picture is
the map itself.

## Optional features, one switch each (25 December 2026)

Thirteen features give a world more to live through. Each has its own name for `--with` and its own random stream.

**Off unless asked for.** A world made without them is byte for byte what it was, and the golden fingerprint proves it.
Most of them change the course of a history, and nobody's existing world should change because the program did.

**Some only read.** Signs, rumours, ruins and the land years after are worked out once the history is over. They can be
added to a written history without moving one of its events.

**Signs join the early centuries.** Both are told after the run and woven into the chronicle together, because event ids
are given out again once and only once.

**Rumours stay out of the chronicle.** They are false on purpose. The chronicle says what happened.

## Ruins and the land years after (25 December 2026)

**A ruin tells only what the record supports.** Every cause and every trace names its events. Drawing details by lot was
rejected.

**Wear is one straight line per part.** `gone = worn + years / lasts`, in the engine and in `features/decay.ts`, so a
reader can look 500 years past the end without a new run. Exporting one state per year was rejected. The lifetimes are
chosen, not surveyed.

**The cause is read from the last fall in people.** The event of an abandonment only says "years of decline". One
misfortune that took 30% or more of the fall is the cause, and otherwise it is a slow decline.

**A town is not buried while its walls stand.** Its state follows its houses, but is broken at worst while a wall, a keep,
a temple or a house of letters is still up.

## A changing climate, herds and fisheries (25 December 2026)

**One hook each.** The climate acts on the harvest and nothing else, and the towns' own rules do the rest.

**It opens in the climate of the map.** The first year of a world is the one its map shows, so no town starts on ground that
the climate has already spoiled.

**Names are rare on purpose.** The chronicle speaks of the few periods that stood out, not of every cold spell.

**Water is shared.** Towns on one sea or lake empty the same fishing ground.

## Tired land and emptied mines (25 December 2026)

**Kept per inhabited region.** The two shares are of the country its people live from. Spreading the pressure over the whole
region was rejected: a region is ten days' walk across, and no town ploughs that.

**They act through rules that exist.** Each changes one number that another system reads. No rule says that a town declines when
its fields are worn or its mine is empty. Fresh ground gives a seventh more than its plain fertility.

## Markets and vassals (25 December 2026)

**An index per place.** A price says how dear a thing is there against its usual price. There is no stock
and no treasury. Coin is a share of silver.

**Homage is one step deep.** A vassal has no vassals of its own. A people of a pack swears no oath and
receives none.

## Legends (25 December 2026)

**A fact first, then what people say.** Each legend rests on events of the chronicle, which are shown beside it. The world never
confirms a marvel.

**Read from a finished history.** Legends move nothing, so they can be added to a written world without touching it.

**What an author wrote is left alone.** Its people, towns and things are in no legend unless `free-legends` is asked for by name. `all`
does not ask for it.

**Whole sentences, not a grammar.** A few hundred lines written by hand in each language read better than sentences built from parts.
The cost is that lines come back in a long history.

**Say what does not fit, not what does.** The parts of a legend were drawn without a look at each other, and a quarter of the
tellings contradicted themselves: 336 of 1,344 on seeds 2, 7, 11, 42 and 99 over 600 years. `Folklore.Clashes` lists the pairs
that are not told together, and everything else stays allowed. Those worlds have the same 551 legends and 1,344 tellings as
before, with no such pair left. A burned book has three marvels of its own, because most of the others speak of a thing that
still lies somewhere. A test holds every fact to three reasons, three marvels and three customs at least, so a teller always
has a line to choose.

**The same for secrets and papers.** `Secrets.Clashes` and `PaperLines.Clashes` do for them what `Folklore.Clashes` does for
legends. Beside what happened, they look at the season, at whether two people live in the same town, at the walls a town had that
year and at what a petition asked. All eight thefts laid at one person's door had happened on the road, and were told with a
window or a lock, so thefts on the road have two truths of their own. Such an old secret or paper is told in other words when its
world is written again. The history is the same.

## Summary sheets and levels of truth (26 December 2026)

**Pure data first.** A sheet is built from the last year of the export, apart from the page, so that the page and its Markdown
draw the same sections.

**Five levels of truth.** They keep the existing Canon, Scheduled and Generated labels, and add Rumour and Legend for what people
tell. What the file does not settle counts as generated, never as the author's.

**A hook has no outcome.** It is a recorded state or event that nothing recorded later closes. Several people with one aim are one
hook.

**A rumour does not correct itself.** It used to end with the true figure. The chronicle's own line now stands beside it.

## A world as text files (26 December 2026)

**One folder for each realm.** Towns, rulers and wars hang on realms, so the folders do too, and the summary names the culture. What
belongs to nobody has a folder of its own.

**Every dated line says how far to rely on it**, with ids that never change.

**Routine events are left out**, and a century keeps 35, so that a page stays under about 30 KB.

**A small ZIP writer of our own**, without compression, to avoid a dependency.

## Making a world without commands (26 December 2026)

**One catalogue.** `newWorld/options.ts` holds the categories and what changes the history. A test fails when a feature is missing
from it or has no example in one of the languages.

**The engine checks the reader's files.** `--inspect` loads them with the code a run uses, so what the page calls sound is what a
run accepts.

**Folders are chosen inside the page.** A browser gives a page the files it was handed, never where they lie, and these are read in
place. Both servers list folders to their own page only.

**No path leaves the request.** The run report says that own data was used, and the file name carries a digest of it.

**Estimates are learned.** The shape comes from measured worlds, the speed from the middle of the last twelve made on the computer.

---

## What the options cost (2026-12-26)

Each of the 21 options was timed alone, on three seeds (300 years, 8 peoples, size 4096), in processor time. Alone, each came out between
-3 and +13%, while the same option moved by up to 30 points from one seed to another. All of them together added 10%, both there and over
1000 years (seed 7: 117 s without, 129 s with). The page therefore says that once, and gives no option a cost of its own.

---

## Stories read off the history: customs, nature, travel, papers, secrets (2026-12-26)

**They read the finished history and never feed it.** The one exception is `plots`, which is told apart: its groups kill, steal and stir
up towns, so it changes the course of events. No `plots` group strikes a ruler, an heir or a written people.

**The file holds facts and names of lines; the language files hold the sentences.** A new language needs no engine work, and a file
stays small.

**An event stands beside whatever was made up about it.** A law, a paper or a secret carries the ids of the events it rests on, and every
page shows them.

**Two peoples share a custom only where one took it from the other**, and the file says how. Feasts use the chronicle's calendar, and
say when the day itself is not in the chronicle.

**A paper may lie, and is never shown alone.** What only its author says, such as a price, is not a fact, and no other feature may read
it as one.

**A secret never denies its event.** The last clue of a trail names nobody, no page gives its culprit away before a click, and the text
export keeps the truth in a file of its own, whatever the size of the realm.

**Open conflicts are read in the viewer**, from the facts the story hooks of a summary sheet use. Nothing is stored for them.

**Journeys over several roads are worked out in the viewer**, so the file has no table of pairs. The page may
change road where two land roads meet; the engine's travellers still change only in towns, and the page says so. The pace of carts and horses is a viewer
rule, because the chronicle has neither.

**Written peoples get nothing invented** unless `free-peoples` is on. `all` leaves it off.

---

## The planet's own rivers, and ice that moves (25 December 2026)

**Rivers were being thrown away.** The planet simulation ends with a full river network. History received only
height, climate and lakes, and derived other rivers on cells some 600 km wide.

**Lines, not a plane.** A channel one pixel wide does not survive resampling to the 64-unit grid. Reaches keep
their direction, so confluences and mouths fall where the planet has them. The grid's drainage is turned to
follow them.

**All drawn, few simulated.** Rivers of 500 m³ a second and more are exported, but the greatest 4% of land cells
remain what `IsRiver` means, or every region would be riverside. On seed 1866866964 over 300 years, drawn
reaches went from 58 to 5,045, river regions from 22 to 25 of 1,024, and river trade routes from none to 3.

**Cooling alone was a mild ice age.** At full depth, land below −10 °C went only from 13% to 16%. Ice flows past
the cold land that feeds it, so sheets now have a reach of their own, greatest near the poles. On three planets
at full depth they went from 10% of land to 24%, 10% to 20%, and 1% to 12% on one with little polar land.

**One field, not a frame per century.** Each place stores the depth of cold at which ice reaches it. Comparing
that with the depth of the moment gives both advance and retreat, and the model and the picture agree.

**Prehistories differ from before.** On planet 199485411 people fell from 325,000 to 220,000 and farming moved
from year 60,000 to 82,000. On 1866866964 farming hardly moved. A saved history keeps its census, but its
prehistory replays under the new ice.

**Clouds start off.** They hide the ice, and are the same white.

**Joined to the river lines this project already had.** Both sides had carried the planet's rivers into history. One
file format, one upload and one drawing are kept: `RiverCourses` and its relative widths. The engine also reads the
`reaches` form with flows, so a terrain set made for either works in both. Only rivers wide enough to count are drawn
here, where the text above speaks of every river of 500 m³ a second. The satellite view of a recorded history keeps
its own colours, because a chronicle has no climate layers. The one of Prehistory is painted from the finished planet.

---

## Dry ground for written peoples too (26 December 2026)

A homeland or a written town that turns out to be under water is struck off, and the nearest or best dry region is
taken. A party too small to leave claims its region without looking at the ground, as before, because the look is what
costs terrain samples. A region nobody has looked at may therefore still be held as land and be wet.

---

## A siege that was given up is no battle (26 December 2026)

A weapon or a manual made in memory of a lifted siege said that it came from a battle, and the chronicle has none under
that name. It now names the lifted siege. Seed 42 has one such work and the golden moves for that word alone. Seeds 2, 7,
11 and 99 are unchanged.

---

## Miners who stay when the village grows (27 December 2026)

Miners and fishers shared one number of households with the ploughmen, and that number fell from 70% of the people to 25%
in the year a village became a town. Five worlds of 600 years, the year before and the year after a mining or a fishing
place changed its rank:

| | Changes | Households before | After | Fell by half or more |
|---|---:|---:|---:|---:|
| Miners, before this | 65 | 3,390 | 1,320 | 63 |
| Miners, now | 65 | 3,630 | 3,750 | 0 |
| Fishers, before this | 80 | 5,195 | 1,865 | 77 |
| Fishers, now | 80 | 7,250 | 7,440 | 0 |

**A share of their own.** `miner`, `orewasher` and `fisher` are the mainstay of the place and are counted apart. In a
mining town miners were 11% of the people and are now 21%; fishers went from 11% to 23% in a fishing town.

**Points on a line, not steps.** How many live off the land, and how many by the mainstay, is read between a few sizes.
The number of miners never falls because a place has grown. Ore washers may now live in a hamlet: they used to arrive all
at once with the rank of village, and took the place of miners.

**What the share stands on.** Little. In 1526 a list counted 4,576 workers in one of the three mining districts of Schwaz,
in a country that may have held well over 10,000 people. In 1687, long after the best years, 14% of the 111 owners and
tenants recorded in the neighbouring village of Vomp worked in the mines (Unterkircher, *Der Anschnitt* 60, 2008, issue
5-6). A third of a town of 1,000 lies between the two. For fishing no figure was found, and it follows mining.

**Nothing in the history moved.** Ten worlds, seeds 2, 7, 11, 42 and 99 at 300 and 600 years, are the same but for
`settlements[].trades`. The golden moves for those lists alone.

---

## Fishing towns with more fishers (27 December 2026)

Fishing followed the curve of mining, because no figure for it had been found. There are two, for the same year. In 1565,
225 of the 530 households of Rye were fishermen's, among 2,468 people, and 146 of the 280 of Hastings, a town of about
1,300 (Dulley, *Sussex Archaeological Collections* 107, 1969; the people of Hastings from Farrant and Farrant, the same,
118, 1980). That is 42% and 52%, where the curve gave 23% and 31%.

**A curve of its own.** 45% up to 1,300 people and 37% of 2,500. It stays a little under the two, which were among the
great fishing ports of their coast. Above 2,500 people nothing was found, and the points are a guess. Mining keeps its
curve.

**Nothing in the history moved.** Only `settlements[].trades` differs, in fishing places alone.

---

## Every place shows what it is known for (27 December 2026)

A town known for its crafts had the same trades as a farming town: 4% of its people made cloth, in both. A trading town had
2% of its people on the roads, a shrine town 2% at the shrine and its inns, and a garrison had no soldier, as the table had
none. Mining and fishing were set right just before this, and the others now work the same way.

Share of the people in the trades of the place, five worlds of 600 years:

| Known for | Village | Town | City |
|---|---:|---:|---:|
| Crafts | 17% | 25% | 29% |
| Trade | 9% | 14% | 15% |
| A shrine | 10% | 11% | 8% |
| Soldiers | 11% | 11% | none in these worlds |

**What the shares stand on.**

- Crafts: between two towns. In York 25% of the men who became freemen in 1351-1400 were in textiles, 15% in leather and
  10% in metal (Swanson, thesis, York, 1980, table 1:1). In Ghent weavers and fullers were 54% of the guildsmen in 1358, about half of the
  people with their families (Nicholas, *The Population of Fourteenth-Century Ghent*). Ghent was among the greatest cloth
  towns there were, and its figures are partly worked out from ratios.
- Trade: merchants and carriers were 17% of the same freemen of York. Freemen are not the whole of a town, so a little less.
- A shrine: York had at least 500 clergy among about 11,000 people in 1377 (Cutts, *Parish Priests and Their People*, 1898),
  so about 5%. How many lived by the pilgrims is an estimate.
- Soldiers: Roxburgh castle mostly held 55 to 170 men, and Berwick town close to 800 in 1311-12 (Cornell, thesis, Durham,
  2006). A garrison follows the place to be held more than its people, so the share is an estimate: about 180 men in a town.

**Cloth, leather or metal.** The land decides: metal where ore is plentiful, leather in forest with water and hides, cloth
elsewhere. The line for metal is an ore richness of 0.60. At 0.35, where a mine pays, 21 of the 27 craft places worked
metal. Now 12 make cloth, 9 leather and 6 metal, the order York had.

**Fewer ploughmen.** With these shares alone a garrison town of 2,000 still had 200 ploughmen and 200 soldiers, and a
shrine town more ploughmen than monks. They had as many as a farming town of the same size, though such a place buys its
bread. From 500 people to 1,000 the number falls to 35% of the usual one, an estimate. A trade of its own is now the
largest in 81 of 85 such towns and cities. Three are level, and in one shrine town of 1,053 people ploughmen still lead.

**A guard for the ruler, and none for other walls.** In Ghent the guilds were the army, and 89 sergeants, archers and guards
are counted beside them, for about 60,000 people. So a capital keeps 20 to 50 soldiers, and other walled towns their
watchmen.

**One by one.** Priests, monks, soldiers and watchmen are shown as people and not as workshops. The export still counts them in fives,
so the schema does not change.

**Nothing in the history moved.** The same ten worlds are the same but for `settlements[].trades`. The golden moves for
those lists alone.

---

## The year of a town (27 December 2026)

First step of #440. The page of a town says what its people do in each season. It changes nothing in a history: the
worlds of seeds 2, 7, 11, 42 and 99 after 600 years are the same as before but for the new field, which adds 2 to 14 KB
to a file. The golden moves for that field alone.

**The engine exports the ground and the viewer has the words.** A region's temperature was not in the export, and the
viewer cannot work it out from the biome. `settlements[].year` gives the warmth and the name of each season, from the
same `Seasons` that armies and settlers ask. It is on towns and not on regions, because most regions have no town.

**Four kinds of year, from the coldest season.** Of the 534 towns of the five seeds, 117 freeze, 136 have a cool winter,
74 a mild one and 207 have no named seasons. A finer scale would have needed more texts than differences to tell.

**A work belongs to trades.** So a mining village mines all year, and only a town with vines prunes them. A season has
about five works on average and six at most. Only 2 of the 1,308 seasons of towns that have seasons are empty.

**The tropics have one list.** They have no wet and dry season yet; #441 is about that.

---

## A war has two sides, and a life its own voice — issue #425 (27 December 2026)

First slice of #425: the campaign account and the autobiography. Annals, realm chronicles and itineraries are unchanged.

**The basis of #238, not a second one.** An account of a war is a `Witness`, a `Record` or `Hearsay` like a life. Somebody
who fought in the war is a witness too. The basis decides how easily a year or a number slips and how round the numbers
are. Before, every account gave the exact losses, whoever wrote it.

**A side is taken only by those who had one.** In a town whose realm was in the war the writer may blame the enemy for
beginning it, and count 1.3 to 2 times as many of them. The chance goes from 60% with no learning to 25% with the most,
and is 15 points higher for a commander writing of their own war.

**The export names each mistake and its cause; the viewer does not.** `tomeContents.slips` is for tools and tests. A
panel that showed it would grade the book, which #209 asks us not to do.

**A town answers the enemy's book.** No war had accounts from both sides in five worlds of 600 years. When a town that
is about to write of a war can hear of the enemy's account, it writes of that war. No book is added: only the subject changes.

**First person in the text only.** `told`, from which a legend is made, stays in the third person.

Measured on seeds 2, 7, 11, 42 and 99, before and after:

| | 600 years | 1,000 years |
|---|---|---|
| Books, by seed | 37, 132, 69, 112, 134 (unchanged) | 75, 310, 112, 206, 317 (unchanged) |
| Campaign accounts, by seed | 3, 4, 1, 6, 5 (unchanged) | 5, 10, 1, 7, 12 (unchanged) |
| Wars told from both sides, by seed, before | none | none |
| Wars told from both sides, by seed, after | 0, 0, 0, 2, 0 | 1, 1, 0, 2, 3 |

Outside the books, two events move in seed 42 at 600 years, because a book has another subject. No commander wrote of
their own war in these worlds, so that case is only covered by a test. The seed-42 pin moves once.

---

## People leave a dead town by four ways — issue #426 (27 December 2026)

An option, `refugees`, off by default: it changes who lives where, so it changes what follows. Without it a world is byte
for byte the same, and the seed-42 pin does not move.

**About 60% stay in their realm**, close to the 60% who reached a town before. The other 40% used to leave the count
without a word. They are now those who crossed, those in the wild and the dead.

**The reason is read from the chronicle**, the last calamity within 25 years. A town dies years after what killed it, so a
shorter memory finds nothing but decline.

**No system.** It replaces one step of the abandonment, and `systemOrderHash` stays the same.

**Nobody named goes to the wild.** The engine has no place for a person outside a town. #427 can change that.

People in towns at the end, without and with the option:

| Seed | 300 years | 600 years | Towns given up in 600 years |
|---|---|---|---|
| 2 | 22,115 → 22,115 | 20,218 → 20,405 (+0.9%) | 2 → 1 |
| 7 | 125,082 → 124,889 (−0.2%) | 320,711 → 335,597 (+4.6%) | 28 → 21 |
| 11 | 57,365 → 57,024 (−0.6%) | 58,607 → 58,583 (0.0%) | 11 → 14 |
| 42 | 97,401 → 96,785 (−0.6%) | 140,783 → 158,399 (+12.5%) | 16 → 17 |
| 99 | 187,095 → 187,075 (0.0%) | 276,727 → 267,097 (−3.5%) | 41 → 48 |

The gaps at 600 years go both ways. The histories part after the first abandoned town, and the rest is chance.

---

## The groups outside the realms get a history — issue #427, steps 1 and 2 (27 December 2026)

An option, `first-peoples`, on top of `--early-centuries`. Off by default. Without it a world with early centuries is what it
was, apart from the schema number, and the seed-42 pin does not move.

**The rule of the early centuries holds.** The history is read and never written. On seeds 2, 7, 11, 42 and 99 over 900 years,
realms, towns, figures and all other events are the same with and without the option. Trade, marriages and raids between
tribes and realms are the next steps of #427, and will end this.

**No list of techniques.** A group learns three things only: herds, crops and remedies. The first two are ways of life the
engine had already, and the third is read from the apothecaries of towns.

**Knowing less has a cost.** The first version let groups learn, and almost nobody died out: a country simply filled up again.
Now those who know less than the others of their country lose ground to them.

**A tribe needs a realm.** Groups join against somebody, so a world without realms has no tribe. The name and the chiefs come
from a language made for each culture. No realm, written people or other tribe has the same name.

**Written peoples.** The culture a written people comes from forms no tribe unless `free-peoples` is on.

Measured over 900 years on a made-up pack of 256 places with three written peoples and eight small realms:

| Seed | Groups at the start | Unchanged at the end | Joined a realm | Merged | Left | Died out | Tribes | Lasted 100 years |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 2 | 72 | 11 | 33 | 15 | 8 | 2 | 0 | 0 |
| 7 | 496 | 80 | 112 | 119 | 20 | 15 | 114 | 76 |
| 11 | 214 | 28 | 41 | 55 | 16 | 5 | 59 | 41 |
| 42 | 239 | 17 | 94 | 44 | 17 | 6 | 65 | 36 |
| 99 | 515 | 57 | 112 | 165 | 32 | 16 | 136 | 78 |

The columns after the third count every group there ever was, those born of others included. "Unchanged" means a group of
the first year that still lives, learned nothing and was in no tribe. In all, 13% of the first groups are. People outside the
realms at the end are between 0.5% and 16% fewer than without the option.

---

## Towns and those outside the realms deal with each other — issue #427, step 3 (27 December 2026)

**A feature of its own.** `first-peoples` promises that no realm notices it. Trade and marriages break that promise, so they
are in `contact`, which brings `first-peoples` with it. Whoever wants tribes and an untouched history still has both.

**Refugees are in `first-peoples`.** To follow the people of a dead town in the wild only reads the history. A test compares
the two exports. Everybody who took to the wild in the ten worlds below is followed.

**Small on purpose.** A trader is worth half a person of a town's limit, and a wedding moves one to three people. Prices,
routes and relations between realms do not see any of it.

**Written peoples have no part in it** unless `free-peoples` is on. None of the 1,277 ties below is with one of their towns.

Measured over 600 years on the made-up pack of steps 1 and 2, with `refugees` and `first-peoples`, without and with
`contact`:

| Seed | Ties | Half lasted | Towns with one | Married into towns | Out of towns | Groups that moved in | People in towns |
|---|---:|---:|---:|---:|---:|---:|---|
| 2 | 0 | | 0 | 0 | 0 | 0 | 14,928 → 14,928 (0.0%) |
| 7 | 449 | 43 years | 52 | 1,376 | 729 | 12 | 219,866 → 249,937 (+13.7%) |
| 11 | 103 | 19 years | 13 | 147 | 55 | 2 | 63,370 → 50,829 (−19.8%) |
| 42 | 282 | 36 years | 34 | 625 | 410 | 5 | 126,423 → 146,820 (+16.1%) |
| 99 | 443 | 32 years | 35 | 1,050 | 485 | 11 | 155,954 → 164,333 (+5.4%) |

The last column goes both ways because the histories part at the first tie. What the groups add to the limits at the end is
far smaller. Seed 2 has few groups and none ever traded, so its two worlds are the same.

---

## Tribes raid towns, and realms answer — issue #427, step 4 (28 December 2026)

**A feature of its own**, like `contact`, because people die and towns shrink. The two can be used apart. A tribe does not
raid a town that one of its groups trades with.

**Raiders do not conquer.** They want food and animals and go home. A tribe that could take towns would need laws, taxes
and heirs, which would make it a realm.

**A village given up is rare.** With one chance in 12 after a raid by a strong tribe, a first run lost too many villages.
It is now one in 25, and never the capital, a walled town or the last town of a realm.

**Four answers, none of them best.** Walls stay but protect one town. A hunt often finds nobody and leaves a grudge.
Tribute feeds the tribe. Peace ends when the realm takes a group's country.

**Written peoples are left alone** unless `free-peoples` is on.

Measured over 600 years on the made-up pack of the earlier steps, with `refugees` and `contact`, without and with `raids`:

| Seed | Raids | Succeeded | Towns raided | Dead in towns | Dead in tribes | Given up at once | Walls | Hunts | Tribute | Peace | People in towns |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 14,928 → 14,928 (0.0%) |
| 7 | 119 | 88 | 34 | 395 | 552 | 4 | 17 | 20 | 15 | 10 | 249,937 → 216,692 (−13.3%) |
| 11 | 44 | 34 | 10 | 142 | 155 | 1 | 3 | 5 | 5 | 2 | 50,829 → 61,043 (+20.1%) |
| 42 | 103 | 76 | 28 | 285 | 545 | 2 | 7 | 29 | 10 | 8 | 146,820 → 145,635 (−0.8%) |
| 99 | 122 | 92 | 29 | 414 | 491 | 3 | 10 | 21 | 11 | 7 | 164,333 → 167,888 (+2.2%) |

"Dead in tribes" counts raids only, not hunts. Raids succeeded against 259 of 334 open towns (78%) and 31 of 54 walled
ones (57%). Those who go against walls are the strong tribes, so the walls do more than that difference says. Seed 2 has no
tribe and does not change. As with `contact`, the last column goes both ways because the histories part at the first raid.

---

## Births, deaths and moves — issue #429 (28 December 2026)

One rate, up to 3.8% a year, stood for births, deaths and everybody who came. With `births-and-deaths` they are counted apart.

**2% a year at best, and a setting.** We found no rate for new villages with free land, so any default is an estimate and `--growth` changes it. The first one, 1%, left the world
with a quarter of its people after 600 years. 2% ends with as many as before and still starts more slowly.

**Few come from outside.** Newcomers leave another town. The land outside the realms gives some in the first century only.

**A failed harvest had to reach villages with room.** At first a hungry year only counted where the land was full. The slow world was almost never full, and recorded famines
fell from 1,856 to 29. A village now sows for the people it has. The first version of that emptied whole worlds: seeds 7 and 42 ended with a single living realm each.
The worst harvest now counts like 26% too many people.

**The infant rate never ran.** The yearly step asks about a child for the first time at 1, so the 19% for the first year in `AnnualMortality` is not used, and 32% of the
children followed die before 15. With the feature the first year is asked about at 1. Without it nothing changes, or every old world would.

Seeds 2, 7, 11, 42 and 99, with no other option:

| | 300 years, without | at 1% | 600 years, without | at 1% | at 2%, the default |
|---|---:|---:|---:|---:|---:|
| People | 489,058 | 92,394 | 817,046 | 222,297 | 820,674 |
| Living towns | 260 | 137 | 436 | 233 | 406 |
| Towns of 1,000 people or more | 122 | 36 | 259 | 67 | 245 |
| Growth over the first 50 years, median | 3.1% | 1.5% | 3.0% | 0.9% | 1.7% |
| Years to reach 1,000 people, median | 89 | 171 | 100 | 242 | 157 |
| Abandoned towns | 14 | 0 | 98 | 17 | 21 |
| Places that lost half of their people | 25% | 3% | 50% | 20% | 33% |
| Realms that fell | 1 | 0 | 6 | 4 | 7 |
| Recorded famines | 324 | 351 | 1,856 | 1,300 | 2,313 |
| Wars | 66 | 14 | 177 | 98 | 139 |
| Children followed who died before 15 | 30% | 48% | 32% | 49% | 52% |

Places are abandoned much less often than before: people who leave in time, and land that is seldom full, both spare them. At 1%, cities had 1.03 births for each death over the last 50
years, and villages 1.24.

The Stone Age model grows by up to 12% in a century, which is 0.11% a year. That is not too fast, and it stays as it is.

---

## Food and goods that really move — issue #430 (28 December 2026)

A road raised the limit of the towns at both its ends, and nobody gave anything up. With `moved-goods` a town receives what another has sent.

**The old number became a ceiling.** The trade part of the limit now says what a town can pay for. Whether it gets that depends on who has food to spare.

**A town buys ahead of its people.** It first bought for 10% more people than it had. That left it almost no room to grow, and the world ended with 37%
fewer people. It now buys for up to 45% more.

**Small places do not buy.** Every village with a road bought a little and none was left to sell. A place now buys only if its trade could feed a quarter of its people.

**The capital lost its bonus.** It was worth 40% of its limit and came from nowhere. A levy on the towns of the realm replaces it.

**Villages till more when a town calls,** up to 35%, so that a hungry world does something about it before its towns shrink.

Seeds 2, 7, 11, 42 and 99, with no other option:

| | 300 years, without | with | 600 years, without | with |
|---|---:|---:|---:|---:|
| Living towns | 260 | 240 | 436 | 395 |
| People | 489,058 | 370,323 | 817,046 | 613,621 |
| Towns of 3,000 people or more | 47 | 33 | 86 | 46 |
| Places under 1,000 | 138 | 134 | 177 | 191 |
| Abandoned towns | 14 | 13 | 98 | 103 |
| Recorded famines | 324 | 287 | 1,856 | 1,697 |
| Wars | 66 | 39 | 177 | 140 |
| People fed by the roads | 144,734 | 54,696 | 320,773 | 111,310 |

In the last year of the 600, 16% of all food was sent, 6% of that was lost on the way, and a fifth was taken by the realms. The largest towns are not much smaller:
seed 11 even ends with one of 12,168 people against 8,177. Seed 2, which is poor and scattered, keeps fewer than half of its people.

---

## Seasons that matter — issue #440, step 3 (28 December 2026)

A harvest failed without a cause, killed at once, and winter was a disaster like another. With `hard-seasons` each town lives by its own year.

**One option, one setting.** Harvests, stores, winters, roads and levies lean on each other, so they come together. `--harshness` says how hard it is.

**The same dead, at another time.** The yearly step still counts what a failed harvest costs. The dead then wait for the quarter before the next harvest, and the
stores are eaten first. The cost is raised by 5% before the stores are counted, or the usual setting would have been milder than a world without it.

**A sickness crosses as much as before over a year.** The first rule only slowed it in the closed season, and it reached half as many towns. The factor is now
divided by its own mean over the year.

**Realms learn from what they live through.** Memory of bad years counts for half, roads and reading for a quarter each. They come to it at 2% a year.

Totals over 600 years in seeds 2, 7, 11, 42 and 99, at the usual harshness:

| | Without | With |
|---|---:|---:|
| Living towns | 436 | 425 |
| People | 817,046 | 742,801 |
| Dead in recorded famines | 375,462 | 392,314 |
| Dead in recorded hard winters | 2,092 | 7,469 |
| Saved by the stores | | 87,455 |
| Wars | 177 | 198 |

Recorded deaths are 6% higher. Hunger and cold too small to be written down killed about 101,700 more, which a world without the feature does not count. Seeds differ:
seed 42 ends with 11% more people, seed 2 with 32% fewer.

An earlier build, with the slower sickness, was swept over seeds 2, 7 and 42. Hunger and cold killed nobody at 0, 59,000 at 50 and 515,000 at 200.

---

## Peoples who follow their herds — issue #428, first slice (28 December 2026)

Every realm lived in towns, on steppe as anywhere else. With `nomads` a realm born on steppe moves with its herds.

**People really move.** Each community has a place for every quarter of the year. While it is away, a sack, a plague or a disaster finds only
the 15% who stayed. The town in the file is the winter place, and its population counts everybody.

**Home in the hardest quarter.** The first rule sent people home when more than half a quarter was winter. A winter of 60 days lies
across two quarters, so many communities never came home. Now the hardest quarter is always spent there.

**Birth on steppe decides, for invented realms.** The colonies of such a realm on open, dry land live the same way. A written people does so
only when its author says it, wherever it lives.

**They may settle.** After three generations, a long foreign rule, good soil or the loss of the herd can end this life. The first two were asked for; without
the third a community with no beasts would still have moved.

Settlements founded over 600 years in seeds 2, 7, 11, 42 and 99, and those that began as herding communities:

| Biome | Settlements | Herding | Share |
|---|---:|---:|---:|
| Steppe | 38 | 11 | 29% |
| Desert | 10 | 3 | 30% |
| Tundra | 16 | 1 | 6% |
| Grassland | 261 | 15 | 6% |
| Savanna | 40 | 2 | 5% |
| Forests and taiga | 164 | 0 | 0% |

Three of the 39 realms of these seeds begin on steppe: one in seed 7 and two in seed 11. The other seeds keep the very same history.

| | Seed 7 without | with | Seed 11 without | with |
|---|---:|---:|---:|---:|
| Living towns | 144 | 147 | 53 | 43 |
| People | 320,711 | 330,777 | 58,607 | 71,308 |
| Wars | 36 | 39 | 36 | 36 |
| Towns sacked | 21 | 38 | 14 | 22 |
| Herding communities, ever | | 17 | | 15 |
| Still moving at the end | | 5 | | 8 |
| Settled down | | 12 | | 6 |
| Armies that found nobody | | 0 | | 13 |

In seed 7 most communities live on good grassland and settle: 8 for the soil and 4 for lost herds. In seed 11, 4 of the 6 settled under
another people. The histories part early, so the differences between the columns are not all the work of the herders.

---

## The desert, the ice and hordes — issue #428, the rest (29 December 2026)

Of five seeds, three had nobody on steppe, and settlements on desert and tundra lived like any other.

**Born there, when there is room.** Homelands were chosen among good land only, so harsh land had to wait for a settler. Now up to a third of the first homelands go to the
desert, the tundra and the steppe, where the map has at least 12 regions of them. The poorest homelands are given up first and the number of realms stays the same.

**A tendency, not a law.** A place that a realm of towns founds on such land may live either way. The dice of each place decide, not its people.

**In the desert, the river decides.** Building by the water was a request: that is where the fertile ground is. The first rule gave river fields in proportion to a town's part of its
region, and no town but one passed 500 people. The strip along the water is now shared by the square root of that part. 21 of 43 desert places stand on a river in seed 11, against 14 of 39 before.

**Two bugs seen on the pages.** Where winter fills every quarter, hunters stayed home all year: they now leave in the quarter with the least winter, or in the third one when all are alike. And a horde
plundered one town eleven times in a row: it now leaves it alone for 15 years.

**A war does not end a caravan.** At first any closed border did, and seed 11 had 74 caravans with 13 still going. Eight years of waiting gave 39 and 7.

**Hordes are rare, take no land, and are a feature of their own.** Many lines of herders could each have raised one; seed 11 had 13, some at the same time. One in the world at a time, with 40 years of quiet, leaves 6.

Settlements founded over 600 years in seeds 2, 7, 11, 42 and 99 with `hordes`, and those that ever lived on the move:

| Biome | Settlements | Moving | Share | Share in the first slice |
|---|---:|---:|---:|---:|
| Tundra | 79 | 74 | 94% | 6% |
| Steppe | 49 | 33 | 67% | 29% |
| Desert | 43 | 18 | 42% | 30% |
| Grassland | 226 | 24 | 11% | 6% |
| Savanna | 36 | 2 | 6% | 5% |
| Forests and taiga | 133 | 0 | 0% | 0% |

| Seed | People without | with | Living towns without | with | Hordes | Strikes | Won | Realms that paid |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 2 | 20,218 | 19,097 | 18 | 21 | 0 | | | |
| 7 | 320,711 | 283,735 | 144 | 157 | 3 | 49 | 33 | 14 times |
| 11 | 58,607 | 86,737 | 53 | 96 | 6 | 51 | 42 | 17 times |
| 42 | 140,783 | 124,674 | 75 | 49 | 0 | | | |
| 99 | 276,727 | 236,470 | 146 | 140 | 2 | 17 | 8 | 4 times |

Seeds 7, 42 and 99 end with 11 to 15% fewer people: a homeland on tundra feeds fewer than the one it replaced. Seed 11, dry and cold, ends with half as many again.

---

## A year seen by season — issue #440, step 2 (28 December 2026)

Nearly every event is dated day 0, so a view by season would have put the year in one quarter.

**An estimate, in a field of its own.** The real dates do not change. `likelyDay` is worked out from the finished log, with a random
stream that comes from what happened and not from the number of the event, and the viewer always calls it likely. No history moves.

**No reason, no day.** Offices, ranks, occupations, friendships, alliances and declarations of war keep the year alone. So does the death of
somebody in a plague dated only by its year, since the sickness may have been over by the day drawn.

**Only real causes bind.** The first version kept all the events of a person in the order of the log. A father's journey then put off
the birth of his child, and 39% of births fell in the last quarter. Now only some orders are kept: birth first, death last, wedding
before child and journey, and one ruler after another. The last quarter has 27% of births.

Seeds 2, 7, 11, 42 and 99 over 600 years, 236,288 events:

| | Events |
|---|---:|
| Likely day | 123,954 (52%) |
| Day or quarter recorded | 12,851 (5%) |
| Year alone | 99,483 (42%) |

Events by quarter, among those with a likely day:

| | 1 | 2 | 3 | 4 |
|---|---:|---:|---:|---:|
| Births | 3,045 | 3,127 | 3,264 | 3,523 |
| Deaths | 3,914 | 4,390 | 4,452 | 5,893 |
| Weddings | 2,382 | 1,978 | 2,432 | 1,551 |
| Journeys | 19,727 | 11,289 | 14,386 | 14,545 |

Deaths lean to the end of the year, since they come after all else the person did in it. In these worlds no day puts an effect before
its cause. The files grow by 0.7%.

**Feasts keep their own day.** `customs` had already settled a day for the feast of an event known by its year. It can differ from the
likely day.

---

## Seasons of each place — issue #441 (28 December 2026)

Every place had four quarters of 90 days, and the tropics had no season at all. A town at 60° had the same winter as one at 25°.

**Calculated, never stored.** The year of a place comes from its latitude, warmth and rain, which the world already has. No
random draw is used, and the total rain of a year does not change.

**Names for all, movement by choice.** The lines of the chronicle name the new seasons in every world. Armies and settlers wait
for them only with `local-seasons`, because that changes the history.

**About 60 days at the least.** The first version let a winter or summer be 45 days. In cool countries spring and autumn then had 135 days each.

**The rains close roads.** Without a rule for places that are wet all year, no army could ever move there, so they
are open in their best quarter.

Winter outside the tropics, in days, for the 327 towns there founded in seeds 2, 7, 11, 42 and 99 over 600 years:

| Latitude | Towns | Shortest | Median | Longest |
|---|---:|---:|---:|---:|
| 20–29° | 115 | 59 | 59 | 59 |
| 30–39° | 106 | 59 | 59 | 151 |
| 40–49° | 78 | 109 | 170 | 233 |
| 50–59° | 17 | 207 | 271 | 313 |
| 60–69° | 6 | 299 | 327 | 349 |
| 70–79° | 5 | 360 | 360 | 360 |

Of the 207 towns in the tropics, 182 have one rainy and one dry season, 6 have two of each, 18 have rain all year and 1 is dry all year.

The same five worlds with and without `local-seasons`:

| | Without | With |
|---|---:|---:|
| Living towns | 436 | 463 |
| People | 817,046 | 855,062 |
| Wars | 177 | 152 |
| Battles | 759 | 498 |
| Sieges | 365 | 258 |
| Sieges lifted | 64 | 117 |
| Towns sacked | 92 | 53 |

There is less war, since the tropics lose the rainy quarters. People do not rise everywhere: seed 99 has 250,366 against 276,727.

---

## Ordinary working lives — issue #144 (28 December 2026)

Commissions, books and masterpieces left 47% of grown people with nothing of their own. This adds two options,
`working-lives` and `common-trades`.

**The rule, written down once.** Somebody who reached 16 has *nothing of their own* when they have no title, office, army
service, campaign, plot, quarrel, wound, claim, revenge, commission, book or masterpiece, were never named on a work, and had no turning
point. Journeys, marriages and memories do not count. On the five seeds this rule gives 2,897 of 6,136 without the options.

**Name before inventing.** Roads, walls and trade routes were recorded and led by nobody. Naming a person who lived there
costs no event.

**A name leaves a memory.** That changes the history, so it is an option. The change is small: over 300 years, 4 to 13 events of
some 15,000 differ or are gone, nearly all of them about who grew fond of whom.

**The merchants first.** They were the largest group with nothing, and their ventures already had a beginning and an end.

**A clerk's post was too easy.** The first version made 656 clerks, and only 20% of scribes had nothing. There is now one post in a
town and two in a capital, and it takes longer to find one. Farmers had nothing to tell (80%), so they and the shepherds came to
have fields and flocks they can lose.

Seeds 2, 7, 11, 42 and 99 over 300 years, share with nothing of their own:

| Occupation | Without | `working-lives` | Both |
|---|---:|---:|---:|
| All | 47.2% | 37.0% | 36.4% |
| Merchant | 77% | 31% | 29% |
| Scribe | 64% | 35% | 31% |
| Guild | 58% | 56% | 56% |
| Clergy | 51% | 48% | 53% |
| Soldiery | 41% | 39% | 38% |
| Court | 28% | 28% | 31% |
| Official | 0% | 0% | 0% |
| Farmer | | | 28% (212 people) |
| Fisher | | | 37% (152) |
| Miner | | | 60% (20) |
| Shepherd | | | 1 of 2 |

The aim was below 40% in all and no occupation above 60%. Miners are at the limit, and there are few of them. 74% of lives still have
no turn at all. Objects and books stay at 73 and 162 with `working-lives`, and are 68 and 169 with both, where careers differ.

---

## Life while the plates move (27 December 2026)

Every planet's plates ran for 1,200 million years and people appeared when they stopped. Nothing was told of life in
between, and every world seemed to take the same time.

**The plates keep their 1,200 million years.** A length of its own for each world was considered. Short histories have
less time for old mountain belts and ores, the youngest stars have no room for longer ones, and saved planets were
grown for 1,200. What differs is when the first animals appear: 300 to 800 million years before the present, 500 on
average.

**A story, not a simulation.** Dates and causes come from the log of plate events in the planet file. The living things
are invented from the seed and the page says so. Real logs hold about a thousand events, so at most five of the largest
are told, two of a kind, with room between them. The second of a kind has words of its own.

**No tree of life for each continent.** The plates count landmasses but do not follow one through its splits and mergers.

**The same roll in two places.** The engine dates the first animals in `world.formation`, and the viewer repeats the roll
so that saved planets have the story too. Tests on both sides pin the same values.

**Nothing in the history moved.** `world.formation` has one more entry, `ComplexLife`, and the golden moves for that alone.
No field is new, so the schema number does not change.

---

## From the Big Bang to the star (30 December 2026)

The birth of a world opened on the dust around its star, after a spinner that lasts until the engine has said what the
seed makes, about nine seconds on a busy machine. Nothing told of the universe or the galaxy before that.

**It starts where the spinner was.** Everything up to the first stars is the same for every world, so it plays before
the engine answers. If the answer is late the story waits at the first stars, which go on twinkling.

**The viewer tells it, not the engine.** `world.formation` is dated from the birth of the star, and nothing before that
depends on the seed except the galaxy, which the export already has. No field is new and no history moves. The list on
the Cosmology page still starts at the star.

**The galaxy is the exported one.** Its size, bulge, bar, number of arms, their pitch and our place in it come from
`cosmology.galaxy` (`cosmosScene.ts`). The turning ends with the star at its exported azimuth. The gathering of small
clouds before that is an illustration.

**Arms are a pattern of light.** Stars go round at their own speeds and brighten where they cross an arm. Arms made of
the same stars throughout would wind up within a few turns. The pattern keeps pace with our star.

**Two scenes and one star.** The opening has a worker of its own. The dust scene loads behind its last stage, where it
shows only the star, at the same place and size, so the change from one to the other is not seen.

---

## An opening that shows what it says (31 December 2026)

The opening said that the Big Bang has no centre, and drew a ball that grew out of one point. Neutrinos burst from the
middle of the view, and the whole universe shrank to make its first threads.

**The expansion has no edge.** The glow fills the view from the start. Points drift apart and fade out as others take
their place, and the ripples in the glow are stretched as new ones come in too small to see (`stretchAt` in
`cosmosScene.ts`). Inflation cools and thins what is there, and its end heats space again.

**Gas falls to the thread nearest it.** The threads then grow where they are, and the space between them empties. What
falls into the galaxy swings round as it comes.

**The galaxy has light between its stars.** A haze over the plane of the disk uses the same arms and bar as the points.
Dust lies along the inner side of each arm, where gas runs into it. This is still staged and not simulated.

**Each stage of the opening lasts nine seconds.** It has more to read: what happens and why, then what is left of it
today. `COSMOS_PACE` slows the scene with the words. The stages after the star keep their 4.5 seconds.

**Nothing in the export or the history moves.**

---

## Annals and chronicles tell a whole period — issue #425 (30 December 2026)

Second slice of #425: the annals of a town and the chronicle of a realm. Itineraries and namesakes are left for the third.

**Ten facts, and not the last five events.** These books gave the last four or five events of their subject, whatever they
were. In a large town that was a birth and two journeys. `WrittenAnnals` weighs what happened over the whole period, and
takes up to ten facts, spread over the years and not all of one sort. A plague that reached six towns is one fact, and so
are bad harvests that follow each other. The event's own significance could not choose: one old town had 1,060 notable events.

**Each fact has its own basis.** The writer remembers the years since they were eight. For the years before, they have the
papers of a house of letters, the town's books, or talk. `tomeContents.basis` is `Witness` only if every fact told is remembered.

**A court has a side.** A chronicle written for its realm, 80% of them with no learning and 45% with the most, counts
more enemy dead, puts the blame on the enemy, and does not say how a lost war ended. Annals never do. They complain of the
grain that was taken, but the fact is right.

**One ruler for another.** A writer who was not there may give one deed to the ruler before or after: the deed nearest a change
of ruler, within eight years. It is one at most each time somebody writes. Namesakes alone would have been too rare: 1 of
43 second-hand lives had a grown one in the same realm. `TomeSlipKind.Person` says who it was, and `givenToId` who the book names.

Measured on seeds 2, 7, 11, 42 and 99, before and after:

| | 300 years | 600 years |
|---|---|---|
| Books, by seed | 17, 41, 27, 46, 31 (unchanged) | 37, 132, 69, 112, 134 (unchanged) |
| Annals and chronicles, by seed | 19 in all | 3, 11, 2, 11, 11 |
| Deeds given to the wrong ruler, by seed | 1, 3, 0, 4, 1 | 1, 5, 0, 6, 7 |
| Events, by seed | unchanged in number | +0, +1, +0, +35, +0 |

**A few events move, because these books are read.** A scribe picks the subject of a legend among the people the town's books
name, and somebody who looks for a lost book reads them too. The books name other people now, so other legends are begun
and other searches succeed. At 600 years this is 22 events in seed 7 and 56 in seed 42.

---

## Whoever took the roads says "I", and one person is taken for another — issue #425 (30 December 2026)

Third and last slice of #425: itineraries and mistaken identity in a life.

**"I" for the traveller's own words.** A traveller who wrote the book, or paid somebody to write it down, tells it in the first
person. That is 8 of 30 itineraries at 300 years. The others are written by somebody else and stay in the third person, with
a basis like a life.

**A road is told once.** The books listed every trip, so a merchant had the same line ten times. Trips between the same towns
for the same reason are one sentence now, with how often. Robberies, deaths and new homes on the way are told each time. They
were never told before. A journeyman, a mason and a soldier used to travel "as a guest", and have their own reason now.

**A deed from a neighbour on the throne or a namesake.** A life written by somebody who never met its subject may hold one deed
of the ruler before or after them, or of somebody of the same name in the same realm. It is a deed people talk about: a
war, a faith, a town, a quarrel. A first version also gave away trades and the founding of houses. That was four books in
five, and always the same sentence.

Measured on seeds 2, 7, 11, 42 and 99, annals and chronicles included:

| | 300 years | 600 years |
|---|---|---|
| Books, by seed | 17, 41, 27, 46, 31 (unchanged) | 37, 132, 69, 112, 134 (unchanged) |
| One person given for another, by seed | 1, 3, 0, 4, 1 | 4, 5, 0, 9, 9 |

At 600 years the number of events differs from before the two slices by -5 in seed 7 and +31 in seed 42, for the reason given above.

---

## Nobody is hurt after their death — issue #440 (30 December 2026)

Checking #440 again found five people, in five worlds of 600 years, whose likely day of death came before a wound of the same year. The estimate was
right and the wound was wrong.

**The end of a siege rolled for the dead.** Everybody in a besieged town is written down when the siege begins. When it ended, each of them could be
wounded, killed or honoured, even those who had died in the meantime. In seed 11 somebody died of a plague in 371, and again of wounds later that year.

**Now nothing more happens to them.** What became of them in that siege stays `Unresolved`, and their page says nothing about it. They are still named among those
who were in it.

Seeds 2, 7, 11, 42 and 99 over 600 years, before and after: 236,314 and 236,307 events. People, living towns, wars, famines and fallen realms are the same in all
five. Nobody is wounded after their death or dies twice.

---

## Annals and chronicles beside the record — issue #209 (30 December 2026)

The first slice compared campaign books only. Annals and realm chronicles now have the same, with their own rules.

**The choice is written down, not guessed.** The viewer cannot know from the text what a writer could have told. Each passage therefore keeps the
list it was chosen from, with the place in the text of everything it tells. The list holds only what such a book is about. Measuring a book against every
event of a realm would say that all of them leave out almost everything.

**Side by side, without a verdict.** A year or a number that differs is shown beside the real one and is not called wrong. How the book came to say it is known
to the engine (`slips`), and stays out of the page.

**Two endings join the books.** The abandonment of a town and the fall of a realm were never told, although little else matters as much to those who
lived there. A chronicle tells the end of its own towns and of realms it fought. Annals tell the end of the town, of a town whose people came there, and of a
realm that once held it. Over 600 years, on five seeds, the books tell all 9 realms that fell in their view and 29 abandonments out of 53.

The number of events in each of the five worlds is the same as before. The text of the books changes, so the golden moves, and the schema goes to 94.

---

## A realm that watched the sky writes about it — issue #214 (30 December 2026)

A realm could note comets for centuries and be no likelier to write an account of the heavens. When it wrote one, the book carried the readings
in the data and said nothing of them.

**A register is material.** Sightings and readings held count together, and eight of them give all they can give. The odds that a book is about the sky go
from 8 to 16% up to 22 to 30%, by the learning of the town. A scribe or a ruler who orders a book may also ask for one. Only the kind of book moves.

**A book tells what was held.** At most three readings: another comet before another opinion on the same one, a counted return before a guess,
the newest first. A wrong reading is given as it was held. If the comet had already come back too soon, the book knows.

**A faith is no longer needed.** A learned hand may write from the register alone, and the book is then about the realm. Books of a faith keep their
own teaching, with the readings among it.

Ten worlds of 600 years (seeds 2, 6, 7, 11, 17, 29, 42, 46, 47 and 99):

| | Before | After |
|---|---:|---:|
| Books | 993 | 993 |
| Accounts of the heavens | 52 | 105 |
| Of these, carrying a reading | 34 (65%) | 81 (77%) |
| Of these, telling it in the text | 0 | 81 |
| About a realm, without a faith | 0 | 47 |
| Share of books on the sky, realms with no sighting | 3.9% | 3.9% |
| with 1 to 7 sightings | 4.7% | 9.7% |
| with 8 or more | 6.0% | 13.0% |

Events go from 473,212 to 473,121. Seed 42 has no comet anybody could see, and its books on the sky are as before.

The three kinds that the issue found missing (rites, teachings, histories of things) are written now, so nothing was changed for them.
The schema goes to 95 for the reading a passage gives. The golden does not move, since seed 42 has no comet to read.

---

## The ground of the maps, sooner and kept (30 December 2026)

The 3D ground was worked out in one worker and painted on the page, so it came slowly and flying over it stopped now and then.

**Workers do everything but the drawing.** There is one for every two cores the browser reports, eight at most. They work out the ground, its colours and its slopes. Shaders are
compiled without holding the page.

**What is looked at comes first.** Tiles are asked for from the middle of the view outwards, coarse before fine. A level only flown through waits.

**Noise is worked out once.** Neighbouring points share the corners of the same cells. Waves of 24 pixels and more are sampled every fourth pixel and joined by
a cubic. The ground moves by 0.1 m on average and 27 m at most, so this is not the same ground to the metre.

**Ground already seen is kept in the browser**, up to 200 MB, and what was used longest ago goes first. The map's panel says how much there is and has a
button to empty it. `DRAWING` in `historia-cellar.js` must go up when the drawing changes, or old tiles stay. `ground.test.ts` holds a
fingerprint of the ground, and fails when it changes.

On a GTX 1050 Ti, Satellite, high quality:

| | Before | After |
|---|---:|---:|
| First ground | 2.4 to 3.4 s | 0.9 to 1.6 s |
| Whole view, first visit | 13.4 to 15.0 s | 9.6 to 12.7 s |
| Whole view, ground already seen | same | 1.5 to 1.7 s |
| Slow frames in six seconds of flight | 7 to 11 | 0 to 1 |

On an Intel UHD 630 at medium quality, slow frames go from 51 to 73 down to 4 to 14. Part of that is a coarser picture while the view
moves: its share of the pixels a side went from 0.75 to 0.6 on Medium, and from 0.6 to 0.55 on Light. High is unchanged.

**Left alone.** Names, towns and shadows were profiled too. Nothing in them stood out, so they were not rewritten.

---

## A world file in columns — issues #231, #232 and #235 (30 December 2026)

More than half of a world's JSON is field names, a fifth is words repeated, and a tenth is ids. Issue #231 proposed tables for the large
collections, #232 a vocabulary and short ids, and #235 a binary form if it beat the rest.

**The form is the file's, not the document's.** Tables inside the JSON would have meant a new schema, a second shape for every reader, and a field list
to keep in step. A file ending `.hxw` holds the same document in columns, whatever its fields, and gives the same bytes back. The schema number and the
golden do not move, and the JSON is still one command away.

**What was compared.** Worlds of 600 years, in MB on disk:

| | Seed 7 | Seed 99 |
|---|---:|---:|
| JSON, gzipped (gzip 6) | 6.2 | 8.0 |
| Rows as lists, one header (#231) | 4.3 | 5.5 |
| The same with a vocabulary (#232) | 3.95 | 5.0 |
| A list for each field, still JSON | 3.6 | 4.6 |
| Typed columns in bytes (`.hxw`, gzip 9) | 2.1 | 2.7 |

**Gzip stays around it.** Brotli would take 2% off and zstd 11%, and browsers would need a decoder sent along with the page.

**What the page gains**, medians of three through the real loader, in Node:

| | Seed 7, gzipped JSON | `.hxw` | Seed 99, gzipped JSON | `.hxw` |
|---|---:|---:|---:|---:|
| Time to open | 1.9 s | 1.3 s | 2.4 s | 1.1 s |
| Memory kept | 96 MB | 80 MB | 120 MB | 99 MB |
| Peak | 286 MB | 281 MB | 310 MB | 327 MB |

The memory comes from rows sharing one string for each id and word. Tables alone gave none, since the page builds the same objects from them. The peak does
not go down. Writing takes the engine about a second more.

**One name is one world.** The state and the planet beside a world are named without its extension, so the servers treat `a.json.gz` and `a.hxw` as the
same world. Making it again replaces it in whichever form it was. Worlds already saved open as before, and one carried on keeps its form.

A small world gains less: 0.45 to 0.20 MB for 100 years, where the names of things and the map weigh most.

---

## A world made in a third of the time (30 December 2026)

Rule for this work: the same seed gives the same bytes, and a change that gains nothing is left out.

**What took the time.** A profile showed walks over whole lists for one answer: the routes of a town, the towns near a founding, the undertakings of a plot,
the rank of a house. They have an index now. `RouteIndex` and `Foundings` give the same towns in the same order.

**Three jobs at once at the end.** Writing the JSON, compressing it and saving the state followed one another. The compression now reads from
`HandedOverStream` while the JSON is being written, and the state is saved beside them. The simulation itself stays on one thread.

**Compiled beforehand.** The command line is published ready to run. The runtime no longer instruments a run that is over in seconds.

**The engine built for release.** `make`, the documentation and the viewer started the debug build. They start the release build.

Seed 7, 300 years, gzipped JSON, on four cores: 8.8 s before and 3.0 s after, medians of three. The simulation goes from 4.7 to 2.0 s. Four reference
worlds of 200 to 600 years, two of them with every option, are the same to the byte.

---

## What only the page of a person wants stays packed (30 December 2026)

In a world of 1,200 years, 9,460 people and 81,894 events, a third of the memory was the bonds between people. The map uses none of them.

**Five lists wait.** `bonds`, `affinities`, `memories`, `undertakings` and `journeys` stay as they are written in a `.hxw` until one is asked for. The first
person asked reads that list for everybody. To the code that uses a figure they are fields like the others: they are listed, copied and written as JSON.
A JSON world is read whole, as before.

**A column is put in place and forgotten.** Rows are made first and filled a column at a time, so the values are never held twice. Each field first holds a number and
then nothing: without that, V8 laid every row out again at the first value of another kind, and bonds took 770 ms instead of 250.

**Indexes are made when asked for**, and the overview shows itself before it weighs every life to find the five that mattered most.

| | Before | After |
|---|---:|---:|
| Opening on the overview | 1.76 s | 1.10 s |
| Opening on the map | 1.85 s | 1.75 s |
| Memory on the map | 86 MB | 47 MB |
| Memory on the overview | 83 MB | 78 MB |
| Highest memory while opening, in Node | 357 MB | 246 MB |

Times are medians in Edge. **The memory comes back**: once every kind of page has been opened, it is 105 MB against 101. The gain is for those who came for the map.

---

## A lighter site, and a sky that does not hold the page (30 December 2026)

**One language at a time.** Every reader fetched the French texts. Only English comes with the page now, since a missing text falls back on it. Another language
is fetched when it is read. The shared chunk goes from 1.34 MB to 506 KB.

**French is not there when the reader reads English.** Code must not work a French sentence out and then drop it: the overview did, and failed on a number format
that was itself a translation. `numberLocale` gives the format now. What is worked out from a catalog and kept must follow `whenLanguageComes`.

**The 3D modules are served without comments and spaces**, 1.9 MB instead of 4.4. Each keeps its licence notice, or says where its source is.

**The night sky is worked out in a worker.** The Cosmology page stood still for 2.6 to 2.8 s and now shows in 0.12 to 0.17 s. The picture is the same to the pixel.

The text of 45 pages was compared before and after, in English and then in French after a change of language: 730,746 characters, no difference.

---

## The other form of a world is asked about, and keeps its files (30 December 2026)

`a.json.gz` and `a.hxw` share one state and one planet. Deleting a world already left both to the other form, but continuing did not: a dated
world took them along to its new length, and the other form could no longer be continued or show its planet. Both servers now leave them.

**A world without a length in its name is continued in place**, so its other form is deleted: it would be shorter than the state beside it. The
reader is asked first. The servers answer 409 `forms`, apart from `exists`, since agreeing to lose one world is not agreeing to lose another.

---

## A town that comes back is not given up — issue #486 (31 December 2026)

A town was given up once it had been under half its peak for long enough. Nothing asked whether it was growing. Over eight seeds, 19 of the 24 towns given up
in 300 years had more people than ten years before. One city of seed 42 went from 4,743 to 6,225 people in its last eleven years.

**Now it must also have gained nobody**, neither in the last ten years nor since the wait to give it up began. Both are read from the series kept for the export.
No state is added, so a saved world continues as before.

**Ten years alone were not enough.** They stopped every case above, and still gave up a city that had climbed from 4,084 to 10,241 people in 75 years, after one
setback. Over 1,000 years, 39% of the towns given up were well above their lowest point of the last sixty years. With the whole wait asked too, 18% are.

**The count of bad years still runs through a recovery.** A counter of declining years was tried early on and never gave up anything, since a town falls in five years
and climbs for forty. Recovery therefore holds the end back and does not start the count again.

**Tried and left:** asking that a town be back near its lowest point. It needs one more number to choose, and did no better over 1,000 years (19%). **Not tried:** a peak
that fades over the generations, which needs a second peak beside the one that is shown.

| `make scorecard` | Before | After |
|---|---:|---:|
| Given up while growing, 300 years, 8 seeds | 79% | 0 |
| Given up while growing, 1,000 years, 3 seeds | 73% | 0 |
| Settlements given up, 300 years | 24 | 10 |
| Share of settlements given up, 1,000 years | 40% | 28% |
| People, 300 years | 926,000 | 953,000 |
| People, 1,000 years | 806,000 | 838,000 |
| Share of realms that fell, 1,000 years | 27% | 15% |

The last line rests on a handful of realms in three worlds, and says little.
