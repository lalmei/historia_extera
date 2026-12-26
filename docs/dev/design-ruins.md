# Ruins, and the land years after

Two optional features, `--with ruins` and `--with reclaim`. Both only read the finished history: they add a section to the
export and change nothing else in it. Nothing in them is drawn by lot, so the same history always has the same ruins.

- `ruins` says what each abandoned place was, why it ended, what is left of it and what a visitor would notice.
- `reclaim` says how fast the wild takes back what people left, so that a reader can look up to 500 years past the end.

Code: `Serialization/Remains.cs` (what wears and how fast), `ExportRuins.cs`, `ExportReclaim.cs`, and in the viewer
`features/decay.ts` (the same rule for any year), `features/ruinText.ts` (the words), `town/wild.ts` (what grows on a plan).

## 1. One rule: nothing without a record

A ruin tells only what the history says. If the chronicle does not know where people went, the page does not say. Each cause
and each trace carries the ids of the events it rests on, and the viewer shows those events beside it.

## 2. Which places

Every town with an `abandonedYear`, emptied by its years or by the author's last day. Then holy sites outside of towns whose
faith has died out, or all of them once the world has ended. Then houses of letters lost in towns that live on, when no other
house took their place. A site or a library of an abandoned town is a part of that town's ruin.

## 3. The cause

The engine gives up a town when its people have become too few. The event says no more, so the cause is found in the fall
that led there. `ExportRuins` takes the last fall from the town's highest number to its end, and counts what famine, plague,
sacks, disasters and town fires took of it, from the numbers their events carry.

- The one that took most is the cause when it took at least 30 % of the fall.
- A sack within the last three years is the cause in any case.
- When the abandonment itself names worn-out fields or the end of the mines, that is the cause, unless a sack came last.
- Otherwise it is slow decline, resting on the years the town shrank and the trade routes it lost.
- With `land` or `mines`, worn-out fields or an empty mine is the cause when the abandonment itself says so.
- On the author's last day the cause is the ending.

## 4. What is left

A town leaves only what the record gives it: walls if it was fortified, a keep if it ruled a realm or held a garrison, its own
temples and libraries, a quay if it lived from the sea, a mine if it was known for one, a well and cellars from the size of a
town on, houses and graves always. Houses are of timber where wood grows, else of stone or earth, by the rule the crafts use.

Everything wears in a straight line from the year nobody mends it:

    gone = worn + years / lasts        whole < 0.2 ≤ broken < 0.55 ≤ footings < 1 ≤ mound

| Part | Years from whole to a mound, in a mild country |
|---|---|
| Houses | 60 timber, 90 earth, 300 stone |
| Temples, keeps, libraries | 120 timber, 200 earth, 900 stone |
| Walls | 1,200 stone, 450 earth |
| Quay | 40 |
| Well, cellars | 500, 800 |
| Graves, mine | 1,500, 2,000 |

The country changes that: 2.5 times as long in desert and ice, 2 in tundra, 1.6 on the steppe, 1.3 in taiga and high
mountains, 1.1 in savanna, 0.7 in wetland, 0.5 in tropical forest. Stone feels 40 % of the difference. On the author's last
day a quarter of every building is gone at once. A wall that was pulled down and never raised again starts at 35 %.

These are round numbers chosen for the look of the result. They are not taken from a survey.

## 5. Traces

Up to three, the strongest first, one of a kind: an end in one day, a wall pulled down, a sack, plague graves, hunger, a
disaster, shelves left full, a wall whose builder is known, quarters that emptied early, an orderly departure, a workshop, a
road without trade. A plague or a disaster counts from 2 % of the town's highest number of people.

Things left behind are the ones the history lost there and nobody has found since (`LostThings`).

## 6. The land

For each kind of country: what it becomes (wood, grass, dune, ice, marsh, heath), the years until fields are scrub and until
they look like the land around, and which animals return after how long. For each abandoned town, the year, and when its harbour
silts up. For each closed way by land, its surface, when it has faded and when its bridges are down.

| Way | Faded after | Bridges down after |
|---|---|---|
| Path | 12 years | no bridges |
| Cut road | 60 | 30 |
| Paved road | 420 | 220 |

The weather factor of the two ends applies here too. A town that others have built over is left out, and so is every region
where somebody still lives or rules. The viewer reads these figures and computes the rest, so a new year needs no new run.

## 7. In the viewer

- **Ruins** lists them, sorted by any column, with filters for cause and state.
- The page of the town, the holy site or the library has a panel with all of the above.
- Plans, the map and 3D draw a ruin by its state in the year shown. Without these features they draw what they always did.
- **Years after** appears in the last year of a history. Roads fade, fields close over, trees come up in the streets, and the
  marks of ruins change: a square while the houses stand, a cross while they are broken, a mound at the end. In a world that
  has ended, borders and the names of realms go within 50 years.

A plan is drawn again only when a stage changes, about a dozen times in 500 years, and holds 900 new plants at most.

## 8. For a game map

`viewer/dev/export-game.mjs` writes `ruins.json` with `--ruins`, and with `--years-after 200` as they would be found then. See
[Planets as game maps](design-game-maps.md).

## 9. Measured

Release build, one computer shared with other work, so times are only rough.

| World | Abandoned | Ruins listed | Causes of towns | Added to the file |
|---|---|---|---|---|
| Seed 42, 300 years, 4,096 blocks | 5 of 41 | 5 | 5 famine | 10 KB of 18.4 MB |
| Same, with an ending | 8 of 8 | 8 and a holy site | 8 ending | 7 KB of 3.4 MB |
| Seed 7, 1,000 years, 8,192 blocks | 129 of 406 | 129 and 36 holy sites | 80 famine, 24 plague, 14 sack, 11 decline | 203 KB of 257 MB |
| Seed 11, 300 years, 8,192 blocks | 0 of 88 | 0 | none | 2 KB of 24 MB |

Seed 42 with its ending and seed 7 were compared byte by byte with the same worlds made without the features: from `world` on,
nothing differs but the new section. On seed 11 the ruins took 37 ms and the land 9 ms, for 18,200 events.

## 10. Left out

- Of the 129 towns of seed 7, 109 lie under a later town on the same spot. They are listed, and say which town that is.
- Nobody lives in ruins, and no animals are placed. The animals are words only.
- Rivers do not move, coasts do not change, and dunes do not travel.
- The map itself is not repainted: its biomes are already those of the wild country.
- Ways that were only paths vanish with their trade on the map, as they always did, and are not drawn while they fade.
