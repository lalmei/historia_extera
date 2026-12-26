# Design: planets of legend

Status: **engine and command line coded** (24 December 2026). The page of the viewer that grows planets does not offer it yet.

## 1. Goal

A planet that no sun and no history of plates would make, for a world of fantasy: three continents in the middle of the map, a
north of ice, a south of fire. World Orogen's engine makes it, so mountains, rivers, glaciers, soils and harvests follow.

What it has:

1. Continents of different sizes, where a table puts them.
2. A glacial north and a burning south, on each of them. The change from one to the other is gradual.
3. A wall of ice in the far north, with icebergs before it.
4. A very hot sea of storms in the far south.
5. Rough coasts, and an outline of its own for each land.
6. A warm belt south of the middle of the map.

## 2. The lands

`viewer/public/orogen/v2/js/tectonics/scenarios/placed-lands.js`, scene `lands`. `THREE_LANDS` is an example: a tall land in the
west, a broad one in the centre, two lands among isles in the east.

A planet can bring a table of its own, a JSON list with the same fields: `--lands my-lands.json` for `grow-planet.mjs`, or
`viewer/public/worlds/my-lands.lands.json` and `&lands=my-lands` for the page. That folder is not under version control. An
`.orogen` file keeps the table it was grown from.

| Field | What it says |
|---|---|
| `name`, `lon`, `north`, `south`, `halfKm` | The middle in degrees of longitude, the two ends in degrees of latitude, half the width in km |
| `parts` | Ovals that make the outline: degrees north of the equator, km east of the middle, half the height in degrees, half the width in km. Without them the land is a winding column |
| `isles` | The oval in which isles rise, and how many, 0 to 1 |
| `ranges`, `trench` | Old ranges inland, and the stretch of coast an ocean goes down under, as azimuths |
| `seed`, `drawnAt` | Keeps this land the same on every planet, and when it is moved to another longitude |

The seed of the planet moves and stretches the parts, bends the whole drawing, adds headlands and bays, and says where the
ranges run. A small piece of land would lie under the sea, so a low range holds every isle up.

A history of 40 million years then moves the plates a little. It raises the range along the trench and the isles off the
coast. Rifts and collisions are off, or a land would break in two.

## 3. The climate

`viewer/public/orogen/v2/js/climate/legend.js`, option `climateOptions.legend`.

The planet's own climate is calculated first, with its winds and seas. Then every latitude is moved to the warmth and the rain
that the tables in `LEGEND` give it. A place keeps two thirds of how it differs from its latitude, so coasts stay milder, rain
shadows stay dry and mountains stay cold. The south has hardly any seasons.

This happens once, before anything reads the climate. Snow, rivers, biomes and crops need no change of their own.

| Latitude | Warmth of a year | Rain of a year |
|---|---|---|
| 60 north | -15 °C | 580 mm |
| 24 north | 7.5 °C | 1,030 mm |
| the equator | 17.5 °C | 900 mm |
| 24 south | 28.5 °C | 240 mm |
| 36 south | 33.5 °C | 200 mm |
| 50 south, open sea | 39 °C | 3,600 mm |

The winds are those of an ordinary planet. They only place the rain within a latitude.

## 4. The wall and the sea of storms

The wall is ground: 150 to 500 m of ice above the sea, from about 73 north, with a wandering edge. Icebergs are small isles
before it, fewer with distance. On a map for a game it is as steep as the cells of the planet allow.

The storms are rain and heat on the pictures for a game: `export-game.mjs` gives the sea of such a planet the rain of its
latitude. Thunder is for the game to make.

## 5. How to run it

```
cd viewer
node dev/grow-planet.mjs 2 my.planet --scene lands --legend --terrain 2500000 --source my.source
node dev/export-game.mjs my.source out
```

The page shows the same planet at `/orogen/evolution.html?seed=2&scene=lands&legend=1`, in detail as soon as it is grown.

Either option works alone: three lands under an ordinary sun, or a planet of plates with a north of ice.

## 6. Checked, and not checked

Checked: a planet of the ordinary scene is the same byte for byte as before. `src/app/legendPlanet.test.ts` holds the sizes of
the example's lands on three seeds, a table of one's own, the climate tables, and the wall.

An `.orogen` file saved from such a page keeps its scene, its table of lands and that its climate is a legend's.

## 7. Left to do

The choice of a planet, and a switch on the page: for now it takes a link.

## A history on one of the lands

`node dev/cut-land.mjs <planet.source> <folder> --window x,y,width,height` cuts one land with its climate, ore, rivers and
latitudes. Run the engine on the folder's `terrain.json`. Use the same window with `find-origins.mjs` for the first eras, and
as `--world-window` with `export-game.mjs` for the towns on the map of a game.
