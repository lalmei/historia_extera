# Design: lost things, and the people who go after them (issue #229)

Status: **accepted**. Choices of section 9: the people of a new town may find what lies under it, rarely
and by chance, and quests go there too (1A); what a written people lost may come back unless its history
forbids it (2A).
**Coded** on `feature/lost-things`; section 10 lists what differs from the text below.
Read against `main` at `c6963b96`; line numbers checked again at `6c144f0`, after
[issue #144](design-issue-144-trades-that-make.md), whose base for goals it reuses. Paths are under
`src/HistoryEngine/` unless they say otherwise.

## 1. Goal

Things that were left behind should stay findable, and things that burned should not. A person can spend
years following a lost crown or book from one witness to the next. Most fail. What they learned stays on
record, so a later seeker starts further along. What comes back is the same object.

## 2. What exists today

| Fact | Proof |
|---|---|
| Losing an object keeps its name, maker and all its past owners | `Entities/Artifact.cs:386` |
| All losses look alike; only a phrase tells them apart | `Entities/Artifact.cs:70-73`, `:391`; `World/Treasures.cs:494` |
| A sack takes 65% of a town's objects away and loses the rest | `World/Treasures.cs:202` |
| Copies survive a sack at 55%, a fire at 60%, an abandonment never | `World/Warfare.cs:93`; `Systems/DisasterSystem.cs:49`; `World/Tomes.cs:572` |
| An abandoned town loses everything it held | `Systems/SettlementLifecycleSystem.cs:336`, `:340` |
| A robbery on the road can also lose something | `Systems/TravelSystem.cs:861` |
| `ArtifactFound`, `ArtifactDestroyed`, `ArtifactRecovered` have wording but are never produced | `Events/EventKind.cs:346-348`; `Events/Narration.cs:528-533`; no other use in `src/HistoryEngine` |
| A step of a goal must name a real place or entity | `World/Undertakings.cs:686-743` |
| A goal cannot lead to a ruin: a closed destination fails it | `World/Undertakings.cs:28-31`, `:747-751` |
| No route is searched to a ruin; the journey then falls back to a straight line | `World/Itineraries.cs:36`; `Systems/TravelSystem.cs:946` |
| A journey goal advances at each safe arrival, whatever was found there | `World/Undertakings.cs:233-238` |
| A town that once had a copy can never have another, even after losing it | `Entities/Artifact.cs:170-176`; `World/Tomes.cs:750` |
| A realm holds a reading again as soon as a work carrying it stands in one of its towns | `World/ClaimTransmission.cs:161-171`, `:215-234` |

### Measured

Seeds 2, 7, 11, 42 and 99, default settings.

**300 years are too short.** Only 19 objects and original books were left behind in a town, 18 of them in
seed 42, in its last 16 years. The rest of this section uses 600 years.

| 600 years | 2 | 7 | 11 | 42 | 99 | All |
|---|---|---|---|---|---|---|
| Objects and original books made | 40 | 164 | 82 | 103 | 145 | 534 |
| Lost | 9 | 46 | 27 | 32 | 70 | 184 |
| ...left in an abandoned town | 4 | 41 | 7 | 24 | 63 | **139** |
| ...in a sack | 1 | 2 | 17 | 6 | 0 | 26 |
| ...taken on the road | 4 | 3 | 2 | 2 | 7 | 18 |
| ...in a wildfire | 0 | 0 | 1 | 0 | 0 | 1 |
| Copies lost, of those made | 0 of 0 | 33 of 158 | 26 of 116 | 16 of 88 | 75 of 166 | 150 of 528 |
| Works with no exemplar left anywhere | 8 | 15 | 8 | 7 | 20 | 58 |
| ...carrying a reading of the sky | 1 | 5 | 0 | 0 | 4 | 10 |

- **Most lost things were left, not burned**, as the issue says: 139 of 184, and 129 of the 150 lost copies.
- **Most of them lie under a living town.** 124 of the 139 are in a place where a new town was later
  founded on exactly the same spot, within 0 to 138 years. The issue pictures an empty ruin; that is
  the rare case. The new town has its own id, and the old one stays abandoned.
- **People are good leads.** 25 years after the loss, 94 of 132 things still have a living adult descended
  from an owner or the maker.
- **Books are poor leads.** Only 5 of 139 things are named in another work that outlived the loss or came
  after it. But 136 have a work that names the town where they lie.
- **Trails are short.** 64 of the 139 were only ever in one place.

## 3. Proposal

### Three fates

`LossFate`: `Destroyed`, `LeftBehind`, `Taken`. Written at the moment of loss, on the last entry of the
provenance and on the copy. The phrase stays, for reading only.

| Cause | Fate |
|---|---|
| Fire, lava | `Destroyed` |
| Abandonment | `LeftBehind` |
| Sack | one roll per thing, half and half, on a fork of its own |
| Robbery on the road | `Taken` |

`Taken` things are out of reach for now: nobody in the record knows where they went, and inventing a place
would break the rule of the issue. `Destroyed` things produce `ArtifactDestroyed`, the others `ArtifactLost`.
The place where a thing lies is its last town in the provenance.

### Who leaves, and why

A new kind of goal, `Quest`. Each year, each thing left behind with nobody after it may find a seeker, on a
fork of the thing and the year. The seeker needs a tie the record holds, in this order:

1. descendant, child or spouse of an owner, of the maker, or of the person a book is about;
2. somebody with a bond to one of those people;
3. for a relic, a cleric of its faith; for a book, a scribe living where a work names it.

The first group with somebody free and fit decides; within it, the lowest id. A copy is sought only when no
exemplar of the work is left anywhere. The motive is the tie.

### The trail

The seeker does not know what the reader knows. They start from the last thing their own tie proves:
"my grandmother owned it, here". Each year they may take one journey, of three sorts:

| Leg | Where | What it gives |
|---|---|---|
| **Ask** | the home of a living person tied to a later owner | that owner's part of the story |
| **Read** | a town with a surviving work that names the thing | where it was when the work was written |
| **Go** | a town where it was once kept | where it went next |

Each leg is a real journey with its dangers, and one step naming the person, the work or the place. When the
steps reach the last known town, the next journey is a search there. At least one `Ask` or `Read` must come
first: nobody finds a thing by walking straight to it.

**Nothing hidden.** How far a trail has gone is worked out again from the steps of every quest for the same
thing. A new seeker starts from the furthest point already reached and does not ask the same person twice.
Each recorded search of a place raises the chance of the next one there, because it shows where not to look.

| A quest ends when | Result |
|---|---|
| the thing is found | succeeded |
| the 12 years run out, or no lead is left | failed, the steps stay |
| the seeker dies, on the road or not | abandoned, the steps stay |
| somebody else brings the thing back | failed |

First values: 0.5% per thing and year to find a seeker; a first search succeeds one time in five, plus one in
ten per earlier search, at most half. The panel waits about 26,500 thing-years, so roughly 25 quests per
world of 600 years. This is arithmetic, to be tuned; the target is one quest in five bringing something back.

### Reaching a ruin

- A quest may end in an abandoned town, or in the new town on the same spot. The step names the old one,
  since that is where the thing was left; the journey goes to the living one, by its roads.
- With nobody there, the journey uses the straight-line time that already exists. No one can settle in a
  ruin: `CanStay` already refuses it.
- A quest gets its own `JourneyKind`, with the danger of a pilgrimage. A leg advances the goal only if it
  taught something, so quests do not use the arrival rule of the other journeys.

### Bringing it back

- **An object or an original book** is the same object. `Artifact.Recover` clears `LostYear` and adds the
  return to the provenance, which then shows the loss, the gap and the return. It goes home with the seeker,
  who owns it. The limits on what a town holds do not apply, as for plunder today.
- **A copy** is a new copy record, whose source is the old town. The lost one stays lost. It is allowed past
  the copy limit, and in a town that lost its copy; `CopyTo` keeps both refusals for ordinary copying.
- **A reading** comes back by itself: `ClaimTransmission` rebuilds holdings from works each year. No roll and
  no new rule. One caution: `LossCause` (`World/ClaimTransmission.cs:306-310`) takes the first lost copy of a
  town, so a town that lost two would quote the older reason. The seeker therefore takes a copy to the
  capital when home already has a lost one.
- A quest gives `ArtifactRecovered`. If the chance find of section 9 is chosen, it gives `ArtifactFound`.

## 4. Export and viewer

- `lostFate` on a copy and `fate` on a provenance entry; `UndertakingKind.Quest = 9`; a new `JourneyKind`.
- One schema bump, to the next number free at merge (70 after #144, `Serialization/WorldExport.cs:212`).
- Artifact page: "Burned", "Left at ..." or "Taken" instead of "Lost" (`viewer/src/app/views/EntityPages.tsx:1434`),
  and a panel "Those who looked for it", with each trail. It is built from the goals, so nothing is stored twice.
- Person's page: the goal shows like any other. Today only its last three steps appear
  (`viewer/src/app/views/FigurePage.tsx:1646`); a quest needs all of them. Links and buttons are reachable
  by keyboard.
- An older export has no fate and no quest: the page says "Lost" as today and shows no panel.

## 5. Determinism

- Same seed, same bytes. New rolls are forked on the thing, the seeker and the year, never on a shared
  stream; in a sack, `Loot` keeps its own draws in the same order (`World/Treasures.cs:189`).
- **Step 1 alone changes no decision**, only what is written about a loss.
- **From the first quest on, the history of a given seed changes**: a traveller may die, a relic pulls a town
  to its faith again (`Systems/ReligionSystem.cs:208`), a book lets a town keep other trades
  (`World/Crafts.cs:651`), a relic can cause a war (`Systems/DiplomacySystem.cs:582`). This is accepted.
- The golden is seed 42 at 300 years, so step 1 already changes it.

## 6. Written peoples

Checked against `feature/custom-peoples`, `docs/dev/design-custom-peoples.md`.

- **Written losses feed quests.** A `townLost` fact goes through the ordinary abandonment
  (`Peoples/HistoryLock.cs`), so what the town held becomes findable. The history of the town is not touched.
- **The possible conflict is a text that says something was never found again.** The pack cannot name an
  object today, so the check would not see it. Section 9 offers a prohibition.
- **Cast people** are safe on the road: the branch already spares them in `TravelSystem`. A quest may still
  keep a future ruler busy, which changes nothing in the reign.
- Goals must not contain a person's name, for the reason given in the design of #144.
- Quests are Generated content, small enough for an era marked `minor`. A relic brought back belongs on the
  tension sheet, as an open quarrel between the old owners and the new.

## 7. Tests

Only these: `ClaimTransitionCauseTests`, `ClaimTransmissionTests`, `LifeStoryTests`, `TravelTests`,
`ExportTests`, the golden, and new ones.

- Every loss has a fate, and no quest ever aims at something destroyed or taken.
- Each step names something real, and an `Ask` or `Read` comes before every find.
- Built world: a first quest fails, a second starts from its leads and succeeds.
- Built world: the last work carrying a reading is lost, comes back, and the realm holds the reading again.
- A recovered object has a gap and a return; a recovered copy leaves the lost one lost.
- Five seeds at 600 years, reported before and after: quests, failures, returns, second attempts, returned readings.
  Only 10 works in the whole panel can return a reading, so the built world proves it and the panel only reports it.
- Viewer: the panel, the three words, and an old export.

## 8. Steps

| Step | Content | Size |
|---|---|---|
| 1 | Fates, `ArtifactDestroyed`, export, artifact page | S |
| 2 | Return of an object and of a copy, with built tests | S |
| 3 | The quest: seeker, trail, search, journeys to old towns | L |
| 4 | Later seekers start from earlier leads | M |
| 5 | Viewer: trail, seekers | M |
| 6 | Chance finds, if chosen | S |
| 7 | Measure on five seeds at 600 years, tune, golden, decision log | S |

Overall L. Steps 1 and 2 are useful alone.

Risks:

- **Nothing to see in a 300-year world.** Four of the five seeds left at most one thing behind by then.
- **Few book leads.** #144 helps, by letting a scribe write about a lost treasure.
- **Royal descent.** Crowns pass through many owners, so old houses would supply most seekers. Report who leaves.
- **Cost.** Looking for descendants walks the family tree. It is done only for a thing whose yearly roll succeeded.

## 9. Open choices

1. **A new town stands on the old one. Can its people find what lies there?**
   - **A (recommended)**: yes, rarely, by chance, and quests go there too. It fits 124 cases in 139, and it
     gives `ArtifactFound` its use. The town keeps the thing.
   - B: no, only a quest finds it. Simpler; a town may live for centuries above a crown without knowing.
   - C: no, and what lies under a new town is gone for good. Very few quests would remain.
2. **Can something lost by a written people come back?**
   - **A (recommended)**: yes, unless its history forbids it, with a new prohibition `Recovery` for a period.
   - B: never, for anything a written people owned. Safest for the text, but removes quests from those worlds.
   - C: yes, always. Nothing to code, and the author watches for contradictions by hand.

## 10. As coded

What differs from sections 3 to 7, and why.

- The page says **Destroyed**, not "Burned": lava and a broken town are not always fire.
- `LossCause` now quotes the latest copy a town lost. The seeker therefore always brings a copy home, and
  the detour by the capital in section 3 is not needed.
- **One search ends a quest.** After it no lead is left.
- **Rulers, regents and people of 55 or more do not go.** Without the age limit the lowest id in a family
  was its oldest member, and 36 of 131 quests ended in the seeker's death.
- Somebody who already lives on the spot is not sent; they can only come on the thing by chance.
- Owners and makers who are still alive can be asked, but are not sent themselves.
- A bond counts when its affection is positive. An itinerary does not count as a book naming the thing.
- `Go` needs somebody living in the old town, since the knowledge comes from its people.
- Copies carry `recovered`; steps carry `leg` and `leadId`. All of it is schema 71.
- A chance find has 0.05% a year for each thing with a living town on its spot, and ends any search for it.

**Where the prohibition `Recovery` goes.** `LostThings.Sought` (`World/LostThings.cs`) is the only place
that says whether a lost thing may return, and quests (`Quests.Begin`, `Quests.Next`, `Quests.NoteJourney`)
and chance finds (`LostThings.Unearth`) all ask it. When this branch meets `feature/custom-peoples`, give
`Sought` the world and the year, and return null when a former owner's people forbid `Recovery` in that
year. A quest already under way then ends at its next step, but with the reason "somebody else had found
it", so `Quests.Next` needs a second reason for that case. `NoteJourney` runs in the year of `Next`, so it
gets the same answer. Not coded here, because written peoples do not exist on this branch.
(Built since: `Prohibition.Recovery` in `Peoples/AuthoredHistory.cs`, read by `World/LostThings.cs`.)
