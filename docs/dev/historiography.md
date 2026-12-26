# Campaign accounts and the historical record

Issue #209 begins with `Campaign` tomes. Each account has a checkable commander and war.
The viewer derives its comparison from those identifiers, section dates and references,
battle records, and the war's chronicle. It does not change the tome, add a correctness field,
or assign a score to a writer or realm.

A campaign tome describes the commander's first three engagements at most, and adds up all of them under `Service`.
When a battle was at least 25 years old at the time of writing, the prose may misstate its year, strength or losses
(`Tomes.Misremembers`). The comparison reads references and does not detect this.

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

The current engine only continues annals and realm chronicles. Separate continuation
comparisons for campaign data are covered by synthetic tests; the measured campaign panel
below does not contain a continuation.

## Five-seed measurement

Measured with version 0.13.0 over 1,000 years, with eight initial civilizations, size 4096, raster 64 and no
optional feature. For this bounded report, “incomplete” means at least one engagement lacking an individual
account, a later war event, or a later war ending. It is a coverage count, not a truth assessment.

| Seed | Campaign tomes | Surviving accounts | Incomplete by this definition | With a later fuller rival |
| --- | ---: | ---: | ---: | ---: |
| 2 | 5 | 4 | 1 | 0 |
| 7 | 19 | 15 | 5 | 0 |
| 11 | 4 | 4 | 0 | 0 |
| 42 | 9 | 8 | 4 | 1 |
| 99 | 17 | 14 | 1 | 0 |

Nine of the eleven incomplete accounts have engagements that appear only in the service summary. The other two, both
in seed 42, were written while their war was still being fought. The same worlds at 300 years have five campaign
tomes, of which one is incomplete.

Seed 42 shows both cases. Its `art:42`, *Chronicle of Pozhko*, was written in 210 about the War of the Milk Succession
(204–219). It describes both engagements Pozhko had led by then, but not the 14 later events of the war. Its original is
lost in 973, and copies survive. Two later works on the same commander, `art:130` (500) and `art:138` (514), are its later
rivals: they describe a third engagement and the end of the war. Both are incomplete in turn, since Pozhko led five
engagements and the last two appear only in the summary. The two also give different years for the Battle of
Trepislitsa, 214 and 209; the record says 209.

Reproduce the count with:

```bash
node tools/measure_historiography.mjs path/to/seed-2.json path/to/seed-7.json \
  path/to/seed-11.json path/to/seed-42.json path/to/seed-99.json
```

The command emits one JSON summary per supplied world. Synthetic tests separately cover a
war ending after writing, later rival coverage, dated continuations, old undated sections,
and a lost original surviving in copies. The original export is checked for mutation.
