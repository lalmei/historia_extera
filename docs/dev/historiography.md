# Campaign accounts and the historical record

Issue #209 begins with `Campaign` tomes. Each account has a checkable commander and war.
The viewer derives its comparison from those identifiers, section dates and references,
battle records, and the war's chronicle. It does not change the tome, add a correctness field,
or assign a score to a writer or realm.

A campaign tome describes the commander's first three engagements at most, and adds up all of them under `Service`.
The prose may give a wrong year, too many people or the wrong side as the one that began the war (`WrittenWars`). The
export says which and why in `tomeContents.slips`. The comparison reads references only and shows none of it: a reader
who wants to know compares the books and the chronicle.

An account also lists the surviving books that follow a commander of the other side in the same war.

The original account and each later section date have separate comparisons. A later passage
can add coverage without altering the original comparison. Undated legacy sections use the
work's creation year. Other tome kinds are not compared by this first slice.

## What the comparison means

- The account covers the named commander's engagements in this war up to its writing date.
- Individual passages reference particular engagements. The `Service` passage instead
  references every engagement behind its aggregate totals. An engagement named only there
  is shown as summarized, without an individual account; it is not called wholly absent.
- Later events are the war's recorded events after that writing date. A war that ended later
  is explicitly dated. These events can be about the wider war, beyond the named commander.
- A later rival must be a surviving work about the same commander and war, written after
  this account's latest passage. It must name an additional engagement individually or
  contain the war's ending in a dated aftermath when the earlier account does not.
- Survival includes settlement copies even when the original artifact is lost. A copy's
  manufacture date never advances its account's writing date. The export does not preserve
  separate copy editions or say which continuations reached them, so no such propagation
  is inferred.

Annals and realm chronicles have a basis and slips too, but no comparison (`WrittenAnnals`). The current engine only
continues these two kinds. Separate continuation
comparisons for campaign data are covered by synthetic tests; the measured campaign panel
below does not contain a continuation.

## Five-seed measurement

Measured with version 0.13.1 and #425 over 1,000 years, with eight initial civilizations, size 4096, raster 64 and no
optional feature. For this bounded report, “incomplete” means at least one engagement lacking an individual
account, a later war event, or a later war ending. It is a coverage count, not a truth assessment.

| Seed | Campaign tomes | Surviving accounts | Incomplete by this definition | With a later fuller rival | Wars told from both sides |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2 | 5 | 4 | 0 | 0 | 1 |
| 7 | 10 | 8 | 1 | 0 | 1 |
| 11 | 1 | 1 | 0 | 0 | 0 |
| 42 | 7 | 6 | 3 | 1 | 2 |
| 99 | 12 | 11 | 0 | 0 | 3 |

Seed 42 shows most cases. Its `art:42`, *Chronicle of Pozhko*, was written in 210 about the War of the Milk Succession
(204–219), and it does not describe the 14 later events of the war. Two later works on the same commander, `art:130`
and `art:136`, describe a third engagement and the end of the war. They are incomplete in turn, since Pozhko led five
engagements and the last two appear only in the summary. `art:68`, *Book of Caecia*, follows a commander of the other
side. Both sides tell of the Battle of
Trepislitsa: in hers about 700 beat about 300, in `art:136` about 1,500 beat about 430.

Reproduce the count with:

```bash
node tools/measure_historiography.mjs path/to/seed-2.json path/to/seed-7.json \
  path/to/seed-11.json path/to/seed-42.json path/to/seed-99.json
```

The command emits one JSON summary per supplied world. Synthetic tests separately cover a
war ending after writing, later rival coverage, dated continuations, old undated sections,
and a lost original surviving in copies. The original export is checked for mutation.
