# Design: show which town knew which craft (issue #210)

Status: **built** on `feature/practice-holdings`, with the recommended option (A) for both choices of
section 11: an author's list of starting crafts is left for later, and this has its own branch from `main`.
Read against `main` at `c6963b96`. Engine paths are under `src/HistoryEngine/`, viewer paths under `viewer/src/app/`.

## 1. Goal

The engine already knows which town holds a learned craft, since when, who brought it and how it was
lost. The world file and the viewer do not say so. The issue was narrowed by its author to three things:

1. export the holdings;
2. fill the empty Practice column of the Knowledge page, with a reading for a town and for a realm;
3. measure the six learned crafts over 1,000 years on seeds 2, 7, 11, 42 and 99.

The third is done here (section 3). No tech tree, no level, no score: that prohibition stands.

## 2. What exists today

| Fact | Proof |
|---|---|
| A holding has a craft, a start year, an origin, a carrier, a source town, a lost year and a cause | `Entities/Practice.cs:59` |
| Holdings are kept on the town and never deleted; a craft learned again is a second holding | `Entities/Settlement.cs:257`; remarks on `PracticeHolding` |
| Six crafts are learned: goldsmith, glassblower, shipwright, dyer, apothecary, bookbinder | `World/Practices.cs:220` |
| They start at founding capitals, follow trade routes, move with a person, or arise in place | `World/Practices.cs:233`, `:357`, `:395`, `:422` |
| They are lost to a heavy sack, to abandonment, or to 30 years without a market | `World/Practices.cs:289`, `:324`, `:336` |
| A realm holds nothing; what it can make is worked out from its towns | `World/Practices.cs:300` |
| A town that changes hands keeps its crafts, and no arrival is recorded | `World/Practices.cs:519` |
| The settlement record in the export has no practices | `Serialization/WorldExport.cs:686` |
| The Knowledge page has a Practice column that no data reaches | `knowledge.ts:52`; `views/Knowledge.tsx:133` |
| That page stops early when a world has no claims about the sky | `views/Knowledge.tsx:70` |
| Knowledge cells hold claims only | `knowledge.ts:143`, `:284` |

**Why the events are not enough.** `PracticeArrived` and `PracticeLost` are exported, but the source town is
given by name, not by id, and the origin only shows through an English phrase ("at its founding")
(`World/Practices.cs:491-497`). Rebuilding holdings from them would mean parsing prose.

## 3. Measurements

Default settings, five seeds, holdings read from the finished worlds. How they were taken is in section 10.

Sum of seeds 2, 7, 11, 42 and 99 at **1,000 years**:

| Craft | Founding | Arose | Carried | Followed a route | Lost: abandoned | Lost: sacked | Lost: decline | Held at the end |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Goldsmith | 22 | 0 | 9 | 579 | 189 | 64 | 70 | 287 |
| Glassblower | 10 | 0 | 3 | 42 | 17 | 4 | 6 | 28 |
| Shipwright | 5 | 5 | 1 | 15 | 7 | 2 | 2 | 15 |
| Dyer | 8 | 0 | 8 | 179 | 70 | 10 | 16 | 99 |
| Apothecary | 18 | 0 | 12 | 541 | 183 | 50 | 55 | 283 |
| Bookbinder | 20 | 26 | 1 | 196 | 91 | 19 | 18 | 115 |
| **All** | **83** | **31** | **34** | **1,552** | **557** | **149** | **167** | **827** |

By seed, all crafts together:

| Seed | Arrivals | Lost | Held at the end | Towns that ever held one / all towns | Held under more than one realm |
|---|---:|---:|---:|---:|---:|
| 2 | 41 | 30 | 11 | 11 / 36 | 14 |
| 7 | 666 | 293 | 373 | 244 / 334 | 47 |
| 11 | 79 | 38 | 41 | 32 / 95 | 16 |
| 42 | 187 | 85 | 102 | 64 / 106 | 10 |
| 99 | 727 | 427 | 300 | 246 / 297 | 74 |

What they say:

- **Crafts travel by road.** 1,552 of 1,700 arrivals followed a trade route. A named person brought 34.
- **Seed 2 never has a shipwright, a dyer or a bookbinder.** An empty row is a real answer.
- **Loss is common**: 873 of 1,700. A craft came back to a town that had lost it 100 times.
- **Realms cannot be read from the last owner.** 161 holdings passed through more than one realm.
- **Knowing is not being able to work.** Of the crafts held at the end, a few could not be practised that
  year for want of materials or market: 11 of 300 on seed 99, 1 of 373 on seed 7, none on the others.
- **The early stop matters.** Seed 42 has no claim at all, at 300 or 1,000 years, so today its Knowledge page
  would hide 187 holdings.
- **Size is negligible**: 0.07 MB at most, in a file of 146 MB (seed 99).

The goldsmith table in the decision log (#256) no longer matches these figures, seed 7 for
instance now has 223 goldsmith arrivals by road where it had 257: the histories have moved since. The new table should be added beside it, with its date.

## 4. Proposal

### Export

One optional list on each settlement, in the order the crafts arrived:

```json
"practices": [
  { "craft": "Goldsmith", "sinceYear": 144, "origin": "Followed", "fromSettlementId": "set:4",
    "lostYear": 231, "loss": "Sacked" }
]
```

`carrierId` is present only when a named person brought the craft; `fromSettlementId` only when known.
`lostYear` and `loss` are absent while the craft is held. An empty list is left out, as everywhere else
(`Serialization/Json.cs`, `OmitEmptyCollections`). `YearsWithoutMarket` stays inside the engine: it is a
countdown, not a fact of the history.

Not exported: anything on a civilization, and any total.

### Viewer

- **A new file, `practices.ts`**, reads the holdings. It is not added to the claim record: DESIGN.md keeps
  the two apart, and `TheClaimRecordHoldsOnlyWhatAClaimNeeds` guards it.
- **Town page**: a "Crafts it knew" panel beside the craft supply history. One line per holding: "Goldsmith,
  144–231. Came by road from X. Lost in the sack." Names link to their pages.
- **Realm page**: for each craft, the years in which at least one of its towns knew it, and which towns. This
  crosses the holdings with `timeline.realmAt` (`timeline.ts:301`), which already answers who held a town in a
  given year. A craft gained by conquest reads "came with X", because no event says it. Crafts are listed
  by name, never ranked.
- **Knowledge page**: a "Crafts" row whose only filled cell is Practice. The cell names each craft with its
  first and last years and the towns that knew it. The page no longer stops when there are no claims.
- **Wording**: "knew the craft", not "could make it". One sentence says that a town also needs materials and
  a market. The note under the column (`knowledge.ts:64`) is corrected the same way.
- Both languages. The sentence "is not a record this engine writes yet" remains for older files only.

## 5. Export, schema and older worlds

- Schema 69 becomes 70, or the next free number: `WorldExport.CurrentSchemaVersion`, `SCHEMA_VERSION` in
  `types.ts`, one line in `ADDED_IN` (`compat.ts:62`).
- `compat.ts` has no entry for settlements today. One is added, so that a missing list becomes an empty one.
- An older world must say "not in this file", not "no craft known". `NotInThisExport` already does this.
- `docs/reference/export.md` and the decision log are updated.

## 6. Determinism

- **The history of a seed does not change.** Nothing new is rolled and no decision reads the export.
- The seed-42 fingerprint does change, because the file carries more facts. That is the documented rule
  (`docs/dev/determinism.md`, "Golden fingerprint"). The pin is updated once, on purpose.
- Order is the order of arrival, which is already fixed. Same seed, same bytes.

## 7. Effect on written peoples

No conflict. Points of contact with `design-custom-peoples.md`, on its own branch:

- A people that appears late is founded by the same function, so it gets its crafts in the year it appears.
- A town lost by a written fact goes through the ordinary abandonment, so its crafts are lost with that cause.
- The lock keeps a protected town standing. It does not keep its crafts: a heavy sack can still end them.
- `Never` `Contact`, still being written on that branch, closes trade routes, so no craft comes by road from that people. It does not stop somebody
  who moves for love, who could still bring one. The new panel would make that visible.
- The author cannot yet say "this people knew glass". That would be a small addition to the pack, setting the
  holdings of a first capital. It is not part of this issue.
- Both branches change the schema number and the pinned fingerprint. That is a plain merge conflict: take the
  next number and compute the pin again.

## 8. Tests

- Engine: on one seed, every exported holding matches its `PracticeArrived` event and, if lost, its
  `PracticeLost` event, and none is missing.
- Engine: the export survives a write and a read. No civilization record gains a practice field.
- Engine: the seed-42 pin, updated once. An unchanged history is checked by comparing the event list before
  and after.
- Viewer: a craft held, lost and learned again gives two lines; two origins stay separate; a town that changes
  realm appears under both, each for its own years.
- Viewer: a world with holdings and no claims shows the page; an older file says the record is missing.

## 9. Size and steps

| Step | Content | Size |
|---|---|---|
| 1 | Export, schema, types, older files, reference page, pin | S |
| 2 | `practices.ts` and the town panel | S |
| 3 | Realm reading and Knowledge page | M |
| 4 | Decision log: table of section 3, taken again on the final code | S |

Risks:

- **Reading it as a score.** A realm page listing six crafts invites counting. No total, no ranking.
- **Realm by year.** `realmAt` follows the ground, and falls back on the final realm when nobody owns it. A town
  on unclaimed ground may be credited to its last realm. Rare, and the rest of the viewer has the same limit.
- **Long lists.** Seed 7 has 244 towns with a holding. The Knowledge cell shows a few and links to the rest.

## 10. How the numbers were taken

A small program outside the repository stepped the engine year by year and read the holdings directly. It
used a copy of the engine with one counter added to `FigureBond` (needed for issue #190). On seed 42 for 300 years
its fingerprint is the same as that of the unmodified command line. The other seeds were not compared.

## 11. Open choices

**1. May the author of a people say which crafts it knew at its start?**
- **A (recommended): later**, as a small optional field of the pack, once this issue is done.
- B: now, in the same work. It ties this issue to the peoples branch.
- C: never. Crafts stay rolled.

**2. Where is this built?** (Same question for issue #190.)
- **A (recommended): on its own branch from upstream `main`**, then merged into ours. It stays possible to
  offer it to the author of the project. Cost: one small merge conflict on the schema number and the pin.
- B: directly on the peoples branch, sharing its schema change. Less merging, harder to offer upstream.
- C: wait until the peoples work is finished.
