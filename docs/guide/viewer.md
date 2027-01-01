# Reading a world

The viewer reads a completed Historia Extera export. It never changes the simulated history, but it can work out from
the recorded events how a realm or a person's life stood in an earlier year.

## Worlds Library

The library lists saved JSON exports, newest first, with the world name, export date, seed, simulated years and number
of civilizations of each. You can search by name, seed or file. Select a name to expand its row, which then gives the
size, engine, schema and file, a low-resolution biome map and a summary of the final year. **Open chronicle** opens
the world, and the icon buttons [continue it, run it again, open its settings or delete
it](getting-started.md#run-regenerate-and-continue).

A row is disabled when the viewer cannot read its schema version; the supported range is listed in the [export
reference](../reference/export.md). An older export that is still readable may lack panels added later, and the viewer
then marks what is missing instead of inventing defaults.

Generating and managing worlds takes the development server or the packaged app. A static viewer build only reads
files already available to it.

## Finding your way

The index on the left lists the pages of the world in groups, and opens as a drawer on a narrow screen. At its foot
are the seed, the years, the number of events, the schema and the engine.

| Group | Pages |
|---|---|
| **System** | Cosmology, Formation |
| **Chronicle** | Overview, Map, Timeline, Written history |
| **Peoples** | Civilizations, Houses, Figures, Cultures, Nomads and hordes |
| **Places** | Settlements, Regions, Trade, Holy sites, Libraries, Ruins, Beasts and plants, Travel |
| **Conflict** | Wars, Plagues, Disasters |
| **Knowledge** | Claims, Papers |
| **Faith** | Faiths, Artifacts, Legends, Customs, Secrets |

Battles have pages but no list: reach them from their war, a timeline entry or the map.

Some pages and panels need an [optional feature](../simulation/optional-features.md), chosen when the world is made,
and are absent from any other world. The linked page explains how each one is simulated.

| Feature | Where to read it |
|---|---|
| `land` | [**Fields and woods**](#entity-pages-and-lists) on a town or a region, **Worn land** on the map |
| `mines` | [**Seams**](#entity-pages-and-lists) on a mining town or a region |
| `climate` | [**The climate**](#overview-map-and-timeline) on the overview, and a line under the year on the map |
| `herds` | [**Herds and catch**](#entity-pages-and-lists) on a town, sicknesses of beasts under **Plagues** |
| `fires` | **Fire and water** on a town |
| `markets` | [Prices](#prices-and-coin) on a realm, a town or a trade route |
| `vassals` | [Overlords, vassals and companies](#vassals-and-hired-soldiers) on a realm, **Wars** and the map |
| `learning` | **Techniques it knows** on a town, **Techniques of the world** under **Claims** |
| `heresies` | **Heresies** on a faith |
| `contact` | **Its neighbours outside the realms** on a town, and the town a group trades with on the map |
| `raids` | **Raids from outside the realms** on a town, and the raids of each tribe on the page of your peoples |
| `working-lives`, `common-trades` | The page of each person, and **Occupation** in the list of people |
| `local-seasons` | The seasons of wars and sieges in the chronicle |
| `nomads` | **Peoples on the move** on the map, **Life on the move** on a town |
| `hordes` | The horde of the year on the map, **Hordes** on a town and a realm |
| `hard-seasons` | **Stores and bad seasons** on a town, **Getting through bad seasons** on a realm |
| `moved-goods` | **Food and goods on its roads** on a town |
| `births-and-deaths` | **Births, deaths and moves** on a town |
| `refugees` | **Where its people went** on an abandoned town, **People it took in** on others, **People who took to the wild here** on a region |
| `rumours` | **What others say happened here** on a town, **What is told here of the others** on a realm |
| `omens`, `old-omens` | **Signs before the end** on the overview, when the author of the peoples wrote an ending |
| `ruins` | The page **Ruins**, and the page of each abandoned place |
| `reclaim` | [**Years after**](#overview-map-and-timeline) on the map and on the plan of an abandoned town |
| `legends` | The page [**Legends**](#legends), and the pages of what they are about |
| `secrets`, `plots` | The page [**Secrets**](#secrets), and the pages of people, places and objects |
| `customs` | The page [**Customs**](#laws-feasts-and-sayings), and those of realms, cultures and towns |
| `nature` | The page [**Beasts and plants**](#beasts-plants-remedies-and-daily-life), and those of regions, towns and realms |
| `travel` | The page [**Travel**](#roads-and-journeys), and **Roads from here** on a town |
| `papers` | The page [**Papers**](#papers-of-the-time), and those of people, towns, realms, wars and artifacts |

`free-legends` and `free-peoples` have no page of their own. They let legends, and the other invented things, touch
peoples you wrote.

## Evolving a world

Choose **Evolving planet** in the new world form to grow the planet before its history. The globe runs locally and
needs WebGL. Allow several minutes for 1,200 million years of plate motion at 40,000 cells and the final terrain at
160,000 cells. The years field sets only the length of recorded history. Quick generation skips both this process and
prehistory.

While the first plates are being simulated, the page tells how the world came to be, from the Big Bang on. A spinner
marks each step of the first three minutes, from inflation to the first nuclei. Under each stage, a line in italics says
what can still be seen of it today, or how sure anyone is. Then light goes free, the first stars
light up, and this world's own galaxy gathers and takes its shape: its bar, arms or smooth round cloud, as the
Cosmology page describes it. The view closes in on the place in it where the star is about to be born. The stages
up to the first stars are the same for every world, and wait there if the generator has not answered yet.

The world's own formation follows. Dust gathers into this system's
planets, the view closes in on the new world, and the last great collision leaves whatever moons it has. The world
crusts over under steam, rains out its seas and is struck by falling rock. Then it grows continents, turns green and
later rust-red in its shallows, and clears to blue around one supercontinent. Behind it are its own star, in its true
colour and as large as it looks from there, and the system's other planets. The supercontinent is the land the plates
start from, with the same coasts; how its pieces rise and gather before then is an illustration.

**Skip to the plates** goes on as soon as there are plates to show. They play from the beginning, and the page moves
on to Prehistory when they end. Choose **Prehistory** to go sooner, or **Birth** to watch the formation again, where
**Previous** and **Next** move between its stages. A saved world keeps the same account under **Cosmology**.

**Start Historia** carries the finished planet's rivers into recorded history. Only the greatest are drawn and count
as rivers for the towns, trade and floods of the simulation. Histories saved before this was added keep the rivers
they were made with.

### Life while the plates move

Every planet's plates move for 1,200 million years, and people appear at the end of them. The first animals come 300 to
800 million years earlier, depending on the seed. Under **Planet**, **Life on this planet** tells what happened between
the two in 10 to 15 moments. It opens once the plates have all been simulated, and works on saved planets too. Choose a
moment to see the continents as they were then. A mark on the time bar shows the first animals.

Moments marked **From the plates** take their date and their cause from this planet: a continent that tore, two that
joined, a supercontinent that gathered or broke up, a flood of lava. What they did to life, and the living things
themselves, are invented from the seed. Nothing in the Stone Age or the history depends on them.

### The first homeland, or several

A seeded model chooses one habitat for the species, favoring suitable temperature, rainfall, elevation, wild food and
connected land. Learning progresses there over generations, and **Emergence** ends when the group can pass complex
skills to its young. **Stone Age** starts 120 people in that same place and plays from there. Every other population
descends from migrants.

**First people** changes where that happens:

- **Where this world places them** is the first choice for a saved world that records its first people: one begun from
  the Stone Age, or one with written peoples. It uses their recorded origin, or else their oldest town.
- **In the best habitat** is the seeded model above.
- **On each distant land** gives a homeland to every land that holds at least 4% of the ground people can live on.
  Lands less than 600 km apart count as one, as the islands of an archipelago do. Each starts 120 people with a
  tradition of its own, and they may meet later by sea.
- **Where I place them** adds or removes a homeland in each region you select on the map.

Changing it plays prehistory again from the start, and leaves the recorded history alone.

You can step by 1,000, 5,000 or 10,000 years, or play and rewind through 100,000 years. The model updates every
century. Select a region to follow it as time advances.

A new planet opens on **Emergence** and a saved one on **Stone Age**. Each keeps its place when you switch.

The map shows **Groups** first: one dot for each camp of about 40 people, rings where bands gather for a season, and
white marks for the old monuments some of those places have. While it plays, choose **Density** to watch people
spread, **Traditions** and **Mixing** to see them divide and meet, **Specialties** to see what people live by, or
**Skills** and **Farming** to follow what they learn.

### Ice ages

Three ice ages pass in 100,000 years. The strip above the time slider shows when, and the line under the date says how
much colder the planet is and how much of its land lies under ice. At their depth it averages up to 7 °C colder: about
3 °C at the equator and 15 °C at the poles. Rain falls by up to 30%, and ice sheets grow outward from the cold land
and bury what they reach. Cold land feeds far fewer people, while hot lowlands can feed more. White marks regions too
cold to live in. The last ice melts by year 95,000, so recorded history opens in the planet's present climate. Sea
level stays the same throughout.

Choose **Satellite** to see the planet from space, on the globe or the flat map. Ice sheets and sea ice spread from
the poles as an ice age deepens and draw back as it ends, while forests beyond them thin to steppe. **Clouds** adds
the weather, always that of the present climate. It is off at first, because clouds and ice are both white.

### Running only prehistory

You can explore prehistory without a recorded history. Open **Prehistory** on a saved planet, or make a new planet and
stop before **Start Historia**. Under **Experimental model** you can switch off ice ages, depletion, character,
limited focus or farming, change the speed of learning, or draw new chance events. The same planet runs again at once,
so changing one thing at a time shows you what it does.

### Reading the population

**People** counts the whole planet, and **Traditions** counts the traditions on it, each of which can span many camps
and regions. The simulation tracks regional populations, so camp sizes and locations are estimates: **Living** divides
the population of each occupied region by 40, rounds, and counts at least one camp per region.

**Density** shows people per 100 km² of usable land. The 128 × 64 grid accounts for latitude on a planet with a 6,371
km radius, and water, high mountains and inhospitable climates reduce the area. The global figure divides all people
by the usable area of occupied regions. A newly reached region can have very low density. The red-to-gold scale uses
the logarithm of one plus density, and its upper bound follows the highest density in the current frame, rounded up to
a power of two, so check the legend before comparing colors across dates.

**Food** maps the potential supply of plants, game and fish, even in unoccupied regions, and darkens as land is used
up. It uses Orogen's gathering estimates, excluding crop and livestock yields. If those estimates are missing, the
viewer approximates food from habitat quality and proximity to coasts and lakes.

**Living** estimates how many people that food can support at the selected date, allowing for local skills, stocks,
climate and net crop gains. For an empty region the estimate leaves out local skills. It is a snapshot, and can differ
from the food available during the last century, before harvesting and learning.

**What is left of the wild** compares plants, game and fish with land nobody uses. Skilled hunters take more than
herds can replace. Herds grow back from the survivors, so a ruined one recovers slowest, including while the land lies
vacant.

### Following a journey

Choose **Routes** on the globe or flat map. Pale paths mark actual founding trips and resettlements up to the selected
date, and gold shows arrivals during the chosen step. Dashed coral marks the proposed routes of returning scouts and
failed trips, though an unsuccessful party may have turned back before reaching the far end. Select a region to see
only the journeys touching it.

**Events** gives the year, participants, temporary stops, distance, highest elevation and outcome of each journey. The
year identifies the century in which the journey resolved, and stops along the path take place within that century.
The settlement total includes repeat foundations and excludes the original homeland.

**Events** also adds up why people left: growing numbers, depleted land, the ice age, disaster or exploration. As
crowding increases, growth slows and more groups leave. Hungry communities send several camps at once, and can move
away altogether if a place has room for all. The fiercest may take land from another people.

Most moves favor nearby land with spare food. Expeditions can follow coastal strips and mountain passes across land
unsuitable for settlement, but long ones require stored provisions and tracking skills. Travel costs reflect distance,
relief, temperature, rain and food, and the model checks exposure on successive legs of the route. Survivors can turn
back when food runs short, and those who arrive may still die out in later shocks.

These are experimental rules for an imagined planet, and do not reconstruct a particular society. Two published
figures serve as points of comparison. A [model of Ice Age Europe](https://pmc.ncbi.nlm.nih.gov/articles/PMC4500234/)
estimated 2.8–5.1 people per 100 km² in inhabited areas, and a [study of 32 contemporary foraging
societies](https://pubmed.ncbi.nlm.nih.gov/21393537/) reported an average of 28.2 adults sharing a residential band.

### Character

Each people has a character of eight traits. **Character** on the map shows one of them, and **Traditions**
lists them for a people or a region.

| Trait | Helps | Costs |
| --- | --- | --- |
| Aggression | Takes land from other peoples and holds its own | Fewer visitors to learn from |
| Wanderlust | Leaves sooner and sails further | More people lost on the way |
| Piety | Keeps distant groups one people | Hard to leave sacred ground |
| Tradition | Forgets little and resists absorption | Discovers little |
| Trade | More visits, and help in a drought | Illness travels too |
| Learning | Discovers and masters skills sooner | Some food |
| Stewardship | Herds and plants last | Feeds fewer people today |
| Sharing | Disasters kill fewer | Gathers a little less |

Migrants carry their character with them. Small founding groups are unusual samples of their people, and a new people
exaggerates some of its parents' traits, while hunger, disasters and visitors shift a community slowly. Character does
not pass into recorded history yet.

### Skills and forgetting

Skills take tens of thousands of years to accumulate. Each community excels at only a few, marked ◆: two to four for
foragers, depending on numbers, and up to six once crops take a quarter of the work and feed specialists, who also
learn faster. The land decides which are worth it, so hunters turn to plants when game runs out. Any other useful
skill stays at a basic 35%, and a neglected one slips back to that level.

Choose a technique in **Skills** to see its prerequisites, map its proficiency and track change over the last
millennium. The global value is a population-weighted mean, but the 28% prerequisite applies within each region.
Fishing, for example, requires stone tools, and net making requires fishing and cordage. A group without access to
fish gradually forgets both fishing and net making, and can recover them through migration or renewed practice.

| Branch | Skills and uses |
| --- | --- |
| Foundations | Foraging and stone tools improve food yields. Fire tending protects against cold. |
| Hunting | Tracking aids migration. Hunting provides food. Hide working and sewing help people live in cold climates. |
| Survival | Shelters protect against cold. Herbal remedies reduce deaths from illness. Food preservation helps during drought and prey shortages. |
| Water | Cordage enables nets and sewing. Fishing, stone tools and fire tending allow groups to experiment with dugout canoes. Canoes increase catches on rivers, lakes and coasts. |

Boat building and navigation can spread with migrants. Independent invention is sporadic even when prerequisites are
met.

Fishing from a canoe requires no navigation, but crossing the sea does. A community that has just learned both skills
can cross a strait of up to 60 km, and its range grows with the weaker of the two, to 300 km when both are mastered.
That limits the longest single hop: crews can land and rest on islands too small to settle, then sail on. Few leave
for land beyond a strait, and the risk rises with the distance at sea, so some continents are reached late or never.
Boats need low shores for launching and landing, and sailors can march through a neighboring region to a better beach.
These thresholds are gameplay assumptions.

### Traditions and population loss

Bands move along passable land routes. Hunger, drought, prey shortages, cold and illness can empty a region: fewer
than 15 people after migration counts as zero, and then only new arrivals can resettle it. If every band disappears,
playback stops and you can rewind. **Events** shows highlights from the selected step and all events for a selected
region, including forgotten skills and returns.

A tradition is a community that learns together. It has a name of its own, in the sounds of its language, and a
description of what it lived by and where when it first stood apart, such as "Fishers of the coast". On the
**Traditions** map, colors represent traditions, blended by local share. The **Traditions** panel groups the surviving
and extinct branches by ancestry.

**Specialties** shows what each region does most, out of eight kinds of work: gathering, hunting, fishing, hides and
warm clothing, building, stoneworking, seafaring and healing plants. They follow the land and the skills people have.
The young learn first what their elders do most, up to 35% faster, and the rest more slowly.

A community parts from its tradition when practices diverge and one of these holds for long enough:

- exchange with the main group stays weak
- it lives more than 2,200 km from the homeland
- its neighbours live by other work, as hunters of the heights beside fishers of the shore

Reconnection erodes this separation. Sustained ties to a larger tradition can lead to assimilation, though the
original ancestry remains visible. Expand **Exchange links** to follow visits and migration.

Expand a tradition to see:

- what it does most today, which may no longer be what its description says
- its **customs**: dwelling, burial, ornament and tools. A daughter keeps about three in four of her
  mother's. One changes every six thousand years or so, half the time to a neighbour's
- its **nearest kin**, when they parted, and whether their languages are still alike
- the skills it had when it began. Members learn its strongest one 28% faster where they can practice it

Settlements and cultures of a recorded history that began here keep these names and show the same facts.

When groups meet, each skill blends by headcount and contact helps learning. The simulation tracks the two largest
local traditions and folds smaller shares into the majority. The minority share itself blends into the majority by 10%
each century unless arrivals or exchange renew it. **Mixing** highlights regions where both account for at least 10%.

### Tracing a crop

Choose **Farming**. Blue-gray regions forage and cream regions manage wild plants; neither practice adds crop yield.
Dots mark independent starts of cultivation, and matching colors trace the spread of each tradition through visits and
migration. Select an adopter to see when cultivation began there, the immediate teacher and the original discovery,
with its date, founding culture and the number of regions still using its methods.

Repeated trials can build local knowledge where wild plants and skills are available. Cultivation starts with small
plots, and selection can lead to domestication over many generations. The farming stage marks communities that have
devoted at least half their effort to fields after domestication. It persists if effort falls while cultivation
continues, so inspect current field effort separately. People can also lose the practice, or keep fishing and foraging
where fields offer little benefit.

Rainfed crop suitability approximates opportunity. It cannot establish which wild ancestors were present. Older
planets without usable crop data continue with foraging. See the [evidence and limitations](../stone-age-evidence.md).

### Beginning recorded history

Advance to the desired millennium and choose **Start Historia**, on a new planet or through **Map → Prehistory** on a
saved one. Reopening the planet recomputes prehistory using the current model. Starting early takes only the knowledge
and lineages present at that date. If everyone has died out, rewind to an inhabited date or try another planet.

When the run ends, the new history opens in Reading. To replay it, open **Map → History** and press play.

Such a history opens at **year 0** with up to six independent city-states. They are the most populous farming
communities that stand well apart, each at its region's original centre with the people of all its residential camps.
If nobody farms yet at the chosen date, the largest communities are used. Everyone else, from smaller farming villages
to hunter-gatherers, stays outside the record, and their land is open to settlement.

Select a settlement to see the source region, date of the latest settlement, original population, cultural shares,
subsistence and crop origin, and expand **Inherited skills** for all 15 local proficiencies. These details stay even
if a town changes hands or disappears. Culture pages show the branch's origin, parent and skills at divergence.

Stone Age traditions carry no political institutions. Each city is the capital of its own realm, even where two cities
share a tradition. Historia draws a monarchy, theocracy, oligarchy or republic for each tradition with a farming city,
and a chiefdom for the others. Minority traditions in those cities keep their identities without gaining extra
settlers or territory. Names, dynasties and offices begin with the record, and political dispositions start at the
midpoint. Population and ownership then follow the annual systems. The requested years run from year 1 onward.

The food available to existing settlements starts from local land, water and crop yields, including the effects of
skills and depleted stocks. Annual harvests, trade, distance and other pressures modify that base, and preservation
softens poor harvests. Established farming and fish-dependent settlements start with those trades. Advanced herbalism
with preservation carries medicinal knowledge into the apothecary practice, and canoe-building experience improves the
chance of developing shipbuilding where the materials and harbour allow it. The opening skill and ancestry records
stay fixed from then on: the annual simulation does not continue the century-by-century proficiency, migration network
or crop selection models.

The new pair of filenames includes the elapsed Stone Age years, for example `-p100000`, and the original terrain-only
history stays separate. Starting again at the same date with the same settings asks before replacing an existing pair.
**Quick terrain** still uses the civilization count and the original founding rules.

### Saving and exporting layers

Open **Map → Planet** to inspect the globe. Under **Planet file**, choose **Export**, select layers and a resolution,
then download the maps. The available layers include terrain and heightmaps, plates and plate IDs, climate and
seasonal maps, geology, resources and food. Choose **All** for all layers, and **All three** under **Season** for the
annual, January and July variants. In the 16-bit plate file, zero means unassigned; subtract one from every other
value for the original plate ID.

Completing a Historia run saves the native `.orogen` planet beside its `-orogen.hxw` history. Keep both files
together when moving a world, because the history alone cannot reconstruct the planet. Deleting the world removes
both. To keep a planet before running Historia, use Orogen's own save control.

**Planet & exports** in the library opens the world's map on **Planet**, to download the file or export maps. Choose
**Prehistory** there to try the current model on the same terrain. A note says whether the recorded history began from
that Stone Age. This replay leaves the saved chronicle unchanged.

## Overview, map, and timeline

**Overview** summarizes the whole export: entity and event counts, great houses, the largest settlements, central
figures, the kinds of events recorded, and the settings and hashes the world was made with. When the chronicle names
someone affected by a disaster, the overview can feature it with links to the place, a person’s biography in that
year, and the disaster record.

In a world made with `--with climate`, the overview shows the warmth and the rain of every year above its wars and
famines, with the periods people named. On the map, a line under the year says what its climate was like.

**Map** shows the world at the selected year. Move the year control to change political ownership, standing
settlements and their tiers, rulers' seats, faiths, active wars and trade routes, roads, walls, and other dated
overlays. The map opens at the last year. Step with **Previous year** and **Next year**, drag the slider, or play the
history through.

The inspector on the right contains filters, keys, and that year's chronicle. From it you can open the same year in
the timeline or return to the disaster record; an episode link marks the recorded site in that year.

It offers these choices:

- **Terrain**: Biome, Satellite, Planet Evolution, Elevation or Habitability. The maps open on Biome and 3D on
  Satellite.
- **Map colours**: Realm, Culture or Faith. A settlement can belong to one realm while following a faith founded
  elsewhere.
- **Overlays**: territory, realm names, rivers, settlements, town plans, ruins, holy sites, harbours, walls,
  landmarks, libraries, houses, sea lanes and rivers, battles, and roads and paths. All start on. **First peoples**
  and **Worn land** appear in the worlds that have them, and Worn land starts off.
- **Jump to a battle** goes to its year.

Each realm's name stands on its largest stretch of land in that year. Select the name to focus the realm, and select
it again to clear the focus. Names give way to those of towns and hamlets as you zoom in, and **Realm names** turns
them off.

Zoom in on a town, on the globe or on the flat map, to see its streets and houses in that year. An abandoned town
shows its ruins, fainter. Select the town to open its page. Towns are drawn far larger than life, and **Town plans**
turns them off.

In a world made with `--with ruins`, a ruin wears with the years: first empty houses, then broken walls, footings, and
a mound. **Ruins** in the index lists every abandoned place with its cause, its age, what still stands and what was
left there. The page of the place tells how it ended and what a visitor would notice, each with the event behind it.

In a world made with `--with reclaim`, go to the last year of the map, or of an abandoned town's plan. **Years after**
then shows what is abandoned up to 500 years later, if nobody comes back: roads fade, bridges fall, fields close over
and the animals of the country return. Point at a ruin or an empty region to read about it.

**3D** opens the ground itself, where you can fly low to see towns with their walls and roofs. **Height** stretches
the relief from 1 to 20 times, 10 at first, **Time** sets the hour for the light, and the Satellite terrain has
**Clouds**. Drag to move, right-drag to turn and tilt, and scroll to zoom. On the keyboard, the arrow keys or W, A, S
and D fly; Q and E, or Shift with the arrow keys, turn; R and F, or Page Up and Page Down, tilt. **+** and **−** zoom,
and **0** or Escape goes back to the start.

**Picture quality**, under the terrain, sets how much the globe and the 3D view ask of your computer. Automatic starts
from your graphics card and goes down a level when the picture does not keep up. Medium and Light draw fewer pixels
while the view moves, and all of them again once it rests. Light also has harder shadows, plainer clouds and fewer
towns in 3D.

Ground already drawn is kept on your computer, up to 200 MB, so it shows at once the next time. **Ground kept**, under
the terrain, says how much there is, and **Empty** removes it.

The line below names the graphics card in use. A laptop often gives browsers the slower of its two, which a page
cannot change: choose the faster one for your browser in the graphics settings of the system, then restart the
browser.

In a world with written peoples and origins, **First peoples** shows who lived on land no realm held, from the first
year on. Patches of colour show how the land was peopled, and kin have colours near each other. Zoom in to tell
gatherers (tents), herders (horns) and farmers (huts) apart, and find the places where they met. In 3D they are camps
with their fires. Point at one to read about it. In a world made with `first-peoples` the name of each tribe is written over
its camps, which have a light edge. The panel counts these people beside those of the towns, on the same
scale.

Worlds made on an evolving planet have four eras above the map. **Birth** tells how the world formed, as it was told
while the world was being made. **Planet** shows how the land formed, with its climate, geology and exports.
**Prehistory** replays the Stone Age on it, and **History** is the recorded one. The planet file is large, so Planet
and Prehistory take a few seconds to open.

**Planet**, **Prehistory** and **History** share one globe, and changing era keeps the view you were at and your
choice of **Globe** or **Flat map**. Drag to turn the globe, scroll or use the corner buttons to zoom, and press the
middle button to go back to the start. With the globe selected, the arrow keys turn it, **+** and **−** zoom, and
**0** or Escape resets it. The last three also work on the flat map. The ring around the globe marks latitude and
longitude.

Roads, paths and sea lanes follow the ground. A world file says which towns traded, and gives the line of a made road
only, so the viewer works out the rest: the easiest way through valleys and passes, round marsh and ice, over as few
rivers as it can. Later ways join earlier ones. A path is dotted, a cut road brown, a paved one pale, and a road
stays, fainter, after the route that paid for it closes. Ships keep in sight of the coast until a yard has been at
work for forty years in one of the two ports, and then cross the high sea where that is shorter.

A port is drawn on the shore of the map, which is finer than the grid the simulation finds the sea on. Its page and
the world file keep the recorded place.

**Timeline** is the exported event ledger. Filter it by event kind and year, then follow a linked subject, object, or
location to its record. Choose a year beside an event to see that year on the map.

**Season by season**, under a year, opens it into the four quarters of the calendar. Each has its events in order of days, with the
season of the place where they happened: the first quarter is winter in the north and summer in the south. *Likely* marks
a day that is only an estimate, because the chronicle dates most things by their year. What has no reason to fall on one day,
such as an office or an alliance, is listed at the end. With `climate`, the weather of the year is at the top.

## Written history

A world made from your own [pack of peoples](peoples.md) has a **Written history** page. It lists your peoples with
their eras, and the schedule with what came of each instruction. **Edit the peoples** and **Edit the schedule** change
them [in the viewer](peoples.md#writing-the-schedule-in-the-viewer). A people's page puts its facts under their eras,
says whether each was held by the simulation or only told, and shows the chronicle of its realm for the era you
choose.

Three labels say where something comes from:

- **Canon**: you wrote it.
- **Scheduled**: you asked for it, and the engine carried it out.
- **Generated**: the engine made it up. It is raw material, not part of your history.

Every entity page starts with its label, and every chronicle can be filtered by origin.

There is a **tension sheet** for each pair of your peoples, with their wars, what each suffered from the other, what
is still unsettled, and their faiths, trade and marriages. **Save as Markdown** keeps it outside the viewer.

When the pack has origins, **Before the first year** maps who lived where when the history began, and each people's
page gives its line of descent and its kin. See [What came before](peoples.md#what-came-before).

In a world made with [`first-peoples`](../simulation/prehistory.md#first-peoples), **Those outside the realms** counts what
became of each group and lists the tribes, the longest-lived first.

**Adopt**, above any chronicle, lets you tick events to hold true in later worlds. See [Keeping what you
like](peoples.md#keeping-what-you-like).

## A world as text files

**Export as text**, at the top of the overview, writes the world as Markdown files in one ZIP, in the language of the
page. Choose the whole world or one realm; the page of a realm has the same button for that realm alone. A history of
a thousand years takes some ten seconds, and **Stop** gives up. Nothing leaves your computer.

The ZIP opens on a `README.md` that explains the rest. There is one folder for each realm, because towns, rulers and
wars belong to realms; the summary of each says which culture it is of. A folder has a page for each theme: summary,
written history, chronology by century, people, places, faith, wars and neighbours, trade and crafts, books and
treasures, legends and rumours, daily life. A theme with nothing to tell has no page, and a small or fallen realm
keeps most of them on its summary. A page that would be too long is cut, a chronology by its centuries.

The folder `world` has what belongs to nobody: climate, plagues, disasters, techniques and ruins. It comes with an
export of one realm too.

Every dated line ends with how far it can be trusted and with the ids of what it is about:

> **95** · Karvi was sacked by Antiini under Ratislav, losing 1194 people. *(generated, set:2, war:0)*

- **written**: you wrote it in your pack.
- **scheduled**: you asked for it, and the engine carried it out.
- **generated**: the engine made it up. It is raw material.
- **rumour**: what people tell of an event, with what the chronicle says below it.
- **legend**: a tale written down long after.

Rumours and legends have a page of their own and are never told among the facts. Routine events are left out, and a
century keeps at most 35 events; the page says so when it leaves some out.

A world made with the optional features has more pages: laws, feasts and sayings, papers of the time, and secrets with
what is still open. Meals, remedies, beasts and roads join the page on daily life. **The truth of the secrets is
always in a file of its own**, so that it can be kept from players, or left unread.

The same export from the command line, in the `viewer` folder:

```bash
node dev/export-text.mjs --world my-world.json.gz --out my-world-text --lang fr
node dev/export-text.mjs --world my-world.json.gz --out one-realm --lang en --people "Antiini"
```

`--people` takes the name of a realm, of its culture or of your people, or an id such as `civ:3`. A folder that already
holds something is refused unless you add `--force`, which writes over files of the same name and deletes nothing.

## Summary sheets

The page of a realm, a town or a person has a link **Summary sheet**. It opens the essentials on one page, for whoever
writes a story or runs a game in this world. A people's page and its culture's page lead to the sheet of its realm.
The address is `#/summary/` and the id, for example `#/summary/civ:3`, and can be opened directly.

A sheet says who or what it is about, how things stand in the last year, up to seven dates that mattered, who matters
around it, and how people live there. What is told of it is kept apart from the facts. A heading with nothing under it
is left out.

**Story hooks** are up to five situations the last year leaves open: a war or a truce, land one realm lost and another
still holds, a throne somebody disputed, a vassal's debt of homage, a sickness with no recorded end, a book left
behind in a ruin, somebody who seeks it, a plan or a quarrel not finished. Each rests on what the file records and
links to it, and none says how it will end. A quiet place or an ordinary life may have none. In a world with
`secrets`, up to two clues follow them: where a trail can be picked up, and never what it leads to.

**Print** gives the sheet alone, black on white, and **Copy as text** gives it as Markdown.

### Levels of truth

A badge says how far to rely on something. Point at it for a line of explanation.

- **Canon**, **Scheduled** and **Generated** are the three labels of [Written history](#written-history).
- **Rumour**: told in one realm about what happened elsewhere, in a world made with `rumours`.
- **Legend**: a tale told long after, in a book of that kind or in a world made with `legends`.

On a town or a person you named, **Canon** covers the name and that it exists. The dates below have labels of their own.
In a world with no author, entity pages have no badge, except the book of a legend.

## Legends

In a world made with the feature `legends`, **Legends** in the index lists what is still told of people, ruins, bad
years, beasts, lost things and beginnings. Narrow the list by kind or search it. Each legend gives where and since
when it is told, **What the chronicle says** beneath it, and how it changed from one town to the next. One nobody
tells any more is marked **Forgotten**.

The page of a realm, a town, a region, an artifact or a dead person has the legends about it, and a town also has
those told there. In every world, a book of legends has the badge **Legend** on its own page.

## Secrets

In a world made with `--with secrets`, **Secrets** in the navigation has three parts.

- **Trails**: what the chronicle says of an event, what is said about it, and three to five clues. The truth is
  covered. One click shows it, with who knows, who lies and which group was behind it, and says whether the history
  itself holds that truth or it was made up to fit.
- **Hidden groups**: name, sign, town and end. What they want, who they were and what they did is covered in the same
  way.
- **Open conflicts**: who wants what in the last year, against whom, since when, what each has to press with, and what
  may happen.

The page of a person, a place or an object shows the clue it holds, with a link to its trail, and the conflicts it is
part of. It never says by itself that somebody belonged to a group or did a deed.

With the feature `plots`, which includes `secrets`, hidden groups also act in the history itself.

## Entity pages and lists

The page of a settlement has a plan of its streets. Move the year or press play to see it grow, be walled, sacked or
abandoned. There is one house for five inhabitants. Size, walls, gates, temples and water follow the chronicle, the
sea and the roads lie on the sides the map shows, and fields and woods follow the climate; streets and houses are
imagined. The plan has two looks, and **Save as SVG** writes it as shown.

Below the plan are the trades of the town in the same year, by family, with how many households or workshops each had
and about how many people that makes. A last line counts everybody else: labourers, servants and the poor. They follow the plan as you move the year, and trades that have gone are folded at the end. On the plan, numbers
mark a house for the best known ones. These people are estimated from the town's size, land, routes and crafts: the
chronicle does not name them. A named craftsman may have a specialty, shown beside the craft. A pack can [rename,
forbid or add trades](peoples.md#trades-of-your-own).

**The year here** says what these people do in each season: threshing in winter and harvest in summer in a cold country,
vines pruned in winter in a mild one, sowing in the rains and building in the dry season in the tropics. Each season is shown
with the days it lasts there: winter is most of the year in the far north. It lists up to six kinds of work for a
season, the most common trades first, and follows the year of the plan. It is an ordinary year worked out from the
climate and the trades, and nobody changes trade with the season.

Optional features add panels, which are absent when the world was made without them. With `land`, the page of a town
or a region has **Fields and woods**: how much of the soil's fertility is left, how much of the woods still stands,
and both through the years. **Worn land**, in the overlays of the map, colours the regions whose fields are tired or
whose woods are cut in the year you are at.

With `mines`, a mining town has **Seams**: each one's metal and quality, since when it is worked, what is left of it,
and when it gave out. The page of a region shows them too, with those found but never worked. In a world made with
`--with herds`, a town's page also says which beasts it keeps, how its herd and the fish in its water fared, and which
sicknesses reached them. The page of the plagues lists the sicknesses of beasts too.

With `nomads`, the overlay **Peoples on the move** of the map draws the round of each community as a dashed line, from its home ground to its
pastures. A triangle shows where it is in the part of the year you choose under the overlays. The roads of the caravans are brown dashes. The page of a home ground
has **Life on the move**: where its people are in each quarter, what they live from, the town they trade at, their caravans, and when and why they settled down.
A town where caravans end says what town the goods come from and who leads them.

With `hordes`, the same overlay shows the horde of the year: a ring and the name of the chief, dark lines to those who follow, and red lines to the towns it
struck in the last five years. **Hordes**, on the page of a town or a realm, lists its attacks, its dead and what was paid.

**Nomads and hordes**, in the menu, lists the hordes, the communities on the move and, with `refugees`, those whose town died. Each has a page of
its own:

- **A horde:** who led it, who rode with it, the towns it struck, who paid it and how it ended.
- **A community:** where it lives from season to season, every round it has made, and the hordes it rode with.
- **People of a dead town:** how many left, where they went and who turned them away.

The pages of towns, realms and regions lead there. So do the name of a chief in the chronicle, and the marks on the map.

With `hard-seasons`, the page of a town has **Stores and bad seasons**: when it harvests, when its stores are lowest, how long its food would
last, and whom hunger and cold killed. The page of a realm has **Getting through bad seasons**: how ready it is, and its worst years.

With `moved-goods`, the page of a town has **Food and goods on its roads**: the towns its food comes from and goes to, what its realm took, and
how much metal, cloth, salt and timber it makes, needs, receives and sends.

With `births-and-deaths`, the page of a town has **Births, deaths and moves**: how old its people are, and for every century how many were
born, died, came and left.

The page of a town can also have **Fire and water** (`fires`), **Techniques it knows** (`learning`) and **What others
say happened here** (`rumours`); the page of a realm has **What is told here of the others** (`rumours`); the page of
a faith has its **Heresies** (`heresies`). **Claims** lists the **Techniques of the world** (`learning`), and the
overview the **Signs before the end** (`omens`) when the author of the peoples wrote an ending.

The left index opens lists for realms, settlements, regions, people, houses, wars, routes, cultures, faiths, holy
sites, libraries, artifacts, plagues, and disasters. Links use typed ids, so a name in a war, journey, succession,
dedication, or relationship always leads to the same exported entity.

List filters apply together, and the count beside each option takes the other active filters into account. You can
look for living rulers of one culture, or cities known for mining, without reading the whole chronicle.

Plagues and disasters are reconstructed from events, because the export has no entity tables for them. Their list
pages summarize the recorded outbreaks and calamities without assigning viewer-only ids.

Artifacts include generated tomes. Their pages show the contents and the recorded provenance or circulation supplied
by the simulation. The page of a lost thing says whether it was destroyed, left behind or taken, and lists those who
looked for it with every step of their trail. Tomes are not books a player crafts, writes in, or carries through an
active game world.

**Libraries** lists every library and university, standing or gone. The page of one shows who founded it, how it
looked, the works it keeps and those lost with it. When a house is lost the chronicle has one line, which opens to
name every work that went. A town's page lists the houses it has had, and the map marks those standing in the selected
year with an open book.

A scribe's page shows their career in letters, under the words their realm used: the posts they had in a library or
a university, and how they lost one. A book's page says what its author was in the year it was written.

### Prices and coin

In a world made with `--with markets`, the page of a realm shows the price of grain, iron, cloth, salt and timber
through the years, against a usual price of 100. Shaded years are those a good was hard to find, and dotted lines the
years a ruler put less silver in the coin. Below them is the state of the coin and who changed it. The page of a town
shows the prices at its market, and that of a trade route the prices at both ends, with the good that was worth
carrying.

A bad harvest, a war, robbers on the roads or a closed route make things dear, and people grow restless when bread is.

### Laws, feasts and sayings

In a world made with `--with customs`, the page of a realm has its laws, its feasts and what it says, and so has the
page of its culture. Each law has who breaks it and what that costs. Under each custom is the entry of the chronicle
it grew from, and the one that changed it, if any did. **Generated** means that the custom is the simulator's own
invention; the event is not.

The year of a realm is drawn from its first day to its last, in the seasons of its capital, with a mark for each
feast. A hollow mark is a feast no longer kept. The page says when two feasts fall within five days of each other, and
in which season the great gathering of the faith is held. Often the chronicle gives only the year of a feast and not
its day; the text under the pointer says which.

The page of a town has what the town keeps alone, what grew from something that happened there, and the feasts of its
realm. **Customs**, in the menu under **Faith**, lists all of them, by type, kind, realm or word.

### Vassals and hired soldiers

In a world made with `--with vassals`, a beaten or frightened realm can swear to a stronger one instead of losing its
land. It keeps its ruler, pays tribute, and comes to its overlord's wars. The page of a realm lists its overlords and
its vassals, and on the map a vassal's border has the colour of its overlord threaded through it.

Soldiers left over from a long war may stay together as a company, with a captain, and fight for whoever pays. The
page of a war says who came as a vassal and who came for pay. All companies are listed under **Wars**, and those of
one realm on its page.

### Beasts, plants, remedies and daily life

In a world made with `--with nature`, the page of a region lists what lives and grows there, what it is good for, what
is dangerous and when. Below is what its people take for a fever, a wound, a cough, a bad stomach or a sick herd, and
whether it helps. These are remedies of an invented world, not advice.

The page of a town shows its fields and herds, whether it is rich and why, what is short in the last year, and what
stands on a poor and a rich table. The page of a realm sums up its towns. **Beasts and plants**, in the menu, has all
of it with a search.

### Roads and journeys

In a world made with `--with travel`, the page of a town has **Roads from here**: the days to each neighbour, in
summer and in winter, and its inns.

**Travel**, in the menu, works out a journey between two towns. Pick them from the list: once you know where you leave
from, it says for every town how many days away it is, on which side, in how many stages and whether part of the way
is by water, nearest first. Choose the season, and whether to walk, take a cart or ride. Each stage says what is met,
on which day, who takes a toll, what to fear and where to sleep. The address keeps the two towns, so a journey can be
shared as a link.

On whole roads, the days on foot and by boat are those the travellers of the chronicle took, and carts, horses and
winter are worked out from them. A journey may also change road where two roads meet. The travellers of the chronicle
only did so in towns, so theirs can be longer. What is invented has the label **Generated**.

## Figure pages and historical knowledge

A figure page combines exported facts with the event ledger. Its year control also limits what the page knows: select
an earlier year and later relationship changes, memories, journey outcomes, plot revelations, and other future facts
disappear. Relationships read as they stood that year, so friends who later married are friends until the wedding.
Files written before schema 72 keep only how each relationship ended; one that changed later is hidden there, and the
page says so.

A short summary opens the page: the highest place the person reached, up to two of the deeds they are remembered for,
and how they died. **Known for** lists those deeds first, such as founding a faith, a town or a house, ahead of counts
like years under arms. Both follow the selected year, and a war counts as won only once it has ended.

The life arc shows years with recorded events and a small set of major turns. Click or drag the strip, use the
exact-year field, or focus it and use the arrow, Page Up, Page Down, Home, and End keys. **Age / Year** changes how
the scale is labeled. Shortcuts jump to youth, highest office, and death when those years exist.

The page also reports:

- position, residence, household, children, close relationships, and disposition at the
  selected year;
- formative memories, wounds, concerns, undertakings, quarrels, plots, friendships,
  betrayals, and military service recorded for that life;
- the objects and books they made, the books written about them, and the works they began,
  finished or not;
- evidence-backed significance and lifetime counts through the selected year;
- consequences after death, shown only when the selected year has reached them;
- the raw chronicle through the same year.

The portrait mark is a sigil, because the simulation exports no physical appearance to draw from.

## Papers of the time

In a world made with `--with papers`, the **Knowledge** group of the index has **Papers**: letters, treaties, trials,
notices, travel notes, wills, reports, petitions and accounts. The list can be narrowed by kind, realm and century,
and searched by the words of the papers themselves. The address is `#/papers`, and each paper has its own, such as
`#/papers/12`.

A paper says what its author wanted to say. Beside it stand the events as the chronicle has them, and one line on what
the author leaves out, bends or could not know. Below it is where the paper is kept in the last year, and in what
state. A letter and its reply, or two reports of one battle, lead to each other.

**Print** gives the paper alone on one page, black on white, and **Copy as text** gives it as plain text. The pages of
people, towns, realms, wars and lost things list the papers by them or about them.

## Knowledge

The **Knowledge** page, **Claims** in the index, reads the claim record: what people in the world said about it, on
what evidence, and what became of the saying. Cosmology is kept separate because it gives the numbers the world was
built from, which nobody in the world knows.

The overview is a matrix. Rows are the fields the export has claims in, and one more for crafts. Columns say what
could settle a thing:

- **Observation**: what was written down, and what was derived from it. The sky can answer it.
- **Practice**: which towns knew how. The object or the harvest answers it, never a proposition. The crafts row fills
  this column alone: each learned craft some town knew, its first and last years, and the towns. Files written before
  schema 72 do not carry it.
- **Doctrine**: what was believed about why. Nothing settles it, and nothing here grades it.

Only rows and columns the export actually populates are shown. A world where nobody recorded a reading of the sky
still shows its crafts.

A town’s page lists the crafts it knew, one line for each time it learned one: the years, how the craft came, and how
it was lost. A craft gained by conquest reads “came with” the town. A realm’s page lists what its towns knew while
they were its towns. These are the years a town knew a craft; working it also took materials and a market.

A claim page gives one reading with its claimant, realm, year, register (measured or mythic), the sightings it rests
on, the year it predicted if it named one, and the verdict with the year the sky settled it, including whether the
claimant lived to hear the answer. Where the export records them, it also shows where the reading travelled: each
acquisition and loss with the realm and the carrier that explains it, the works that set it down, and where those were
copied, with the year and the cause where a copy did not survive the town that kept it.

Where the export records it, each realm that held a reading is also shown with its standing: had it, taught it, argued
with it, or set it aside. A realm can keep a book it shelved for centuries, so having a reading does not mean agreeing
with it, and no standing is a mark for or against the realm or the reading.

`Refuted` states how a claim stands to measurable reality in a named year. It says nothing about whether anyone
stopped believing it, and a refuted reading can have two centuries of copies and patrons. Doctrine is never graded.
The true value of anything stays on the Cosmology page, and no error is derived, scored, or attached to a person or a
people.

Older exports carry less of this:

- Before schema 53 they have the claims but not their travels, and the section says so. An empty column would read as
  a world where nothing spread.
- Before schema 54 every copy ever made is still standing. Nothing destroyed a library, so the only recorded way to
  lose a reading was for its author to die.
- Before schema 55 there is no standing: the file says which realms had a reading and nothing about what they made of
  it, and so does the page.

## Cosmology and the night sky

The **Cosmology** page shows a deterministic host galaxy, star, habitable planet or moon, companion bodies, comets,
and deep-time chronology derived from the seed. The civic calendar starts at year 1, with an opening census in year 0
for inherited histories.

**How it formed** lists the stages of the world's formation, from the dust around its star to its first
supercontinent. Worlds exported before this was added leave it out.

**Formation**, below Cosmology in the world index, plays the same stages as an animation, after an opening that goes
from the Big Bang to the world's galaxy and star. **Previous** and **Next** move between them. For an older world the local viewer asks the generator, and plays the answer only if its
seed still makes the same world.

The night-sky panel is an all-sky galactic view. Longitude runs from −180° to +180° and latitude from +90° to −90°. It
combines an analytic galactic glow and dust model with a deterministic sample of resolved stars.

A world generated with [`--astra-seed`](cli.md#options) shows the galaxy, star, planets and moons
of that Vintage Story save. The resolved stars in the panel are still a sample of their own, not
the star field of the game.

The panel does not show the sky from a settlement's ground, so there is no local horizon, altitude, or azimuth.
Changing the map location does not change it, and changing the civic year does not create daily or seasonal motion.
There are no named-star or constellation catalogs, and no telescope or player observation interaction.

Comet observations elsewhere in the history are actions of simulated figures and do not come from clicking the sky
panel. A realm may miss returns, record an interval covering several returns, or make a claim the later sky confirms
or refutes. The scientific model and its approximations are documented in [Cosmology and scientific
scope](../dev/cosmology.md).

## Why something may be absent

Before treating an empty result as a rendering fault, check:

- **Year:** the entity may not be founded yet, may be abandoned or ended, or the event may
  not have happened.
- **Filters:** map, list, and timeline filters can hide valid records.
- **Historical knowledge:** a plot, relationship outcome, or death may still be in the
  selected figure's future.
- **Schema:** a readable older export may predate the relevant field. The compatibility
  banner says what is unavailable.
- **Simulation record:** sparse lives are valid. The engine does not manufacture an event
  for every figure in every year.
- **Astronomy:** a realm can fail to record a comet return because no eligible observer did
  so. The sky panel itself is not time- or location-dependent.

## Opening a particular export

In a source checkout, the CLI defaults to:

```text
viewer/public/worlds/world.json
```

Select another export with a query parameter before the hash route:

```text
http://localhost:4321/?world=worlds/custom.json#/civ:3
```

Relative paths resolve from the viewer root. Remote URLs must permit browser cross-origin
requests. Files copied into `viewer/public/worlds/` are picked up immediately by the
development middleware.

The [viewer internals](../dev/viewer.md) page documents static-build behavior, data loading,
historical replay, routing, and the native shell.

## Reading a campaign account against the record

A campaign tome has **The account and the record** below its contents. It lists the commander's individually described
engagements and those with no individual account, including engagements mentioned only in service totals. The
later-record disclosure shows what the war's chronicle added after the writing date. If the war ended later, both
dates are shown. Links lead to the battles, war and any later surviving account with additional coverage of the same
commander and war.

Original sections and continuations keep separate labels and dates. A copy made later does not update the account's
original date, and the reader does not assume that later additions reached every copy. This comparison currently
covers campaign tomes only. See the [scope and measured examples](../dev/historiography.md).

## Making a world

**New world**, in the app and the local viewer, sets everything a world can have. Read it on one page beside its
summary, or one part at a time.

**Simple**, **Rich** and **Full** are ready-made choices. Rich turns on whatever tells more without changing the
history. Full turns everything on, and the same seed then tells another history. Neither makes anything up about
peoples you wrote. **Your own** lets you pick the [optional features](../simulation/optional-features.md) one by one.
Each option says what it does, gives an example, names the page that shows it, and says whether it changes the
history.

**Real ways** makes journeys and marches follow the ground. [The command line guide](cli.md#real-ways) says how.

The summary estimates the time and the size of the file. It starts from typical worlds and is fitted to those made on
your computer. Years, peoples and size weigh far more than options.

### My data

Choose a folder, or paste its path. The engine looks through it, four folders deep, for:

- peoples: a folder with a [`pack.json`](peoples.md), with its histories, trades, schedule and prehistory;
- a terrain: a [raster manifest](cli.md#raster-terrain) with its images beside it;
- a planet: an `.orogen` file, to explore the world in 3D. It goes with the terrain cut from it.

What has a fault is listed with the reason and cannot be used. When there are several of a kind, you choose.

Your files are read where they are and never written to. The folder is remembered and read again each time, so a
correction counts from the next world on. A world made this way has a short code in its file name, which changes when
your files do.

If a world contradicts your histories, nothing is saved and the facts are listed. **Seeds to try** goes on with the next seeds.

**Follow the first centuries** adds the groups who lived outside the realms, when the pack has origins. See
[Early centuries](cli.md#early-centuries). **Seed of your sky** takes the sky of a Vintage Story save.

### My settings

Save the form under a name to use it again, rename it, or export it and import it elsewhere. An exported file holds
neither your folders nor the seed of your sky.
