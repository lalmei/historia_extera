# Design: prices and coin, vassals and hired companies

Two optional features, `--with markets` and `--with vassals`. A world made without them is unchanged, byte for byte.
Each works alone. Together, a crown that pays a company is harder pressed, and a crown with no money loses its company sooner.

## 1. What was there before

The engine had harvests, routes with traffic, crafts, ore and salt grounds, weariness, robbers and unrest. It had no price, coin,
tax, debt, treasury or tribute: the peace after a war moved land and artifacts only. Both features read what exists and
add no second harvest, army or road.

## 2. Prices

`Systems/MarketSystem.cs`, `World/Markets.cs`, `World/MarketState.cs`.

Five goods: grain, metal, cloth, salt and timber. Every place with a route, and every town, has a price for each. 1.0 is the
usual price, in good silver.

1. **What it would pay alone.** Its trade and ground (farming towns have cheap bread, mining towns cheap iron), this year's
   harvest, how crowded it is, war, occupation, and robbers for whatever is carried in.
2. **Hoarding.** Once bread is dear and the harvest is bad, part of the excess is added again. Trading peoples hoard most.
3. **The roads.** Prices are pulled towards those at the other end of each open route, by its traffic. This is one pass from
   the prices of step 1, so the order of the routes does not matter.
4. **Habit.** A price moves 60% of the way to its new value each year.

A realm's price is the average of its towns by population, times the level its coin gives. Towns are written down every five
years, realms every year. Nothing here draws a random number.

What it changes elsewhere:

| Where | Effect |
|---|---|
| `UnrestSystem` | Up to 0.10 more pressure in a town, from a bread price of 1.6 up to 2.6. |
| `TradeRouteSystem` | A route is worth up to 10% more when the prices at its ends differ, up to 10% less where the coin is not trusted, and 8% less for twelve years after a ruined market. |
| `Fortunes` | A ruined market weighs on its town, and its merchants remember it. |

## 3. Coin

A realm strikes coin once it has 2,500 people and a capital of at least town size. War, weariness, calamity and hired
soldiers put a strain on it, which moves slowly. A hard-pressed crown may take 15 to 38% of the silver out, more than once,
down to half. Prices follow the silver within a few years, trust falls, and the neighbours think less of the realm.

Only a **later** ruler makes the coin good again, in peace and without strain, sooner among trading peoples.

## 4. Vassals

`Systems/VassalSystem.cs`, `World/Vassalage.cs`, `World/VassalState.cs`.

A realm swears to another in three ways:

- **Beaten.** At the peace, instead of losing land. More likely if it would lose everything, and certain if the war was over a
  refused tribute. Either way the victor must have at least 1.3 times its levy and fewer than four vassals.
- **Afraid** of a hostile realm at least 2.6 times as strong and close by.
- **Sheltered** by a strong realm it likes, against the one it fears.

It keeps its ruler, land and towns. It pays 4% of what feeds its people, and its overlord gains the same amount, up to 5%.

Rules that keep it coherent:

- The tree is one step deep. An overlord that swears to someone else releases its own vassals first.
- A vassal has no allies of its own and declares no war. It joins its overlord's wars, and its overlord defends it.
- An overlord cannot attack its vassal, and nobody attacks the vassal of an ally or of a realm it has a truce with.
- When a realm falls, its oath and those sworn to it are closed the same year.

A vassal refuses its tribute when it has grown, when the overlord is weary, at war, ruled by a child or by nobody, or under a proud
new ruler. The overlord lets it go or declares war with the cause `Homage`. After thirty quiet years a weak vassal may instead be
joined to its overlord's realm, more easily if they share a culture or if its throne has no heir.

## 5. Companies

`World/Companies.cs`. After a war of at least four years with two battles, some soldiers may stay together: 60 to 1,200 men with
a name and a captain, who is a serving soldier of rank if there is one. There is at most one company for three realms.

The weaker side of a war is the first to hire. The men count on the field, for a payment that strains the coin. A company left
unpaid, or idle for too long, robs the roads around a town and raises its `Banditry`, until it is hunted down, breaks up or is
hired again. No side of a war hires again in that war a company that was left unpaid in it.

## 6. Worlds with written peoples

A realm whose people were written by an author never swears an oath and never receives one. A realm with a written *history* also
raises and hires no company, and its coin is never debased. A company stays out of a war in which such a realm fights. It still has prices, which
no fact of a pack speaks of. A pack cannot use `Homage` as the cause of a war.

## 7. Figures

Procedural terrain, 32 raster. "Both" is `--with markets,vassals`. A history with a feature on is another history, so single
rows say little; the features leave every quantity within the spread between seeds.

| World | People | Towns | Realms left | Wars | Routes open | Revolts | Events |
|---|---:|---:|---:|---:|---:|---:|---:|
| Seed 42, 300 years, 8 realms, plain | 98,517 | 36 | 6 | 7 | 39 | 5 | 14,301 |
| both | 96,028 | 38 | 7 | 9 | 36 | 11 | 14,733 |
| Seed 7, 300 years, plain | 125,083 | 72 | 8 | 14 | 80 | 15 | 16,596 |
| both | 141,271 | 76 | 7 | 6 | 88 | 15 | 16,812 |
| Seed 11, 300 years, plain | 57,365 | 41 | 8 | 20 | 24 | 20 | 16,711 |
| both | 65,509 | 38 | 7 | 16 | 26 | 9 | 15,398 |
| Seed 42, 1000 years, 14 realms, plain | 155,338 | 97 | 7 | 131 | 105 | 197 | 124,667 |
| markets | 164,536 | 122 | 9 | 113 | 113 | 124 | 119,184 |
| vassals | 183,982 | 110 | 8 | 114 | 107 | 122 | 115,669 |
| both | 174,093 | 125 | 11 | 94 | 114 | 128 | 125,790 |
| Seed 7, 1000 years, 14 realms, plain | 403,285 | 260 | 10 | 251 | 298 | 629 | 228,754 |
| both | 468,788 | 291 | 11 | 231 | 341 | 758 | 256,928 |

Events in the worlds with both:

| | 300 years, seeds 42 / 7 / 11 | 1000 years, seeds 42 / 7 |
|---|---:|---:|
| Dear year | 8 / 3 / 2 | 70 / 128 |
| Coin debased, reformed | 7, 6 / 2, 2 / 7, 6 | 58, 44 / 120, 84 |
| Market ruined | 1 / 0 / 1 | 20 / 56 |
| Homage sworn | 3 / 1 / 4 | 27 / 35 |
| Tribute refused, vassal freed, annexed | 2, 2, 1 / 1, 1, 0 / 3, 3, 1 | 20, 15, 3 / 24, 21, 3 |
| Company raised | 6 / 2 / 4 | 46 / 105 |
| Company hired | 3 / 1 / 3 | 74 / 317 |
| Company turned robber | 4 / 2 / 4 | 50 / 181 |

Only the first pay and the first robbery of a company are notable events. The others are routine.

- An oath lasts about fifty years. Over 1000 years of seed 42, 17 followed a defeat, 7 were for protection and 3 out of fear.
- In the same world the price of grain in a realm has a median of 110, and is above 204 one year in ten and above 291 three
  years in a hundred. In towns, in good silver, those are 107, 183 and 219.
- Time: over the 1000 years of seed 42 the market system takes 0.21 s and the vassal system 0.09 s of 69 s. A bigger world
  costs more by itself.
- No world above had an oath under another oath, or a vassal at war with its overlord while sworn.

## 8. Left out

- Money as a sum: no treasury, tax, debt or bank. The coin is a share of silver, and strain stands for an empty purse.
- Prices do not kill. The famine of the engine already does, from the same harvest.
- Goods do not move from town to town as amounts.
- A realm that was a vassal is not remembered as one by its neighbours, beyond the truce and the wars.
- Companies fight for one side at a time and never found a realm.
