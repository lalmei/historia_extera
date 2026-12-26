# Historia Extera

A world-history generator in the spirit of Dwarf Fortress's Legends mode, with a little RimWorld. It grows a planet, lets
its first people walk across it, seats a handful of peoples, and simulates centuries of towns, rulers, faiths, wars, trade,
plagues and masterpieces. Then it hands you the finished history to read: on a globe, on a map, in 3D, page by page, or as
text files.

Nothing in it is a loose anecdote. A ruin says who left it and why. A proverb names the flood it grew from. A letter lies, and
the chronicle beside it says how.

**[Open an example in your browser](https://tiisma.github.io/historia_extera/)**: one world and its 1,200 years of history, with nothing to
install. It is exactly what the engine wrote, and nobody retouched it.

![The world in relief](docs/screenshots/relief.webp)

**What it is for**

- **Reading** a world nobody wrote, from the dust around its star to the last year of its chronicle.
- **Building a setting**: write your own peoples, faiths, dates and wars, and let the engine fill in everything around them
  without contradicting you.
- **Running a game**: one-page sheets, story hooks, trails of clues, letters to hand out, journeys with their inns and dangers,
  and town plans.
- **Making maps**: globes, heights, climates and biomes, up to pictures that a heightmap converter can turn into a playable world.

The engine is deterministic. The same terrain, seed, settings and engine version give the same history, byte for byte.
Everything runs on your computer, and nothing is sent anywhere. The pages are in English and French.

## Contents

- [Quick start](#quick-start)
- [How a world is made](#how-a-world-is-made)
- [What the simulation lives through](#what-the-simulation-lives-through)
- [Optional mechanics](#optional-mechanics)
- [The map](#the-map)
- [Reading a world, page by page](#reading-a-world-page-by-page)
- [Stories to find](#stories-to-find)
- [Your own peoples and your own history](#your-own-peoples-and-your-own-history)
- [What is true, what is told, what is made up](#what-is-true-what-is-told-what-is-made-up)
- [Taking a world elsewhere](#taking-a-world-elsewhere)
- [Settings](#settings)
- [What this fork adds](#what-this-fork-adds)
- [Documentation](#documentation)
- [License](#license)

## Quick start

### Browser

Needs the .NET 10 SDK and Node.js 22.12 or newer.

```bash
make install   # once
make viewer
```

Open the address it prints, usually `http://localhost:4321`, and choose **New world**.

### Windows app

**[Download the app](https://github.com/Tiisma/historia_extera/releases/latest)** for Windows 10 or 11, 64-bit. It is a zip that needs nothing
installed. Or build the same zip, with its checksum, in `build/release/`:

```powershell
powershell -ExecutionPolicy Bypass -File tools/build_windows_release.ps1
```

Unzip it anywhere and open **Historia Extera.exe**. The first launch asks where your worlds are kept. The program is not signed,
so Windows may ask for **More info** → **Run anyway**. It shows its pages with Microsoft Edge WebView2, which Windows 11 and most
copies of Windows 10 have.

### macOS app

```bash
make macos-release
```

This writes a `.dmg` and a `.zip`, each with a checksum, to `build/release/`. Open the disk image and drag **Historia Extera** to
Applications. Local builds are ad-hoc signed, not notarized, so the first launch may need Control-click → **Open**. To rebuild and
install straight into `/Applications`, quit the app and run `make macos-install`. Worlds are saved in
`~/Library/Application Support/Historia Extera/Worlds`, so they survive reinstalls.

### Terminal

```bash
make generate SEED=7 YEARS=500 CIVS=12
# or, with every option:
dotnet run -c Release --project src/HistoryEngine.Cli -- --seed 7 --years 500 --civs 12 --with all --out viewer/public/worlds/my-world.json.gz
```

The world appears in the library of the viewer. See [CONTRIBUTING.md](CONTRIBUTING.md) for building, testing and packaging.

## How a world is made

![Making a new world](docs/screenshots/new-world.webp)

1. **Sky.** A galaxy, a star system and a habitable planet or moon, with its moons, giants and comets. The page tells how the
   world formed, from the dust to its first supercontinent.
2. **Land.** With **Evolving planet**, you watch the plates of [World Orogen Evolution](viewer/public/orogen/README.md) move for
   1.2 billion years. They leave mountains, trenches, climates, rivers, rocks and ores. **Quick terrain** uses procedural noise
   instead and takes a moment. The engine can also read terrain from
   [another generator](docs/dev/terrain-trial.md), or a planet of your own.
3. **Prehistory.** On an evolving planet, time pauses when intelligent life appears. Bands of gatherers then spread for a hundred
   thousand years: they follow game and coasts, learn and forget skills, mix, cross open sea and live through ice ages, whose ice sheets
   can be watched from space. Crops and herds follow. Change one cause at a time and run it again.
4. **History.** Year 1 inherits the peoples, places and crafts of that prehistory. The simulation then runs year by year for as long as
   you ask. You watch the population, the realms and the news while it does, and can stop early or carry it on later.

![Prehistory](docs/screenshots/prehistory.webp)

## What the simulation lives through

This is what every world has, with no option turned on.

| | |
|---|---|
| **Towns** | They are founded where the ground is worth it, grow, wall themselves, take up trades, decline and are left. Each keeps what it is known for, what feeds it, what its roads bring and what it can make. |
| **Realms** | Governments, laws of succession, capitals, governors, provinces that break away, alliances, grievances and weariness of war. |
| **People** | Figures belong to houses, hold office, marry, inherit, travel, write, quarrel, plot, are wounded and die. Memories, bonds and concerns link what happens to them, so a life reads as causes and consequences. |
| **Houses** | Lines that rise, share thrones, end, and carry coats of arms drawn from what they are. |
| **Faiths** | Gods, beliefs, clergy, churches, schisms, holy sites, pilgrimages. |
| **Wars** | Causes, campaigns, marches, battles, sieges, sacks and treaties, with the commanders who fought them. |
| **Trade** | Routes by land, river and sea that open and close, and roads built where the traffic was heaviest. |
| **Knowledge** | What people observed in the sky, claimed and got wrong; libraries and universities; books copied, carried off and lost; crafts that a town learns or forgets. |
| **Objects** | Artifacts and books with their makers, owners and losses, and the people who set out to find them again. |
| **Plagues and disasters** | Named outbreaks that travel along trade routes, floods, droughts, eruptions, and the named people they killed. |

## Optional mechanics

Every option can be turned on by itself, in the **New world** form or with `--with <name>`. Those that change history give the same
seed another course. The others read the finished history and add to it.

**The world under people's feet**

| Option | What it brings | Changes history |
|---|---|:-:|
| `land` | Soil tires and rests. Woods are cut and grow back. Villages empty when fields give out. | yes |
| `mines` | Seams have a metal and a quality, run out, and send prospectors looking for others. | yes |
| `climate` | Colder, warmer, wetter and drier periods over decades and centuries, with famines and names of their own. | yes |
| `herds` | Every town keeps the beasts its land suits. Sickness follows trade and armies. Water can be fished out. | yes |
| `fires` | Towns burn, sicken from foul water, and rebuild in stone. | yes |

**Power and money**

| Option | What it brings | Changes history |
|---|---|:-:|
| `markets` | Prices of grain, iron, cloth, salt and timber, shortages, and rulers who put less silver in the coin. | yes |
| `vassals` | Beaten realms swear homage, pay tribute and join their overlord's wars. Soldiers left over from a war fight for hire. | yes |

**Ideas**

| Option | What it brings | Changes history |
|---|---|:-:|
| `learning` | Twelve techniques to find, teach and lose. | yes |
| `heresies` | Forbidden teachings, hidden circles, trials, and sometimes a new faith. | yes |
| `plots` | Hidden groups that kill, steal, smuggle and stir up towns on their own account. | yes |

**What is left and what is told**

| Option | What it brings | Changes history |
|---|---|:-:|
| `ruins` | What each ruin was, how it ended, what still stands and what was left inside. | no |
| `reclaim` | The land up to 500 years after the last year, if nobody comes back. | no |
| `rumours` | How each people tells the same event, and how far that is from what happened. | no |
| `legends` | Tales of the dead, ruins, disasters, beasts, lost things and beginnings, which change from town to town. | no |
| `secrets` | What was behind real events, trails of clues that lead there, hidden groups, and the conflicts the last year leaves open. | no |
| `customs` | Laws, feasts and sayings. Each one grew from an event of the chronicle. | no |
| `papers` | Letters, treaties, trials, notices, travel notes, wills, petitions and accounts, each as its author saw things. | no |
| `nature` | Beasts and plants of every region, remedies, and how each town eats, dresses and builds. | no |
| `travel` | Days on every road, inns, tolls, meetings and dangers. | no |
| `omens`, `old-omens` | Signs in the thirty or hundred years before an ending that the author of the world wrote. | no |

`--with all` turns on everything above. Two more, `free-legends` and `free-peoples`, let the engine also make things up about
peoples you wrote. They are never on unless you name them. `--real-ways` makes travellers and armies follow valleys, passes,
rivers and coasts, and `--early-centuries` follows the people who lived outside the first realms.

On the machine this was measured on, a history of 1,000 years took two minutes with every option and a tenth less with none.

## The map

![The map](docs/screenshots/map.webp)

Move the year and watch borders shift, towns rise and armies march. The chronicle of that year is beside it.

- **Globe, flat map or 3D**, with satellite colours, clouds and the ground in relief. Fly low to see walls, roofs, fields, bridges and
  lit windows, and choose the hour for the light.
- **Borders** follow rivers and ridges. Names of realms give way to those of towns as you zoom in.
- **Roads** go through valleys and passes, bridge few rivers, join older roads, and fade after the trade that paid for them. Ships
  keep to the coast until a port has built hulls for long enough to cross open sea.
- **Overlays**: realms, faiths, wars, trade, walls, holy places, worn land, vassals, first peoples and more.
- **Town plans** with streets, walls, gates, temples and fields. They grow, burn and fall to ruin with the year, and can be saved as
  SVG.
- **Years after** shows how the land closes over what was abandoned.
- **Picture quality** adapts to the graphics card, so that a modest laptop can follow.

![A town and its plan](docs/screenshots/town.webp)

## Reading a world, page by page

Everything links to everything: realm → house → ruler → war → battle → town → road → faith → book. Lists filter the way you would
ask: cities known for mining, forgotten faiths, people who died of plague.

![The overview](docs/screenshots/overview.webp)

| Page | What is there |
|---|---|
| **Overview** | Counts, great houses, largest towns, the climate through the years, and the disaster that touched somebody named. |
| **Timeline** | The whole chronicle, by kind and by year. |
| **Realms** | Arms, rulers, provinces, vassals, laws, feasts, prices, wars and neighbours. |
| **Towns** | The plan, trades by household, crafts known and forgotten, fields, mines, herds, market, fires, daily life, inns and roads. |
| **People** | A life with its turns, bonds, wounds, journeys, works and grudges. Set the year, and what comes later is hidden. |
| **Regions** | Land, woods, seams, beasts and plants, remedies. |
| **Wars** | A graph of who fought whom, each campaign, who came as a vassal and who came for pay. |
| **Faiths and holy sites** | Gods, beliefs, clergy, schisms, heresies and pilgrimages. |
| **Libraries, books and objects** | What was written, copied, stolen and burnt, and who still looks for it. |
| **Knowledge** | What was claimed about the sky, on what evidence, and what the sky answered. |
| **Plagues and disasters** | Where each one began, how it travelled and whom it took. |
| **Ruins** | Every abandoned place, with its cause, its age and what still stands. |
| **Cosmology and formation** | The star, the planets, the moons, the night sky, and how it all began. |

![A life](docs/screenshots/figure.webp)

![A graph of the wars](docs/screenshots/wars.webp)

## Stories to find

**Secrets.** A trail starts from an event of the chronicle and gives three to five clues, each held by a person, a place or an
object. The truth is covered until you ask, with who knows and who lies. Hidden groups and open conflicts have pages of their own.

![Secrets](docs/screenshots/secrets.webp)

**Papers of the time.** Each was written by somebody who wanted something. The chronicle stands beside it, with one line on what the
author leaves out.

![A paper](docs/screenshots/paper.webp)

**Customs.** A law, a feast or a proverb, with the event it grew from, who breaks it and what that costs, and a calendar of the year.

![Customs](docs/screenshots/customs.webp)

**Legends and rumours.** The same event as four towns tell it, next to what happened.

![Legends](docs/screenshots/legends.webp)

**Journeys.** Choose a town, and the list says how many days away every other one is, on which side, in how many stages, and by land
or water. The journey then tells what is met on which day, who takes a toll, what to fear and where to sleep, on foot, with a cart or
on horseback, in summer and in winter.

![Travel](docs/screenshots/travel.webp)

**Beasts, plants and daily life.** What lives in each country, what people take for a fever and whether it helps, and what stands on a
poor and a rich table.

![Beasts and plants](docs/screenshots/nature.webp)

**Summary sheets.** A realm, a town or a person on one printed page, with up to five situations left open for whoever writes the next
chapter.

![A summary sheet](docs/screenshots/sheet.webp)

## Your own peoples and your own history

Write as much or as little as you like. **Anything you leave out is rolled**, and what you wrote always wins.

- **Peoples**: name, language, names of people and towns, government, succession, titles, temper, homeland, capital, houses,
  faith with its gods and beliefs, holy places, and trades of your own.
- **Facts** with dates: rulers, towns founded and lost, wars, plagues, golden ages, laws, and things that must never happen.
- **A schedule**: contacts, tensions, truces, alliances, and wars whose outcome is simulated.
- **An ending**: the day your world stops, who comes out of it, and what the last year looked like on the eve.
- **What came before**: ancestors found in the prehistory of your planet, and the small peoples who lived around yours.
- **Branches**: change one instruction, run the same seed, and compare.
- **Adoption**: tick what you like in a generated history, and it holds true in every later world.

If a world contradicts your history, nothing is saved, the facts are listed, and the next seeds can be tried. All of this can be
edited in the viewer or in plain JSON. Your files are read where they are and never written to. Start from
[`examples/peoples`](examples/peoples) and [the guide](docs/guide/peoples.md).

## What is true, what is told, what is made up

Anybody who builds on a world needs to know what to rely on, so labels say where things come from:

- **Canon**: you wrote it.
- **Scheduled**: you asked for it, and the engine carried it out.
- **Generated**: the engine made it up.
- **Rumour**: told in one realm about what happened elsewhere.
- **Legend**: a tale told long after.

## Taking a world elsewhere

- **As text**: the whole world or one realm in Markdown, in English or French, as one ZIP. The truth of the secrets is always in a file
  of its own, so that it can be kept from players.
- **As sheets and papers** to print, or to copy as text.
- **As images**: maps of the planet's heights, plates, climate, seasons, geology and food; town plans in SVG.
- **For a game map**: heights, rain, biomes and the place of every town, as the pictures that a heightmap converter reads. See
  [the command line guide](docs/guide/cli.md#maps-for-a-vintage-story-world).
- **As data**: one JSON file with everything, described in [the export format](docs/reference/export.md).

## Settings

| Setting | Effect |
|---|---|
| Seed | Drives every random choice: names, terrain, cosmology and history. |
| Years | How much history to simulate. |
| Peoples | How many start out. On an evolving planet, its prehistory decides. |
| World size | Small, medium, large or exact, and whether east and west join. |
| Options | The [mechanics above](#optional-mechanics), one by one, or as **Simple**, **Rich** and **Full**. |
| My data | A folder with your peoples, terrain or planet. |
| My settings | Save the form under a name, export it, and share it. |

A seed alone does not reproduce a world. You also need the same years, peoples, size, wrapping, options, terrain and engine version.
Every file records them. A continued history is identical to one simulated in a single run.

## What this fork adds

This is a fork of [lalmei/historia_extera](https://github.com/lalmei/historia_extera), where the engine, the viewer, the prehistory and
the macOS app come from. It follows the original up to `a0f6f0a`, with its pull requests
[413](https://github.com/lalmei/historia_extera/pull/413) and [414](https://github.com/lalmei/historia_extera/pull/414) merged. Here is what is new, for whoever wants to take some of it back.

| Theme | Added here |
|---|---|
| Authored worlds | Packs of peoples, facts, schedule, branches, adoption, written faiths, endings, origins, editors in the viewer, levels of truth |
| Simulation | Ten options that change history, houses of letters, crafts held by towns, lost things and searches, trades by household |
| Stories | Rumours, legends, customs, secrets, papers, ruins, daily life, journeys |
| Map | Relief in 3D, satellite colours, towns in 3D, plans of towns, borders that follow the ground, roads that follow the relief |
| Reading | French throughout, coats of arms, graph of wars, summary sheets, text export, the **New world** page |
| Machines | The Windows app, several threads, picture quality for modest graphics cards |

With every option off, a seed gives another history here than in the original, because houses of letters, crafts and searches are always
on. The pinned history of seed 42 moved with them. Options never move it. What was chosen and why is in the
[decision log](docs/dev/decision-log.md), and the designs are under [Developer](docs/dev/index.md).

## Documentation

- [Getting started](docs/guide/getting-started.md)
- [Reading a world](docs/guide/viewer.md)
- [Your own peoples](docs/guide/peoples.md)
- [Command-line generator](docs/guide/cli.md)
- [Configuration reference](docs/reference/configuration.md) and [export format](docs/reference/export.md)
- [Developer overview](docs/dev/index.md)
- [DESIGN.md](DESIGN.md): how the world is built, and why

## License

Historia Extera is licensed under the **GNU Affero General Public License, version 3 only** (`AGPL-3.0-only`); see
[LICENSE](LICENSE). You may use the source for any purpose, including commercially. If you distribute a modified version, or let
others use one over a network, you must offer its source under the same license.

Buying the packaged macOS app covers the app and the updates released during the update period stated at purchase. You keep every
version you received; renewing is only needed for later updates. A purchase does not change or restrict your rights under the AGPL.

Third-party work keeps its own license, listed in [NOTICE](NOTICE): World Orogen Evolution by Robert Aguilar and TownGeneratorOS by
Oleg Dolya (GPL v3), and hills and heraldic figures by Max Haniyeu (MIT and CC0). The name corpora are dedicated to the public domain under
[CC0 1.0](src/HistoryEngine/Naming/Corpora/LICENSES.md).
