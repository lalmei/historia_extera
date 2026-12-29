# Optional features

A world is simulated with a fixed set of systems, and thirty-five further features can be added to it, one by one or
all together. Twenty-one of them take part in the simulation, so the same seed tells another history with them. The other
fourteen read the finished history and say more about it.

All of them are off by default. With a feature off, a world is exactly what it would be if the feature did not exist.

## Turning them on

- **Command line.** `--with` takes names separated by commas, or `all`: `--with land,mines,climate`. It can be given
  more than once, and the lists add up. An unknown name stops the command. See the [CLI
  guide](../guide/cli.md#options).
- **Viewer.** The [form for a new world](../guide/viewer.md#making-a-world) lists the same options with an example of
  each. *Simple* turns on none, *Rich* every one that does not change the history, and *Full* all of them. *Rich* and
  *Full* leave out the two about your own peoples, below. *Full* also turns on [real ways](../guide/cli.md#real-ways),
  which the form shows beside these features but which is a separate setting.
- **Library.** `WorldConfig.Features` takes the `WorldFeatures` flags. `FeatureNames.Parse` turns a list of names into
  flags.

`all` means every feature except `free-legends` and `free-peoples`. Those two let the engine make things up about
peoples that you wrote, so they have to be asked for by name.

Five features bring another one along: `old-omens` turns on `omens`, `plots` turns on `secrets`, `free-legends` turns
on `legends`, and `contact` and `raids` turn on `first-peoples`. `FeatureNames.Parse` and the viewer's form do this. Code that sets the flags directly has to set
both.

### What it does to a world's identity

Every export carries a `configHash`, which stands for the settings, and a `systemOrderHash`, which stands for the list
of systems that ran. The names of the features are part of `configHash`, so any feature changes it, even one that only
reads. `systemOrderHash` changes only with a feature that adds a system.

The export also keeps the list of names in its recipe (`meta.generation.features`), so that a world can be run again
with the same features. See [What participates in
identity](../reference/configuration.md#what-participates-in-identity).

## All of them at a glance

A *pack* is a folder of [peoples that you wrote](../guide/peoples.md). The numbers are the kinds of event reserved for
the feature.

| Name | What it adds | The history | Brings along | Needs a pack | Events |
|---|---|---|---|---|---|
| `land` | Soil that tires, woods that are felled and grow back | changes | | no | 740-749 |
| `mines` | Seams that empty, prospectors, rushes | changes | | no | 750-759 |
| `climate` | Warm, cold, wet and dry periods | changes | | no | 760-769 |
| `herds` | Beasts and their sicknesses, fished-out waters | changes | | no | 770-779 |
| `markets` | Prices, shortages, debased coin | changes | | no | 780-789 |
| `vassals` | Homage, tribute, hired companies | changes | | no | 790-809 |
| `learning` | Twelve techniques, found, taught and lost | changes | | no | 810-819 |
| `heresies` | Teachings forbidden, tried or accepted | changes | | no | 820-829 |
| `fires` | Towns that burn, and foul water | changes | | no | 830-839 |
| `plots` | Hidden groups that act | changes | `secrets` | no | 880-899 |
| `refugees` | Where the people of a dead town go | changes | | no | 900-909 |
| `contact` | Trade and marriages between towns and those outside the realms | changes | `first-peoples` | yes, with `origins` | 920-929 |
| `raids` | Tribes that raid towns, and what the realms do about it | changes | `first-peoples` | yes, with `origins` | 930-939 |
| `working-lives` | Names on roads, walls and seams, and turning points of ordinary work | changes | | no | 940-959 |
| `common-trades` | Miners, fishers, farmers and shepherds among the people it follows | changes | | no | |
| `local-seasons` | Armies and settlers wait for the seasons of each place | changes | | no | |
| `nomads` | Peoples of the steppe, the desert and the ice who move with the seasons | changes | | no | 960-969 |
| `hordes` | A chief unites herders, who plunder towns or are paid to stay away | changes | `nomads` | no | 1000-1009 |
| `hard-seasons` | Harvests that fail for a reason, hunger before the next one, winters that kill | changes | | no | 970-979 |
| `moved-goods` | Food and goods that leave one town to reach another | changes | | no | 980-989 |
| `births-and-deaths` | Births, deaths and people who move, with slower growth | changes | | no | 990-999 |
| `omens` | Signs in the last 30 years before the end | only reads | | yes, with an ending | 840-849 |
| `old-omens` | The same signs over the last 100 years | only reads | `omens` | yes, with an ending | |
| `ruins` | What each ruin was and what is left | only reads | | no | 850-859 |
| `reclaim` | The land up to 500 years after the end | only reads | | no | 860-869 |
| `rumours` | How each side tells an event | only reads | | no | 870-879 |
| `legends` | Tales that change from town to town | only reads | | no | |
| `free-legends` | Legends about your own peoples too | only reads | `legends` | yes | |
| `secrets` | What was hidden, with clues | only reads | | no | |
| `customs` | Laws, feasts and sayings | only reads | | no | |
| `nature` | Beasts, plants, remedies, daily life | only reads | | no | |
| `travel` | Days, inns, tolls and dangers on the roads | only reads | | no | |
| `papers` | Letters, treaties, trials, notices | only reads | | no | |
| `free-peoples` | Things made up about your own peoples | only reads | | yes | |
| `first-peoples` | Those outside the realms learn, leave and form tribes | only reads | | yes, with `origins` | 910-919 |

Two readers touch the chronicle: the signs of `omens` and what happens to the `first-peoples` are added as events. `ruins` and `reclaim` have
numbers reserved but no events yet. The kinds of rumour use event numbers but stay in their own list, out of the
chronicle.

`free-legends`, `free-peoples` and the omens do nothing in a world without a pack, though they still change
`configHash`. The same goes for `first-peoples`, `contact` and `raids` without `--early-centuries`.

## Where they run in the year

The ten features that change the history each add one system. All ten run once a year, in the opening season, at this
place in the [order of systems](../dev/architecture.md):

| System | Runs after | So that |
|---|---|---|
| `climate`, `land`, `mines`, `herds`, in that order | `crown` | the weather, soil, ore and beasts of the year are known before towns grow |
| `fires` | `disaster` | a fire follows the year's other calamities |
| `heresies` | `religion` | it starts from where the faiths stand |
| `vassals` | `diplomacy` | it sees the year's relations before war is considered |
| `plots` | `war` | a town that is stirred up can rise the same year, in `unrest` |
| `markets` | `trade-routes` | prices follow the roads that are open |
| `learning` | `cultural-drift` | what is found can travel the year's roads |

The features that only read have no system. They are worked out after the last year, or while the export is written.

Each feature draws its random numbers from its own stream, forked from the seed, so turning one on does not reshuffle
the draws of the others. Its effects still spread: a town that shrinks for want of soil will fight and trade
differently.

## Features that change the history

### land

Fields tire and woods are cut. Every region where people live has a soil, from 0 to 1, and a cover of woods. Nothing in
this feature is random.

- **Soil** starts fresh. It wears in step with how hard the towns press on their land, by about 1 % a year at the pace
  the land can bear and up to two and a half times that. Cleared and steep country washes away faster. It mends faster
  in wet country and by rivers, and slower in the cold.
- **Harvests** are multiplied by 0.45 + 0.70 × soil: 1.15 on fresh land, 0.80 at half.
- Fields are *worn out* when soil falls below 0.45, and *rested* once it is back at 0.70.
- **Woods** are cut by the number of people. A mining town cuts 2.2 times as much and a craft town 1.4 times. They
  grow back at up to 3.4 % a year in the tropics, 2.4 % in temperate country and 1.5 % in the taiga. They count as
  gone below a tenth of their first cover, and as back at a quarter.

Soil and woods affect how many people the land can carry ([People and towns](settlements.md)) and whether crafts have
timber ([Trade, roads and crafts](trade-and-crafts.md)). Settlers avoid tired soil. A town given up within 60 years of
its fields wearing out is said to have failed for that reason.

The chronicle tells of fields worn out, the last wood felled, and country grown over. The last is told only of country
that had lost its fields or woods before and has been empty for 20 years or more.

**In the export:** `features.land`, with soil and woods over time for each region.
**In the viewer:** a panel on the pages of regions and towns, and a layer of worn land on the map.

**Limits.** Soil belongs to a region, not to a field, so towns in one region share it. See [the design
note](../dev/design-land-and-mines.md).

### mines

Ore runs out. A mining region starts with one to three seams, each of one metal, with a grade and a size.

- **Metals**, by how often they are drawn: iron 40 %, copper 19 %, lead 14 %, silver 11 %, tin 10 %, gold 6 %.
- **Grades** are poor, fair or rich. They are worth 0.70, 0.95 and 1.15 of the usual yield. Gold and silver are worth
  a fifth more, and deep seams a tenth less.
- A town of `n` people sends about 32 × √n miners. Output starts to fall when 35 % of a seam is left.
- **Prospecting** begins at that point too. The chance each year is at most 3 %, less in poor ground and with every
  seam already known. A region has at most seven. Prospectors also look, half as eagerly, in neighbouring country that
  nobody rules.
- **A rush** follows a rich find, or a fair one of gold or silver. Towns within 1,200 units lose 3.5 % of their people
  to it, and the receiving town gains at most half its size.
- **The end.** Twelve years after its last seam gives out, a town stops being a mining town and turns to other work,
  unless your pack says what it lives from.

The state of the seams sets the trade income of mining towns, from 30 % to 135 % of the usual, and decides which crafts
have ore. It also bears on what a town specialises in and where realms settle: they seek country where ore was found and
avoid what is worked out. A town given up within 100 years of its last seam is said to have failed for that reason.

The chronicle tells of a seam giving out, a mine worked out, a seam found, ore found in empty country, and a rush.

**In the export:** `features.mines`, with every seam, who found it, and how much is left.
**In the viewer:** a panel on the pages of towns and regions.

**Limits.** Seams are not drawn on the terrain. The ore richness of the ground sets the chance of a find, and the
feature decides the rest. See [the design note](../dev/design-land-and-mines.md).

### climate

The world grows warmer and colder, wetter and drier. Warmth and rain each follow two slow waves added together: 170 and
45 years long for warmth, 140 and 35 for rain. Warmth moves by up to about 2 °C, and rain by up to about 24 %. The waves
grow from nothing over the first 50 years, so a history opens in the climate of its map. They depend only on the seed,
and nothing people do changes them.

- The climate moves a harvest by at most 20 % either way. Cold hurts places that are already cold and can help hot ones.
  Drought hurts dry country most.
- After twelve years in a row that stand out, by 1.15 °C or 13.5 % of the rain, the period gets a **name**. It ends when
  the difference is back to about half. The next is named 90 years later at the earliest, so many histories have few or
  none.
- A strong volcanic eruption throws up **ash** that cools three summers, by 1.8, 1.0 and 0.4 °C. This happens at most
  once in 60 years.

The climate acts on the harvest, and through it on [hunger and growth](settlements.md), `herds` and the price of bread
in `markets`.

**In the export:** `features.climate`, with warmth and rain for every year, the named periods and the ash.
**In the viewer:** a panel on the overview, and a line for the year on the map.

**Limits.** Ice does not advance, seas do not rise and biomes do not move. See [the design
note](../dev/design-climate-and-herds.md).

### herds

Every town keeps the one beast that suits its land: reindeer, camels, horses, sheep, goats, cattle, buffalo or swine.
Towns on a sea or a lake share its fish.

- **Beasts** provide part of what the land gives: 45 % with reindeer, 22 % with cattle, 12 % with swine, and a quarter
  more for a herding people. Herds grow back by up to 14 % a year and shrink after bad harvests.
- **A murrain** is a sickness of beasts. One runs at a time, with at most a 1 % chance a year of a new one. It travels
  by trade routes, to towns within 800 units, and between realms at war within 1,400 units. It takes about half of a
  herd on average, anywhere from a fifth to seven eighths, and half as much from beasts of another family. A town that
  has had it resists for 20 years.
- **Fishing grounds** are squares of 768 units. A sea ground feeds 2,600 people and a lake 1,300, more or less by its
  waters. A ground *fails* below 12 % of its fish and is *back* above 50 %. A fishing town whose water stays empty for
  15 years turns to other work, unless your pack says what it lives from.

Herds and fish are part of the food of [towns](settlements.md) and bear on what they specialise in.

The chronicle tells of a murrain beginning and ending, and of a fishery failing and coming back.

**In the export:** `features.herds`, with a level every ten years for each herd and each ground, and the path of every
murrain.
**In the viewer:** a panel on the pages of towns, and the murrains on the Plagues page.

**Limits.** One kind of beast for each town. No beast is counted by the head. See [the design
note](../dev/design-climate-and-herds.md).

### markets

Every town has a price for five kinds of goods, where 1.0 is usual. Prices follow harvests, wars, plagues and open
roads, and move 60 % of the way to their new level each year.

- **A dear year** is told when bread reaches 1.85, or another good 2.0. The same realm does not have it told again for
  40 years.
- Dear bread angers people. From 1.6 up to 2.6 it adds up to 0.10 of unrest.
- Trade routes are worth up to 10 % more or less by the difference in prices between their two ends.
- A realm of 2,500 people whose capital has the size of a town strikes its own **coin**. A ruler under heavy strain,
  from war, disasters or the pay of hired soldiers, may take 15 to 38 % of the silver out. The coin never falls below
  half its first silver. Only a later ruler, at peace and under little strain, makes it good again.
- **A ruined market** is one that was busy for 20 years and has had no trade for five. For the next 12 years routes
  there are worth 8 % less.

Prices bear on [unrest](realms-and-war.md), the worth of [trade routes](trade-and-crafts.md), and what `nature` and
`papers` say about wants and prices. Other systems read last year's prices, because markets run late in the year.

**In the export:** `features.markets`, with prices for each realm every year and each town every five, shortages, and
what was done to each coin.
**In the viewer:** panels of prices on the pages of realms, towns and routes.

**Limits.** Goods are not counted or carried. A price says how hard something is to get. A realm whose history you
wrote never debases its coin. See [the design note](../dev/design-markets-and-vassals.md).

### vassals

A weak realm may swear homage to a strong one, and soldiers may fight for pay.

**Homage**

- A realm may swear for protection when a hostile neighbour within 1,100 units is at least 2.6 times as strong as it
  is. The base chance is 2 % a year.
- A beaten realm may swear to the victor instead of losing land. The victor must have 1.3 times its levy and fewer
  than four vassals. It is then certain in a war over homage. Otherwise it happens 35 % of the time after a war of
  conquest, 12 % after one of religion and 30 % after others, and at least 75 % if the beaten realm would lose
  everything.
- Tribute costs a vassal 4 % of the people it could feed, and lets the overlord feed up to 5 % more. The overlord
  calls its vassals to war. A vassal has no vassals of its own, and no realm has more than four.
- After five years a vassal may refuse its tribute, with a base chance of 2 % a year. That can bring war.
- After 30 years, a vassal a third as strong as its overlord or weaker may be annexed. The base chance is 0.8 % a
  year, and it doubles when nobody could follow the ruler under the law of the realm.

**Companies**

- A war that has lasted four years with two battles leaves a company of 60 to 1,200 hired soldiers 55 % of the time.
  There is at most one company for every three realms.
- A realm at war within 4,000 units may hire it. An idle company robs, which raises [banditry](trade-and-crafts.md)
  within 420 units.

Homage and companies change wars, peace terms, strength in battle, wealth and banditry. See [Realms and
war](realms-and-war.md).

**In the export:** `features.vassals`, with homages, calls to war and companies.
**In the viewer:** panels on the pages of realms and wars, and all companies on the Wars page.

**Limits.** The peoples of a pack neither swear nor are sworn to. If you wrote a history for a people, it neither
raises nor hires companies either. See [the design note](../dev/design-markets-and-vassals.md).

### learning

Twelve techniques can be found, carried along roads, written down, and forgotten: field rotation, the heavy plough,
irrigation, the horse collar, the water mill, the windmill, the compass, double-entry accounts, paper, lenses, the
blast furnace and printing.

- The windmill and the blast furnace need the water mill, and printing needs paper.
- Only a town of 900 people or more finds one. A city is twice as likely to, and a town with a library or university
  three times. Finds are rare: a few in 500 years.
- A technique passes along a trade route with a chance of 1 % a year, and from a capital to its own towns with 0.6 %.
- A sack can take each technique from a town, at 35 %. If no town has it left, it is **lost**.
- Where there are shelves it may be written down, and a lost technique can be **restored** from such a book.

Field techniques raise what land yields, by 30 % if a town has all of them. Others raise trade income or the worth of a
site, and some raise literacy. See [People and towns](settlements.md).

The chronicle tells when a technique is found, first reaches a realm, is written down, lost or restored.

**In the export:** `features.learning`, with only the techniques that somebody found.
**In the viewer:** a panel on the Knowledge page and on the pages of towns.

**Limits.** These are separate from the [crafts and claims](works-and-knowledge.md) every world has. See [the design
note](../dev/design-living-peoples.md).

### heresies

A new teaching can begin inside a faith.

- It needs a town of 900 people or more, in a faith with at least three towns. A faith has one at a time.
- It starts with 8 % of its town. From 20 % it spreads along roads to towns of the same faith.
- A realm with a state faith may **forbid** it once it has 18 % of a town, and may then **try** its followers, at most
  every 12 years. A trial breaks the teaching there three times in four, and kills 0.2 to 1.2 % of the followers.
- After 25 years in two or more towns, a faith that is open enough may **accept** it.
- After 20 years, with two or more towns where at least half follow it, it may **break away** as a new faith, with a
  chance of 8 % a year.

A heresy that breaks away becomes an ordinary [faith](faith-and-culture.md) with its own followers.

**In the export:** `features.heresies`, with where each began, what it claimed, how far it went and how it ended.
**In the viewer:** a panel on the page of the faith.

**Limits.** If your pack marks a faith as the only one of its people, it has no heresies. See [the design
note](../dev/design-living-peoples.md).

### fires

Towns of 900 people or more can burn, and their wells can make them ill.

| | Town, each year | City, each year | Then quiet for |
|---|---|---|---|
| Fire | 0.22 % | 0.60 % | 25 years |
| Foul water | 0.12 % | 0.45 % | 15 years |

These are the base chances, which drought, crowding and what a town is built of can move.

- A fire is recorded when it burns 12 % of the town or more. Of those burnt out, 2 to 7 % die, and 10 to 25 % move to
  the nearest town of the realm. From 30 % burnt, books are lost too.
- The burnt quarters are rebuilt 2 to 15 years later, sometimes in stone. A town of stone burns less.
- Foul water kills 2 to 9 % of a town. From its second sickness on, a town may bring in clean water, which cuts the
  risk to 15 % of what it was.

Fires and foul water reduce the population, and a fire can take the books on a town's [shelves](works-and-knowledge.md).

**In the export:** `features.townFires`, with a name that differs from the option because `fires` was too general.
**In the viewer:** a panel on the pages of towns.

**Limits.** The drought it looks at is the ordinary harvest of the year. The dry periods of `climate` do not add to
it. See [the design note](../dev/design-living-peoples.md).

### plots

Hidden groups act on their own account. There are four kinds: brotherhoods, smugglers, cults and cabals.

- A realm of at least 40 years, with a town, sees a group begin with a chance of 0.55 % a year. It has one at a time,
  of at most five known members.
- Once a group has been quiet for six years, it acts with a chance of 10 % a year, so about once in sixteen years. It
  kills somebody, steals a thing, smuggles goods or stirs up a town.
- Every act draws attention, which fades by 7 % a year. The more there is, the likelier the group is **uncovered**. It
  is tried the next year, and one to five people die.
- Rulers, heirs and regents are never killed by one.

The effects pass through the systems the world already has. A killing is a death like any other, with its [succession of
posts and grief](people.md), and a theft is a lost artifact. Smuggling eases hunger and, with `markets`, lowers the
price of grain. A stirred town is angrier when `unrest` looks at it.

**In the export:** nothing of its own. The groups are in `features.secrets`, marked `acted`.
**In the viewer:** the Secrets page and the chronicle.

**Limits.** Nothing is done by or to the people of a pack unless `free-peoples` is on. See [the design
note](../dev/design-secrets.md).

### refugees

When a town is given up, its people choose between four ways out: another town of their realm, a town of another realm,
the wild, or death on the road.

- **What they flee** is the last famine, sack, revolt, plague or disaster of the past 25 years. Without one it is a faith
  their realm does not share, or else years of decline.
- **Where they go.** They split between the four most wanted towns within 1,200 units. Size and nearness count first, then
  trade routes, a shared faith or people, and relations between the realms. Another realm starts at a quarter of the
  worth of their own. After a famine they look for a good harvest. After a sack they avoid whoever did it, and after a
  revolt their own realm.
- **An enemy realm is not closed.** It only counts for less.
- **A realm may refuse them**, more often when it dislikes theirs or when they are many. Part of those it turns away go to
  the wild.
- **Into the wild** go 14 % at the least, and 28 % after a revolt. They go to the nearest habitable region that nobody
  holds. Groups under ten people are not formed.
- **On the road** die between 8 % and about a quarter, more after hunger or plague and over long ways.
- **Named people** take the same ways. Those who serve the realm stay in it, and a town where they have family draws the
  others more. Nobody the chronicle follows goes to the wild.

In seeds 2, 7, 11, 42 and 99 over 600 years, 61 % of these people stayed in their realm, 6 % crossed to another, 19 % went
to the wild and 14 % died.

**In the export:** `features.refugees`, with one entry for each abandoned town and one for each group in the wild.
**In the viewer:** panels on the pages of abandoned towns, of the towns that took people in, and of regions.

**Limits.** Nothing follows a group once it is in the wild, unless the world has [`first-peoples`](#first-peoples). People do not leave a town that still stands. A town of a
pack keeps the [usual rule](settlements.md#abandonment), and a realm of a pack refuses nobody. The last day an author
wrote sends nobody on the road.

### contact

Those outside the realms trade with towns, marry into them, teach them remedies and sometimes move in. The rules are in
[Contact with towns](prehistory.md#contact-with-towns).

**In the export:** `authored.origins.ties`, and `home` on a group that moved into a town.
**In the viewer:** **Its neighbours outside the realms** on the page of a town, and the town a group trades with on the map.

**Limits.** It needs `--early-centuries`. Nobody the chronicle follows by name marries into a group. Tribes and realms
fight only with [`raids`](#raids).

### raids

Tribes raid towns for food, for animals or for revenge. The realm may build walls, hunt the tribe, pay it or make peace.
The rules are in [Raids](prehistory.md#raids).

**In the export:** `authored.origins.raids` and `answers`.
**In the viewer:** **Raids from outside the realms** on the page of a town, and the number of raids beside each tribe.

**Limits.** It needs `--early-centuries`. A tribe never takes a town for itself, and nobody the chronicle follows by name
dies in a raid. The towns of a written people are left alone unless `free-peoples` is on.

### working-lives

Gives ordinary working people something of their own. It does two things.

**It names people on work that was recorded anyway.** Nobody is invented: if nobody fits, the line names nobody.

| Line | Who can be named |
|---|---|
| A road built or paved | A mason or a carpenter, else somebody in office |
| Walls raised | A soldier, else somebody in office |
| A trade route opened | A merchant |
| A holy place founded | A cleric of its faith |
| A seam or ore found | A miner. Needs `common-trades` and `mines` |
| Fishing grounds recovered | A fisher or a sailor. Needs `herds` |

**It adds turning points**, each with a cause the world recorded:

| Who | What can happen |
|---|---|
| Merchants | A finished venture makes them rich. A failed one, or a loss on the road, ruins them, and they may owe another merchant, who is paid back or becomes a rival. Two merchants of a town may become partners, and a partner softens a ruin |
| Craftsmen | A master opens a workshop, and can lose it to a fire, a sack or a disaster |
| Miners and fishers | An accident they survive, wounded, perhaps saved by another |
| Farmers and shepherds | Fields or a flock of their own, which a ruinous year can take |
| Scribes | A post as clerk of the town, lost when an army occupies it. A book saved from a fire or a sack |
| Clergy | A holy place to keep |

Each leaves a memory. A life is told of at most three times, six years apart, and most lives never are. A loss or
the end of a debt can come sooner.

**In the export:** the person who led a work is in the `extra` of its event.
**In the viewer:** the pages of people and the chronicle.

**Limits.** Fortunes, workshops and fields change no price and no town's size. The realms of a written people are left out unless
`free-peoples` is on. `fires`, `mines` and `herds` give it more to tell, but it needs none of them.

### common-trades

Where a town lives by its mines, catch, fields or herds, about one in five of those who would have taken up arms, a craft, trade or
letters takes up that work, and about one in two when a parent did. Nobody is added to the record for it.

**In the export:** `occupation` can be `Miner`, `Fisher`, `Farmer` or `Shepherd`.

**Limits.** Never for a ruling house, nor in the realms of a written people unless `free-peoples` is on. No office is filled from these
trades by preference.

### local-seasons

Every world works out the seasons of each place: see [The local year](terrain.md#the-local-year). Without this option they
only name the time of year. With it, armies and settlers wait for them.

- Ground is open in a quarter of the year when at least half its days are open. A day is open at 2 °C or more, outside the rains.
- A place that only the rains would close all year is open in its best quarter.
- A siege in the tropics is lifted when the rains come, as one in the north is when winter does.

**In the export:** nothing of its own. **In the viewer:** the wars and the chronicle.

**Limits.** Trade, harvests and sickness do not follow the local seasons.

### nomads

A realm whose first seat stands on steppe, in the desert or on tundra lives as that land asks. Its settlements are the places its people come home to.

| Born on | They live from |
|---|---|
| Steppe | Herds, from a winter place to summer pastures |
| Desert | Camels and goats, from well to well, and caravans between far towns |
| Tundra | Reindeer inland; hunting and fishing on the coast, with no herd |

- **Where they come from.** When the map has at least 12 regions of one of these lands and no realm was going to begin there, one does. At most a third of the first realms are moved this way, the poorest ones first.
- **Other realms** now settle such land too, though it is poor. Of the places they found there, half on steppe and 85% in the desert and on tundra live as the land asks. The others are ordinary towns.
- A mine or a frontier post is always an ordinary town.
- **The seasons.** At the start of each quarter a community moves. It is at home in the hardest quarter, and in any other that is more than half winter
  or dry season. It is on its far pasture, up to five regions away, when at least a third of the quarter is summer, thaw or rain. Otherwise
  it is on nearer ground. Peoples of the cold always leave in the quarter with the least winter.
- While it is away, 15% of the people stay at home. A sack, a plague or a disaster there strikes only those who are present.
- People live from their pastures or hunting grounds, not from fields. These lie on land of nobody, on their own, or on the land of a realm at peace with them.
- The herd grows back by up to 12% a year. A hard winter or a drought kills 25 to 60% of it, and half as much in the cold lands. Hard winters and blizzards
  kill 60% fewer people there than elsewhere.
- They trade each year at the nearest town on their way, and both sides gain from it. Peoples of the cold go nearly twice as far, with furs and ivory. They build no walls.

**The desert and its rivers.** Whoever settles in the desert looks for fresh water first, and peoples of the desert prefer regions with a river. A place on the bank has
watered fields, so it is a town that stays. Away from the water, people move.

**Caravans.** A desert community may link two towns 900 units apart or more, when its wells lie near the way. All three gain from the goods, and more from a longer road.
A war stops the caravan. It ends when one of the towns is gone or the way has been shut for eight years.

After 75 years a community may settle down for good: when it has been under another people for 50 years, when its home ground has good
soil, or when too few beasts are left. One that has had no pasture for ten years settles at any time. With `climate`, 40 mild years can settle a community, and 40 bad ones
can send a village on open land after its beasts.

**Your own peoples** keep the life of towns unless you give them `way`: `Herding`, `Caravans` or `Ice`, wherever they live. Such a people never gives it up for
good soil. See [Your own peoples](../guide/peoples.md).

**In the export:** `features.nomads`, with the place of each community in every quarter and its caravans. **In the viewer:** the layer **Peoples on the move**
on the map, and **Life on the move** on the page of a home ground.

**Limits.** A realm keeps its borders and its capital, and its armies are like any other. In a world with no steppe, desert or tundra the
feature does nothing. Some of the best land may be left empty at the start, so a world can end with fewer people. The beasts are not those of `herds`: its sicknesses do not touch them.

### hordes

Now and then a chief unites the herders of a country. It needs `nomads` and brings it along.

- **Gathering.** At least three communities of steppe or desert, near each other and at peace, follow one chief. One horde rides at a time in the whole world, 40 years
  pass before the next, and those who rode leave it alone for 70.
- **Plunder.** In nearly half of its years it strikes a town within reach. More riders make a victory likelier, and more people or walls a defeat. A plundered town loses 2 to 8% of its
  people and lives poorly for three years. The horde leaves it alone for 15.
- **Tribute.** After a defeat, a realm may pay to be left alone for 6 to 20 years. Its towns live a little worse and the herders better.
- **The end.** When the chief dies, two hordes in three break up. So does one beaten three times in a row, or left with a single community.

A horde takes no land and founds no realm. **Your own peoples** never join one or meet one, unless the world has `free-peoples`.

**In the export:** `features.hordes`. **In the viewer:** the horde of the year on the map, with **Peoples on the move**, and **Hordes** on the pages of the towns and realms it touched.

**Limits.** Realms answer alone, and never march against a horde. How often one gathers and how much it takes are estimates.

### hard-seasons

Without it a bad harvest kills at once, and no one knows what spoiled it. With it, each town lives by the year of its own place.

- **A cause.** A bad harvest is the work of a late frost, of rain that rots it or of drought, by the climate of the country around. The sea softens
  frost, rough ground rain, and a river drought.
- **Hunger before the harvest.** The dead of a failed harvest die in the quarter before the next one, once the stores are eaten.
- **Stores.** A town puts food by after a good harvest. A tenth of it spoils every year. Full stores can save up to 85% of those a failed harvest would kill.
- **Hard winters.** About three winters in a hundred are hard in a given country. They kill up to 4.5% of a town in the coldest places, more where there is no
  wood to burn or little food left, and nobody where the coldest day stays above 2 °C. They take the place of the blizzards.
- **Closed roads and seas.** A route carries less when snow, mud or rain closes it for part of the year: at the usual harshness, up to about a fifth less than one that never closes, for boats and high passes. A sickness
  crosses more easily in the open season and less in the other. Over a year it crosses as much as before.
- **War at harvest.** A realm with an army in the field in its harvest quarter leaves part of the crops standing, and eats less the next year.
- **Realms learn.** Hunger and cold they have lived through, roads, and people who can read make a realm readier, slowly. Its towns then have room for up to
  80% of a year's food instead of 15%, and its winters kill up to 60% fewer. A realm that breaks away keeps what its people knew.

**How hard it is.** `--harshness` goes from 0, where neither hunger nor winter kills, to 300. At the usual 100, famines and winters kill about
as many as in a world without the feature. The setting does nothing on its own.

**In the export:** `features.hardSeasons`. **In the viewer:** **Stores and bad seasons** on a town, **Getting through bad seasons** on a realm.

**Limits.** Food does not travel: a town cannot live on the stores of another. Food left standing is the only cost of a levy. The groups outside the realms do not
feel it. News has no season of its own.

### moved-goods

Without it, a road raises the number of people both its towns can feed, and nobody gives anything up. With it, what a town receives has left another one.

- **Food.** A village sends what it does not eat, up to a quarter of what it makes, along at most three roads. Between 5% (by sea) and 16% (by land) of a load
  is lost for every 1,000 units. Its own limit goes down by what it sends.
- **Buying.** The trade part of a town's limit is now the most it can pay for. It gets that much only if somebody within reach has it to spare. Large towns
  and near ones are served first. A place whose trade could feed fewer than a quarter of its people buys nothing.
- **More land tilled.** Villages called on by a hungry town till a little more every year, up to 35% beyond the ordinary. If that is not enough, the towns shrink.
- **Grain for the capital.** A capital has no bonus of its own any more. When it lacks food its realm takes up to a tenth of what each town and village makes, even from
  those who have none to spare.
- **Metal, cloth, salt and timber** travel by the same roads. A people without them gets less from its land, 13% less at the worst. A mining, craft or
  herding town that cannot sell its wares has less to pay for bread.
- **Help in a famine,** with `hard-seasons` too: towns of the same realm or of an ally, one open road away, send stores to a town whose harvest failed. They keep
  at least half of what they have room for.

There are fewer people than without it, and fewer large towns, because the food that came from nowhere is gone.

**In the export:** `features.supply`, with every load of the last year. **In the viewer:** **Food and goods on its roads** on a town.

**Limits.** Loads are counted once a year and no cart is followed. `markets` sets its prices without looking at them. What herders and the groups outside the realms
bring to a town only counts in what it can pay.

### births-and-deaths

Without it, a town far below its limit grows by up to 3.8% a year and one number says how many people it has. With it, everybody is born, dies, comes or leaves.

- **Births and deaths.** A town knows how many of its people are infants, children, grown or old. A village with room grows by about 2% a year at best, and less in most years.
  `--growth` changes that, from 2 to 40 thousandths. A place that has lost a quarter of its people fills again faster.
- **Half of all children die young.** 27% die before they are 1 and 46% before 15. Those are the averages of the past populations collected by
  [Volk and Atkinson (2013)](https://www.gwern.net/doc/history/2013-volk.pdf). The people the chronicle follows have the same risks.
- **Towns and cities.** Crowding, bad water and sickness add 12% to every risk of death in a town and 35% in a city. A city buries almost as many as are born there and
  grows by those who come. This is [what many historians found in old cities](https://www.campop.geog.cam.ac.uk/research/projects/urbanepidemiologytransformation/), though not all agree.
- **Moving.** Those a full village cannot settle go to a place with room, near rather than far, to a town rather than a village, and seldom into another realm. The place they
  leave has fewer people. In the first hundred years a few also come from the land outside the realms.
- **Hunger.** A place with too many people loses some to hunger, and more leave. If they find no room within reach they go to the wild and are not followed.
  A village sows for the people it has, so a failed harvest hurts it even when much land lies free around it.
- **Care.** Where a town keeps apothecaries, a mother's risk at a birth is a quarter lower, a wound from a battle kills 15% less often, and other deaths fall by 2%. In a
  plague they save 2 in 100 of those who would have died. A birth kills the mother in 1.5% of cases, near the
  [12 in 1,000 of English parishes](https://www.campop.geog.cam.ac.uk/blog/2024/09/19/childbirth-in-the-past/), against 2.2% without the feature.

**The world takes longer to fill.** After 300 years it has about half of the people it has without the feature, and after 600 years as many. There are fewer wars, and far fewer
towns are abandoned. At `--growth 10` it stays much emptier: about a quarter of the people after 600 years.

**In the export:** `features.demography`, with a row for every ten years. **In the viewer:** **Births, deaths and moves** on a town.

**Limits.** 2% is an estimate, chosen so that a long history ends about as full as before: no source we found gives a rate for new villages with free land. The toll of the towns and the help of the apothecaries are estimates too. Men and
women are not counted apart, and nobody is followed on the road.

## Features that only read it

With one of these on, the realms, towns, people and wars of a seed stay the same. The file gains a section under
`features`, and `meta` says which features were on. Only the omens add events.

### omens

Signs before the end: the bees leave their hives in one day, a grave is found open with nothing taken. The feature needs
a pack that [writes an ending](../guide/peoples.md), and does nothing without one.

Signs fall in the last 30 years, one every ten years or so at first and about three a year at the end. Up to a quarter
of them are real bad years of the town, remembered as warnings. The rest are made up. They are events of the
chronicle, but nothing in the simulation has ever read them.

**In the export:** the events, and `features.omens`, which says from which year and how many.
**In the viewer:** a panel on the overview, and the timeline. See [the design note](../dev/design-living-peoples.md).

### old-omens

The same as `omens`, but the signs begin 100 years before the end instead of 30. It turns `omens` on.

### ruins

What each abandoned place was, why it ended, and what a visitor would find there. Nothing here is random, and the page
says only what the chronicle supports.

- **Which places.** Abandoned towns, holy sites whose faith has died out, and lost libraries that nobody replaced.
  After a written ending, everything.
- **The cause.** Whatever took the most people during the last fall of the town, if it took at least 30 %. A sack in
  the last three years is always the cause. With `land` and `mines`, worn-out fields and empty mines can be the cause
  too. If nothing stands out, the page says decline.
- **What is left.** Houses, walls, temples, a quay, wells, graves. Each wears away at its own speed: timber houses are
  gone in 60 years and stone walls in 1,200, in a mild country. Desert and ice keep things longer, and wet forest
  shorter.
- **Traces.** Up to three things to notice, such as plague graves, a wall pulled down or full shelves. With `fires`,
  `land` and `mines`, also burnt beams, thin soil and dead shafts.

**In the export:** `features.ruins`. See the
[reference](../reference/export.md#ruins-and-the-land-years-after-schema-78).
**In the viewer:** the Ruins page, a panel on the place's own page, and how ruins are drawn on the map and on plans.
See [the design note](../dev/design-ruins.md).

### reclaim

How fast the wild takes the land back, for up to 500 years after the last one of the history. For each kind of country
it gives what the fields become, how long that takes, and which animals return when. It also gives when abandoned
harbours silt up, roads fade and bridges fall. None of it is random.

The export holds these speeds and the viewer works out the rest, so looking further ahead needs no new run.

**In the export:** `features.reclaim`. Without `ruins`, it also lists what is left of each empty town.
**In the viewer:** a *years after* slider on the map and on town plans, in the last year of the history.

**Limits.** Only land that nobody lives on or rules grows wild. In a world that still has people, that may be little.
See [the design note](../dev/design-ruins.md).

### rumours

How different sides tell the same event. A battle grows in the telling, a sickness is blamed on somebody, a death is
denied. Up to about 240 events are covered, with at most three tellers for each. Who is blamed follows how the realms
felt about each other in the last year.

**In the export:** `features.rumours`, each pointing at the event it is about.
**In the viewer:** panels on the pages of towns and realms.

**Limits.** Rumours are never part of the chronicle, and nobody in the simulation acts on one. See [the design
note](../dev/design-living-peoples.md).

### legends

What is still told, long after, of the dead, the ruins, the disasters, the beasts of the road, the lost things and the
beginnings of peoples.

- A legend starts from something in the chronicle, 50 to 89 years after it happened.
- There are at most 142: 36 about people, 30 about ruins, 24 about disasters, 16 about beasts, 20 about lost things
  and 16 about origins.
- Each has up to four tellings, 60 to 149 years apart, and changes as it moves to a town nearby.
- Its reason, marvel and custom are drawn at random, but never one that contradicts what happened or another part of the
  same telling. Nobody says that no iron would cut a person who was stabbed.

**In the export:** `features.legends`. See the [reference](../reference/export.md#legends-schema-78-featureslegends).
**In the viewer:** the Legends page, with what really happened beside each tale, and panels on the pages of whoever it
is about and of the towns that tell it.

**Limits.** These are not the books of legends that every world can have, which are described in [Works, books and
knowledge](works-and-knowledge.md). No legend is about, blames or is told by a people of a pack, unless `free-legends`
is on.

### free-legends

Lifts the last limit of `legends`, so that they may also be about the peoples, towns and people you wrote. It turns
`legends` on and is not part of `all`. Without a pack it changes nothing.

### secrets

What was behind some events: who did it, who knows, who lies, and a trail of three to five clues that leads there.

- The engine aims at one secret for every eight years of history, at least 10 and at most 90. If it cannot find three
  clues for one, it leaves it out.
- Most truths are made up to fit the facts. Those marked `recorded` are truths the simulation itself held, such as a
  real betrayal.
- It also names a few hidden groups that would explain several secrets, one for every 45 years and between 2 and 20.
  With `plots`, groups that really acted take their place first.
- A truth, a cover story or a clue that contradicts what happened, or the rest of the secret, is not told. A thing taken on
  the road did not go through a window.

**In the export:** `features.secrets`. See the [reference](../reference/export.md#secrets-schema-78-featuressecrets).
**In the viewer:** the [Secrets page](../guide/viewer.md#secrets), where a truth opens only at a click, and panels on
the pages of those involved. The page also lists the conflicts that the last year leaves open. The viewer works these
out itself.

**Limits.** Nothing is made up about the peoples of a pack unless `free-peoples` is on. See [the design
note](../dev/design-secrets.md).

### customs

Laws, feasts and sayings. Each grew from something that happened: a flood, a siege, a wise ruler, a traitor.

- A realm must have stood for 25 years. The longer it stood, the more it has: up to 9 laws, 6 feasts and 13 sayings of
  its own. One that ever had 20,000 people or more gets one more of each, within the same limits.
- A people may take some from at most two others: from a realm it broke away from, one whose land changed hands with
  its own, an overlord or vassal, or an ally. Those come on top.
- A law or a feast may since have been softened, forgotten or struck out.

**In the export:** `features.customs`. See the
[reference](../reference/export.md#laws-feasts-and-sayings-schema-78-featurescustoms).
**In the viewer:** the Customs page, with a calendar of feasts, and panels on the pages of realms, cultures and towns.

**Limits.** The peoples of a pack get none, and nobody else's customs name them, unless `free-peoples` is on. See [the
design note](../dev/design-customs.md).

### nature

The beasts and plants of every country, the remedies people take, and how each town eats, dresses and builds.

- **Beasts and plants** are drawn from a table of 203, by the kind of country and how cold it is. Land is cut into
  parts of up to 48 regions that lie together, and each part gets its own list.
- **Remedies.** Five for each people and country. Some help, some do nothing and some do harm.
- **Daily life** follows what the town has. It also says what a town **lacks** in the last year: a good at one and a
  half times its price (`markets`), thinned herds or failed fishing (`herds`), felled woods (`land`), or a famine in
  the last three years. With those features off, it has less to say.

**In the export:** `features.nature`. See the
[reference](../reference/export.md#beasts-remedies-and-daily-life-schema-78-featuresnature).
**In the viewer:** the *Beasts and plants* page, and panels on the pages of regions, towns and realms.

**Limits.** These beasts are not the ones in `herds`, and nothing hunts or eats them in the simulation. The peoples of
a pack have their beasts and plants, but no remedies or daily life made up for them unless `free-peoples` is on. See
[the design note](../dev/design-nature-and-travel.md).

### travel

What is met on every road in the last year: the days it takes, where to sleep, tolls, borders, passes, marsh, and what
to fear.

- There is a halting place every six days or so, at most three on a road. A village has one inn, a town two and a city
  three.
- Winter makes a journey by land up to 2.2 times as long. By sea it takes 10 to 60 % longer. Snow can close a road to
  carts, and ice a harbour.
- A road is called dangerous for something recorded in the last 50 years, or for one beast that lives there.
- The viewer finds the way between any two towns, on foot, by cart or on horseback. The simulation itself has only
  walkers.

**In the export:** `features.travel`. See the [reference](../reference/export.md#roads-schema-78-featurestravel).
**In the viewer:** the [Travel page](../guide/viewer.md#roads-and-journeys), and the roads on the page of each town.

**Limits.** It describes the last year only. The peoples of a pack get no invented tolls or inns unless `free-peoples`
is on. How roads arise is in [Trade, roads and crafts](trade-and-crafts.md). See [the design
note](../dev/design-nature-and-travel.md).

### papers

What people of the time wrote: letters, treaties, records of a trial, notices, travel notes, wills, reports, petitions
and merchants' accounts.

- There are 20, and 3 more for every 50 years, up to 90. A history of 500 years has 50.
- Each rests on an event, and is written by somebody alive who had a reason to. The author may flatter, complain or
  lie, and the page says where the chronicle disagrees.
- Some papers come in pairs, such as a petition and its reply. Some are damaged, and some are copies.
- A passage that contradicts the season, the place, what happened or another passage is not used. An answer keeps to what
  the petition asked.

**In the export:** `features.papers`, as names of passages rather than text. See the
[reference](../reference/export.md#papers-schema-78-featurespapers).
**In the viewer:** the [Papers page](../guide/viewer.md#papers-of-the-time), and panels on the pages of those they
concern.

**Limits.** No paper is by, to or about the peoples of a pack unless `free-peoples` is on. The letters that figures
send in every world are separate; see [People and their lives](people.md). See [the design
note](../dev/design-papers.md).

### free-peoples

Lets `secrets`, `plots`, `customs`, `nature`, `travel` and `papers` make things up about the peoples of a pack. It
does nothing alone, and does not cover legends, which have `free-legends`.

With `plots` on, it does change the history of a world with a pack, because groups may then act among your own
peoples. It is not part of `all`.

### first-peoples

Gives a history of their own to the groups that `--early-centuries` follows. They learn from others or fall behind, leave
when a realm presses them, die out, or join together as tribes with a name and a chief. The rules are in [First
peoples](prehistory.md#first-peoples).

**In the export:** `authored.origins.tribes`, and what each group learned and why it ended in `authored.origins.groups`.
**In the viewer:** the tribes on the map, and **Those outside the realms** on the page of your peoples.

**Limits.** It needs `--early-centuries` and does nothing without it. Groups and towns deal with each other only with
[`contact`](#contact). No tribe is made of the culture a written people comes from unless `free-peoples`
is on.

## In the code

| Subject | Source |
|---|---|
| Names, order, `all`, what brings what along | `src/HistoryEngine/World/WorldFeatures.cs` |
| Where the systems are added | `src/HistoryEngine/Systems/Simulator.cs` |
| The settings and `configHash` | `src/HistoryEngine/World/WorldConfig.cs` |
| The state of the features during a run | `src/HistoryEngine/World/FeatureStates.cs` |
| The `features` section of the export | `src/HistoryEngine/Serialization/ExportFeatures.cs` |
| `land` | `src/HistoryEngine/Systems/LandSystem.cs`, `src/HistoryEngine/World/LandState.cs` |
| `mines` | `src/HistoryEngine/Systems/MineSystem.cs`, `src/HistoryEngine/World/MineState.cs` |
| `climate` | `src/HistoryEngine/Systems/ClimateSystem.cs`, `src/HistoryEngine/World/ClimateState.cs` |
| `herds` | `src/HistoryEngine/Systems/HerdSystem.cs`, `src/HistoryEngine/World/HerdState.cs` |
| `markets` | `src/HistoryEngine/Systems/MarketSystem.cs`, `src/HistoryEngine/World/MarketState.cs` |
| `vassals` | `src/HistoryEngine/Systems/VassalSystem.cs`, `src/HistoryEngine/World/Vassalage.cs` |
| `learning` | `src/HistoryEngine/Systems/LearningSystem.cs`, `src/HistoryEngine/World/Techniques.cs` |
| `heresies` | `src/HistoryEngine/Systems/HeresySystem.cs` |
| `fires` | `src/HistoryEngine/Systems/TownFireSystem.cs` |
| `plots` | `src/HistoryEngine/Systems/PlotSystem.cs`, `src/HistoryEngine/World/HiddenGroups.cs` |
| `refugees` | `src/HistoryEngine/World/Refugees.cs`, `RefugeeState.cs` |
| `first-peoples` | `src/HistoryEngine/Peoples/FirstPeoples.cs` |
| `contact` | `src/HistoryEngine/Peoples/Contact.cs` |
| `raids` | `src/HistoryEngine/Peoples/Raids.cs` |
| `working-lives` | `src/HistoryEngine/World/WorkingLives.cs`, `src/HistoryEngine/Systems/WorkingLifeSystem.cs` |
| `common-trades` | `src/HistoryEngine/World/Occupations.cs` |
| `local-seasons` | `src/HistoryEngine/World/LocalYear.cs`, `Seasons.cs` |
| `nomads` | `src/HistoryEngine/Systems/NomadSystem.cs`, `src/HistoryEngine/World/Nomads.cs` |
| `hordes` | `src/HistoryEngine/Systems/HordeSystem.cs`, `src/HistoryEngine/World/Hordes.cs` |
| `hard-seasons` | `src/HistoryEngine/Systems/HardSeasonSystem.cs`, `src/HistoryEngine/World/HardSeasons.cs` |
| `moved-goods` | `src/HistoryEngine/World/Supply.cs` |
| `births-and-deaths` | `src/HistoryEngine/World/Demography.cs` |
| `omens`, `old-omens` | `src/HistoryEngine/World/Omens.cs` |
| `ruins`, `reclaim` | `src/HistoryEngine/Serialization/ExportRuins.cs`, `ExportReclaim.cs`, `Remains.cs` |
| `rumours` | `src/HistoryEngine/World/Rumours.cs` |
| `legends`, `free-legends` | `src/HistoryEngine/World/Folklore.cs` |
| `secrets` | `src/HistoryEngine/World/Secrets.cs`; open conflicts in `viewer/src/app/conflicts.ts` |
| `customs` | `src/HistoryEngine/World/Ways.cs`, `WayFacts.cs`, `WayLines.cs` |
| `nature` | `src/HistoryEngine/World/Wildlife.cs`, `Remedies.cs`, `DailyLife.cs` |
| `travel` | `src/HistoryEngine/World/Wayfaring.cs`; journeys in `viewer/src/app/features/roads.ts` |
| `papers` | `src/HistoryEngine/World/Papers.cs`, `PaperCases.cs`, `PaperLines.cs` |
| The choice of options in the viewer | `viewer/src/app/newWorld/options.ts` |
