# Design: laws, feasts and sayings

Status: **coded, 2026-12-26**. The optional feature `customs` reads a finished history and gives each people laws, feasts and
sayings that grew out of it. The chronicle does not change, and a world without the feature stays byte for byte what it was.

| Part | Code |
|---|---|
| What happened to each realm | `World/WayFacts.cs` |
| The stock of lines, by name | `World/WayLines.cs` |
| Which people gets which line, and what became of it | `World/Ways.cs` |
| The file | `Serialization/ExportCustoms.cs` |
| The sentences | `customs` in `en.json` and `fr.json` |
| Showing them | `viewer/src/app/features/customs.ts`, `views/Customs.tsx` |

## A fact first

`WayFacts` turns events into facts with a name: `Flood`, `Siege`, `Child` for a ruler crowned as a child, `BadCoin`. Of each kind
a realm keeps the largest in each 150 years. The founding is a fact, and so is the beast of the country, the only one with no
event behind it.

A line in `WayLines` says which facts it can grow from and what else it needs: a coast, a cold country, a pious people, a crown or a
council, a place to name. `Ways` rates every line that fits with every fact that fits it. A line that suits the people is worth more. A
fact already used, a second law of one kind, and a year within 45 of another already chosen are worth less, so that a people remembers
its whole history and not one bad decade.

Custom and engine must not contradict each other, so no line speaks of who inherits a crown, of what a faith forbids at table, or of how
a trade is organised. A feast does not serve meat or drink that the state faith forbids.

## No two peoples alike

The realms draw in turn from one stock, and a line that is drawn is gone. A people has a line of another only when it took it: when it
broke away, when one took the other's land, in years of tribute, or from an ally. The file says from whom and through which event. A line
that names a place, a person or a foe never travels.

| | 500 years | Most |
|---|---|---|
| Laws | 7 or 8, and what was taken | 9 |
| Feasts | 5 or 6 | 6 |
| Sayings | 10 or 11 | 13 |

A realm that stood under 25 years has none. A young or small one has a few.

## What became of it

Each upheaval after a law was made may strike it out or soften it: a new house, a new state faith, a rising, a lost war. A people that holds to
tradition keeps more. Time wears at the rest. A law about a town goes with the town when the town is left, and the end of the realm
leaves good manners at best. What a single town keeps for itself outlives rulers.

## The calendar

Days are those of the chronicle, 360 to a year unless the settings say otherwise. They do not follow the orbit, as
[Cosmology](cosmology.md) explains, and the viewer says so. The seasons are those of the capital. Near the equator there are none.

Most events have a year and no day. `dated` tells the two apart. Without a day, the feast is put in the season it needs, such as autumn
for a harvest, and away from the feasts already there. Where a chronicled season and day disagree, the season is kept.

The great gathering of a faith has a season and no day, so the page names it without giving it one.

## What an author wrote

A people that an author wrote gets no customs, and no other people's customs name it, its towns or its dead. `free-peoples` lifts
that. Everything here is shown as generated.

## The words

The engine picks names such as `OpenGranary`; the viewer has the sentences. Insults are about deeds, places, food and habits only. A test checks
that every name has its words in both languages, and another that no sentence is left with an unfilled slot.

To add a line, add its name and needs to `WayLines` and its sentences to both language files.

## Figures

Measured on 2026-12-26 with 8 realms at the start, on a map of 4,096.

| World | Towns | Laws, feasts, sayings | Size | Time |
|---|---|---|---|---|
| Seed 7, 500 years | 137 | 61, 42, 84 | 32 kB | 0.54 of 45 s |
| Seed 11, 1000 years | 86 | 81, 53, 106 | 44 kB | 0.35 of 45 s |

Counted with `--with all`. The times are of `--with customs` alone, on a busy machine, and include starting the code.

## Left out

- A custom has no effect on the history. Nobody is fined, and no town grows because of a feast.
- Only the last year is known. The file says when a law was changed, not each step on the way.
