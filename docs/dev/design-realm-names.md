# Design: realm names on the map (F2)

Status: **choices validated by the maintainer of the fork, 2026-12-24. The names are coded; the shields of 4.5 wait for F1.** Feature F2 of the source features audit
(`source-features-audit.md`, branch `docs/source-features-audit`). Line numbers refer to `main` at `c6963b96`,
and to Fantasy Map Generator (FMG) at `3cd1a6b`.

## 1. Goal

The world map names each realm on its own land, for the selected year. Today realms are told apart by colour only, and the reader
must look up the colour in the side panel. Town names already exist (`viewer/src/app/mapLabels.ts`).

Out of scope: any change to the engine or the world file, names of regions, seas or mountains, and moving names by hand.

## 2. What was measured

Two generated worlds, seed 42 (8 realms, 300 years) and seed 7 (10 realms, 400 years), one year in fifty.
Both have 1,024 regions, 32 by 32.

| Finding | Value |
|---|---|
| Size of a realm's main part | 1 to 18 regions, so at most 2% of the map |
| Realms in several parts | 42 of 121 cases, up to 7 parts |
| Names that fit inside their realm at 11 pixels, whole world shown on 800 pixels | 54 of 121 |
| The same at zoom 2 | 102 of 121 |
| The same at zoom 4 | 121 of 121 |

**Realms are small islands of colour in a wide unclaimed land.** That decides the design.

## 3. Why the FMG method is not ported

FMG (MIT, © 2017-2024 Max Haniyeu, Azgaar) stretches the name along the realm: it casts rays from the centre to the
border every 9 degrees, picks the best pair and bends the text along it (`src/renderers/labels/fit-state-label.ts`,
`label-raycast.ts`). It works because FMG realms cover nearly all the land and touch each other.

Here more than half of the names would not fit with the whole world shown. The method also relies on FMG's own map state (`pack`, `options`,
`Pack.findCell`). This design keeps the aim, writes a short rule of its own, and copies no code.

## 4. Validated design

### 4.1 Rule

1. Take the realm's **largest part** in that year. Smaller parts get no name.
2. Centre the name on it. The name **may run over the border**, since the land around is mostly unclaimed. A dark outline keeps it readable.
3. The size follows the realm on the screen, from 12 to 26 pixels, with slightly spaced letters.
4. If the place is taken, try above, then below. If all three are taken, leave the name out. Larger realms go first.
5. Realm names are placed **before** town names, which then avoid them.

This rule was simulated every ten years on both worlds, 613 names in all, with estimated letter widths:

| Map | Zoom | Centred | Moved | Left out | Capitals without a place, of 551 |
|---|---|---|---|---|---|
| 800 pixels | 1 | 586 | 25 | 2 | Not shown at this zoom |
| 800 pixels | 2 | 602 | 11 | 0 | 36 |
| 800 pixels | 4 | 613 | 0 | 0 | 35 |
| 360 pixels | 1 | 469 | 76 | 68 | Not shown at this zoom |
| 360 pixels | 2 | 582 | 29 | 2 | 27 |

With the whole world shown on 800 pixels, 111 names of 613 cross land held by another realm. A name keeps the hue of its own realm for that reason, see 4.3.

The simulation leaves out the map's buttons, icons and dots. A capital without a place next to its dot gets one on
zooming in or on moving the pointer over it, as today.

### 4.2 Year, zoom and globe

- The name follows the year slider. It moves only when the realm's land changes, and disappears when the realm ends.
- Names show from the farthest zoom. They fade out from zoom 7, where hamlets get their names and a realm fills the screen.
- On the globe, the centre goes through the same projection as towns (`GlobeViewport.tsx`), the text stays flat, and names on the far side are hidden.
- On a world that wraps east to west, a realm across the seam counts as one part and gets one name.

### 4.3 Appearance

- System font as for towns, small capitals, semi-bold, wider spacing. Towns keep their plain style, so the two are never confused.
- Fill: the realm's hue, lightened to stay readable on the terrain. The dark outline is the same as for towns.
- A realm that is dimmed by the focus has a dimmed name (`dimmed`, `views/WorldMap.tsx`).
- The names stay when the map is coloured by culture or faith, in plain cream, since the hue then means something else.
- A new switch, "Realm names", in the list of layers, on by default. It is independent of "Territory".

### 4.4 Clicking a name

Pointing at a realm name highlights nothing new, and a click does the same as the realm's line in the side panel: it focuses the realm.

### 4.5 Coats of arms

The coats of arms design (F1, validated) leaves the map to this feature. Once F1 is coded, a small shield can stand before the name,
as tall as the text and at least 16 pixels. The rule of 4.1 then counts the shield in the width. Below that size a shield is a blot, so
it is left out rather than shrunk.

## 5. Changes by file

All in `viewer/src/app`.

| File | Change |
|---|---|
| `realmLabels.ts` | New: parts of a realm, centre, size, order |
| `mapLabels.ts` | `layoutNames` accepts places already taken by realm names |
| `components/MapViewport.tsx`, `GlobeViewport.tsx` | Draw and hit-test the new names |
| `views/WorldMap.tsx` | Data for the year, switch, click |
| `i18n/lang/en.json`, `fr.json` | One new text |

No new dependency and no licence entry. `docs/dev/viewer.md` at the repository root gets a paragraph.

## 6. Determinism and compatibility

The engine, the export, `schemaVersion` and the golden files are untouched. Positions come from the ownership of the year only,
without any random draw. Old saved worlds work, since they already hold what `timeline.ownersAt` needs.

## 7. Texts in both languages

| English | French |
|---|---|
| Realm names | Noms des royaumes |

The names themselves come from the world and are not translated.

## 8. Tests

Targeted only, with `node --test`:

- One region, one large part and several parts: the name sits on the largest. Equal parts always give the same choice.
- A realm across the seam has one part and one name.
- Two names never overlap, and a town name never covers a realm name.
- The larger realm wins a disputed place.
- An ended realm has no name. The name stays in place when the land does not change.
- On the globe, a realm on the far side has no name.
- Time for one year, with a target below 4 ms on the test PC, since playback redraws every year.

## 9. Browser checklist

1. Open the map: every realm of the last year is named, on the globe and on the flat map.
2. Play the history. Names appear, move and vanish with the realms, without flicker.
3. Zoom from the whole world to a town. Realm names give way to town names.
4. Focus a realm by clicking its name. The others are dimmed.
5. Switch to culture and to faith colours, then turn the names off and on.
6. Check a phone-sized window, light and dark themes, and French.

## 10. Upstream readiness

One branch from `main`, `feature/realm-names`, then a small one for the shields after F1. The change touches files that upstream edits
often (`WorldMap.tsx`), so it stays small there and keeps the logic in a new file. Nothing is pushed or proposed without an explicit request.

Effort: **M** for the names, **S** for the shields.

## 11. Decisions

| Question | Choice, 2026-12-24 |
|---|---|
| Placing | Centred on the realm, free to run over its border |
| Colour | The realm's hue, lightened |
| Coat of arms | Beside the name once F1 exists, when it is at least 16 pixels tall |
| Click on a name | Focuses the realm, as in the side panel |
