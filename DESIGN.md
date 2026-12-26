# Historia Extera — Design

Historia Extera is a deterministic world-history generator and viewer.
It builds centuries of settlements, peoples, rulers, faiths, wars, trade, disasters,
and artifacts from a seed and a configuration, then exports a history that can be read
without running the simulation again. An author may also supply peoples whose history is
already written.

This is the living design: the current boundaries, contracts, and direction of the
project. The [decision log](docs/dev/decision-log.md) keeps the detailed arguments,
measurements, rejected alternatives, and milestone retrospectives.

## At a glance

| Concern | Decision |
|---|---|
| Simulation | Pure C# library with no NuGet dependencies |
| Reproducibility | Identical seed, simulation config, system order, and implementation produce identical exported history |
| Space | Expensive terrain is accessed through a budgeted, three-tier atlas |
| Time | Years remain the spine; seasons and scheduled days are used only where earned |
| History | Flat events plus persistent entities and sampled series |
| Options | Extra mechanics are off by default; a world without them is unchanged by their existence |
| Written peoples | An author's facts are kept true; the engine invents around them |
| Personal history | Directed bonds, bounded causal memories, wounds, quarrels, plots, undertakings, and what people saw |
| Presentation | The viewer reads exports and never drives the simulation |
| Game integration | Vintage Story is a future terrain host, not an engine dependency |

## Product boundary

The engine generates a completed history. It is not a live grand-strategy simulation
and it does not currently run alongside a Vintage Story server. Its output should make
the shape of a world legible: why a city grew, how a dynasty continued, what moved a
border, which routes carried trade and disease, and why a realm disappeared. A finished
history can be carried on to more years from its saved state, with the result a single longer
run would have given. A world with written peoples cannot, because its dates count back from
its last year.

The viewer is a separate consumer of that output. It provides maps, timelines, entity
pages, filters, and narration, but it does not own simulation rules or hidden state.

## Project structure

| Path | Responsibility |
|---|---|
| `src/HistoryEngine/` | Deterministic simulation library, multi-targeted to `net7.0;net10.0` |
| `src/HistoryEngine.Cli/` | Builds a config, runs the engine, and writes an export |
| `src/HistoryEngine.LocalServer/` | Serves the viewer's pages, worlds, and generation endpoints to the Windows app |
| `src/HistoryEngine.Windows/` | Windows app: a WebView2 window around that server and the CLI |
| `src/HistoryEngine.Tests/`, `src/HistoryEngine.LocalServer.Tests/` | Determinism, model, terrain-discipline, and serialization tests; the local server's own |
| `viewer/` | Astro shell with a React client for browsing exported worlds; `viewer/dev/` holds its development endpoints and planet tools |
| `macos/` | SwiftUI app that runs the viewer's development server |
| `docs/` | User and developer documentation |

`HistoryEngine` has no third-party runtime dependency. Keeping the eventual mod-facing
assembly on the BCL avoids dependency conflicts with Vintage Story and other mods.
The `net7.0` target protects the game-integration boundary recorded when it was chosen;
`net10.0` is used by the CLI, the local server, and the test suites; the Windows app targets
`net10.0-windows`. The game target must be rechecked when Phase 3 begins and is not evidence of
compatibility with a current Vintage Story release.

## Core contracts

### Determinism

The contract is:

> Identical seed + simulation-affecting config + system order + implementation = identical
> history, byte for byte.

That contract is enforced by a few non-negotiable rules:

- Randomness comes from forked `Pcg32` streams. A system or episode gets a stable
  substream based on its purpose and subject, never on unrelated draw position.
- Simulation iteration is ordered. Use `DetMap`, `EntityTable`, or an explicitly
  sorted sequence; do not depend on `Dictionary` or `HashSet` enumeration.
- Strings use ordinal comparison and `Hash.OfString`; process-randomized hashes and
  culture-sensitive ordering must not reach a decision path.
- Transcendental functions do not reach decision paths. `DetMath` supplies stable
  approximations where the model needs them.
- The tick loop is sequential. If concurrency ever becomes necessary, work must be
  collected and applied in a fixed order.
- System order and cadence are exported as part of the run identity.
- Every simulation-affecting config field participates in `ConfigHash`. An option added later
  enters it only when it is on, so earlier worlds keep their identity.

The fingerprint deliberately describes the history rather than release metadata.
Schema and narration version changes do not move it by themselves; new exported facts
or changed behavior do.

### Terrain

Systems never talk to a terrain backend. They read `TerrainAtlas`, which owns caching,
interpolation, refinement, and the sample budget. `ITerrainSampler` remains a small,
dumb point-query interface with an honest `TerrainCapabilities` declaration.

The atlas buys spatial resolution in three tiers:

1. `SampleCoarse` reads a primed lattice for ordinary regional questions.
2. `Refine` and `RefinedPoints` pay for a bounded grid around a real decision.
3. `SampleExact` memoizes permanent coordinates such as settlements and battlefields.

Hydrology is derived once from elevation on its own finer grid. Rivers therefore have
the same meaning across terrain backends and do not require a river-aware source. A source that
has its own rivers may supply their lines, which then set the flow on that grid.
Simulation sampling must scale with decisions, not simulated years.

| Phase | Terrain source | State |
|---|---|---|
| 1 | Procedural value noise | CLI default and quick generation |
| 2 | PGM rasters plus JSON manifest, with optional ore, lakes, river lines, and east/west wrap | World Orogen in the app by default, also tested with WorldEngine |
| 3 | Vintage Story world generation | Designed for, not implemented |

Raster content, not its file path, contributes to terrain provenance and the config
hash. Only height is required; absent climate fields are modeled and are not falsely
declared as measured capabilities.

The Phase 2 trial (`docs/dev/terrain-trial.md`) ran an external generator through this
route and found the datum, the capability declaration, the provenance digest and the
sample budget all held on foreign data. It also found hydrology deriving flow over
undrained pits, which cost band-limited noise nothing and cost real eroded terrain most of
its drainage. Flow is now taken from a depression-filled surface, so every land cell
drains to the sea; the real elevation is untouched and only the flow graph reads the
spill surface.

### Time

Time follows the same rule as terrain: buy resolution only where a decision needs it.

- The **year** is the unit of growth, harvest, aging, and slow accumulators.
- The **season** is a standing cadence for systems with a real seasonal rhythm.
- The **day** is a stamp or a scheduled due date. The engine never loops over days.

`Stamp` keeps year and day directly addressable. `Calendar` defines the length of a
year and its seasons. `Docket` holds scheduled work in a deterministic total order and
dispatches due entries to their declared owners. Cost therefore scales with active
episodes, not with calendar length.

Most systems remain annual, `unrest`, `travel` and `cultural-drift` among them. `expansion`,
`war`, and `artifacts` are seasonal, and `hardship` runs once in the closing season, when the
whole year is known. Artifact creation and exchange
still happen only in the opening season; the later ticks settle estates after deaths resolved
from the docket, including a death in the final winter. `plague` still performs its annual
ignition work and also handles scheduled outbreak steps and arrivals, while `war` schedules a
siege's decision instead of resolving an investment on the campaign day that began it.

### Entities and ownership

Every entity has a typed `EntityId`. Dense entity tables provide stable storage and
iteration. Relationships use ids rather than object references so state can be exported,
replayed, and tested without rebuilding an object graph.

Ownership is explicit and historical facts are not silently rewritten:

- Settlements retain founding, promotion, decline, abandonment, site character, and
  specialization.
- Civilizations own regions at a point in time; territorial history is reconstructed
  from recorded transfers rather than final ownership.
- Figures belong to houses, can hold offices, follow faiths, marry, inherit, and die
  from ordinary or exceptional causes. Their bonds, formative memories, wounds, and
  undertakings persist as explicit state rather than being inferred from prose.
- Trade routes and holy sites persist after closure or abandonment so the past remains
  visible.
- Wars, battles, artifacts, tomes, outbreaks, and offices are records with provenance,
  not strings embedded in narration. So are crafts held by towns, and houses of letters.

### Events and export

`HistoryEvent` is a flat fact record: kind, stamp, subject, optional object and location,
plus a small deterministic data map. Narration templates turn those facts into prose.
The facts remain filterable and replayable even when wording changes.

A template may name an entity the event is merely indexed under, by kind — the shrine a
pilgrimage was made to, the faith a priest travelled to preach among. The slot is absent when
the event carries nothing of that kind, so one template can hold several mutually exclusive
clauses and stay grammatical whichever one survives.

The chronicle is ordered by `(year, day)` and resolves same-step ties deterministically.
The export contains persistent entities, the event log, selected time series, terrain
presentation data, and the seed/config/system provenance needed to identify the run.

Territory is replayed from events instead of storing one map per year. The same rule
applies wherever a past answer can be derived cheaply from the chronicle: preserve the
transition, not hundreds of redundant snapshots.

### Knowledge

Knowledge is what people in the world said, what they could do, and what they believed. It is
kept apart from what the world *is*: cosmology, terrain and the event record are the truth, and
knowledge is the claim about it, owned by the people who held it. `SkyClaims` was built against
these rules before there was a section to put them in, and generalising it must not soften them.

- **The world settles it, and nothing else does.** A claim is adjudicated only where the world
  already contains the answer — an orbit, a length of year, a distance, a harvest. No roll decides
  it, no heuristic grades it, and the claimant's rank, learning and piety buy them nothing. Where
  the world holds no answer, the engine records that the claim is not settleable and stops. It does
  not encode a modern answer as hidden truth and score civilizations against it.
- **A verdict is not a belief.** `Refuted` states a claim's relationship to measurable reality at a
  named year. It says nothing about whether anyone stopped holding it. A refuted claim may keep its
  copies, its teachers and its patrons for centuries. Adoption, patronage and opposition are
  separate exported facts and are never derived from a verdict.
- **Knowledge moves only where the chronicle can say how it moved.** A copy travelled, a scholar
  travelled, a teacher had a student, a town changed hands, craftspeople migrated, a faith
  established itself. Claims have no diffusion rate and no abstract contact term: two realms trading
  is not by itself a reason for either to know what the other says. A learned craft travels with a
  recorded craftsperson, follows an open trade route at a small yearly chance, or in a few trades
  arises in a town with the right ground. The second case names the town it came from, because the
  journeyman who carried it is in the population and not in the record.
- **Knowledge disappears only where the chronicle can say what happened to its carriers.** The last
  copy burned, the workshop's town was abandoned, the lineage ended. Loss is derived from the
  survival of carriers rather than rolled.

Three records share that machinery without being flattened into one:

| Record | What it is | What settles it |
|---|---|---|
| Claim | what somebody said about the world, with the evidence they held | a fact the world already contains |
| Practice | a learned craft held by a settlement, with where it came from and how it was lost | whether the thing can be made — state, not a proposition |
| Doctrine | a held position about why | nothing; it is never graded |

They share provenance, carriers, and transitions, and nothing else. A town's goldsmithing is
not a malformed claim, and a doctrine has no use for a verdict.

Historiography is knowledge on the same terms and needs no second truth model. `TomeContents`
freezes its sections at the year they were written and a continuation adds rather than rewrites, so
what a surviving text says happened is already a separate record from what happened.

Export follows the territory rule: acquisition and loss are preserved as transitions, not as a
snapshot of who knew what per year. Every transition of a claim names the carrier that explains it,
so a reader can walk a holding backwards to the text that carried it and the person who first said
it.

`ClaimTransmission` is where the movement rules are enforced, and it draws on no random stream at
all: a claim travels because a copy the circulation model already decided to make arrived somewhere,
and stops being held when the carriers holding it up — a living claimant, a surviving book — are
gone from that realm. A test asserts the absence of randomness in that file, because a diffusion
rate is the cheap thing to reach for and would put a claim in a realm nothing carried it to.

Arrival is not adoption, and the two are separate facts. Holding says a realm has a reading;
standing says what the realm makes of it — received, taught, disputed, set aside — and a realm may
hold for centuries a reading it argues with or shelves. `ClaimStandings` decides it from what
already decides these things, the realm's effective learning against its piety and its state
faith's zealotry, with the friction a faith that already explains the lights puts in the way of a
foreign account of them. It never reads a verdict, and a test asserts the word does not occur in
that file: a refuted reading that keeps its teachers is the case this record exists for, and two
realms teaching incompatible accounts of one comet is a state the model must be able to reach.

Holding is recomputed each year from carriers that exist rather than accumulated, so no realm can
hold a reading after the last thing carrying it is gone. The works that carry one are the kinds a
realm's register is kept in — an account of the heavens, annals, a realm chronicle — and a
continuation of one enters what the realm holds at the year it is added, which is how a reading
outlives the person who made it.

## Simulation pipeline

[How the simulation works](docs/simulation/index.md) describes each system for a reader: what it
decides from, what it changes, and which options alter it. This section keeps the boundaries and
the reasons. The system order is part of the run identity:

1. `crown`
2. `population`
3. `plague`
4. `disaster`
5. `settlement-lifecycle`
6. `specialization`
7. `expansion`
8. `religion`
9. `diplomacy`
10. `war`
11. `unrest`
12. `trade-routes`
13. `cultural-drift`
14. `travel`
15. `hardship`
16. `figure-incidents`
17. `figure-lifecycle`
18. `succession`
19. `houses`
20. `offices`
21. `ranks`
22. `grades`
23. `artifacts`

The order is causal, not merely organizational. Mortality precedes succession; succession
precedes household and office decisions; `ranks` follows `offices`, because a marshal's seat is
the top rung of his realm's army and the establishment has to be counted against a court that has
already made its appointment. Craft grades are set before artifacts credit a masterwork. Diplomacy reads the frontier and faiths already
established that step; trade responds to the peace or war that survives campaigning.
`unrest` sits between `war` and `trade-routes` so a year's grievance is felt the year it
is earned and the brigandage it raises suppresses that year's trade; `travel` follows
`trade-routes` so a merchant walks a corridor that is actually open. `cultural-drift` runs
after diplomacy, war, trade and religion because it moves a people's baseline against the
relations, wars and faiths the year has just settled — it is `crown`'s counterpart at the
other end of the year, writing the baseline that next year's `crown` reads first. Changing
the order is a behavior change and must be reviewed as one.

### Optional features

`WorldFeatures` holds mechanics a world has only when asked (`--with`). They come in two kinds. Some
change the history: worn land, emptying mines, slow climates, herds, markets, vassals, techniques,
heresies, town fires, and hidden groups that act. Each of these adds its own system at a fixed place
in the order above. The others only read the finished history and tell more about it: omens, ruins,
rumours, legends, secrets, customs, nature, travel, papers, and what the wild takes back. They add
no system and cannot change what happened.

With a feature off, no system runs, no state is kept, and neither the config hash nor the export
mentions it. Three options stand apart, on the same terms: real ways price journeys and marches by
the ground they cross, a simulated prehistory can supply the founding peoples, and early centuries
follow the people that a pack's `origins` left on the land outside the first realms.

### Written peoples

A pack can give peoples with a name, values, a homeland, a faith, and a dated history. Before a
year's systems run, the engine applies the facts of that year; it protects what the history names
and refuses what the author said never happened. Everything the text leaves open is simulated. After
the run each fact gets a verdict, and the CLI does not write a world that contradicts one.

A fact is true, while a scheduled instruction is a wish: a scheduled war may find no moment to
begin, and who wins it is simulated. Every person, place, and event of such a world says whether it
was written, scheduled, or generated. Features that make things up leave written peoples alone
unless a second switch allows it.

### Population and settlements

Carrying capacity combines the settlement's site, its contested hinterland, live trade, the crafts
its living depends on, harvest, culture, political distance, capital status, and fortification. Good
soil alone does not make a city: large settlements need connection or administration. Decline and
abandonment are real outcomes, and founding records both the ground chosen and the need that sent a
party there.

Site selection uses measurements that vary at the scale of the choice: slope, water
distance, shelter, confluences, estuaries, passes, and the reason for founding. A term
that cannot distinguish candidates or makes siting worse is removed rather than kept
for flavor.

### Politics and people

Cultures provide a people's founding values, and each realm carries its own baseline that
drifts from them over the centuries: contact and trade pull a people toward its neighbors,
war leaves it warlike, its faith pulls its piety, and an anchor back to the founding culture
keeps convergence from becoming one culture. A ruler's disposition then bends that drifted
baseline within bounded latitude, while realm fortunes carry the recent consequences of war,
calamity, triumph, and grievance. Systems read one settled answer for the current step. The
founding culture itself is never rewritten — it is the seed and the identity, not the state.

Succession follows explicit laws and family relationships. Offices elevate existing
figures from the simulated population instead of inventing disconnected names. Notable
households give those figures family continuity without attempting to simulate every
person in the world.

Below the marshal's seat, each realm's army is a ladder of five ranks named in its own
vocabulary — one people's captain is another's taxiarch — and a soldier climbs it on years served
and renown earned at battles. The ladder has an establishment rather than a queue: a realm keeps
one commander, a captain per four recorded soldiers and a file leader per two, so a promotion needs
somebody else's death or elevation, and where several soldiers are due for one place it goes to the
one the field has noticed. Renown gates the upper rungs outright rather than merely hurrying them,
because a ladder opened by waiting alone is a function of who lived longest. A sitting marshal
stands in the realm's one commander's place and in none of the places below it, so the top rung is
mostly an office and a soldier's own career tops out at a captaincy. Rank is read back by the rest
of the engine — a realm's ranking officer commands campaigns its ruler stays home from, an officer
reaches more fields than a recruit, a commander is worth more on one, and a court weighs rank
alongside renown when it names a marshal.

### Causal lives

The chronicle is the complete record of what happened; a life story is the smaller set of
consequences a person still carries and acts on. The engine records a bounded sample of people,
not every inhabitant, and it does not manufacture drama merely to fill a page. A child who died
young may have a short life. An adult who crossed a realm, lost family, held office, fought, or
plotted should have a readable causal thread rather than a bag of unrelated event labels.

That thread is built from these forms of state:

- **Bonds** are directed relationships between two recorded figures. Structural roles such as
  parent/child, guardian/ward, patron/client, and mentor/apprentice are reciprocal, while affection,
  trust, obligation, fear, and grievance may differ on each side. A bond retains both the event
  facts that began it and the latest material event that changed it, and keeps how it stood in each
  earlier year that changed it, for readers and never for decisions; “rival” without a dispute,
  person, or place is not sufficient provenance.
- **Salient memories** are at most twelve causal experiences: bereavement, injury, triumph,
  defeat, humiliation, gratitude, mentorship, rivalry, ambition, betrayal, marriage,
  parenthood, friendship, courtship, heartbreak, journeys, conspiracy, wonder, a childhood siege,
  and a hardship lived through.
  Every memory names the event kind and at least one
  concrete person, place, battle, route, or other entity. Repetition reinforces it; deterministic
  fading and eviction keep the set small enough to mean “what still shapes this person,” not a
  second copy of the chronicle.
- **Feelings** are a present reading of active memories, interpreted through disposition. Grief,
  fear, anger, pride, and loyalty are derived without another random roll and are not permanent
  personality labels. The same defeat may harden an aggressive figure and frighten a cautious
  one. When the memories fade, the feeling fades with them.
- **Battle consequences and undertakings** carry consequences across years. Every named battle
  participant receives one role-sensitive bodily fate from a fork keyed by battle and figure:
  returned unharmed, wounded, or killed. Wounds remember their battle, recovery, and any permanent
  cost; trauma and desertion reduce later service; battle-earned renown can decide a later command
  or marshal's appointment and retains the battle that earned it. An undertaking records an
  objective, sponsor, concrete motive, target, deadline, participants, progress, event-sized steps,
  and a succeeded, failed, abandoned, or active end.

Ordinary events feed that state. Birth and marriage establish kinship; coming of age may establish
mentorship; appointment creates patronage and dismissal may turn gratitude into humiliation or
rivalry. A battle can leave comradeship, rivalry between commanders, pride or defeat, and a wound
that temporarily prevents travel or fighting. A death is indexed on immediate family so the
bereavement memory and its causal obituary appear on the same survivor's page.

Childhood remains event-sized rather than annual. When a recorded child loses the last available
parent, one reachable adult becomes guardian: kin first, then a relationship to the parent or a
real office or faith institution. The shared duty ends at majority or either person's death and its
guardian/ward bond remains as history. At majority a sparse mentor may pull the first-career weights
toward arms, faith, trade/craft, or letters/office without deciding the draw. A siege endured as a
minor becomes a salient memory that changes later martial risk according to disposition. Adults
raised into the record receive only facts known at their introduction — origin settlement,
institution, broad career family, and any actual sponsor — never invented earlier events.

Where somebody lives is a history, not a field. Residence was assigned in six places that each
knew why and none of which wrote it down, and the export carried only the final value — so a life
page could show a trade taken at one town, a marriage at a second and a siege endured at a third
with nothing to join them up. Every move now goes through one helper, which records the year and
the cause and takes the household with it. Removals stay off the spine: the office grant, the
recall and the accession are each already there and each already say where the person went.

A journey may also end in staying. A few in a hundred trade ventures, missionary circuits and
pilgrimages can end with the traveller not coming home, because the business was at the far end or
the shrine needed a keeper; a sailor stays more rarely. A journeyman looking for work stays in one
or two cases in ten, since finding a shop is what the journey is for. **Membership follows
residence**, because it must: a figure whose recorded address is not held by their own realm is
resolved back to their realm's capital, so settling somebody abroad without moving their membership
records a move the engine then declines to honour. That is why the guards are wide — nobody stays
who holds an office, sits a throne, acts as regent, belongs to the ruling house, or is married,
since for all of them membership is load-bearing. A visit never ends in staying; a guest goes home.

A journey has a dated return as well as a year of departure. Its duration consumes the length of the
roads that actually existed when the traveller set out, and the straight-line distance where no road
had been built, or with real ways the way the ground offers; river and coastal travel are faster,
and paving never makes the same way slower. The conversion is explicit configuration — twelve world
units per ordinary overland day — because world units carry no hidden real-world scale. A journey
whose return falls in the next year really is away at the boundary: hardship and siege exposure ask
the same dated-presence question, and the travel pass does not start another journey before the
first has ended.

**Presence that the engine asserted is now presence it records.** Two paths used to relocate people
silently, by falling back to the realm's capital rather than by moving them: a town changing hands
without its sitting ruler, and a town being abandoned under the people the chronicle follows. Both
now write the move. A cession is still not a move for the people who change realm with their town —
they did not go anywhere, the border did — but every permanent transfer, including a treaty
cession, carries their realm membership and the two population ledgers with it.

A town's bad year reaches the people standing in it. Famine, plague, sack and disaster were facts
about settlements that the residents were never told: a scribe could be resident through four
recorded plague years and carry nothing from any of them. Each episode is now resolved against its
living residents — from the share of the town it actually cost, so a bad year and a catastrophic one
cannot produce the same thing — and leaves a wound, a memory, or nothing at all, which is the
commonest outcome and still drawn from its own fork. **It adds no second way to die.** Plague, sack
and disaster already killed recorded people through their own paths and still do; famine is the one
bad year that could reach nobody, so it is the only one this pass may kill through. Consequences are
resolved after the year's journeys are known, because someone recorded as travelling that year was
not there.

Journeys are steps within undertakings, not isolated annual errands. Trade ventures, pilgrimages,
missionary circuits, and embassies begin with a stated objective and may require several trips.
A martial undertaking can likewise begin in a concrete defeat and end only in a later battle
against the same opponent, through revenge, another defeat, loss of the office that enabled it,
death, or its deadline. Only one undertaking may be current at once, and a cooldown prevents a
terminal arc from immediately becoming a queue of replacement goals. Steps must be chronological, unique, and linked to real entities. Death, an
invalid destination, exposure, success, failure, or loss of office closes the arc explicitly.

Works are undertakings too, and they stay at home. A recorded master may be asked for an object by
somebody with a reason the chronicle holds (a crown, a battle, an office, a marriage), and a scribe
may spend years on the life of somebody they had a tie to, or on a treasure their realm lost.
Somebody with a trade may write the book that teaches it. The work takes years, holds its place in
the town's treasury or library meanwhile, and ends with its maker, its town or its sponsor unless
the sponsor's heir keeps the order. A journeyman the company has accepted makes a masterpiece before
he is admitted, and no object is recorded for it.

A lost thing was destroyed, left behind or carried off, and only what was left behind can return.
Somebody with a recorded tie to it (a descendant of an owner, a friend of one, a cleric of a relic's
faith, a scribe who has read of it) may spend up to twelve years after it. They know only what their
tie proves: they ask, read and travel until the trail reaches the last town that kept it, then
search there once. Each step names the place it points on to, and the next seeker starts from the
furthest one. A first search of a place finds the thing one time in five, and each one recorded
there raises the chance of the next. Very rarely, the people of a town come on what lies under it
with nobody looking. An object returns as the same object, with the gap in its provenance.

A town that has gathered books may be given a house for them: a monastery library, a library, and at the
greatest a university. Somebody with standing there founds it over several years of peace, and an heir to
their place may carry it on. A house lets its town keep more works (12 without one, then 20, 30 and 40),
draws copies to it, and, a monastery's apart, teaches people to read. It also puts every work at one risk.
A sack or a fire takes the house or leaves it whole; when it takes it, a share of the works drawn evenly
from none to all is saved. One event names what was lost.

Scribes have a ladder of their own: copyist, secretary, then a post in such a house as its keeper, a master or its
rector. The first two are years served and change nothing else. A post is one of a few places, and it can be lost:
it ends with the house, or when its holder moves away or leaves letters, and they are a secretary again. A book
written by somebody with a post is copied slightly more often.

- **Quarrels** are personal disputes between two named people, from a wrong the chronicle already
  recorded to how it ended. Five causes can start one — an office revoked, a succession lost, a
  relative murdered, an accusation laid, a post given to somebody standing beside them — and
  nothing else can; two people sharing a realm is not a cause. Four of the five are vertical, and
  the fifth exists because they are: a crown and the man it dismissed, an heir and the claimant he
  beat, a court and the hand it named all need a difference in power, so two people of the same
  standing had nothing they could fall out over — and a friendship, which is horizontal by
  construction, had almost nothing it could be betrayed over. A passing-over is claimed only by
  the two people the appointment itself already identified, the candidate the court's own measure
  ranked next and the heir of the family that held the seat, because mere eligibility is not a
  claim; and most people take it, because posts are filled every year. Who it went to is part of
  the injury, so being passed over in favor of somebody you trusted lands harder than losing to a
  stranger. A quarrel climbs a ladder of public visibility one rung at a time, from a grudge held to
  an insult given, a charge laid, and satisfaction demanded, and it may end at any rung in
  reconciliation, a judgement imposed by someone with standing, a meeting that draws blood, a
  death, or nothing at all when death or distance takes one of the parties first. Both people hold
  the same record and each page reads it from their own side.

Rank decides what a quarrel can become. A subject with a grievance against their own reigning
ruler cannot demand satisfaction of them, so that anger either cools, is judged, or goes where such
things historically went, which is a conspiracy. Duels and battles share one wound model: severity,
recovery, and the permanent tail are the same rule whether the blow was struck on a field or on a
morning appointed for it, and a duel death goes through the ordinary central death path so
succession, offices, and bereavement all follow from it.

- **Friendships** are the affiliative half of the same record, and they are what the bond table was
  missing. Every durable tie the engine could write was a fact of birth, a fact of office, or
  hostility: `BondKind.Friend` was declared with the rest and had no write site anywhere, so an
  ordinary peacetime life had nothing in it that anybody chose. Contact is a precondition rather
  than a roll — two people become eligible by sharing a town in the year in question, and sharing a
  realm is not contact — and what makes a pair likely is what the record already holds about them: a
  warm bond of office or comradeship, a career in common, an experience both of them remember, a
  distance in age, a distance in rank. The ladder is what has actually been risked: known to each
  other, a good turn done, a confidence given, and a tie both would name. No rung is skipped and at
  most one is walked in a year, so a friendship carries the years it took. Reaching the top does not
  close it; a friendship stands, may become a courtship if the two could marry, is reinforced while
  they remain in the same town, and cools if they do not — which is the first thing to ask residence
  history a question it alone could answer. A friend restrains a quarrel, and a friend of a ruler
  has the access to kill them and the least of the motive.

  **A betrayal needs something to betray.** It is reachable only from the two upper rungs and only
  where the world already wrote a reason: a grievance recorded against the friend, an open quarrel
  between them, or a plot the betrayer is running against the friend's life. Where no such pull
  exists nobody turns at any odds. **A marriage is the other tie somebody can be inside**, and it
  goes through the same gate rather than a second one — a spouse holds the most trust and the most
  access anybody in this model has, and a consort who joined a plot against their crowned husband
  used to leave the marriage recording nothing about it. A spouse gets no discount for being a
  spouse; what makes a marriage harder to turn on is that its bond carries more obligation, which
  is a fact about the bond and reads the same either way. It does not end the marriage, because
  there is no divorce here: the two remain married and one of them now holds an enmity. Since a
  marriage has no record of its own to close, the thing that stops it happening twice is a durable
  mark on the bond — the one fact about a betrayal that has to outlive a memory list twelve long
  that fades. It is also the second way into a betrayal memory and the first
  that does not require having joined a plot — until now the only person who could be betrayed was
  a conspirator informed on by their own accomplice. What a betrayal leaves is enmity, and what
  enmity becomes is already answered by quarrels and conspiracies; nothing here kills anybody, and
  the friendship is not erased, for the same reason a reconciliation does not erase the rivalry.

- **Observations** are what a named person wrote down about the sky. The comets receive generated
  orbital elements and Keplerian periods at world creation, so their returns are a schedule the simulation knows before anybody is
  born; a bright comet earns a line at any period, a faint one only if it is rare enough that most
  who see it are seeing it once. Whether a realm records a return depends on having somebody who
  keeps records, on its learning, and on whether it was at war that year — so an apparition can pass
  unwritten. The interval an observer derives is what their own realm's register held, not the truth,
  which is why a realm that missed a return counts double and gets a clean multiple of the real
  period. That mistake is the point: it is what a later prediction can be wrong about.

- **Claims** are what somebody said an observation meant. A mythic reading explains and does not
  predict, drawn from the faith's own character; a measured one states the interval its claimant
  derived and names the year it implies. Which register a person reaches for comes from their
  learning against their piety and their faith's temper, and neither is written as the foolish one.
  A measured claim is settled by the orbit and by nothing else — not the claimant's rank, not their
  realm's learning. A period that is too long is refuted not by a missed appointment but by the
  return it says cannot happen, which is how a period is really falsified; and because the intervals
  people derive are honest multiples of the truth, that is the mechanism doing the work. A claimant
  is often long dead when the sky answers, which is left as it is because it is the more interesting
  outcome and it is what happened to Halley.

- **Conspiracies** are persistent plots against a reigning ruler, and they are the test that all of
  this state matters. A plot names an objective — the ruler's death, or the ruler unseated — a
  leader, a target, and a cause the world already wrote: a succession lost, an office taken, a
  murdered relative, or a quarrel rank forbade its holder to answer. Nothing starts one because a
  realm passed an annual chance. Recruitment is tested against something real — an obligation to
  the leader, trust in the leader, the recruit's own grievance against the target, or a claim of
  their own — and where no such tie exists nobody joins; there is no fallback that picks a courtier
  because one was wanted. A household member's access may also be used without their knowing what
  it was for, which is recorded but is not belief and leaves nothing on their page. Years pass in
  gathering people, then in finding a way to the target; secrecy is spent by every member and every
  year, suspicion accrues against a watching court, and a plot may be abandoned, exposed, betrayed
  from within, attempted and missed, or reach its objective.

The engine keeps a plot's whole truth; the chronicle keeps only what got out. A secret plot writes
nothing to the timeline, so one that was abandoned leaves no event anywhere and a reader of that
year sees what a contemporary saw. The year the world learned of it is recorded, along with whether
each act was known when it happened, and the viewer separates the two rather than leaking a secret
into the year it was kept. Endings reuse what exists: a murder goes through the central death path
with its named suspect, family blood debt and bereavement quarrels; a deposition vacates the throne
exactly as a rising does and leaves the ordinary succession to fill it, with the deposed ruler
disgraced rather than dead and reachable by the same court that settles accounts with any other
fallen office-holder.

### Travel

A recorded adult may leave home as one step in a larger undertaking: a merchant along an open route,
a priest to preach or to fetch copies, a pilgrim to a shrine of their own faith, a courtier as a
guest of an ally, a seeker after something lost. Others travel for their work: a journeyman to find
a shop, a sailor on a voyage, a master mason to a building that wants him, a soldier to a battle.
The chronicle names the thing the trip was for — the shrine, the monastery, the faith, the host
realm — and not merely the category of it. Trade is the exception, because for a merchant the
destination already is the reason. Residence does not move unless the journey ends in staying — a
journey is a trip, and a merchant who vanished from his town every year he used a route would be
missed by the disasters that reach a residence for no reason the chronicle could defend.

A journey can go wrong, rarely. The hazard depends on the kind of journey, rises with the
lawlessness of the worse of its two ends, the distance, and a war at the far end, and falls on a
road. Most mishaps are a robbery the traveller survives, which may still cost them something they
owned; the rest are a death away from home, recorded with the place it happened and the cause. This
is the one thing that makes brigandage cost a person rather than a ledger, and it is how an artifact
can be lost without an army arriving.

### Connection and conflict

Diplomacy is based on reach, contact, memory, faith, kinship, and recent events rather than a static
border table. War records declarations, campaigns, battles, sackings, territorial settlements, and
conclusions. A siege has a dated end of its own.

Trade routes are persistent economic topology. Routes can open, decline, close, and
later be replaced. Trade, tome circulation, carrying capacity, and plague movement
consume the same network.

A minority of that topology has physical geometry. A land route whose *sustained* traffic crosses a
threshold has a road cut for it: a least-cost path over the height, drainage and pass grids the
atlas already holds, computed once when the road is built or upgraded and stored on the route the
way a settlement's coordinate is. The route keeps its identity throughout — a road is a fact about
how a relationship is served, not a relationship of its own — and outlives the commerce that paid
for it. Coastal routes are sailed and carry no road. With real ways, a route also has the way its
travellers take, by land, along the coast, or across open water once a port has kept shipwrights
long enough. Sheltered harbours and shipwright knowledge shape which realms can sustain coastal
routes.

Travel reads a road for safety and duration. A cut track takes less of a journey's hazard than open
country and an engineered road less again, and then the ratio of the road's length to the straight
distance gives some of that back, because a way forced the long way round is a measurement of how
hard the country between the towns is. That is the condition the geometry had to meet before
anything consumed it — it tells the model something the route's traffic cannot, since traffic says
how much is carried and nothing about how far round the carrying has to go. The recorded people who
march to a battle read it too: the days from home weigh whether a soldier is called, and date the
march. Capacity still does not read a road, and should not: the traffic that paid for it is already
in the number.

## Viewer boundary

The viewer reads a world export and derives presentation state client-side. It replays
territory and settlement existence for a selected year, then layers maps, timelines,
filters, summaries, and entity histories over the same facts. The overview titles the
history by the world's own designation and keeps its seed and recorded provenance close at
hand, so exports remain recognisable and comparable.

The map shows the same world as a flat map, a globe, or a 3D landscape with its towns. Its finer
coasts, hills, and town plans are drawn from the exported facts and never read back into the
history. Coats of arms, town plans, and routes across several roads are also the viewer's own. The
interface and the narration are in English and French.

The development server and the packaged macOS and Windows apps invoke the CLI to generate worlds.
The macOS app runs the development server; the Windows app answers the same endpoints from C#, so a
change to one side belongs on the other. A static deployment remains a reader of exported histories.

A figure page combines a life arc, biography, structured episodes, and a chronicle.
It shows current or last position and place, grounded upbringing, important
relationships, formative memories and wounds, open undertakings or conflicts, and a deterministic
selection of completed causal episodes. Every selected episode retains the exported entity links,
years, and source-event ids that support it; the viewer does not invent motives, emotions, or
chronology. Repeated routine returns along the same journey are one line, while a waylay or loss is
always separate. A year control hides later relationship mutations, memories, outcomes, plot
revelations, and other facts that have no historical snapshot. The complete filtered chronicle
remains available beside the biography on wide layouts and below it on narrow layouts.
The overview can feature a documented disaster with links to its location, an affected person,
and the underlying record. These links open the life, the map and the timeline in the disaster’s year.

## Roadmap

| Milestone | Deliverable | State |
|---|---|---|
| M0–M9 | Engine foundation through raster terrain and viewer depth | Done |
| M10 | Site selection driven by meaningful ground | Done |
| M11 | Offices, appointments, governors, and founding parties | Done |
| M12 | Ruler dispositions and realm fortunes | Done |
| M13 | Seasons, dated events, and scheduled episodes | Done |
| M14 | Notable households and office succession | Done |
| M15 | Grievance made to bite: brigandage, revolt, secession, and usurpation | Done |
| M16 | Lives the chronicle follows: occupations, journeys, and campaign memory | Done |
| M17 | The seed's cosmology (host galaxy and local system), and tomes that draw on it | Done |
| M18 | Cultural drift: a people that changes over the centuries | Done |
| M19 | The road has a cost: journeys that can be robbed, drowned, or fatal, and say what they were for | Done |
| M20 | Lives the record reaches: upbringing, causal biographies, and a town's hardship on its people | Done |
| M21 | A life has an address history, so a page can tell a move from a trip | Done |
| M22 | A journey can end in staying, so a life can leave home for a reason the chronicle recorded | Done |
| M23 | Journey time consumes the road that was built and records a dated return | Done |
| M24 | Each realm's army is a ladder its soldiers climb on service and renown | Done |
| M25 | The affiliative half of the social graph: friendships that begin in a shared town, and the betrayals they make possible | Done |
| M26 | A wrong between equals: the post that went to somebody standing beside them | Done |
| M27 | A marriage can be turned on too, by the gate a friendship goes through | Done |
| M28 | Knowledge: claims travel with people and books, and realms can lose or dispute them | Implemented for sky claims |
| Craft economy | Craft requirements, instruction, grades, learned trades, and goods | Implemented |
| Works and letters | Commissioned works, written lives, manuals, searches for lost things, libraries, and universities | Implemented |
| Written peoples | Authored peoples, locked history, schedule, adoption, and a prehistory they grow out of | Implemented in 0.13.0 |
| Optional features | Mechanics and tellings that a world has only when asked, real ways, and early centuries | Implemented in 0.13.0 |
| 3D world map | The relief, its towns, and the globe over one planet for every era | Implemented in 0.13.0 |
| Windows app | A self-contained window, with the viewer's endpoints in C# | Implemented in 0.13.0 |

M13 landed in independently reviewable stages: the clock and dated record first, seasonal
war and expansion next, then plague travel and outbreak clocks, and finally sieges as
scheduled episodes. The engine now has no declared docket kind without a consumer.

Courtship is part of household formation. Marriage selection can prefer an existing lover,
and the record distinguishes marriages formed through courtship from other matches.

Beyond the numbered milestones:

- Build the Quarry and Harbour founding needs. Realms found for land, ore, and a frontier post only.
  The frontier post is the pattern to copy and the warning to read: its region search works and both
  of its siting terms were cut on measurement.
- Re-sweep site selection's river and coast premiums. They were calibrated in M10 against a river
  network that was substantially artefact — before depression filling, 42% of land sat within 128
  units of a "river" and now 28% does — so the weights were set against a scarcity that did not
  exist.
- Widen the terrain manifest where it still cannot describe somebody else's map: an ocean mask
  distinct from lakes, for dry land below sea level. River lines, ore, and an east/west topology
  checked against the seam are in.
- Let the host itself consume road geometry. The marches of recorded soldiers and commanders already
  do; a campaign's timing and strength do not. The same condition applies: it must read something
  the route's traffic does not already say.
- Give memories event-specific readable summaries, and widen non-travel undertakings toward disputed
  claims, rescues, and religious disputes. Masterworks, books, and foundings are in. These should
  consume existing bonds, memories, access, and disposition rather than add disconnected flavour
  rolls.
- Build the Phase 3 Vintage Story terrain adapter and revalidate framework, calendar, hydrology
  cost, and map-raster cost against the game version actually targeted.

These are directions, not promises of order. The decision log records the detailed open
questions and the evidence behind each proposal.

## Explicit non-goals

- No daily or hourly global tick.
- No parallel mutation in the simulation loop.
- No per-day weather model. The optional slow climate changes by the year.
- No positional armies moving along paths yet.
- No claim that every logical trade route is a physical road: most are not, and a coastal one
  never is.
- No direct Vintage Story types or packages in `HistoryEngine`.
- No real-time coupling to a running game server in the current phases.
- No simulation of every household or every person.
- No requirement that every recorded figure receive a dramatic arc; honest sparse lives are valid.

## Documentation map

- [How the simulation works](docs/simulation/index.md) describes each system and its options for a
  reader.
- [Your own peoples](docs/guide/peoples.md) documents packs, written history, and schedules.
- [Architecture](docs/dev/architecture.md) describes the implemented boundaries.
- [Engine integration](docs/dev/integration.md) classifies current APIs and extension seams.
- [Cosmology and scientific scope](docs/dev/cosmology.md) distinguishes the model from physical
  astronomy.
- [Viewer internals](docs/dev/viewer.md) documents loading, replay, and native hosting.
- [Determinism](docs/dev/determinism.md) explains the reproducibility rules.
- [Testing](docs/dev/testing.md) covers the suite and golden fingerprints.
- [Configuration](docs/reference/configuration.md) records defaults and constraints.
- [Export format](docs/reference/export.md) describes the JSON boundary.
- [CLI guide](docs/guide/cli.md) documents generation and raster interchange.
- [Viewer guide](docs/guide/viewer.md) documents the history-browsing interface.
- [Decision log](docs/dev/decision-log.md) preserves full rationale, measurements, rejected designs,
  and milestone retrospectives.

## Keeping this document clean

This file answers **what the current design is**. Put operational commands in the guides,
implementation detail in code and developer docs, and long-form evidence or retrospective
material in the decision log.

When a decision changes, update the relevant statement here and add the reasoning to the
decision log. Do not append a second, contradictory version to this file. For implemented
behavior, the code and tests remain the final authority; a disagreement is documentation
drift to fix, not ambiguity to preserve.
