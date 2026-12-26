# Faith and culture

This page covers what a people is like, how its names are made, how its values move over the centuries, and how
faiths are founded, spread, split and die. It also says where holy places and pilgrims come from, and which other
parts of the simulation listen to all this.

Two systems do most of the work, `cultural-drift` and `religion`. Forbidden teachings, customs, legends and rumours
need an option: see [Optional features](optional-features.md).

## What a culture is

A **culture** is a people: a set of values, a form of government, a rule of succession, a language and a set of
titles. Each realm founded at the start gets a culture of its own. A realm born later from a revolt shares its
parent's culture.

### Six values

Every culture has six values between 0 and 1.

| Value | A high value means, among other things |
|---|---|
| Aggression | Readier to fight |
| Expansionism | Quicker to claim new land |
| Piety | More founding of faiths, more pilgrims, more holy causes for war |
| Tradition | Harder to convert, slower to change |
| Mercantile | More interest in trade |
| Learning | More books, readers and observers of the sky |

For a people made from the seed, each value is an even roll, and the form of government is an even choice among
chiefdom, monarchy, theocracy, oligarchy and republic. In a world begun from the Stone Age all six values start at
0.5, because the prehistory has no politics to pass on: see [Before the realms](prehistory.md).

### Three versions of the same values

The values above never change. A realm keeps two more sets, and different systems read different ones.

| Version | What it is | Read by, for example |
|---|---|---|
| Founding values (`Culture.Values`) | What the people were at the start | Conversion of a town, how far a book spreads |
| Base values (`BaseValues`) | What the centuries have made of this realm | `cultural-drift` |
| Effective values (`EffectiveValues`) | Base values, bent by the ruler and by recent fortunes | Diplomacy, causes of war, new books, literacy, holy places |

Effective values are settled once a year by the `crown` system. How far a ruler can bend them belongs to
[Realms and war](realms-and-war.md). Recent fortunes shift them as follows, at full strength:

| What the realm remembers | Effect |
|---|---|
| War weariness | Aggression −0.35, mercantile +0.20 |
| Grievance | Aggression +0.30 |
| Triumph | Aggression +0.12, expansionism +0.20 |
| Calamity | Expansionism −0.45, piety +0.35 |

Tradition and learning are not moved by fortunes.

### Titles

A culture's words for its offices follow its government. A ruler is a Chief, King, Hierarch, Archon or Consul; a high
priest is an Elder, High Priest, Hierophant or Pontifex. Army ranks and the posts of scribes work the same way. A pack
can replace any of these words. Titles are only words: no rule depends on them.

### Options

There is no switch for cultures. A [pack of your own peoples](../guide/peoples.md) can set the name, any of the six
values, government, succession, titles, homeland, language and first faith. What it leaves out is rolled.

## Names and languages

Each culture has its own **naming language**, built when it is needed from the seed and the culture's number.

1. It takes one, two or three of eight families: Celtic, Finnic, Hellenic, Latin, Norse, Semitic, Slavic and Turkic.
   One family has a 20% chance, two 55% and three 25%. The first weighs most.
2. It draws one to three **sound shifts**, such as *th* becoming *v* or *k* becoming *kh*, which apply to all its names.
3. A small statistical model learns which letters follow which in the family's name lists, and makes new names in the
   same style. A name that is simply copied from a list is refused.

People are named from a stock of up to 200 given names for each sex, so a name comes back over the generations as real
ones do. Places may take a suffix; how often is part of the language. Realms, peoples and faiths are named as peoples
are: a root with an ending. Regions and the world itself use a separate language that belongs to nobody.

Two things may bear the same name. The engine does not prevent it.

A pack can give its own list of names or choose a blend of families. A language of its own has no sound shifts. See
[Names](../guide/peoples.md#names).

## How values drift

**System `cultural-drift`**, once a year, after trade routes and before travel. It uses no chance at all: the same
situation always gives the same movement. All realms are read first and then moved together, so order does not matter.

Four pulls act on a realm's base values:

| Pull | Direction | Strength a year |
|---|---|---:|
| Contact (`SocialRate`) | Towards the realms it knows, or away from an enemy | 3% of the weighted gap |
| Roots (`RootsRate`) | Back to the founding values | 0.6% of the gap |
| War (`WarRate`) | Aggression rises with grievance and weariness, and settles towards 0.35 in peace | 2% of the gap |
| Faith (`FaithRate`) | Piety moves towards the fervour of the realm's faith | 2% of the gap |

A near and populous neighbour weighs more than a distant or small one. Good opinion draws two realms together. Bad
opinion weakens the pull and can reverse it, and a war always reverses it.

The pull of the roots is weak on purpose. It keeps neighbours from becoming identical, without stopping change.

**What it changes.** Base values feed next year's effective values, and so diplomacy, war, expansion, books and faith.
**What it records.** No event. The six effective values are kept year by year for each realm, and the viewer draws
them as curves on the realm's page. **Options.** None; it always runs.

## Faiths

**System `religion`**, once a year, after expansion and before diplomacy. Each year it takes these steps: towns
convert, faiths are founded, faiths split, empty faiths end, each realm's faith is brought up to date, and people
without a faith take one.

A faith is held by **towns**, not by realms. The **state faith** is whatever the capital holds. A realm can therefore
change its faith because its capital converted, or because the capital moved.

### The character of a faith

A faith is rolled once, tinted by the values of the people who founded it, and does not change afterwards.

| Part | Possible values |
|---|---|
| Deity | One god, many, a divine world, or spirits in things |
| Afterlife, soul | What becomes of the dead |
| Authority | Hierarchical, decentralised or monastic |
| Clergy | Open to all, men only, women only, or one bloodline; celibate or not |
| Wealth | Tithes, land, or begging |
| Teaching | Honour, mercy, purity, knowledge, dominion, hospitality, power, justice, warfare or wealth |
| Observance | Prayer, diet, dress, season of its festival |
| Five measures from 0 to 1 | Fervour, zealotry, tolerance, proneness to split, readiness to borrow |

The measures, authority and clergy have wide effects. Observance is mostly description. Tithes and festivals move no
money and no goods.

### Founding

A generated world starts without any faith. A town that has none, and is at least a village, may produce one. The
yearly chance is 0.0016 × (0.3 + 1.8 × piety), and three times that in a shrine town. The preacher is the realm's
high priest if there is one, otherwise the oldest adult living there who is not the ruler.

### Conversion

Each town listens to the strongest faith around it. What makes a faith strong there:

- towns of that faith in the same region, and just over half as much from adjacent regions. A city counts 1, a town
  0.7, a village 0.42 and a hamlet 0.22;
- being the state faith: +0.8;
- each sacred object of that faith kept in the town: +0.6.

The sum is divided by 2.2 and capped at 1. The chance to convert starts at 0.16 a year and is then scaled by the
people's piety, by the fervour and tolerance of the faith that is spreading, by the zealotry of the one already there,
and by how alike the two are.

**Habit protects a faith.** A town without a faith does not resist. One that has a faith resists more with tradition and
with time. After 120 years, a people whose tradition is above about 0.22 no longer converts at all. Early centuries
therefore decide much of the final map of faiths.

A person's own faith does not change because their town converts. Children take the faith of their birthplace, then
their mother's, then their father's, then the realm's.

### Schism

A faith held by at least six settlements can split. Each year, each town or city that holds it, other than the place
where it began, has a chance of 0.0012, scaled by the faith's proneness to split. Decentralised faiths split more
easily and hierarchical ones less. Only that town leaves at first. The new faith keeps much of its parent's character:
the form of authority flips in 58% of cases and the teaching is redrawn in 42%.

### The end of a faith

A faith that no settlement holds any more ends, and does not come back. Its holy places stay on the map.

### Written faiths

A pack can give a people a first faith with gods, beliefs, holy places and a character of its own. It is founded with
the people. With `only`, the whole people holds it, nobody else ever can, and it never splits. See
[A faith in your words](../guide/peoples.md#a-faith-in-your-words).

The optional `heresies` feature adds teachings inside a faith, some of which become faiths. See
[Optional features](optional-features.md).

## Holy places

Every founding and every schism raises a holy place. A conversion may raise one too: the chance starts at 0.72 in a
city, 0.52 in a town, 0.32 in a village and 0.08 in a hamlet, and is higher in a pious realm.

There are five kinds: shrine, temple, church, monastery and sanctuary. The faith's authority and wealth weigh the
choice. A place may stand in the town or alone on higher ground. A faith that returns to a town takes its old place up
again.

Each place gets one description when it is raised: a building style from the people's language and the land, and a
**dedication**, for example to a god, a spirit, an old king, a martyr or a saint. Where the chronicle holds a fitting
person, that person is used: a martyr is somebody who was executed, murdered or killed in battle. Otherwise a name is
invented. A saint exists only as a dedication; the engine has no process that makes one.

For a large building other than a shrine, the masons may be named. See [Trade, roads and crafts](trade-and-crafts.md).

Holy places have no end date. The optional `ruins` feature describes what becomes of old ones.

## Pilgrims and missions

These are journeys, so the `travel` system makes them. See [People and their lives](people.md) for journeys in general.

- **Pilgrimage.** A person with a faith and a piety of at least 0.42 has a chance of 3% to 11% a year. The goal is a
  holy place of their own faith **in another living town**; a place out in the country is never a goal. The road is
  more dangerous than for other journeys (`PilgrimageHazard`), and a few pilgrims stay where they arrive.
- **Vows.** A pious person in mourning may promise a pilgrimage in memory of the dead, with six years to do it.
- **Missions.** Clergy travel to preach, or to fetch copies of books from a monastery town. Preaching does not convert
  the town it reaches; only the rules above do.

## What faith and culture change elsewhere

| Where | Effect | Page |
|---|---|---|
| Opinion between realms | A shared faith helps, a different one hurts, both more with piety | [Realms and war](realms-and-war.md) |
| Causes of war | A relic in foreign hands (effective piety of at least 0.50), or a war of religion (piety at least 0.50, fervour at least 0.55, tolerance below 0.72) | [Realms and war](realms-and-war.md) |
| Unrest | A town whose faith is not the state's is harder to hold | [Realms and war](realms-and-war.md) |
| Offices | A high priest must fit the rules of the faith | [People and their lives](people.md) |
| Marriage | Celibate clergy do not marry | [People and their lives](people.md) |
| Character of a person | Starts near the founding values of their people and leans to the teaching of their faith | [People and their lives](people.md) |
| Books and objects | Who orders them, which kind, and how religious books spread | [Works, books and knowledge](works-and-knowledge.md) |
| Readings of the sky | Piety and zealotry favour a sacred meaning over a measured one | [Works, books and knowledge](works-and-knowledge.md) |

## What is recorded, and where to read it

| Event | When |
|---|---|
| `ReligionFounded` | A faith is first preached |
| `ReligionAdopted` | A town converts |
| `ReligionSchism` | A faith splits |
| `ReligionFaded` | The last settlement leaves it |
| `StateFaithChanged` | The faith of the capital, and so of the realm, is now another |
| `HolySiteFounded` | A holy place is raised |

In the viewer, open **Faiths**, **Holy sites** and **Cultures**. The map can be coloured by faith or by culture.

## Limits

- A town has one faith at a time. There are no minorities inside it.
- A faith's character is fixed. Change comes only through a split.
- Conversion reads the founding values of a people, not the values it has drifted to.
- Values belong to a realm. Two towns of one realm do not differ.

## In the code

| Subject | Source |
|---|---|
| Culture, values, titles | `src/HistoryEngine/Entities/Culture.cs` |
| Making the founding peoples | `src/HistoryEngine/World/WorldBuilder.cs` |
| Naming languages | `src/HistoryEngine/Naming/NamingLanguage.cs` |
| Name model and lists | `src/HistoryEngine/Naming/MarkovNameModel.cs`, `src/HistoryEngine/Naming/Corpora/` |
| Drift of values | `src/HistoryEngine/Systems/CulturalDriftSystem.cs` |
| Founding, conversion, schism, end | `src/HistoryEngine/Systems/ReligionSystem.cs` |
| Descriptions of holy places | `src/HistoryEngine/World/HolySites.cs` |
| Pilgrims and missions | `src/HistoryEngine/Systems/TravelSystem.cs` |
| Causes of war | `src/HistoryEngine/Systems/DiplomacySystem.cs` |
