# Design: maps for a Vintage Story world

Status: **coded, except the page of the viewer** (24 December 2026). Not yet tried in the converter.

## 1. Goal

Turn a planet, or one continent of it, into pictures that a converter turns into a playable Vintage Story world: heights,
biomes, rain, and a map in the format of Azgaar's Fantasy Map Generator. The towns of the history fall on the same ground
in the game.

| Map | In the game | Picture | One pixel | Heights in 16 bits |
|---|---|---|---|---|
| One continent, sea included | 50,000 × 50,000 blocks | 25,000 × 25,000 | 2 blocks | 1.25 GB |
| Whole planet, west meets east | 100,000 × 50,000 blocks | 40,000 × 20,000 | 2.5 blocks | 1.6 GB |

Both stay under the limit of 2 GiB. The converter enlarges the picture.

Out of scope: the conversion itself, a mod that takes players from one edge or one continent to the other, and buildings.

## 2. Who does what

The converter makes the world. The export only draws the ground.

| The converter | The export |
|---|---|
| World height, level of the sea, blocks | Heights in proportion to real metres, and which grey is the coast |
| Rivers, lakes, marshes, deltas | No water and no beds. The valleys of great rivers run down to the sea, and hills keep out of the others |
| Rocks, ores, volcanoes | Nothing |
| Temperature, wind | Latitudes to type in |
| Plants and soil of each biome | Which biome is where, and the rain |

The converter refused an Azgaar file in the layout of 1.156, where the biomes are a list inside the pack, so the export writes
the older one, where they are a table beside it.

The converter makes a map colder away from the equator, on both sides of it. A planet of legend is ice in the north and fire in
the south, so its true latitudes would freeze its deserts. For such a planet `settings.txt` calls the south edge 0 and fits the
north edge to the warmth of the planet (`legendEdges`). The warmth the converter gives was read off one of its maps. It stops at
about 30 °C, so the far south comes out cooler than the planet has it. The biomes are forced and do not change.

The converter stretches the picture between its darkest and lightest grey, so the coast is not at the grey it was drawn at.
`settings.txt` gives the sea level, the lowest and the highest point after that stretch. A log showed 66 % of sea where the map
has 73 %. The same log showed no river of its own, with 1 metre to a pixel. The worlds it converted well have 0 there.

## 3. Where the ground comes from

Orogen draws any window of a finished planet at any precision: `fineWindow` in
`viewer/public/orogen/v2/js/finish/fine-detail.js`. It adds ravines, layered cliffs and jagged coasts below the size of a
cell, and reads across the seam, so west meets east without work. What it holds of erosion and valleys has cells of 15 km,
or about 135 blocks on a continent. Its rivers are lines drawn over the ground, not beds.

`grow-planet.mjs` keeps what this needs with `--source`. An `.orogen` file saved by the page after "Add detail" has it too.
With 2.5 million cells it takes 5 to 6 minutes. 10 million cells ran out of memory on a machine of 16 GB.

The planet is not made smaller. A continent of 6,000 km becomes 50 km of blocks, so everything shrinks by about 125.

Five things are added, all by place and seed, so that a part of a map is the same as on the whole of it:

1. **A bend** (`bend.mjs`). Every line moves by up to about 100 blocks, or coasts that the planet draws straight stay
   straight. The ground, the rivers and the towns all go through it.
2. **Hills** (`hills.mjs`), 10 blocks high on plains and 40 in broken country. They are made with the tools of Azgaar's
   generator, ported under its MIT licence in `fmg-relief.mjs`: hills, pits, ranges with spurs, troughs. Each region has its
   own mix. Beaches and the planet's valleys have none.
3. **Dunes** (`dunes.mjs`) on flat desert: a gentle back, a sharp crest, a steep front, up to 35 blocks high and some 210
   apart, with small ones between. About half of a flat desert is sand. Orogen's dunes would be a crest every 30 blocks, so
   ours take their place, in the same seas of sand and beyond.
4. **Valleys of great rivers** (`valleys.mjs`), those of 1,000 m³ a second and more. The planet's ground is too coarse to
   lead water: along a river it goes up as well as down. The valley floor is 640 blocks wide, three blocks lower in the
   middle, and never rises on the way to the sea. It falls by a block in 2,500 at least, and near the sea by a block in 300
   at most, or the river would end in a waterfall. Where rivers meet, both are at the same height.
5. **Gentler ground around towns** (`towns.mjs`), over the width of their plan. A town within 700 blocks of a great river
   moves to its bank: the history sees squares of 100 blocks and more, and knows only that the river is near.

## 4. Heights

Chosen by the maintainer: the highest mountains stand between 3,500 and 5,000 m.

White is 5,000 m and the coast is a share of the grey, 0.3 unless told otherwise. Land up to 3,500 m is in proportion.
Above, it is squeezed so that nothing passes 5,000 m, unless the planet has nothing that high. The sea floor is squeezed
towards black. The land is a block above the coast at least, and the sea a block below it, so rounding never moves a coast.

With a world of 1,024 blocks that the picture fills, a block is 7 m.

## 5. Biomes

`climate.mjs` gives each Köppen class one of the converter's biomes, told apart by rain, height and relief where a class
covers several. The colours are those of the converter's paint tool. Two of its biomes are never used, Volcanic wastes and
Devastation: a planet does not say where they belong. Marsh is left to the converter too, which has an option for wetlands.

The climate has cells of about 10 km. Borders between biomes are smoothed and made to wander.

`--desert "Realm"` makes the land around the towns of a realm a desert, up to `--desert-reach` blocks from them, with more
sand than elsewhere. Mountains stay mountains. Great rivers keep a green strip on both banks, in every desert. Only the map
changes: the history was run on the planet's own climate and stays as it is.

Two more wishes for one town (`places.mjs`), on the map only. `--between-arms "Town"` moves it to the ground between two great
rivers, just above the place where they meet. `--salt "Town"` lays a flat plain of salt about 1,200 blocks across near it, off
the great rivers and away from other towns, on the flattest ground close by.

## 6. The files

| File | Content |
|---|---|
| `height.tif` | 16-bit grey, one strip per row, no compression, with GeoTIFF tags for the position and the scale |
| `height.png` | The same in PNG, with `--png` |
| `rain.png` | 16-bit grey, 0 to 3,000 mm a year |
| `biomes.png` | One flat colour for each biome, without blending |
| `azgaar.json` | Cells, heights, temperature, rain, biomes, rivers, realms and towns, in the layout of version 1.110 and with the latitudes of `settings.txt` |
| `preview.jpg` | Shaded relief with rivers and towns, to look at |
| `towns.csv` | Name, realm, inhabitants, years, and the block it stands on |
| `ruins.json` | The abandoned places, with `--ruins`: see below |
| `settings.txt` | What to type in the converter, under the names of its own options |

JPEG is used for the preview only: it has 256 heights, and it blurs the colours of biomes. Rain and biomes are at most 8,192
pixels wide.

### Ruins

`--ruins` needs a history made with `--with ruins,reclaim`. `--years-after 200` implies it, and shows what is abandoned 200 years
after the end of the history, up to 500. Other files do not change: the biomes are those of the wild country already.

`ruins.json` has `lastYear`, `yearsAfter` and two lists, with places in blocks as in `towns.csv`.

- `ruins[]`: `x`, `z`, `name`, `kind`, `leftIn`, `yearsEmpty`, `cause`, `height`, `state` of the houses, `stands` (each part with its
  material and state), `traces`, `leftBehind`, `lastToLeave`, and with `--years-after` the `land`: what it becomes, how far the
  fields have closed over, whether the harbour has silted up, and which animals are back. `builtOverBy` names a town that
  stands on the same spot, so nothing of that ruin should be built there. Words are given in English and French.
- `roads[]`: abandoned made roads of which something is left, with `surface`, how much is `left` from 1 to 0, `bridgesStand`, and
  the `line` in blocks. The recorded line is coarse, and ends at the place the history has for a town: a town moved to its
  river's bank can be some hundred blocks from it.

## 7. Same place in the history and in the game

The history reads its ground from a rectangle of the planet, from the centre of its first pixel to the centre of its last.
The export uses the same rectangle and the same rule (`frame.mjs`). A history run on a continent can also be shown on the
map of the whole planet, with `--world-window`.

On the real planet a rectangle in degrees is narrower near the poles. The history ignores it, and so does the game.

## 8. How to run it

```
cd viewer
node dev/grow-planet.mjs 1234 my.planet --terrain 2500000 --source my.source
node dev/export-game.mjs my.source out                                             # the whole planet
node dev/export-game.mjs my.source out --window 300,120,110,110 --world my-world.json.gz
node dev/export-game.mjs my.source out --window 300,120,110,110 --cut 6000,4000,2048,2048
```

`--blocks` is the width of the map and `--blocks-high` its height, for a map that is not square. `--ocean 5000` keeps an edge
of open sea that wide (`open-sea.mjs`): land that reaches into the edge is left out whole, so no isle is cut in two, and the
sea is deep there. A large land in the edge is an error, and asks for a wider window.

`--window` is in pixels of the planet's map of 1,024 × 512. Add `--turned` for a continent of the southern half, so that its
pole is at the top. `--world-window` and `--world-turned` say which part the history was run on, when the map shows another one,
for instance moved aside to have the mouth of a river in it. `--cut` keeps a rectangle of the finished map at its true scale, to try the converter on. `--coast`,
`--hills`, `--size` and `--blocks` change the rest.

## 9. Checked, and not checked

Checked: two cuts agree where they overlap to a third of a block, whatever the number of cores. On one map, a great river was
followed for 12,000 blocks from an inland town to the sea: nowhere would water have to stand a tenth of a block deep to go on.
The first and last columns of the planet differ no more than two neighbours do. The rest is in `src/app/exportGame.test.ts`.

Not checked: the converter itself, a map at full size, and the Azgaar file in Azgaar's own page.

## 10. Decisions of the maintainer

1. Heights: the highest mountains between 3,500 and 5,000 m. The world's height and the sea are set in the converter.
2. Hills: moderate, 10 to 40 blocks.
3. Rivers: first dug into the ground, then left to the converter. The digging was coded, seen and removed.
4. Relief after the model of Azgaar's generator, with dunes in the deserts.
5. The desert of a realm can be made on the map alone, without touching its history.
6. A capital on a great river has a way to the sea.

## 11. Left to do

A page of the viewer that chooses the world, the part and the settings, and has the local server write the files.
