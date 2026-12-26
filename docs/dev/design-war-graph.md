# Design: who fought whom, the war graph (X1)

Status: **choices validated by the maintainer of the fork, 2026-12-24. Coded on `feature/war-graph`.** Feature X1 of the source features audit
(`source-features-audit.md`, branch `docs/source-features-audit`). Line numbers refer to `main` at `c6963b96`,
and to LegendsViewer-Next at `6045eb0`.

## 1. Goal

One picture that shows which realms fought each other, who attacked, how often and at what cost. Today the viewer has
only tables: all wars (`viewer/src/app/views/Lists.tsx:90`) and the wars of one realm (`views/EntityPages.tsx:199`).

Out of scope: any change to the engine or the world file, revolts, and a graph of alliances or trade.

## 2. Source, licence and credit

The idea comes from `WarfareGraph.vue` in [LegendsViewer-Next](https://github.com/Kromtec/LegendsViewer-Next) (MIT, © 2024 Kromtec).
It is 205 lines of Vue that hand the data to three libraries: `cytoscape`, `cytoscape-cola` and `tippy.js`. The viewer has
neither Vue nor any graph library.

Nothing is copied. The view is written in React and SVG, like the circle of relationships already on the pages of
people (`views/FigureLife.tsx`). The audit and the decision log credit the idea, and `NOTICE` needs no entry.

## 3. What the world file knows

Checked on two generated worlds.

| Fact | Seed 42, 300 years | Seed 7, 400 years |
|---|---|---|
| Realms | 8 | 10 |
| Wars, battles | 8, 32 | 36, 166 |
| Pairs of main opponents | 3 | 14 |
| Pairs where each attacked the other | 0 | 3 |
| Realms never at war | 4 | 0 |
| Wars with allies | 2 | 15 |
| Most wars between one pair | 3 | 11 |
| Most wars at the same time | 1 | 3 |

Each war gives the main attacker and defender, the allies, cause, outcome, years, losses on each side and lands ceded
(`types.ts:770`). Two consequences:

- **Allies are named but never fight.** All 198 battles oppose the two main opponents. Links between allies would show fights that did not happen.
- **There are few realms.** A circle is enough, and no force-directed layout is needed.

## 4. Validated design

### 4.1 The picture

| Element | Meaning |
|---|---|
| Dot on the circle | A realm, in its hue, with its name outside the circle. The size follows the number of its wars |
| Arrow | From the attacker to the defender, in the attacker's hue. Two realms that attacked each other have two curved arrows, one each way |
| Width of the arrow | Number of wars, with the figure written on it from two wars |
| Dashed arrow | A war still being fought |
| Pale dot | A realm that has ended |
| List under the circle | Realms that never fought, so that they do not crowd the circle |

### 4.2 Order around the circle

Realms start in the order of the file. Pairs are then swapped as long as a swap removes a crossing between lines. There is no random
draw, so the picture is always the same. On seed 7 this goes from 12 crossings to 3. The order is computed on the whole history and
does not change with the year.

### 4.3 Years

A slider shows the wars **declared up to the chosen year**, and opens on the last year. Wars under way that year are drawn in full and older
ones are paler. It uses the shared slider planned for the town plans (T3), which moves out of `WorldMap.tsx`.

### 4.4 Reading and clicking

- Pointing at an arrow, or reaching it with the keyboard, shows the wars behind it: name, years, cause and outcome, then the total of the dead.
- A click on an arrow keeps that list open under the picture, where every war links to its page.
- A click on a realm keeps only its own arrows. A second click opens its page.
- The tables stay below. They hold everything the picture shows, for readers who cannot use it.

### 4.5 Where it appears

- **Wars page**: a panel "Who fought whom" above the table.
- **Realm page**: the same component limited to that realm's wars, above its own table, when it has fought at least two different realms.
- With no war at all, the panel is absent.

### 4.6 Coats of arms

Once F1 is coded, the dot can be replaced by the realm's shield. The component leaves room for it.

## 5. Changes by file

All in `viewer/src/app`.

| File | Change |
|---|---|
| `warGraph.ts` | New: links, order around the circle, state for a year |
| `components/WarGraph.tsx` | New: drawing, slider, list of wars |
| `views/Lists.tsx`, `views/EntityPages.tsx` | The two panels |
| `i18n/lang/en.json`, `fr.json` | Texts of section 7 |

No new dependency. `docs/dev/viewer.md` at the repository root gets a paragraph.

## 6. Determinism and compatibility

The engine, the export, `schemaVersion` and the golden files are untouched. Old saved worlds work, since the war list is already read
by the current tables.

## 7. Texts in both languages

| English | French |
|---|---|
| Who fought whom | Qui a combattu qui |
| {attacker} attacked {defender}: {count} wars, {dead} dead | {attacker} a attaqué {defender} : {count} guerres, {dead} morts |
| Never at war | Jamais en guerre |
| Arrows run from the attacker to the defender. Allies are named on the page of each war. | Les flèches vont de l'attaquant au défenseur. Les alliés sont nommés sur la page de chaque guerre. |

The second line has a form of its own for a single war. Causes, outcomes and war names already exist in both languages.

## 8. Tests

Targeted only, with `node --test`:

- Links and counts match the war list, for a pair at war one way and both ways.
- Same world, same order. The order never has more crossings than the order of the file.
- A year before the first war gives no arrow. The last year gives every war once.
- A war without an end year is dashed.
- A world without war, and a world with one war.
- 40 realms with many wars: the order is found in less than 50 ms on the test PC.

## 9. Browser checklist

1. Open the Wars page of seed 7. Compare three arrows with the table.
2. Move the slider, then play. No realm moves on the circle.
3. Point at an arrow, click it, and open a war from the list.
4. Click a realm. Only its arrows remain.
5. Open the page of a warlike realm and of a peaceful one.
6. Use the keyboard only. Check a phone-sized window, light and dark themes, and French.

## 10. Upstream readiness

One branch from `main`, `feature/war-graph`, almost entirely in new files. If the slider comes first here, its move out of `WorldMap.tsx`
is a commit of its own. Nothing is pushed or proposed without an explicit request.

Effort: **M** with the slider, **S** without it.

## 11. Decisions

| Question | Choice, 2026-12-24 |
|---|---|
| Shape | A circle of realms with arrows |
| Year slider | Yes |
| Place | The Wars page and each realm's page |
| Width of an arrow | Number of wars |
