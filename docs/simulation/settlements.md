# People and towns

A settlement is founded, grows as far as its land and trade can feed it, becomes known for something, and may in the end
be abandoned. Four systems do this work: `population`, `settlement-lifecycle`, `specialization` and `expansion`. The
trades and crafts inside a town are described in [Trade, roads and crafts](trade-and-crafts.md).

A settlement has a place, a population, a rank and at most one thing it is known for. Its people are only counted. The
[named figures](people.md) are a separate record.

## Harvest

Every region has a harvest each year, a number from 0 to 1 where 0.5 is an ordinary year. It is a fixed function of the
seed, the place and the year (`HarvestModel`), made of two slow waves that drift across the map:

- **weather**, which changes over about nine years and covers a few regions at once;
- **climate**, which changes over about seventy years and covers a wider area.

So neighbours share a bad year, and a district can have a poor generation. Land that is hard to live on does worse: its
harvest is multiplied by as little as 0.78, and the best land's by as much as 1.06.

With `climate` on, a changing world climate bends the harvest further. See [Optional features](optional-features.md).

## How many people a place can feed

Once a year the `population` system works out each settlement's **capacity**, the number of people it could support that
year (`PopulationSystem.SupportFor`). It has three parts:

| Part | Where it comes from |
|---|---|
| The land | 26,000 × fertility squared × the trade's land weight × the town's share of the country around it |
| The roads | Traffic of all its live trade routes (0 to 1 each, added up) × what the trade gains from traffic |
| The site | A fixed number for the trade: the ore, the fishery, the spring |

Because fertility is squared, poor land supports very few.

The food behind the roads part is not taken from anybody, except with [`moved-goods`](optional-features.md#moved-goods).

Settlements less than 700 units apart also compete for the same fields (`Hinterland`). The pull of each is the square
root of its population, and falls off with distance. A village beside a city stays a village, while the same village
alone on a frontier keeps all its fields.

The numbers depend on what the settlement is known for (`Specializations`):

| Known for | Land weight | Site, people | People per unit of traffic | Exposure to harvest | Need of the capital |
|---|---:|---:|---:|---:|---:|
| Nothing yet | 1.00 | 110 | 130 | 0.90 | 0.25 |
| Farming | 1.35 | 60 | 120 | 1.00 | 0.15 |
| Herding | 0.70 | 180 | 150 | 0.80 | 0.20 |
| Fishing | 0.55 | 620 | 420 | 0.35 | 0.30 |
| Mining | 0.35 | 400 | 560 | 0.30 | 0.85 |
| Trade | 0.65 | 240 | 900 | 0.45 | 0.75 |
| Craftwork | 0.80 | 260 | 700 | 0.55 | 0.60 |
| Pilgrimage | 0.60 | 300 | 480 | 0.40 | 0.45 |
| Military | 0.45 | 200 | 1,000 | 0.85 | 0.85 |

The sum is then adjusted:

- **Harvest.** A fully exposed town gets 18% of its capacity in the worst year, 70% in an ordinary one and 122% in the
  best. A less exposed trade feels less of this.
- **Distance from the capital.** At 2,400 units or more, a town that depended wholly on its realm would keep 45%. A
  farming town loses about 8% there, a mining or military one about 47%.
- **Culture.** A mercantile people supports up to 14% more, an unmercantile one 8% less. A shrine town gains or loses
  with its people's piety (× 0.85 to 1.45).
- **Capital and walls.** × 1.4 for the seat of a realm, × 1.12 for a walled town.
- **Missing crafts.** Mining, trade, craftwork, military and fishing towns need certain crafts, or in fishing's case salt
  or a cold wind to keep the catch. With none of them, the road and site parts lose 40%. The land part does not. See
  [Trade, roads and crafts](trade-and-crafts.md).

Capacity never falls below 40.

## Growth, decline and famine

Far below its capacity, a settlement grows by up to 3.8% a year, and growth slows as it fills. Above its capacity it
shrinks, five times as fast: at 20% too many people it loses about 3.8% a year. A random half percent either way is
added. With [`births-and-deaths`](optional-features.md#births-and-deaths), births, deaths and moves decide instead.

A **famine** is written down when the harvest is under 0.28, the settlement is at least a village, and it lost 3% or
more of its people that year. The words follow the harvest: "a failed harvest", under 0.20 "a severe famine", under 0.12
"a catastrophic failure of the harvest". A bad harvest that costs few people is not recorded. What a famine does to
named residents is in [Plague, disaster and hardship](calamities.md).

With [`hard-seasons`](optional-features.md#hard-seasons) the stores are eaten first, and the dead die in the quarter before the next harvest.

The event is `SettlementFamine`. The yearly population of every settlement is kept as a series.

## Rank, walls and the capital

The `settlement-lifecycle` system runs once a year, after plague and disaster have struck. Rank depends on population
alone:

| Rank | From |
|---|---:|
| Hamlet | 0 |
| Village | 180 |
| Town | 900 |
| City | 4,000 |

Crossing a line in either direction is an event (`SettlementPromoted`, `SettlementDeclined`). There is no margin, so a
town near a line can cross it back and forth.

**Walls.** An unwalled town or city has a yearly chance to build them: 1.6% under a peaceable crown, 5.6% under the most
aggressive one (`SettlementFortified`). Walls cost nothing. A sack always pulls them down, and an earthquake or
eruption does so half the time. The event of the disaster does not say so.

**Capitals.** A realm's first settlement is its capital. When the capital is abandoned or lost, the
largest remaining settlement takes its place. `CapitalMoved` records this. When the seat was handed over with its region by a
treaty, a defection or a secession, it comes right after the `RegionCeded` that took it.

## Abandonment

A settlement is given up in one of two cases (`SettlementLifecycleSystem.FateOf`):

- it has 12 people or fewer, recorded as "hardship";
- it has fewer than 45% of the most people it ever had, has been under half of that peak for many years in a row, and
  has gained nobody, either in the last ten years or since that long wait began, recorded as "years of decline".

The shortest wait is 15 years. A traditional people holds on up to 1.8 times as long, and a place that once had 6,000
people or more three times as long, so a small village can be given up after 15 years and a great old city after 81.
The years go on counting while a town recovers. One that comes back is left alone, and one that loses again what it had
regained, before it has passed half its peak, can be given up at once.
What starts the fall is usually famine, plague or war, but the event names only the decline. With `mines` or `land` on,
the cause can instead be the end of its mines or worn-out fields.

Abandonment has several effects:

- **The people.** 60% of those left reach another settlement, and the rest are lost from the count. They go to the
  nearest three of their own realm within 1,200 units, larger places taking more, or to a neighbouring realm if their
  own has none there. They can overfill those towns and start another decline. With
  [`refugees`](optional-features.md#refugees) they can also cross to another realm or live in the wild.
- **Named residents** move to the nearest refuge of their own realm, or to their capital.
- **The region** is released and can be claimed again.
- **What it kept.** Artifacts and copies of books are left behind and counted as lost. A library or university closes,
  and the town's faith loses a congregation. See [Works, books and knowledge](works-and-knowledge.md).

A realm left with no settlement falls. The events are `SettlementAbandoned` and `RegionReleased`.

### What happens to ruins

By default the engine does nothing more with an abandoned place. It keeps its page, its history and its position, and
the map marks it as a ruin. No one returns to it. A realm may later claim the empty region and found a new settlement
there, with a new name and no tie to the old one, which is common in long histories.

Two optional features read the finished history and add to it without changing it: `ruins` tells why each place ended and
what still stands, and `reclaim` shows the land up to 500 years later. See [Optional features](optional-features.md).

## What a town is known for

The `specialization` system also runs once a year. Once a settlement is a village, each possible trade is scored against
its ground and its people, and the best one is kept.

| Known for | Needs | Scores higher with |
|---|---|---|
| Farming | nothing | fertile soil |
| Herding | nothing | infertile, dry land |
| Fishing | a coast | sheltered water, poor soil behind it |
| Mining | ore of 0.35 or more | richer ore, high ground, having been founded for the ore |
| Trade | a river or a coast | a mercantile people, river meeting sea, a confluence, a harbour |
| Craftwork | the rank of town | a mercantile and traditional people, the rank of city |
| Pilgrimage | nothing | a pious people, high ground, violent geology |
| Military | a pass, or a post founded to hold a border | an aggressive people, having been founded as a post |

A small random part (0 to 0.18), fixed for the life of the settlement, separates close scores.

If the winner is farming on middling soil (fertility under about 0.79), a village stays unlabelled and is asked again
each year. When it becomes a town the best answer is taken whatever it is. This is how craft towns arise. Only a town
can be one, so a village that had settled early on something else never will.

The choice, recorded as `SettlementSpecialized`, is then permanent. Only three features can undo it: `mines` when a seam is
worked out, `herds` when a fishing ground has long failed, and `nomads` when a moving community settles down.

## Claims and new settlements

Each season the `expansion` system has every realm look for one region to settle, then rolls to see whether it goes.

The region is chosen by `Colonisation.Frontier`, which looks for these in order:

1. **A border post**, if the realm has been at war in the last 25 years or has a truce, has at least 4 settlements, and
   holds fewer posts and passes than its aggression asks for (none to 8% of its settlements). It lies within two regions
   of both realms, on broken ground if possible.
2. **A mine**, if it has at least 3 settlements and fewer mines than its mercantile temper asks for (3% to 14%). Up to three
   regions away. It accepts poor land for good ore.
3. **Land**, otherwise: the most habitable unclaimed region next to its territory. Most foundings are of this kind.

A realm never crosses another's territory to do this, and with nothing in reach it does not expand.

The yearly chance of going is about 6% × (0.25 + expansionism) × crowding. Crowding is the realm's average population
per settlement, full at 2,200. Calamity lowers expansionism, victory raises it, and the ruler's character bends it; see
[Realms and war](realms-and-war.md).

Parties leave only in seasons when the region being settled is warm enough (mean of 2 °C or more). A short season gets
better odds, so a cold frontier fills as fast as a warm one, in summer. Land frozen all year is tried once a year.
[`local-seasons`](optional-features.md#local-seasons) uses the real length of the seasons, and the rains.

Up to 70 people leave the realm's nearest settlement that has more than 140, and that settlement keeps at least 140. If
it cannot spare 25, the region is claimed but nobody settles. If no settlement has more than 140, the party of 70 still
goes and nobody is taken from anywhere. The journey itself is not simulated: the party arrives in the same season. When
the court has a member to spare, that person leads the party and governs the new place.

To find the exact spot (`SiteSelection`), the engine compares points 16 units apart inside the region. Good soil, fresh
water, a confluence, a sheltered harbour and a pass count for it; steep ground and thin air count against. A mining
party cares less about soil and slope and more about ore. Defensible high ground is deliberately not scored: in trials
it put towns on slopes nobody could build on. If every point turns out to be under water, nothing is claimed.

What the ground offers is kept as the reason the place was built: plain, riverside, confluence, estuary, harbour, coast,
pass, mine, or strategic for a border post.

The events are `RegionClaimed` and `SettlementFounded`, with the parent town, the number of settlers and the leader.

## What changes all this

There are no settings for the numbers above, but they respond to the world you ask for:

| Option | Effect here |
|---|---|
| Seed, size, terrain | Decide fertility, coasts, ore and distances. See [Land, water and sky](terrain.md) |
| `--civs` | More founding realms share the same land. Each capital starts with 120 people |
| `--peoples` | A people can prefer certain climates, which it settles first and farms better than others do. Its written history can found, protect, starve or enrich a town, or forbid mines and coasts. See [Your own peoples](../guide/peoples.md) |
| A simulated prehistory | The first towns inherit their real numbers and the food of their land and water. See [Before the realms](prehistory.md) |
| `--early-centuries` | The small realms it adds stop settling once they hold 6 regions |
| `--with land`, `mines`, `climate`, `herds`, `learning`, `vassals` | Each changes capacity: worn soil, worked-out seams, colder centuries, dead herds, better methods, tribute. All are off by default. See [Optional features](optional-features.md) |

## In the viewer

The page of a settlement shows its rank, peak, what it is **Known for** and what it was **Built here for**. **What supports
it** splits its last capacity into fields, roads and site, for places still inhabited at the end. Its plan follows the
population of the year you choose. The map shows settlements, walls and ruins for any year. See
[Reading a world](../guide/viewer.md).

## In the code

| Subject | File |
|---|---|
| Capacity, growth, famine | `src/HistoryEngine/Systems/PopulationSystem.cs` |
| Harvest | `src/HistoryEngine/World/HarvestModel.cs` |
| Sharing of land | `src/HistoryEngine/World/Hinterland.cs` |
| The three parts of capacity | `src/HistoryEngine/World/SettlementSupport.cs` |
| Rank thresholds, settlement state | `src/HistoryEngine/Entities/Settlement.cs` |
| Rank changes, walls, abandonment | `src/HistoryEngine/Systems/SettlementLifecycleSystem.cs` |
| Moving the capital | `src/HistoryEngine/Systems/SuccessionSystem.cs`, `src/HistoryEngine/World/Realms.cs` |
| Choosing a trade | `src/HistoryEngine/Systems/SpecializationSystem.cs` |
| What each trade changes | `src/HistoryEngine/Entities/SettlementSpecialization.cs` |
| When a realm expands | `src/HistoryEngine/Systems/ExpansionSystem.cs` |
| Which region, and why | `src/HistoryEngine/World/Colonisation.cs` |
| The spot inside a region | `src/HistoryEngine/World/SiteSelection.cs` |
| Kinds of site | `src/HistoryEngine/Entities/SiteCharacter.cs` |
| Warm and cold seasons | `src/HistoryEngine/World/Seasons.cs` |
