# Design: town plans (T1, T2 and T3)

Status: **coded, 2026-12-24.** Sections 1 to 11 were coded first with wards filled by blocks. The maintainer of the fork
then asked for single houses that follow the population, for a painted look with the detail of a hand-drawn village map,
and validated section 12, towns on the map when zooming in. Section 13 says what changed; where it differs from an
earlier section, section 13 is right. Features T1, T2 and T3 of the source features audit (`source-features-audit.md`,
branch `docs/source-features-audit`). Line numbers refer to `main` at `c6963b96`, and to TownGeneratorOS at `7fbc87a`.

## 1. Goal

The page of each settlement shows a street plan: wards, houses, market, walls, gates, castle, roads and water.
The plan follows what the world records about the place, for **any year** of its life.

- **T1**: the plan itself.
- **T2**: rivers and coasts.
- **T3**: a year slider. The town grows, is walled, sacked, shrinks and falls into ruin.

The history records no street and no building. The plan is an illustration, and the page says so.

Out of scope: any change to the engine or the world file, interiors, and naming of streets or districts.

## 2. Source, licence and credit

| Item | Fact |
|---|---|
| Source | [watabou/TownGeneratorOS](https://github.com/watabou/TownGeneratorOS), written in Haxe, 4,416 lines |
| Licence | GPL-3.0 (`LICENSE`). The source files carry no notice of their own |
| Compatibility | GPL-3.0 and AGPL-3.0 code may be combined (section 13 of each). The ported part **stays GPL-3.0** |
| Use | Port to TypeScript of the geometry, building and ward code |
| Not used | The font `maroubra.png`, which has no stated licence, and the whole interface |

Ported files live in their own folder with the licence text, a GPL-3.0 header, the author, the source commit and the
statement that they were changed. `NOTICE` gains an entry, as for World Orogen.

The published source has no water, as its `README.md` says, and no notion of time. T2 and T3 are original work.

## 3. What the world file knows

Checked on two generated worlds: seed 42 (41 settlements, 300 years) and seed 7 (130 settlements, 400 years).

### 3.1 About the place

| Fact | Where | Finding |
|---|---|---|
| Size | `population`, `peakPopulation`, `tier` | From 78 to 14,902 inhabitants today, up to 37,825 at the peak |
| Trade | `specialization` | Farming, Pastoral, Fishing, Mining, Crafts, Trade, Shrine, Military, or none |
| Site | `site` | Plain, Riverside, Confluence, Estuary, Coastal, Pass, Mine, Strategic in these worlds |
| Roads | `tradeRoutes[].road.points` | Every recorded road ends exactly on its town: 26 of 26 ends, and 142 of 142 |
| Other routes | `tradeRoutes[]` without a road | Only 15 of 41 and 58 of 130 settlements have a recorded road. For the rest, the direction of the other town is known |
| Rivers | `world.rivers` | Straight pieces on a 64-unit grid. A riverside town lies 0 to 64 units from one |
| Coast | `world.raster` | 16-unit cells on a 4,096-unit world. Coastal towns lie 34 to 72 units from water |

Rivers and coast are known by side and direction, not by their exact course through a town. That is enough to
place the water on the correct side, not to trace its true banks.

### 3.2 About each year

| Fact | Where | Finding |
|---|---|---|
| Population | `series`, metric `population` | One value a year for all 171 settlements, from the founding year, without gaps |
| Peak | `peakPopulation` | Above the highest yearly value for 37 of 171, because the peak fell within a year |
| Walls raised | event `SettlementFortified` | Present for every walled town |
| Walls lost | see 4.4 | **No event says it.** It can be deduced |
| Seat of a realm | `timeline.capitalAt` | Known for each year, moves included |
| Faith | `timeline.faithAt` | Known for each year |
| Temples | `holySites[].foundedYear` | 7 and 34 settlements have a recorded holy site |
| Trade | event `SettlementSpecialized` | One year for each settlement that has a trade, never changed afterwards |
| Routes | `foundedYear`, `endedYear`, `road.builtYear`, `road.pavedYear` | Known for each route |
| End | `abandonedYear` | 8 of 41, and 23 of 130 |

## 4. Validated design

### 4.1 One layout, many years

The layout is computed **once** for the whole life of the town. The year only decides which parts of it exist. Streets
and houses therefore never jump when the slider moves.

- `layout(world, settlement)`: all wards, plots, streets, the wall line, and the places kept for a castle and temples.
- `stateAt(layout, year)`: what stands in that year.
- Drawing is a third, separate step.

### 4.2 What the facts decide in the layout

| Fact | Effect |
|---|---|
| **Peak** population | Number of wards, see 4.3 |
| Walled at any time | A wall line with towers and gates. It encloses the wards that existed when the first walls were raised. Later wards lie outside, as suburbs |
| Capital at any time, or a military town | A place for the citadel |
| Every route the town ever had | One gate for each main direction, on the true side |
| Reached the rank of town | Market square |
| Any faith or holy site | A temple near the market. Several holy sites give several, to a limit of three |
| Trade | Mix of wards: more craftsmen, merchants, barracks or farms. Fishing gives a shore ward and Mining a works ward by the gate |

The original decides market, citadel and walls by a coin toss (`Model.hx`, constructor). Here every one of
them comes from a fact.

### 4.3 Size

All settlements get a plan.

| Peak population | Wards | Original label | Settlements, seeds 42 and 7 |
|---|---|---|---|
| Under 300 | No wards: one street, a few farms | None | 5 and 15 |
| 300 to 1,500 | 6 | Small town | 12 and 43 |
| 1,500 to 4,000 | 10 | Large town | 13 and 49 |
| 4,000 to 10,000 | 15 | Small city | 5 and 13 |
| 10,000 to 25,000 | 24 | Large city | 5 and 8 |
| Above 25,000 | 40 | Metropolis | 1 and 2 |

One drawn building stands for several homes, so no scale bar is shown. The original has no layout below 6
wards, and hamlets need a short layout of our own.

### 4.4 What the year decides

| Element | Rule |
|---|---|
| Wards | Opened from the centre outwards. A ward opens in the first year the population reaches its share of the peak, and stays open |
| Houses | The number standing follows that year's population. Each plot has a fixed rank, so the same houses fill and empty. A town in decline shows empty plots |
| Walls raised | From the year of `SettlementFortified`. Rebuilt walls take the same line |
| Walls lost by a sack | From the year of `SettlementSacked`: the engine always pulls them down (`Warfare.cs:944`). Rubble marks the line until they are rebuilt |
| Walls lost by an earthquake or an eruption | The engine pulls them down one time in two (`DisasterSystem.cs:231`) and does not record it. See below |
| Citadel | From the first year as capital, or the year the military trade was taken. It stays if the court leaves |
| Temples | From the founding year of the holy site, or the first year the town has a faith |
| Trade wards | From the year of `SettlementSpecialized`. Ordinary houses before |
| Roads outside the town | From the opening of the route. A drawn way from `builtYear`, a paved one from `pavedYear`. A closed route leaves a faint road if one was built |
| Ruins | From `abandonedYear`: the last state, with broken walls and few outlines |

**Walls lost without a record.** When walls are raised a second time without a sack in between, or when the final
`isFortified` flag is false although nothing explains it, walls fell at some point. The last earthquake or eruption before
that is taken as the cause. If there is none, the walls stand until the known end. On the two worlds, sacks explain
14 losses. The four others all have a recorded earthquake that fits, so every wall is accounted for.

The world map has the same question and answers it wrongly today: `wallsStanding` (`mapLayers.ts:154`) looks only at the
first raising, so a town keeps its walls on the map after a sack. The new rule goes into a shared function, and the map uses it too.

### 4.5 The slider

- It runs from the founding year to the last year of the history, and opens on the **last year**.
- Same controls as the world map: previous, play, next. `YearScrubber`, private to `WorldMap.tsx` today, becomes a shared component.
- A line under the plan gives the year, the population and what changed that year, for example "Sacked, walls lost".
- Playing stops at the end, and when the panel leaves the screen.

### 4.6 Repeatable and safe

- The random stream starts from the **world seed and the settlement id**. The original uses one global stream (`Random.hx`), which the port replaces by an argument.
- The original starts again without limit when a layout fails (`Model.hx`, constructor). The port tries **20 times at most**, each attempt with its own seed, then falls back to a simpler plan without citadel. It never blocks the page.
- Array order replaces hash-map order everywhere, so every browser gives the same plan.
- A layout is computed when its panel is opened, and kept while the page is open. Moving the slider only recomputes the state.

### 4.7 Water (T2)

| Site | Water |
|---|---|
| Riverside | One river beside or through the town, along the nearest river piece. A bridge carries the main street when it crosses |
| Confluence | Two rivers that join |
| Estuary | A river that widens into the sea |
| Coastal, Harbour | Shore on the true side, with quays if the town fishes or trades by sea |
| Mine, Pass, Strategic | A river only if one passes within 64 units |
| Plain | None, so that the plan agrees with the page, which says "open ground" |

Wards in the water are removed before walls and streets are laid out, so that walls stop at the shore. This is why T2
changes the heart of the port and not only its drawing. T1 therefore keeps the place for it from the start. Water does not change with the year.

### 4.8 Appearance: two looks

One new panel, "Town plan", on the settlement page (`viewer/src/app/views/EntityPages.tsx:353`). Drawn in SVG, oriented as
the world map. A two-way switch chooses the look, and the browser remembers it.

| | Engraving (default) | Coloured wards |
|---|---|---|
| Ground | The page's own background | One tint for each kind of ward |
| Lines | Fine ink, special buildings darker | Same outlines, lighter |
| Water | Light tint with shore lines | Plain blue |
| Legend | None. Pointing at a ward gives its kind | List of the kinds present in that year |

Both looks use the same shapes and work in light and dark themes. Colour is never the only sign in the coloured look: the
legend and the pointer give the kind in words.

Below the plan, one sentence states what comes from the chronicle and what is imagined.

### 4.9 Saving

A "Save as SVG" button writes the plan **as shown**: same year, same look, same language, with the name and the year as its title.
Page colours are written into the file, because it must look the same outside the page, and it always uses the light
colours. The legend is included in the coloured look. The file name is made from the settlement's name and the year.

## 5. Changes by file

All in `viewer/src/app`, unless stated.

| File | Change |
|---|---|
| `town/watabou/` | GPL-3.0 port: polygons, Voronoi, path search, walls, cutting of blocks, wards. About 1,500 to 2,000 lines |
| `town/facts.ts` | World and settlement to the inputs of 4.2 and 4.4 |
| `town/layout.ts` | Attempts, fallback, hamlets |
| `town/state.ts` | What stands in a given year |
| `town/water.ts` | T2 |
| `town/saveSvg.ts` | Standalone SVG file |
| `walls.ts` | Years with walls, shared by the plan and the map |
| `mapLayers.ts`, `views/WorldMap.tsx` | Use `walls.ts` and the shared slider |
| `components/YearScrubber.tsx` | Moved out of `WorldMap.tsx` |
| `components/TownPlan.tsx` | Shapes to SVG, slider, switch, legend and button |
| `views/EntityPages.tsx` | The panel |
| `i18n/lang/en.json`, `fr.json` | Texts of section 7 |
| `NOTICE`, `docs/dev/viewer.md` (repository root) | Credit and description |

No new dependency. The code is loaded only when a plan is shown.

## 6. Determinism and compatibility

- The engine, the export, `schemaVersion` and the golden files are untouched.
- The same world gives the same plan on every machine and in both languages.
- Old saved worlds get plans. A file without yearly population shows only the last year, without a slider.
- A later change of the rules can change existing plans. The rules carry a version number, stated in the decision log.

## 7. Texts in both languages

| English | French |
|---|---|
| Town plan | Plan de la ville |
| Village plan | Plan du village |
| Engraving, Coloured wards | Gravure, Quartiers colorés |
| Save as SVG | Enregistrer en SVG |
| Castle, Temple, Market, Gate, Farm | Château, Temple, Marché, Porte, Ferme |
| Craftsmen, Merchants, Barracks, Patricians, Slums, Park | Artisans, Marchands, Caserne, Patriciens, Bas quartiers, Parc |
| Harbour, Bridge, Mine works, Ruins | Port, Pont, Carreau de mine, Ruines |
| Founded, Walls raised, Walls rebuilt | Fondation, Murs élevés, Murs relevés |
| Sacked, walls lost | Mise à sac, murs abattus |
| Walls lost to an earthquake | Murs abattus par un tremblement de terre |
| Became the capital, Abandoned | Devient la capitale, Abandon |
| Size, walls, gates and water follow the chronicle. Streets and houses are imagined. | La taille, les murs, les portes et l'eau suivent la chronique. Les rues et les maisons sont imaginées. |

Before T2 exists, the last sentence leaves water out. "Year", "play" and "pause" already exist.

## 8. Tests

Targeted only, with `node --test`:

- Same seed and id give the same shapes. The French and English views give the same plan.
- 1,000 seeds for each size, with every mix of walls and citadel: no crash, never more than 20 attempts, and a count of the fallbacks.
- No building overlaps a wall, a street or water. Every gate is joined to the centre.
- A route from the north enters from the north.
- **Years**: a plot never moves. With a stable population, the state does not change. Fewer inhabitants never give more houses.
- **Walls**: raised, sacked, rebuilt, lost to a recorded earthquake, lost without any cause. The last year always agrees with `isFortified`.
- Citadel, temples and trade wards never appear before their year. An abandoned town is in ruins from the right year.
- The saved SVG is valid XML, refers to nothing outside itself and contains the shown year.
- T2: water is on the recorded side, and a bridge exists wherever a street crosses a river.
- Time for the largest plan, with a target below 200 ms for the layout and 16 ms for a change of year on the test PC.

## 9. Browser checklist

1. Open a capital, a walled town, a village and a hamlet. Size, walls and citadel match the page.
2. Compare the gates of a town with its roads on the world map. The directions agree.
3. Play the history of a town that was sacked. Walls rise, fall and return, and no street moves.
4. Open the world map in the same years. It shows walls in the same years as the plan.
5. Open an abandoned town. It opens in ruins, and going back shows it alive.
6. Switch between the two looks. The legend lists only what is on the plan.
7. Save both looks and open the files outside the viewer.
8. T2: open a riverside, a coastal and an estuary town. Water lies on the same side as on the map.
9. Reload, then switch to French. The plan does not change.
10. Check light and dark themes, a narrow window, keyboard use of the slider, and printing.

## 10. Upstream readiness

Three branches, each on top of the one before:

| Branch | Content | Effort |
|---|---|---|
| `feature/walls-by-year` | Shared rule for walls, corrected world map | S |
| `feature/town-plans` | T1 and T3: port, layout, years, two looks, saving | L + M |
| `feature/town-plans-water` | T2 | M |

The first is a plain correction that upstream can take alone. T1 and T3 go together, because the layout must be
stable over the years from the start. Upstream must accept a second GPL-3.0 part beside World Orogen. Nothing is pushed
or proposed without an explicit request.

## 11. Decisions

| Question | Choice, 2026-12-24 |
|---|---|
| Which settlements? | All, with a simple layout for hamlets |
| Which moment? | Any year, with a slider. T3 is included |
| Which look? | Both, with a switch |
| Save as SVG? | Yes |

Set by this document, open to correction: the slider opens on the last year, and engraving is the default look.

## 12. Towns on the map when zooming in

Chosen before, on 2026-12-24: on the flat map first, then on the globe; towns are drawn larger than life; villages are
drawn by our own code; caves and interiors come later, if at all.

### 12.1 What a reader sees

| Width on the screen | What is drawn |
|---|---|
| Under 14 px | The dot of today |
| 14 to 60 px | A silhouette: built ground, wall line, water beside it |
| 60 px and more | The full plan, as on the page of the town |

The year of the map decides what stands, so moving or playing the years makes towns grow, burn and empty. The two steps
fade into each other. Roads of the map end at the edge of the town. The name stays beside it.

### 12.2 How large

A town on its true scale would never be seen. Its width follows the size of its plan, between 1.3 units for a hamlet and
4 for the largest city, on a map 100 units wide. It never takes more than 80% of the way to its nearest neighbour.

Measured on a map 700 px wide, four worlds of 41 to 89 towns: the nearest neighbour is 11 to 12 px away for half of the
towns at zoom 1, so 700 to 780 px at the closest zoom, 64. One town in ten has a neighbour under 2.7 px, 170 px at the
closest zoom: that one stays smaller.

| | Silhouette from | Full plan from | At the closest zoom |
|---|---|---|---|
| Largest city | zoom 4 | zoom 15 | 250 px |
| Village | zoom 7 | zoom 30 | 130 px |
| Hamlet | zoom 11 | zoom 46 | 80 px |

### 12.3 Speed

- Only towns inside the view are drawn, 40 at most, the largest first.
- A plan takes 20 to 200 ms to compute on the test PC, up to 900 ms for a metropolis on a busy PC. Plans are computed one
  at a time while the page is idle, and the silhouette or the dot stands in until then. A computed plan is kept.
- While the years play, only the state is recomputed, for the towns in view.

### 12.4 On the globe

The same drawing, laid on the ground through the projection the overlay already has. Towns near the edge of the globe stay
dots.

### 12.5 Changes by file

| File | Change |
|---|---|
| `town/onMap.ts` | Width of each town, level of detail, choice of the towns in view |
| `components/TownsOnMap.tsx` | The layer, the waiting list for plans |
| `views/WorldMap.tsx`, `components/MapViewport.tsx`, `components/GlobeViewport.tsx` | Place for the layer, a switch "Town plans" in the layers |
| `town/svg.ts` | The silhouette |

The engine and the world file do not change.

### 12.6 Decisions, 2026-12-24

| Question | Choice |
|---|---|
| Look on the map | In colour: the painted look of section 13 |
| Abandoned towns | Their ruins, fainter |
| A click on a drawn town | Opens its page, as the dot does. The whole town can be clicked |
| At the start | On, with a switch "Town plans" |

As coded: a town is between 1.5 and 4.6 units wide with the land around it, which fades into the terrain. A ring has the
colour of its realm. At most 10 towns are drawn in full at once. Names and icons move to the edge of a drawn town.

## 13. Houses and painting

### 13.1 One house, five people

`houses.ts` replaces the blocks of the original. A town at its peak has one house for five inhabitants, never more or
fewer, and the number standing in a year follows the population of that year.

1. Every place where a house could stand is found: plots inside the walls and in the heart of a town, rows along roads
   and lanes elsewhere. A village has only rows. One house in twenty stands alone among the fields.
2. Places are ranked: near the heart first, inside the walls before outside, along a road before along a lane.
3. The best ones are kept, in that order, which is also the order in which they are built and left.

Every house is a rectangle, or nearly one, that stands against its street. A plot with a sharp corner gets the largest
rectangle that fits, and the rest is yard. Nothing stands on a road, on a bridge or in the water. A temple is turned and
sized to fit its own plot, and a castle has a keep of two wings.

### 13.2 Water and ways

The wards meet in the middle of a river, and so does the street network of the original. `span` in `plan.ts` gives each
bank its own point: a street that crosses goes straight over the water on a bridge, and one that only passes stays on its
side. By the sea a street keeps to the land. A lane stops before the bank.

### 13.3 The country

`countryside.ts` adds ploughed fields, as many as there are mouths to feed, orchards, single trees, woods and piers. Woods
and fields follow the biome of the cell and of the eight around it.

### 13.4 Two looks

| Engraving | Painted (default) |
|---|---|
| One ink, follows the theme of the page | Colours of the climate: temperate, cold, snow, dry, tropical |
| Hatched fields, outlined woods | Trees with their shadow, plank roofs with two slopes, flat roofs in dry land, depth in the sea |

Both have the name, the population, the names of the quarters, a compass and a scale. The scale is imagined: a house is
eight metres wide. The legend by colour is gone, as the quarters have their names.

The look is our own drawing. It was inspired by the maps of Watabou's Village Generator and Medieval Fantasy City
Generator, whose code is not public and was not used.
