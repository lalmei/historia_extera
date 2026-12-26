# Design: coats of arms (F1)

Status: **coded, 2026-12-24**, with option A for each of the three questions of section 11. What differs from this
text is in the [decision log](decision-log.md), under "Coats of arms". Feature F1 of the source features audit
(`source-features-audit.md`, branch `docs/source-features-audit`). Line numbers refer to `main` at `c6963b96`,
and to Fantasy Map Generator (FMG) at `3cd1a6b`.

## 1. Goal

Realms, ruling houses and settlements get a coat of arms. Today a realm is told apart only by a hue
(`viewer/src/app/store.ts:283`), and houses and towns by nothing.

The arms should **say something true**. A mining town's shield speaks of mining, and a realm born of
a revolt recalls the realm it left. What the history does not explain is drawn at random from the world's seed.

Out of scope: any change to the engine or to the world file, an arms editor, arms for individual people,
and changes of arms over time.

## 2. Source, licence and credit

| Part | Origin | Licence | Use |
|---|---|---|---|
| Shield outlines, divisions, bands, patterns, edge lines | FMG `src/renderers/emblems/` and `src/data/emblems/`, marked "ported from Armoria" | MIT, © 2017-2024 Max Haniyeu (Azgaar) | Adapted, notice kept |
| Simple figures: stars, crescents, suns, lozenges, trefoils | FMG `src/assets/icons/charges` | CC0, author "Azgaar" declared in each file | Copied, file by file |
| Other figures | Drawn for this project | AGPL, as the repository | New |

MIT and CC0 material can be included in an AGPL-3.0 work. The MIT notice goes into `NOTICE` and into the header of
each adapted file. A table beside the figures lists every one with its author and licence, and a test checks
that no figure is missing from it.

### What is left out on purpose

- **Every figure that is not CC0**: 245 of 353, including every lion, eagle and dragon.
- **The 36 CC0 figures taken from a third-party source.** Most were traced from the arms of real towns or families, and
  their licence would have to be checked one source at a time.
- **All crosses as figures.** Among the 72 CC0 figures by Azgaar, 39 are crosses. Several belong to a real faith or
  order (Jerusalem, Templar, Santiago, Orthodox), which makes no sense in an invented world. One, `crossGamma`,
  has the shape of a swastika. A plain cross remains available as a band pattern on the shield.
- **The seven Middle-earth shield outlines** (`src/data/emblems/shields.ts`).

This leaves 33 geometric figures.

## 3. What the world file knows

Checked on two generated worlds, seeds 42 (300 years) and 7 (400 years).

| Fact | Where | Finding |
|---|---|---|
| Realms, houses, settlements | `civilizations`, `dynasties`, `settlements` | 8, 15 and 41 for seed 42. 10, 18 and 130 for seed 7 |
| A town's trade, site and founding realm | `specialization`, `site`, `foundedBy` (`viewer/src/app/types.ts:1258`) | Always readable. 9 and 19 towns now belong to a realm other than their founder |
| A realm born of a revolt | `RevoltSeceded` event: the old realm is the object, the new one the location (`UnrestSystem.cs:695-700`) | Traceable. Neither sample world has one |
| **Cadet branches of a house** | None | **They do not exist** |

The last line corrects the audit, which promised that a cadet house would alter its parent's arms. The
engine never splits a house: a cadet who takes another throne keeps their own
(`src/HistoryEngine/World/Houses.cs`, `RaiseHouse`). So one shield can stand over two realms, and that
is the true story to show. In seed 7, ten realms are, or were last, ruled by five houses.

## 4. Proposed design

### 4.1 Arms are computed in the viewer

A pure function takes the written world and an entity id, and returns a small description: shield shape, field,
division, band, figures and their colours. Drawing is a separate step. The world file does not change.

The random stream starts from the **world seed and the entity id**. Names are not used, because names are
translated in French and the arms must stay the same in both languages. It does not depend on the order
in which pages are opened.

FMG's own generator is **not** ported. It relies on a global random source
(`src/utils/probability-utils.ts:24, 81`) and on FMG's map state, and it picks figures by chance. The new one
is smaller and reads facts first.

### 4.2 Rules

| Bearer | Rule |
|---|---|
| Culture | Sets the shield outline for all its realms, houses and towns, so a people can be recognised at a glance |
| Realm | Simple, bold arms. Two living realms never share the same field and main figure |
| Realm born of a revolt | The old realm's arms with the colours changed and one mark added |
| House | Its own arms, tied to no realm. The same shield appears wherever the house rules |
| Settlement | Upper band in the main colour of the **founding** realm. Below, a figure for its trade, or for its site when it has no trade yet |
| Capital | A small crown mark above the shield, while it is the capital in the file |

Colours follow the classic rule: a light colour is placed on a dark one, or the reverse, never two of the
same kind. This also keeps small shields readable.

A town keeps the band of the realm that founded it even after conquest. Its page then shows, without a word,
that it once belonged elsewhere.

### 4.3 Figures to draw

The free set has no tools, fish, buildings or animals that fit. Question 2 decides how far to go. The
recommended set is about twenty plain silhouettes:

| Meaning | Figure |
|---|---|
| Farming, Pastoral, Fishing, Mining | Wheat ear, ram's head, fish, crossed picks |
| Crafts, Trade, Shrine, Military | Hammer, scales, flame, sword |
| Coast, river, estuary, confluence | Anchor, wave, wave with a star, two waves |
| Pass, strategic height, mine site | Mountain, tower, crossed picks |
| Realms and houses | Tree, key, crown, horn, wolf's head, bird, ship, tower |

### 4.4 Where they appear

| Place | Size |
|---|---|
| Realm, house and settlement pages, beside the title (`viewer/src/app/views/EntityPages.tsx:107, 362, 729`) | Large |
| A person's page, for the house they belong to | Small |
| Lists of realms, houses and settlements (`Lists.tsx:123, 781, 867`) | Tiny, before the name |

Arms do not replace the realm hue. The map, the charts and the dots keep it, since seven
heraldic colours cannot separate ten realms.

**On the map**: not in this step. Shields belong with the realm names of feature F2, which will decide
where a label fits. The drawing component is made ready for it.

### 4.5 Your own arms, later

The description of 4.1 is plain data. A future import of hand-written civilizations can therefore
supply its own arms in the same form, and the viewer will use them instead of computed ones. This
step only keeps that door open.

## 5. Changes by file

All in `viewer/src/app`, unless stated.

| File | Change |
|---|---|
| `heraldry/random.ts` | Seeded stream from world seed and entity id |
| `heraldry/arms.ts` | Facts and stream to a description. No drawing |
| `heraldry/shapes.ts` | Adapted FMG shields, divisions, bands, lines and a dozen patterns. MIT header |
| `heraldry/charges.ts` | Figures as path data, with author and licence for each |
| `heraldry/blazon.ts` | Description to words, if question 3 is accepted |
| `components/CoatOfArms.tsx` | Description to SVG, as React elements. No raw HTML is injected |
| `components/common.tsx` | `PageTitle` accepts an optional picture |
| `views/EntityPages.tsx`, `FigurePage.tsx`, `Lists.tsx` | Show the arms |
| `i18n/lang/en.json`, `fr.json` | New texts, section 7 |
| `NOTICE`, `docs/dev/viewer.md` (repository root) | Credit and description |

No new dependency. Drawing ids are unique per shield on the page, since two shields can share a pattern.
Added weight is measured at the end of the work, with a target below 60 kB before compression.

## 6. Determinism and compatibility

- The engine, the export, `schemaVersion` and the golden files are untouched.
- The same world shows the same arms on every machine and in both languages.
- Old saved worlds get arms too. If `foundedBy` is missing, the present realm is used.
- **Changing the rules or adding a figure later can change existing arms.** The rules carry a version number, and
  any change is stated in the decision log.

## 7. Texts in both languages

| Key | English | French |
|---|---|---|
| `heraldry.armsOf` | Arms of {name} | Armes de {name} |
| `heraldry.houseArms` | Arms of the house of {name} | Armes de la maison {name} |
| `heraldry.derived` | Drawn by the viewer from this world's facts. The chronicle does not record them. | Dessinées par la visionneuse d'après les faits de ce monde. La chronique ne les rapporte pas. |

French elision ("Armes d'Heraanes") goes through the existing `{de:slot}` rule on `feature/fr-completion`. The
last text matters: the viewer must not present a drawing as recorded history.

If question 3 is accepted, one more vocabulary is added in both languages: about 7 colours, 12 divisions, 15 bands,
12 patterns and 50 figures, with French gender and plural.

## 8. Tests

Targeted only, with `node --test`:

- Same seed and id give the same arms. The French and English views of a world give identical arms.
- Opening order does not matter, and another entity's arms do not change when one is added after it.
- Over 1,000 seeds, the light and dark rule always holds, and no two living realms of a world look alike.
- A mining town has the mining figure. A conquered town keeps its founder's colour.
- A made-up secession gives the new realm a variant of the old one's arms.
- Every figure has an author and a licence. No excluded figure is present.
- The drawing has a text alternative and no duplicate id when twenty shields share a page.
- A blazon exists in both languages for every possible element, if question 3 is accepted.

## 9. Browser checklist

1. Open a realm, its ruling house and three of its towns. Each shows a shield, and the outline is the same for one culture.
2. Open a mining, a fishing and a farming town. The figure matches the trade.
3. Find a town founded by another realm. Its band has the founder's colour.
4. Switch to French and back. The arms do not move.
5. Look at the lists in the light and dark themes. Tiny shields stay readable, and scrolling stays smooth.
6. Print a page or enlarge it to 200%. The shield stays sharp.

## 10. Upstream readiness

Branch `feature/coats-of-arms` from `main`, in three commits: drawing, rules, pages. Almost everything is in new
files, so the risk of conflict is low. The French texts depend on `feature/fr-completion`. Nothing is
pushed or proposed upstream without an explicit request.

Effort: **M to L**. About half of it is the figures and their checking.

## 11. Decisions needed

1. **Who bears arms?**
   A. Realms, houses and settlements (recommended). B. Realms and houses only.
   C. The same as A, plus an emblem for each religion.
2. **Which figures?**
   A. The 33 free geometric figures plus about twenty plain silhouettes drawn for the project (recommended).
   B. Only the 33 free figures: faster, but a mining town cannot look like one.
   C. As A, with about fifteen more animals and fantastic beasts. Drawing them well takes much longer.
3. **Should the page also describe the arms in words** ("Azure, a sun Or", "D'azur au soleil d'or")?
   A. Yes, in both languages (recommended). It also serves screen readers and worldbuilding notes. B. No, picture only.
