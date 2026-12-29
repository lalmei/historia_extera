# Configuration

A run can be configured from the viewer form, from command-line flags, or through the public
`WorldConfig` record. There is no persistent config file and no live reload, so every change
requires a new generation run.

## Viewer form

The `/new` page exists in the development server and the packaged apps, not in a static viewer build. It opens as
**All on one page** or **Step by step**, and both hold the same settings. The browser remembers the choice of layout.

| Setting | Fresh-form value | Accepted values | Practical effect |
|---|---:|---|---|
| Terrain generator | Evolving planet | Evolving planet or Quick terrain | Simulates a planet's plates and prehistory first, or uses procedural terrain. Hidden for a rerun and when you use your own data. |
| Generation seed | random 32-bit value | 0 to 9,007,199,254,740,991; decimal or `0x` hex | Derives procedural terrain, names, cosmology, and random simulation choices. |
| Recorded history (years) | 300 | 1–5,000 | Sets the length of the civic record. Runtime and export size grow with it. |
| Civilization count | 5 | 1–64 | Requests this many founding peoples. Low-habitability worlds can found fewer. Hidden for an evolving planet, whose prehistory yields up to six, and replaced by the number in a peoples pack. |
| World dimensionality | 4,096 | 512–8,192 in steps of 256 | Sets the square map extent and number of 128-unit regions. Replaced by the size of your own terrain. |
| Planetary wrapping | on | on or off | Joins the left and right edges for terrain, drainage, adjacency, distance, and map rendering. |
| What kind of history? | Simple | Simple, Rich or Full | Chooses optional features together. See below. |

The size presets are Small 2,048, Medium 4,096, and Large 8,192. The form also enforces a
minimum size based on 16 regions per requested civilization.

The shared `DEFAULT_PARAMS` used when reconstructing incomplete saved settings is seed 42,
300 years, 8 civilizations, size 4,096, and a bounded map. A completely fresh `/new` form
intentionally replaces the seed, uses 5 civilizations, and enables wrapping.

The form cannot set the map raster resolution, the calendar, the region size, the grid strides, or the procedural
terrain settings.

### Optional features

**Simple** turns everything off. **Rich** turns on every option that only adds to a history. **Full** also turns on the
options that change its course, `real-ways` included. No start turns on `free-legends` or `free-peoples`. Once you
change a single option, the form shows **Your own**.

The options are grouped, and each group has **All** and **None** buttons. Each is marked with whether it changes the
history or only adds to it:

| Group | Changes the history | Only adds |
|---|---|---|
| Nature | `land`, `mines`, `climate`, `herds`, `local-seasons`, `nomads`, `hordes`, `hard-seasons` | `nature` |
| Society | `markets`, `moved-goods`, `births-and-deaths`, `vassals`, `learning`, `heresies`, `fires`, `refugees`, `contact`, `raids`, `working-lives`, `common-trades` | `customs` |
| Mysteries and tales | `plots` | `legends`, `free-legends`, `rumours`, `secrets`, `papers`, `omens`, `old-omens`, `free-peoples`, `first-peoples` |
| After the fall | | `ruins`, `reclaim` |
| Roads and travel | `real-ways` | `travel` |

With `hard-seasons` chosen, **How hard?** sets `--harshness`: 50, 100, 150, 200 or 300.
With `births-and-deaths` chosen, **How fast do villages grow?** sets `--growth`: 5, 10, 20 or 30.

The names are those of the `--with` flag, except `real-ways`, which is `--real-ways`.
[Optional features](../simulation/optional-features.md) says what each one does.

### My data

A folder on this computer can supply:

- a peoples pack, which sets the number of civilizations, and whether to follow the first centuries (only for a pack
  with origins);
- terrain, which sets the size, and the wrapping if its manifest declares it;
- a planet to explore in 3D, only together with terrain;
- how many seeds to try until a world agrees with the pack's histories: 1, 5, 20 or 50, starting at 1;
- the seed of your sky, any safe whole number, negative included.

Your files are read and never changed.

### Saved settings

**My settings** saves, renames, deletes, exports and imports sets of choices. An exported file leaves out folder paths
and the sky seed. The summary estimates the time and file size of the run from the last worlds made on this computer.

## CLI and Makefile

The direct CLI defaults to seed 1, while `make generate` passes seed 42. Both default to 300
years, 8 civilizations, size 4,096, and a 256-pixel export raster. East/west wrapping is off
unless `--east-west-periodic` is present.

The CLI also exposes optional features (`--with`), peoples packs, a Stone Age census, the sky
of a Vintage Story save, output formatting, event samples, fingerprint-only mode, external
terrain, and terrain baking. See the [command-line guide](../guide/cli.md) for the exact
flags and manifest format.

## `WorldConfig`

These defaults apply when the C# library is called directly:

| Property | Default | Contract and effect |
|---|---:|---|
| `Seed` | `1` | Unsigned 64-bit master seed. Not part of `ConfigHash`; exported separately. |
| `Years` | `300` | Non-negative number of years. Zero builds the opening state without annual simulation. |
| `StartYear` | `1` | First civic year and event label. `WithPrehistory` sets it to 0. |
| `WorldSize` | `4096` | Positive side length in world units. |
| `EastWestPeriodic` | `false` | Makes east and west identical boundaries. Part of `ConfigHash` only when true. |
| `RealWays` | `false` | Journeys and marches are charged the way over the ground or by sea. Part of `ConfigHash` only when true. |
| `SeasonHarshness` | `100` | How hard bad seasons are with `hard-seasons`, from 0 to 300. Part of `ConfigHash` only with that feature, and when it is not 100. |
| `EarlyCenturies` | `false` | Follows the groups outside the realms year by year. Needs a pack of peoples with origins. Changes nothing else in the history. Part of `ConfigHash` only when true. |
| `Features` | `None` | The [optional features](../simulation/optional-features.md) of this world. `WorldFeatures.Parse` reads the names `--with` takes. Part of `ConfigHash`, by name, only when any is on. |
| `RegionSize` | `128` | Positive region side length, no larger than the world. |
| `TerrainStride` | `256` | Positive power-of-two coarse terrain spacing. |
| `HydrologyStride` | `64` | Positive river-derivation grid spacing. |
| `InitialCivilizations` | `8` | Non-negative founding count request. `WithPeoples` and `WithPrehistory` replace it. |
| `Calendar` | 360 days, 4 seasons | Days must be positive and divide evenly into a positive season count. Part of `ConfigHash` only when not the default. |
| `UnitsPerTravelDay` | `12.0` | Finite positive conversion from abstract map units to travel days. |
| `Terrain` | defaults below | Parameters for the procedural sampler. |
| `TerrainSource` | empty | Provenance of a non-procedural backend. Use `WithTerrain` for raster inputs. Part of `ConfigHash` only when set. |
| `Latitudes` | 90 to −90 | Latitudes of the north and south edges, north above south. `WithTerrain` sets it from the manifest. Decides the strength of the seasons, and the modelled climate of a raster map. Procedural terrain ignores it for climate. Part of `ConfigHash` only when not pole to pole. |
| `PeoplesSource` | empty | Digest of a peoples pack. Set by `WithPeoples`; must match the pack given to the run. Part of `ConfigHash` only when set. |
| `Prehistory` | none | A Stone Age census to begin from. Can only be set by `WithPrehistory`. Its digest is part of `ConfigHash` when present. |
| `AstraSeed` | none | Takes the sky from this Vintage Story seed instead of `Seed`. Names and history still use `Seed`. Part of `ConfigHash` only when set. |
| `MapRasterResolution` | `256` | Positive presentation resolution. Excluded from `ConfigHash`. |

A periodic world must be divisible by `RegionSize`, `TerrainStride`, and
`HydrologyStride`. The world must also have at least 16 regions per requested founding
civilization, unless it begins from a census. `WorldConfig.MinimumWorldSize` calculates that
floor for library callers. `WorldConfig.Validate` checks these rules when a world is built.

`WorldConfig.WithTerrain(RasterTerrainSampler)` sets `WorldSize`, `TerrainSource` and
`Latitudes` from the loaded raster set. Do not assign raster provenance by hand. A custom non-raster
backend must supply its own stable content identity; see [integration](../dev/integration.md).

`WorldConfig.WithPeoples(pack)` sets `PeoplesSource` and `InitialCivilizations` from a
[peoples pack](../guide/peoples.md). `EarlyCenturies` needs a pack with origins.

`WorldConfig.WithPrehistory(census)` sets `StartYear` to 0, `RegionSize` to 1/128 of the world,
and `InitialCivilizations` to the realms the census yields. The world size must be divisible by
128, and the seed and wrapping must match the census. From the command line this is
`--prehistory`, which needs `--terrain` and cannot be combined with `--peoples`.

## Procedural terrain settings

| Property | Default | Meaning |
|---|---:|---|
| `ContinentScale` | `6000.0` | Land/ocean wavelength in world units. Larger values create broader landforms. |
| `RidgeScale` | `1600.0` | Mountain-ridge wavelength. |
| `RainfallScale` | `2800.0` | Regional rainfall wavelength. |
| `TemperatureVarianceScale` | `7000.0` | Broad temperature-noise wavelength. |
| `GeologyScale` | `5200.0` | Geologic-activity wavelength. |
| `LakeScale` | `900.0` | Inland-water noise wavelength. |
| `BaseLandHeight` | `520.0 m` | Maximum base elevation before ridges. |
| `RidgeHeight` | `2400.0 m` | Additional elevation contributed by ridges. |
| `OceanDepth` | `900.0 m` | Deepest generated ocean floor below sea level. |
| `EquatorTemperature` | `29.0 °C` | Mean generated temperature at the map equator. |
| `PolarTemperature` | `−17.0 °C` | Mean generated temperature at the north and south edges. |
| `LapseRate` | `0.0065 °C/m` | Cooling applied above sea level. |

These are library-only settings. The current implementation does not apply dedicated range
validation to them, so the defaults are the supported baseline. A caller changing them is
responsible for finite, meaningful values and for treating the result as a different
simulation configuration.

## What participates in identity

`ConfigHash` covers every simulation-affecting `WorldConfig` field and procedural terrain
setting, plus the digests of external terrain, a peoples pack and a census. It omits:

- `Seed`, because the export stores it separately;
- `MapRasterResolution`, because it changes presentation sampling rather than history.

Settings added since the first release count only when they are used, as the table above says.
A world that leaves them alone therefore keeps the hash it had before they existed.

System names, order, and cadence have their own `SystemOrderHash`. Exact reproduction needs
the seed, both identities, and compatible engine behavior. A config hash is provenance, not
a promise that different engine versions implement the same model.

## Coordinates and time

Map coordinates are abstract `(x, z)` world units. Procedural climate treats the middle row as the
equator and the north and south edges as poles, and a raster map can declare a narrower band of
latitudes in its manifest. Historia Extera does not export geographic latitude and longitude, and
`x` should not be described as longitude unless a consumer explicitly defines that convention.

The civic calendar is an engine abstraction: 360 days divided into four 90-day seasons.
Seasonal temperature uses hemisphere and map position, but it is not calculated from the
exported planet's orbit or axial orientation. There is no local solar time.
