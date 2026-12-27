# Plague, disaster and hardship

Plagues and disasters strike a settlement without anybody choosing them. The `plague` and `disaster` systems decide
when, and `hardship` works out what they did to the people the history names. Famine begins with the harvest, so its
causes are in [People and towns](settlements.md), but its effect on named people is here. Sieges and sacks belong to
[Realms and war](realms-and-war.md).

## Plague

Once a year the `plague` system asks whether a new plague begins. A running plague then moves on its own dates, kept on
the docket, the engine's list of things due on a given day.

### How one begins

Only a settlement of 900 people or more can start a plague. Each adds to the world's risk by its **exposure**:

- its size: 1 at 900 people, rising to 2.5 at about 5,600 and above;
- the traffic on its trade routes: up to 60% more;
- its trade: 15% more for a trading town, 10% for a place of pilgrimage, 5% for a fishing town.

The yearly chance grows with the total and levels off below 14%. A total exposure of 15 gives about 2.3% a year, 50
about 5.5%. A world of hamlets therefore has no plagues, while a crowded, connected one has several in a century. The
origin is drawn from the same towns with the same weights. No more than three plagues run at once.

Each gets a name ("the Speckled Death"), a **lethality** of 0.07 to 0.21 and a **virulence** of 0.12 to 0.40.

### How it moves

A plague takes a step every 84 to 109 days, sooner the more virulent it is. In each step:

1. **It kills** in every infected settlement. Over a year the toll is about its lethality, 7% to 21% of the
   people, times a random 0.6 to 1.35.
2. **It spreads.** Each infected settlement may send it to any other that is within 950 units or joined to it by a trade
   route, at any distance.
3. **It leaves.** Each infected settlement has an even chance per year of being free of it, so it stays about two years on
   average.
4. **It reaches the court.** See [below](#who-it-kills).

The chance of spreading grows with virulence, closeness, the traffic of the route, and the size of the target. A trading
town is 45% more exposed, a place of pilgrimage 25%, a fishing town 15%. The chance falls with every place already
reached or about to be: at ten, it is a quarter of the full chance. This stands for closed gates and wary travellers,
and keeps most plagues to a district.

The sickness travels 22 units a day after a start of 6 days, so it needs about seven weeks for 950 units and never more
than 300 days. It arrives on its own date. If the town was abandoned meanwhile, or has caught it another way, nothing
happens.

The plague ends when no settlement has it and none is about to catch it. A town that got rid of it can catch it again
from a neighbour, so one plague can circle a district for years.

Only distance and trade routes carry plague. Armies, sieges and the journeys of named people do not spread it, though
war matters indirectly, by closing or opening routes.

### Who it kills

The population falls in infected settlements. Separately, **every named person of a realm that has the plague in any of
its settlements** runs a yearly risk of 1.5% to 4.6%, depending on lethality, wherever they live and whatever their age.
A plague can empty a throne early this way.

### Healers and remedies

A town able to keep an apothecary records that its apothecaries attended the sick (`PlagueAttended`), and names the
senior one if there is one. The toll is taken first, so this changes nobody's fate.

With `nature` on, a world also lists the remedies its peoples take for fever, wounds, coughs, the stomach and beasts, some
useful, some harmful. They are for reading only and alter no death. See [Optional features](optional-features.md).

The named sicknesses in ordinary obituaries ("the marsh ague", "the whooping cough") are not plagues either. Age decides
those deaths; the name is chosen afterwards from the person's age and town (`Ailments`).

The events are `PlagueBegan`, `PlagueSpread` and `PlagueEnded`, which gives the total dead and how many times it reached
a settlement, returns included.

## Disaster

The `disaster` system runs once a year. Each region has one characteristic danger, the one its ground scores highest
for. A settlement there only ever suffers that kind, so the same trouble returns over the centuries. The yearly chance
is 0.75% times the region's hazard.

| Disaster | Needs | Worse with | Highest yearly chance | People lost |
|---|---|---|---:|---:|
| Eruption | geologic activity of 0.72, mean height of 700 | more activity | 0.68% | 14–42% |
| Earthquake | geologic activity of 0.4 | more activity | 0.60% | 5–20% |
| Flood | a river | rain | 0.64% | 4–16% |
| Storm | a coast | rain | 0.49% | 2–11% |
| Wildfire | forest, taiga, savanna, grassland or steppe | drought and warmth | 0.56% | 5–18% |
| Killing winter | a mean temperature under 6 °C | cold, down to −2 °C | 0.41% | 3–14% |

Because only the strongest danger counts, eruptions are rare: they outscore earthquakes only where activity is above
about 0.95. A river in wet country floods, while in hot, dry country with grass or trees fire is the greater danger.

The loss is drawn at random within the range. Besides the dead:

- **Walls** fall half the time in an earthquake or eruption. The event does not mention it.
- **Treasures and books.** In a wildfire or eruption there is a 35% chance that one artifact is destroyed and that the
  fire reaches the books. Each copy then has a 60% chance to survive. A town's library or university stands or falls as
  one instead: it has a 60% chance to keep everything, and otherwise it is destroyed and part of its works with it.
- **Named residents** each risk death at 22% of the disaster's severity, so about 2% in a disaster that takes a tenth of
  the town. Only people who live there are at risk.

A disaster in a hamlet that costs fewer than 8 people and no named life is not recorded.

Disasters do not follow the year's weather: a flood does not need a wet year, nor a wildfire a failed harvest.

Three [optional features](optional-features.md) add to this. With `climate` on, a great eruption can dim the sun for
years. With `fires` on, towns can also burn and sicken from their water, in a system of its own. With `herds` on, beasts
have their own sickness, which does travel with armies. All are off by default.

The event is `DisasterStruck`, with the kind, the loss and the named dead.

## Hardship

During the year famine, plague, disaster and sack each leave a note: which settlement, and what share of its people it
cost. The `hardship` system runs in the closing season, when the engine knows who was really at home, and works out what
the year did to the named people there. Someone still away on a journey or a campaign is spared.

An episode that cost less than 4% of the settlement leaves no mark. For a plague the engine uses its lethality if that
is higher than the first toll, so a plague always counts. Above 4%:

| Episode | What `hardship` decides | Who decides the deaths |
|---|---|---|
| Famine | who dies, who remembers it | `hardship` |
| Plague | who remembers it | `plague` |
| Disaster | who is hurt, who remembers it | `disaster` |
| Sack | who is hurt, who remembers it | `war` |

- **Death by famine:** 26% of the share lost, × 1.7 for a child under 15, × 1.5 from the age of 60, × 0.8 for others,
  and never above 14%. A famine that took a tenth of a village kills about one in fifty of its named adults and one in
  twenty-three children.
- **Injury:** 38% of the share lost in a sack, 30% in a disaster, a little more for the young and the old, and never
  above 22%.
- **Memory:** those who came through unhurt remember it with a chance of 18% plus 1.6 times the share lost, up to 80%.

Injuries and memories go on to shape a life. See [People and their lives](people.md).

A sack settled after the year has closed is worked out at once, so its consequences keep the right date.

## What a calamity leaves behind

- **Decline.** One blow rarely ends a town. Several can hold it under half its peak long enough for it to be
  abandoned. See [People and towns](settlements.md).
- **Politics.** Losses to famine, to disaster and to a plague when it breaks out or arrives weigh on the town and its realm
  as calamity. A realm in calamity expands less and grows more pious. See [Realms and war](realms-and-war.md).

## What changes all this

None of the numbers above can be set directly. The world's terrain decides which disasters are possible, and its size
and trade how often plague comes. A people with a [history of its own](../guide/peoples.md#a-history-of-your-own) can be
given a `Plague` or a `Famine` on a chosen date. A written plague starts in the people's largest town, whatever its
size, and then behaves like any other.

## In the viewer

**Plagues** and **Disasters** have their own lists. A plague's row gives its origin, how far it reached and its dead.
The list of disasters names the dead, the injured and those who remembered. A settlement's famines, plagues and
disasters are told in the chronicle on its page.

## In the code

| Subject | File |
|---|---|
| Start, spread, deaths and end of a plague | `src/HistoryEngine/Systems/PlagueSystem.cs` |
| State of a running plague | `src/HistoryEngine/World/Outbreak.cs` |
| Dates of coming steps | `src/HistoryEngine/World/Docket.cs` |
| Attendance by apothecaries | `src/HistoryEngine/World/Apothecaries.cs` |
| Remedies (`nature`) | `src/HistoryEngine/World/Remedies.cs` |
| Names of ordinary illnesses | `src/HistoryEngine/World/Ailments.cs` |
| Disasters | `src/HistoryEngine/Systems/DisasterSystem.cs` |
| The closing pass | `src/HistoryEngine/Systems/HardshipSystem.cs` |
| Death, injury and memory | `src/HistoryEngine/World/Hardships.cs` |
