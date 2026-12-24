# Historia Extera

A world-history generator in the spirit of Dwarf Fortress's Legends mode, with a little
RimWorld. It builds a habitable world, seats a handful of peoples on it, and simulates
centuries of settlements, rulers, faiths, wars, trade, plagues, disasters and artifacts.
The result is a finished history to read, not a world that keeps running.

The history engine is deterministic. Given the same terrain, seed, settings and engine
version, it produces the same history byte for byte.

![Historia Extera](docs/historia_extera.png)

## How a world is made

1. **Sky.** A galaxy, a star system and a habitable planet or moon, with its moons,
   giants and comets.
2. **Land.** The app defaults to [World Orogen Evolution](viewer/public/orogen/README.md).
   Watch the plates move over 1.2 billion years and export the planet's layers.
   Quick generation and the CLI default use procedural noise. The CLI can also import
   terrain from [WorldEngine](docs/dev/terrain-trial.md).
3. **Prehistory.** On an Orogen planet, time pauses when intelligent life emerges.
   Explore [Stone Age migration, mixing and skills](docs/guide/viewer.md#evolving-a-world).
   For now only the terrain carries into recorded history.
4. **History.** At year 1, each civilization holds a single town. The simulation then runs
   year by year for as long as you ask.

## What a history contains

- **Realms and settlements:** founding, growth, decline and abandonment; what each town is
  known for; harbours, walls, mines and passes; what feeds it and what the roads bring.
- **People:** figures who belong to houses, hold office, follow faiths, marry, inherit and
  die. Their bonds, memories, wounds, quarrels, plots and undertakings make each life read
  as cause and consequence rather than a list of dates.
- **Faiths:** gods, churches, clergy, schisms, holy sites and pilgrimages.
- **Wars:** campaigns, battles and sieges, with the commanders who fought them.
- **Trade:** routes that open and close, and roads built where traffic was heaviest.
- **Plagues and disasters:** named outbreaks that spread along trade routes, and the
  calamities that killed named people.

## Reading a history

Worlds open in the macOS app or in the browser viewer.

**Library.** Every world you have generated, with its seed, length, civilizations, size,
biome map and final year. Open, rerun, extend or delete a world from here.

![The Worlds Library](docs/screenshots/library.png)

**Overview.** The world at a glance: counts of settlements, figures, houses, wars and
faiths; the great houses; the largest cities; and a tally of events.

![World overview](docs/screenshots/overview.png)

**Map.** Drag the year slider to watch borders move, towns rise and battles happen. Color
settlements by realm or by faith, and overlay trade routes, roads, harbours, walls and holy
sites. The year's chronicle sits alongside.

![The map in year 300](docs/screenshots/map.png)

**Links everywhere.** Realm → house → ruler → war → battle → city → trade route → faith →
artifact. Lists filter the way you would ask: cities known for mining, forgotten faiths,
figures who died of plague.

**Timeline.** The full chronicle — every death, marriage, coronation, siege and schism —
filterable by kind and year.

![The timeline](docs/screenshots/timeline.png)

**Biographies.** A figure's page reads as a life: position, upbringing, relationships,
memories, wounds and open concerns. Set its year control to read the life as a
contemporary would, with later events hidden. The raw event ledger is one click away.

![A figure page](docs/screenshots/figure.png)

## Running it

### macOS app

Build a self-contained app with its own engine and runtime:

```bash
make macos-release
```

This writes a `.dmg` and a `.zip`, each with a checksum, to `build/release/`. Open the disk
image and drag **Historia Extera** to Applications. Local builds are ad-hoc signed, not
notarized, so the first launch may need Control-click → **Open**.

To rebuild and install straight into `/Applications`, quit the app and run
`make macos-install`.

Worlds are saved in `~/Library/Application Support/Historia Extera/Worlds`, so they survive
reinstalls.

### Browser

Requires the .NET 10 SDK and Node.js 22.12 or newer.

```bash
make install   # once
make viewer
```

Open the URL Astro prints (usually `http://localhost:4321`) to reach the library.

To generate from the terminal instead:

```bash
make generate SEED=7 YEARS=500 CIVS=12
```

The export is written to `viewer/public/worlds/` and appears in the library. See
[CONTRIBUTING.md](CONTRIBUTING.md) for building, testing and packaging.

## Generating a world

**Generate new world** asks for four settings:

| Setting | Effect |
|---|---|
| Seed | Drives every random choice: names, terrain, cosmology and history. |
| Years | How much history to simulate. |
| Civilizations | How many peoples start out. |
| World size | Small, medium, large or an exact size, and whether east and west wrap. |

You can watch the population, realms and news of the world while the engine runs. Stop early and
keep what there is, or carry a saved history on for more years later without simulating the
earlier ones again.

![Generating a world](docs/screenshots/new-world.png)

A seed alone does not reproduce a world. You also need the same years, civilizations, size,
wrapping, terrain source and engine version. Every export records its seed, configuration
hash, engine version and system order. A continued history is identical to one simulated in a
single run.

## Documentation

- [Getting started](docs/guide/getting-started.md)
- [Reading a world](docs/guide/viewer.md)
- [Command-line generator](docs/guide/cli.md)
- [Configuration reference](docs/reference/configuration.md)
- [Developer overview](docs/dev/index.md)
- [DESIGN.md](DESIGN.md): how the world is built, and why

## License

Historia Extera is licensed under the **GNU Affero General Public License, version 3 only**
(`AGPL-3.0-only`); see [LICENSE](LICENSE). You may use the source for any purpose,
including commercially. If you distribute a modified version, or let others use one over a
network, you must offer its source under the same license.

Buying the packaged macOS app covers the app and the updates released during the update
period stated at purchase. You keep every version you received; renewing is only needed
for later updates. A purchase does not change or restrict your rights under the AGPL.

Third-party dependencies keep their own licenses. The name corpora are dedicated to the
public domain under [CC0 1.0](src/HistoryEngine/Naming/Corpora/LICENSES.md).
