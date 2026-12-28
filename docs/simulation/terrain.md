# Land, water and sky

Before anybody lives in a world, the engine makes its heights, climate, rivers and biomes, divides it into regions,
works out how good each piece of ground is to live on, and puts a sky above it. The calendar is described here too,
because the seasons depend on where a place lies on the map.

The ground is worked out once, before the first year. After that realms change who owns the land, never its shape.
Placing the first peoples on it is described in [Before the realms](prehistory.md).

## The order of creation

A world is built in a fixed order (`WorldBuilder.Create`):

1. The configuration is checked. A world too small for its peoples, or a joined map whose size does not divide evenly,
   is refused here.
2. The terrain source is chosen: seeded noise, or a map you supplied.
3. Names, the sky and the world's own designation are drawn from the seed.
4. A coarse grid of ground samples is taken. Rivers, coasts, mountain passes and ruggedness are worked out from a finer
   grid.
5. Regions are filled in from both.
6. A world with no land at all is refused.
7. The event `WorldCreated` is recorded, with the world's name, whether it is a planet or a moon, and the ages of its
   galaxy, star and world.

The first peoples are founded next. That needs at least one region with a habitability of 0.25 or more, and the run
stops with an error if there is none.

## Sampling the ground

A terrain source can be asked about any point of the map. It answers with:

| Field | Unit | Meaning |
|---|---|---|
| Height | metres | Above or below sea level, which is always 0 |
| Temperature | °C | Yearly mean |
| Rainfall | 0–1 | Dry to wet |
| Geologic activity | 0–1 | Quiet to restless ground |
| Forest and shrub density | 0–1 | How much grows there |
| Water | none, ocean, lake or river | What covers the point |
| Ore | 0–1 | Only when the source measured it. Otherwise geologic activity stands in for it |

A source also declares which of these it really measured, and the viewer lists them on the **Overview** page as
**Capabilities**.

Exact samples can be slow when the source is another program, so the engine takes few of them (`TerrainAtlas`):

- a **coarse grid**, one sample every 256 units (`TerrainStride`), from which points between are interpolated;
- a **finer grid**, one every 64 units (`HydrologyStride`), used for rivers and slopes;
- **exact samples**, taken only where the answer matters, such as choosing the site of a town.

The export records how many samples the simulation used, and separately how many were taken to draw the map.

### Procedural terrain

By default the ground comes from layered noise, with one derived seed for each field.

- **Land and sea.** A broad continent noise decides both. There is land where it is positive, and sea, down to 900 m
  deep, where it is negative.
- **Height.** Land rises with the continent noise, up to 520 m. Ridges add up to 2,400 m, but only inland, so coasts
  stay low.
- **Temperature.** The middle row of the map averages 29 °C and the north and south edges −17 °C. Noise moves this by up
  to 3.5 °C, and each 1,000 m of height takes off 6.5 °C.
- **Rainfall.** Regional and belt noise vary it around a middling value, and cold air carries less.
- **Forest and shrub.** Both follow rain. Forest also needs warmth and thins between 1,400 and 2,600 m.
- **Lakes.** They lie on low ground, under 420 m, where a separate noise is high.

A seed can come out almost entirely under water. If less than 1% of a world would be land, the sea is lowered until
about 25% is; every other world is left as the noise made it.

The twelve scales and heights are [library settings](../reference/configuration.md#procedural-terrain-settings).

### A map of your own

`--terrain` reads a map from image layers instead. The **Evolving planet** choice in the viewer does the same, after
simulating a planet's plates to produce the height, temperature, rainfall, lakes, ore and rivers. Only a height layer is
required. What a map leaves out is modelled:

| Missing layer | What stands in for it |
|---|---|
| Temperature | Latitude (29 °C at the equator to −17 °C at a pole) and height |
| Rainfall | Bands by latitude: wet at the equator, dry a quarter of the way to the pole, wet again at 60%, dry at it. Less in cold or high places |
| Geologic activity | Height, from 200 m to 2,200 m |
| Forest, shrub | Rain, warmth and height, as above |
| Ore | Geologic activity |
| Rivers | Worked out from the shape of the land, as below |
| Lakes | Nothing. The map then has no lakes |

The file format is in the [command-line guide](../guide/cli.md), and `--emit-terrain` writes a procedural world in it.
The contents of the files are part of the world's identity, so an edited map is a different world.

## Climate and latitude

Each row of the map has a latitude (`LatitudeSpan`). A map normally runs from the north pole to the south pole, with the
equator in the middle, and procedural terrain always does. A supplied map can declare a narrower band with `latitudes`
in its manifest, such as 60 to 30 for a temperate country. The band then decides how strong the seasons are, and any
temperature and rainfall the map did not supply.

A region's climate stays the same for the whole history, unless the [optional feature](optional-features.md)
`climate` is on.

## Rivers, coasts and shelter

Rivers are derived from the shape of the land (`HydrologyGrid`), on the 64-unit grid:

1. Hollows are filled just enough for water to run out of them.
2. Water flows from each cell to its steepest lower neighbour, among eight.
3. Each cell counts the cells that drain through it. The wettest 4% of land cells are rivers.

A **confluence** is a river cell fed by at least two others. An **estuary** is a river cell on the coast. **Shelter**
measures how enclosed a piece of water is by the land around it, and is what makes a harbour.

River and sea access are full within 64 units and fall to nothing at 384 units.

A map that supplies its own river courses has them used instead. The same 4% cut then picks the widest rivers, and the
viewer draws their true course. Smaller streams on the map do not count as rivers in the simulation.

Rivers matter to town sites, [trade](trade-and-crafts.md) and [floods](calamities.md). On the derived grid they are
valleys, without channels or banks. A river cannot shift, dry up or be dammed.

## Slopes and passes

**Ruggedness** is the average slope between a cell and its land neighbours, scaled from 0 to 1 (`LandformGrid`).

A **pass** is a saddle: lower than the ridge on two sides and higher than the valleys on the other two. It counts only
if the ridge stands at least 25 m above it on average, and the country within two cells is rugged enough (0.30).
Passes attract towns.

## Biomes

A biome is a name for a climate. The first rule that fits decides:

| Order | Condition | Biome |
|---:|---|---|
| 1 | Sea or lake | Ocean, Lake |
| 2 | 2,100 m or higher | Glacier below −8 °C, otherwise Alpine |
| 3 | Below −10 °C | Glacier |
| 4 | Below −2 °C | Tundra |
| 5 | Rain above 0.88 and under 220 m | Wetland |
| 6 | Below 6 °C | Steppe if rain is under 0.25, otherwise Taiga |
| 7 | Below 20 °C | Desert under 0.18 rain, Steppe under 0.38, Grassland under 0.58, otherwise Temperate forest |
| 8 | 20 °C or warmer | Desert under 0.20 rain, Savanna under 0.48, otherwise Tropical forest |

Nobody can live in Ocean, Lake, Glacier or Alpine regions. Elsewhere the biome has no say in where people settle: that
choice reads the rain, warmth and height themselves. Crafts do read the biome, because it says what grows there.

## Regions

Land is claimed, settled and fought over in square **regions** of 128 units. A default world has 32 × 32 of them, or
1,024. A region touches its neighbours to the north, south, east and west.

Each region is read at 16 points and keeps:

- whether it is land (more than half the points are dry);
- its average fertility, temperature, rainfall, height, ruggedness and forest;
- its *best* river access and harbour, because a town will use the best spot rather than the average one;
- its ore;
- its habitability.

**Fertility** is best at a rainfall of 0.55 and 14 °C, and falls away on both sides. It drops to 30% at 1,800 m.

**Habitability** says how well people could live there. It is 0 for water and for the biomes above. Otherwise:

```text
(0.70 × fertility + 0.18 × river access + 0.12 × harbour) × thin air × rough ground
```

Thin air lowers the result to as little as 0.55 between 1,200 and 2,100 m. Rough ground lowers it to as little as 0.70.

Habitability decides where peoples can begin, where realms [expand](settlements.md), and how forgiving a bad harvest is.

The coarse grid can mistake a small bay for land. If a party looks closely and finds no dry site, the region becomes
sea or lake for good (`FoundUnderWater`).

## Ore

A region's ore is the richness reached by its best 10% of land, so that a small rich seam counts without making the
whole region a mine. When the map has no ore layer, the region's geologic activity is used.

At 0.35 or more, a region is worth a mining party, a town there can be a mining town, and its trade can live from
mining. By default a seam never runs out. The [optional feature](optional-features.md) `mines` changes that.

Geologic activity also governs volcanoes and earthquakes, building stone, and some holy places.

## Choosing a site

Once a region is chosen, the exact place of a town is picked from an 8 × 8 grid of points inside it (`SiteSelection`).
Points under water are skipped. The highest score wins:

| Quality | Weight |
|---|---:|
| Fertile soil | up to +1.00 |
| River close by | up to +0.30 |
| Meeting of two rivers | +0.14 |
| Sheltered sea close by | up to +0.28 |
| Mountain pass | +0.12 |
| Steep ground | down to −0.90 |
| Thin air, from 900 to 2,200 m | down to −0.30 |

A mining party looks for something else: ore counts for up to 0.85, soil only 0.35, and steep or high ground costs
less.

The site also gets a label, which the viewer shows as the reason the town stands where it does: a mine, a frontier post,
a meeting of rivers, a river mouth, a harbour, a pass, a riverside, a coast, or open country.

Later, towns share the country around them (`Hinterland`). Every town within 700 units pulls on it, the larger and
closer ones more, and what a town is left with affects how it grows. See [People and towns](settlements.md).

## A joined world

With **Planetary wrapping** in the viewer, or `--east-west-periodic`, the east and west edges are the same line. The
noise, drainage, neighbours, distances and roads all cross it. North and south stay closed.

Wrapping is on in the viewer's form and off on the command line. The world size must divide evenly by the region size
and by both grids. A supplied map must say whether its edges meet; if it says they do, the engine checks them and
refuses a map with a visible seam.

## Calendar and seasons

A year has 360 days in four seasons of 90. Library callers can choose other numbers, as long as the days divide evenly
by the seasons.

A season's warmth is the region's yearly mean, moved by up to 16 °C each way (`PolarSwing`). The swing is widest at the
poles and nil at the equator. The first season is midwinter in the north and midsummer in the south. None of this is
worked out from the planet's tilt or orbit, although the export has both.

Below 2 °C (`CampaignFloor`) a season is closed:

- Armies do not open a campaign or a siege there. See [Realms and war](realms-and-war.md).
- Realms do not send settlers there. The chance in the open seasons is raised to match, so cold country is settled at
  the same yearly rate, only at other times of year. Ground that never thaws gets one chance a year.

### The local year

The quarters are the same everywhere, but the seasons of a place are not (`LocalYear`). They follow from its latitude, its
warmth on each day and its rain:

| Season | When |
|---|---|
| Winter | Below 5 °C. About 60 days at the least |
| Summer | Above 15 °C. About 60 days at the least, unless the warmest day stays under 10 °C |
| Spring and autumn | Between the two |
| Thaw | Takes the place of the other three where the warmest day stays under 10 °C |
| Rains and dry season | In the tropics, within 22.5° of the equator. The rains follow the sun a month behind it, twice a year near the equator and once further out. The more rain a place has, the longer they last. A desert is dry all year |

Some events, such as a battle in the depth of winter or a siege in the rains, mention the season of the place in their
wording. A place whose year is the same all through gets no such wording. Armies and settlers follow the quarters
above, unless [`local-seasons`](optional-features.md#local-seasons) is on.

The harvest is worked out once for the whole year. See [People and towns](settlements.md) and [Plague, disaster and
hardship](calamities.md).

## The sky

Each world has a galaxy, a star, companion planets, moons and comets of its own, all from the seed. The world may be a
planet or the moon of a giant.

Almost none of this affects the history. Comets are the exception: a realm with a living scribe or cleric may write down
a comet it sees, and scholars may then predict its return, rightly or wrongly. See
[Works, books and knowledge](works-and-knowledge.md).

`--astra-seed` gives a world the sky of a Vintage Story save that runs Astra Extera. In the viewer it is **Seed of your
sky**. Names and history still come from the world's own seed.

[Cosmology and scientific scope](../dev/cosmology.md) explains the physics and its limits.

## Settings

| Setting | Default | What it changes here |
|---|---|---|
| `--seed` | 1 | The procedural ground, the names and the sky |
| `--size` | 4,096 | The side of the map, and so the number of regions |
| `--east-west-periodic` | off | Joins the east and west edges |
| `--terrain` | none | Uses your own map. It also sets the size and latitudes |
| `--astra-seed` | none | Uses the sky of a Vintage Story save |
| `--raster` | 256 | The detail of the exported map. It does not change the history |
| `--with climate`, `mines`, `land` | off | Let climate, ore and soil change over time. See [Optional features](optional-features.md) |

Region size, grid spacing, calendar and noise settings can only be set from the library. See
[Configuration](../reference/configuration.md).

## In the viewer

- **Map** shows biomes, elevation, a satellite view or habitability, with rivers as an overlay. **Relief** flies over
  the ground in 3D.
- **Regions** lists them all. A region's page gives its habitability, fertility and mean height.
- **Cosmology** and **Formation** show the sky and how the world came to be.

The export does not hold a region's ore or ruggedness.

## In the code

| Subject | Source |
|---|---|
| Order of creation | `src/HistoryEngine/World/WorldBuilder.cs` |
| What a sample holds, fertility | `src/HistoryEngine/Terrain/TerrainTypes.cs`, `src/HistoryEngine/Terrain/ITerrainSampler.cs` |
| Procedural terrain | `src/HistoryEngine/Terrain/ProceduralTerrainSampler.cs` |
| Supplied maps | `src/HistoryEngine/Terrain/RasterTerrainSampler.cs`, `src/HistoryEngine/Terrain/RasterGrid.cs` |
| Baking a map | `src/HistoryEngine/Terrain/TerrainRasterBake.cs` |
| Coarse, fine and exact samples | `src/HistoryEngine/Terrain/TerrainAtlas.cs` |
| Rivers, coasts and shelter | `src/HistoryEngine/Terrain/Hydrology.cs` |
| Supplied river courses | `src/HistoryEngine/Terrain/RiverCourses.cs`, `src/HistoryEngine/Terrain/RiverLine.cs` |
| Ruggedness and passes | `src/HistoryEngine/Terrain/Landform.cs` |
| Biomes | `src/HistoryEngine/World/Biome.cs` |
| Regions and habitability | `src/HistoryEngine/World/Region.cs`, `src/HistoryEngine/World/RegionGrid.cs` |
| Town sites | `src/HistoryEngine/World/SiteSelection.cs` |
| Shared country | `src/HistoryEngine/World/Hinterland.cs` |
| Calendar and seasons | `src/HistoryEngine/World/Calendar.cs`, `src/HistoryEngine/World/Seasons.cs` |
| Sky | `src/HistoryEngine/World/Cosmology.cs`, `src/HistoryEngine/World/AstraSky.cs` |
