# Reading a world

The viewer reads a completed Historia Extera export. It can reconstruct earlier political
and biographical states from recorded events, but it never changes the simulated history.

## Worlds Library

The library lists saved JSON exports newest first. Each row shows the world name, seed,
simulated years, size, engine, and schema. Expand a row for a low-resolution biome map and
a summary of the final year.

A row is disabled when the viewer cannot read its schema version; the supported range is
listed in the [export reference](../reference/export.md). Older readable exports may lack
panels added later. The viewer marks what is missing rather than inventing defaults.

The development server and packaged app can generate and manage worlds. A static viewer
build only reads files already available to it.

## Evolving a world

Choose **Evolving planet** in the new world form. The globe runs locally and needs WebGL.
Allow several minutes for 1,200 million years of plate motion at 40,000 cells and the
final terrain at 160,000 cells. The years field controls the length of recorded history.
Quick generation skips both this process and prehistory.

While the first plates are being simulated, the page tells how the world formed: the dust gathering
into this system's planets, the view closing in on the new world, the last great collision and any moons
it leaves. The same world then crusts over under steam, rains out its seas, is struck by falling rock,
grows continents, turns green and then rust-red in its shallows, and clears to blue around one
supercontinent. Behind it are its own star, in its true colour and as large as it looks from there, and the
system's other planets. The supercontinent is the land the plates start from, with the same coasts. How its
pieces rise and gather before then is an illustration.

**Skip to the plates** goes on as soon as there are plates to show. The plates then play from the beginning, and the page moves on to Prehistory when they end. Choose
**Prehistory** to go sooner, or **Birth** to watch the formation again. **Previous** and **Next** move
between its stages. A saved world keeps the same account under **Cosmology**.

**Start Historia** carries the finished planet's rivers into recorded history. The map draws every river
of at least 500 m³ a second. Only the greatest count as rivers for the towns, trade and floods of the
simulation. Histories saved before this keep the rivers they were made with.

### A single homeland

A seeded model chooses one habitat for the species, favoring suitable temperature,
rainfall, elevation, wild food and connected land. Learning progresses there over generations.
**Emergence** ends when the group can pass complex skills to its young. **Stone Age**
starts 120 people in that same place and plays from there. Every other population descends from migrants.

Step by 1,000, 5,000 or 10,000 years, or play and rewind through 100,000 years.
The model updates every century. Select a region to follow it as time advances.

A new planet opens on **Emergence**. A saved one opens on **Stone Age**. Each keeps its place when
you switch. While it plays, choose **Density** to watch people spread, **Culture** and **Mixing** to
see traditions divide and meet, or **Skills** and **Farming** to follow what they learn.

### Ice ages

Three ice ages pass in 100,000 years. The strip above the time slider shows when, and the line under the
date says how much colder the planet is. At their depth it averages up to 7 °C colder: about 3 °C at the
equator and 15 °C at the poles. Rain falls by up to 30%. Ice sheets grow outward from the cold land and
bury what they reach, and the same line gives the share of land under them. Cold land feeds far fewer
people, while hot lowlands can feed more. White marks regions too cold to live in.
The last ice melts by year 95,000, so recorded history opens in the planet's present climate. Sea level
stays the same.

Choose **Satellite** to see the planet from space, on the globe or the flat map. Ice sheets and sea ice
spread from the poles as an ice age deepens and draw back as it ends, while forests beyond them thin to
steppe. **Clouds** adds the weather. It is off at first, because clouds and ice are both white. The clouds
are those of the present climate throughout.

### Running only prehistory

Nothing here needs a recorded history. Open **Prehistory** on a saved planet, or make a new planet and stop
before **Start Historia**. Under **Experimental model** you can switch off ice ages, depletion, character,
limited focus or farming, change the speed of learning, or draw new chance events. The same planet runs again
at once. Change one thing at a time to see what it does.

### Reading the population

**People** counts the whole planet. **Cultures** groups people by traditions that
can span many camps and regions. **Living** estimates camps by dividing the population
of each occupied region by 40, rounding and counting at least one camp per region.
The simulation tracks regional populations. Camp sizes and locations are estimates.

**Density** shows people per 100 km² of usable land. The 128 × 64 grid accounts for
latitude on a planet with a 6,371 km radius. Water, high mountains and inhospitable
climates reduce the area. The global density divides all people by the usable area of
occupied regions. A newly reached region can have very low density. The red-to-gold
scale uses the logarithm of one plus density. Its upper bound follows the highest
density in the current frame, rounded up to a power of two. Check the legend
before comparing colors across dates.

**Food** maps the potential supply of plants, game and fish even in unoccupied
regions. It uses Orogen's gathering estimates, excluding crop and livestock yields.
If those estimates are missing, the viewer approximates food from habitat quality
and proximity to coasts and lakes. **Living** estimates how many people that food can
support at the selected date, allowing for local skills, stocks, climate and net
crop gains. **What is left of the wild** compares plants, game and fish with land nobody uses.
Skilled hunters take more than herds can replace. Herds grow back from the survivors, so a
ruined one recovers slowest, including during vacancies. The **Food** map darkens as land is used up. An empty region shows an estimate without local
skills. This snapshot estimate can differ from the food available during the
last century, before harvesting and learning.

### Following a journey

Choose **Routes** on the globe or flat map. Pale paths mark actual founding trips
and resettlements up to the selected date. Gold shows arrivals during the chosen
step. Dashed coral marks proposed routes of returning scouts and failed trips.
An unsuccessful party may have turned back before reaching the far end. Select a region to
filter paths to journeys touching that region. Read **Events** for the year,
participants, temporary stops, distance, highest elevation and outcome. The
settlement total includes repeat foundations and excludes the original homeland.
Event years identify the century in which a journey resolved. Stops along the
path take place within that century.

**Events** adds up why people left: growing numbers, depleted land, the ice age, disaster or exploration.
Hungry communities send several camps at once, and can move away altogether if a place has room for all.
The fiercest may take land from another people.

As crowding increases, growth slows and more groups leave. Most moves favor
nearby land with spare food. Expeditions can follow coastal strips and mountain
passes across land unsuitable for settlement. Travel costs reflect distance,
relief, temperature, rain and food. Long expeditions require stored provisions
and tracking skills. The model checks exposure on successive legs of the route.
Survivors can turn back when food runs short. Arrivals may fail to persist through
subsequent shocks.

These are experimental rules for an imagined planet. For scale, a
[model of Ice Age Europe](https://pmc.ncbi.nlm.nih.gov/articles/PMC4500234/)
estimated 2.8–5.1 people per 100 km² in inhabited areas. A
[study of 32 contemporary foraging societies](https://pubmed.ncbi.nlm.nih.gov/21393537/)
reported an average of 28.2 adults sharing a residential band. The game uses
these as points of comparison. It does not reconstruct a particular society.

### Character

Each people has a character of eight traits. **Character** on the map shows one of them, and **Cultures**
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

Migrants carry their character with them. Small founding groups are unusual samples of their people, and a
new people exaggerates some of its parents' traits. Hunger, disasters and visitors shift a community slowly.
Character does not pass into recorded history yet.

### Skills and forgetting

Skills take tens of thousands of years to accumulate. Each community excels at only a few, marked ◆: two to
four for foragers, depending on numbers, and up to six once crops take a quarter of the work and feed specialists, who also learn faster. The land decides which
are worth it, so hunters turn to plants when game runs out. Any other useful skill stays at a basic 35%, and a
neglected one slips back to that level.

Choose a technique in **Skills** to see its prerequisites, map its proficiency and
track change over the last millennium. The global value is a population-weighted mean.
The 28% prerequisite applies within each region. For example, fishing requires stone
tools. Net making requires fishing and cordage. A group without access to fish gradually
forgets fishing and net making. It can recover the skills through migration or renewed practice.

| Branch | Skills and uses |
| --- | --- |
| Foundations | Foraging and stone tools improve food yields. Fire tending protects against cold. |
| Hunting | Tracking aids migration. Hunting provides food. Hide working and sewing help people live in cold climates. |
| Survival | Shelters protect against cold. Herbal remedies reduce deaths from illness. Food preservation helps during drought and prey shortages. |
| Water | Cordage enables nets and sewing. Fishing, stone tools and fire tending allow groups to experiment with dugout canoes. Canoes increase catches on rivers, lakes and coasts. |

Boat building and navigation can spread with migrants. Independent invention is
sporadic even when prerequisites are met. Fishing from a canoe requires no navigation.
Crossing the sea also requires navigation. A community that has just learned both can cross a
strait of up to 60 km. Its range grows with the weaker of the two skills, to 300 km when both are
mastered. That limits the longest single hop: crews can land and rest on islands too small to
settle, then sail on. Few leave for land beyond a strait, and the risk rises with the distance at
sea, so some continents are reached late or never. Boats need low shores for launching and landing.
Sailors can also march through a neighboring region to a better beach. These thresholds are gameplay
assumptions.

### Cultures and population loss

Bands move along passable land routes. Hunger, drought, prey shortages, cold and
illness can empty a region. Fewer than 15 people after migration counts as zero.
Only new arrivals can resettle it. If every band disappears, playback stops and you
can rewind. **Events** shows highlights from the selected step and all events for a
selected region, including forgotten skills and returns.

On the **Culture** map, colors represent traditions, blended by local share.
**Cultures** groups the surviving and extinct branches by ancestry. A community
can branch from its parent when exchange with the main group stays weak and
learned practices diverge. Reconnection erodes this separation. Sustained ties
to a larger tradition can lead to assimilation while the original ancestry
remains visible. Select a region to compare the local emphasis on gathering,
hunting, fishing and cold-weather crafts. Each intensity has its own scale.
Expand **Exchange links** to follow visits and migration between communities.
Expand a culture to see its parent, homeland, founding year and inherited skills.
Its specialty reflects proficiency and progress since the parent culture formed.
Members learn that skill 28% faster where they can practice it.

When groups meet, each skill blends by headcount and contact helps learning.
The simulation tracks the two largest local traditions and folds smaller shares into
the majority. The minority share blends into the majority by 10% each century
unless renewed by arrivals or exchange. **Mixing** highlights regions where both
account for at least 10%.

### Tracing a crop

Choose **Farming**. Blue-gray regions forage and cream regions manage wild plants.
Neither practice adds crop yield. Dots mark independent starts of cultivation.
Matching colors trace the spread of each tradition through visits and migration.
Select an adopter to see when cultivation began, the immediate teacher and the
original discovery. The source lists its date, founding culture and the number
of regions still using its methods.

Repeated trials can build local knowledge where wild plants and skills are
available. Cultivation starts with small plots. Selection can lead to
domestication over many generations. The farming stage marks communities that have devoted at least half
their effort to fields after domestication. It persists if effort falls while
cultivation continues. Inspect current field effort separately. People can also lose
the practice or keep fishing and foraging where fields offer little benefit.
Rainfed crop suitability approximates opportunity. It cannot establish which
wild ancestors were present. Older planets without usable crop data continue
with foraging. See the [evidence and limitations](../stone-age-evidence.md).

### Beginning recorded history

Advance to the desired millennium and choose **Start Historia**. This works on a
new planet or through **Map → Prehistory** on a saved one. Reopening
the planet recomputes prehistory using the current model. Starting early takes
only the knowledge and lineages present at that date. If everyone has died out,
rewind to an inhabited date or try another planet.

When the run ends, the new history opens in Reading. To replay it, open **Map → History**
and press play.

Such a history opens at **year 0** with up to six independent city-states. They are
the most populous farming communities that stand well apart, each at its region's
original centre with the people of all its residential camps. Everyone else, from
smaller farming villages to hunter-gatherers, stays outside the record, and their
land is open to settlement. If nobody farms yet at the chosen date, the largest
communities are used. Select a settlement to see the source region, date of the latest
settlement, original population, cultural shares, subsistence and crop origin.
Expand **Inherited skills** for all 15 local proficiencies. The reader retains
these details even if a town changes hands or disappears. Culture pages show
the branch's origin, parent and skills at divergence.

Stone Age traditions carry no political institutions. Each city is the capital of its
own realm, even where two cities share a tradition. Historia draws a monarchy, theocracy,
oligarchy or republic for each tradition with a farming city, and a chiefdom for the
others. Minority traditions in those cities keep their identities without gaining
extra settlers or territory. Names, dynasties and offices begin with the record.
Political dispositions start at the midpoint. Population and ownership then
follow the annual systems. The requested years run from year 1 onward.

The food available to existing settlements starts from local land, water and crop
yields, including the effects of skills and depleted stocks. Annual harvests, trade,
distance and other pressures modify that base. Preservation softens poor harvests.
Established farming and fish-dependent settlements start with those trades.
Advanced herbalism with preservation carries medicinal knowledge into the
apothecary practice. Canoe-building experience improves the chance of developing
shipbuilding where the materials and harbour allow it. The annual simulation
keeps the opening skill and ancestry records fixed. It does not continue the
century-by-century proficiency, migration network or crop selection models.

The new pair of filenames includes the elapsed Stone Age years, for example
`-p100000`. The original terrain-only history stays separate. Starting again at the
same date with the same settings asks before replacing an existing pair.
**Quick terrain** still uses the civilization count and the original founding rules.

### Saving and exporting layers

Open **Map → Planet** to inspect the globe. Under **Planet file**, choose **Export**, select layers
and a resolution, then download the maps. The available layers include terrain and
heightmaps, plates and plate IDs, climate and seasonal maps, geology, resources and food.
Choose **All** for all layers and **All three** under **Season** for the annual,
January and July variants. In the 16-bit plate file, zero means unassigned. Subtract
one from every other value for the original plate ID.

Completing a Historia run saves the native `.orogen` planet beside its `-orogen.json.gz`
history. Keep both files together when moving a world. **Planet & exports** in the
library opens the world's map on **Planet**, to download the file or export maps. Choose
**Prehistory** there to try the current model on the same terrain. A note says whether the
recorded history began from that Stone Age. This replay leaves the saved chronicle
unchanged. The history alone cannot reconstruct the planet. Deleting the world removes
both files. To keep a planet before running Historia, use Orogen's own save control.

## Overview, map, and timeline

**Overview** summarizes the whole export: entity and event counts, leading realms and
houses, large settlements, and the kinds of events recorded. When the chronicle names
someone affected by a disaster, the overview can feature it with links to the place,
a person’s biography in that year, and the disaster record.

**Map** shows the world at the selected year. Move the year control to change political
ownership, standing settlements and their tiers, rulers' seats, faiths, active wars and
trade routes, roads, walls, and other dated overlays. The right inspector contains filters,
keys, and that year's chronicle. An episode link marks the recorded site in that year.
Use the inspector to open the same year in the timeline or return to the disaster record.

Worlds made on an evolving planet have four eras above the map. **Birth** tells how the world
formed, as it was told while the world was being made. **Planet** shows how the land formed,
with its climate, geology and exports. **Prehistory** replays the Stone Age on it, and **History**
is the recorded one. The planet file is large, so Planet and Prehistory take a few seconds to open.

The globe is the same in the other three. Drag to turn it, scroll or use the corner buttons to zoom, and
press the middle button to go back to the start. With the globe selected, the arrow keys turn it,
**+** and **−** zoom, and **0** resets it. The ring around it marks latitude and longitude. Changing
era keeps the view you were at, and your choice of **Globe** or **Flat map**.

Realm coloring and faith coloring answer different questions. A settlement can belong to
one realm while following a faith founded elsewhere.

Trade-route lines are logical connections. A road is a separate stored polyline earned by
sustained overland traffic. Most routes never gain a road, and coastal routes never do.
Roads remain visible after the route that created them closes.

**Timeline** is the exported event ledger. Filter it by event kind and year, then follow a
linked subject, object, or location to its record. Choose a year beside an event to see that year on the map.

## Entity pages and lists

The left index opens lists and pages for realms, settlements, regions, people, houses, wars,
battles, routes, cultures, faiths, holy sites, artifacts, plagues, and disasters. Links use
typed ids, so a name in a war, journey, succession, dedication, or relationship returns to
the same exported entity.

List filters apply together. Their option counts are calculated against the other active
filters, which makes combinations such as living rulers of one culture or cities known for
mining inspectable without reading the whole chronicle.

Plagues and disasters are reconstructed from events rather than stored as durable entity
tables. Their list pages summarize the recorded outbreaks and calamities without assigning
viewer-only ids.

Artifacts include generated tomes. Their pages show the contents and recorded provenance or
circulation supplied by the simulation. They are not books a player crafts, writes in, or
carries through an active game world.

## Figure pages and historical knowledge

A figure page combines exported facts with the event ledger. Its year control is also a
knowledge boundary: later relationship changes, memories, journey outcomes, plot
revelations, and other future facts disappear when you select an earlier year.

A short summary opens the page: the highest place the person reached, up to two of the deeds they
are remembered for, and how they died. **Known for** lists those deeds first, such as founding a
faith, a town or a house, ahead of counts like years under arms. Both follow the selected year, and a
war counts as won only once it has ended.

The life arc shows years with recorded events and a small set of major turns. Click or drag
the strip, use the exact-year field, or focus it and use the arrow, Page Up, Page Down, Home,
and End keys. **Age / Year** changes how the scale is labeled. Shortcuts jump to youth,
highest office, and death when those years exist.

The page also reports:

- position, residence, household, children, close relationships, and disposition at the
  selected year;
- formative memories, wounds, concerns, undertakings, quarrels, plots, friendships,
  betrayals, and military service recorded for that life;
- evidence-backed significance and lifetime counts through the selected year;
- consequences after death, shown only when the selected year has reached them;
- the raw chronicle through the same year.

The portrait mark is a sigil. The simulation exports no physical appearance, so the viewer
does not fabricate one.

## Knowledge

The **Knowledge** section reads the claim record: what people in the world said about it, on
what evidence, and what became of the saying. It is separate from Cosmology on purpose.
Cosmology is the objective description of the generated system — the numbers the world was
built from, which nobody in the world knows. Knowledge is the opposite register.

Its overview is a matrix, not a tech tree and not a set of levels. Rows are the fields the
export has claims in; columns say what could settle a claim:

- **Observation** — what was written down, and what was derived from it. The sky can answer it.
- **Practice** — what could actually be done. Answered by the object or the harvest, never by a
  proposition. The engine does not record this yet, so the column does not appear.
- **Doctrine** — what was believed about why. Nothing settles it, and nothing here grades it.

Only rows and columns the export actually populates are shown.

A claim page gives one reading with its claimant, realm, year, register, the sightings it
rests on, the year it predicted if it named one, and the verdict with the year the sky settled
it — including whether the claimant lived to hear the answer. Where the export records them,
it also shows where the reading travelled: each acquisition and loss with the realm and the
carrier that explains it, the works that set it down, and where those were copied — with the
year and the cause where a copy did not survive the town that kept it.

Where the export records it, each realm that held a reading is also shown at the standing it
held it: had it, taught it, argued with it, or set it aside. Having a reading and holding with it
are two facts — a realm can keep a book it shelved for centuries — and neither standing is a mark
for or against the realm or the reading.

A verdict is not a belief. `Refuted` states how a claim stands to measurable reality in a named
year and says nothing about whether anyone stopped holding it, so a refuted reading with two
centuries of copies and patrons reads as exactly that. Doctrine is never graded, and the true
value of anything stays on the Cosmology page — no error is derived, scored, or attached to a
person or a people.

Exports written before schema 53 carry the claims but not their travels. The section says so
rather than showing an empty column, which would read as a world where nothing spread. In one
written before schema 54, every copy ever made is still standing: nothing destroyed a library,
so the only recorded way to lose a reading was for its author to die. Before schema 55 there is no
standing at all: such a file says which realms had a reading and nothing about what they made of
it, and the page says so rather than reading arrival as adoption.

## Cosmology and the night sky

The **Cosmology** page shows a deterministic host galaxy, star, habitable planet or moon,
companion bodies, comets, and deep-time chronology derived from the seed. The civic
calendar starts at year 1, with an opening census in year 0 for inherited histories.

**How it formed** lists the stages of the world's formation, from the dust around its star to its first
supercontinent. Worlds exported before this was added leave it out.

**Formation**, below Cosmology in the world index, plays the same stages as an animation. **Previous** and
**Next** move between them. For an older world the local viewer asks the generator, and plays the answer
only if its seed still makes the same world.

The night-sky panel is an all-sky galactic view. Longitude runs from −180° to +180° and
latitude from +90° to −90°. It combines an analytic galactic glow and dust model with a
deterministic sample of resolved stars.

It is not a view from a settlement's ground:

- there is no local horizon, altitude, or azimuth;
- changing a map location does not change the sky;
- changing the civic year does not create daily or seasonal sky motion;
- there are no named-star or constellation catalogs;
- there is no telescope or player observation interaction.

Comet observations elsewhere in the history are actions of simulated figures. A realm may
miss returns, record an interval covering several returns, or make a claim the later sky
confirms or refutes. These records do not come from clicking the sky panel. The scientific
model and its approximations are documented in [Cosmology and scientific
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

A campaign tome has **The account and the record** below its contents. It lists the
commander's individually described engagements and those with no individual account,
including engagements mentioned only in service totals. The later-record disclosure shows
what the war's chronicle added after the writing date. If the war ended later, both dates
are shown. Links lead to the battles, war and any later surviving account with additional
coverage of the same commander and war.

Original sections and continuations keep separate labels and dates. A copy made later does
not update the account's original date, and the reader does not assume that later additions
reached every copy. This comparison currently covers campaign tomes only. See the
[scope and measured examples](../dev/historiography.md).
