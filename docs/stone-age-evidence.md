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
manifest. The filename suffix `-ewp.orogen` indicates a periodic east–west seam.
For renamed files specify `"periodic":true` or `"periodic":false` in the options.

```sh
node --expose-gc dev/stone-replay.mjs "$WORLD" "$OUTPUT/complete"
node --expose-gc dev/stone-replay.mjs "$WORLD" "$OUTPUT/foragers" '{"agriculture":false}'
node --expose-gc dev/stone-replay.mjs "$WORLD" "$OUTPUT/trial" '{"trial":1,"exploration":0.5}'
```

Set `STONE_VIEWER` to another checkout's viewer directory for a comparison
with its model. Change one factor at a time when testing sensitivity.
`trial` changes stochastic draws after emergence. The multipliers
`exploration`, `exchange` and `experimentation` default to one and affect the
rates of distant trips, visits and independent trials respectively. Zero
exploration still permits ordinary local migration. Zero exchange still permits
contact through migration. Use `"summary":true` to omit the large spatial
snapshots, cells and event files.

The replay writes yearly labels in elapsed years. The series contains 101
snapshots including emergence. Counts of events such as crossings and
adoptions accumulate. A crossing counts a party arriving over water. Losses
count regions emptying, and extinct counts vanished identities excluding
recorded mergers. The ledger counts net local growth and declines separately
from deaths in transit and losses below the viability threshold. Repeated
departures can include the same population over time.

In JSON, IDs and indexes start at zero. The viewer adds one to region and
tradition labels. Each snapshot stores communities as rows of region ID,
population, dominant tradition, minority, minority fraction, cultivation,
local emphases and skills. A route's `sea` is all the water along it, and `hop`
the longest stretch between landings. Look up a journey's corridor as
`cells[event.from].routes[event.route]`. The legacy model has no corridor
geometry, cultivation, contact network or ledger. Its crossing counts cover
only the events it recorded.
