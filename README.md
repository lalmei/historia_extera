# Historia Extera

A deterministic world-history generator. Simialr to Dwarf Fortress Legends, but with a bit of Rim World.
The goal is generate a habitable planet, and add history to it. 

Simulation is procedural such that given a seed and conifig will you always get the same result.
I might change to a stochastic engine later, and not entirely sure if I will keep the 1:1 mapping.


It builds centuries of settlements, peoples, rulers, faiths, wars, trade, plagues,
disasters and artifacts. The result is a finished history to read rather than a world
that continues running in the background.

The same seed, simulation settings, engine version, and system order reproduce the same
history byte for byte.

![Historia Extera](docs/historia_extera.png)

## What it makes

Generates a galaxy along with a star system with a earth-like habitable planet.
Plante is currently generated with a world engine that simulations plate tectonics, biomes.

Then assumes at year 1  and n number of civiliations have one town each. 

A finished world contains:

- **A world.** Terrain, rivers, biomes and coasts — and the local system it sits in: the
  planet or moon it is, its moons, its giants and comets, and the galaxy around it.
- **Realms and settlements.** Founding, promotion, decline and abandonment; what each
  town is known for; harbours, walls, mines and passes; what feeds it and what the roads
  bring.
- **People.** Figures who belong to houses, hold offices, follow faiths, marry, inherit
  and die — of plague, disaster, poison or old age. They carry bonds, formative memories,
  wounds, quarrels, plots and undertakings, so a life reads as cause and consequence
  rather than a list of dates.
- **Faiths.** Gods, church forms, clergy and observance; schisms, holy sites and
  pilgrimages.
- **Wars.** Campaigns, battles and sieges — carried by storm, relieved, lifted, or still
  invested — with the commanders who stood in them.
- **Trade.** Routes that open and close, and the roads that the busiest of them earned.
- **Plagues and disasters.** Named outbreaks that travel the routes, and the calamities
  that took named people with them.

## Reading a world

Histories open in the native macOS app or in the browser viewer used during development.

**The library** lists every world you have generated: seed, years, civilizations, size,
a biome map, and how it all ended. Open one, run the same seed again for more years, or
delete it.

![The Worlds Library](docs/screenshots/library.png)

**The overview** is the world at a glance: how many settlements, figures, houses, wars,
faiths, plagues and disasters it produced, its great houses by reigns held, its largest
cities, and a tally of everything that happened.

![World overview](docs/screenshots/overview.png)

**The map** is drawn for a selected year. Pull the year slider and borders
move, towns appear and grow, battles mark the year they were fought. Colour the dots by
realm or by faith to compare political control with religious affiliation. Overlays for
trade routes, roads, harbours, houses, walls, holy sites and
landmarks sit on the same year, and the year's chronicle sits beside it.

![The map, drawn for year 300](docs/screenshots/map.png)

**Everything is a link.** Realm → house → ruler → war → battle → city → trade route →
region → faith → holy site → artifact. Lists filter by what you would actually ask for:
cities known for mining, faiths that were forgotten, figures who died of plague.

**The timeline** is the whole chronicle, filterable by kind and by year: every death,
marriage, crowning, siege, schism and waylaid journey the world recorded.

![The timeline](docs/screenshots/timeline.png)

**A person's page** is a biography, not a data dump: their position, upbringing,
relationships, formative memories, wounds and open concerns. A year control can turn it
into a contemporary account; later revelations disappear. The raw event ledger is one
click away when you want the facts behind the prose.

![A figure page](docs/screenshots/figure.png)

## Running it

### The macOS app

From a checkout with the build dependencies, rebuild and install the self-contained app
in `/Applications` with `make macos-install`. Quit the app before reinstalling it.

To build a distributable copy with its own engine and runtime, run:

```bash
make macos-release
```

That writes a `.dmg` and a `.zip` (with checksums) to `build/release/`. Mount the disk
image, drag **Historia Extera** to Applications, and open it. Worlds you generate are kept
outside the app, in `~/Library/Application Support/Historia Extera/Worlds`, so they survive
reinstalling it.

Local release builds are ad-hoc signed rather than notarized. On first launch, macOS may
require Control-clicking the app and choosing **Open**.

### In a browser

The same viewer runs on the desktop, from a checkout with the .NET 10 SDK and Node 22.12+
installed:

```bash
make install     # once
make viewer
```

Open the URL Astro prints, usually `http://localhost:4321`. The first page is the Worlds
Library. To generate a world without the interface:

```bash
make generate SEED=7 YEARS=500 CIVS=12
```

The export lands in `viewer/public/worlds/` and shows up in the library. Full build, test
and packaging instructions are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Making a world

**Generate new world** asks for the few knobs that matter:

| Knob | What it changes |
|---|---|
| Seed | The random identity used to derive names, terrain, cosmology, and simulation choices. |
| Years | How much history to simulate. |
| Civilizations | How many peoples start out. |
| World size | Small, medium, large, or an exact size, plus whether east and west meet. |

The run shows progress and the engine's summary as it arrives. You can abort a run in
flight. Each finished run is saved under its own name, so an earlier, shorter history of
the same seed stays on disk.

![Generating a world](docs/screenshots/new-world.png)

The seed is only one input. To reproduce a world, keep its years, starting-civilization
count, size, east/west topology, terrain source, and engine version with it. The export
records the seed, configuration hash, engine version, and system order. Extending a run
with the same simulation inputs reproduces the shorter run as a prefix before continuing.

## Docs

- [Getting started](docs/guide/getting-started.md)
- [Viewer](docs/guide/viewer.md)
- [Configuration reference](docs/reference/configuration.md)
- [CLI](docs/guide/cli.md)
- [Developer overview](docs/dev/index.md)
- [DESIGN.md](DESIGN.md) — how the world is built, and why

## License and packaged app

Historia Extera is licensed under the **GNU Affero General Public License, version 3
only** (`AGPL-3.0-only`). See [LICENSE](LICENSE) for the full terms.

The source may be used for any purpose, including commercial use, under the AGPL. If
you distribute a modified version, or let users interact with one over a network, the
AGPL requires you to offer its corresponding source under the same license.

An individual purchase covers the packaged macOS app and updates released during the
update period stated at purchase. When that period ends, you may keep using every
version you received; renewing is needed only for later updates. Buying the packaged
app does not change or restrict the rights granted by the AGPL.

Third-party dependencies retain their own licenses. The name corpora retain their
[CC0 1.0 dedication](src/HistoryEngine/Naming/Corpora/LICENSES.md).
