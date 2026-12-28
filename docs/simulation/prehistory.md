# Before the realms

A history can open with invented peoples, with city-states that grew out of a simulated Stone Age, or with peoples you
wrote yourself. For each beginning, this page says what the engine takes from it and what it leaves out. The account of
how the planet formed is here too, as are the small groups that can be followed through the early centuries.

## Which beginning a world has

| Beginning | How to ask for it | Who is there in the first year |
|---|---|---|
| [Rolled peoples](#rolled-peoples) | The default | 8 invented peoples (`--civs`), each with one realm and one town |
| [A simulated Stone Age](#from-the-stone-age-to-recorded-history) | **Start Historia** on an evolved planet, or `--prehistory` | Up to 6 city-states that grew out of it |
| [Written peoples](#written-peoples) | `--peoples`, or **My data** in the viewer | The peoples of your pack, plus any rolled ones it asks for |

`--prehistory` and `--peoples` cannot be used together: a run with both is refused. A pack can still have a Stone Age
behind it, by [another route](#origins-of-written-peoples).

The options that go with each beginning are in the [command line guide](../guide/cli.md#options) and the [configuration
reference](../reference/configuration.md#worldconfig).

## Rolled peoples

An ordinary world begins this way. `WorldBuilder` places the peoples once the land is made, before any yearly system
runs.

### Choosing homelands

The map is cut into regions, 128 units wide by default. Each has a **habitability** from 0 to 1, made of soil, river
access and harbours, and lowered by height and broken ground. A homeland needs at least 0.25
(`MinFoundingHabitability`).

The best regions are taken first, but not side by side. `Spread` begins with a wide minimum distance between two
homelands: the width of the world divided by 2.2 times the square root of the number of peoples. For 8 peoples on a map
of 4,096 units that is about 660 units. If too few homelands fit, the distance shrinks by 30% and the choice is made
again, up to eight times. After that, distance no longer counts, so a cramped world gives close neighbours rather than
fewer peoples.

A world can still seat fewer than you asked for, when too few regions reach 0.25. The command then says how many were
requested and how many were seated. The run stops altogether if the world has no land or no fit homeland, or if the map
has fewer than 16 regions for each people asked for (`RegionsPerCivilization`).

### Choosing the first town

Inside the homeland, `SiteSelection` compares 64 points and takes the best.

| It counts | Weight |
|---|---:|
| Fertile soil | up to +1.00 |
| Access to a river | up to +0.30 |
| Access to the sea, more in a sheltered place | up to +0.28 |
| Two rivers meeting | +0.14 |
| A mountain pass | +0.12 |
| Steep ground | down to −0.90 |
| Thin air, from a height of 900 to 2,200 | down to −0.30 |

Ground that is easy to defend earns nothing. Later towns are placed by the same scoring. See [People and
towns](settlements.md).

### What each people is given

| Trait | How it is set |
|---|---|
| Six values: aggression, expansionism, piety, tradition, mercantile, learning | Each rolled evenly from 0 to 1 |
| Government | One of chiefdom, monarchy, theocracy, oligarchy or republic, with equal chances |
| Law of succession and length of rule | From the government and the values |
| Names | Invented in a language of the people's own |
| First town | 120 people, and one region of land |
| Ruler | The founder of a new house, enthroned with the realm |

Each people has one culture and one realm at the start. The effects of the values and laws are described in [Realms and
war](realms-and-war.md) and [Faith and culture](faith-and-culture.md).

The chronicle opens with `WorldCreated`, then `SettlementFounded`, `CivilizationFounded` and the first coronation of each
people.

Rolled peoples come from nowhere. They have no ancestors, no shared origin and no kin among each other, and the land
between them is empty until it is settled.

## The Stone Age

The Stone Age is a second simulation, with its own rules and its own clock. It runs in the viewer, in the browser; the
engine has no part in it. It needs a World Orogen planet: choose **Evolving planet** for a new world, or open **Map →
Prehistory** on a saved one. How to use the page is in the [viewer guide](../guide/viewer.md#evolving-a-world), and how
the model works is described here.

It covers 100,000 years in steps of one century. The planet is divided into 128 × 64 regions, and each holds one
population: a number of people, up to two **traditions** (communities that learn together), 15 skills, a character and
the state of its wild food. There are no named persons and no realms. The model is a set of hypotheses with chosen
numbers, and [its evidence and limits](../stone-age-evidence.md) have a page of their own.

### Where people can live

A region counts if it has dry land between 1 and 3,000 m high, a mean temperature between −6 and 35 °C, and more than
160 mm of rain a year. Everything else can be crossed at best.

### The first homelands

By default one region is chosen for the whole species. The score favours good habitat, wild food, land over water and
habitable neighbours, with some chance. **First people** on the page offers other beginnings:

| Choice | Homelands |
|---|---|
| Where this world places them | The recorded origin of a saved world, when it has one |
| In the best habitat | One, chosen as above |
| On each distant land | One on every land at least 600 km from the others that holds 4% or more of the habitable ground |
| Where I place them | The regions you select. At least one always stays |

Before the clock starts comes **Emergence**: a learning curve over many generations that ends when a group can pass
complex skills to its young. It moves nobody. The Stone Age then starts with 120 people in each homeland.

### Food and numbers

People live on plants, game and fish, and later on crops. Skills raise what a group can take, while cold, dry seasons
and a slow regional cycle lower it. Wild stocks shrink with use and grow back, and 4% always survives out of reach.

A small population with plenty of food grows by up to 12% in a century, and growth slows as food runs short. A region
with fewer than 15 people is counted as empty. Below 24, people fare worse than their food alone would suggest.

Each century a region may also be struck by drought, a cold spell, illness or a failure of the herds, each with a chance
between about 1% and 3%. Drought is likelier in dry land, and illness in crowded or well-visited places. Fire, shelter,
stored food, herbal remedies and help from neighbours each reduce the toll.

### Ice ages

Three ice ages pass in the 100,000 years. Their depths fall within 4,000 years of years 26,000, 54,000 and 82,000.
Each takes 13,000 to 18,000 years to deepen and 4,000 to 8,000 to end, and the last is over by year 95,000.

At full depth the planet is 7 °C colder on average, about 3 °C at the equator and 15 °C at the poles, and rain falls by
up to 30%. Ice covers land from the cold regions outward. Fields yield far less, but open cold steppe can feed more
game, up to 35%. The sea does not fall, so no land bridges open.

### Moving and crossing the sea

At most one party leaves a region in a century, following the cheapest path over the land. Usually it is up to 40
people. Hunger sends more, or empties the region.

- **Mountains and cold** need skills. A pass above 2,600 m or a road below freezing needs fire and shelter, and above
  4,100 m sewn clothing too. Nobody crosses above 5,400 m.
- **The sea** needs watercraft, navigation and fishing, each at 28% or better. New sailors can cross 60 km in one hop,
  and masters 300 km. The longer the hop, the fewer try.
- **Long expeditions** are rare, about 1% of regions in a century and more with skill and wanderlust. A third only look
  and come home.

People are lost on the way, more over cold and water. A crowded and aggressive people can take land from another. The
page records each departure with a motive, such as growth, hunger, climate or disaster.

### Skills

The 15 skills run from foraging and stone tools to boats and navigation. People begin with some foraging, a little
toolmaking and less fire. Any other skill needs its forerunners at 28% first: nets, for example, need fishing and
cordage.

A community discovers a skill by itself at most about once in 80 centuries, and boats and navigation more rarely still.
Mostly skills arrive with visitors and migrants, and practice then raises them slowly.

A community can excel at only a few skills: two when it is small, four when it is large, and two more once a quarter of
its work is in fields. The land decides which are worth it, and the others stay at 35% or slip back to it.

### Character

Each community has eight traits: aggression, wanderlust, piety, tradition, trade, learning, stewardship and sharing.
Each helps in one way and costs in another, as the table in the [viewer guide](../guide/viewer.md#character) shows. The
first people begin between 0.3 and 0.7. Experience moves a community slowly, and a new people differs from its parent by
up to 0.25 in each trait.

### Traditions

Regions that visit each other stay one tradition. Visits are likelier where the road is easy, and more so among peoples
who trade. A tie loses 22% of its strength each century without a visit.

A group begins to drift when its ties are weak, when it lives more than 2,200 km from where its tradition began, or when
it lives by very different work. If that lasts, it becomes a new tradition with its own name, a character of its own and
most of its parent's customs. Pious peoples hold together longer. A small tradition in steady contact with a larger one
can be absorbed.

Each tradition has a name, a main kind of work, and four customs: dwelling, burial, ornament and tools. Languages drift
apart with time, and the page calls two of them close, related or distant.

### Gatherings

Where three or more regions with at least 120 people lie within reach, they may meet for a season: at a shore, a lake, a
border of hunting grounds or in a valley. Those who meet learn more from each other. A place used for 2,000 years can
gain a monument: standing stones, a painted cave, carved rock or a shell mound, depending on the country.

### The beginning of farming

Farming comes in stages, each of which has to be reached before the next.

1. **Gathering.** People take what grows.
2. **Management.** They tend wild plants, once they know enough about them.
3. **Cultivation.** They try small plots, but only where rain-fed crops would repay the foraging given up, and sooner
   where wild food is short.
4. **Domestication.** The plants change over many generations of selection.
5. **Farming.** At least half of the community's work is in fields.

Visitors and migrants carry the practice, and the page traces each adopter to the original discovery. A small group can
give it up again. Herds are not modelled in this version.

### Settings of the Stone Age

These are under **Experimental model** on the Prehistory page. Changing one runs prehistory again on the same planet.

| Setting | Key | Default | Values | With it off, or changed |
|---|---|---|---|---|
| Ice ages | `iceAges` | on (1) | On or off. A script can give a depth, such as 0.5 | The present climate holds throughout |
| Depletion | `depletion` | on | On or off | Wild food is never used up |
| Character | `character` | on | On or off | Every community acts alike |
| Limited focus | `focus` | on | On or off | A community can master every skill it can use |
| Farming | `agriculture` | on | On or off | Everybody stays a forager |
| Skills | `pace` | Normal (1) | Slow (0.5), Normal (1), Fast (3) | Skills are learned slower or faster |
| New chance events | `trial` | 0 | Each press adds 1 | The same planet and homelands, with other luck |

Four more can only be set from the [replay scripts](../stone-age-evidence.md#replaying-an-archive).

| Key | Default | Values | What it does |
|---|---|---|---|
| `gatherings` | on | `true` or `false` | Seasonal gatherings |
| `exploration` | 1 | 0 or more | Multiplies the chance of long expeditions |
| `exchange` | 1 | 0 or more | Multiplies visits between regions |
| `experimentation` | 1 | 0 or more | Multiplies the chance of trying to cultivate |

None of these numbers is checked, so a script can give values that make no sense.

## From the Stone Age to recorded history

**Start Historia** freezes the millennium on screen into a **census**: every community with its people, place, skills,
food and origins. The engine reads the census and never runs the Stone Age itself. On the command line the census is
given with `--prehistory <file>`, which needs the same planet's `--terrain`. A census of another seed or another map is
refused.

`StoneAgeCensus` then founds the first realms:

- Only communities that have reached the farming stage are considered. If there are none, all are.
- The largest come first, kept apart by the same rule as rolled homelands. **At most six** are founded (`MaxCityStates`).
  `--civs` has no effect.
- Each is a city with the whole population of its community, and the capital of its own realm. Two cities of one tradition
  make two realms with one culture.
- A tradition with a farming city gets a monarchy, theocracy, oligarchy or republic at random. Any other gets a chiefdom.

The history opens at year 0, which is only a picture of the census. The years you asked for run from year 1.

### What is carried over, and what is not

| From the Stone Age | In the history |
|---|---|
| Tradition | A culture, with its Stone Age name where that can be used |
| Number of people | The population of the city |
| Local food, crops and stocks | The food of that city, in place of the engine's estimate for the land |
| Farming, or fishing where water feeds most people | What the city is known for |
| Food preservation | Softer bad harvests |
| Strong herbal knowledge with preservation | Apothecaries from the start |
| Watercraft | A better chance of building ships, where the harbour allows it |
| Character | **Not carried over.** All six values start at 0.5 |
| Everybody outside the six cities | Kept in the record, but they take no part. Their land is open to settlement |

The export keeps the whole census in [`prehistory`](../reference/export.md#stone-age-inheritance). Pages of these towns
and cultures show what they inherited.

The skills and ancestry of the opening year never change afterwards, and the people outside the cities do not resist,
trade or join.

## Written peoples

A **pack** is a folder in which you describe your own peoples. Whatever you leave out is rolled as for any other people.
[Your own peoples](../guide/peoples.md) explains how to write one; what follows is what the engine does with it.

### Seating them

`AuthoredFounding` chooses all the homelands before anybody is founded, in the order of the pack.

- An exact place is used as it is, or the nearest region people can live in.
- Otherwise each region is scored by its habitability, its place in the list of climates you gave, neighbours of the same
  climate, and distance from the homelands already taken. Two homelands never touch.
- A people that asks for a climate accepts poorer ground there, down to a habitability of 0.05.
- When nothing fits, the wishes are dropped in order: coast or river, then latitude, then climate. Each time the command
  prints a line starting with `note:`.

A people that `appears` later has its homeland and the regions around it kept empty until then. Rolled peoples in the
pack (`others`) are placed afterwards. A people with climates of its own also feeds itself better there and settles them
first.

### Keeping a written history true

Your facts are in force while the world is simulated; the chronicle is not adjusted to fit them afterwards.

1. **At the opening of each year** come new peoples, then facts, then the people your history names, then the schedule.
   The ordinary systems run after that, on the world as it then stands.
2. **The lock** (`HistoryLock`) stops what would break a fact. A people with a history cannot lose its capital, and a town
   you named cannot fall or empty before you say so. Prohibitions such as `Never` a war work the same way.
3. **Casting** gives a written name to somebody already living who fits: the right sex, about the right age, the right
   place. If nobody does, it adds a person. When you say who the ninth ruler was, the eight reigns before are planned.
4. **The schedule** (`Agenda`) is weaker than a fact. A scheduled war waits, within its dates, for a year in which it
   makes sense: bad enough relations, a ruler on the throne, enough people. If none comes it starts in the last possible
   year.
5. **The check** (`HistoryCheck`) reads the finished world and gives every fact a verdict. A world that contradicts one is
   not written. `--tries` goes on to other seeds.

Who wins a written war is always simulated.

### The last day

A pack can end the world with an `ending`. `LastDay` runs after every other system in the last season of the last year.
It records `WorldEnded`, abandons every town, and settles the fate of everybody the chronicle follows. Most die. By
default 4% get away by sea, and 20% in coastal regions. With the optional `omens`, signs are told in the years before.
See [Optional features](optional-features.md).

### Origins of written peoples

A pack can have ancestors too, though they do not come through the census. A script, `find-origins.mjs`, runs the same
Stone Age on a planet with its cultivation switched off, then 8,000 more years in which crops **and herds** spread from
the places where they began. [What came before](../guide/peoples.md#what-came-before) gives the commands.

The engine then reads who lived where:

- Whoever lived in a people's homeland is its ancestor. If nobody did, the nearest population is.
- The largest other populations become small realms, 3 by default. They stop settling at six regions.
- The rest are `Absorbed` by the realm that takes their country, and the chronicle says so once for each. With `Remain`
  they are left out.

A world made with a pack cannot be continued later with `--continue`.

## The early centuries

`--early-centuries` follows the populations that belong to no realm yet. It is off by default and needs a pack with
`origins`. These people live in groups of about 45, by gathering, herding or farming.

Each year a group may:

- **join a realm**, when that realm takes its country
- **suffer a hard winter**, about once in 190 years for each country. It kills 6% to 29%
- **quarrel** with a neighbour, more often where land is crowded
- **split** once it has 90 people, or join a neighbour when fewer than 14 are left
- **move**: gatherers every few years, herders every 8 to 21, farmers every 45 to 109
- **meet others** each year at a ford, shore, passage, border or spring. A place visited for 30 years or more by four
  groups may gain a monument.

These are told as `EarlyHardship`, `EarlyQuarrel`, `EarlyMigration`, `EarlyPeopleLost`, `EarlyMeetingBegan`,
`EarlyMeetingEnded` and `EarlyMonumentRaised`. The groups themselves are in the
[export](../reference/export.md#the-groups-of-the-early-centuries-schema-77).

The groups read the history and never change it: realms do not see them, and the same seed without the option has the
same realms, wars and people. They have no names. Nothing is told of land kept for a people that has not appeared yet.

### First peoples

`--early-centuries` alone lets most groups live as they did in the first year. With `--with first-peoples` they have a
history of their own. The realms still do not notice them.

**The land left to them.** What a country can feed shrinks with the part of it that realms have taken. It grows by a
fifth when gatherers there learn to keep herds, and by another when they sow fields.

**Learning.** A group learns from another within 3 grid steps, or from a town. It can learn to keep herds, to sow
fields where the soil is good enough, and which herbs heal, from a town that has apothecaries. Of all groups, 45% are
open to the ways of others, 30% are cautious, and 25% know how others live and want none of it. Groups that meet in the
same place learn from each other first.

**Falling behind.**

- Where some know more than others, those who know less lose ground until they join their neighbours or die out.
- With nobody within reach to marry, a group dwindles, faster as the years go by.
- Farmers alone after a hard year may stop sowing and gather again.
- Groups that keep apart die out sooner than live with people of another culture.

**Leaving.** Groups that a realm presses move to a freer country. When there is none, or when they want nothing of
others, they may go for good. The chronicle then loses sight of them.

**Tribes.** When a realm is within 3 steps, three groups or more, with at least 100 people, may join under one name and a
chief.

- They must be of one culture, or meet in the same place.
- Members do not fight each other, and they lose a quarter less in a hard year. They move away from a realm sooner.
- A chief leads for 6 to 33 years. After one death in four, some groups do not follow the next.
- A tribe ends when it has fewer than two groups, or when no realm has been near for 40 years. It breaks up if a group of
  it still lives, and otherwise ends as its last groups did.

A tribe has no towns and does nothing to the realms. No tribe is made of the culture that a written people comes from,
unless the world also has `free-peoples`.

**Refugees.** With [`refugees`](optional-features.md#refugees), people who leave a dead town for the wild are followed
too. Fewer than 60 join the nearest group within 4 steps that will have them. Larger parties, or those who find nobody,
make camps of their own and farm. They keep the culture that the founders of their town came from.

These are told as `EarlyRefugeesJoined`, `EarlyRefugeesSettled`, `EarlyWayLearned`, `EarlyWayLost`, `EarlyPeopleLeft`, `EarlyTribeFormed` and `EarlyTribeEnded`. The
last two name the realm, so its own chronicle has them.

### Contact with towns

`--with contact` brings `first-peoples` with it and lets towns and groups deal with each other. **It changes the
history.** A group that does not keep apart may begin to trade with the nearest town within 4 steps, one town at a time.

| What passes | For the group | For the town |
|---|---|---|
| Goods | Its country feeds a tenth more, and it loses 15% less in a hard year | Half a person more in the trade part of its limit for each person who trades there |
| Marriages, about once in 30 years | One to three people come or go | The same people go or come |
| Knowledge | It learns twice as readily | Remedies learned in one town can bring the apothecary's trade to another that could keep a shop |
| Settling, after 40 years | An open group outside any tribe may move into the town | It gains those people |

Trade ends when the group moves out of reach, or when the town is given up.

The towns that a written people founded or holds have no part in this, unless the world has `free-peoples`.

These are told as `EarlyTradeBegan`, `EarlyTradeEnded`, `EarlyMarriage` and `EarlyPeopleSettled`.

### Raids

`--with raids` brings `first-peoples` with it and lets tribes raid towns. **It changes the history.** Groups outside any
tribe never raid.

One chief in three leaves the towns alone unless there is a reason. The others raid about once in 60 years, and once in
30 if they are bold. Hunger doubles that. So does anger, for 15 years after a realm took the country of one of the
tribe's groups or hunted it. A tribe goes against a town in its reach that none of its groups trades with, and prefers the
weakest. Walls count for three times the defenders, and a town that lives by its soldiers for two and a half.

A raid that succeeds kills up to 2% of the town, or 3.5% when the tribe is angry. For two years the town feeds 12% fewer
people and the tribe grows faster. One that fails costs the tribe 8 to 28% of its fighters. Now and then, once in 25 raids
of a strong tribe on an open village of 400 people or fewer, the villagers leave for good. Never those of a capital, nor of
the last town of a realm.

After a raid the realm may answer, at most once in three years for each tribe:

| Answer | When | What follows |
|---|---|---|
| Walls | The town has none and at least 150 people | They stay up |
| A hunt | It has more soldiers than the tribe has fighters | Two times in three the tribe is found, loses 6 to 22% of its people, and some of it moves off. The capital loses a few |
| Tribute | After a second raid within 25 years | 10 to 25 years without raids. The town feeds 4% fewer, and the tribe grows |
| Peace | After a second raid within 25 years | 25 to 69 years without raids |

Warlike realms hunt, trading ones pay, and calm ones make peace. A realm that takes the country of one of the tribe's
groups breaks the tribute or the peace.

The towns that a written people founded or holds are left alone, unless the world has `free-peoples`.

These are told as `TownRaided`, `RaidBeatenOff`, `TribeHunted`, `TribePaid` and `TribePeace`.

## How the planet formed

`WorldFormation` tells how the world came to be, from the dust around its star to its last supercontinent. It is only an
account, and nothing in the history depends on it.

The stages are the disk, the first small bodies, the growing planets, the last giant impact, any moons it left, a sea of
molten rock, the first rain, the falling rocks, the first continents, life, oxygen and the supercontinent. A world that
is itself a moon forms around its giant planet instead. How long the molten rock took to harden and the sky to rain out
is worked out from the world's mass, size and sunlight. Most other dates are drawn within a range.

The last supercontinent stands 1,200 million years before the present, which is where the plates of an evolving planet
begin. The first animals come 300 to 800 million years before the present, while the plates move. The viewer tells what
happened to life from then on in [Life on this planet](../guide/viewer.md#life-while-the-plates-move). It is a story, and
nothing in the Stone Age or the history depends on it.

`--birth` prints this account for a seed as JSON and simulates nothing. The viewer plays it before the plates of a new
planet, and keeps it under **Cosmology**. See [How the world formed](../dev/cosmology.md#how-the-world-formed).

## In the code

| Subject | Source |
|---|---|
| Rolled peoples, homelands | `src/HistoryEngine/World/WorldBuilder.cs` |
| The best site in a region | `src/HistoryEngine/World/SiteSelection.cs` |
| Habitability | `src/HistoryEngine/World/Region.cs` |
| Stone Age: main loop and settings | `viewer/src/app/evolution/stoneAgeModel.ts` |
| Homelands on distant lands | `viewer/src/app/evolution/cradles.ts` |
| Food, growth and disasters | `viewer/src/app/evolution/stoneEcology.ts` |
| Ice ages | `viewer/src/app/evolution/stoneClimate.ts` |
| Migration and routes | `viewer/src/app/evolution/stoneMigration.ts`, `stoneRoutes.ts` |
| Skills and character | `viewer/src/app/evolution/stoneSkills.ts`, `stoneCharacter.ts` |
| Traditions, names and customs | `viewer/src/app/evolution/stoneCulture.ts`, `traditions.ts` |
| Gatherings and monuments | `viewer/src/app/evolution/stoneGatherings.ts` |
| The beginning of farming | `viewer/src/app/evolution/stoneAgriculture.ts` |
| The Prehistory page | `viewer/src/app/evolution/Prehistory.tsx` |
| The census, written and read | `viewer/src/app/evolution/stoneInheritance.ts`, `src/HistoryEngine/World/StoneAgeCensus.cs` |
| Written peoples: reading and seating | `src/HistoryEngine/Peoples/PeoplePack.cs`, `AuthoredFounding.cs` |
| Written histories: lock, casting, schedule, check | `src/HistoryEngine/Peoples/HistoryLock.cs`, `Casting.cs`, `Agenda.cs`, `HistoryCheck.cs` |
| The last day | `src/HistoryEngine/Peoples/LastDay.cs` |
| Origins of written peoples | `viewer/dev/find-origins.mjs`, `viewer/src/app/evolution/origins.ts`, `farmingModel.ts` |
| Ancestors and small realms | `src/HistoryEngine/Peoples/Ancestry.cs` |
| The early centuries | `src/HistoryEngine/Peoples/EarlyCenturies.cs` |
| Formation of the planet | `src/HistoryEngine/World/WorldFormation.cs` |
