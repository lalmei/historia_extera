# Design: land that tires and seams that run out

Status: **coded, 2026-12-25**. Two optional features, `land` and `mines` (`WorldFeatures`, `--with land,mines`). A world
without them is byte for byte what it was.

## Why

A town used to live from ground that never changed. A field gave as much in its tenth century as in its first, a forest
beside a city of smelters stood for ever, and a region had ore or had none. The Stone Age model already wears out its
game and plants (`viewer/src/app/evolution/stoneEcology.ts`). Recorded history now does the same.

Both features change one number another system reads and then leave it alone. There is no rule saying that a town
declines when its fields are worn or its mine is empty. It feeds fewer, and the existing rules do the rest.

## Land

`LandState` keeps a `Country` for each region that has held people: the fertility left in its **soil** and the share of
its **woods** still standing, both from 0 to 1.

A region of 128 units is about ten days' walk across, and no town ploughs that. The two shares are therefore of the
country the region's people live from: their fields, and the woods their carts reach. The rest is not modelled.

**Soil.** Each year it mends by `rate * soil * (1 - soil)` and loses `0.0095 * pressure * soil`.

- The rate goes from 0.011 to 0.028. Rain and river silt raise it, cold lowers it.
- Pressure is the town's people over what the fields in its reach feed. Those fields are its share of the region as
  `Hinterland` divides it, which is the share its harvest is counted on. A town known for a trade buys part of its bread.
- Bare slopes wash away: missing woods raise the loss, more so on broken ground.

A steady pressure therefore ends in a steady state, lower where more people press on poorer ground. The harvest reads
`0.45 + 0.70 * soil`: fresh ground gives a seventh more than the plain fertility, and a town on moderately worked ground
about what it did.

**Woods.** They grow by the same curve at 0.012 to 0.034 a year, by climate. People cut them for fuel, roofs and fields,
miners and shipyards more than others. Here a crowd can take more than the woods can ever give back, and they collapse.
Under a tenth left they are gone, until a quarter is back. `Crafts.HasTimber` then answers no: carpenters, coopers,
colliers and forges need a road to wooded country, and a mining, trading or craft town feels it through the shortfall it
already had.

Settlers think less of worn ground when they choose where to go (`Colonisation.BestLand`).

## Mines

`MineState` keeps a `Deposit` for each region that has been mined or prospected, with its **seams**. The ground still
decides where ore can be (`Region.OreRichness`). A seam has a metal, a grade (poor, fair, rich), a size in years of work
by one miner, and what is left. The first town finds one to three, drawn from the region's own fork, so the same region
has the same seams whoever opens it.

- **Work.** 32 times the square root of the town's people work underground: shafts hold only so many. Below 35% left a
  seam gives less every year, and its last years are long ones.
- **What it changes.** The part of a mining town's living that its trade earns, which is the site and the roads. It
  falls to 30% with nothing coming up, and good seams raise it to at most 135%.
- **After the last seam.** The region has no ore for `Crafts`, so smiths there and one road away lose their iron. After
  twelve years the town loses its specialization, and `SpecializationSystem` chooses again, mining excluded.
- **Prospecting.** Below 35% left, people look for more: deeper under the town, or in an empty ore region next to it.
  Each find makes the next one harder, up to seven seams. Ore found next door draws the realm's next mining colony there.
  For ninety years after the end somebody still tries the old workings.
- **Rushes.** A rich find, or a fair one of gold or silver, draws 3.5% of every town within 1,200 units. They are taken
  from those towns: nobody is invented.

## What the chronicle says

Notable: `FieldsWornOut`, `LastWoodFelled`, `CountryGrownOver`, `MineWorkedOut`, `MiningRush`, and `SeamFound` when it
saves a closed mine. In the register of ordinary facts: a seam that gives out while others last, an ordinary find, ore found
elsewhere. A town that dies within sixty years of its fields wearing out, or a hundred of its mines closing, is said to
have died of that.

## Figures

Means over worlds of 4,096 units with 8 realms: seeds 1 to 6 for 300 years, seeds 42 and 7 for 1,000.

| Years | Features | People at the end | Towns standing | Wars | Events | Notable | Famines |
|---|---|---|---|---|---|---|---|
| 300 | none | 128,631 | 58 | 11 | 15,299 | 3,577 | 83 |
| 300 | `land` | 128,405 | 56 | 10 | 15,409 | 3,563 | 89 |
| 300 | `mines` | 130,258 | 60 | 12 | 15,580 | 3,662 | 89 |
| 300 | both | 126,612 | 56 | 10 | 15,485 | 3,583 | 90 |
| 1,000 | none | 262,482 | 130 | 54 | 120,500 | 32,180 | 917 |
| 1,000 | `land` | 246,928 | 152 | 83 | 124,636 | 33,406 | 1,068 |
| 1,000 | `mines` | 275,676 | 147 | 69 | 126,405 | 33,689 | 1,010 |
| 1,000 | both | 265,092 | 144 | 70 | 131,697 | 35,146 | 1,084 |

Two seeds are few, and any change sends a world down another path: both long
seeds had more wars with either feature than without, the short
ones differ by one war either way, and that is not enough to call it an effect. The `mines` rows were measured before the last tuning of `land`, which they do not use. In the 1,000-year worlds with `land`, the median soil of inhabited country at the end was at 73% and 76%,
and the worst at 19% and 16%.

Notable events in 1,000 years, with both, seeds 42 and 7: fields worn out 12 and 15, last wood felled 10 and 10, country
grown over 1 and 2, mine worked out 3 and 18, rush 18 and 21, closed mine saved 1 and 3.

The two add nothing measurable to the time: 5.7 to 6.5 s of processor time for 300 years against 5.6 to 7.1 s without. They
add about 45 to 85 kB of JSON to a world of 100 to 170 MB.

## Left out

- Manure, fallow and new crops. The mending rate stands for all of them, and does not improve with the centuries.
- Woods or fields used by a town in another region.
- The metal has no price of its own beyond gold and silver being worth a fifth more. A smith does not ask which it is.
- Ore ground without a mining town is never used up.
- Written peoples keep the trade their author gave a capital, even over an empty mine.

## Tests

A long run with both features also met an old fault in `Quests.TrySend`, which could stop any world: a seeker after a book
followed another who had learned nothing of the path of this copy. It is fixed, and no world that ran before changes.

`LivingLandTests` in the engine and `livingLand.test.ts` in the viewer.
