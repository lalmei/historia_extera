# Design: slow climates, herds and fisheries

Two optional features, `--with climate` and `--with herds`. Each works alone, and a world without them is byte for
byte what it was. Paths are under `src/HistoryEngine/`.

## Climate

**What was missing.** The harvest has a regional drift of seventy years, but the world as a whole never changed. No
century was hard for everybody at once.

**The swing** (`World/ClimateState.cs`). Warmth and rain each follow one long wave (170 and 140 years between two turns)
and a shorter one (45 and 35). They are a pure function of the seed and of the years since the record opened. Both are
differences from the opening year, which is the climate the map shows, and reach their full size after fifty years. Warmth
stays within about two degrees and rain within a quarter.

**What it does depends on the country.** `ClimateState.Shift` turns the two into a change of the harvest, at most 0.20 on
a scale where 0.5 is an ordinary year:

| Country | What helps it |
|---|---|
| Mean below 14 °C, more so toward 2 °C, or high ground from 700 m | Warmth |
| Mean above 19 °C | Cold |
| Rain below 0.55 | Rain |
| Rain above 0.70 | Drought |

**One hook.** `WorldState.HarvestIn` is the harvest as the weather made it, bent by the climate. The population system and
the export read it in place of `Harvest.QualityAt`, and so do `herds` and `markets` when they are on. Famines, empty
villages, migration and revolt follow from there; no other system knows about the climate.

**Names.** `Systems/ClimateSystem.cs` names a period after twelve notable years in a row, one at a time and at least ninety
years after the last one ended.

**Ash.** `DisasterSystem` tells the climate of every eruption that struck a town. The worst fifth cool the next three
summers everywhere, at most once in sixty years. Few worlds have a town on such ground, so most never see it.

## Herds and fisheries

**Herds** (`World/HerdState.cs`). A town keeps the beasts its region suits: reindeer in the cold, sheep and goats on
broken ground, horses on the steppe, sheep or cattle on grassland, pigs in the woods. The herd follows the harvest a year
or two behind and grows back by up to 14% a year. It stands for 12 to 45% of what the land gives, and 25 points more in a
town known for herding.

**Fishing grounds.** The sea is cut into squares of 768 units, and lakes into squares of their own. Every town on one takes
from the same stock. A ground feeds between 1,600 and 3,900 people for good, half as many in a lake. Beyond that the stock
sinks slowly, then quickly. Below 12% most boats are laid up, and they go out again at 50%, about fifteen years later. A
fishing town that has waited fifteen years turns to other work.

**Murrains.** At most one runs at a time. It moves once a year along trade routes, between towns within 800 units, and
between realms at war within 1,400. It kills about half of a herd, from a fifth to seven eighths, and half that for beasts of another family, and
towns grow warier as it spreads, as with plagues. Survivors resist for twenty years.

**One hook.** `PopulationSystem.SupportFor` multiplies the land by `TownHerd.LandYield`, and the site and trade of a
fishing town by `CatchYield`. Both are exactly one for an ordinary herd and healthy water. `SpecializationSystem` does not
choose fishing where the water is empty.

## Measured

Seeds 42 and 3, 1,000 years, 8 civilizations, size 4096.

| Seed, features | People at the end | Towns | Abandoned | Wars | Famines | Events | Named periods | Murrains | Waters emptied |
|---|---|---|---|---|---|---|---|---|---|
| 42, none | 137,037 | 74 | 41 | 36 | 660 | 88,643 | | | |
| 42, climate | 137,610 | 84 | 31 | 32 | 768 | 84,930 | 2 | | |
| 42, herds | 140,119 | 82 | 44 | 38 | 623 | 80,967 | | 6 | 10 |
| 42, both | 129,687 | 87 | 39 | 31 | 759 | 86,545 | 2 | 6 | 8 |
| 3, none | 229,963 | 137 | 89 | 63 | 1,117 | 133,460 | | | |
| 3, climate | 275,935 | 154 | 90 | 68 | 1,126 | 135,887 | 4 | | |
| 3, herds | 265,931 | 127 | 105 | 62 | 1,090 | 135,723 | | 8 | 0 |
| 3, both | 231,059 | 134 | 108 | 72 | 1,351 | 134,376 | 4 | 8 | 0 |

Two runs of a world soon differ in everything, so a single total says little; none of them moves out of its range. The
years tell more. From year 200, the driest fifth of the years of seed 42 had 1.24 famines a year against 0.75 in the same
years without the feature, and the coldest fifth of seed 3 had 1.31 against 0.99.

Neither feature reads much: a few noise lookups per town and year. Three runs of 300 years took 12.7 to 16.3 s of processor
time without them, 12.9 to 15.7 with the climate and 15.9 to 17.5 with the herds, on a busy computer.

## Left out

- The biomes and the coastline do not move with the climate, and the sea does not freeze.
- Blizzards, floods and fires are as frequent in a cold century as in a warm one.
- Beasts and fish have no price and are not traded as goods.
- Horses do not make an army stronger.
- A murrain kills nobody directly.
