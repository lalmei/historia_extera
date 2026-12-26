# French localization audit

State of the viewer's French on 2026-12-24, at `c6963b9`. This is an inventory; it changes no
behaviour. Paths under `viewer/src/app/` are shortened to start at `app/`.

## Summary

| Area | Finding |
|---|---|
| Catalogs | Every key in `en.json` exists in `fr.json`. The remaining English comes from elsewhere. |
| Broken lookups | Two namespaces never resolve, in **both** languages: readers see raw keys such as `started`. |
| Entity pages | `EntityPages.tsx` has no localization at all: about 280 English strings on 11 page types. |
| Chronicle | 45 to 51% of events keep some English in French, mostly phrases the engine writes into `event.data`. |
| Label tables | Biomes, causes of death, deities and some titles are looked up in `lore`, which lacks them. |
| Numbers | 59 `toLocaleString()` calls ignore the selected language. |

## 1. Method

```bash
node tools/i18n/audit.mjs                 # static: catalogs, lookups, hard-coded strings (--json for detail)
historia-extera --seed 42 --years 300 --civs 8 --out w42.json
node tools/i18n/runtime-audit.mjs w42.json   # narrates every event in French, lists what stays English
```

- `audit.mjs` parses the 71 viewer sources with the TypeScript compiler, resolves each lookup the
  way `lookup()` does (`app/i18n/translations.ts`), and reports text that no lookup reaches.
  Strings beside a `language` or `fr` test count as already bilingual (158 found).
- `runtime-audit.mjs` was run on seed 42 (300 years, 8 civilizations, 13,531 events) and seed 7
  (400 years, 10 civilizations, 33,219 events).
- `app/i18n.test.ts` and `app/lore-fr.test.ts` pass (20 tests). They do not cover the gaps below.

Limits: no page was opened in a browser. The static pass flags candidates, including a few
non-textual strings (URLs, CSS). The runtime pass detects English by common function words, so its
share is a lower bound, and it only sees event kinds present in the two worlds.

## 2. Catalog keys

- In `en.json`, missing from `fr.json`: **none** (1,443 leaves).
- In `fr.json`, missing from `en.json`: **1,059**. Most use the English text as the key, so English
  readers get the key itself. These need no English entry to display correctly.

| Namespace | Keys only in French |
|---|---|
| `common` | 228 |
| `figureDetailLabels` | 207 |
| `cosmology` | 152 |
| `narrationData` | 128 |
| `lore` | 115 |
| `eventLabels` | 111 |
| `recordLabels` | 46 |
| `worldNav` | 35 |
| `biography` | 28 |
| `count`, `skyCaptions`, `meta` | 9 |

A consequence: a missing French entry in these namespaces falls back to English silently, and
comparing the two files cannot reveal it.

- 28 values are identical in both languages. All read correctly in French (`Population`, `Index`, `Culture`).
- 134 pairs differ in placeholders. Those reviewed are intended: French drops `{the}`, `{a}` and `{cap}`.
- One French template uses a value the caller never passes: `figureLife > notableEvents` needs
  `{plural}` (`app/views/FigureLife.tsx:416`), so the reader sees the literal `{plural}`.

### Lookups that never resolve

`translateIn` takes one top-level namespace. A dotted namespace finds nothing and returns the key.

| Call | Effect, in English and French |
|---|---|
| `'generator.modal'`, `app/views/NewWorld.tsx:541` | The progress window shows `started`, `complete`, `failed`, `abort` |
| `'generator.modal'`, `app/views/WorldList.tsx:172` | The notice shows `error` when the run gives no message |
| `'library.schemaSummary'`, `app/views/WorldList.tsx:853` | A saved world's details show `current`, `older` |
| `'library.features'`, `app/views/WorldList.tsx:485` | Missing features stay in English; that catalog group does not exist |

The first came in with the original localization change (`7d3a15d`). The fix is to call the
top-level namespace with a dotted key, such as `'generator'` and `'modal.started'`.

## 3. Strings outside the catalogs

### Entity pages

`app/views/EntityPages.tsx` (2,916 lines) never reads the selected language. Of its 207 text
attributes, 78 are translated anyway because `Field`, `Stat`, `Panel` and similar components look them up
in `common`. The rest, with body text and table headings, is English. Strings left per function:

| Function | Strings | Function | Strings |
|---|---|---|---|
| `ReligionPage` | 32 | `SettlementTable` | 15 |
| `ArtifactPage` | 32 | `BattlePage`, `BattleTable`, `HolySiteTable` | 14 each |
| `CivilizationPage` | 23 | `DynastyPage`, `HolySitePage`, `TradeRouteTable` | 12 each |
| `SettlementPage` | 23 | `WarTable` | 11 |
| `RegionPage` | 21 | `faithDials` | 10 |
| `WarPage` | 19 | `TradeRoutePage`, `CulturePage`, `fortuneDials` | 8 each |
| `SupportBreakdown`, `ArtifactTable` | 15 each | 11 smaller functions | 40 |

This is not a regression. Commit `0fc096a` moved the figure page to `FigurePage.tsx` along with
every lookup the file contained; the other pages had none.

### Other viewer files

| File | Untranslated text |
|---|---|
| `app/App.tsx:190-202` | Banner for exports from an older engine |
| `app/App.tsx:318-384` | Loading screen, failure screen, "Nothing here" page |
| `app/compat.ts:126-174` | Schema verdicts, shown when a file is refused |
| `app/store.ts`, `app/worlds.ts`, `app/jsonSections.ts` | Loading errors |
| `app/evolution/planet.ts:23-81`, `app/components/useMapSurface.ts:36` | Planet errors |
| `app/views/Lists.tsx:1154` | Note on how significance is measured |
| `app/views/Knowledge.tsx:685`, `app/knowledge.ts:95,452` | `from`, `Comet {}`, `a written work`, `their claimant` |
| `app/store.ts:270` | `{}–{} route` |
| `app/views/WorldList.tsx:840-841` | `KB`, `MB` (French: `Ko`, `Mo`) |
| `viewer/src/pages/index.astro`, `viewer/dev/new.astro` | Browser title and description |
| `viewer/dev/world-generator.mjs` | Error messages returned to the generation page |

### Bilingual text kept in code

`CulturePanel.tsx`, `Subsistence.tsx`, `SkillTree.tsx`, `Prehistory.tsx`, `PlanetGlobe.tsx` (in
`app/evolution/`), `app/craftSupplyHistory.ts` and parts of `biography.ts` and `common.tsx` hold both
languages in the source. They display correctly but bypass the catalogs.

### Number formats

68 calls set or omit a number locale. Those with no argument, mainly in `EntityPages.tsx` and `Lists.tsx`,
follow the browser rather than the chosen language.

## 4. Narration and lore

### `narration.ts`

A family of templates is translated only if every template in the export equals its `en.json`
reference. All 292 reference templates still match the engine. One family fails:

- `JourneyMade`: the engine has four `voyage` templates (`JourneyMade.voyage`, `.1`, and their
  `.self` forms) that neither catalog has. **All** journeys therefore stay in English: 2,162 events in seed 42
  and 7,470 in seed 7.

`EpithetEarned` has no entry in `eventLabels`, so its name shows in English.

### Phrases inside events

| World | Events | With English left | Share | Kinds affected |
|---|---|---|---|---|
| Seed 42 | 13,531 | 6,068 | 44.8% | 42 |
| Seed 7 | 33,219 | 17,029 | 51.3% | 52 |

Journeys aside, the cause is phrases the engine writes into `event.data`, which `narrationData` only partly covers.
Example: *« X est mort à l’âge de 23 ans ; cause : the marsh ague. »* They fall into three groups:

1. **Closed lists**, translatable by adding entries: causes of death and illness, claims to an office,
   reasons for moving, severities, crafts, ranks, disasters, objects.
2. **Phrases with a name or number**, which need a pattern as `reason` already has: `by the admission of the
   Masons of Sandomice`, `for service at Battle of …`, `after 8 years of failing traffic`, `32 years`,
   `at only 14`, `Archon of Zvonigyane`.
3. **Sentence fragments** that do not fit the French template even when translated. *« accomplit
   l’acte suivant : spoke up for à X »* needs a new template as well as an entry.

Some French templates are also stiff (*« cause : … ; motif : … »*) because they were written to hold
untranslated values. They can be reworded once the values are French.

### `lore.ts`

These values are looked up in `lore`, find nothing, and display in English:

- all biomes in the regions list (`app/views/Lists.tsx:1194,1245`): `Tundra`, `TemperateForest`;
- tiers, governments, laws of succession, deities and authorities where `Lists.tsx` calls `lore`,
  although French entries exist for several of them in `common` or `lists`;
- causes of death: 13 of 13 labels are absent from `lore`, 6 of them present elsewhere;
- titles: `Hierarch`, `Praetor`, `Prefect`, `Pontifex`, `Champion`, `Consort`, `Warden`, and guild
  titles built by the engine, such as `Elder of the Masons`.

### `interpretation.ts`

Complete: 24 branches with three variants each, in both languages. The default branch looks up its theme in `lore`.

## 5. Texts that cannot be localized at the source

| Text | Where | Reason |
|---|---|---|
| Phrases in `event.data` | `src/HistoryEngine/World/Ailments.cs:105`, `Affinities.cs:349`, `Grades.cs:183`, `LifeStories.cs:1135`, `Warfare.cs:1508` | Exports are byte-identical for a seed, and the engine has no language setting. The viewer can translate them on display. |
| Names of wars, battles, sieges | `src/HistoryEngine/World/Warfare.cs:1406,1428` | Composed in English and stored as the entity's name. The viewer could rebuild them from patterns. |
| Names of plagues | `src/HistoryEngine/Systems/PlagueSystem.cs:725` | Same, drawn from two English word lists. |
| Name of the world ("the 3rd moon of …") | `src/HistoryEngine/Serialization/WorldExport.cs:247` | Same. |
| English narration templates | `src/HistoryEngine/Events/Narration.cs` | Part of the export; already replaced by the viewer. |
| Command-line help, progress and errors | `src/HistoryEngine.Cli/Program.cs:30-140,341-359,471-492` | No resource system. The viewer's server also parses `progress` and `error:` lines (`viewer/dev/world-generator.mjs:999`), so their form must not change. |
| macOS shell | `macos/HistoriaExteraApp/Sources/HistoriaExtera/ContentView.swift:26-122`, `HistoriaExteraApp.swift:22`, `ViewerServer.swift:41-415` | Literals with no string catalog. Changes cannot be built or tested on Windows. |
| World Orogen interface | `viewer/public/orogen/evolution.html` | Third-party runtime pinned to one revision, English only. About 230 strings in the page, more in its scripts. |

Invented names (people, places, realms) are never translated.

## 6. Proposed glossary

Terms marked *kept* are already used in `fr.json`. The others are proposals to be confirmed.

| English | French | Status |
|---|---|---|
| Realm, Civilization | État | kept |
| Settlement | Localité | kept |
| Hamlet / Village / Town / City | Hameau / Village / Bourg / Ville | kept |
| House, Dynasty | Maison | kept |
| Ruler | Souverain | kept |
| Faith | Foi | kept |
| Holy site | Lieu saint | kept |
| Guild | Guilde | kept |
| Craft | Métier | kept |
| Undertaking | Entreprise | kept |
| Siege | Siège | kept |
| Archon / Strategos / Eparch | Archonte / Stratège / Éparque | kept |
| War-leader | Chef de guerre | kept |
| Hierarch | Hiérarque | proposed |
| Praetor / Prefect / Pontifex | Préteur / Préfet / Pontife | proposed |
| Champion / Consort | Champion / Consort | proposed |
| Warden | Gardien | proposed |
| Elder / Alderman of the Masons | Doyen / Échevin des maçons | proposed |
| Journeyman / Master | Compagnon / Maître | proposed |
| Marsh ague | Fièvre des marais | proposed |
| Bloody flux | Flux de sang | proposed |
| Dropsy | Hydropisie | proposed |
| Childbed | Couches | proposed |
| Temperate forest / Tropical forest | Forêt tempérée / Forêt tropicale | proposed |
| Grassland / Wetland / Alpine | Prairie / Zone humide / Haute montagne | proposed |
| War of X / Battle of X / Siege of X | Guerre de X / Bataille de X / Siège de X | proposed |

## Suggested order of work

1. Fix the broken lookups and `{plural}`.
2. Restore French journeys, then translate the phrases inside events.
3. Localize the entity pages.
4. Complete the label tables, the remaining screens and the number formats.
5. Add a test that narrates sample events in French and fails on leftover English, so new engine
   phrases are noticed.

## Status after `feature/fr-completion` (2026-12-24)

Sections 1 to 5 describe `c6963b9` and are kept as the starting point. The five steps above are
done, and the glossary was accepted as proposed. Names of wars, battles, sieges, plagues, holy
sites and artifacts are translated on display only (`app/i18n/world.ts`); exports do not change.

Still in English in French mode:

| Text | Reason |
|---|---|
| World Orogen's own interface | Vendored application, left as is |
| Generator log, CLI and macOS shell | Not localizable from the viewer |
| HTML page titles | Written at build time, before a language is known |

Holy-site descriptions (`World/HolySites.cs`) and books (`World/Tomes.cs`) are read one sentence
at a time by `app/i18n/prose.ts`. Entries copied from the chronicle are told again from their
event; the engine's other sentences are listed in `fr.json` under `prose`. A new or reworded
sentence in either file needs its entry there.

An engine phrase the catalogue does not know is shown in English rather than dropped.
`app/french.test.ts` covers the known vocabulary and every label table.
