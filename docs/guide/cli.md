# Command-line generator

The console runner lives in `src/HistoryEngine.Cli` and builds the `historia-extera`
executable.

```bash
dotnet run --project src/HistoryEngine.Cli -- [options]
```

Use `--help` for the usage text compiled into the current checkout. The Makefile wraps the common runs (see the
[Makefile reference](makefile.md)), and the [Simulation](../simulation/index.md) section explains what the options
change.

## Options

| Flag | CLI default | Effect |
|---|---:|---|
| `--seed <n>` | `1` | Unsigned 64-bit master seed. |
| `--years <n>` | `300` | Number of years to simulate. Zero is allowed; the viewer form requires at least one. With `--continue`, the new total length. |
| `--civs <n>` | `8` | Requested founding civilizations. Zero is allowed. Ignored with `--peoples` (with a note) and with `--prehistory`. |
| `--size <n>` | `4096` | Side length of the square world in abstract units. Ignored with `--terrain`, with a note. |
| `--east-west-periodic` | off | Join east and west while leaving north and south bounded. |
| `--real-ways` | off | Charge journeys and marches for the way the ground offers instead of the straight line. The same seed gives another history. See [Real ways](#real-ways). |
| `--early-centuries` | off | Follow the groups of people who live outside the realms, year by year. Needs a pack of peoples with `origins`. See [Early centuries](#early-centuries). |
| `--with <names>` | none | [Optional features](../simulation/optional-features.md), separated by commas, or `all`. May be given more than once. The names are `land`, `mines`, `climate`, `herds`, `markets`, `vassals`, `learning`, `heresies`, `fires`, `omens`, `ruins`, `reclaim`, `rumours`, `old-omens`, `legends`, `free-legends`, `secrets`, `plots`, `customs`, `nature`, `travel`, `papers`, `free-peoples`, `refugees`, `first-peoples`, `contact`, `raids`, `working-lives`, `common-trades`, `local-seasons`, `nomads`, `hard-seasons`, `moved-goods`, `births-and-deaths`, `hordes`. `all` leaves out the two that begin with `free`. `old-omens` brings `omens`, `plots` brings `secrets`, `free-legends` brings `legends`, `hordes` brings `nomads`, and `contact` and `raids` bring `first-peoples`. |
| `--harshness <0-300>` | `100` | How hard bad seasons are with [`hard-seasons`](../simulation/optional-features.md#hard-seasons). 0 kills nobody. Read only with that feature. |
| `--growth <2-40>` | `20` | With [`births-and-deaths`](../simulation/optional-features.md#births-and-deaths), how fast a village with room grows by births alone, in thousandths a year. 20 is 2% a year at best. Read only with that feature. |
| `--raster <n>` | `256` | Resolution per axis of the map raster in the export. |
| `--out <path>` | `viewer/public/worlds/world.json` | Output JSON path. Parent directories are created. A path ending `.gz` is written gzipped. |
| `--pretty` | off | Indent JSON. Pretty output is not the canonical byte form. |
| `--sample <n>` | `12` | Print up to that many narrated events, spread over the whole history, after the summary. Zero disables samples. |
| `--continue <path>` | none | Carry a saved world on to `--years`, its new total length. See [Continuing a world](#continuing-a-world). |
| `--no-state` | off | Do not write the state file that `--continue` needs, and delete one already beside the output. |
| `--controlled` | off | For programs: report progress as JSON lines and accept `stop` on standard input. |
| `--inspect <path>` | none | Print what lies in a folder of your own data as JSON, faults included, and simulate nothing. Also takes one terrain manifest or one `.orogen` planet. |
| `--birth` | off | Print the seed's world and how it formed as JSON and simulate nothing. |
| `--fingerprint` | off | Print only the export SHA-256 digest and write no world file. Tries one seed, whatever `--tries` says. |
| `--peoples <dir>` | none | Seat the peoples of a [pack](peoples.md). It sets the number of founding civilizations. |
| `--branch <file>` | none | Add the instructions in this file to the [schedule](peoples.md) of the pack, to compare what follows. Needs `--peoples`. |
| `--tries <n>` | `1` | Seeds to try, from `--seed` up, until a world agrees with the [histories](peoples.md#a-history-of-your-own) of the pack. At least 1. |
| `--prehistory <file>` | none | Found the first realms from a Stone Age census instead of from the seed. Needs `--terrain`, and cannot be combined with `--peoples`. See [Starting from a prehistory](#starting-from-a-prehistory). |
| `--astra-seed <n>` | none | Use the sky [Astra Extera](https://github.com/lalmei/astra_extera) gives the Vintage Story save with this seed, instead of rolling one. The history still comes from `--seed`. |
| `--terrain <path>` | none | Load a raster manifest instead of procedural terrain. |
| `--emit-terrain <dir>` | none | Bake procedural terrain to a manifest and PGM layers, then exit. |
| `--terrain-res <n>` | `512` | Resolution per axis for `--emit-terrain`; must be at least 2. |
| `--help`, `-h`, `help` | | Print the usage text and stop. Only as the first argument. |

All changes take effect on a new run. The CLI has no configuration file or live reload.

The Makefile supplies seed 42 rather than the CLI's seed 1:

```bash
make generate SEED=7 YEARS=500 CIVS=12 SIZE=4096 RASTER=256
make generate ARGS='--east-west-periodic --pretty --sample 20'
```

### Options that exclude or override each other

- `--birth` comes before everything else, then `--inspect`. Either prints its answer and ignores the other options.
- `--emit-terrain` always bakes the built-in terrain of the seed. It ignores `--terrain`, `--peoples` and `--out`, and
  refuses `--continue`.
- `--continue` needs `--years`. The seed, size, features, peoples, terrain and raster resolution come from the saved
  world, and the flags for them are ignored.
- `--early-centuries` needs `--peoples`, with a pack that has `origins`.

### Exit codes

| Code | Meaning |
|---:|---|
| 0 | Done. |
| 1 | The run failed: a setting out of range, a file that is missing or wrong, or standard input closed under `--controlled`. |
| 2 | The command was wrong: an unknown option, a missing or malformed value, or options that do not go together. The usage text follows. |
| 3 | No world agreed with the histories of the pack within `--tries`. Nothing was written. |

Errors and notes go to standard error, the summary to standard output.

## Validation and reproduction

World size must be positive. The current defaults use 128-unit regions, a 256-unit terrain lattice, and a 64-unit
hydrology lattice. A periodic world size must be divisible by all three so the east/west seam closes on each grid.

The region grid must also have at least 16 regions per requested civilization, except with `--prehistory`. This
rejects configurations that cannot seat the request at all, but it does not guarantee the full count: a world with too
little habitable land can still found fewer, and the summary reports the shortfall.

Exact reproduction takes more than the same seed. The simulation-affecting configuration, terrain contents, engine
behavior, and system order must match too. The export records a configuration hash, system-order hash, engine version,
and seed. `--raster` affects only the presentation payload and is excluded from the simulation configuration hash.

## Real ways

By default a journey or a march is charged the straight distance between two towns, unless a road was built. With
`--real-ways` it is charged the way a traveller could take:

- **By land**, along valleys and through passes, with few river crossings, round marsh, ice and desert when the detour
  is modest.
- **By river**, on the river.
- **By sea**, along the coast, crossing at most about 64 units of open water. Forty years after shipbuilding began in
  either town, ships cross up to about 320 units. If the town loses the craft they return to the coast.

A built road still counts for its own length, and trade, plague and settlement keep the straight distance. The option
is part of the world: it changes the `configHash`, and a continued world keeps it. The `/new` form has the same
switch.

See [Trade, roads and crafts](../simulation/trade-and-crafts.md#real-ways) for what it changes in a history.

## Optional features

The sections from here to [Herds and fisheries](#herds-and-fisheries) describe what `--with` can add, apart from
[Early centuries](#early-centuries), which has a flag of its own. The other names, `land`, `mines`, `markets`,
`vassals`, `ruins` and `reclaim`, are described in [Optional features](../simulation/optional-features.md), with the
rules and numbers of every feature.

Some features only read the history: they add to the world file and leave its events as they were. A feature that
changes or adds to a history is part of `configHash`.

## Fires, heresies, techniques, signs and rumours

Three of these change the history. `--with fires` lets towns burn, sicken from their water and build again.
`--with heresies` lets teachings spread inside a faith, be forbidden and tried, and sometimes become a faith.
`--with learning` gives the world twelve techniques to find, teach and lose.

The signs and the rumours only read it. `--with omens` adds signs in the thirty years before an ending a pack of
peoples has written, and `--with old-omens` in the hundred years before. `--with rumours` adds how each people tells
an event.

## Legends

`--with legends` adds what is still told of the dead, the ruins, the bad years, the beasts on the road, the lost
things and the beginnings of peoples. Each legend starts from something the chronicle says and changes as it goes from
town to town. The feature only reads the history.

In a world made from a [pack of peoples](peoples.md), no legend is about the peoples, the towns and the people an
author wrote, blames them, or is told by them. `--with free-legends` lifts that, and is not included in `--with all`.

## Beasts, daily life and roads

`--with nature` adds the beasts and plants of every region, the remedies people take, and how each town eats, dresses
and builds. `--with travel` adds what is met on every road, how long it takes, where to sleep and what to fear. Both
only read the history.

In a world made from a [pack of peoples](peoples.md), the peoples an author wrote have no invented remedies, meals,
inns or tolls unless you add `--with free-peoples`. Beasts, distances and dangers are always there.

## Laws, feasts and sayings

`--with customs` gives each people its own laws, feasts and sayings. Every one grows from something the chronicle
holds, such as a flood, a siege or a wise ruler, and the world file carries the id of that event. Two peoples share
one only where one took it from the other. A law or a feast may since have been softened, forgotten or struck out. It
only reads the history.

In a world made from a [pack of peoples](peoples.md), a people an author wrote gets none, and no other people's
customs name it. `--with customs,free-peoples` lifts that; `--with all` does not.

## Papers

`--with papers` adds what people of the time wrote: letters, treaties, records of a trial, notices, travel notes,
wills, reports, petitions and merchants' accounts. There are about 50 in 500 years, and never more than 90. Each rests
on events of the chronicle and is written from where its author stood, so it may flatter, complain or lie. Papers only
read the history.

In a world made from a [pack of peoples](peoples.md), no paper is by, to or about the peoples, the towns and the
people an author wrote, unless you add `--with free-peoples`, which `--with all` does not include.

## Secrets and hidden groups

`--with secrets` adds what was behind some of the events: who knows, who lies, and a trail of clues that leads there.
It also names a few hidden groups that would explain them. It only reads the history.

`--with plots` brings `secrets` with it and changes the history. It lets hidden groups act: they kill, steal, smuggle
and stir up towns, and some are found out and tried.

In a world made from a [pack of peoples](peoples.md), neither touches the peoples, the towns and the people an author
wrote. `--with free-peoples` lifts that, and `--with all` does not include it.

## Early centuries

A history made from a [pack with origins](peoples.md#what-came-before) starts in a country full of people, yet the
chronicle says little until the realms appear. With `--early-centuries` it follows those people as groups of about
forty-five until a realm takes their country. Groups move, split, join a neighbour, lose people in hard years and
quarrel over pasture or water. Several of them meet every year at a ford, a sheltered shore or a pass, and a few such
places keep a stone circle, a painted cave, a mound or carved rocks.

The towns, wars, people and books are the same as without the option. Only the numbers of the events shift, and
`configHash` differs. Without a pack that has `origins` the command stops with an error.

With `--early-centuries --with first-peoples` they also learn from each other and from towns, leave, die out, or join
together as [tribes](../simulation/prehistory.md#first-peoples) when a realm draws near.
`--with contact` also lets them [trade with towns](../simulation/prehistory.md#contact-with-towns) and changes the history. `--with raids` lets
tribes [raid towns](../simulation/prehistory.md#raids), and changes it too.

## A climate that changes

With `--with climate` the world grows colder and warmer, drier and wetter, over decades and centuries, starting from
the climate of its map. A cold century hurts places far from the equator and high up, and can help hot lowlands; a dry
one hurts dry country. Famines and empty villages follow. The chronicle names the few periods that stood out.

## Herds and fisheries

With `--with herds` every town keeps the beasts its land suits, and towns on the sea or a lake share its fish. Herds
shrink after bad harvests and in a sickness of beasts, which travels with trade and with armies. Water fished by too
many people empties for some fifteen years, and a town that lived from it may turn to other work.

Climate and herds both change the history, so `configHash` differs. They can be combined: `--with climate,herds`.

## Continuing a world

A run writes a state file beside its world, unless `--no-state` is given: `world.json` gets `world.state.gz`. With it, the
engine can pick the history up where it stopped:

```bash
dotnet run --project src/HistoryEngine.Cli -- --out worlds/a.json.gz --seed 42 --years 300
dotnet run --project src/HistoryEngine.Cli -- --continue worlds/a.json.gz --years 500
```

The second command simulates years 301 to 500 and replaces `a.json.gz`. Give `--out` another path to leave the shorter
world alone. The result is byte-identical to a single 500-year run.

A state file is only valid for the engine build that wrote it and the world it was written with. If it cannot be used,
the engine can still run the seed again from year 1, but only when `--out` names a different file, so that a history
is never replaced by one that may differ from it. Running again works only for a world of the built-in terrain with
settings its file records. A world made with `--terrain`, `--prehistory` or `--astra-seed` needs its state file.

A world made from a [pack of peoples](peoples.md) has no state file and cannot be continued, because its histories are
dated up to its last year. Run the pack again with more `--years` instead. `--peoples` and `--prehistory` cannot be
combined, because each founds the first realms.

With `--controlled`, progress is written as lines of `progress` followed by one JSON object. Its `phase` is `terrain`,
`restoring`, `land`, `history`, `saving` or `saved`. The one `land` line holds the map raster in the export's
encoding. A `history` line carries the year, a small census, the standing towns (`[x, y, people, realm, capital]`,
with places as fractions from the northwest) and sometimes a headline. Watching a run does not change the world it
writes. Send the line `stop` to end after the current year and save. Closing standard input abandons the run without
saving, so a run does not outlive the program that started it.

## Starting from a prehistory

`--prehistory` takes the census that a simulated Stone Age leaves behind, and founds the first realms on its largest
farming settlements, kept apart from each other. The viewer makes one when you [grow a world through its
prehistory](viewer.md). A census fits one map only:

- it needs `--terrain`, with a world size divisible by 128;
- `--seed` and `--east-west-periodic` must be the ones the census was made with;
- the history starts in year 0, and regions are 1/128 of the world's width;
- the census sets the number of realms, so `--civs` is ignored.

See [Before the realms](../simulation/prehistory.md).

## Raster terrain

`--terrain` accepts greyscale PGM layers described by a JSON manifest:

```json
{
  "worldSize": 4096,
  "height": { "file": "height.pgm", "min": -900, "max": 2400, "seaLevel": 0.2 },
  "temperature": { "file": "temperature.pgm", "min": -25, "max": 32 },
  "rainfall": { "file": "rainfall.pgm" },
  "rivers": { "file": "rivers.json" }
}
```

Layers may have different pixel dimensions; each is sampled over the same extent. The format describes one square
world starting at `(0, 0)`, and `worldSize` is the simulation extent, not the pixel count.

`height` is required and must provide `min`, `max`, and a normalized `seaLevel` in the range 0–1. Temperature, when
supplied, must also provide `min` and `max`. Rainfall, geology, forest, and shrub layers are optional and use a 0–1
range when no range is declared. The optional water layer uses raw normalized pixels, ignoring `min` and `max`. A
value above 0.5 marks an inland lake; height below sea level marks ocean.

The optional `ore` layer says how rich the deposits are, from 0 for none to 1 for the richest. Realms then send miners
there, and nowhere else. A region counts as ore country when a tenth of its land reaches 0.35. Without the layer,
active ground stands in for ore. The layer changes neither eruptions nor earthquakes, which follow `geology`.

`"rivers": "rivers.json"`, which may also be written `{ "file": "rivers.json" }`, names a file of river lines. The
history then has the rivers of the map instead of rivers derived from its heights:

```json
{ "lines": [[12000, 300, 900, 12400, 700, 1100, 12500, 1300, 1200]] }
```

Each line lists its points in the direction of the water, three whole numbers from 0 to 65535 for each point: position
from west to east, position from north to south, and width. The width is relative to the widest river and grows as the
square root of the discharge. Rivers that meet share a point exactly. The widest rivers count, on at most the wettest
4% of the land.

The file may give flows instead of widths. Each reach is then a line running downstream, as repeated triples of `u`,
`v` and flow in m³ a second, where `u` and `v` are fractions of the map from its northwest corner:

```json
{ "reaches": [[0.41, 0.20, 900, 0.42, 0.23, 1400], [0.45, 0.22, 600, 0.42, 0.23, 1400]] }
```

`"eastWestPeriodic": true` says that the east edge continues at the west edge. The loader refuses a map whose edges do
not meet. `false` says that the map is flat, and `--east-west-periodic` is then refused. Leave the field out and the
history may be run either way.

A map of part of a planet should say which part, with `"latitudes": [59, 20]`: the north edge first, then the south
edge, in degrees, negative south of the equator. Seasons and any modeled climate follow it. Without it the map is read
as running from pole to pole, which gives the southern half of a northern continent its winter in summer.

When climate or ecology layers are absent, the sampler models temperature and rainfall from map row and elevation,
then derives geology, forest, and shrub density. Modeled fields are not reported as measured capabilities. Missing
lake data stays missing rather than turning every height depression into a lake.

`--terrain` takes world size from the manifest and ignores a conflicting `--size` with a
note. The manifest bytes and every named file contribute to terrain provenance, so changing
the pixels changes the configuration hash even when the paths stay the same.

The format does not currently accept a separate ocean mask. Without river lines, hydrology derives rivers from height
using a depression-filled drainage surface; the exported elevation itself is not changed. The [terrain
trial](../dev/terrain-trial.md) explains the known interchange limits.

## Output modes

Normal generation writes one self-contained JSON export and prints a summary plus optional
sample events. `--pretty` changes whitespace and file size, not the history.

`--fingerprint` writes only the digest to standard output. The Makefile uses it to check and
update the seed-42 golden:

```bash
make golden        # compare with the committed digest, change nothing
make fingerprint   # replace the committed digest
```

Only update that golden after accounting for the behavioral or exported-data change that moved it.

## Examples

```bash
# Default Makefile world: seed 42
make generate

# Longer periodic world
dotnet run --project src/HistoryEngine.Cli -- \
  --seed 99 --years 800 --civs 15 --size 4096 --east-west-periodic

# Bake procedural terrain, then read it through the raster backend
make terrain-bake
make terrain-generate TERRAIN=build/terrain

# Convert a WorldEngine world, then run a history over it
make terrain-worldengine
make terrain-generate TERRAIN=build/terrain-worldengine
```

## Maps for a Vintage Story world

A planet, or the part of it a history was run on, can be drawn as the pictures that a heightmap converter reads:

```sh
cd viewer
node dev/grow-planet.mjs 1234 my.planet --terrain 2500000 --source my.source
node dev/export-game.mjs my.source my-map --window 300,120,110,110 --world my-world.json.gz
```

The folder gets the heights, the rain, the biomes, a file in the layout of Azgaar's generator, the place of every town in
blocks, and `settings.txt` with what to type in the converter. Try a small piece first: `--cut 6000,4000,2048,2048` keeps
2,048 pixels of the map at its true scale. All the options are in `docs/dev/design-game-maps.md`.
