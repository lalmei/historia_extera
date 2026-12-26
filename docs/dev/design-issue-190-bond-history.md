# Design: a relationship keeps its past (issue #190)

Status: **built** on `feature/bond-history`, with the recommended option (A) for both choices of
section 11: the state at the end of every year in which something was written, on its own branch after #210.
Read against `main` at `c6963b96`. Engine paths are under `src/HistoryEngine/`, viewer paths under `viewer/src/app/`.

## 1. Goal

Two people's relationship is stored as it stands at the end: affection, trust, obligation, fear, grievance and
roles. When a reader moves the year back, the viewer cannot know how it stood then, so it hides it. The
issue asks for the relationship over time, so that a person's page at year 40 shows year 40.

## 2. What exists today

| Fact | Proof |
|---|---|
| One record per person and per other, changed in place | `Entities/FigureLife.cs:75` |
| It keeps the first event, the latest event and the latest readings, nothing between | `Entities/FigureLife.cs:99-132` |
| Nearly every change goes through one function | `World/LifeStories.cs:1159`, `Change` |
| Three others write the "last changed" fields themselves | `Settle` `:254`, `Heartbreak` `:513`, `NoteBondChange` `:863` |
| Two readings are adjusted after `Change` has run | obligation in `Betray` `:570`; fear in `Bereave` `:737` |
| Readings are clamped, so adding up the changes would not always give the result | `World/LifeStories.cs:1179-1183` |
| Roles are only ever added | `World/LifeStories.cs:1173`, the only place that writes them |
| The viewer hides a relationship changed after the year being read | `biography.ts:62` |
| It is used by the closest tie, the drawing of ties, the count of rulers known and the important relationships | `biography.ts:817`, `:975`, `:1279`; `views/FigurePage.tsx:210` |

(The issue names `EntityPages.tsx` for the last one. It has since moved to `FigurePage.tsx`.)

**A second fault, found while reading.** Marriages are dated from the start of the relationship, not from the
wedding (`biography.ts:553` and `:804`). Two people who were friends at 47 and married in 58 are shown as
married from 47.

## 3. Measurements

Default settings. "Hidden" counts, for every relationship, the years when both people were alive and it had
begun, but the viewer shows nothing.

| Seed | Years | Relationships | Changed after they began | Mean years between | Hidden years | Of those, hidden by a change that moved nothing |
|---|---:|---:|---:|---:|---:|---:|
| 2 | 300 | 12,538 | 74.2% | 16.9 | 72.7% | 65.8% |
| 7 | 300 | 17,284 | 71.7% | 16.8 | 71.3% | 69.7% |
| 11 | 300 | 16,368 | 74.0% | 16.7 | 73.4% | 66.6% |
| 42 | 300 | 14,210 | 75.1% | 16.3 | 71.6% | 69.0% |
| 99 | 300 | 14,108 | 75.6% | 17.2 | 72.9% | 73.1% |
| 2 | 1,000 | 34,732 | 74.2% | 17.5 | 72.9% | 63.1% |
| 7 | 1,000 | 112,676 | 75.9% | 15.1 | 76.5% | 71.5% |
| 11 | 1,000 | 62,050 | 72.4% | 16.0 | 69.9% | 62.3% |
| 42 | 1,000 | 59,290 | 77.3% | 16.4 | 76.1% | 70.7% |
| 99 | 1,000 | 111,628 | 72.2% | 15.3 | 73.5% | 70.0% |

- **The problem is a little larger than the issue says**: about three quarters of relationships, not 67%.
- **Most of the silence comes from deaths.** When somebody dies, the engine stamps the relationship of each
  relative with "bereavement". Often no reading and no role moves (`World/LifeStories.cs:731`), yet
  the stamp hides all the years before.
- **There is not much to store.** A relationship has 2.2 to 2.7 different year-end states on average, 56 at most.
- **Several changes in one year are rare**: 328 to 950 cases per world at 300 years, out of 31,000 to 41,000
  states. Keeping the state at the end of each year loses little.
- **Wedding dates**: on seed 42 at 300 years, 46 of 1,284 spouse records began before the wedding, by 21.7 years on
  average. The other worlds give 18 to 23 years.

## 4. Proposal

### Engine: put the old state aside before a new year touches it

A relationship gains a list, `Earlier`. One method on `FigureBond` becomes the only way to write the "last
changed" fields:

1. if the new year is later than the last one, copy the present state into `Earlier`;
2. write the new year, cause and source event.

The four writers call it before they change any reading. The two later adjustments (obligation, fear) then fall on
the present state without any special case, because the old one is already safe.

**States, not differences.** Each entry says how things stood, so the reader never adds anything up, and clamping
does no harm. **The latest state is not repeated**: it is the relationship itself.

A change that moves nothing is still kept. "Guardianship ended" moves no reading and is worth reading.

### Export

```json
{ "otherId": "fig:12", "kinds": ["Friend", "Spouse"], "sinceYear": 47, "lastChangedYear": 71,
  "affection": 0.62,
  "earlier": [
    { "year": 47, "cause": "Friendship", "sourceKind": "AcquaintanceFormed", "sourceEntityId": "fig:12",
      "affection": 0.06, "trust": 0.05 },
    { "year": 58, "kinds": ["Friend", "Spouse"], "cause": "Marriage", "sourceKind": "FigureMarried",
      "sourceEntityId": "fig:35", "affection": 0.62, "trust": 0.47, "obligation": 0.3 }
  ] }
```

(Illustration; the other present fields are left out.) Inside `earlier`, a reading of zero is left out and means
zero. The place is not kept for past states; the source event leads to it.

### Viewer

- `bondAt(bond, year)` replaces `visibleBondAt`. It returns the relationship as it stood, or nothing if it had not
  begun. The four users in section 2 take what it returns.
- Marriages are dated from the first state that has the role `Spouse`, in both places.
- **Older worlds behave as today**: with no past states and a later change, the relationship stays hidden. A new world
  always has a past state in that case, so no version test is needed.
- One sentence tells the reader of an older file that ties are hidden because the file does not carry their past.

## 5. Export, schema, file size

- Schema 69 becomes 70, or the next free number, with its line in `ADDED_IN` and its shapes in `compat.ts`: `earlier`
  on a relationship, `kinds` on each entry. Some relationships have no role at all (2,738 on seed 42), so
  the missing list must be filled there too.
- `docs/reference/export.md` states the rule about zeros.

Size was measured by adding the list to real exports, as plain JSON and compressed:

| Form | Plain, 300 years | Plain, 1,000 years | Compressed, all ten worlds |
|---|---:|---:|---:|
| Every field written, with the place | +21 to +30% | +19 to +31% | +12 to +22% |
| **Zeros and place left out (proposed)** | **+17 to +24%** | **+15 to +25%** | **+10 to +20%** |
| Only what changed since the entry before | +16 to +22% | +14 to +22% | +10 to +18% |
| Rows without field names | +9 to +12% | +8 to +13% | +8 to +16% |

The largest world measured, seed 99 at 1,000 years, goes from 146 to 167 MB, and from 14.9 to 16.4 MB compressed.
Rows are smaller, but unreadable by eye and different from everything else in the file. Upstream issue #231
proposes rows for all large lists at once; this list should follow when that is done.

## 6. Determinism

- **The history of a seed does not change.** No system reads `Earlier`, nothing is rolled.
- The seed-42 fingerprint changes, because the file carries more. The pin is updated once, on purpose.
- Entries are in year order. Some events are applied a little after their date, so this was checked: in the ten
  worlds, no year-end state was dated before the one it followed. A test keeps it so.

## 7. Effect on written peoples

No conflict, and a benefit: the people an author names are the pages most likely to be read year by year.

- Relationships refer to people by id, so giving somebody a written name changes nothing here.
- When the lock spares somebody from death, no bereavement is written, so there is no false entry.
- The code of the peoples branch in `Peoples/` never writes to a relationship directly. The two branches touch
  different functions, except for the schema number and the pinned fingerprint.
- The tension sheet (section 8 of `design-custom-peoples.md`) is about realms, whose opinions are another
  record. This work does not give realms a past.

## 8. Tests

- Engine: a relationship changed three times keeps two past states with the right readings, including after a
  betrayal and a violent death, the two cases adjusted late.
- Engine: two changes in one year give one state. Entries are in order, and none is later than the last change.
- Engine: on one seed, states noted at the end of chosen years equal those rebuilt from the export.
- Engine: the event list of seed 42 is the same before and after. Only the pin moves.
- Viewer: `bondAt` before, between and after changes; a friend who became a spouse is married from the wedding;
  an older file still hides. The existing test at `biography.test.ts:80` is kept for that last case.

## 9. Size and steps

| Step | Content | Size |
|---|---|---|
| 1 | `FigureBond`, the four writers, engine tests | S |
| 2 | Export, schema, types, older files, reference page, pin | S |
| 3 | `bondAt`, the four users, marriage dates, notice in both languages | M |
| 4 | Check of the drawing of ties on real pages | S |

Risks:

- **File size**, the real cost: section 5.
- **Memory in the browser**: up to 138,000 more small objects on the largest worlds. Not measured in a browser.
- **A new writer that skips the method.** The setters become private, so the compiler refuses it.
- **People who read as less or more important.** The count of rulers known enters a person's importance for past
  years, and more ties will be visible there. The final year does not change.

## 10. How the numbers were taken

A small program outside the repository stepped the engine year by year and noted every relationship at the end of
each year. It used a copy of the engine with one counter added to `FigureBond`. On seed 42 for 300 years its
fingerprint is the same as that of the unmodified command line. The other seeds were not compared. Several
changes in one year are counted as one state.

## 11. Open choices

**1. How much of the past is kept?**
- **A (recommended): the state at the end of every year in which something was written.** Complete for a viewer
  that reads by year. Files grow by 15 to 25%.
- B: the same, as rows without field names. 8 to 13%, but hard to read and a special case until #231.
- C: every single change, even several in one year. 1 to 2% more entries on these worlds, and only
  useful to a page that reads by day.

**2. Where is this built?** The question and options of `design-issue-210-practice-holdings.md`, section 11.
Recommended: its own branch from upstream `main`, after #210, which is smaller and opens the way for the schema.
