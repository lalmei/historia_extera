# Realms and war

A realm is governed by a set of values, remembers what has lately happened to it, and has an opinion of every other
realm it knows. Its alliances, wars, revolts and disputed thrones come out of these. Five systems do the work: `crown`,
`diplomacy`, `war`, `unrest` and `succession`. Realms start with the first settlements
([Before the realms](prehistory.md)) and grow by founding towns ([People and towns](settlements.md)). How often things
happen in practice is measured [near the end](#what-a-thousand-years-look-like).

The **values** are six numbers from 0 to 1: aggression, expansionism, piety, tradition, mercantile and learning. An
**opinion** is what one realm thinks of another, from -1 (hatred) to 1 (devotion), and since each side holds its own, the
two sides of a border rarely agree. A **levy** is the number of fighters a realm can raise in a year.

## What a realm remembers

Each realm carries four memories from 0 to 1, its **fortunes**, and each town has its own four as well. The system that
causes an event writes the memory at once, and `crown` fades all of them at the start of the year.

| Memory | Raised by | Half gone after |
|---|---|---:|
| Weariness | A battle lost or a rising to put down (+0.18), one of its towns sacked (+0.28), land lost (+0.10), a murder at court (+0.10) | 12 years |
| Calamity | Deaths from plague, disaster or famine: three times the share of people lost at once | 12 years |
| Triumph | A battle won (+0.15), a town sacked (+0.12), land taken (+0.20) | 12 years |
| Grievance | Land lost (+0.30), a murder at court (+0.20). Taking land removes 0.25, and a revolt lets some of it out | 25 years |

Weariness and grievance are separate because they pull opposite ways: a beaten realm avoids the next war, and a
humiliated one looks for it. A town's memories feed revolt, but they do not change how the realm is governed.

## The values a realm is governed by

`crown` runs first, once a year, and settles the values that most decisions of that year are judged by. It draws nothing
at random. There are three layers:

1. **The people.** The realm's own base values, which begin as its culture's and drift over the centuries
   ([Faith and culture](faith-and-culture.md)).
2. **Whoever governs.** Everyone is born with values of their own, spread around their culture's. A ruler, or a regent
   in their place, pulls the realm part of the way toward theirs. An empty throne skips this layer.
3. **The recent past.** Weariness lowers aggression and raises trade, while grievance and triumph raise aggression.
   Triumph also raises expansionism. Calamity lowers expansionism and raises piety. Tradition and learning do not move.

How far a ruler can pull depends first on the form of government: 0.45 of the distance for a chiefdom, 0.40 for a
monarchy, 0.35 for a theocracy, 0.25 for an oligarchy, 0.20 for a republic. A traditional people resists more, and a
ruler inclined to decide alone goes further. A new ruler has half the reach of one who has held the throne for 15 years,
and a regent has 60% of a ruler's reach. Nobody moves a realm more than 0.6 of the way.

These values decide how readily a realm declares war, how many it calls up, whether it sacks a town, whether a ruler
rides out, and how eagerly it settles new land, builds walls, or supports faith and learning. Because succession runs
late in the opening season, a new ruler starts to count the following year.

## How realms see each other

`diplomacy` runs once a year. Two realms know each other once any two of their settlements are within 1,600 units
(`Diplomacy.ContactRange`; the default map is 4,096 units wide), even without a common border. Up to 450 units they are
next door and the pressure between them is full. It then falls to zero at the edge of contact.

Each year an opinion moves 6% of the way to its **natural level**, plus or minus up to 0.03 of chance. The natural level
is a sum:

| Term | Effect |
|---|---:|
| Same culture | +0.40 |
| A living marriage between the two ruling houses | +0.30, and +0.20 more if it is the ruler's own to a crowned consort |
| Trade, by how mercantile both are | up to +0.38 |
| Same faith | +0.06 to +0.16, by piety |
| Different faiths | down to -0.20, by piety |
| Each realm both see as hostile, two at most | +0.24 |
| Fighting on the same side of a war | +0.30 |
| Living close, by the holder's aggression | down to -0.73 at full pressure |

A war adds sudden changes on top, and these fade at the same 6% a year. A grudge is therefore mostly gone after a
generation unless the reasons for it are still there.

These terms read the values the culture was founded with, so neither cultural drift nor the present ruler changes them.

### Alliances

Two realms that are not at war can swear an alliance once each thinks at least 0.28 of the other. The chance is 25% a
year. The pact lapses when either opinion falls below 0.02. Alliances and truces are the only standing agreements between
realms, except for the oaths of the optional [vassals](optional-features.md).

### Truces

Peace always comes with a truce of 12 to 25 years between every pair of former enemies, and a realm that breaks away gets
one with its parent. No war can be declared between the two while it runs, whatever they think of each other.

## Why wars start

After opinions have moved, each realm considers one war a year. It must have a ruler, at least 2,000 people, and no war
under way. Its target must be in contact, not an ally, under no truce, and not already fighting. A realm is therefore
never in two wars at once.

Only the likeliest target is considered, and war is possible only below an opinion of -0.30. The chance is
0.28 × hostility × a factor from 0.3 to 1.6 for the realm's present aggression, where hostility runs from 0 at -0.30 to
1 at -1.

The cause is chosen after the decision to fight: the first in this list that fits. It names the war and, for a relic,
changes the peace.

| Order | Cause | When |
|---:|---|---|
| 1 | Revanche | The target still holds land taken from this realm in an earlier peace |
| 2 | Relic claim | Piety is at least 0.5 and the target holds a relic. One of the realm's own faith is preferred |
| 3 | Dynastic claim | A living marriage joins the two ruling houses |
| 4 | Religious war | Different faiths, piety of at least 0.5, and a state faith that is fervent (0.55 or more) and not tolerant (below 0.72) |
| 5 | Conquest | Its levy is at least 1.8 times the target's |
| 6 | Border dispute | Nothing else fits |

A seventh cause, refused tribute, exists only with the optional vassals.

Allies are then called. Each ally of the defender answers with a chance of 80%, and each ally of the attacker with 30%.
An ally stays out if it is already fighting or is also allied to the other side.

## How a war is fought

`war` runs at the start of all four seasons, but an army takes the field only in an open one, of at least 2 °C, worked
out from the region's mean temperature and its latitude (`Seasons.Campaigning`), so high latitudes can lose the winter
or more. With [`local-seasons`](optional-features.md#local-seasons) the length of the real seasons decides, and the rains
close the tropics. A war reads the ground of the defender's capital; a siege reads its own.

In each open season a war has an 18% chance of an engagement, about one year in two if all four seasons are open. The
attacker presses until it is clearly behind (a score of -1), and then the defender takes the offensive. The army goes to
one of the three nearest regions the enemy holds, more likely one with a large town.

A levy is 2.8% to 5.6% of the people, by aggression, and between 55% and 100% of the whole coalition's levy reaches the
field. It is a number for the day: nobody leaves the fields, and only the dead are taken from the population.

The ruler may lead in person, likeliest in a chiefdom and least in a republic, but never as a minor. Otherwise the
marshal, the senior officer or an adult relative is sent, and sometimes nobody. A commander adds 8% to an army's
strength, and up to 16% for the highest rank. Ranks are described in [People and their lives](people.md).

Each side's chance of winning is its share of the total strength, after the defender's has been multiplied by:

- 1.15 for knowing the ground;
- up to 1.25 for high ground, with a little more for a river or a marsh;
- 1.5 for walls, in a siege only.

The loser loses 18% to 32% of the size of the smaller army, and the winner 6% to 15%. The dead are shared among the towns
of the whole coalition by size, though no battle takes more than a fifth of one town.

### Sieges

An attack on a walled place, or on any place of town size, is a siege. The day of its decision is fixed when it begins:
45 to 120 days ahead, and 30 more behind walls. Three things can end it:

- its day comes, and it is **carried** (the attacker wins) or **relieved** (the defender wins);
- a relief army comes first, which has an 18% chance at the start of each later season and the same two results;
- it is **lifted**, because the season closed, peace came, or one side was gone.

A place that is carried is **occupied** by a garrison. It still belongs to its realm, but rises more easily. The
occupation ends when the owner retakes it, when its people throw the garrison out, or at the peace.

### Sacks

With [`nomads`](optional-features.md#nomads) only the people present at the home of a moving community count here. An army that comes in summer finds most of them gone.

A victorious attacker may sack a place of at least 250 people, at most once in a war. The chance is 30% to 65%, by
aggression. A sack kills or drives off 20% to 45% of the people and pulls down the walls. Treasures may be carried off,
copies of books burn, and a bad sack can end a learned craft there ([Works, books and knowledge](works-and-knowledge.md),
[Trade, roads and crafts](trade-and-crafts.md)).

### The people the chronicle knows

Named soldiers of both main realms may be present. The chance is 45%, changed by rank, health, recent fear or
desertion, and distance: a soldier 90 days' travel away is half as likely to come as one who lives there. Everyone who
took part may be killed, wounded, shaken or made famous, and fame leads to promotion.

By default the distance follows the trade routes, and a straight line where no route leads. With `--real-ways`
(`WorldConfig.RealWays`) both follow the way the ground offers. This changes which named people arrive and how long
their march takes, but not the size of an army, the odds of a battle, or which realms are in contact.

## How a war ends

Every engagement moves the war's **score**: 0.5, plus the winner's margin in losses, plus 0.5 for a siege carried. A
score of 1.8 either way is decisive, which takes about two sieges or three field battles.

Peace is considered once a year, in the last season, from the second year of the war. The chance grows by 3.5 points
for each year beyond the second, and by 45 points once the score is decisive. No war outlasts 40 years.

If one side has won, each losing realm cedes one region, one more for every 1.6 of score beyond 1.8, and three at most.
Ground that was fought over goes first, to the nearest of the winners, with its towns and their people. An attacker who
won a war over a relic takes the relic and no land. If nobody won, no land moves.

Garrisons go home from every town the treaty did not grant. The loser's opinion of the winner falls by 0.55 and the
winner's by 0.20; in a stalemate both fall by 0.25. This and the lost land are why so many wars are wars of revanche.

With the optional vassals, a beaten realm may swear itself to the victor instead of ceding land, and companies of
soldiers left idle by long wars can be hired or turn to robbery. See [Optional features](optional-features.md).

## Unrest

`unrest` runs once a year, after `war`. It gives every town a **pressure** from 0 to 1:

| Source | Effect |
|---|---:|
| The town's own grievance, weariness, calamity | 0.70, 0.35 and 0.30 of each |
| A foreign garrison | +0.45 |
| A faith other than the state's | +0.20 |
| Distance from the capital, full at 2,600 units | up to +0.20 |
| Dear grain, only with the feature `markets` | up to +0.10 |
| Being the capital, or having walls, unless occupied | -0.20, -0.10 |

**Brigandage** grows with pressure. Each year a town has a chance of 0.6 × pressure that its roads grow more dangerous.
The danger reduces the worth of the trade routes that touch the town, adds risk to journeys, and fades by a fifth a
year. The chronicle notes it only when a quiet country turns bad.

A town of at least 120 people with a pressure above 0.45 may **rise**, with a chance of 0.8 × the excess. The rebels are
set against 16% of the realm's people, fewer if the realm is weary or the town is far away. What they gain by winning
depends on where it happens:

| The rising | If it wins |
|---|---|
| In an occupied town, against the garrison | The garrison leaves, and the town is its owner's again |
| In the capital | The ruler is deposed, and succession names another the same year |
| Elsewhere, with another realm within 2,200 units | The region joins that realm. One at war with the ruler is preferred |
| Elsewhere, with nobody in reach | The town becomes a new realm |

A crushed rising costs lives and lets out part of the grievance, so the same town does not rise every year.

The governor of a town other than the capital may instead march on the crown (**usurpation**). This needs a town
pressure of at least 0.32 and a realm that is itself discontented (0.22 or more on the same scale), and is likelier when
the governor is ambitious and near the capital. A governor who wins takes the throne, and the old ruler dies, abdicates
or is deposed. From far away, the march may end in a new realm instead. A governor who loses is executed or dismissed.

A realm born of **secession** keeps the parent's culture, values and, unless the town had its own, faith. It gets a new
name and a truce of 12 to 25 years with its parent. Its first ruler is the town's governor, or else another adult who
lives there, or else someone new to the record.

Personal plots against a ruler belong to [People and their lives](people.md). The hidden groups of `plots` are an
[optional feature](optional-features.md).

## Succession

`succession` runs once a year, after deaths, and fills any empty throne the same year. A ruler killed in a later season
leaves the throne empty until the next year, and a realm without a ruler declares no war.

The law comes from the culture and never changes:

| Government | Law | Term |
|---|---|---|
| Chiefdom | **Seniority**: the eldest living member of the house | Life |
| Monarchy, tradition above 0.66 | **Agnatic**: men of the male line only | Life |
| Monarchy, tradition above 0.33 | **Male preference**: sons first, but a daughter before an uncle | Life |
| Monarchy, otherwise | **Absolute**: the eldest child | Life |
| Theocracy | **Elective** | Life |
| Oligarchy | **Elective** | 15 years |
| Republic | **Elective** | 8 years |

A [pack](../guide/peoples.md) can give a people another law or term, including **Adoptive**, which no government implies.

The search for an heir starts from the last ruler of the house. It goes through their descendants, the eldest line first,
then climbs to the parent and down again. A daughter's children can inherit under every law but the agnatic, and so a
crown can pass to another house. Nobody holds two thrones.

An election is held among up to four adults, one from each house. The strongest claim weighs most (0.45, then 0.27, 0.17
and 0.11), and each weight is then multiplied by 0.5 to 1.6, by how close the person is to what the realm wants after its
recent past. Houses that rule elsewhere and former rulers are passed over when there is anyone else.

When there is a second claimant, the chance of a disputed succession is 6% to 34%, by the culture's aggression. The
first claimant wins about seven times in ten. The loser is executed in 35% of cases, and otherwise keeps a grievance,
which can grow into a personal quarrel. A dispute divides the court but never starts a civil war.

Under the adoptive law, a ruler aged 30 or more may adopt an heir. The chance rises from 3% a year to 20% at 60. An heir
adopted in time halves the usual chance of a dispute; without one the succession is always disputed.

A ruler under 16 has a **regent**: a parent, else the crowned consort of the realm, else the eldest eligible relative.

Without an heir, the crown passes to the last ruler's widowed consort if they have a house, else to a member of another
house living in the realm, else to the founder of a new house. A **dynasty** that loses a throne lives on until its last
member dies. The nearest heirs of a house out of power still marry and have children, and it may come back.

## Names, and how realms end

A realm is named after its people, in the language of its culture or with the people's own name from a pack, and the name
never changes. The map writes it on the largest connected part of the realm's land.

A realm ends when it has no inhabited settlement left, because:

- its last towns are ceded in a peace;
- its last town empties, through famine, plague or decline;
- a secession takes the last of its land, which is rare, since a rising in the capital changes the ruler instead;
- with the optional vassals, its overlord takes it in.

Its land then belongs to nobody, and neighbours may settle it. Its people, house and past stay in the record. Losing the
capital alone does not end a realm: the seat moves to its largest remaining town.

## What a thousand years look like

Five worlds of version 0.13.0, seeds 2, 7, 11, 42 and 99, with 8 starting realms, `--raster 64` and no optional feature.
They are examples, not targets.

| | All five worlds |
|---|---|
| Wars | 350, from 46 to 108 a world. The median lasted 5 to 7 years, and the longest 17 |
| Causes | Revanche 109, religious war 63, relic 50, conquest 47, dynastic claim 43, border dispute 38 |
| Outcomes | Stalemate 168, defender 90, attacker 89, unfinished 3 |
| Engagements | 1,479, of which 780 sieges: 383 relieved, 286 carried, 111 lifted |
| Risings | 912, of which 706 crushed, 65 usurpations and 3 secessions |
| Realms ended | 12, of which 11 by war |

## Settings

There is no switch for war, revolt or succession. These settings change them:

| Setting | Effect |
|---|---|
| `--civs`, `--size` | More realms on less land meet sooner and quarrel more |
| `--east-west-periodic` | Distances and contact cross the east and west edges |
| `--real-ways` | The marches of named people, as described above |
| `--with vassals`, `--with plots`, `--with markets` | Oaths, tribute and hired companies; hidden groups; prices that feed unrest. All off by default |
| `--peoples` | A pack sets values, government and law, and can write rulers, wars, truces and prohibitions |

With a pack, a written war starts and ends on its dates, but who wins is still simulated. See
[Contacts, tensions and wars](../guide/peoples.md#contacts-tensions-and-wars). All settings are in
[Configuration](../reference/configuration.md).

## What is recorded, and where to see it

| Subject | Event kinds |
|---|---|
| Realms | `CivilizationFounded`, `CivilizationFell`, `CapitalMoved`, `RegionCeded`, `RegionReleased` |
| Relations | `AllianceFormed`, `AllianceBroken` |
| War | `WarDeclared`, `WarJoined`, `BattleFought`, `SiegeBegan`, `SiegeLifted`, `SettlementSacked`, `SettlementOccupied`, `SettlementRestored`, `WarEnded` |
| Unrest | `BrigandageWorsened`, `RevoltBroke`, `RevoltCrushed`, `RevoltPrevailed`, `RevoltSeceded`, `RevoltUsurped` |
| Thrones | `RulerCrowned`, `RulerDeposed`, `RulerAbdicated`, `RulerTermEnded`, `RegencyBegan`, `RegencyEnded`, `SuccessionDisputed`, `HeirAdopted` |
| Houses | `DynastyFounded`, `DynastyEnded`, `DynastyAscended` |

In the [viewer](../guide/viewer.md), the page of a realm shows its rulers, **Standing with its neighbours**, its wars,
**The values it is governed by** and **What it has lately been through**, with both followed year by year. The Wars page
has **Who fought whom**, and every war and battle has its own page. Opinions are shown for the last year only.

## Limits of the model

- Opinions, disputes and what an electorate wants start from the culture's founding values, not the drifted ones.
- An allied realm lends its levy and shares the dead, but each battle is recorded between two realms only. In the five
  worlds above these were always the two that began the war.
- Armies need no food or pay. A realm at war loses no harvest by calling up its people, except with [`hard-seasons`](optional-features.md#hard-seasons).
- There is no fighting at sea, and water does not stop an army: it goes to the nearest enemy land, across the sea or not.
- The danger on the roads is not in the export as a number. Only its outbreaks are.

## In the code

| Subject | Source |
|---|---|
| Governing values | `src/HistoryEngine/Systems/CrownSystem.cs`, `src/HistoryEngine/Entities/Culture.cs` (`ShiftedBy`) |
| Memories | `src/HistoryEngine/Entities/RealmFortunes.cs` |
| Personal values | `src/HistoryEngine/Entities/Disposition.cs` |
| Opinions, alliances, causes of war | `src/HistoryEngine/Systems/DiplomacySystem.cs` |
| Contact, levies, truces, lost land | `src/HistoryEngine/World/Diplomacy.cs` |
| Campaign rhythm and peace | `src/HistoryEngine/Systems/WarSystem.cs` |
| Open seasons | `src/HistoryEngine/World/Seasons.cs` |
| Battles, sieges, sacks, treaties | `src/HistoryEngine/World/Warfare.cs` |
| Named people at war | `src/HistoryEngine/World/Campaigns.cs`, `src/HistoryEngine/World/Ranks.cs` |
| Marching distance | `src/HistoryEngine/World/Itineraries.cs`, `src/HistoryEngine/World/Wayfinder.cs` |
| Unrest | `src/HistoryEngine/Systems/UnrestSystem.cs` |
| Thrones, disputes, regencies | `src/HistoryEngine/Systems/SuccessionSystem.cs` |
| Line of succession, elections | `src/HistoryEngine/World/Succession.cs`, `src/HistoryEngine/Entities/SuccessionLaw.cs` |
| Adoption, houses | `src/HistoryEngine/World/Adoption.cs`, `src/HistoryEngine/World/Houses.cs` |
| Land changing hands, secession, the end of a realm | `src/HistoryEngine/World/Realms.cs` |
| Vassals and companies (optional) | `src/HistoryEngine/World/Vassalage.cs`, `src/HistoryEngine/World/Companies.cs` |
