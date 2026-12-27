# How the simulation works

These pages explain the model behind Historia Extera: what each part of a history depends on, what it changes, and which
settings alter it. You do not need to read the code to follow them. Each page ends with the source files it describes.

A history is worked out once, from a seed and a configuration, and nothing keeps running after its last year. The same
seed and the same settings give the same history, byte for byte.

## The order of things

1. Terrain, climate, rivers, regions and the sky are made first. Realms change who owns the land, never its shape. See
   [Land, water and sky](terrain.md).
2. Founding peoples are placed on habitable land. They come from the seed, from a simulated prehistory, or from a pack
   you wrote. See [Before the realms](prehistory.md).
3. Year after year, a fixed list of systems runs, each acting on what the ones before it left behind.
4. What happened is kept as dated events that point at people, places and things. The viewer turns those facts into
   sentences, maps and pages. See the [export format](../reference/export.md).

## What is modelled

| Page | Systems | It answers |
|---|---|---|
| [Land, water and sky](terrain.md) | made once, before year 1 | What is the ground like, and where can people live? |
| [Before the realms](prehistory.md) | before year 1, and the optional early centuries | Who were the first peoples, and where did they settle? |
| [People and towns](settlements.md) | `population`, `settlement-lifecycle`, `specialization`, `expansion` | Why does a town grow, change its living, or empty? |
| [Plague, disaster and hardship](calamities.md) | `plague`, `disaster`, `hardship` | What strikes a town, and what does it leave behind? |
| [Realms and war](realms-and-war.md) | `crown`, `diplomacy`, `war`, `unrest`, `succession` | Why do realms quarrel, fight, break apart and change hands? |
| [People and their lives](people.md) | `travel`, `figure-incidents`, `figure-lifecycle`, `houses`, `offices`, `ranks`, `grades` | Who is remembered, and what shaped their life? |
| [Faith and culture](faith-and-culture.md) | `religion`, `cultural-drift` | How do beliefs and values spread and change? |
| [Trade, roads and crafts](trade-and-crafts.md) | `trade-routes` | What moves between towns, and who makes it? |
| [Works, books and knowledge](works-and-knowledge.md) | `artifacts`, and the learned crafts in `grades` | What was made, written, learned and lost? |
| [Optional features](optional-features.md) | up to ten more systems | What else can a world have, if asked? |

## A year, step by step

A civic year has 360 days in four seasons. The engine does not step through the days; each system runs in one of three
rhythms:

- **annual**: once, in the opening season;
- **seasonal**: at the start of each season;
- **closing**: once, in the last season, when the whole year is known.

Some things need a finer date. An outbreak, an arrival of sickness and the end of a siege are put on a **docket** with
the day they fall due, and are settled at the start of the first season that reaches that day. The event keeps its own
date.

The systems run in this order. Those marked with a dash run only when their [optional feature](optional-features.md) is
on.

| Order | System | Rhythm | What it does |
|---:|---|---|---|
| 1 | `crown` | annual | Fades what a realm remembers and settles the values it is governed by |
| | — `climate` | annual | Moves the slow climate |
| | — `land` | annual | Tires and rests fields, cuts and regrows woods |
| | — `mines` | annual | Works out seams and finds new ones |
| | — `herds` | annual | Counts herds and fish, spreads the sickness of beasts |
| 2 | `population` | annual | Harvest, growth and famine |
| 3 | `plague` | annual, docket | Starts outbreaks and carries them on |
| 4 | `disaster` | annual | Floods, eruptions and the like |
| | — `fires` | annual | Town fires and foul water |
| 5 | `settlement-lifecycle` | annual | Villages become towns, or are left |
| 6 | `specialization` | annual | What a town lives from |
| 7 | `expansion` | seasonal | New land is claimed and settled |
| 8 | `religion` | annual | Faiths are founded, spread and split |
| | — `heresies` | annual | Forbidden teachings inside a faith |
| 9 | `diplomacy` | annual | Realms judge each other, ally and make truces |
| | — `vassals` | annual | Realms under other realms, hired companies |
| 10 | `war` | seasonal, docket | Campaigns, battles, sieges and peace |
| | — `plots` | annual | Hidden groups act |
| 11 | `unrest` | annual | Revolt, secession, usurpation, brigands |
| 12 | `trade-routes` | annual | Routes open and close, roads are built |
| | — `markets` | annual | Prices, shortages and coin |
| 13 | `cultural-drift` | annual | Contact and pressure move a people's values |
| | — `learning` | annual | Techniques are found, taught and lost |
| 14 | `travel` | annual | Journeys, returns and moves |
| 15 | `hardship` | closing | What the year's losses did to those who lived through them |
| 16 | `figure-incidents` | annual | Quarrels, plots, friendships, undertakings and accidents |
| 17 | `figure-lifecycle` | annual | Ageing and natural death |
| 18 | `succession` | annual | Empty thrones are filled |
| 19 | `houses` | annual | Marriages, births and family lines |
| 20 | `offices` | annual | Appointments at court |
| 21 | `ranks` | annual | Military service and promotion |
| 22 | `grades` | annual | Learned crafts, craft careers and mastery |
| 23 | `artifacts` | seasonal | Things made, written, moved and inherited |

The order affects the outcome. Sickness follows the harvest, so a year's growth is counted before its deaths. Diplomacy
follows expansion, which lets neighbours judge the border as it stands, and succession comes after the deaths, so that a
throne is not left empty for a year without a reason. [Architecture](../dev/architecture.md) gives the full argument.

## How the parts push on each other

Much of what a history shows comes from one part of the model disturbing another. Bad harvests shrink towns, and the
realm remembers them for years, which changes how it is governed. War opens and closes trade, moves borders and people,
and earns soldiers a rank and a name. The trade that carries goods and crafts also carries plague. One death can empty a
throne, end a house, leave a shop without a master, or lose the only copy of a book.

Outcomes are drawn at random, with odds that depend on the circumstances. Every system draws from its own stream of
random numbers, so a change to one does not reroll the others. See [Determinism](../dev/determinism.md).

## Choosing what a world has

| You want | Use | More |
|---|---|---|
| Another world | `--seed` | [Configuration](../reference/configuration.md) |
| A longer history, or a longer one than you have | `--years`, `--continue` | [CLI](../guide/cli.md) |
| More or fewer founding peoples | `--civs` | [Before the realms](prehistory.md) |
| More room, or a world that wraps | `--size`, `--east-west-periodic` | [Land, water and sky](terrain.md) |
| Your own map | `--terrain` | [CLI](../guide/cli.md#raster-terrain) |
| Your own peoples and history | `--peoples` | [Your own peoples](../guide/peoples.md) |
| Journeys that follow the ground | `--real-ways` | [Trade, roads and crafts](trade-and-crafts.md) |
| The groups who live outside the realms | `--early-centuries`, with a pack that has `origins` | [Before the realms](prehistory.md) |
| Climate, prices, vassals, legends, secrets and more | `--with` | [Optional features](optional-features.md) |

The viewer's form for a new world offers the common ones. All optional features are off by default, and a world without
them is exactly what it was before they existed.

## What is not modelled

- The daily life of ordinary people is left out. Towns have a population count, and only some people are recorded as
  figures.
- Land is owned by whole regions, squares of 128 units by default. A region belongs to one realm or none.
- The planet's generated orbit and tilt do not drive the climate of the map.
- No player acts in the world, and history is not steered towards an outcome, except where an author wrote one.
