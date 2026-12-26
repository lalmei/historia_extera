# Trade, roads and crafts

This page covers what moves between towns and who makes it: how trade routes open and close, when a route earns a road,
which crafts a town can hold, and how the rarer crafts travel. It also says what mining means in an ordinary world.
Prices, coin, seams that run out and found techniques are [optional features](optional-features.md). The careers of named
craftsmen are in [People and their lives](people.md).

## Trade routes

A trade route is a lasting link between two settlements. It has a **traffic** value from 0 to 1, worked out again each
year. It does not list cargo: the model knows how strong a link is and what each end could supply, not what was in the
carts.

The system `trade-routes` runs once a year, after war and unrest. It measures every open route each year. It looks for new
ones every five years, starting with the first year.

### When a route opens

Two places can be linked when all of this holds:

- both are at least villages, and neither is full. A village can hold 1 route, a town 3, a city 5. A hamlet has none;
- they are at most 1,600 units apart in a straight line. Longer trade goes through chains of routes;
- their realms are not at war, and no [written history](../guide/peoples.md) keeps them apart;
- the strength of the link is at least 0.50.

All possible pairs are sorted by strength and the strongest are taken first until places are full. This is why maps show
hubs and spokes rather than a web.

### What makes a link strong

| Part | Most it adds | Full when |
|---|---:|---|
| Distance | 0.25 | the two are within 128 units; nothing at 1,600 |
| Size | 0.20 | both are cities. A town counts 0.65, a village 0.25 |
| What they live from | 0.14 | both are trading towns. Then crafts, mining, fishing, shrines, farming, herding |
| Mercantile culture | 0.12 | both peoples value trade highly |
| Politics | 0.10 | one realm holds both, or two realms are on good terms |
| Water | 0.09 | both have good water access |
| Difference | 0.06 | the two live from different things |
| A trading town | 0.04 | at least one end is one |
| Salt | 0.08 | one end has salt ground and the other is a fishing town that needs it. Half for any other town without salt |

The sum stops at 1. It is then cut by the **banditry** around the less safe end: a fully lawless town keeps a fifth of its
trade. Traffic recovers by itself when the country is quiet again.

Water access is the better of a sheltered sea and a river. The sea counts only when a realm at one of the two ends has a
working shipyard somewhere. With water at one end only, the term is worth about a third.

### Decline and closure

| Traffic | What happens |
|---|---|
| 0.70 or more | The route is prosperous |
| 0.36 to 0.70 | The route is active |
| Below 0.36 | The route declines, and closes after eight such years in a row |

War between the two realms closes a route at once, and so does the loss of either town. A closed route stays in the
record. The same two towns can open a new one later.

In five default worlds of 300 years (seeds 2, 7, 11, 42 and 99), 376 routes opened and 120 closed: 69 through war, 34 because
a town was abandoned, and 17 after eight weak years.

### What trade changes

- **Population.** Traffic feeds people beyond what the land bears: for each full unit of traffic, 1,000 in a
  garrison, 900 in a trading town, 700 in a craft town and 120 in a farming one, before harvest, culture and distance
  from the capital. See [People and towns](settlements.md).
- **Crafts.** Ore, charcoal, salt, wool, hides, grain and dyestuff can come from a town one route away. See
  [What a town can make](#what-a-town-can-make).
- **Knowledge.** Learned crafts and [books](works-and-knowledge.md) travel along routes.
- **Plague.** A route can carry sickness further than an ordinary jump between neighbours. See
  [Plague, disaster and hardship](calamities.md).
- **Journeys.** Travellers and armies follow the chain of routes that takes the fewest days.

With the optional `markets` feature, prices and trust in coin also change a route's strength. Without it they have no
effect.

## Land, river and sea

A route's transport is set when it opens and does not change:

| Transport | When | Pace against walking overland |
|---|---|---:|
| Coastal | both ends are on the coast | 1.70 |
| River | otherwise, both ends are on a river | 1.25 |
| Overland | every other pair | 1.00 |

Two towns on two different rivers also count as a river route. An ordinary overland day covers 12 units
(`UnitsPerTravelDay`).

## Roads

Most routes run over open country. A route by land or river earns a road when its **peak** traffic, the highest it has ever
reached, is high enough. The route must not be in decline that year.

| Grade | Peak traffic | Waiting time |
|---|---:|---|
| Track | 0.68 | none |
| Paved | 0.76 | 25 to 65 years after the track, less for a people that values trade |

Coastal routes never get a road. In the five worlds above, 125 of 302 routes by land or river got a track, and 43 of
those were paved. Seed 2 had none.

The line is the cheapest way over a grid of 64-unit cells. Broken ground costs up to ten times a flat cell for a track and
about half of that for a paved road. A pass takes away two thirds of that extra cost. An overland road avoids rivers, since a
ford costs as much as six flat cells; a paved road has bridges and minds them much less. A river route follows the water. If
no land joins the two towns, no road is built and the ground is not searched again.

**A road does not decay.** It is never downgraded or removed, even when its route closes. The map keeps showing it, fainter.
The optional `reclaim` feature describes what the wild does to dead roads, without changing the history.

What a road does:

- the traveller is charged its real length instead of the straight line, so a track that winds can take longer;
- a paved road is walked 1.25 times as fast;
- a journey is less dangerous: 0.80 of the open-country risk on a track and 0.62 on a paved road, with some of it given
  back when the road bends a lot;
- it does not change traffic, which already led to the road.

## Real ways

By default, a leg without a road is charged the straight distance, over mountains and bays alike. With `--real-ways`
(`WorldConfig.RealWays`, **Real ways** in the form for a new world), it is charged the way the ground offers. A way is not
built and has no event. A route has one from its first year.

- **By land** it keeps to valleys and passes, crosses few rivers, and goes round marsh, ice, mountains and desert when the
  detour is worth it.
- **By sea** it follows the coast and crosses at most about 64 units of open water.
- **On the high sea** it crosses up to about 320 units. One of the two towns must have held the shipwright's craft for
  forty years without losing it. If it loses the craft, ships return to the coast.
- A coastal route with no way by sea goes by land, and the reverse.
- An army with no route to follow is charged the way across country. Where water parts the two places, the straight line
  stays.

| Changes | Does not change |
|---|---|
| How long journeys and marches take | How strong a route is, or whether it opens |
| How exposed a traveller is on a winding way | How far plague jumps |
| Who can answer a call to war in time | Where realms settle |
| Whether a route counts as a sea route, and so where sailors are hired | Where roads are cut, and their length |

The right-hand column is about the rules. The outcome still differs: a changed journey or battle changes what follows, so
the same seed tells another history. Expect longer journeys. The [decision log](../dev/decision-log.md) has the measurements.

The viewer draws ways on the map of every world, with or without this option. It works them out itself, for the drawing.

## What a town can make

The model knows 21 crafts. A town can hold a craft only when its ground, its routes and its size allow it. Nothing makes
an impossible craft merely rare. *Fuel* below means charcoal from woods here or one route away. *Wealth* means a capital, a
city, or a town with two routes or more.

| Craft | Needs | Smallest place |
|---|---|---|
| Smith | ore and fuel | any |
| Armourer | ore and fuel | town |
| Goldsmith *(learned)* | wealth | town |
| Mason | building stone in the region | any |
| Carpenter | woods here or one route away | village |
| Shipwright *(learned)* | sheltered water, timber within reach, a carpenter | town |
| Sailor | a coast, and a sea route that somebody's ships sail | any |
| Weaver | wool or flax | any |
| Dyer *(learned)* | running water, dyestuff by road from farming country, a weaver | town |
| Tanner | hides, running water, woods within reach | any |
| Potter | clay and fuel | any |
| Charcoal burner | its own woods | any |
| Glassblower *(learned)* | sand, fuel, wealth | town |
| Cooper | its own woods, a carpenter, and a route or the size of a town | village |
| Wheelwright | a carpenter, a smith, and a market or a junction of three routes | village |
| Miller | grain, a carpenter, running water. A town can use a horse mill | village |
| Baker | grain, fuel, a miller | town |
| Brewer | grain, running water, fuel, a miller, a cooper | town |
| Salter | salt ground | any |
| Bookbinder *(learned)* | a temple, church, monastery or library, a tanner, wealth | town |
| Apothecary *(learned)* | a route, wealth | town |

- **Crafts lean on crafts.** Where there can be no carpenter there is no cooper, miller, wheelwright or shipwright, and so no
  baker or brewer.
- **Supplies travel one route, no further.** When the route closes, the craft can go with it.
- **Carted fuel and timber make small workshops.** A smith, potter or carpenter counts for about a third (0.35) of what it
  would beside its own woods. The same factor applies to a horse mill.
- **Salt ground** is a warm, dry coast (above 12 °C on average), or dry country with much geological activity. A coast below
  6 °C dries its fish in the wind and does not need salt.

A person who enters a guild takes one craft from those the town can hold, more often a parent's. That choice, and the
way up to mastery, belong to [People and their lives](people.md).

### When a town lacks the crafts it lives by

Some livings stand on crafts:

| The town lives from | It needs |
|---|---|
| Mining | smith, charcoal burner |
| Trade | cooper, wheelwright |
| Craftwork | weaver |
| Garrison | smith, mason |
| Fishing | salt within reach, or a cold coast |

If the place can hold none of them, it loses 40% of what its living and its trade support (`CraftShortfallPenalty`). If it
lacks half, it loses 20%. What the fields feed is not touched. The town's page lists each change under **Changes in craft
supply**.

## Learned crafts and how they spread

Six crafts must be learned from somebody who knows them: goldsmith, glassblower, shipwright, dyer, apothecary and
bookbinder. A town **holds** the knowledge or does not. To work the craft it also needs the materials and the market in the
table above.

This is settled each year at the start of the system `grades`: first the losses, then the arrivals.

| Craft | Founding capitals that start with it | Yearly chance to pass along each route |
|---|---:|---:|
| Goldsmith | 50% | 2% |
| Bookbinder | 100% | 2% |
| Shipwright | 50% | 1% |
| Apothecary | 50% | 1% |
| Dyer | 35% | 0.4% |
| Glassblower | 25% | 0.2% |

The first column counts only capitals whose own ground has the materials. Every founding capital can start with goldsmiths
or apothecaries. In a world that inherits a [prehistory](prehistory.md), a town with enough plant lore can also start with
apothecaries.

A craft reaches a new town in one of four ways:

- **Founding**: the capital had it from the start.
- **Along a route**: somebody from the town's workshops sets up at the other end. The record names the town of origin
  and no person. Each town sends at most one per craft each year.
- **With a person**: a recorded journeyman or master moves to a town that could use the craft.
- **By itself**: a harbour city can come to shipbuilding (0.2% a year), and a town with a monastery to bookbinding (1% a
  year).

A town loses a learned craft when it is abandoned, when a sack kills at least a third of its people, or after 30 years in a
row without wealth.

These gates reach far. Without a shipyard in either realm, a coast adds nothing to a route and no sailors are hired on
it. A town copies a book only when it, or a town one route
away, has working binders. See
[Works, books and knowledge](works-and-knowledge.md).

Techniques such as the windmill or the compass are a separate, optional subject: see `learning` under
[Optional features](optional-features.md). They play no part in a default world.

## The trades of a town

The chronicle names very few craftsmen. A village of 300 people had its miller and its ploughmen all the same. For every
town the engine therefore works out how many households live off the land and how, and how many shops sell what they make
or do. The table has 137 trades in fifteen families. The 21 crafts are among them, under the same rules.

- A household is five people. About one person in 18 heads a shop; in a hamlet, half as many.
- 85% of the households of a hamlet live off the land, 70% in a village, 25% in a town and 8% in a city.
- Shops are shared out by how common each trade is where the place allows it. A trade too small to be a living is left
  out, so a city has many more trades than a village.
- The list is read every ten years, and at once when a town changes its rank or its living. Counts are round numbers and
  move only when they change by a fifth.

**Nothing in the history depends on this list.** It is a description drawn from the town's size and situation. A pack
of peoples can rename, forbid or add trades: see [Trades of your own](../guide/peoples.md#trades-of-your-own).

## Guilds, makers and masons

- **Guilds.** A town has a guild for a craft only when a recorded master of it lives there. A guild with nobody to speak for
  it has a 22% chance each year to elect one of its masters. Years in the trade help, up to thirty. No ruler appoints them,
  and the seat outlives the reign.
- **Makers.** A famous object is credited to a master of the right craft in the town that made it: goldsmiths for
  regalia and jewels, armourers or smiths for weapons, armourers for armour, weavers for garments, masons, carpenters or
  potters for idols. A relic has no maker.
- **Masons.** When a town raises walls, or a house of worship of middle size or larger is founded, its senior master mason is
  named. If it has none, a master comes from the nearest town within 45 days of travel. City walls and great houses
  send for one in any case. The work goes up even when no mason can be found, and the record then names nobody.

## Ore and mining towns

By default a region has a single **ore richness** from 0 to 1. It is ore country from 0.35 (`OreThreshold`).

- On a map with an `ore` layer, the value is the richness that a tenth of the region's land reaches. See
  [Raster terrain](../guide/cli.md#raster-terrain).
- On any other map, including every procedural world, geological activity stands in for ore.

A realm with at least three settlements wants mines: between 3% and 14% of its settlements, more when its culture values
trade. When it has too few, it may send settlers for ore instead of soil, up to three regions past its border. The rules
of founding are in [People and towns](settlements.md).

A mining town needs few fields: the site itself supports 400 people, and each unit of traffic 560 more, before the usual
modifiers. It depends heavily on its routes and on its realm's reach. A town founded for ore usually becomes known for
mining, but not always.

By default the ore has no name and never runs out. With the optional `mines` feature, seams have a metal, a grade and
a size, and can be emptied. With `markets`, ore has a price.

## What is recorded, and where to see it

| Subject | Events | In the viewer |
|---|---|---|
| Routes | `TradeRouteOpened`, `TradeRouteFlourished`, `TradeRouteDeclined`, `TradeRouteClosed` | The list of trade routes, each route's page, the town's page |
| Roads | `RoadBuilt`, `RoadPaved` | Map overlay **Roads and paths** |
| Ways | none | Map overlays **Roads and paths** and **Sea lanes and rivers**. A route's page gives their lengths with real ways |
| Learned crafts | `PracticeArrived`, `PracticeLost` | **Crafts it knew** on a town, **Crafts its towns knew** on a realm, the Knowledge page |
| A town's living | `SettlementSpecialized` | The town's page |
| Trades of a town | none | **Trades of the town in …** under the town's plan |
| Named craftsmen and works | `CraftTaken`, `WorkRaised` | The person's page |

## Limits of the model

- Routes carry no named goods, and there is no toll, tariff or merchant fleet in a default world.
- Distance for trade is always the straight line, even with real ways.
- Ways and roads are known to 64 units. They show which valley, not which side of the river.
- A yard anywhere in a realm serves every port of that realm.
- Wind and currents are not modelled.

## In the code

| Subject | File |
|---|---|
| Opening, measuring and closing routes | `src/HistoryEngine/Systems/TradeRouteSystem.cs` |
| Questions asked of routes | `src/HistoryEngine/World/TradeRoutes.cs` |
| A route and its road | `src/HistoryEngine/Entities/TradeRoute.cs`, `src/HistoryEngine/Entities/Road.cs` |
| Cutting and paving roads | `src/HistoryEngine/World/Roads.cs` |
| Real ways | `src/HistoryEngine/World/Wayfinder.cs`, `src/HistoryEngine/Entities/RouteWay.cs` |
| Pace, and the chain of routes a traveller follows | `src/HistoryEngine/World/Itineraries.cs` |
| Crafts and what they need | `src/HistoryEngine/World/Crafts.cs` |
| Learned crafts | `src/HistoryEngine/World/Practices.cs` |
| Livings, the crafts they need, the ore threshold | `src/HistoryEngine/Entities/SettlementSpecialization.cs` |
| Shortages of crafts | `src/HistoryEngine/World/CraftSupplyHistory.cs` |
| Trades of a town | `src/HistoryEngine/World/TownTrades.cs`, `src/HistoryEngine/World/TownTradeHistory.cs`, `src/HistoryEngine/World/TradeTable.cs` |
| Guilds, makers, masons | `src/HistoryEngine/World/Guilds.cs`, `src/HistoryEngine/World/Makers.cs`, `src/HistoryEngine/World/Masons.cs` |
| Ore in a region, and settling for it | `src/HistoryEngine/World/RegionGrid.cs`, `src/HistoryEngine/World/Colonisation.cs` |
