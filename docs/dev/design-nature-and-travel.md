# Beasts, remedies, daily life and roads

Two optional features, `--with nature` and `--with travel`. Both read the finished history: they add a section to the export and
change nothing else in it.

- `nature` says what lives and grows in every region, what people there take when they are ill, and how each living town eats,
  dresses and builds.
- `travel` says what a traveller finds on every road in use in the last year: days, seasons, what is met, where to sleep, what
  to fear.

Code: in `World/`, `Wildlife.cs`, `Remedies.cs`, `DailyLife.cs` and `Wayfaring.cs`; `Serialization/ExportNature.cs` and
`ExportTravel.cs`. In the viewer, `features/nature.ts`, `features/travel.ts`, `features/roads.ts`, `features/placeText.ts` (nouns and names put into
lines), `views/Nature.tsx` and `views/Travel.tsx`. The words are in the language files under `nature` and `travel`.

## 1. Facts, and what is made up

| Shown for everybody | Made up, and labelled **Generated** |
|---|---|
| Beasts and plants | Remedies and who keeps them |
| Crop, herd, means and what is short | Drink, table, clothes, houses, the day |
| Days, seasons, borders, rivers, ruins | Inns, tolls and the names of halting places |
| Wars, robbers, plague, lost travellers | |

For a people that an author wrote, the right column is empty unless the world is made with `free-peoples`. The realms this
concerns are listed in `travel.unsaid`, so that the viewer invents no toll for them.

The engine writes names of lines and ids. No sentence is in the export.

## 2. Beasts and plants

`Wildlife.Table` has 203 ordinary species. Each has the countries it lives in, the coldest and warmest it stands, a use, a danger
and a season. Four kinds of ground have a list of their own: open country, rivers, coast and heights.

The land is cut into parts of 48 regions that lie together. Each part draws its own list, so two far countries of one climate are
not alike, and neighbours are. A species with a capital letter is always there. The beasts that `reclaim` brings back to a biome and
those that `legends` tells of are capitals, so the three features never disagree. Regions with the same list share one entry.

## 3. Remedies

One set of five for each realm and list of species: a fever, a wound, a cough, a bad stomach, a sick herd. The plant or beast must
live in every region of the set. A remedy may help, do nothing or harm. The keeper is a living town with such a trade, a house of
letters, a book on the craft, a holy place, or simply grandmothers and herders.

No dose, no quantity and no poison is ever given, and the viewer says that these are remedies of an invented world and not advice.

Some remedies are things (a tea, a salve) and some are only done (walking a herd around the houses). The lines on who sells or
stores it are for the first kind only: their keys begin with `g`.

## 4. Daily life

The crop follows warmth, rain and ground. The herd is that of `herds` where the world has it. Means rest on one fact each: a
sack, a famine, a foreign garrison, falling numbers, trade routes, the seat of the realm or a mine. What is short comes from
prices above the usual, famines, thin herds and felled woods, as far as the world keeps them.

Each line says what it needs, such as `crop,fish`, and is chosen only where the town has it, the least used first.

## 5. Roads

The days of a road are `TravelPace.OneWayDays`, the same call that prices the journeys of the chronicle. The line comes from the
built road or from the real ways. Along it are the borders, land without a ruler, rivers, passes, marsh, desert, ice and empty
towns. A road is called dangerous only for something recorded, and for one beast that lives there.

Halting places stand every six days or so, three at most. Their names never repeat, and are never those of a town.

A journey over several roads is found in the viewer when somebody asks. `RoadNet` repeats the search of `RouteGraph`, tie rule
included, so on foot in summer it gives the days of the engine. The file never holds a table of all pairs.

That search changes road only in towns, and so do the travellers of the chronicle. The page then makes a second search that may also
change where two land roads meet, and stop at a living town within two days' walk of a road. It takes the second way only when that
way has fewer days, so a journey on the page can be shorter than one in the chronicle. `crossroads.ts` finds the meetings once per
world, on the lines that the maps draw. Those lines follow the cells of the map raster, so a crossing is as exact as one cell. A part
of a road costs its share of the days, and never less than the straight line would. Only what lies on that part is told, and a
crossing has no toll and no inn. Whole roads keep the days of the engine.

Measured on seed 7 after 500 years, raster 256: 63 % of the pairs of towns are joined, against 54 % by whole roads. A search takes
2 to 3 ms, and the first one about 60 ms.

The chronicle has no carts and no riders. Their pace, against somebody on foot:

| | Path | Made road | Paved road |
|---|---|---|---|
| Cart | 1.5 × the days | 1.15 | 1 |
| Horse | 0.75 | 0.65 | 0.6 |

Winter adds up to 120 % on land by the cold on the way, and 10 to 60 % at sea. Deep snow stops carts, and ice shuts harbours.

## 6. Size

Seed 7, eight realms, 4096 units, all features:

| Years | `nature` | `travel` | Towns | Roads |
|---|---|---|---|---|
| 500 | 88 KB | 61 KB | 124 | 171 |
| 1000 | 110 KB | 101 KB | 182 | 254 |

Both take about a quarter of a second together after a run of half a minute.
