# Reading the Stone Age simulation

A simulated century aggregates many decisions by successive generations. A path
shows one possible corridor, and an event date identifies the century in which
the model resolved the outcome. The studies below motivate mechanisms. The
coefficients and thresholds are experimental assumptions for fictional worlds.

## Reaching a place and staying there

[Crabtree and colleagues](https://www.nature.com/articles/s41562-021-01106-8)
compared candidate travel corridors in ancient Sahul with archaeological sites.
[Bradshaw and colleagues](https://www.nature.com/articles/s41467-021-21551-3)
modelled dispersal with water access, terrain and local carrying capacity.
A pass can be worth traversing even when it offers too little food for permanent
residence. The raster cannot resolve every spring, beach or narrow ravine.

Distinguish an expedition, a first arrival and continuous occupation. In
[demographic experiments on Sahul](https://pubmed.ncbi.nlm.nih.gov/31209287/),
the timing of additional arrivals affected the risk of extinction. A small
party joining a connected network faces different risks from a population in
long isolation. Headcounts here omit age structure, family relationships and
genetic viability. Survival in one run provides no estimate of a universal
minimum founding population.

Range at sea grows with skill from 60 to 300 km a hop. The number of crews who
set out falls by a factor of e for every 120 km beyond a strait. Both figures are
assumptions. The second largely decides whether a distant continent is reached
at all, so compare several values of `trial` before reading meaning into one.

## Limits to skill

No source found gives a number of skills that a foraging group can keep up. The simulation's two to four, and
up to six with farming, are assumptions. The published abstracts support the shape. Full texts were not read.

[Ben-Oren, Kolodny and Creanza](https://doi.org/10.1098/rstb.2021.0418) modelled peoples who divide
knowledge among specialists. Small populations kept more when everyone shared the same knowledge. Large ones
gained from specialists, but lost skills more easily in a crisis.
[Collard and colleagues](https://doi.org/10.1371/journal.pone.0072628) found larger and more complex toolkits
in more populous farming and herding groups. Studies of hunter-gatherers disagree about that link.

[Koster and colleagues](https://pure.psu.edu/en/publications/the-life-history-of-human-foraging-cross-cultural-and-individual-/)
found that hunters peak in their early thirties and stay skilled for decades. Neglected skills therefore fall
to basic competence here instead of vanishing. Foragers are generalists who excel at a few things.

## Ice, herds and character

Seven degrees of cooling at a full ice age is close to common estimates for Earth. How far the ice sheets
reach was set by area: at full depth they grow from about a tenth of the land to a fifth or a quarter on planets
with polar land, roughly as Earth's did. They follow temperature, snowfall and latitude, not the flow of ice.
The dates and depths vary by planet and imitate no real record. Falling seas are not modelled. Overhunting follows logistic growth, in which
herds recover from what is left. The eight character traits are a game device, not a finding about real
societies. Every trait costs something. In 16 runs with varied starting characters,
made before the ice was strengthened, no trait shifted by more than 0.04 on average.

On planet seed 199485411, over eight trials each:

| Run | People | Regions emptied | First farming |
| --- | --- | --- | --- |
| Everything on | 220,000 | 249 | year 82,000 |
| No ice ages | 807,000 | 147 | year 44,000 |
| No depletion | 234,000 | 95 | none |
| Neither | 441,000 | 61 | year 84,000 |
| No focus limit | 896,000 | 234 | year 42,000 |

Farming dates average the first cultivation, counting a run without any as year 100,000. Ice and
depletion each empty land, and together they empty the most. The number of people on the move does not rise: about
1.02 million per run with everything on, and 1.3 million with neither. Depletion also hastens farming, because people here experiment with
plants mostly when wild food runs short.

## Food and population

[Zhu and colleagues](https://www.nature.com/articles/s41559-021-01548-3)
linked short growing seasons to greater dependence on game and lower densities
per unit of plant production. [Tallavaara and colleagues](https://pmc.ncbi.nlm.nih.gov/articles/PMC5819417/)
found that ecological diversity and disease burden also help explain variation
among foragers. Compare lean-season access to wild plants, game and fish before
explaining population differences by farming. A seasonal penalty in a century
step approximates recurring scarcity. It cannot resolve individual winters.

## Ancestry and exchange

[Migliano and colleagues](https://pmc.ncbi.nlm.nih.gov/articles/PMC7048420/)
measured contacts among Agta camps and simulated the recombination of knowledge
over those networks. Visits can bring skills to a community without moving a
whole camp. Read a lineage branch as the emergence of a distinct tradition.
Follow contact links separately to understand shared skills. These identities
give no direct estimate of language groups, genetic populations or ethnicities.

Three rules divide traditions besides weak contact, and all are assumptions: distance from the homeland,
unlike ways of life between neighbours, and time. Customs are drawn from what the land and the skills allow,
then mostly inherited. The likeness of two languages uses the old rule of thumb that a language keeps 86% of its
basic words in a thousand years. Linguists dispute that such a rate is constant, so read the three
grades as a story and not as a measure.

Gatherings are an assumption too. Bands that live near each other are taken to come together for a season where food or
borders make it worthwhile, and to visit each other more for it. How many come, how much more they visit and how long
it takes before a place is marked for good are guesses, chosen so that the number of people hardly changes.

## What counts as an agricultural origin?

[Fuller and colleagues](https://pmc.ncbi.nlm.nih.gov/articles/PMC4035951/)
compared plant remains across regions. Cultivation could precede recognizable
domestication traits by centuries or millennia. Dependence on farming could
develop later still. Count independent starts by tracing the source of the
practice. A new adopter can continue local selection while sharing an origin
with the community that taught it.

Rainfed harvest potential estimates how well a model crop might grow without
irrigation. It cannot establish that suitable wild ancestors were present,
that people could harvest or store them, or that local fishing was less
rewarding. A promising site can remain a foraging community. The simulated
origins describe histories of learned practice. They cannot identify distinct
biological domestications without records of individual crop populations.

## Replaying an archive

Use Node 24 or later and the system `unzip` utility. From the viewer directory,
choose a separate output directory for each run. The seed comes from the archive
manifest. A filename with `-ewp` after the world's size indicates a periodic east–west seam.
For renamed files specify `"periodic":true` or `"periodic":false` in the options.

```sh
node --expose-gc dev/stone-replay.mjs "$WORLD" "$OUTPUT/complete"
node --expose-gc dev/stone-replay.mjs "$WORLD" "$OUTPUT/foragers" '{"agriculture":false}'
node --expose-gc dev/stone-replay.mjs "$WORLD" "$OUTPUT/trial" '{"trial":1,"exploration":0.5}'
```

To compare causes over several trials, without writing any files:

```sh
node dev/stone-compare.mjs "$WORLD" 4
node dev/stone-compare.mjs "$WORLD" 4 '{"mild ice":{"iceAges":0.5},"fast skills":{"pace":3}}'
```

Set `STONE_VIEWER` to another checkout's viewer directory for a comparison
with its model. Change one factor at a time when testing sensitivity.
`trial` changes stochastic draws after emergence. The multipliers
`exploration`, `exchange` and `experimentation` default to one and affect the
rates of distant trips, visits and independent trials respectively. Zero
exploration still permits ordinary local migration. Zero exchange still permits
contact through migration. Use `"summary":true` to omit the large spatial
snapshots, cells and event files. The settings of the Prehistory page, such as
`iceAges`, `depletion` and `focus`, work here too. The
[table of settings](simulation/prehistory.md#settings-of-the-stone-age) lists them all.

The replay writes yearly labels in elapsed years. The series contains 101
snapshots including emergence. Counts of events such as crossings and
adoptions accumulate. A crossing counts a party arriving over water. Losses
count regions emptying, and extinct counts vanished identities excluding
recorded mergers. The ledger counts net local growth and declines separately
from deaths in transit and losses below the viability threshold. Repeated
departures can include the same population over time.

In JSON, IDs and indexes start at zero. The viewer adds one to region
labels, and shows traditions by name. Each snapshot stores communities as rows of region ID,
population, dominant tradition, minority, minority fraction, cultivation,
local emphases and skills. A route's `sea` is all the water along it, and `hop`
the longest stretch between landings. Look up a journey's corridor as
`cells[event.from].routes[event.route]`. The legacy model has no corridor
geometry, cultivation, contact network or ledger. Its crossing counts cover
only the events it recorded.
