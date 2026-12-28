# People and their lives

Most people in a world are only a number in a town's population. A few are followed by name: they are born, take up a
trade, marry, quarrel, travel and die, and the viewer turns the record of all this into a biography.

Seven systems follow them once a year, in this order: `travel`, `figure-incidents`, `figure-lifecycle`, `houses`,
`offices`, `ranks` and `grades`. Two others run in between: `hardship` after `travel` (in the last season), and
`succession` between `figure-lifecycle` and `houses`. Because of this order, a death leaves an empty seat the same year,
marriages are made after the throne is settled, and promotions follow the year's battles.

Who inherits a throne is on [Realms and war](realms-and-war.md), books and careers in letters are on
[Works, books and knowledge](works-and-knowledge.md), and what a town can make is on
[Trade, roads and crafts](trade-and-crafts.md).

## Who becomes a recorded figure

A named person is a **figure**. Everybody else is part of `Settlement.Population`. Figures are never deleted: the dead
stay in the record, because later events still refer to them. A person enters the record in one of these ways.

| Way in | When | How they arrive |
|---|---|---|
| Founding a ruling house | A realm begins, or a throne has nobody left to take it | An adult, usually 20 to 34, at court |
| Birth | A followed couple has a child | A newborn |
| Marriage | Somebody of rank marries and no partner is found in another house | A stranger of 16 to 26, invented for the match |
| Office | A seat cannot be filled from the court or a family | An adult, raised from outside the record |
| Craft | A work needs a maker and the town has no recorded master | A grown master of the trade |
| Company | A hired company needs a captain. Only with `--with vassals` | A soldier of the realm, or a stranger if none fits |
| Your own pack | You [wrote the person](../guide/peoples.md#people-of-your-history) | As written |

The ages of those raised to office are 32 to 52 for a marshal, 38 to 62 for a high priest and 30 to 55 for a governor. A
town may hold one living craftsman raised this way for every 900 inhabitants (`Levies.PeoplePerLevy`), so a place under
900 raises none.

Someone who enters as an adult has a birth year but no birth event. Their page says when and through what career they
entered the record.

The record is biased on purpose. It follows power, its families, and the people they need, so it cannot be read as a
sample of the population: a run of 300 years holds one or two thousand figures.

### Character

Everyone gets a **disposition** at birth: eight readings from 0 to 1 that never change. Six are the values a culture
also has (aggression, expansionism, piety, tradition, mercantile and learning), each the culture's own value moved by up
to 0.5 either way. The other two are personal:

- **Centralism** is how much they want to decide things themselves. It starts from the form of government.
- **Independence** is how far they follow their own values rather than their people's. Most people have little of it.

The faith they are born into then pulls the values and centralism toward its own teaching, more strongly in the pious.
Most of the chances below lean on these readings.

## Ageing and death

`figure-lifecycle` gives everybody one chance to die each year (`AnnualMortality`).

| Age | Chance of dying that year |
|---|---:|
| 1 to 4 | 5.5% |
| 5 to 14 | 1.2% |
| 15 to 54 | 1.3% |
| 55 and over | rises from 1.2%, to about 12% at 70, 31% at 80 and 85% at 97 |

About one child in five dies before the age of five. The table in the code also has 19% for the first year of life, but
children are born later in the year than this check runs. They first meet it at the age of one.

A death here is recorded as illness before 55 and as old age from 55 on. Illnesses have names chosen by age and place,
but the name is only colour and decides nothing.

Other systems kill for their own reasons, and each death keeps its cause.

| Cause | Where it comes from |
|---|---|
| Battle, plague, disaster, famine, sack | [War](realms-and-war.md) and [calamities](calamities.md) |
| Childbirth | 2.2% of births (`ChildbedRisk`), 1.5% with [`births-and-deaths`](optional-features.md#births-and-deaths) |
| Accident | About 0.05 to 0.09% a year for adults, and fatal mishaps on land journeys |
| Lost at sea | A fatal mishap on a sea passage |
| Assassination, poisoning, duel | Plots and quarrels, below |
| Execution | A lost succession, a failed revolt, a disgrace or an accusation |

Every death goes through one method, `Houses.Die`. It closes the dead person's offices, plots, quarrels, friendships and
undertakings, and leaves grief with the spouse, parents, children and siblings. It also finds a guardian for a child left
alone, gives a byname if one is earned, and ends the house if nobody of its blood is left.

### Bynames

A byname such as "the Conqueror" is given at death, from the record. Rules are tried from the most specific to the
least, and the first that fits wins: falling in battle, a pious ruler murdered, wars all won or all lost, a crown worn
and lost young, a reign of a year or less, great age (75), a long reign (40 years), a long peace, and last a strong
temper that showed in deeds. Many rulers get none. Outside the throne, only a commander who won three fields or more and
lost none is given one. Nothing in the simulation reads a byname.

## Families

`houses` keeps family lines going. A **house** is a family with a name and a founder. Membership comes by blood, so a
consort keeps the house they were born to.

The system follows only part of each family, so that the record does not grow without limit. Living members are ranked
by nearness to the throne, or to the last holder for a house out of power.

| Who | May seek a match | May have children |
|---|---|---|
| Ruling house | The nearest nine | A couple with one of the nearest six |
| A house out of power | The nearest four | A couple with its head |
| A marshal, high priest or governor of no house | Yes, in office and for 25 years after | Yes |

From 16, an unmarried person who may seek a match has a 34% chance a year of marrying. If they have a lover who is free,
that match comes first, with a 70% chance. Otherwise a member of a house may look among the other houses, in any realm,
with a chance of 25% to 75% that grows with their culture's mercantile value. If that gives nobody, a partner is invented
at home. Close kin never marry: siblings, half-siblings, parents and grandparents are barred. So are clergy whose faith
asks for celibacy.

People outside the ranking marry only for love: two acknowledged lovers who are both free are wed.

One of the two moves, and takes the other's realm. A ruler or an office-holder stays, and otherwise the partner nearer a
throne does. A marriage into a ruling house also counts in [diplomacy](realms-and-war.md).

A followed couple has a 26% chance of a child each year. It is lower before 20, falls after 32, and ends after 44. The
child takes the father's house, or the mother's if the father has none. Births are single, and there are none outside
marriage.

A child whose parents are dead, or live in another realm, gets a **guardian**: a relative first, then somebody tied to a
parent, then an officer or a priest. At 16 the guardianship ends. One in three then finds a **mentor**, at least eight
years older, who lives in the same town or shares an institution with them. Both leave a bond and a memory.

## A working life

At 16 a figure takes one of six careers: arms, clergy, a craft, trade, the court or letters. The draw is weighted
(`Occupations.Weights`) by:

- the values of their people, mixed with their own in proportion to their independence;
- the careers of their parents, more for those who follow than for those who go their own way;
- their mentor's field;
- a siege lived through in childhood, which sends the bold to arms and the others to a craft;
- birth in a house, which leans toward the court.

A married person cannot enter a celibate priesthood, and nobody becomes clergy of a faith without priests.

An office puts its holder in the matching career while it lasts: a marshal is in arms, a governor is an official. When
they lay it down alive, they go back to what they did before.

### Offices

`offices` fills the seats below the throne. An empty seat of marshal, high priest or governor has a 35% chance a year of
being filled (`FillChance`).

| Seat | One for each | What it changes |
|---|---|---|
| Marshal | Realm | Commands the army first. Weariness of war can cost them the post |
| High priest | Realm whose faith names one | Can judge quarrels when the ruler cannot. Joins that faith on taking office |
| Governor | Town or larger place that is not the capital | Moves there, with the household, and shares the town's fate |
| Guild master | Craft in a town | Elected by the masters of the craft, 22% a year when vacant |
| Consort | Monarchy, chiefdom or theocracy | The ruler's spouse, recognised at the wedding. May be regent for a child ruler, after the child's parents |

A marshal, a high priest and a governor are found by one of three routes.

1. **By mandate.** The ruler or regent names a courtier. It is likelier with a centralising ruler, in wartime, near the
   capital, and in a town recently founded or taken. Tradition makes it less likely. Marshals are usually named this way
   and priests seldom.
2. **By custom.** The eldest available child of the last holder keeps the seat. The chance is 15% to 70% with the
   people's tradition, and less under a centralising ruler. It works for 25 years after the last holder, and not after a
   disgrace.
3. **By the body itself.** Nobody was found, so a town council or a clergy raises somebody new.

A court choosing a marshal counts renown in battle and army rank. For the other seats it picks among those who may
serve. An appointment by the crown ends with the reign of whoever made it, and a town that becomes the capital loses its
governor.

A marshal of a realm worn out by war, or a governor whose town has been in decline for more than ten years, has a 2.5% to
7.5% chance a year of being stripped of office. For five years after such a **disgrace** the court may execute them, at
1.2% to 5.7% a year depending on how aggressive the realm is.

The runner-up for a post, or the heir of the family that held it, may resent being passed over. That is one of the main
sources of quarrels.

### Army ranks

`ranks` runs a ladder of five rungs for everyone in arms. A realm's government, or your pack, decides what each is
called.

| Rung | Years needed on the rung below | Renown needed | Places in the realm |
|---|---:|---:|---|
| Recruit | on taking to arms | 0 | no limit |
| Soldier | 3 | 0 | no limit |
| File leader | 5 | 0 | half the recorded soldiers |
| Captain | 6 | 1 | a quarter |
| Commander | 8 | 2 | one |

Places are filled from the top down and offered to the most renowned first. Someone who qualifies still has only a
chance: 25% a year, more with renown, less for the higher rungs and for the maimed. Renown comes from battles, so a
realm at peace has old file leaders and few captains. A new marshal becomes commander at once.

In the field, higher ranks are likelier to be called to a battle and give a larger bonus when they lead. When a realm has
no marshal fit to lead, its senior officer from file leader up can take command.

### Craft grades

`grades` does the same for the trades, with three stages.

- **Apprentice**, on taking a craft.
- **Journeyman**, after seven years, at 45% a year.
- **Master**, after six more years, if the company has room: it takes about one recorded master for each three workshops
  the town would hold in that trade, and at least one. A journeyman with a place open has a 1.6% chance a year of being
  allowed to begin a **masterpiece**, longest-serving first. It takes one to three years of work, and the company
  refuses 6% of them.

Many journeymen never become masters, which is intended. Only masters are named on works and can lead a guild, but a
journeyman who moves can bring a learned craft to a new town just as a master can.

## Ties, memories and feelings

A **bond** is one person's side of a relationship, and the two sides can differ. It holds roles, such as kin, spouse,
patron, mentor, companion, friend, lover, rival or betrayer, and five readings: affection, trust, obligation, fear and
grievance. Roles are only added, so rivals who make peace were still rivals. A bond keeps how it stood at the end of each
earlier year that changed it, which is what the viewer shows when you go back in time.

Bonds come from events: a wedding, a birth, an appointment, a battle fought side by side, a death. A battle makes at
most eight new companions for one person.

A **memory** is an experience somebody still carries. Its strength fades by 0.0125 a year unless something renews it, and
under 0.18 it no longer counts. A person keeps twelve at most, and the weakest gives way. The active ones add up to five
**feelings**, grief, fear, anger, pride and loyalty, tempered by character. Anger feeds quarrels and plots, fear can make
a plotter confess, and grief can send somebody on pilgrimage.

### Friendship and love

Two adults of the same town may become acquainted. The yearly chance is 0.6% to about 6% and depends on what they share,
how alike they are, and how far apart in age and standing. The tie can then climb: acquaintance, kindness, confidence,
friendship and, for an unmarried man and woman who are free to marry, love. Acquaintance leaves no event, but each later
step does. A person has at most three open ties of this kind.

Such a tie ends when one of them dies, when a border comes between them, after twelve years without contact, by
marriage, or by betrayal. Only somebody with a real grievance, an open quarrel or a plot against the other can turn on
them. A spouse can too.

### Quarrels

A quarrel starts from a wrong: a lost office, a lost succession, a post given to another, a murdered relative, an
accusation, or a disputed claim about the sky. Both must be adults of the same realm. A person has one quarrel at a
time, and waits eight years before another.

It climbs from grudge to insult, accusation and challenge. Grievance, anger and an aggressive people push it up. Piety,
tradition, a judge above both of them, and a powerful opponent hold it down. It may end in peace, in a judgment, or cold
after twelve years. A challenge can end in a duel, if the realm allows the meeting. The loser is wounded, or killed in
8% to 50% of duels.

### Plots against a ruler

Each realm has at most one of these at a time, always against an adult ruler. The leader needs a cause: a lost
succession, a lost office, a murdered relative, or a quarrel with the ruler that never got its answer. Among those with
a cause, the one with the strongest motive and the best access may begin, at 6% to 24% a year. The aim is to kill, or
for a claimant often to depose.

Each year the leader may recruit, up to three others, from those who owe them, trust them, share the grievance or
have a claim. One may be used without knowing it. Every accomplice makes the plot stronger and harder to hide: the court
may find it, or a frightened member may give it up. If it survives and gains enough ground, it is attempted, with a
chance of success from 8% to 85%.

- **Killed**: the throne is empty, the family may turn on the leader, and the realm remembers a murder at court.
- **Deposed**: the leader takes the throne if they belong to a house and rule nowhere else.
- **Found or failed**: those who knew are accused, except one who gave it away.
- **Abandoned**: somebody died, the ruler left the throne, the anger cooled, or ten years passed without progress.

For five years, a court may execute the accused, at 4% to 14% a year. The same mark is left by the accusation step of an
ordinary quarrel. The chronicle says which it was: "for the death of" somebody who was murdered, "for plotting against"
the target of a plot that was found out or failed, or "on the accusation of" the other side of a quarrel.

These plots always exist. The hidden groups of `--with plots` are another thing: see
[Optional features](optional-features.md).

### Wounds

A wound comes from a battle, a duel or a calamity. About 62% are minor, 28% serious and 10% grievous, with one, two and
three years to recover. During that time a person does not travel or serve. A quarter of grievous wounds never heal
fully, and leave somebody at about two thirds of their fitness for war.

## Undertakings

An **undertaking** is a goal that takes more than one step. A person has one at a time and rests a year between two.

| Undertaking | How it starts | What completes it |
|---|---|---|
| Trade venture | A merchant's first journey to a town | Three journeys, within eight years |
| Mission | A priest's first journey | Two journeys, within six years |
| Embassy | A courtier's visit to an ally | Two visits, within six years |
| Pilgrimage | A journey, or a vow after a death in the family | One journey, within six years |
| Revenge | A lost battle, for those with aggression of 0.42 or more | The next battle against that enemy, within twelve years: a win succeeds, a loss ends it |
| Masterpiece | See craft grades | Admission by the company |
| Commission, book, house of letters, quest | See [Works, books and knowledge](works-and-knowledge.md) | |

It fails when time runs out, the way is closed or the traveller is lost. Death or the loss of the office it depended on
ends it as abandoned. Most ordinary journeys leave one line in the chronicle, and only the first and last of a venture
say so.

## Travel

`travel` asks every healthy adult who is not already on the road whether they set out this year. An undertaking under
way comes first. Otherwise these are tried in order, and the first that succeeds is the year's journey.

| Journey | Who | Yearly chance | Basic danger |
|---|---|---:|---:|
| Trade | Merchants with a trade route from home | 28 to 50% | 1.6% |
| Voyage | Sailors with a sailed route | 65% | 1.2% |
| Wandering | Journeymen, to a town where their craft can be worked | 5 to 10% | 2.2% |
| Mission | Clergy, to towns of their faith | 10 to 22% | 2.6% |
| Pilgrimage | Piety of 0.42 or more, to a holy place of their faith | 6 to 11% | 3.0% |
| Visit | Court and officials, to an ally's capital | 6 to 10% | 1.0% |

Campaign marches, master masons called to a site and searches for lost things are journeys too, started by other parts of
the model.

### The way there

`Itineraries` searches the open trade routes for the way that takes the fewest days, changing route in towns. If no
chain of routes leads there, the traveller goes straight across country. A traveller covers 12 units a day
(`UnitsPerTravelDay`), 1.7 times that along a coast, 1.25 times on a river, and 1.25 times on a paved road.

By default a route without a road has the length of the straight line between its towns. With `--real-ways`
(`RealWays`), `Wayfinder` measures a way over the ground: along valleys and passes, round marsh and ice, or along the
coast. Journeys then take longer and may choose another route, and a roundabout way is more dangerous. This changes the
history. See [Real ways](../guide/cli.md#real-ways).

`--with travel` is different: it adds inns, meetings and halts for the reader and changes nothing.

### What can go wrong

The basic danger grows with lawlessness at either end (up to 7.5 points, on land), distance (up to 3 points) and war
with the destination or its occupation (4.5 points). A track lowers the total by a fifth and a paved road by more than a
third, while a long detour through hard country raises it by up to 40%. It never passes 30%.

A mishap kills 28% of its victims on land and 55% at sea, and 20 points more from the age of 55. Survivors on land may
be robbed of a treasure they carry.

### Moving house

A traveller may stay where they went, and then becomes a subject of that realm. Wandering journeymen are the likeliest,
at 10 to 20%. Others stay in 5% of journeys at most, and nobody stays after a visit. The married, office-holders and
members of their own realm's ruling house always come home.

People also move to marry, to govern, to take a throne or a regency, to follow their household, or to leave an abandoned
town. Grown children with a trade often stay behind. Every move is kept with its year and reason.

## Options that change this

| Setting | Effect on people |
|---|---|
| `--real-ways` | Length, route and danger of journeys |
| `--peoples <pack>` | Written people, titles, marriages forbidden to a ruler. Someone who must live to a given year is spared until then |
| `--with vassals` | Captains of hired companies |
| `--with plots`, `--with heresies` | More ways to be murdered or executed |
| [`--with working-lives`](optional-features.md#working-lives) | People named on the roads and walls they led, and fortunes, debts, partners, workshops and posts |
| [`--with common-trades`](optional-features.md#common-trades) | Miners, fishers, farmers and shepherds |

There is no setting for mortality, marriage, promotion or quarrels. Changing the seed, the number of realms or the
length changes who is followed. See [Configuration](../reference/configuration.md).

## What is simulated and what is derived

A figure's page mixes facts from the simulation with readings the viewer makes of them.

| Simulated, and stored in the export | Derived for a reader |
|---|---|
| Offices, ranks, grades, careers, homes, journeys | The opening summary and "Known for" |
| Bonds, memories, wounds, quarrels, friendships, plots, undertakings | The themes of a life, such as rootedness, devotion or resistance |
| Disposition | What somebody "wanted" |
| Dated events | The sentences that tell them |

Bonds, memories and character are causes: they decide who quarrels, plots, marries for love or makes a vow. Feelings are
worked out from memories each time they are asked for.

Themes are only an interpretation, and nothing in the simulation takes a theme or a motive as a cause. A theme needs a
strong enough trait *and* evidence in the record: devotion needs piety of 0.60 and a religious office, for instance. Each
is scored, and the best are kept, one of each kind. The viewer does this again in its own code for the page
(`biographyInterpret.ts`), at whatever year you select.

A **written life** is a third thing: a book that somebody in the world wrote about a person. The engine writes it with
the same themes, but only from what was public then, so a plot nobody discovered cannot be in it. Its author can also be
wrong. A witness tells up to four turning points, a scholar with old books two, and hearsay one, and years, motives and
friends may be misremembered. See [Works, books and knowledge](works-and-knowledge.md).

## What is recorded and where to see it

| Subject | Events |
|---|---|
| Life and family | `FigureBorn`, `FigureMarried`, `FigureDied`, `EpithetEarned`, `DynastyFounded`, `DynastyEnded`, `GuardianAssigned`, `GuardianshipEnded` |
| Work | `OccupationTaken`, `OfficeGranted`, `OfficeRevoked`, `OfficePassedOver`, `RankGranted`, `CraftTaken`, `CraftAdvanced` |
| Movement | `JourneyMade`, `JourneyWaylaid`, `FigureMoved` |
| Ties | `AffinityDeepened`, `AffinityEnded`, `FriendshipBetrayed`, `SpouseBetrayed` |
| Conflict | `DisputeOpened`, `DisputeEscalated`, `DisputeSettled`, `DuelFought`, `ConspiracyExposed`, `ConspiracyAttempted`, `RulerDeposed`, `FigureWounded` |
| Goals | `UndertakingStarted`, `UndertakingCompleted`, `UndertakingFailed` |

A figure's page shows all of this for a chosen year. **Life at a glance** has position and ties, **Episode ledger** has
undertakings, relationships, quarrels and plots, and **Family**, **Campaigns** and **Travels** have the rest. Some
things leave no event and are only on that page: first meetings, a plot's beginning, and those who joined it. See
[Figure pages](../guide/viewer.md#figure-pages-and-historical-knowledge).

## Limits

- Ordinary people have no lives of their own. A town can lose a third of its people and only a few named deaths are
  recorded.
- Character does not change with age or experience; memories do that work instead.
- Marriage and courtship join a man and a woman, and there is no divorce.
- Friendship and quarrels stop at the border of a realm.
- Somebody busy with one undertaking does not begin another journey of their own.

## In the code

Paths are under `src/HistoryEngine/` unless they begin with `viewer/`.

| Subject | Source |
|---|---|
| A person and everything they carry | `Entities/Figure.cs`, `Entities/FigureLife.cs` |
| Character | `Entities/Disposition.cs` |
| Entering the record, moving, dying | `World/Houses.cs`, `World/Offices.cs` (`Notable`), `World/Levies.cs` |
| Ageing and natural death | `Systems/FigureLifecycleSystem.cs`, `World/Ailments.cs` |
| Accidents and court executions | `Systems/FigureIncidentSystem.cs` |
| Bynames | `World/Epithets.cs` |
| Marriage and birth | `Systems/HouseholdSystem.cs` |
| Guardians and mentors | `World/Upbringings.cs` |
| Careers | `World/Occupations.cs` |
| Offices and guild masters | `Systems/OfficeSystem.cs`, `World/Offices.cs`, `World/Guilds.cs` |
| Army ranks | `Systems/MilitarySystem.cs`, `World/Ranks.cs` |
| Craft grades | `Systems/CraftSystem.cs`, `World/Grades.cs`, `World/Commissions.cs` (masterpieces) |
| Bonds, memories, feelings, wounds | `World/LifeStories.cs` |
| Friendship, love, betrayal | `World/Affinities.cs` |
| Quarrels and duels | `World/Disputes.cs` |
| Plots against a ruler | `World/Conspiracies.cs` |
| Undertakings | `World/Undertakings.cs` |
| Journeys, mishaps, staying | `Systems/TravelSystem.cs`, `Entities/Journey.cs` |
| Routes and real ways | `World/Itineraries.cs`, `World/Wayfinder.cs` |
| Themes of a life | `Biography/` |
| Written lives, their motives and turning points | `World/WrittenLives.cs`, `World/LifeMotives.cs`, `World/LifeMoments.cs` |
| The figure page | `viewer/src/app/biography.ts`, `viewer/src/app/biographyInterpret.ts`, `viewer/src/app/views/FigurePage.tsx` |
