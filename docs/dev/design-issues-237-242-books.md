# Design: books, their readers and their houses (issues #237, #241, #242, #238, #239, #240)

Status: **accepted on 2026-12-24**, with the choices of section 10. Not built unless a step says so.
(Since then literacy, #237, and manuals, #240, have been built too: `World/Literacy.cs` and `World/Manuals.cs`. Section 2 describes
the code before this work. For the present rules see [Works, books and knowledge](../simulation/works-and-knowledge.md).)
Read against `design/books-chain` at `6c144f0`, which contains the finished issue #144. Paths are under
`src/HistoryEngine/` unless they say otherwise. The issues are listed in the order they are built.

Every rate and size marked *estimate* is arithmetic on exported worlds. No rule below has been run in the
engine yet.

## 1. Goal

Today a world writes books, copies them and loses them. Nobody reads them, they live nowhere, and the people
who write them have no career. After this chain, a reader of a world would see:

- how many people in a town could read, year by year, and how a sack set that back (#237);
- a library founded by a named person, which fills up, and which can burn in one night with everything in it
  (#241);
- a scribe who became keeper of that library, under the title their own realm uses (#242);
- a life that says what somebody wanted and what changed them, and a thin one that admits it knew little (#238);
- a person dead for two centuries of whom three books say three different things (#239);
- a siege manual by somebody who was at the siege (#240).

## 2. What exists today

| Fact | Proof |
|---|---|
| A book has at most 5 copies, whatever the world | `World/Tomes.cs:29` |
| A town begins no book past 12. Copies that arrive are not checked | `World/Tomes.cs:39`, `:213`, `Distribute` `:428-468` |
| How far a book can spread is fixed once, when it is written | `World/Tomes.cs:103`, `CopyLimit` `:596-633` |
| The yearly chance of a copy runs from 0.10 to 0.32 | `World/Tomes.cs:663-678` |
| The route score only chooses *where* one book goes next, not *whether* it goes | `World/Tomes.cs:686-748` |
| A copy needs a bookbinder at one end | `World/Tomes.cs:487-523` |
| A scriptorium is a monastery in the town, or a lone one in its region. It has no record | `World/Tomes.cs:807-833` |
| A biography is six flat sections | `World/Tomes.cs:1466-1617` |
| Late memory is one hedging paragraph, for somebody dead 40 years or more | `World/Tomes.cs:1597-1609`, `Misremembers` `:1198` |
| A campaign account already moves years and numbers | `World/Tomes.cs:1666-1781` |
| A scribe's own book is a goal of several years, begun at 0.003 per scribe and year | `World/Commissions.cs:77`, `:671-701` |
| Nobody whose life is already written can be written about by a scribe | `World/Commissions.cs:706-710`, `:780-788` |
| A sack or a fire rolls each copy on its own, one event each | `World/Warfare.cs:93`; `Systems/DisasterSystem.cs:49`; `World/Tomes.cs:567-593` |
| A holy site has a founder's year, a seat and a description, but no end | `Entities/HolySite.cs:6-13`, `:152` |
| Soldiers have a ladder with cultural titles | `World/Ranks.cs:46`, `:218-250`; `Entities/Culture.cs:263-314` |
| Crafts have a second ladder. The ranks pattern is no longer "used once" | `World/Grades.cs:70-301` |
| A test holds that a military career only ever rises | `HistoryEngine.Tests/RankTests.cs:92` |
| A practice holding has no verdict, evidence or register, on purpose | `Entities/Practice.cs:50-59` |
| Yearly curves exist per town, population included. A new one needs no viewer change | `Systems/Simulator.cs:413-461`; `World/SeriesLog.cs:16-18` |
| The engine has a second biography writer, already bounded by a year. Only tests call it | `Biography/BiographyBuilder.cs:42`; `HistoryEngine.Tests/BiographyTests.cs` |
| That writer lists plots without asking whether anybody knew of them | `Biography/Evidence/EvidenceExtractor.cs:357`; `Entities/FigureLife.cs:1436` |
| The viewer compares campaign accounts and grades none | `docs/dev/historiography.md`; `viewer/src/app/historiography.ts` |
| Book text is shown as stored, in English | `viewer/src/app/views/EntityPages.tsx:1513-1525` |

### Measured

Default settings, 300 years, seeds 2, 7, 11, 42 and 99.

| | 2 | 7 | 11 | 42 | 99 | All |
|---|---|---|---|---|---|---|
| Books | 15 | 36 | 25 | 47 | 28 | **151** |
| Copies ever made | 0 | 48 | 36 | 57 | 47 | 188 |
| Most works in one town, copies included | 4 | 9 | 14 | 20 | 11 | |
| Towns with a scriptorium | 0 | 9 | 5 | 1 | 5 | 20 |
| Learned patron, peace, 900 people, 5 works | 0 | 5 | 5 | 5 | 4 | 19 towns |
| The same with 8 works | 0 | 2 | 3 | 3 | 1 | 9 towns |
| Sacks | 6 | 9 | 7 | 4 | 5 | 31 |
| People with two written lives or more | 0 | 2 | 1 | 1 | 3 | 7 |

- Only 2 of the 31 sacks hit a town with three books or more. At 600 years it is 10 of 95.
- 72 biographies about 64 people. Half are under roughly 270 to 415 characters, by seed.
- 48% of all scribe-years are spent in a town holding a book that names somebody dead for 50 years.
- At 600 years: 407 books, 568 copies, and up to 28 works in one town.
- All books together are 256 KB of 82 MB of world files: 0.3%.

### What this relies on from issue #229

#229 is assumed to land first. This chain uses four of its parts: the fate of a lost thing (`LossFate`:
destroyed, left behind, taken); copies that can be recovered; the rule that a quest starts by reading a
surviving work that names the thing; and `UndertakingKind.Quest = 9`, so new goals here start at 10. If #229
changes shape, only the loss part of #241 has to be read again.

## 3. Issue #237: who can read

**Asks**: a literate share for each town, derived from facts, that decides copying and readership.

**Mechanism.** Each town has a *target* share, computed from what is there, and a *current* share that moves
towards it by 2% of the gap each year. The issue asks for a derived number that also moves over decades. A
number computed fresh each year would jump, so the current share must be kept, as a town's fortunes are. It
is not a setting and nobody can tune it.

First values for the target, to be tuned:

| Part | Value |
|---|---|
| Tier, from hamlet to city | 0.01, 0.02, 0.05, 0.08 |
| Trade town; craft or shrine town | +0.03; +0.02 |
| Capital; monastery in or beside it | +0.03; +0.04 |
| Resident scribes, up to 4 | +0.01 each |
| Books present, up to 8 | +0.005 each |
| All of it, by the realm's learning | × (0.5 + learning) |

*Estimate* at year 300: a middling town 7 to 10%, the highest 14 to 25%, a whole world 10 to 15%.

- **A sack** lowers the current share at once, by the share of people lost: clerks flee first. The target
  falls too if books or a house were lost. The way back takes decades.
- **Copying.** `CopyLimit` and `AnnualCopyChance` take the readers of the place instead of their fixed
  additions. The flat ceiling of 5 becomes one copy per 400 readers in the realm's towns, from 1 to 8. The 8
  stays as a guard on file size, with that reason written beside it.
- **One person.** Whether a given person reads is asked only when #240 needs it: the town's share times a
  factor for their trade, rolled on a fork named for the person. It is stored nowhere.
- **Where it runs.** Inside the opening-season pass of `ArtifactSystem`, not in a new system.

**Data and export**: one number per town, exported as a yearly curve, `literacy`. No new event.

**Viewer**: the curve appears by itself; its label needs English and French. A book's page gains
"Who could read it": the towns that held it in the chosen year, with people × share. The viewer computes it
from copies and curves, so nothing is stored per book.

**Left out**: schooling (#241 does it), any effect on war or wealth, a list of literate people, and changing
the copy limit of a book already written.

## 4. Issue #241: libraries and universities

*Built on 2026-12-24. What it measured, and where it departs from this section, is in the decision log.*

**Asks**: places founded to hold books and teach, which raise literacy, hold more books, and can burn.

**Mechanism.** A new record, a *house of letters*, shaped like a holy site: kind, name, seat, region, patron,
founding year, and a description composed once at founding. It adds what a holy site lacks: an end year and
a cause. Three kinds:

| Kind | Grounds for founding | Works a town may hold |
|---|---|---|
| none | | 12, as now |
| Monastery library | A monastery of 20 years whose town holds 2 works | 20 |
| Library | Town of 900, 5 works, realm at peace, a learned resident ruler, governor or high officer | 30 |
| University | City, a library of 25 years, 8 works, peace, a learned patron | 40 |

- **Founding is a goal, not a rate.** It uses #144's goals of several years. The patron decides once per
  town, more likely the more learned they are. The work can fail, wait for an heir, or stop at a war.
  *Estimate*: 10 to 19 libraries over the panel at 300 years, and 0 or 1 university per world.
- **The limit counts copies too.** Today only originals begun in the town are held to 12, and one town already
  reaches 20. A full town receives no more copies. This is the one place where a town without a library could
  hold a little less than now.
- **The scriptorium's advantages move onto the monastery library.** A monastery without one gives none.
- **Pull.** In the route score a library is worth 1.6 and a university 2.0, against 0.8 for a scriptorium now.
- **Literacy.** A library adds 0.04 to the target, a university 0.09. The gain is slow, and is lost slowly.
- **Loss.** A town with a house rolls once, at the odds the event already uses: 0.45 in a sack, 0.40 in a
  fire. If the roll fails the house ends, and part of its works is destroyed under **one** event that names
  them and says how many were saved. The share saved is drawn for each disaster, evenly from none to all, so
  half on average; which works those are is drawn too. A saved work stays in the town, outside any house. If
  that leaves the town above its own limit, it keeps them, and takes no more. Each lost copy keeps its own
  lost year and fate, but writes no event of its own. Looting comes before, so a
  book carried off survives. An abandoned town leaves its works behind, which #229 can then look for.
  A house founded there later is a new record.

**Events**: house founded, house lost. **Export**: a list `houses` with its own id prefix, and `houseId` on a
copy or book kept there. A new entity kind, added after `HolySite = 12` (`Core/EntityKind.cs`).

**Viewer**: a page and a list for houses, a panel on the town page, a mark on the map, and the lost works
listed on the loss event. English and French for kinds, events, columns and page text.

**The deliberate decision the issue asks for**: this is a record for learning only (section 10, choice 3).

**Left out**: upkeep, budgets, other public buildings, teaching between two named people.

**Limits to accept**: seed 2 has no copies and no town with 5 works, so it founds no library in 300 years. The
great fire of a library will be rare at 300 years and is mostly a sight of longer worlds.

## 5. Issue #242: a ladder for letters

*Built on 2026-12-24. What it measured, and where it departs from this section, is in the decision log.*

**Asks**: graded rungs with the realm's own words, upper rungs that need a house, and weight for the author.

| Rung | Needs | Places |
|---|---|---|
| Copyist | the scribe's trade | open |
| Secretary | 8 years, and a town | open |
| Keeper | a library of either kind | 1 per house |
| Master | a university | 3 per house |
| Rector | a university | 1 per house |

- **Beside the ranks, not a copy of them.** Same shape as `World/Ranks.cs`: a promotion needs an empty place,
  time served and some renown. Titles come from `Culture`, next to `RankTitle`, by form of government. A
  monastery may use its own word.
- **A post can end.** When the house burns, or its keeper moves away, the post closes with a year and a cause,
  and the person falls back to Secretary. The step on the record stays. This is what makes "ended below
  their peak" possible. It departs from the military rule that a rank is never laid down, so it needs its own
  record type and leaves `RankTests` alone.
- **Lower rungs decide nothing.** They write no event and change no roll. So a world without libraries keeps
  the history it had after step 2, and only gains the two lower titles on its scribes' pages.
- **Weight of the author.** The book stores the author's title and house as they were at writing. A Keeper adds
  0.02 to the yearly chance of a copy, a Master 0.03, a Rector 0.04, inside the existing clamp.

**A conflict with the issue.** It wants standing to act "through the existing route scoring". That score
compares destinations for one book. A bonus for the author would be the same for each, and change nothing.
The yearly copy chance is the existing number that can do the job.

**Events**: one for Keeper and above, one for a post lost. **Export**: `letters` on a person: rung, title,
house, from, to, cause. `authorTitle` and `authorHouseId` on a book.

**Viewer**: the person's page shows the career as it shows a military one; a book reads "by the keeper of the
library of Dunmere". Titles need French words.

**Left out**: schools of thought, rivalries between scholars, mentors.

## 6. Issue #238: a life that reads like a life

**Asks**: a richer biography that says nothing which was not known in the year it was written.

**Mechanism.** The engine already has the needed parts in `Biography/`: evidence, themes, turning points and
prose, bounded by a year. The book will be composed with them. The viewer's own page keeps its own code, and
the shared fixtures in `testdata/biography-signatures.json` keep the two in step. Neither becomes the other's
library.

- **Not "after" but "secret".** A book is composed live in its year, so the engine holds no later fact.
  The real risk is private facts. The writer needs a filter: a plot counts only from the year it became
  public, and a private grievance or betrayal only if an event told of it.
- **Sections**: where they came from, what they wanted, the turning points, the people around them, offices and
  standing, and a closing word on how the writer knew.
- **What the writer had to go on** decides the quality:

| Basis | When | Turning points | Errors |
|---|---|---|---|
| Witness | the writer had a tie to the subject | up to 4 | few |
| Record | the town holds works naming the subject | up to 2 | some |
| Hearsay | neither | 1 | many |

- **Errors** use the existing `Misremembers`: a year moved, a motive swapped for another of the subject's own
  possible motives, a companion left out. The text says "it is said" where the basis is weak, and a hearsay
  life says plainly that little was known.
- **References grow.** Every person, place and event named is a reference, which also gives #229 more to follow.

**Data and export**: `basis` on a biography. No new event, no new kind of book.

**Viewer**: one line, "Written from memory, from records, or from hearsay". Old books have no basis and render
as today. The French of the book itself is a cost: sentences are translated by patterns on the branch
`feature/fr-completion`, which is not merged. Each new sentence needs its pattern, or it shows in English.

**Left out**: the viewer's page, new kinds of book, and rewriting old books.

**Built on 24 December 2026**, with two differences. The prose of `Biography/` is not reused, because it speaks to
a reader outside the world; its evidence, rules and selection are. A town whose only works on the subject were
themselves hearsay stays at hearsay.

## 7. Issue #239: legends

*Built on 24 December 2026. What it measured, and where it departs from this section, is in the decision log.*

**Asks**: books about people nobody alive remembers, only where a book names them, and which drift.

**Mechanism.** When a scribe begins a book of their own (#144), two in five look first at what their town
holds. The subject is somebody dead for 50 years or more who is named in one of those works. The choice is
weighted by how many works and copies *in that town* name them, never by the office they held.

- **No line, no book.** If no work in the town names the person, the scribe cannot choose them.
- **Drift.** A retelling starts from what the *earlier book* said, not from the true record. Each biography
  therefore stores a few small told facts: a date, a motive, a companion, an outcome. A retelling moves one or
  two and may add something from its own realm's records. The third account drifts from the second.
- **A second life is allowed.** #144 forbids it for a good reason: a second life was only a copy. It stays
  forbidden within 50 years of the last one. After that the new book is a different account.
- **Only retellings remain** is worked out, never flagged at writing: follow each book's sources back, and see
  whether any account from a witness or a record still survives in some town.
- **Never graded.** No field or sentence says true or false. The viewer states what survives, not who is right.

**Data and export**: `sources` (the works at hand) and `told` on a book. The motive of the goal is the event of
the book that was read, so the rule that every motive is in the chronicle still holds. No new event.

**Viewer**: the person's page gains "What was later written", apart from what they did, with the accounts side
by side as campaign accounts are now, and one line when only retellings remain. English and French.

**Left out**: tales without a book, cults and saints, forgery, and any effect of fame on events.

*Estimate*: about 75 books are begun by scribes over the panel, about half in a town with a possible subject,
so about 14 legends. They replace other books by the same scribes. They do not add to the total.

## 8. Issue #240: books that teach a trade

**Asks**: somebody writes what their own record shows they know, if they can write.

| Kind | Who may write it | Names |
|---|---|---|
| Siege manual | a captain or higher present at a siege | the sieges, the towns, the commanders |
| Craft manual | a master of 10 years | the craft, the works made, the town |
| Route book | a merchant with 3 good ventures | the roads, the towns, the goods |

- **One try in a life.** After 45, a qualified person who can read (section 3) decides once whether to write.
  Then it is a composition like any other: it takes years and can fail. The scarcity comes from who can read.
- **The route book replaces the itinerary** when the merchant qualifies, so it adds no book.
- **What it teaches** is a small record of its own: the art, and the engagements, roads or works behind it. It
  has no verdict and no register. It does not teach a town a craft: that would change outcomes.
- **Named for its author**: "The Siegecraft of Tobbin". It is not listed under "Written about them".
- It is copied and lost like any other book.

**A conflict between issues.** #240 asks for a "Practice-register claim". `DESIGN.md`, #210 and the comments on
`ClaimRegister` (`Entities/FigureLife.cs:480`, `:523-526`) say a claim must not be widened to cover what people
can *do*. A separate record gives what #240 wants, a practice no sky verdict can reach, and breaks no rule.

**Export**: three new kinds of book at the next free numbers, and `teaches`. No new event kind.
**Viewer**: labels, section headings, and a panel "What it teaches". The Practice column of the Knowledge page
is filled by the unmerged branch `feature/practice-holdings`; manuals join it once that lands.

**Left out**: effects on sieges, crafts or building; skill levels; new trades.

*Estimate* over the panel: 184 officers × 7% who read × 0.42 is 5 siege manuals; 160 masters × 20% × 0.42 is 13
craft manuals. The 0.42 is 0.6 to decide and 0.7 to finish.

## 9. Order, rules, tests and risks

### Order of work

| Step | Content | Size | Worth alone |
|---|---|---|---|
| 1 | #237 literacy | M | A curve per town, and a number of readers per book |
| 2 | #241 houses: record and founding; limits and pull; loss; pages | XL, in 4 commits | The most visible: places to visit, and to lose |
| 3 | #242 letters | M | Careers for some 770 scribes. Upper rungs need step 2 |
| 4 | #238 lives | L | Better books in every world. Needs none of steps 1 to 3 |
| 5 | #239 legends | L | Needs step 4 |
| 6 | #240 manuals | M | Needs step 1 only |
| 7 | Five-seed report, tuning, decision log | S | |

Steps 4 and 6 can move earlier if wanted. Steps 1 and 2 should stay together in one release: literacy without
anything to raise it is a flat curve.

### Rules

- **Same seed and settings, same file.** Every new roll uses a fork named for the person, town or house, and
  the year. Candidates are walked in id order.
- **No `Dictionary` or `HashSet` in `Systems/`.** The logic goes in `World/`, without depending on their order.
- **The history of a given seed changes** at each step but the viewer ones. The golden fingerprint is made again
  once per step, with the reason in the decision log.
- **Ceiling on books: 196** over the five seeds at 300 years, the ceiling set by #144 (now 151). Legends and
  route books replace others, and manuals add about 18. So about 170 is expected.
- **Ceiling on copies: 320**, raised from 290 once the chain was joined, over the same panel, against 188 now. This is a new one, since #237 frees a limit.
- **Size.** *Estimate* per world at 300 years: literacy curves 30 to 80 KB, houses about 1 KB each, letters
  under 40 KB, books three times longer about 100 KB. Under 2% in all, on files of 14 to 19 MB. At 600 years
  the curves are up to 360 KB, or 0.5%.
- **Schema.** The export is at 70 here and 71 on the #229 branch. Each step takes the next number free at merge.
- **Written peoples** (`feature/custom-peoples`). Houses and books are small Generated events and touch no fixed
  fact. Casting can rename a person later, so a goal's text says "a library for the town" with the person as a
  link. Book text stores the names of its day, as now.

### Tests

Only these: `CommissionTests`, `FlavourTests`, `BiographyTests`, `ExportTests`, `DeterminismGuardTests`, the
golden, new ones, and the viewer tests for works, biographies, historiography, compatibility and translation.
`FlavourTests.TomeCirculationIsCommonButBounded` expects at most 5 copies and must change with step 1.

| Step | Measurable target, five seeds, 300 years |
|---|---|
| 1 | Share always between 0 and 1. Sacked towns end lower than similar unsacked ones; the gap is reported |
| 2 | At least 6 libraries, none without its grounds. Towns with a house hold at least twice the works of others of their tier. As many towns hold a book as before, within 10%. One event per burned house |
| 3 | No Keeper, Master or Rector without a living house. Places never exceeded. Share who end below their peak reported |
| 4 | No event in a book later than its year, and no secret plot, for every book. Average references above the 11 to 13 of today. All three bases appear |
| 5 | Every legend has a source that was in the town. One seed gives three accounts of one person that differ on a date, motive or companion. A word list holds that no text grades an account. Remembrance against copies, and against rank, is reported |
| 6 | Every manual rests on a siege, craft or road in its author's record. 5 to 30 in all. No verdict anywhere |

The burning of a library is too rare to count on in five seeds. It gets a small built world.

### Risks

- **A loop.** Books raise literacy, literacy raises copies, copies raise literacy. The cap of 8 books in the
  target, the cap of 8 copies and the town limits hold it. The 600-year runs must be checked too.
- **Everything in one town.** A strong pull can empty the rest. The 10% target above guards it.
- **Rare things stay unseen.** Universities and great fires may not appear in a short world.
- **Repetition.** Longer lives show repeated sentences sooner. Read 20 books by eye before accepting step 4.
- **Secrets.** One missed filter lets a book reveal a plot. The test covers every book, not a sample.
- **French.** Two unmerged branches touch the same pages. New sentences without a pattern show in English.
- **#229 is still moving**, and step 2 rests on its loss record.

## 10. Choices made

1. **Books in a world**: about as many as now, never above the ceiling already set (196 in the five test
   worlds, 151 before this chain). The new kinds mostly take the place of ordinary ones.
2. **A library that burns**: part of it is saved, at random. Each disaster draws the share saved, half on
   average, and which works those are. So one fire is a scare and another is the end of everything.
3. **Libraries are a thing of their own**, not the first of a general record for public buildings.
4. **Three trades may write what they know**: soldiers on sieges, master craftsmen on their craft, merchants on
   their roads.
