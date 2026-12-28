# Trade, roads and crafts

Towns are linked by trade routes that open, decline and close, and that sometimes earn a road. Those routes also decide
much of what a town can make, since materials and the rarer crafts travel along them. Prices, coin, seams that run out
and found techniques are [optional features](optional-features.md). The careers of named craftsmen are in [People and
their lives](people.md).

## Trade routes

A trade route is a lasting link between two settlements, with a **traffic** value from 0 to 1 that is worked out again
each year. It has no list of cargo: the model knows how strong a link is and what each end could supply, but not what
was in the carts.

The system `trade-routes` runs once a year, after war and unrest, and measures every open route. It looks for new ones
only every five years, starting with the first year.

### When a route opens

Two places can be linked when all of this holds:

- both are at least villages, and neither is full. A village can hold 1 route, a town 3, a city 5. A hamlet has none;
- they are at most 1,600 units apart in a straight line. Longer trade goes through chains of routes;
- their realms are not at war, and no [written history](../guide/peoples.md) keeps them apart;
- the strength of the link is at least 0.50.

All possible pairs are sorted by strength and the strongest are taken first until places are full, which is why maps
show hubs and spokes rather than a web.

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

The sum stops at 1, and is then cut by the **banditry** around the less safe end: a fully lawless town keeps a fifth of
its trade. Traffic recovers by itself when the country is quiet again.

Water access is the better of a sheltered sea and a river, but the sea counts only when a realm at one of the two ends
has a working shipyard somewhere. With water at one end only, the term is worth about a third.

### Decline and closure

| Traffic | What happens |
|---|---|
| 0.70 or more | The route is prosperous |
| 0.36 to 0.70 | The route is active |
| Below 0.36 | The route declines, and closes after eight such years in a row |

War between the two realms closes a route at once, and so does the loss of either town. A closed route stays in the
record, and the same two towns can open a new one later.

In five default worlds of 300 years (seeds 2, 7, 11, 42 and 99), 376 routes opened and 120 closed: 69 through war, 34 because
a town was abandoned, and 17 after eight weak years.

### What trade changes

Traffic feeds people beyond what the land bears. Each full unit of it supports 1,000 in a garrison, 900 in a trading
town, 700 in a craft town and 120 in a farming one, before harvest, culture and distance from the capital are counted.
See [People and towns](settlements.md).

Routes also bring materials: ore, charcoal, salt, wool, hides, grain and dyestuff can come from a town one route away
(see [What a town can make](#what-a-town-can-make)). Learned crafts and [books](works-and-knowledge.md) travel along
them, and so can sickness, further than by an ordinary jump between neighbours (see [Plague, disaster and
hardship](calamities.md)). Travellers and armies follow the chain of routes that takes the fewest days.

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

Most routes run over open country. A route by land or river earns a road once its **peak** traffic (the highest it
has ever had) reaches the mark below, provided the route is not in decline that year.

| Grade | Peak traffic | Waiting time |
|---|---:|---|
| Track | 0.68 | none |
| Paved | 0.76 | 25 to 65 years after the track, less for a people that values trade |

Coastal routes never get a road. In the five worlds above, 125 of 302 routes by land or river got a track, and 43 of
those were paved. Seed 2 had none.

The road takes the cheapest way over a grid of 64-unit cells. Broken ground costs up to ten times a flat cell for a
track and about half of that for a paved road, and a pass takes away two thirds of that extra cost. An overland road
avoids rivers, since a ford costs as much as six flat cells; a paved road has bridges and minds them much less. A river
route follows the water. If no land joins the two towns, no road is built and the ground is not searched again.

Once built, a road is never downgraded or removed, even when its route closes, though the map then shows it fainter. The
optional `reclaim` feature describes what the wild does to dead roads, without changing the history.

A traveller on a road is charged its real length instead of the straight line, so a track that winds can take longer. A
paved road is walked 1.25 times as fast. Roads also make a journey less dangerous: 0.80 of the open-country risk on a
track and 0.62 on a paved road, with some of it given back when the road bends a lot. They do not change traffic, which
already led to the road.

## Real ways

By default, a leg without a road is charged the straight distance, over mountains and bays alike. With `--real-ways`
(`WorldConfig.RealWays`, **Real ways** in the form for a new world), it is charged the way the ground offers. Nobody
builds a way, and no event records it: a route has one from its first year.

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

The right-hand column is about the rules. The outcome still differs, because a changed journey or battle changes what
follows, so the same seed tells another history. Expect longer journeys. The [decision log](../dev/decision-log.md) has
the measurements.

The viewer works out ways itself, for the drawing, and shows them on the map of every world, with or without this
option.

## What a town can make

The model knows 21 crafts, and a town can hold one only when its ground, its routes and its size allow it. Otherwise the
craft is impossible there, and not merely rare. In the table, *fuel* means charcoal from woods here or one route away,
and *wealth* means a capital, a city, or a town with two routes or more.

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

Some crafts depend on others: where there can be no carpenter there is no cooper, miller, wheelwright or shipwright, and
so no baker or brewer. Supplies travel one route and no further, so when the route closes, the craft can go with it. A
smith, potter or carpenter who works with carted fuel or timber counts for about a third (0.35) of what they would
beside their own woods, and the same factor applies to a horse mill.

*Salt ground* is a warm, dry coast (above 12 °C on average), or dry country with much geological activity. A coast below
6 °C does not need salt, because it dries its fish in the wind.

A person who enters a guild takes one craft from those the town can hold, more often a parent's. That choice, and the
way up to mastery, are described in [People and their lives](people.md).

### When a town lacks the crafts it lives by

Some livings depend on particular crafts:

| The town lives from | It needs |
|---|---|
| Mining | smith, charcoal burner |
| Trade | cooper, wheelwright |
| Craftwork | weaver |
| Garrison | smith, mason |
| Fishing | salt within reach, or a cold coast |

A place that can hold none of them loses 40% of what its living and its trade support (`CraftShortfallPenalty`), and one
that lacks half loses 20%. What the fields feed is not touched. The town's page lists each change under **Changes in
craft supply**.

## Learned crafts and how they spread

Six crafts must be learned from somebody who knows them: goldsmith, glassblower, shipwright, dyer, apothecary and
bookbinder. A town either **holds** the knowledge or does not, and to work the craft it also needs the materials and the
market in the table above.

Losses and then arrivals are settled each year at the start of the system `grades`.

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

The effects go beyond the workshops. Without a shipyard in either realm, a coast adds nothing to a route and no sailors
are hired on it. A town copies a book only when it, or a town one route away, has working binders. See [Works, books and
knowledge](works-and-knowledge.md).

Techniques such as the windmill or the compass are a separate, optional subject: see `learning` under
[Optional features](optional-features.md). They play no part in a default world.

## The trades of a town

The chronicle names very few craftsmen, though a village of 300 people had its miller and its ploughmen all the same.
For every town the engine therefore works out how many households live off the land and how, how many live by its mine
or its fishing, and how many shops sell what they make or do. The table it uses has 140 trades in fifteen families. The 21 crafts are among them, under the same
rules.

- A household is five people. About one person in 18 heads a shop; in a hamlet, half as many.
- 85% of the people of a hamlet live off the land, 70% in a village, 27% in a town of 1,900 and 8% in a city. Between
  these sizes the number changes little by little, whatever the place is called.
- A place known for its mine has miners on top of that: 40% of the people in a village of 400, 36% in a town of 1,000,
  20% in one of 4,000 and 10% in a city of 10,000. A place known for its fishing has more fishers: 45% up to 1,300
  people, 37% in a town of 2,500, 30% in one of 4,000 and 15% in a city of 10,000. Fewer people then live off the land.
  The number of miners or fishers never falls because the place has grown.
- A place known for its workshops, its trade, its shrine or its soldiers has a share of its people in those trades too, and
  keeps the shops that any place of its size has:

  | Known for | Its trades | Village | Town | City |
  |---|---|---:|---:|---:|
  | Crafts | cloth, leather or metal | 15% | 25% | 30% |
  | Trade | merchants, carters, porters, muleteers, pedlars, stable keepers | 8% | 15% | 15% |
  | A shrine | priests, monks and nuns, innkeepers, taverners, candle and pilgrim badge makers | 10% | 12% | 8% |
  | Soldiers | soldiers, watchmen, armourers, bowyers | 12% | 12% | 8% |

- Such a place buys its bread as it grows. From 500 people to 1,000 the number who live off the land falls to about a third
  of what it is elsewhere, so in a town of 1,500 or more the largest trade is one of its own.
- A place known for its crafts works metal where the ore under it is plentiful, leather in wooded country with water and
  hides, and cloth elsewhere.
- A capital that is no garrison keeps a guard of 20 to 50 soldiers. Other walled towns have watchmen and gatekeepers.
- Priests, monks, soldiers and watchmen are shown one by one, as many of them have no family there.
- Shops are shared out by how common each trade is where the place allows it. A trade too small to be a living is left
  out, so a city has many more trades than a village.
- The list is read every ten years, and at once when a town changes its rank or its living. Counts are round numbers and
  move only when they change by a fifth.

Nothing in the history depends on this list, which only describes a town from its size and situation. A pack of peoples
can rename, forbid or add trades: see [Trades of your own](../guide/peoples.md#trades-of-your-own).

The page of a town also shows the year of these people, season by season. It depends on the coldest season of the place, and in the
tropics on the [rains](terrain.md#the-local-year):

| Climate | The year |
|---|---|
| 0 °C or less | The ground freezes. One sowing in spring, and animals are fed under cover in winter |
| Above 0 °C and below 10 °C | The fields stop in winter. Grain is sown in autumn and in spring |
| 10 °C or more | Things grow through the winter. Grain is sown in autumn and threshed in summer |
| Under 10 °C on the warmest day | No summer. The field work of the year is done in the thaw, if there is one |
| The tropics | Sowing in the rains, harvest and building in the dry season. One list where the year is the same all through |

Each work belongs to one or more trades, and a town without them does not do it. The table is in
`viewer/src/app/townYear.ts`. A trade that a pack adds has no work in it.

## Guilds, makers and masons

A town has a guild for a craft only when a recorded master of it lives there. A guild with nobody to speak for it has a
22% chance each year to elect one of its masters, and years in the trade help, up to thirty. No ruler appoints them, and
the seat outlives the reign.

A famous object is credited to a master of the right craft in the town that made it: goldsmiths for regalia and jewels,
armourers or smiths for weapons, armourers for armour, weavers for garments, masons, carpenters or potters for idols. A
relic has no maker.

When a town raises walls, or a house of worship of middle size or larger is founded, its senior master mason is named.
If it has none, a master comes from the nearest town within 45 days of travel; city walls and great houses send for one
in any case. When no mason can be found the work goes up all the same, and the record names nobody.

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

- Routes carry no named goods, except with [`moved-goods`](optional-features.md#moved-goods), and there is no toll, tariff or merchant fleet in a default world.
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
