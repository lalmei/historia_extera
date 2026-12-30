# World export format

The engine and viewer communicate through one self-contained JSON document. The engine writes it,
and the viewer never calls back into the simulation for missing state.

`WorldExporter.FromJson` can deserialize the transfer document, but it does not reconstruct a
mutable `WorldState`: resuming a simulation needs the engine's own `.state.gz` file beside the
export, which is not part of this contract and is tied to one engine build. The export also does not
contain a complete generation recipe, so retain the original configuration and external terrain for
reproduction.

The current engine writes schema 95. The current viewer reads schemas 28 through 95. There is
no checked-in JSON Schema file: the authoritative writer shape is
`src/HistoryEngine/Serialization/WorldExport.cs`, and the matching consumer shape is
`viewer/src/app/types.ts` plus `viewer/src/app/compat.ts`.

## Top-level document

| Field | Contents |
|---|---|
| `schemaVersion` | Integer contract version for the JSON shape. |
| [`meta`](#meta) | Seed, config and system-order identities, engine and narration versions, year range, event count, terrain-sampling costs, and the generation recipe. |
| [`world`](#the-world) | Name, cosmology, bounds, topology, terrain capabilities, map raster, and rivers. |
| `regions`, `cultures` | Static geography and cultural records. |
| `civilizations`, `dynasties`, `settlements` | Political, family, and settlement state at the end of the run, with dated fields where supplied. |
| `tradeRoutes`, `figures`, `wars`, `battles` | Durable entities and their recorded histories. |
| `religions`, `holySites`, `houses`, `artifacts` | Religious, learned and material records. `houses` are libraries and universities; ruling houses are `dynasties`. |
| `events` | Flat chronological facts carrying typed references and optional structured data. |
| [`claimTransitions`, `claimStandings`](#claims-and-the-realms-that-hold-them) | When each realm gained or lost a reading of the sky, and what it made of it. |
| [`series`](#series) | One value per year for changing metrics. |
| [`narration`](#narration) | Event templates used to turn facts into linked prose. |
| [`authored`](#what-the-author-wrote-schema-70) | What an author wrote or asked for. Absent from a world made without a pack of peoples. |
| [`prehistory`](#stone-age-inheritance) | Stone Age census and links to historical cultures and settlements. Absent without a census. |
| [`features`](#optional-features-schema-78) | What a world made with `--with` has beyond the others. Absent without optional features. |

Any list in the document is left out when it is empty, and any single value when there is none to give. See
[Numbers and empty containers](#numbers-and-empty-containers).

Schema 57 removed the `indices` section, which held denormalized event lookups by entity,
year, and kind. Every entry in it is reconstructible from `events` in one pass, and it grew
with the chronicle. A consumer that wants those lookups builds them on load: bucket each
event's index under its year, its kind, and each of `subject`, `object`, `location` and
`extra`. Measured in the viewer on a 310,746-event world, that pass takes 272 ms against the
3.0 s the file's own `JSON.parse` costs.

Plagues and disasters do not have top-level entity arrays. The viewer reconstructs their list
entries from events, and consumers must not invent durable ids for them.

The terrain timing fields are estimates, calculated from sample counts at a fixed 1.5 ms per
sample. They are planning figures for the future game adapter, not measured runtime in a
current Vintage Story integration.

## Meta

| Field | Contents |
|---|---|
| `seed` | The master seed, an unsigned 64-bit number. |
| `configHash`, `systemOrderHash` | Sixteen hexadecimal digits each: the settings that affect the history, and the systems with their order and cadence. |
| `systemOrder` | The names of the systems in the order they ran, those of optional features included. |
| `engineVersion`, `narrationSyntaxVersion` | The engine release, and the version of the template language in `narration`. |
| `startYear`, `endYear`, `yearsSimulated` | The range of years, and how many of them were simulated. |
| `eventCount` | The length of `events`. |
| `terrainSampling` | `simulationSamples`, `rasterSamples`, `estimatedGameSecondsSimulation` and `estimatedGameSecondsRaster`. |
| `generation` | How to run the world again. See [Generation eligibility](#generation-eligibility-schema-62). |

## The world

| Field of `world` | Contents |
|---|---|
| `name`, `designation` | What its people call it, and its catalogue-style name. |
| `kind`, `parentName`, `moonIndex` | `Planet` or `Moon`. The other two name the giant a moon goes around and its place among the moons, and are absent for a planet. |
| `cosmology` | The galaxy, star, orbit, bodies, comets and their returns, orientation and habitability checks. [Cosmology](../dev/cosmology.md) explains the figures. |
| `minX`, `minZ`, `width`, `height` | The map in world units. |
| `regionSize`, `terrainStride` | Side of a region, and spacing of the coarse terrain grid. |
| `eastWestPeriodic` | Whether the east edge continues at the west edge. |
| `capabilities` | What the terrain backend measures, as names separated by commas, or `Standard` for the usual set. |
| `raster` | The map as a square of `resolution` × `resolution` cells. |
| `rivers` | Straight reaches from `x1`, `z1` to `x2`, `z2` with a `strength`. |
| `relief` | See [Planet relief](#planet-relief). Absent for most worlds. |
| `formation` | See [Formation](#formation). |

`raster.height`, `raster.biome` and `raster.flags` are base64 with one byte per cell, in rows from north to south.

- A height byte runs from 0 at `minHeight` to 255 at `maxHeight`, both in metres.
- A biome byte is 0 `Ocean`, 1 `Lake`, 2 `Glacier`, 3 `Tundra`, 4 `Taiga`, 5 `TemperateForest`, 6 `Grassland`, 7
  `Steppe`,
  8 `Desert`, 9 `Savanna`, 10 `TropicalForest`, 11 `Wetland` or 12 `Alpine`.
- In a flag byte, 1 is a river and 2 a coast.

## Entity collections

Entities keep their record after they end. Lists of ids are named after what they hold, such as `rulerIds`. An
optional field is marked with `?`.

| Collection | Fields besides `id` and `name` |
|---|---|
| `regions` | `minX`, `minZ`, `width`, `height`, `biome`, `fertility`, `habitability`, `meanHeight`, `isLand`, `hasRiver`, `isCoastal`, `owner?` in the last year, `adjacent`. |
| `cultures` | `government`, `rulerTitle`, `successionLaw`, `termYears` (0 for a reign without a term), six values from `aggression` to `learning`, and `lexicon`: the `sources`, `soundShifts`, `sampleNames` and `samplePlaces` of its language. |
| `civilizations` | `cultureId`, `foundedYear`, `endedYear?`, `capitalId?`, `currentRulerId?`, `rulingDynastyId?`, `regentId?`, `stateReligionId?`, `rulerSinceYear`, `population`, `peakPopulation`, `fortunes`, `effectiveValues`, `rulerIds`, `settlementIds`, `territoryRegionIds`, `relations` (`civilizationId`, `opinion`, `truceUntilYear?`) and `allies` (`civilizationId`, `sinceYear`). |
| `dynasties` | `cultureId`, `foundedYear`, `endedYear?`, `founderId`, `originCivilizationId?`, `rulerIds`, `memberIds`. |
| `settlements` | See [below](#settlements). |
| `tradeRoutes` | No `name`. `settlementAId`, `settlementBId`, `mode` (`Overland`, `River`, `Coastal`), `status` (`Active`, `Prosperous`, `Declining`, `Closed`), `foundedYear`, `endedYear?`, `traffic`, `peakTraffic`, `road?` and [`ways?`](#the-ways-of-a-trade-route-schema-77). A `road` has `grade` (`Track` or `Paved`), `builtYear`, `pavedYear?`, `length`, and `points` as x and z by turns. |
| `figures` | See [below](#figures). |
| `wars` | `cause`, `claimedRelicId?`, `aggressorReligionId?`, `defenderReligionId?`, `outcome` (`Ongoing`, `AggressorVictory`, `DefenderVictory`, `Stalemate`), `startYear`, `endYear?`, `aggressorId`, `defenderId`, `attackers`, `defenders`, `battleIds`, `cededRegionIds`, `attackerLosses`, `defenderLosses`. |
| `battles` | `warId`, `year`, `day`, `endYear?`, `endDay?`, `regionId`, `settlementId?`, `wasSiege`, `siegeOutcome` (`NotSiege`, `Ongoing`, `Carried`, `Relieved`, `Lifted`), `attackerId`, `defenderId`, `victorId`, the two commanders where known, strengths and losses of both sides, and `sacked`. |
| `religions` | `cultureId`, `founderId?`, `originSettlementId`, `parentId?` for a schism, `foundedYear`, `endedYear?`, `fervour`, `character` (its doctrine and customs), `peakSettlements`, `settlementIds`, and [`canon?`](#written-faiths-and-the-last-day-schema-76). |
| `holySites` | `kind` (`Shrine`, `Temple`, `Church`, `Monastery`, `Sanctuary`), `religionId`, `regionId`, `settlementId?`, `x`, `z`, `foundedYear`, `description`. |
| `houses` | See [Libraries and universities](#libraries-and-universities-schema-73). |
| `artifacts` | `kind` (`Regalia`, `Weapon`, `Relic`, `Tome`, `Idol`, `Jewel`, `Clothing`, `Armor`), `creatorId?`, `patronId?`, `originSettlementId`, `religionId?`, `tomeContents?`, `createdYear`, `holderId?`, `ownerId?`, `lostYear?`, `provenance`, `dyed?`, `houseId?`. |

`fortunes` are the pressures `weariness`, `calamity`, `triumph` and `grievance`. `effectiveValues`
are the six values a realm was governed by in the last year, which its ruler and its fortunes have
bent away from those of its culture.

`tomeContents` is present on written works. It has the `kind`, `subjectId`, `contextId?`, `copyLimit`, the sky
readings it
`carries` (`claimantId`, `claimId`), its `copies`, and `sections` of text with `heading`, `references` and `year`.
Later sections of
this page describe `basis`, `slips`, `teaches`, `authorTitle`, `authorHouseId`, `told` and `sources`. A copy has `year`,
`settlementId`,
`sourceSettlementId`, and when they apply `lostYear`, `lostCause`, `lostFate`, `illuminated`, `recovered` and `houseId`.

### Settlements

| Field | Contents |
|---|---|
| `civilizationId`, `foundedBy?`, `regionId`, `x`, `z`, `site` | Who holds it at the end, who founded it, and where and on what kind of ground it stands. |
| `tier`, `population`, `peakPopulation`, `yearsDepressed` | `Hamlet`, `Village`, `Town` or `City`, and its people. |
| `foundedYear`, `abandonedYear?` | An abandoned settlement stays in the list. |
| `specialization`, `specializedYear?` | `None`, `Farming`, `Pastoral`, `Fishing`, `Mining`, `Trade`, `Crafts`, `Shrine` or `Military`. |
| `isCapital`, `isFortified`, `religionId?`, `convertedYear?`, `fortunes` | Its state at the end. |
| `support?` | Why it holds the people it does: `capacity`, its parts `fromSite`, `fromLand` and `fromTrade`, `landShare`, `routeTraffic`, the `principal` part, and with `moved-goods` what it `sent` away (schema 90). Absent for an abandoned settlement. |
| `craftSupplyChanges?`, `practices?`, `trades?` | See [craft supply](#settlement-craft-supply-history-schema-69), [crafts](#settlement-crafts-schema-72) and [trades](#the-trades-of-a-town-schema-77). |
| `year?` | See [the year of a town](#the-year-of-a-town-schema-79). |

### Figures

| Field | Contents |
|---|---|
| `sex`, `civilizationId`, `cultureId`, `religionId?`, `dynastyId?` | Who they were. |
| `birthYear`, `deathYear?`, `deathCause`, `deathDetail?`, `fate?` | `deathCause` is `Unknown` for the living, so read `deathYear` first. `fate` is written only for the last day of a world. |
| `epithet?` | See [Figure epithets](#figure-epithets-schema-64). |
| `birthSettlementId?`, `residenceSettlementId?`, `residences` | Where they lived: `settlementId`, `fromYear` and `reason`. |
| `origin`, `background?`, `occupation`, `craft`, `specialty?` | Where they came from and what they did. `craft` is `None` for those without one. |
| `grades`, `titles`, `service`, `letters` | Steps of a career: in a craft, in office, in an army, and [in letters](#careers-in-letters-schema-74). |
| `campaigns`, `journeys`, `injuries` | What they lived through. A journey has `routeIds` and `settlementIds` only when it passed through other towns. |
| `disposition`, `feelings`, `memories` | Character, and state of mind at death or in the last year. Faded memories are left out unless they formed the person. |
| `bonds`, `affinities`, `disputes`, `betrayals` | Relationships, friendships, quarrels and betrayals. Each party has a record of its own. |
| `plots` | Conspiracies. The target has the record, with `viewpoint` `Target`, only if the plot became known. |
| `guardianships`, `mentorships` | Who raised or taught whom. |
| `undertakings` | Longer aims, with their `steps`. See [Works begun and finished](#works-begun-and-finished-schema-72). |
| `observations`, `claims` | Comets they saw, and what they said of them. |
| `motherId?`, `fatherId?`, `childIds`, `spouseIds` | Family. |

## Claims and the realms that hold them

A claim is what a figure made of a comet, in `figures[].claims[]`. Its number is only unique for that person, so a
reference is
always the pair `claimantId` and `claimId`. A `verdict` is `Standing`, `Confirmed`, `Refuted`, `Untested` or
`NotTestable`.
`Untested` is a prediction for a year after the last one.

`claimTransitions[]` has one entry each time a realm gained or lost a claim: `claimantId`, `claimId`, `realmId?`,
`year`,
`kind` (`Acquired` or `Lost`), `carrier` (`Claimant` or `Text`), `carrierId?`, `settlementId?` and
[`cause?`](#claim-transition-causes-schema-63). It is there since schema 53.

`claimStandings[]` has one entry each time a realm changed its mind about a claim it holds: `claimantId`, `claimId`,
`realmId?`,
`year`, `from`, `to` and `cause`. A standing is `Received`, `Taught`, `Disputed` or `SetAside`. It is there since
schema 55.

## Optional features (schema 78)

`features` has one part for each optional feature that adds data. A world made without `--with` has no `features`.
`meta.generation.features` lists every feature that was on, by the name `--with` takes.

| Name for `--with` | Part of `features` | Its events |
|---|---|---|
| `land` | [`land`](#fields-and-woods-schema-78-featuresland) | yes |
| `mines` | [`mines`](#seams-schema-78-featuresmines) | yes |
| `climate` | [`climate`](#the-climate-schema-78) | yes |
| `herds` | [`herds`](#herds-and-fisheries-schema-78) | yes |
| `markets` | [`markets`](#prices-and-coin-schema-78) | yes |
| `vassals` | [`vassals`](#vassals-and-hired-companies-schema-78) | yes |
| `learning` | [`learning`](#techniques-schema-78-featureslearning) | yes |
| `heresies` | [`heresies`](#heresies-schema-78-featuresheresies) | yes |
| `fires` | [`townFires`](#fires-and-foul-water-schema-78-featurestownfires) | yes |
| `omens`, `old-omens` | [`omens`](#signs-and-rumours-schema-78-featuresomens-and-featuresrumours) | yes |
| `ruins`, `reclaim` | [`ruins`, `reclaim`](#ruins-and-the-land-years-after-schema-78) | none |
| `rumours` | [`rumours`](#signs-and-rumours-schema-78-featuresomens-and-featuresrumours) | none in `events` |
| `legends`, `free-legends` | [`legends`](#legends-schema-78-featureslegends) | none |
| `secrets`, `plots` | [`secrets`](#secrets-schema-78-featuressecrets) | with `plots` |
| `customs` | [`customs`](#laws-feasts-and-sayings-schema-78-featurescustoms) | none |
| `nature` | [`nature`](#beasts-remedies-and-daily-life-schema-78-featuresnature) | none |
| `travel` | [`travel`](#roads-schema-78-featurestravel) | none |
| `papers` | [`papers`](#papers-schema-78-featurespapers) | none |
| `free-peoples` | none of its own | none |
| `refugees` | [`refugees`](#refugees-schema-81-featuresrefugees) (schema 81) | yes |
| `first-peoples` | none here, but [`authored.origins.tribes`](#first-peoples-schema-82) (schema 82) | yes |
| `contact` | none here, but [`authored.origins.ties`](#first-peoples-schema-82) (schema 83) | yes |
| `raids` | none here, but [`authored.origins.raids` and `answers`](#first-peoples-schema-82) (schema 84) | yes |
| `working-lives` | none here, but the person who led a work is in the `extra` of its event (schema 85) | yes |
| `common-trades` | none here, but `occupation` can be `Miner`, `Fisher`, `Farmer` or `Shepherd` (schema 85) | yes |
| `local-seasons` | none of its own | none |
| `nomads` | [`nomads`](#moving-communities-schema-88) (schema 88) | yes |
| `hard-seasons` | [`hardSeasons`](#bad-seasons-schema-89) (schema 89) | yes |
| `moved-goods` | [`supply`](#food-and-goods-on-the-roads-schema-90) (schema 90) | yes |
| `births-and-deaths` | [`demography`](#births-deaths-and-moves-schema-91) (schema 91) | yes |
| `hordes` | [`hordes`](#hordes-schema-92) (schema 92) | yes |

A part whose lists are all empty is written as `{}`. `omens` is absent when no sign was seen, `ruins` when nothing was
left behind,
and `reclaim` when no town or way was. What each feature models is in
[Optional features](../simulation/optional-features.md).

## Ruins and the land years after (schema 78)

Two optional parts of `features`, made with `--with ruins` and `--with reclaim`. Empty lists are left out.
How the figures are found is in [Ruins, and the land years after](../dev/design-ruins.md).

`features.ruins.places[]` has one entry for each abandoned town, forsaken holy site and lost house of letters:

| Field | Contents |
|---|---|
| `id` | The town, holy site or house of letters. |
| `cause`, `year`, `causeEventIds` | `Decline`, `Famine`, `Plague`, `Sack`, `Disaster`, `Ending`, `FaithFaded`, `Fire`, `WornFields` or `EmptyMine`, the year it was left, and the events that say so. |
| `heightYear`, `heightPeople`, `endPeople` | A town at its largest and at its end. |
| `lastToLeave`, `refugeId`, `builtOverBy` | Known people who left last, the town most went to, and the town that stands there now. Absent when not recorded. |
| `state` | `Whole`, `Broken`, `Footings` or `Mound`: the houses of a town, or the building, in the last year. A town is `Broken` at worst while its walls, its keep, a temple or its house of letters still stands. |
| `remains[]` | `kind`, `material`, `of` (a holy site or library), `eventId`, `since`, `worn`, `lasts` and `state`. |
| `leftBehind[]` | `workId`, `copy` and `year` of recorded things that still lie there. |
| `traces[]` | `kind` and `eventId`, with `until` for a run of years. |

The state of a part in any year follows from `gone = worn + max(0, year - since) / lasts`: whole below 0.2, broken
below 0.55,
footings below 1, then a mound.

`features.reclaim` has `mostYears` and four lists. `lands[]` gives, for each `biome` of the world, what it `becomes`,
`scrubAfter`, `grownAfter` and `beasts` with the years `after` which each returns. `regions[]` are those with nobody
left and no realm to hold them, `since`
a year. After the last day of a world, those a realm held count too. `towns[]` are abandoned towns nobody has built
over, with `siltsAfter` for a harbour and `remains` when the world has no
`ruins`. `ways[]` are closed routes by land, by route `id`, with `since`, `surface`, `fadesAfter` and
`bridgesFallAfter`.

## Written faiths and the last day (schema 76)

`religions[].canon` holds what an author wrote of a faith: `gods` (`name`, `title`, `text`), `beliefs` (`title`,
`text`), `places`, and the flags `only`, `priests` and `rulerLeads`. It is absent from a faith the engine made up.
When a holy site's `description.byAuthor` is true, `dedication` is the author's text, possibly empty, and the
other fields of the description say nothing.

`authored.ending` has the `name`, `text` and `year` of the day the author ends the world. On that day:

- every standing town gets that `abandonedYear`, with a `SettlementAbandoned` event of voice `ended`;
- whoever dies has `deathCause` `WorldEnded`, and the day's name in `deathDetail`;
- whoever does not has a `fate` (`AtSea`, `Unknown` or `Survived`), no `deathYear`, and a `FigureOutlived` event;
- things, books, libraries and trade routes end without an event of their own.

`WorldEnded` is the one event for the day. Realms are not marked as ended. Populations and series hold the last
count before it.

## What the author wrote (schema 70)

A world made from a [pack of peoples](../guide/peoples.md) carries `authored`. It says which
parts of the world come from the author, so that a reader never takes generated material for
the history the author wrote.

| Field | Contents |
|---|---|
| `name` | The pack's name. |
| `peoples` | Each people with its civilization, culture, eras and facts. A fact carries its verdict: `Kept`, `Shown`, `OutsideTheRun` or `Contradicted`. |
| `schedule` | Each instruction, whether it was carried out, and its outcome in words. |
| `canon`, `canonEvents` | Entities the author named, and events that state a written fact. |
| `scheduled`, `scheduledEvents` | Entities and events that exist because an instruction was carried out. |
| `origins` | Who lived where before the first year. Only when the pack has `origins`. See below. |
| `ending` | The day the world ends. Only when the pack writes one. See [Written faiths and the last day](#written-faiths-and-the-last-day-schema-76). |
| `tradeNames` | The author’s words for trades, since schema 77. See [The trades of a town](#the-trades-of-a-town-schema-77). |

`authored.origins` counts its years back from the first year of the run, and places from 0 to 1 across the map:

| Field | Contents |
|---|---|
| `eras` | `id`, `from` and `to` of each age. |
| `cellX`, `cellZ` | Size of a place, as a share of the map. |
| `cultures` | `id`, `parent?`, `before` (when it parted), `x`, `z` and `skill`. |
| `places` | `x`, `z`, `people`, `villages`, `life` (`Gathering`, `Herding`, `Farming`), `culture` and `since`. |
| `hearths` | Where `crops` or `herds` (`practice`) began, with `before`, `culture`, `x` and `z`. |
| `descents` | The written peoples in the pack's order, then the small realms: `people?`, `civilizationId`, `came`, `life`, `since`, and `line`, the cultures it comes from, latest first. |
| `kin` | Two `descents` by index, `one` and `other`, and how long `before` they parted. `before` is absent when they share no ancestor. |
| `absorbed` | A `culture` that a `realm` took in, with `year`, `life` and `since`. |
| `groups`, `meetings` | See [The groups of the early centuries](#the-groups-of-the-early-centuries-schema-77). |

An entity or event in none of these lists was made up by the engine. Event entries are event
ids, not positions in `events`. The section is derived after the run and changes nothing in it.

## Formation

`world.formation` lists how the world formed, in order. Each entry has a `kind`, `startMyr` counted from
the birth of the star, and `durationMyr`, which is 0 for a moment. `massEarth` and `count` describe the
bodies a stage is about and are left out elsewhere. Exports from before it leave the list out. The
stages and their approximations are in [Cosmology](../dev/cosmology.md).

## Planet relief

`world.relief` is present when the terrain came from height rasters twice as wide as they are high,
which is a whole planet. It is the ground as given, before the history sampled it. Other worlds
leave it out.

- `width` and `height` are at most 1024 × 512. Finer rasters are thinned by a whole number.
  Rows run north to south and columns from the antimeridian eastward.
- `elevation` is base64. Each cell is a 16-bit step in metres from the cell to its west, and the first
  cell of a row is a step from 0. Steps wrap. All the low bytes come first, then all the high bytes.
  Only the sea is below 0.
- `lakes` is base64 with one bit per cell, lowest bit first.

## Stone Age inheritance

The optional `prehistory` extension uses a versioned census. Histories without
a census retain their previous layout. In inherited runs `meta.startYear` is 0
and `meta.endYear` equals `meta.yearsSimulated`. The opening observation precedes
the annual systems. An uninterrupted population series includes that extra value.

- `prehistory.census` is the version 1 input to the CLI's `--prehistory` option.
  Use the same `--terrain`, seed and boundary. The census contributes to the
  configuration hash. Invalid data stops generation.
- `census.communities` is ordered by Stone Age region. All Stone Age references
  are zero-based. Coordinates are normalized centres on a 128 × 64 grid. The
  square historical map has 128 regions per side, so a historic region ID is
  a different identifier. The local `settled` date and all crop and lineage dates
  are elapsed Stone Age years. The annual founding event at year 0 marks entry
  into the record.
- `census.skillNames` gives the order of both `skills` and `founding` vectors.
  The `traits` are gathering, hunting, fishing, hides and warm clothing, building, stoneworking,
  seafaring and healing plants. Older censuses have only the first four.
- `census.cultures` holds the traditions, living and extinct. Since December 2026 each also has the `name` its
  people use, which the historical culture keeps, the `sounds` of its language, the `country` where it
  first stood apart, its main `emphasis` then, as an index into `traits`, and its `customs`: `dwelling`,
  `burial`, `ornament` and `tools`.
  The minority fraction is `share`. The majority fraction is one minus that value.
  A farm's `origin` references `census.origins`, while `from` identifies a teacher's region.
- `prehistory.settlements` links the source `region` of each opening city-state, six at
  most, to an annual settlement `id` and opening `tier`. `prehistory.cultures` links each
  `lineage` living in those cities to a historical culture `id`. All other communities and
  lineages appear only in `census`.

Use `node viewer/dev/check-inheritance.mjs <replay-directory> <history.json.gz>`
to compare a recorded export against the snapshots written by `viewer/dev/stone-replay.mjs`.
The check covers coordinates, populations, minority shares, skills, agriculture,
lineages, ownership, capitals and the opening population series.

## Settlement craft supply history (schema 69)

`settlements[].craftSupplyChanges` records changes observed by the population system when it
calculates a settlement’s carrying capacity. The optional array is written in year order and is
omitted if there were no recorded changes. Abandoned settlements can retain these records.

- `specialization` is the trade measured that year. `unavailable` lists all its required crafts
  that the settlement’s supply could not support. `becameUnavailable` and `becameAvailable`
  describe the change since the prior observation. Empty lists are omitted.
- `initialShortage` marks a first observation that already had missing crafts. This row gives
  the initial shortage without asserting when it began.
- `tradeSupport` is the trade contribution to carrying capacity in people.
  `tradeSupportWithoutChange` uses the same year’s harvest, routes, and other conditions with
  the previous craft supply, or full craft supply for an initial shortage. These values describe
  one capacity component. The population can still move in either direction.

## Settlement crafts (schema 72)

`settlements[].practices` lists the learned crafts a settlement held, in the order they arrived:
goldsmith, glassblower, shipwright, dyer, apothecary and bookbinder. The list is omitted for a
settlement that never held one. A craft lost and learned again is two entries.

- `craft` and `sinceYear` say what arrived and when. `origin` says how: `Founding` for a craft the
  town’s founders had, `Carried` for one a named person brought, `Followed` for one that came along
  a trade route, `Arose` for one that grew up in the town itself.
- `carrierId` is the person who brought it, and `fromSettlementId` the town it came from. Each is
  omitted where nobody is named or the record does not know.
- `lostYear` and `loss` (`Abandoned`, `Sacked` or `Decline`) are omitted while the craft is held.

A holding records only that the craft was known. Working a craft in a given year also took materials
and a market, which this list does not record. Nothing is written on a civilization: a realm holds
no craft, and a town that changes hands keeps its own without a new entry. A reader who wants to
know what a realm’s towns knew crosses these years with whoever held the town’s region.

## The ways of a trade route (schema 77)

A world generated with `--real-ways` has `ways` on its trade routes, oldest first, and `realWays: true` in
`meta.generation`. Other worlds have neither.

```json
"ways": [
  { "since": 61, "kind": "Coast", "length": 1240.5 },
  { "since": 249, "kind": "HighSea", "length": 866.1 }
]
```

| Field | Meaning |
|---|---|
| `since` | First year of the way. It lasts until the next one in the list, or until the route closes. |
| `kind` | `Land`, `River`, `Coast` or `HighSea`. |
| `length` | Length from town to town in world units, as journeys and marches were charged. |

- From a road's `builtYear` on, `road.length` is charged instead.
- `kind` can differ from the route's `mode`. A coastal route whose ports no water joins is `Land`, and an overland
  route to
  an island is `Coast` or `HighSea`.
- `HighSea` is recorded only where leaving the coast makes the way shorter.
- A route without `ways` in such a world had no way its ships could take. The straight distance was charged.

## Prices and coin (schema 78)

A world generated with `--with markets` has `features.markets`. Prices are whole numbers against a usual price of 100.

| Field | Meaning |
|---|---|
| `goods` | `Grain`, `Metal`, `Cloth`, `Salt`, `Timber`: the order of the rows of every `prices`. |
| `realms[].realmId`, `fromYear` | The realm, and the year of the first value of every row. The others follow year by year. |
| `realms[].prices` | One row a good, one price a year, in the realm's own coin. It is the average of its towns, weighed by people. |
| `realms[].shortages` | `good`, `from` and `to`. `to` is omitted while it lasts. Counted in good silver, so bad coin alone makes no shortage. |
| `realms[].coin` | Omitted for a realm that never struck coin. `since`, then the state at the end: `silver` (the share left of the first silver), `level` (how far bad coin has raised prices) and `trust`. |
| `realms[].coin.changes` | Every debasement and reform: `year`, `silver` afterwards, `reform`, and `rulerId`. |
| `towns[].townId`, `years`, `prices` | One row a good, one price for each of `years`, in good silver. Written down in years that divide by five, and in the first one. |
| `towns[].ruined` | The years its market fell apart. Omitted if it never did. |

The events are `DearYear`, `CoinDebased` and `CoinReformed` (a realm), and `MarketRuined` (a town).

## Vassals and hired companies (schema 78)

A world generated with `--with vassals` has `features.vassals`.

| Field | Meaning |
|---|---|
| `homages[]` | `vassalId`, `overlordId`, `since` and `until`, which is omitted while the oath holds. |
| `homages[].cause` | `Beaten` in a war, `Afraid` of the overlord, or `Sheltered` by it from another realm. |
| `homages[].end` | `Freed`, `Defied` (its overlord went to war over it), `Annexed`, `Wrested` by another realm, `OverlordGone` (the overlord fell or became a vassal) or `VassalGone`. |
| `homages[].warId`, `defianceWarId` | The war it was sworn after, and the one fought when it was refused. |
| `calls[]` | A realm that came to a war out of duty: `warId`, `realmId`, `forId`, and `asVassal`, false for an overlord that came for its vassal. |
| `companies[]` | `name`, `originId` (the realm it was raised in), `raisedAtId`, `baseId` (its last town), `raisedYear`, `endedYear`, `ending`, `peakMen`, `men`, and `standing`: `Idle`, `Hired`, `Robbing` or `Gone`. |
| `companies[].captains` | `figureId` and `from`, oldest first. |
| `companies[].contracts` | `employerId`, `warId`, `from`, `to`, and `unpaid` when it left without its pay. |

- An overlord is nobody's vassal, and a vassal has one overlord. No two open oaths make a chain.
- The events are `HomageSworn`, `TributeRefused`, `VassalFreed` and `VassalAnnexed` (the vassal, with its overlord as
  `object`), `CompanyRaised`, `CompanyTurnedRobber` and `CompanyDisbanded` (a town), and `CompanyHired` (the realm
  that hired it).
- Realms that came to a war out of duty are also in the war's `attackers` or `defenders`. Hired companies are not.
- `CasusBelli` has one more value, `Homage`: a war over tribute that was no longer paid.

## Refugees (schema 81, `features.refugees`)

A world generated with `--with refugees` has `features.refugees`, unless nobody ever gave a town up.

| Field | Meaning |
|---|---|
| `towns[]` | Every town that was given up: `townId`, `realmId` (the realm it belonged to) and `year`. |
| `towns[].reason` | `Decline`, `Hunger`, `Sack`, `Revolt`, `Faith`, `Plague` or `Disaster`: what they were leaving. |
| `towns[].people` | Those still there. The sum of the next four. |
| `towns[].stayed`, `crossed`, `wild`, `died` | To a town of their realm, to one of another realm, to the wild, and dead on the road. |
| `towns[].hadHome` | Whether a town of their own realm was within reach. |
| `towns[].arrivals` | `townId`, `realmId` and `people`, the town that took most first. |
| `towns[].refusals` | The realms that turned them away. |
| `groups[]` | People in the wild: `number`, `townId` (where they came from), `year`, `regionId`, `x`, `z` and `people`. |

- Towns of a pack, and towns ended by the last day an author wrote, are not listed.
- The events are `RefugeesCrossed` (the town, with the realm as `object` and the new town as `location`), `RefugeesRefused`
  (the town, with the realm as `object`) and `RefugeesInTheWild` (the town, with the region as `location`). Fewer than ten
  people get no line.

## The groups of the early centuries (schema 77)

A world generated with `--early-centuries` has `groups` and `meetings` in `authored.origins`, and `earlyCenturies: true`
in `meta.generation`. Other worlds have none of these.

```json
"groups": [
  { "id": 0, "culture": 14, "life": "Herding", "fromYear": 1, "toYear": 212, "end": "Joined", "realm": "civ:2",
    "stays": [{ "year": 1, "x": 0.1835, "z": 0.2588, "people": 41 }, { "year": 6, "x": 0.1832, "z": 0.2568, "people": 43 }] }
],
"meetings": [
  { "id": 0, "kind": "Ford", "x": 0.2505, "z": 0.2669, "fromYear": 1, "season": "Autumn", "groups": [2, 3, 10],
    "monument": { "kind": "StandingStones", "year": 96 } }
]
```

| Field | Meaning |
|---|---|
| `groups[].parent` | The group it split from. Omitted for those of the first year. |
| `groups[].culture` | One of `authored.origins.cultures`. |
| `groups[].toYear`, `end` | Omitted while the group lives. `end` is `Joined` (a realm took its country), `Merged`, `Died` or `Split`. |
| `groups[].realm` | The realm it joined, with `Joined` only. |
| `groups[].stays` | Where it lived, oldest first. A stay lasts until the next one. An entry can repeat the place when only the number of people changed. |
| `meetings[].kind` | `Ford`, `Shore`, `Passage`, `Border` or `Spring`. |
| `meetings[].groups` | Groups that came at least once, up to 24. |
| `meetings[].monument` | `StandingStones`, `PaintedCave`, `Mound` or `CarvedRock`, and the year it was made. Omitted where nothing was raised. |

- `x` and `z` run from 0 to 1 across the map, with four decimals.
- `people` is on the scale of the towns of the chronicle, where a population of the middle size counts for about 100.
  It is
  not the estimate in `authored.origins.places`.
- The events are `EarlyMeetingBegan`, `EarlyMeetingEnded`, `EarlyMonumentRaised`, `EarlyQuarrel`, `EarlyMigration`,
  `EarlyHardship` and `EarlyPeopleLost`. Their `subject` is the region; `EarlyMigration` has the region left as
  `object`.

## First peoples (schema 82)

A world generated with `--early-centuries --with first-peoples` says more in `authored.origins`.

| Field | Meaning |
|---|---|
| `groups[].life` | What the group lived on in its first year. `lessons` says when that changed. |
| `groups[].end` | Can also be `Left`: it went where nobody follows it. |
| `groups[].into` | The group that took it in, with `Merged` only. |
| `groups[].cause` | Why it merged, died out or left: `Hunger`, `HardYear`, `Quarrel`, `Alone`, `Realm` or `Ending`. |
| `groups[].temper` | `Open`, `Cautious` or `Apart`: how it takes the ways of others. |
| `groups[].lessons[]` | `year`, `skill` (`Herds`, `Crops` or `Remedies`), `lost` when it was forgotten, and the `group` or `town` it came from. |
| `tribes[]` | `id`, `name`, `culture`, and `realm`, the one they drew together against. Omitted when there is none. |
| `tribes[].fromYear`, `toYear`, `end` | The last two are omitted while it stands. `end` is `Joined` (realms took the country of its last groups), `Parted`, `Died` or `Left`. |
| `tribes[].chiefs[]` | `name`, `fromYear` and `toYear`, oldest first. |
| `tribes[].members[]` | `group`, `fromYear` and `toYear`. A group can come back. |

Schema 83 adds:

| Field | Meaning |
|---|---|
| `groups[].guests[]` | People of a dead town who came to live with it: `year`, `town` and `people`. In its first year, those it was made of. Needs `refugees`. |
| `groups[].end`, `home` | `Settled` when the group moved into a town, and which one. Needs `contact`, as does the next. |
| `ties[]` | A `group` and the `town` it traded with, `fromYear`, `toYear` (omitted while it lasts), and how many people married `intoTown` and `intoGroup`. |

A town's `practices[].origin` can be `Neighbours`: a group outside the realms taught it, and `fromSettlementId` is the
town the group had it from.

The events `EarlyRefugeesJoined`, `EarlyRefugeesSettled`, `EarlyTradeBegan`, `EarlyTradeEnded`, `EarlyMarriage` and
`EarlyPeopleSettled` have the region as `subject` and the town as `object`.

Schema 84 adds, with `raids` only:

| Field | Meaning |
|---|---|
| `raids[]` | `year`, `tribe`, `town`, and the `realm` that held it that day. `took` says what the tribe carried off, and is omitted when it was driven off. |
| `raids[].townLost`, `tribeLost` | The dead on each side. |
| `raids[].walled`, `garrison`, `givenUp` | Whether the town had walls, whether it lived by its soldiers, and whether its people left it for good. |
| `answers[]` | What a realm did after a raid: `year`, `tribe`, `realm`, `town` and `reply` (`Walls`, `Hunt`, `Tribute` or `Peace`). |
| `answers[].until` | The first year a tribute or a peace no longer held. |
| `answers[].tribeLost` | Those a hunt killed. Zero when it found nobody. |

The events `TownRaided` and `RaidBeatenOff` have the town as `subject` and its realm as `object`. `TribeHunted`,
`TribePaid` and `TribePeace` have the realm as `subject`. The last two have the town as `object`.

The events are `EarlyWayLearned` (with the town that taught as `object`, if one did), `EarlyWayLost`, `EarlyPeopleLeft`
and `EarlyTribeFormed` (with the realm as `object`) and `EarlyTribeEnded` (with the realm that took its country as
`object`, if one did). Their `subject` is the region.

## Fields and woods (schema 78, `features.land`)

Only in a world made with the feature `land`. `features.land.countries` has one entry for each region that has held
people since the first year. Its numbers are for the country those people live from, not for the whole region.

| Field | Meaning |
|---|---|
| `regionId`, `sinceYear` | The region, and the first year anybody lived from it. |
| `leftYear` | The year the last people left. Omitted while somebody lives there. |
| `soil` | Fertility left in the worked soil in the last year, from 0 to 1. |
| `woods` | Share of its woods still standing. Omitted where none ever grew. |
| `years`, `soils`, `woodlands` | The same two through the years, of a hundred. An entry is written when one of them has moved by four points, and holds until the next. |
| `wornYears`, `felledYears` | The years its fields were found worn out, and its last wood fell. Omitted when empty. |

The events are `FieldsWornOut` (a town), `LastWoodFelled` (a region, with the town as `location`) and
`CountryGrownOver` (a region). A town can also be abandoned with the cause `worn-out fields`.

## Seams (schema 78, `features.mines`)

Only in a world made with the feature `mines`. `features.mines.deposits` has one entry for each region that has been
mined, or where ore was found.

| Field | Meaning |
|---|---|
| `regionId`, `townId` | The region, and the last town that worked it. No town where nobody has yet. |
| `workedOutYear` | The year the last known seam gave out. Omitted while one is left. |
| `seams[].metal`, `grade` | `Iron`, `Copper`, `Tin`, `Lead`, `Silver` or `Gold`; `Poor`, `Fair` or `Rich`. |
| `seams[].deep` | `true` for a seam below the first shafts, omitted otherwise. |
| `seams[].left` | Share still in the ground in the last year. |
| `seams[].foundYear`, `foundBy` | When, and by people of which town. |
| `seams[].workedFrom`, `gaveOutYear` | Omitted when nobody has worked it, and while some is left. |
| `seams[].quarterYears` | The years three quarters, half and a quarter were left, as far as it got. |

The events are `SeamGaveOut`, `MineWorkedOut`, `SeamFound` and `MiningRush` (a town), and `OreFoundAfar` (a region, with
the town of the prospectors as `location`). A town can also be abandoned with the cause `the end of its mines`, and
`SettlementSpecialized` can be written more than once for a former mining town.

## The climate (schema 78)

A world made with `--with climate` has `features.climate`.

| Field | Meaning |
|---|---|
| `from` | The year of the first entry of `warmth` and `rain`, which have one entry a year. |
| `warmth` | Degrees warmer than in the opening year, with the ash of eruptions counted. |
| `rain` | Rain beyond that of the opening year, in hundredths of it. |
| `periods[]` | `name`, `kind` (`Cold`, `Warm`, `Dry` or `Wet`), `startYear`, and `endYear` once it is over. |
| `ash[]` | `settlementId` and `year` of each eruption that cooled the summers after it. |

`ClimatePeriodBegan` and `ClimatePeriodEnded` have no `subject`. Their data has `name`, then `voice` (the kind in small
letters) or `years`. `AshDimmedSun` has the town as `subject`. Empty lists are omitted, here and below.

## Herds and fisheries (schema 78)

A world made with `--with herds` has `features.herds`.

| Field | Meaning |
|---|---|
| `sampleYears` | Years between two entries of `levels` and `stocks`. |
| `towns[]` | `settlementId`, `beast`, `from`, and `levels`: the herd in hundredths of what its pastures carry in an ordinary year. |
| `towns[].ground` | The `id` of the water it fishes, omitted for a town with none. |
| `grounds[]` | `id`, `lake` (omitted for the sea), `from`, and `stocks`: the fish in hundredths of untouched water. |
| `murrains[]` | `name`, `beast`, `originId`, `startYear`, `endYear` once it is over, and `towns`. |
| `murrains[].towns[]` | `settlementId`, `year`, `fromId` (omitted where it began), and `lost`: the part of the herd that died, in hundredths. |

`MurrainBegan` has `name` and `beasts`; `MurrainEnded` has `name`, `years`, and `reached` when it went beyond one town.
`FisheryFailed` and `FisheryReturned` (with `years`) are written only for a town known for fishing.

## Moving communities (schema 88)

A world made with `--with nomads` has `features.nomads`. It is `{}` when nobody moves.

| Field of `camps[]` | Meaning |
|---|---|
| `townId`, `winterId` | The place they come home to, and its region |
| `kind` | `Steppe`, `Desert`, `Reindeer` or `Coast` (schema 92; before, all were `Steppe`) |
| `beast?`, `fromYear` | What it herds, omitted on the `Coast`, and since when |
| `years[]` | `fromYear` and `quarters`, the region it was in at each of the four quarters. An entry holds until the next one |
| `herd` | The herd in the last year against what its pastures carry, 1 being full; on the `Coast`, the game and the fish. Omitted once it settled down |
| `marketId?`, `marketSince?` | The town it trades at, and since when |
| `settledYear?`, `reason?` | When it settled down, and why: `Conquest`, `GoodLand`, `NoPasture`, `LostHerds` or `Climate` (schema 92) |
| `caravans[]?` | `fromId` and `toId`, the two towns, `fromYear` and `toYear?` (schema 92) |

A settlement's `population` counts everybody, those who are away too.

## Bad seasons (schema 89)

A world made with `--with hard-seasons` has `features.hardSeasons`. `meta.generation.seasonHarshness` is there when it is not 100. Quarters are counted from 0.

| Field | Meaning |
|---|---|
| `towns[]` | `townId`, the quarters `harvest`, `hungry` and `winter` (omitted where no winter kills), `stores` and `room` in shares of a year's food (omitted once abandoned), and `hungerDead`, `winterDead` and `saved`, omitted at zero |
| `realms[]` | `realmId`, `readiness` from 0 to 1, `hardYears`, and `reached`, the years it came to keep larger stores and then to be ready for hard winters |
| `bad[]` | `year`, `realmId`, `cause` (`Frost`, `Rain` or `Drought`, omitted for a hard winter), `towns` hit and `dead` |

## Food and goods on the roads (schema 90)

A world made with `--with moved-goods` has `features.supply`. Every amount is a number of people: what that many use in a year.

| Field | Meaning |
|---|---|
| `towns[]` | `townId`, `made` and `need` (lists of five: grain, metal, cloth, salt, timber; omitted once abandoned), `effort`, the share of land tilled beyond the ordinary, and `fedByRoads`, the year it came to eat more from the roads than from its own country |
| `moved[]` | The loads of the last year: `fromId`, `toId`, `good` (`Grain`, `Metal`, `Cloth`, `Salt` or `Timber`), `sent`, `arrived`, and `levied` when the realm took it |
| `years[]` | The food of the whole world every ten years and in the last one: `made`, `sent`, `arrived` and `levied` |
| `stores?` | Stores sent to starving towns over the history, with `hard-seasons`: `times`, `sent` and `arrived` |

## Births, deaths and moves (schema 91)

A world made with `--with births-and-deaths` has `features.demography`. `meta.generation.naturalGrowth` is there when it is not 20.

| Field | Meaning |
|---|---|
| `towns[].townId` | The town, living or abandoned |
| `towns[].ages?` | Shares of its people under 1, from 1 to 14, from 15 to 59, and of 60 or more. Omitted once it is abandoned |
| `towns[].born`, `came` | How many were born there and how many came since it was founded |
| `towns[].rows[]` | One list for every ten years: first year, births, deaths, arrivals, departures, and what war, plague, disaster, founding and refugees changed outside the yearly count, a gain or a loss. `births - deaths + arrivals - departures + other` over all rows is its number of people |

## Hordes (schema 92)

A world made with `--with hordes` has `features.hordes`. It is `{}` when no horde gathered. Empty lists are omitted.

| Field of `all[]` | Meaning |
|---|---|
| `homeId`, `memberIds` | The home ground of its first chief, and every community that rode, its own too |
| `fromYear`, `toYear?`, `end?` | Its years, and why it broke up: `Death`, `Beaten` or `Scattered`. Both omitted while it rides |
| `chiefs[]` | `name`, `fromYear` and `toYear?` |
| `strikes[]?` | `year`, `townId`, `won` and `dead`, the townspeople killed |
| `tributes[]?` | `realmId`, `fromYear` and `toYear` |

## The year of a town (schema 79)

`settlements[].year` says how the seasons differ where a settlement stands. Both lists begin on the first day of the
year and have one entry for each quarter of the calendar.

| Field | Meaning |
|---|---|
| `warmth` | Mean temperature at the start of the quarter in degrees Celsius, to a tenth |
| `seasons?` | `Winter`, `Spring`, `Summer` or `Autumn`. The year begins with winter in the north and with summer in the south. Absent in the tropics, and in a calendar that has not four seasons |
| `parts?` | The seasons the place really has, in order (schema 86): `from`, the first day counted from 0, and `season`, one of `Winter`, `Spring`, `Summer`, `Autumn`, `Thaw`, `Rains` or `Dry`. The days before the first entry belong to the last one. A single entry is a year that is the same all through |

The field describes the ground and never changes. Events that name a season use `parts`, and armies and settlers wait for them only with
[`local-seasons`](../simulation/optional-features.md#local-seasons). The viewer adds the trades of the town to say
what its people do in each season; that text is not in the export.

## The trades of a town (schema 77)

`settlements[].trades` lists what a settlement’s people lived by, beyond the craftsmen the chronicle names.
The list is omitted where nothing was recorded.

- `trade` is the id of the trade, such as `ploughman`, `smith` or `innkeeper`. `family` is the kind of work it
  belongs to, a way to sort the list.
- `onTheLand` says whether the trade lives off the country, its mine or its water. If so its number counts households,
  and shops if not. Both stand for five people.
- `steps` holds a year and a number by turns: `[120, 2, 180, 3, 240, 0]` is about two from year 120, about three
  from 180, and none from 240.

The numbers are estimates in round figures, worked out every ten years, and when a town is founded or changes its
tier or its specialization. A new number is written only when it has moved by a fifth. They come from the size of
the town, its land, its routes and the crafts it knew. No event rests on them, and no figure is behind them.

`figures[].specialty` is the narrower trade a named craftsman kept within the craft, such as `locksmith` for a
smith. It is omitted for those who did the whole craft.

`authored.tradeNames` holds the words of an author who [renamed or added
trades](../guide/peoples.md#trades-of-your-own),
by trade id: `{ "smith": { "en": "Emberwrights", "fr": "Braisiers" } }`. Either language can be missing. The field is
omitted when the pack says nothing of trades. An added trade is in `trades` like any other, under the author’s id and
one of
the families below, so a reader must accept ids that are not in this list. A forbidden trade is nowhere.

These are the trades of the engine. A star marks a craft that figures take up.

| `family` | `trade` |
|---|---|
| `Fields` | `ploughman`, `gardener`, `haymaker`, `orchardist`, `flaxgrower`, `vinedresser`, `beekeeper` |
| `Herds` | `shepherd`, `cowherd`, `goatherd`, `swineherd`, `horsebreeder`, `hunter` |
| `Wood` | `woodcutter`, `pitchburner`, `charcoalburner`*, `carpenter`*, `sawyer`, `joiner`, `cabinetmaker`, `turner`, `cooper`*, `wheelwright`*, `basketmaker`, `millwright`, `bowyer` |
| `Building` | `quarryman`, `mason`*, `stonecutter`, `limeburner`, `plasterer`, `thatcher`, `tiler`, `paver`, `welldigger` |
| `Mines` | `miner`, `orewasher`, `prospector`, `smelter` |
| `Metal` | `smith`*, `farrier`, `nailmaker`, `cutler`, `locksmith`, `armourer`*, `swordsmith`, `mailmaker`, `founder`, `pewterer`, `goldsmith`*, `moneyer`, `badgemaker` |
| `Fire` | `potter`*, `brickmaker`, `tilemaker`, `glassblower`*, `glazier`, `spectaclemaker`, `candlemaker`, `soapmaker` |
| `Cloth` | `spinner`, `weaver`*, `linenweaver`, `fuller`, `dyer`*, `tailor`, `hatter`, `embroiderer`, `tapestryweaver`, `ropemaker`, `sailmaker` |
| `Leather` | `tanner`*, `shoemaker`, `saddler`, `beltmaker`, `glover`, `furrier`, `parchmentmaker` |
| `Table` | `miller`*, `baker`*, `pastrycook`, `oilpresser`, `cheesemaker`, `butcher`, `fishmonger`, `fishcurer`, `salter`*, `brewer`*, `cidermaker`, `vintner`, `distiller`, `cook`, `taverner`, `innkeeper` |
| `Care` | `midwife`, `herbalist`, `bonesetter`, `barber`, `physician`, `apothecary`*, `bathkeeper`, `launderer`, `gravedigger` |
| `Letters` | `scribe`, `notary`, `schoolmaster`, `bookbinder`*, `illuminator`, `mapmaker`, `astronomer` |
| `Roads` | `merchant`, `moneychanger`, `pedlar`, `carter`, `muleteer`, `stablekeeper`, `messenger`, `porter` |
| `Water` | `fisher`, `riverfisher`, `netmaker`, `boatbuilder`, `boatman`, `ferryman`, `sailor`*, `shipwright`*, `docker`, `pilot` |
| `Civic` | `priest`, `reeve`, `watchman`, `gatekeeper`, `crier`, `clerk`, `judge`, `gaoler`, `tollkeeper`, `musician`, `monk`, `soldier` |

## Relationship history (schema 72)

A relationship in `figures[].bonds` carries its latest state in its own fields, and how it stood
before that in `earlier`: one entry for the end of each earlier year that changed it, in year order.
The list is omitted for a relationship that only one year ever wrote to.

- `year` is when the state began. It held until the `year` of the next entry, and the last entry held
  until the relationship’s `lastChangedYear`. Before `sinceYear` there was no relationship.
- `kinds`, `cause`, `sourceKind` and `sourceEntityId` are the roles held then and the event behind the
  state. An event can be recorded that moved no reading, such as a guardianship that ended.
- `affection`, `trust`, `obligation`, `fear` and `grievance` are whole readings, not differences.
  **Inside `earlier`, a reading left out is zero.** On the relationship itself every reading is
  written. Empty `kinds` are omitted in both.

Several changes in one year leave one state, the one the year ended on.

## Works begun and finished (schema 72)

`figures[].undertakings[]` holds three kinds of work beside the journeys and the revenges:

- `Commission`: a master craftsman making one object. `targetId` is whoever ordered it and
  `sponsorId` whoever holds the order now, which differs once an heir has kept it going. The step
  of that year has `sourceKind` `FigureDied` and names the heir; it is not a year of work.
- `Composition`: a scribe writing a book. `targetId` is the person or the lost artifact it is about.
- `Masterpiece`: the piece a journeyman shows the company of the town in `destinationId`.

`motiveSourceKind` and `motiveEntityId` point at the event that gave the reason: a wedding, a
battle, an office, the origin of a friendship. `productId` is the finished artifact and is absent
until there is one. A masterpiece never has one: success is the mastery in `grades[]`.

The three `Undertaking*` events carry the voice `work`, or `book` for a composition. A completed one
lists the finished artifact in `extra`.

## Libraries and universities (schema 73)

`houses[]` holds every library and university, with ids such as `lib:3`. `kind` is `MonasteryLibrary`,
`Library` or `University`. `settlementId` is the town and `patronId` whoever founded it. `holySiteId` is the
monastery of a monastery library, and `formerId` the lesser house a greater one took in. The sentences in
`description` hold no names, so a reader can translate them whole.

While a house stands it has no `endYear`, `ending` or `endCause`. `ending` is `Destroyed`, `Abandoned` with its
town, or `Raised` when a greater house took it in. A town has one standing house at a time.

`houseId` says which house keeps a work: on the artifact for the original and on an entry of `copies[]` for a
copy. On a lost copy, and on the `provenance[]` entry of a loss, it is the house the work was lost with.

`HouseOfLettersFounded` has the founder in `object`, and in `extra` the former house or the monastery. Its voice
is `raised` when there was a former house. `HouseOfLettersLost` is one line for the whole loss: `extra` lists
every work lost, `data.lost` counts them when there are several, and `data.saved` counts those saved. No other
event is written for those works.

A person who sets out to found one has an undertaking of kind `Founding`, whose `productId` is the house.

## Careers in letters (schema 74)

`figures[].letters` holds each stage of a scribe's career, oldest first: `rung`, `title`, `fromYear`, `toYear`.
`rung` is `Copyist`, `Secretary`, `Keeper`, `Master` or `Rector`, and `title` what the realm called it. The last
three are posts and have a `houseId`.

A stage ends when the next begins, or at a death. `cause` is there only when a post was lost: the
house was destroyed or abandoned, the town changed hands, or the holder moved away or left letters.
The stage after it is then `Secretary`, so the last stage is where somebody stood, and the highest
one may come before it.

`artifacts[].tomeContents.authorTitle` is where the scribe who wrote a book stood that year, and `authorHouseId`
the house they had a post in. Both are absent on a book no scribe wrote.

`LettersPostGranted` and `LettersPostLost` have the person as subject and the house in `object`, with the title in
`data.post`. The two lower rungs write no event.

## Lost things (schema 72)

The `provenance[]` entry that records a loss carries `fate`, and a lost copy of a book carries
`lostFate`:

- `Destroyed`: burned or broken. The event is `ArtifactDestroyed`.
- `LeftBehind`: still lying in the last town that kept it, which is the `settlementId` of the entry
  before the loss, or the copy's own. That town may be abandoned, and another may stand on its spot.
- `Taken`: carried off on the road, to a place the record does not know.

The last two give `ArtifactLost`. A copy gives `ArtifactCopyLost`, with the voice `left` when it was
left behind. A copy found again is a new entry in `copies[]` with `recovered`; its source is the town
that had lost it, and the lost entry stays as it was. An object found again has a provenance entry
after the loss and no `lostYear`.

`ArtifactFound` says that the people of the town in `location` came on the thing under their own
streets; the town keeps it. `ArtifactRecovered` says that the person in `object` went for it and took
it home; `location` is where it lay and `extra` begins with where it went. Both carry the voice `copy`
when what came back is a copy.

A person who goes looking has an undertaking of kind `Quest`. `targetId` is the lost artifact and
`destinationId` the furthest place known when they set out. Each of its `steps[]` carries `leg`:

| `leg` | `subjectId` | `placeId` |
|---|---|---|
| `Start` | the owner, the faith, the book or the earlier seeker that the knowledge came from | the place it concerned |
| `Ask` | the person asked | where they live |
| `Read` | the book read | where it was read |
| `Go` | absent | a town that once kept the thing |
| `Search` | absent | the town where the trail ends, even when another now stands there |

`leadId` is the place the step points on to. It is absent when the step taught nothing, as after a
robbery on the road. Every step but `Start` is one journey of kind `Quest`, with the artifact in
`viaId`. How far a trail has been followed is not stored: it is the furthest `leadId` among all the
quests for that artifact since it was last lost.

## What a written account rests on (schemas 72, 80 and 93)

`artifacts[].tomeContents.basis` says how the writer of a `Biography`, since schema 80 of a `Campaign`, and since schema 93 of an `Itinerary`,
`Annals` or a `RealmChronicle`, came by it:

- `Witness`: the writer knew the person, wrote about themselves, or took the account down from the
  person's own mouth. For a campaign, also somebody who fought in that war. For annals
  and chronicles, somebody old enough to remember every fact the book tells.
- `Record`: the writer did not know them, and the town kept a book that names them. For annals and
  chronicles, a book on the subject or a house of letters, for the years the writer does not remember.
- `Hearsay`: neither.

It is absent on every other kind of book. It says what the writer had to go on, and nothing about
whether a line is true: a witness can still give a wrong year.

`artifacts[].tomeContents.slips` lists what a book with a `basis` has wrong, and why. A later hand can add to it in annals and chronicles. It is absent when
nothing is. The book does not know it, and the viewer does not show it.

| Field | Values |
|---|---|
| `kind` | `Year` (a year that moved), `Number` (a number of people that grew), `Culprit` (the wrong side is said to have begun the war), `Motive`, `Omission` (somebody close, or how a war or a revolt ended, is left out), `Person` (what one person did is given to another, schema 93) |
| `cause` | `Memory` (a witness), `Copying` (a writer with books), `Retelling` (hearsay), `Loyalty` (the writer took a side) |
| `aboutId` | the battle, the war, the person, the town or the realm. For `Person`, whoever it really was |
| `givenToId?` | for `Person`, who the book names in their place |

Round numbers, such as "about 1,600", are not slips.

### What annals and chronicles leave out (schema 94)

In `Annals` and a `RealmChronicle`, `sections[].entries` lists what happened in the years a passage covers, oldest first, among the things such a
book can tell. It is written down with the passage and never changes. `tomeContents.after` lists the same for the years after the last
passage, up to the end of the world. Neither is a mark: a book of ten lines always leaves something out.

| Field | Meaning |
|---|---|
| `kind` | `War` (its beginning, or its end for a war that began before these years), `Reign`, `House`, `Deposed`, `Seat`, `Faith`, `Revolt`, `Plague`, `Famine`, `Disaster`, `Fire`, `Sack` (taken or given back too), `Siege` (given up), `Levy`, `Homage`, `Alliance`, `Horde`, `Town` (founded, or grown into a city), `Growth`, `Walls`, `Lord` (another realm), `Letters`, `Road`, `Abandoned`, `Fallen` (a realm) |
| `aboutId` | the war, person, town, realm, faith or house |
| `year` | when it happened, whatever year the book gives |
| `until?`, `towns?`, `dead?` | for a hunger or a sickness, its last year and how many towns it came to. `dead` is what the record says |
| `told?` | where the passage tells it: the `year` the book gives, and `from` and `length` in its `text`. Absent where it is left out |

### Readings of the sky in a book (schema 95)

A `Cosmology` is an account of the heavens. Its `subjectId` is a faith, or a realm when the book was written from the realm's own register of
comets. A passage that gives one reading has `sections[].claim` (`claimantId`, `claimId`), which is also in `carries`. The text says how the reading
ended only if the sky had answered by the year of the book. `figures[].claims` has the answer in every case.

## Legends, and what an account says (schema 75)

A `Legend` is a tale about somebody dead for 50 years or more. **It is what people told and not what happened**:
its years, motives and companions can differ from the chronicle, and a consumer must not read facts out of it.
No field says whether an account is right.

`artifacts[].tomeContents.sources` lists the works a legend was made from, oldest first. At least one was kept in
the town of the scribe who wrote it. The scribe's undertaking has the objective `the legend of somebody long
dead`, and its motive is the `ArtifactCreated` event of the book they read.

`artifacts[].tomeContents.told` is on a `Biography` and a `Legend` only, so accounts can be set side by side. Each
field is absent when the account does not say:

- `turn`: the weightiest turn of the life, as a sentence, and `turnYear`, the year this account gives.
- `motive` and `ending`: sentences.
- `companionId`: who it sets beside the person.

Whether only retellings remain is not stored. Follow `sources` back and ask whether any work that is neither a
legend nor a `Hearsay` life is still kept in a town.

## What a manual teaches (schema 72)

Three kinds of book hold what somebody knew how to do: `SiegeManual`, `CraftManual` and `RouteBook`.
Their `subjectId` is the person whose knowledge it is, and `artifacts[].tomeContents.teaches` says:

- `craft`: the craft, on a `CraftManual` only.
- `grounds`: the sieges they stood at, the works they made or the trade routes they opened. A master
  who made nothing the record kept has the town that admitted them.

It is absent on every other kind of book. A manual carries no claim and has no verdict, and it gives
no settlement a craft.

## Entity references

References serialize as a short kind and numeric index, for example `civ:3`, `fig:1204`, or
`set:17`. The prefixes currently used are:

| Prefix | Kind |
|---|---|
| `cul` | culture |
| `civ` | civilization |
| `set` | settlement |
| `fig` | figure |
| `dyn` | dynasty or house |
| `war` | war |
| `bat` | battle |
| `reg` | region |
| `art` | artifact |
| `rel` | religion |
| `rte` | trade route |
| `hol` | holy site |
| `lib` | library or university, in `houses` |

Treat the complete string as the key. Numeric indices are only meaningful inside their kind.

## Events and historical replay

Each event contains an integer id, civic year, day within the year, kind, significance, and
optional `subject`, `object`, `location`, `extra`, and string-valued `data`. `Notable` events
form the default narrative spine; `Routine` events remain available on entity pages and in
the full record.

The event list is chronological. Event ids are assigned in append order and equal their array
indices, so an event's id is also its position, and a consumer can build an index of integers into
`events`.

`day` is 0 for everything that is worked out once a year, which is most of the record. `likelyDay` (schema 87) is an estimate for
some of those events, from 0 to 359: births, deaths, weddings, journeys, moves, coronations, building work, famines and
disasters. It is drawn from the seasons of the place, and keeps the order of cause and effect: nobody does anything before their birth or
after their death, and a ruler follows the one before. It is absent where `day` is a real date, and where nothing says
when in the year something happened. No event depends on it.

Most top-level entity records describe final state. The viewer replays ownership,
settlement-tier, capital, reign, and faith-change events to answer earlier-year questions.
`TerritoryTests` verifies that replaying the event log reaches the exported final political
map. A third-party consumer that displays earlier state needs equivalent replay logic or must
label final-state fields honestly.

## Series

A series names an `entity`, `metric`, chart `group`, `unit`, `fromYear`, and `values`. Counts are whole
numbers and fractions are rounded to three decimals. Consumers can plot an unknown metric from its group and unit
without hard-coding its name. The first value belongs to `fromYear`; it does not necessarily
start with the world's first year.

| `metric` | `group` | `unit` | Of |
|---|---|---|---|
| `population` | empty | `Count` | realms and settlements |
| `weariness`, `calamity`, `triumph`, `grievance` | `fortunes` | `Fraction` | realms and settlements |
| `aggression`, `expansionism`, `piety`, `tradition`, `mercantile`, `learning` | `values` | `Fraction` | realms |
| `literacy` | empty | `Fraction` | settlements where it was reckoned |
| `traffic` | empty | `Fraction` | trade routes |

## Narration

Narration templates ship with the export so new event kinds do not require a second prose
switch in the viewer. The template language has its own `narrationSyntaxVersion`.

Templates can resolve subject, object, location, typed extras, per-event data, and a figure
page's current subject. The templates of an optional feature ship only with worlds that have it. Square-bracketed
segments are optional and disappear if a required
placeholder is absent. Consumers that do not implement this grammar should render structured
event facts instead of partially substituting templates.

## Numbers and empty containers

Since schema 57, these two rules for how the document is written are part of the contract.

**Numbers are written at the precision they are read at.** A double is rounded to three decimal
places, extended below 0.1 until it carries three significant digits, so a disposition of
`0.7269980808848671` is written `0.727`, and a comet mass of `9.66e-11` keeps its digits rather than
becoming zero. No value moves by more than 0.0005, and below 0.1 by no more than half a percent of
itself. Rounding happens in the writer only; the simulation's own state is untouched, and the values
in the file are not what the engine computed with.

**Empty lists and dictionaries are omitted.** A figure who never marched carries no `campaigns` key
rather than an empty array. An absent container means none, exactly as an empty one did, and every
consumer must read it that way. The same rule already applied to a container an older export
predates.

## Canonical JSON and fingerprints

`WorldExporter.ToJson` writes compact JSON by default. `--pretty` changes whitespace, so it
is not the byte-canonical form.

A world file may be stored gzipped. `WorldFile.Write` compresses when the path ends `.gz`, and the
dev server's generator writes `world-*.json.gz` for the library. A world is the same few hundred
strings repeated, so gzip keeps about a tenth of it. Compression belongs to the file, not the
document: the schema version is unchanged, the fingerprint is taken over the inflated JSON, and
every reader (`WorldFile.Read`, the dev server, the viewer) detects gzip by its magic bytes rather
than its name. The dev server sends a gzipped world with `Content-Encoding: gzip`; a static host
that does not is still read, because the viewer inflates what it is given.

`WorldExporter.Fingerprint` hashes canonical JSON after clearing the engine version, schema
version, and narration syntax version. Those values describe the file contract rather than
the simulated history. Adding exported facts still changes the fingerprint even if the
underlying system decisions do not.

The export has no generation timestamp, so identical inputs can produce byte-identical canonical
output.

## Compatibility rules

The viewer refuses exports below schema 28, above schema 78, or without a numeric schema
version. For readable versions, compatibility code fills missing containers with empty
containers but never invents missing facts. A banner lists the later additions the export
predates.

From schema 57 any container can be absent from any object because it was empty, so a consumer must
handle a missing list everywhere the schema allows one, and not only where a later version
introduced one.

For another consumer:

1. Check `schemaVersion` before reading the document.
2. Preserve unknown event kinds, series, and fields when possible.
3. Do not interpret an absent field as a default unless the schema contract says so. An absent
   *container* is the one case where it does, and means none.
4. Use `meta.seed`, `configHash`, `systemOrderHash`, and `engineVersion` together when
   comparing provenance.
5. Keep narration optional; structured event facts are the durable record.

Schema changes are additive within the viewer's current compatibility range, but the project
does not publish a separate long-term compatibility guarantee for third-party consumers. Pin
the schema range you test.

## Generation eligibility (schema 62)

`meta.generation` version 1 records `initialCivilizations`, `terrainSource` (the external
terrain content identity, or an empty string for procedural terrain), and an optional
`unsupportedReason`. Since schema 77 it has `realWays: true` and `earlyCenturies: true` in worlds made
with those options, and since schema 78 `features`, the names of the optional features. Each is absent
otherwise. The seed, year count, extent and topology remain in the existing header.
`meta.configHash` identifies custom configuration; it is not a recoverable configuration.
Only settings representable by the viewer form receive a supported recipe. Unsupported
settings require the original CLI or library invocation, and legacy exports have no recipe.
No reader may infer rerun eligibility or civilization count from a filename.

The numeric JSON seed remains an exact C# `ulong`. The viewer rejects values outside its
safe integer range before building a world or offering a rerun.

## Claim transition causes (schema 63)

`claimTransitions[].cause` explains why that realm acquired or lost the reading, in ordinary
words. It is recorded when the transition is made, not reconstructed from the carrier's
final fate. An absent cause in an older export means unknown; it does not mean that an
author died or a book was destroyed.

Losses distinguish author death and migration, a town leaving its realm or being abandoned,
a destroyed settlement copy, and the original work being lost or moved. The holding tracks
whether its current exemplar is the original or a copy, so a long-destroyed copy cannot
explain the later loss of an original at the same address. A dated loss is considered only
when it has already happened. If several changes coincide between observations, abandonment
and destruction take precedence over a border change; this describes the observed loss and
does not invent ordering within the year. Acquisitions distinguish the author's reading,
the written work, and the availability of a surviving copy. Availability does not assert
that a new copy was made in the acquisition year: a border can move around an old copy.

The claim page, knowledge overview and loss narration use this cause. The explicit
copy-loss test now checks the destruction date for copy-caused losses rather than guessing
causation from a book's eventual fate.

## Figure epithets (schema 64)

`figures[].epithet` is the byname posterity gave the figure at death, for example `"the Pious"`.
It is absent for the living, for most of the dead, and in every export older than 64. It is
earned from the record when the figure dies, never before, so a reader showing a figure at an
earlier year must not show it: the viewer shows it only once the selected year has reached
the death.

Rulers are judged on their record. In order: a fall in battle; murder of the pious; wars won
with none lost, or lost with none won; a crown worn in childhood; a reign of a year or less;
age; a reign of forty years or more; a long reign without war. Temper counts only with a deed
behind it, such as piety with a pilgrimage made, learning with a sky reading or a scribe's
career, or a fierce temper that went to war. A captain who never ruled is named only for three
fields commanded and none lost.

Each byname is announced by an `EpithetEarned` event (kind 352) in the year of the death,
written after the death line. Its data carries `epithet`, `styled` (name and byname together)
and `reason`, a clause saying why. Entity names elsewhere in the export are unchanged: the
byname is not part of `name`, so a data name compared against a figure's name (the role tests
`{as:…}`) still matches.

Data keys added to existing events in the same change, all optional:

| Event | Key | Meaning |
|---|---|---|
| `FigureDied` | `aged` | The age as a register gives it: `in infancy`, `as a child of 6`, `at the age of 50`. `age` keeps the number. |
| `FigureDied` | `reason`, `voice: executed` | Why an execution was carried out. `cause` is then `execution`. |
| `BattleFought` | `loser`, `odds` | The beaten side's name, and `though outnumbered` or `by weight of numbers` when strengths were far apart. |
| `BattleFought`, `SiegeBegan`, `SettlementSacked`, `SettlementOccupied`, `PlagueBegan`, `PlagueSpread` | `season` | The local season on that ground (`spring`, `high summer`, `the depth of winter`, …). Absent in the tropics and on non-four-season calendars. |
| `SettlementPromoted` | `reckoned` | The head count rounded as a chronicler would (`4,000`). `population` keeps the exact figure. |
| `OfficeGranted` | `voice: seated` | The office is over the town it sits in, so the line names the town once. |
| `JourneyMade` | `voice`, `years` | The leg opened or closed an undertaking (`pilgrimage`, `tradeopen`, `embassyclose`, …), and the undertaking writes no line of its own for that leg. |

## Travel during injury recovery (schema 65)

An injury can carry `travelRestrictedYears`. Each entry is a year when the annual travel
system reached an adult at home and the injury excluded them from starting a journey.
Travel is considered before closing-season disaster wounds. A wound suffered late in one
year can therefore first restrict travel the following year. Older exports omit this field.

## Planned journeys delayed by injury (schema 66)

An injury’s optional `delayedDepartures` identifies the year, undertaking ID, destination
and via ID for each departure that was due while the traveller was recovering. The biography
uses a later journey step from that same undertaking to identify the eventual trip.

## Fires and foul water (schema 78, `features.townFires`)

| Field | Meaning |
|---|---|
| `towns[].settlementId`, `stone`, `cleanWaterSince` | Share of its houses not of wood in the last year, and when clean water came. |
| `calamities[].settlementId`, `year`, `kind` | `Fire` or `FoulWater`. |
| `calamities[].share`, `lost` | Share of the houses burnt, or of the people the water killed, and how many died. |
| `calamities[].answeredYear`, `inStone` | When it was built again or clean water came, and `true` when it was built in stone. |

The events are `TownBurned`, `TownRebuilt`, `WaterSickened` and `WaterBrought`, all about a town. Empty lists are
omitted, here and
below.

## Heresies (schema 78, `features.heresies`)

| Field | Meaning |
|---|---|
| `all[].faithId`, `originId`, `leaderId`, `year` | The faith it is against, where it began, and who taught it first when the record knows. |
| `all[].claim` | What it says, to be read after "that". |
| `all[].endedYear`, `end`, `becameId` | `DiedOut`, `PutDown`, `Accepted` or `BecameFaith`, and the faith it became. Omitted while it is taught. |
| `all[].reached`, `peakTowns` | Every town that heard it, and the most that held it in one year. |
| `all[].condemnedBy`, `trials`, `dead` | The realms that forbade it, and what the trials cost. |
| `all[].following` | Its share of the faithful in each town, in the last year. |

The events are `HeresyArose`, `HeresyAccepted` and `HeresyEnded` (a faith), `HeresyForbidden` and `HeresyTried` (a
realm).

## Techniques (schema 78, `features.learning`)

| Field | Meaning |
|---|---|
| `techniques[].technique` | Its name, such as `HorseCollar`. Only those somebody has found. |
| `techniques[].turns` | `Found`, `Lost`, `Restored` or `FoundAgain`, with `year`, `settlementId` and `figureId`. |
| `techniques[].realms` | When it first reached each realm. |
| `techniques[].heldBy`, `writtenAt` | The towns that know it, and those that keep a treatise on it, in the last year. |

The events are `TechniqueFound`, `TechniqueWritten`, `TechniqueLost` and `TechniqueRestored` (a town), and
`TechniqueReached` (a realm).

## Legends (schema 78, `features.legends`)

`all[]` is what people tell, and **not what happened**. The sentences are in the viewer's language files, under
`folklore`, by the
names given here.

| Field | Meaning |
|---|---|
| `kind`, `fact` | `Person`, `Ruin`, `Disaster`, `Beast`, `LostThing` or `Origin`, and the kind of fact it grew from, such as `Battle` or `Flood`. |
| `subjectId`, `placeId`, `whoId` | What it is about, where, and somebody else named in it. For a `Beast` the subject is the region. For a `Ruin`, `whoId` is the town that stands on it now. |
| `aboutYear`, `eventIds` | When it happened, and the events the chronicle has of it. |
| `beast` | Which beast is blamed. |
| `tellings[]` | One for each town, the first to tell it first: `tellerId`, `year`, `reason`, `marvel`, `custom`. |
| `tellings[].foeId`, `said`, `bookId` | The realm it blames, how many died as they tell it, and the book it is written in. |

## Beasts, remedies and daily life (schema 78, `features.nature`)

Names of species, remedies and lines are keys of the viewer's language files, under `nature`.

| Field | Meaning |
|---|---|
| `species[]` | Every species of this world: `name`, `kind`, `season`, and `use` and `danger` where it has one. |
| `countries[]` | A list of species for one `kind` of ground (`Land`, `River`, `Coast`, `Heights`). `species` are places in the list above and `regions` places in the world's `regions`. A region may be in several. |
| `remedies[]` | What the people of `realmId` take in `regions`: `cures[]` with `ail`, `way`, `of` (a species), `effect` (`Helps`, `Nothing`, `Harms`), `keeper` and `keeperId`. Made up. |
| `towns[]` | Each living town in the last year. Facts: `crop`, `herd`, `wealth` with `why` and `whyEvent`, and `lacks[]` with `what`, `price` and `left` in percent, `since` and `eventId`. |
| `towns[].drink` to `day` | Names of lines, and the species they speak of (`fish`, `game`, `greens`, `fruit`, `fur`, `dye`, `spice`). Made up, and absent for a people an author wrote. |

## Roads (schema 78, `features.travel`)

| Field | Meaning |
|---|---|
| `unitsPerDay` | World units walked in a day. |
| `roads[]` | One for each trade route in use, by its `id`, from its first town to its second: `days` one way as the engine counts them, `length`, `by` (`Land`, `River`, `Sea`), `surface`, and `crossing` when it leaves sight of land. |
| `roads[].winter`, `bar` | Days in winter in percent, and what shuts it: `Snow` for wheels, `Ice` for ships. |
| `roads[].met[]` | What is met, `at` so many days from the first town: `kind`, `days` for a stretch of country, `id`, and `from`, the realm left at a border. |
| `roads[].halts[]` | Where to sleep between two towns: `at`, `kind`, `name`. |
| `roads[].beast`, `waylaid`, `waylaidEvent` | A beast to fear, and the journeys of the last fifty years that ended badly on this road. |
| `towns[]` | `inns[]` (`host`, `sign`, `note`), the events of `brigands` and `plague` still there, and `lordId`, who holds the gate. |
| `unsaid` | Realms an author wrote, of which nothing is made up. Absent with `free-peoples`. |

## Laws, feasts and sayings (schema 78, `features.customs`)

The sentences are in the viewer's language files, under `customs`, by the names given here. Everything here is
invented; the events it
names are not.

| Field | Meaning |
|---|---|
| `daysPerYear`, `seasonsPerYear` | The year as the chronicle counts it, which is not the time the world takes to go around its star. |
| `realms[].realmId`, `seasons` | The realm, and what each part of the year is at its capital. `seasons` is absent where the year has none, near the equator. |
| `realms[].laws[]` | `kind`, `line`, `year` it was made, `rulerId` who reigned, and `heldIn`, the only town where it holds. |
| `realms[].feasts[]` | `line`, `since`, `day` of the year from 0, `dated`, `food`, `wear`, `ban` and `heldIn`. `dated` is true where the day is the chronicle's. |
| `realms[].sayings[]` | `kind` (`Proverb`, `Insult`, `Oath`, `Town` or `People`) and `line`. |
| `source` | On all three: `fact`, such as `Flood`, `eventId`, `year`, `placeId`, `whoId`, `foeId` and `what`. Only `Beast`, the country itself, has no `eventId`. |
| `fate` | On laws and feasts, in the last year: `state` (`Kept`, `Bent`, `Forgotten` or `Reversed`) and `why`. Where an event changed it, also `year`, `eventId`, `byId` (a ruler or a faith) and `placeId`. |
| `taken` | On what came from another people: `fromId`, `through` (`Secession`, `Annexed`, `Homage` or `Ally`), `year` and `eventId`. |

## Papers (schema 78, `features.papers`)

`all[]` is what people of the time wrote, in order of date, and **not what happened**. It is absent if there are none.
The passages are in the
viewer's language files, under `papers.lines`, by the names given here.

| Field | Meaning |
|---|---|
| `kind`, `case` | `Letter`, `Treaty`, `Trial`, `Notice`, `Travel`, `Will`, `Report`, `Petition` or `Account`, and the situation, such as `Report.Lost`. |
| `year`, `season`, `day` | When. `day` counts from 1, in the season, or in the year where the place has no seasons. |
| `dating`, `datingCount` | How the author counts years: `Reign`, `Founding`, `Faith`, or since a `Fire`, `Sack`, `Hunger` or `Sickness`. |
| `authorId`, `toId`, `placeId`, `realmId` | Who wrote it, to whom, where, and the author's realm. The author may be a town. |
| `lines[]` | Its passages in reading order. |
| `names`, `numbers`, `words` | What fills the passages: ids, whole numbers, and titles or names of things. |
| `eventIds` | What it rests on in the chronicle. |
| `bend` | What the author leaves out, bends or could not know, by name. `None` if the chronicle holds nothing against it. |
| `answersTo` | The place in `all` of the paper on the other side of the same matter. |
| `keeper`, `keptAt`, `keptBy` | `House`, `Family`, `Town` or `Ruin`, the town, and the house of letters or the person. |
| `damage`, `damageEventId` | `Damp`, `Burnt`, `Torn`, or `Copied` with the number of the copyist's note, and the event that did it. Absent if it is whole. |
| `goods[]` | Lines of an account: `good`, `count` and `price`, below zero for what was paid. |

## Secrets (schema 78, `features.secrets`)

What was behind some of the events. **Only what is `recorded` is held by the history**; the rest was made up to fit
it. The sentences
are in the viewer's language files, under `secrets`, by the names given here.

| Field | Meaning |
|---|---|
| `groups[].kind`, `key`, `name` | `Brotherhood`, `Smugglers`, `Cult` or `Cabal`, the key of its sign, and its name in English. |
| `groups[].townId`, `aim`, `year`, `endedYear`, `end` | Where it met, which aim of its kind it has, and when it began and ended: `DiedOut`, `Uncovered` or `Scattered`. |
| `groups[].acted` | It acted in the run, with `plots`. The others only explain what happened. |
| `groups[].members`, `eventIds` | `figureId`, `role` (`Founder`, `Purse`, `Hand` or `Ear`) and `year`, and the events laid at its door. |
| `all[].kind`, `year`, `placeId`, `subjectId`, `eventIds` | What kind of event it is behind, such as `Murder` or `Hunger`, and the event itself. |
| `all[].truth`, `whoId`, `otherId`, `group` | The line that says what happened, who did it, a foreign court, and an index in `groups`. |
| `all[].recorded` | Whether the history holds it. |
| `all[].knows`, `liarId`, `cover` | Who knows, who lies, and which line they say instead. |
| `all[].clues[]` | The trail: `kind`, `line`, `atId` (who or what holds it), `whoId`, `aboutId`, `year`, `eventId`. The last is a `Tell` or a `Sign`. |
| `all[].next` | Index in `all` of the secret its trail goes on to. |

With `plots`, the events are `NightKilling` (a person), `ThingStolen` (an artifact), and `GoodsSmuggled`,
`RisingStirred`,
`GroupUncovered` and `GroupTried` (a town).

## Signs and rumours (schema 78, `features.omens` and `features.rumours`)

`features.omens` has `from`, the first year a sign could be seen, and `count`. It is absent when there were none, as
in every
world without a written ending. The signs are events, `OmenSeen` and
`OmenRemembered`.

`features.rumours.all[]` has the shape of an event told by the realm that is its `subject`: `kind`, `object`,
`location`, `extra` and
`data`, with a template of its own in `narration`. `about` is the id of the event it tells, and `year` when the news
came.
