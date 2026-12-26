# Design: a trade that makes something (issue #144)

Status: **accepted**. Choices of section 10: at most half as many works again as today (1A), and the
masterpiece is included and creates no famous object (2A).
Read against `main` at `c6963b96`. Paths are under `src/HistoryEngine/` unless they say otherwise.
Shares its base with [issue #229](design-issue-229-lost-things.md). This one comes first.

## 1. Goal

A craftsman or a scribe should be able to have a life with work in it: somebody asks for a crown, a blade
or a book, it takes years, and it is finished, abandoned or never paid for. The result is an artifact or a
tome of the kinds the world already keeps. Making everybody notable is not the goal.

## 2. What exists today

The engine has moved on since the issue was written. Objects now have named makers, trades have grades, and
`Townsfolk` is no longer a career (`Entities/Occupation.cs:27`).

| Fact | Proof |
|---|---|
| Personal goals are five kinds: four journeys and revenge | `Entities/FigureLife.cs`, `UndertakingKind` |
| One goal at a time, and one year of rest after it | `World/Undertakings.cs:11`, `:14`, `:523` |
| A goal already ends at its owner's death, at a deadline, or with a lost office | `World/Undertakings.cs:398`, `:408`, `:420` |
| Somebody with an open goal does not travel for anything else | `Systems/TravelSystem.cs:271` |
| Objects appear in the year they are decided, by a roll per town | `Systems/ArtifactSystem.cs:33`, `:103`, `:151` |
| At most 3 objects and 12 books per town | `Systems/ArtifactSystem.cs:36`; `World/Tomes.cs:39` |
| The maker is a master living in that town, or one raised for the occasion | `World/Makers.cs:94`; `World/Levies.cs:227` (`ForMaking`) |
| A book is written in one year, and whoever asked for it is recorded as its author | `World/Tomes.cs:1023-1039` |
| A scribe who belongs to no house, and is not writing up a traveller, writes their own life | `World/Tomes.cs:970-983`, `:1115` |
| A person's page lists objects they made, but leaves out their books | `viewer/src/app/store.ts:498`; `viewer/src/app/views/FigurePage.tsx:1102` |
| A book's page shows "Made by" only when the maker is not the patron, so an author appears as "Made for" | `viewer/src/app/views/EntityPages.tsx:1445` |
| Patronage bonds always claim to come from an office being granted | `World/LifeStories.cs:110-127` |

### Measured

Seeds 2, 7, 11, 42 and 99, 300 years, default settings. 6,213 adults (aged 16 or more) in all.

| | 2 | 7 | 11 | 42 | 99 | All |
|---|---|---|---|---|---|---|
| Objects made | 4 | 15 | 9 | 13 | 12 | 53 |
| ...with a named maker | 3 | 12 | 7 | 9 | 10 | 41 |
| ...whose maker had not been raised for an object | 0 | 0 | 0 | 0 | 0 | **0** |
| Recorded masters of a trade that makes objects | 20 | 35 | 33 | 36 | 22 | 146 |
| Books | 18 | 34 | 27 | 27 | 25 | 131 |
| Scribes who wrote one | 5 | 10 | 5 | 6 | 6 | 32 of 754 |
| Biographies of their own author | 2 | 5 | 3 | 3 | 2 | 15 of 43 |
| Guild adults with no goal in their life | 77 | 164 | 127 | 211 | 130 | 709 of 908 |

- **No recorded craftsman has made anything.** All 41 makers had been raised to make an object. Only 1
  object in 41 had a recorded master of the right trade in the same realm (by the realms at the end of the
  run). So turning the town's roll into a commission would not help: the wrong end starts it.
- 128 of the 146 masters lived in a place that was a town before they died, for about 2,270 master-years.
- Undertakings are 98% journeys: 8,965 of 9,104. Most succeed: 91% of finished pilgrimages, 74% of trade
  ventures. A goal that often fails would be new, apart from revenge (25%).
- **47% of adults (2,939) have no office, title, campaign, plot, quarrel, wound, claim, revenge or work**;
  62% of guild adults and 62% of scribes. The issue's 38% does not state its exact rule, so the two figures
  must not be compared. This rule is the baseline here.

## 3. Proposal

### Work starts from the person

A new file, `World/Commissions.cs`, called from `ArtifactSystem` in the opening season. Two new kinds, then
a third:

| Kind | Who | Sponsor or subject | Result |
|---|---|---|---|
| `Commission` | a recorded master whose trade makes objects | somebody with a reason, below | an `Artifact` |
| `Composition` | a scribe | somebody they know or served | a `Tome` |
| `Masterpiece` | a journeyman the company has just accepted | the company of the town | mastery, no artifact |

Each year, a master in a place of town size with no open goal may be asked for a work, if the town can
support the trade (`Crafts.Supports`) and has room. The town's existing roll stays, for the anonymous and
raised makers it serves today.

**The sponsor needs a reason the record holds.** The first that applies, in this order:

| Object | Sponsor |
|---|---|
| Regalia | the ruler, at the capital |
| Weapon, armour | an officer of the realm who fought within 20 years |
| Idol | a cleric of the town's faith |
| Jewel, garment | somebody of the town or court married within 5 years |
| Any but regalia | an office holder living in the town |

No sponsor, no commission. The sponsor's marriage, battle or office is stored as the motive.

**The subject of a book** is picked among the scribe's own ties: a patron, a mentor, a friend, close kin,
then the ruler under whom they lived. Never the scribe. Without anyone, nothing is begun. A lost treasure
of the realm is also a valid subject, which feeds #229: today almost no book names one.

### The years of work

- The time needed is drawn once: 1 to 4 years for an object, 2 to 6 for a book.
- Each year has a chance of progress, on a fork of the person, the goal and the year, exactly as journeys
  do (`World/Undertakings.cs:55`). A wound that prevents travel also costs the year.
- Every stage is a real step naming a person, a place or the finished work. `AddStep` already refuses
  anything else (`World/Undertakings.cs:643`).
- Success goes through `Treasures.Create`, with the maker and the sponsor. Nothing else creates objects.

| It ends when | Result |
|---|---|
| the work is done | succeeded; the sponsor owns it |
| the maker dies | abandoned, by the existing path in `World/Houses.cs:656` |
| the sponsor dies | the heir keeps the order or drops it, one roll; the new sponsor is a step |
| the town falls below town size, or loses the trade | failed |
| the maker moves away | failed |
| the deadline passes | failed |

An open commission counts against the town's limit of 3 objects, and an open book against the 12, or the
limits would be passed on completion. A person takes no second work for 10 years.

### What it leaves in a life

- Success: a `Triumph` memory for the maker, `Gratitude` for the sponsor, and a patron and client bond.
  `AddPatronage` takes its source event as a parameter; `BondCause.Undertaking` exists for this.
- Failure by the sponsor's death or refusal: `Humiliation` for the maker. By the maker's death: none.
- An apprentice of the trade in the town may gain a mentor bond on completion. A rival maker waits for
  later: nothing yet compares two masters.

### Authors

When a ruler, priest or merchant asks for a book and a recorded scribe lives in the town, the scribe is the
author and the other is the patron. With no scribe, today's rule stays.

### Masterpiece

Admission to mastery is a yearly roll (`World/Grades.cs:135`, `:404-414`). The roll stays as it is. When it
succeeds, the journeyman first makes a masterpiece for 1 to 3 years, and is admitted at the end or refused.
This gives a piece of work to every recorded master (230 in the panel) and creates no famous object.
It lowers the number of masters by the refusals, which must stay under one in five.

## 4. How often

First values, to be tuned on the five seeds. This is arithmetic from the table above, not a measurement.

| | Yearly chance | Begun, per world of 300 years |
|---|---|---|
| Commission, per master in a town | 1.5% | about 7 |
| Composition, per scribe | 0.2% | about 9 |

Target: at most half as many again objects and books as today, at least a quarter of works not finished,
and the 47% clearly lower. Commissions and books alone touch about 1 adult in 100, so they cannot move that
share much. The masterpiece is what moves it.

## 5. Export and viewer

- `UndertakingKind`: `Commission = 6`, `Composition = 7`, `Masterpiece = 8`. 4 stays retired.
- `ExportUndertaking` gains `productId`, absent until the work is done. The target is fixed when the goal
  opens (`Entities/FigureLife.cs`, `TargetId`), so it cannot name a thing that does not exist yet.
- One schema bump from 69 (`Serialization/WorldExport.cs:210`), to the next number free at merge.
- Events: the three existing `Undertaking*` kinds with a new `work` voice, in both languages.
- Person's page: "Their work" (with books), "Written about them", and the finished work linked from the
  goal. The last two read existing fields, so they also improve old worlds.
- `viewer/src/app/types.ts` and the biography code read the new kinds. An older export shows nothing more.

## 6. Determinism

- Same seed, same bytes. New rolls use forks named for the person and the year, never a shared stream, and
  candidates are walked in id order. So the order in which people are visited cannot change a result.
- **The history of a given seed changes**, from the first commission on: someone at work does not travel, a
  bond changes later choices, a book lets a town keep other trades. This is accepted.
- The golden fingerprint is regenerated once, with the reason written in the decision log.

## 7. Written peoples

Checked against `feature/custom-peoples`, `docs/dev/design-custom-peoples.md`.

- **No conflict with the lock.** No fact or prohibition concerns objects or books. A work is a small event,
  allowed in an era marked `minor`, and labelled Generated.
- **Names.** Casting renames people, and only repairs event data equal to the whole old name
  (`World/Houses.cs`, `Restyle`). So a goal must read "a crown for the ruler", with the person as a link.
  An object is named after its patron at creation (`World/Treasures.cs:62-73`) and is not renamed by casting
  either; more commissions make this visible more often. The fix belongs in that branch.
- **Planned reigns.** A cast ruler has a known last year. The commission does not look at it.

## 8. Tests

Only these: `LifeStoryTests`, `MakerTests`, `LevyTests`, `GradeTests`, `ExportTests`, the golden, and new ones.

- Every commission and composition names a sponsor or a subject, and a motive that is in the chronicle.
- No goal for the same person overlaps another, and none survives its owner.
- Sponsor dies, maker dies, town lost: one test each, on a small built world.
- A finished work exists, was made in the town of the goal, and names its maker and sponsor.
- No town passes its limits because of an open work.
- Panel report: works begun, finished, failed, years taken, objects, books, and the share of section 2.
- Viewer: both new lists, and an old export without `productId`.

## 9. Steps

| Step | Content | Size |
|---|---|---|
| 1 | Viewer: books in "Their work", "Written about them", "Written by" | S |
| 2 | The base: work stages, `productId`, wording, schema | M |
| 3 | Composition, and scribes as authors | M |
| 4 | Commission: sponsors, heirs, limits, bonds | M |
| 5 | Masterpiece | S |
| 6 | Measure on five seeds, tune, golden, decision log | S |

Overall L. Step 1 is useful alone and changes no history.

Risks: too many objects make none of them famous (the target and the limits hold it); craftsmen stop going
on pilgrimage (measure the 709 again, and pilgrimages by guild members); more chronicle lines (report them).

Links: #252 (skill) would change the chance of finishing. The book chain (#237 to #242) comes later: who can
read (#237) then decides who may compose, and #238 improves the text. Neither needs a change here.

## 10. Open choices

1. **How many more works?**
   - **A (recommended)**: at most half as many again as today. Recorded people get work, fame stays rare.
   - B: the same total. Each commission takes the place of an anonymous object. Fewest changes, few lives touched.
   - C: up to twice as many. More lives touched, each object matters less.
2. **Include the masterpiece?**
   - **A (recommended)**: yes, as step 5. It reaches the most craftsmen and adds no object.
   - B: no, only commissions and books, as in the issue's first slice.
   - C: yes, and one masterpiece in ten becomes a famous object.
