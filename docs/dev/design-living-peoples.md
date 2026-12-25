# Design: fires, heresies, techniques, signs and rumours

Status: **coded, 2026-12-25**. Five optional features about what people do, know and say. Each is off unless asked for
with `--with`, and a world without them stays byte for byte what it was.

| Name | Changes the history | Code |
|---|---|---|
| `fires` | yes | `Systems/TownFireSystem.cs`, `World/TownFireState.cs` |
| `heresies` | yes | `Systems/HeresySystem.cs`, `World/HeresyState.cs` |
| `learning` | yes | `Systems/LearningSystem.cs`, `World/Techniques.cs`, `World/LearningState.cs` |
| `omens`, `old-omens` | no | `World/Omens.cs` |
| `rumours` | no | `World/Rumours.cs` |

## Fires and foul water

The disasters of `DisasterSystem` are the land turning on a town. These are the town turning on itself, so both grow with
the crowd and neither touches a village.

- The risk of a great fire depends on the size of the town, the rain of its region, the harvest of the year (a proxy for
  a dry summer), its trade, and the share of its houses that are not of wood. A town begins with what its land offers: wood
  among forests, earth and stone in dry or bare country.
- A fire kills few. A tenth to a quarter of those who lived in the burnt houses leave for the nearest town of the realm,
  so most of what one town loses another gains.
- The burnt quarters stand again after two years to about twenty, sometimes in stone. A town that has burnt twice is
  therefore safer than one that never has.
- Bad water kills two to nine in a hundred. After the second time, the town may bring in clean water, which divides the
  risk by about seven.

Left out: what becomes of the recorded people who live there, and any trace on the town plan.

## Heresies

A schism in `ReligionSystem` happens in one year. A heresy is the long way there. It begins in one town, and what it says
is always against something its faith really holds (`FaithCharacter`), so the quarrel can be read off the page of the faith.
Its share of the faithful grows or shrinks each year in each town, and follows the trade routes.

A realm whose own faith it is may forbid it, then try those who hold it. Trials break it three times in four and
strengthen it otherwise. It ends forgotten, put down, taken in by a tolerant faith, or strong enough in two towns or more to
leave: then the ordinary schism is recorded and those towns change faith.

A faith its author marked as the only one of its people has no heretics.

## Techniques

The learned crafts (`Practices`) come with a founding people. A technique is new to the whole world: twelve can be
found, each by one town, where the ground has a use for it. It travels along the roads, and from a capital to its own
towns. Sacked and emptied towns forget. When the last town that knew it is gone it is lost, unless a scriptorium or a house of
letters had written a treatise, from which it can be learned again.

A town that knows them all feeds 30% more people from the same fields than one that knows none. No ground suits all of
them, so the real gain is smaller. Three hooks in `PopulationSystem.SupportFor` and one in `Literacy` apply it, and none of them
is reached in a world without the feature.

## Signs before the end

Only for a world whose author wrote how it ends. The signs are drawn once the history is over and woven into the
chronicle the way the early centuries are, so nothing in the world reacts to them. They go from one in ten years to three a
year. A quarter of them, at most, are real bad years remembered as warnings. `omens` covers the last thirty years and `old-omens`
the last hundred.

## Rumours

Up to 240 events, spread over the history, are told by up to three realms each: those who had a hand in them, then the
nearest. A telling strays in one way: the dead multiply with the distance, a disliked realm is blamed, another faith is
the reason, two towns are confused, a lost war was won or lost by treason, whoever sacked the town will not speak of it.
Realms are judged by their relations in the last year, the only ones the finished world still has. Rumours are never in the
chronicle; the export carries them beside it.

## Measured

Two worlds of eight peoples on 4096 units, a thousand years, with `learning,heresies,fires,rumours`, before two rates were raised
slightly (finding a technique and starting a heresy).

| | Seed 42 without | with | Seed 7 without | with |
|---|---|---|---|---|
| People in the last year | 137 037 | 136 715 | 387 926 | 482 263 |
| Towns in the last year | 74 | 82 | 185 | 256 |
| Wars | 36 | 38 | 72 | 90 |
| Great fires | | 42 | | 152 |
| Seasons of bad water | | 66 | | 149 |
| Heresies | | 3 | | 20 |
| Techniques found | | 7 of 12 | | 7 of 12 |
