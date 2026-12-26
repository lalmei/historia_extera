# Design: secrets, hidden groups and open conflicts

Status: **coded, 2026-12-26**. Two optional features for a writer who needs more than what the chronicle says aloud. Each is
off unless asked for with `--with`, and a world without them stays byte for byte what it was.

| Name | Changes the history | Code |
|---|---|---|
| `secrets` | no | `World/Secrets.cs`, `World/HiddenGroups.cs` |
| `plots` (brings `secrets`) | yes, events 880 to 885 | `Systems/PlotSystem.cs` |

The engine picks facts and names of lines. The sentences are in `viewer/src/app/i18n/lang/`, under `secrets`, and
`viewer/src/app/features/secrets.ts` puts them together.

## A secret

A secret starts from something the chronicle holds: a murder, a road ambush, a thing gone, a revolt, a fire, a faith that
split, a disputed throne, a town that opened its gates, a hungry year. It never denies the event. It says what was behind
it, who knew, who lies about it and what they say instead.

- **Recorded or made up.** Where the engine knows more than its chronicle tells, as with a plot that was dropped or an
  informer who was paid, the truth is that, and `recorded` says so. The rest is made up to fit, and the viewer labels it.
- **People who were there.** Those who know and those who lie lived in that town that year, by their residences and offices.
- **Few.** One for each eight years, 10 at least and 90 at most, spread over towns and with the later centuries favoured.

## The trail

Three to five clues, each held by something real: a person who moved away soon after, a post granted, a wedding, a grave, a
journey, a book or an object kept in that town, a library, a holy place, a road. Only what is odd about it is made up.
Each clue leads to the next by a short line. No two clues of a trail are of one kind, and a line that has been used least is
taken first.

The last clue is the nearest to the truth and does not say it: a sentence of its own for each truth, or the sign of a group.
It names nobody, so that the page of whoever did it gives nothing away. A trail may go on to another secret, usually a
later one of the same group or the same town.

## Hidden groups

Brotherhoods, smugglers, cults and cabals, 36 names in all, each with a sign. In `secrets` they explain what happened: a
group takes a few events of its town and of nearby years that fit its kind, and gets its members from those who lived there.
One for each 45 years of history, 2 to 20.

With `plots`, some of them act. Those come first in the export with `acted`, and the inferred ones fill up the rest.

- A realm of forty years or more, with no group, sees one begin about once in two centuries.
- Once six quiet years have passed, a group acts with a chance of one in ten a year, so about once in
  sixteen years: it kills, steals, smuggles or stirs up a town.
- **Existing mechanisms do the work.** A death goes through `Houses.Die`, a theft through the losses of artifacts, a smuggled
  load eases the hunger of the town and its price of grain, and a stirred town is an angrier one. `UnrestSystem` still
  decides whether it rises.
- **Never at the top.** Rulers, heirs and regents are left alone, and so is what an author fixed.
- Each act makes a group easier to find. When it is found out, it is tried the next year.
- **The chronicle says what a town could see**: somebody found dead, a thing gone. It names a group only once it is found out.

The state is `PlotState`, saved with the rest, so a world can be continued.

Eight realms on the standard map, without and with `plots`:

| Seed, years | People at the end | Towns | Realms | Wars | Events | Revolts | Killings, thefts, smuggling, risings stirred, groups found out |
|---|---|---|---|---|---|---|---|
| 7, 300 | 125 083 / 139 185 | 72 / 78 | 8 / 8 | 14 / 12 | 16 596 / 17 614 | 15 / 8 | 11, 10, 4, 1, 3 |
| 7, 1000 | 387 926 / 411 964 | 185 / 210 | 6 / 8 | 72 / 82 | 152 356 / 163 545 | 291 / 203 | 32, 24, 25, 30, 9 |
| 42, 300 | 98 517 / 93 026 | 36 / 42 | 6 / 6 | 7 / 9 | 14 301 / 13 157 | 5 / 5 | 10, 4, 0, 5, 1 |
| 42, 1000 | 137 037 / 139 144 | 74 / 88 | 6 / 5 | 36 / 52 | 88 643 / 85 158 | 40 / 80 | 20, 10, 3, 14, 9 |
| 11, 300 | 57 365 / 54 479 | 41 / 39 | 8 / 5 | 20 / 23 | 16 711 / 16 487 | 20 / 24 | 13, 4, 0, 2, 2 |
| 11, 1000 | 60 476 / 61 081 | 60 / 59 | 5 / 3 | 46 / 85 | 56 828 / 52 820 | 51 / 59 | 30, 13, 6, 12, 6 |

The number of people stays within an eighth. Wars and realms go either way, as they do between two worlds of any two seeds.

## Open conflicts

`viewer/src/app/conflicts.ts` reads them from the finished world, so nothing is written in the file. It starts from the
facts of `between.ts` and `summaryIndex.ts` that the summary sheets use, and cannot disagree with them. There are seventeen
kinds: a war, land and relics lost, an old hatred, homage, a lost succession, a regency, a fallen house, a town that changed
hands, a town after a rising, a town of another faith than its court, a heresy, a schism, a post refused, revenge, rivals, and
soldiers without a war.

Each has a dated cause in the history, what the two sides want, up to three things each has to press with, and three things that
may happen. Those are written as possibilities. A kind appears five times at most, so that small quarrels do not hide a war.

They are shown only in a world made with `secrets`.

## Peoples an author wrote

No secret, clue, group or act is about the realms, towns, people and things of a written people. `free-peoples` lifts that.

## Left out

- A group has one town. It ends with it, and has no branch elsewhere.
- Members are named, but nobody in the run knows of the group, so no friendship or office depends on it.
- A clue is not an object of its own: it is a sentence about something that already exists.
