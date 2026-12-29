# Your own peoples

You can write down your own peoples and let the engine seat them in a world. This runs the small invented pack in
`examples/peoples`:

```bash
dotnet run --project src/HistoryEngine.Cli -- --seed 42 --years 200 --peoples examples/peoples
```

Without a command, open **New world** in the app or the local viewer, then [My data](viewer.md#making-a-world).

To start your own pack, copy the example and change it. The folder `peoples/` at the root of the repository is ignored
by Git, so a pack kept there stays yours. [Before the realms](../simulation/prehistory.md#written-peoples) explains
how the engine seats these peoples and keeps their history true.

## The pack

A pack is a folder with a `pack.json` and, if you like, one name list per language. Only `id` and `name`
are needed for a people. **Anything you leave out is rolled**, as for any other people.

| Field | What it does |
|---|---|
| `id` | A handle used inside the pack. Never shown |
| `name` | The people, its culture and its first realm |
| `appears` | How many years before the end of the run it appears. Left out: the first year |
| `language` | `names` for a list of your own, or `blend` for up to a few built-in families |
| `government` | `Chiefdom`, `Monarchy`, `Theocracy`, `Oligarchy` or `Republic` |
| `succession` | `Agnatic`, `MalePreference`, `Absolute`, `Seniority`, `Elective` or `Adoptive` |
| `termYears` | How many years a ruler serves, `0` for life. Left out: 8 for a republic, 15 for an oligarchy, life for the rest |
| `titles` | Your words for `ruler`, `regent`, `consort`, `marshal`, `highPriest`, `governor`, `guildMaster`, `recruit`, `soldier`, `fileLeader`, `captain`, `commander`, `copyist`, `secretary`, `libraryKeeper`, `universityMaster`, `rector` |
| `values` | `aggression`, `expansionism`, `piety`, `tradition`, `mercantile`, `learning`, each from 0 to 1 |
| `homeland` | `biomes` in order of preference, `latitude` (0 is the north edge, 1 the south), `coastal`, `river`, or an exact `x` and `z` |
| `capital` | The first town |
| `capitalKnownFor` | What it is known for: `Farming`, `Pastoral`, `Fishing`, `Mining`, `Trade`, `Crafts`, `Shrine` or `Military` |
| `way` | `Herding` for a people that moves with its herds, `Caravans` for one of the desert, `Ice` for one of the cold, `Settled` for one that lives in towns. Left out: in towns. Read only with [`nomads`](../simulation/optional-features.md#nomads) |
| `houses` | Names of its houses, used in order |
| `faith` | A first faith, founded with the people. See [A faith in your words](#a-faith-in-your-words) |
| `note`, `provisional` | For you. The simulation never reads them |

`others` adds rolled peoples to the world. `relations` sets how one people sees another, from -1 to 1,
once both exist.

## Homelands

Every homeland is chosen before anyone is founded, and the land of a people that appears later is kept free for it.
When a world has no place that fits, the wish is relaxed (coast or river, then latitude, then climate) and the command
says so on a line starting with `note:`.

`biomes` also guides the people as it grows. Land in one of those climates is always settled first, even when it is
poor, and a people goes elsewhere only when there is none of it left next to its borders. Mines, frontier posts and
conquests do not follow this rule.

A people also knows how to live in its own climates. Poor soil there feeds it better than it would feed anyone else,
above all along a river, so a desert people can have real towns.

## A faith in your words

Beside its character (`deity`, `afterlife`, `clergy` and the rest), a `faith` can say:

| Field | What it does |
|---|---|
| `gods` | Each with a `name`, and if you like a `title` and a `text` |
| `beliefs` | Each with a `title` and a `text`. The faith's page shows them, and books of its rites and teachings quote them |
| `places` | Its holy places, instead of the engine's. An empty list means it has none |
| `only` | `true`: this people holds it from first to last, and nobody else ever does |
| `priests` | `false`: nobody makes serving it their life, and it has no high priest |
| `rulerLeads` | `true`: the ruler is the high priest, so nobody else is named to it |

A place has a `kind` (`Shrine`, `Temple`, `Church`, `Monastery` or `Sanctuary`), a `name`, and if you like a `text`.
`at` names the one town that has it. Without `at` every town of the people has its own, and `{town}` in the name
stands for the town. `since` dates it, counted back from the end, and `outside` puts it on open ground.

With `only`, a town your people takes comes over to the faith, and a town taken from them keeps it. Someone born to
your people keeps it wherever they live. Your words are printed as they are, in every language.

## Adoption

Under `Adoptive` a ruler picks an heir during their lifetime from the grown people of the realm, whatever their birth,
with a preference for those who have held an office. The heir joins the ruler's house. The older the ruler, the
likelier the choice, and a ruler who dies without having adopted anyone leaves a disputed succession.

## A history of your own

Put what you know of a people's past in `history/<people id>.json`. The engine keeps it true and invents
only around it. `examples/peoples/history/lampfolk.json` is a small one to start from.

```json
{
  "people": "lampfolk",
  "eras": [ { "id": "long-dark", "title": "The Long Dark", "from": -80, "to": 0, "invent": "Minor" } ],
  "facts": [ { "id": "oil-law", "kind": "Law", "at": -120, "text": "Nobody may be refused oil in winter." } ]
}
```

Dates count back from the end of the run: -120 is 120 years before it, 0 is the last year. A fact either has a date in
`at` or lasts `from` one `to` another. `text` is printed in the chronicle exactly as you wrote it, in both languages
of the viewer. `source` is a note for yourself.

| `kind` | What happens |
|---|---|
| `Text`, `Faith`, `Law`, `Custom` | Your sentence appears at its date. Nothing else changes |
| `Ruler` | Someone of your people reigns then, under the `name` you give. With `at`, they reign in that year; with `from` and `to`, for exactly those years |
| `Figure` | Someone of the realm bears that `name` and is alive then. Without a name, or before the people has a realm, only your sentence appears |
| `Adoption` | The ruler adopts an heir in the year `at`. Only for a people whose `succession` is `Adoptive` |
| `TownFounded` | The town `name` is founded, at `x` and `z` or on the best land in reach. It then stands until the end |
| `TownLost` | That town is abandoned |
| `Famine`, `Exodus` | `loss` is the share of people it costs over its whole length (0.1 if left out, 0.9 at most). `name` limits it to one town |
| `Plague` | A sickness, called `name` if given, breaks out in the largest town |
| `Prosperity` | From one year to another, places feed `factor` times as many people: 1.6 is a golden age, 0.8 one field lost in five. It can be from 0.25 to 4. `name` limits it to one town |
| `War`, `Peace` | A war `with` another people of the pack starts or ends that year. `over` says what a war is about, as in a [schedule](#contacts-tensions-and-wars), a border dispute if left out. Who wins is simulated |
| `Never` | `what` does not happen: `War`, `DeclareWar`, `Revolt`, `Secession`, `Adoption`, `Coast`, `Mine`, `Inheritance`, `OtherHouse`, `MarriedRuler`, `Contact`, `Recovery`. Without dates, for the whole run |

Only what is told may be dated before the people appears, because a town, a famine or a ruler needs a realm.

### People of your history

A `Ruler` or a `Figure` can say more. All of it is optional.

| Field | For | What it does |
|---|---|---|
| `name` | both | What the person is called. The same name twice is the same person |
| `sex` | both | `Female` or `Male` |
| `age` | both | Their age at the first date of the fact, from 16 to 95, met to within ten years |
| `dies` | both | The year they die. They do not die before it |
| `fate` | both | What becomes of them on the day the world ends: `Died`, `AtSea`, `Unknown` or `Survived`. Only in a pack with an [`ending`](#the-day-the-world-ends) |
| `rank` | `Ruler` | Which ruler of the people this is: 1 is the first |
| `office` | `Figure` | `Governor`: they govern a town of the realm at that date |

Most of these people are already living in the simulation: the engine picks someone who fits and gives them your name,
and adds someone when nobody fits. Until their last date nothing kills them, and no plot or rising takes the throne
from a ruler you placed. A name you wrote for a person is never given to anybody the engine invents.

When one ruler has a `rank`, the reigns before it are planned, so that the ninth ruler is the ninth at the date you
gave. Ranks must rise with their dates, with room for one reign a year at the very least. For a name that is lost,
write it so: `"name": "The third Lampwarden (name lost)"`.

A planned reign ends with the ruler's death. Put `"renounce": true` beside `people` in the file to have rulers step
down instead, unless they are old.

Three prohibitions concern the throne. Under `Inheritance` no ruler is close kin of an earlier one, under `OtherHouse`
every ruler is of the first ruler's house, and under `MarriedRuler` nobody is married while they reign.

`Recovery` means that what your people once owned, or kept in a town they founded, stays lost once it is lost. Nobody
digs it up, and whoever was looking for it gives up. A lost copy of a book counts as theirs when it was lost in one of
their towns.

**Protected without asking:** a people with a history cannot disappear or lose its capital, and no town its history
names can be lost, given away or abandoned before you say so.

`"invent": "Minor"` on an era means no war in it but yours. `Free`, the default, allows anything that contradicts
nothing.

### The day the world ends

`ending`, in `pack.json`, ends the world on the last day of the last year:

```json
"ending": { "name": "The Long Quiet", "text": "The bells stopped.", "atSea": 0.04, "atSeaFromCoast": 0.2 }
```

No town outlasts it, whoever's it was, and nearly everybody the chronicle follows dies in it. Some reach a boat, and
nothing more is known of them: `atSea` is their share, and `atSeaFromCoast` the same in a region on the sea. Give your
own people a `fate`. Whoever `dies` at 0 dies on that day.

The ending changes nothing in the years before it, unless you ask for [signs of it](cli.md#options) with
`--with omens`, and it breaks no promise that a people or a town is kept.

### The check

After the run, every fact gets a verdict: kept, shown as text, outside the run, or contradicted. **A world that
contradicts one fact is not written**, and the command says which and why. With `--tries 10` it goes on to the next
seeds, then names the facts that failed most often if none agreed. Lines starting with `prevented` say what was
stopped to keep your facts true, and how many times.

## Contacts, tensions and wars

Left alone, peoples who live near each other meet, trade, quarrel and make peace. To steer that, add a
`schedule` to `pack.json`. The people need no history file for it.

```json
"schedule": [
  { "id": "oil-quarrel", "do": "Tension", "people": "reedmen", "with": "lampfolk",
    "from": -50, "to": -25, "level": 0.6, "over": "BorderDispute", "text": "They say the oil was theirs." },
  { "id": "oil-war", "do": "War", "people": "reedmen", "with": "lampfolk", "from": -30, "to": -25 }
]
```

| `do` | Dates | What happens |
|---|---|---|
| `Contact` | `at` | From then on the two know of each other, however far apart they live |
| `Tension` | `from`, `to` | What each thinks of the other sinks to minus `level` (0 to 1) and cannot rise above it until the end. War is possible below -0.3, and likelier the lower it goes, but never certain. `over` says what such a war is about |
| `War` | `at`, or `from` and `to` | `people` attacks `with`. In a window, it does so in the first year that makes sense, or the last year at the latest. **Who wins, and how long it lasts, is simulated** |
| `Truce` | `from`, `to` | A war between them ends, and none begins until the last date |
| `Alliance` | `from`, `to` | They are allies for that time, whatever they think. Afterwards the pact lasts only if they want it |
| `Opinion` | `at` | What `people` thinks of `with` becomes `level` (-1 to 1), then changes freely |
| `Values` | `at` | The temper of the realm changes to the `values` you give, and then drifts as usual |
| `RulerDies` | `at` | Whoever reigns dies |

`over` can be `BorderDispute`, `Conquest`, `Revanche`, `DynasticClaim` or `ReligiousWar`. `text` is printed in the
chronicle when the instruction begins, and `note` is for you. Any instruction between two peoples also makes them
known to each other.

**Facts come before instructions.** A scheduled war avoids the years in which your history forbids one, and an
instruction that can only contradict a fact stops the run before it starts. An era with `"invent": "Minor"` does let
your scheduled wars in. A world is never refused because of the schedule: the command lists every instruction under
`Schedule`, with what came of it or why it could not be done.

To keep two peoples apart, write the opposite as a fact in the history of one of them:
`{ "id": "unknown-shore", "kind": "Never", "what": ["Contact"], "with": "reedmen" }`. They then have no war, alliance, trade, arranged marriage
or visit between them, though a sickness, or a friendship struck up in a third country, can still pass. Without
`with`, it holds for every other people.

The [Written history](viewer.md#written-history) page of the viewer shows the same, and labels every person, place and
event as written, scheduled or generated.

### Writing the schedule in the viewer

Open a world made from your pack, then **Written history**, **Edit the schedule**. The page lists what is scheduled
and lets you add, change and remove instructions, with dates in years of that world. It says what is wrong before you
save, and keeps your draft in the browser.

**Save the file** gives you `schedule.json`. Put it beside `pack.json`, where it takes the place of the `schedule`
written there. That one is left as it is; delete the file to go back to it. To try it first without changing your
pack, give the same file to `--branch`; that only adds or replaces, so removed instructions still run.

### Writing peoples and facts in the viewer

On the same page, **Edit the peoples** opens your pack folder. The browser only reads it, and nothing is sent
anywhere. You can change everything about a people, correct its eras and facts, or add a people. Dates are in
years of the world on screen. Mistakes are named before you save. Each people gives two files:

| File | Where it goes |
|---|---|
| `<people id>.sheet.json` | Beside `pack.json`. It takes the place of what `pack.json` says of that people, which is left as it is. Delete it to go back. A sheet for a people `pack.json` does not have adds it |
| `<people id>.json` | In `history/`, in place of the old one. Keep a copy: comments written in the old file are not carried over |

### Trying another course

Put instructions in a file of their own, as a list, and run the same seed with it:

```bash
dotnet run --project src/HistoryEngine.Cli -- --seed 42 --years 200 --peoples examples/peoples --branch what-if.json
```

They are added to the schedule, and one with the `id` of an instruction of the pack takes its place. Everything before
the first date it changes is the same in both worlds, and the command gives that year.

### Keeping what you like

A generated world is raw material. To make a piece of it true in every later world, adopt it: on any chronicle of the
viewer, choose **Adopt**, tick events, and save the file from the **Written history** page into a folder `adopted`
beside `pack.json`. The next run reads every file of that folder.

| Event | Comes back as |
|---|---|
| A war, its end | A war at its date, over the same cause, and its peace. **The outcome is simulated again** |
| A town founded or abandoned | The same town, at the same place and date |
| A reign | The same ruler, by name, for the same years |
| A plague | A plague of that name in that year |
| An alliance | A scheduled alliance for the same years |
| Anything else | Its sentence, told in its year, with no effect |

An adopted fact is locked like one you wrote, and is refused if it contradicts one. Your own pages are never written
to. Each file is one adoption: delete it to take it back.

## What came before

A history can grow out of the first people on its planet: a hundred thousand years of gatherers, then eight
thousand years in which crops and herds spread. It needs a World Orogen planet and three steps.

```sh
cd viewer
node dev/grow-planet.mjs 1234 my.planet
node dev/find-origins.mjs my.planet ../my-peoples/origins.json --window 300,120,160,120
```

The first command takes six to fifteen minutes and is run once for each planet. The second takes a few seconds, and
its `--seed` tries another prehistory. `--window` is the part of the planet your map was cut from, in pixels of a 1024
× 512 map: west edge, north edge, width, height. The first people appear inside it. Add `--turned` if the map was
turned half round.

Then name the file in `pack.json`:

```json
"origins": { "file": "origins.json", "realms": 3, "rest": "Absorbed" }
```

Whoever lives in a people's homeland when the history begins is its ancestor. Nothing is moved to make it fit, and if
nobody lives there, the ancestors came from the nearest people. Your own account of how a people began stays as you
wrote it, and the two stories stand side by side.

- `realms` is how many of the other populations become small realms, 3 by default and `0` for none. They are founded
  with the first of your peoples and stop settling at six regions.
- `rest` says what happens to those that remain. With `Absorbed`, the default, each joins the realm that takes its
  country, and the chronicle says so. `Remain` leaves them out of the history.

To follow the remaining populations through the first centuries, generate with
[`--early-centuries`](cli.md#early-centuries). Their groups have no names, and nothing is told of a country kept for
one of your peoples that has not appeared yet.

## Trades of your own

The page of a town lists what its people lived by. `trades`, in `pack.json`, changes that list for the whole world:

```json
"trades": {
  "rename": { "smith": { "en": "Emberwrights", "fr": "Braisiers" }, "tailor": "Threadwrights" },
  "forbid": ["spectaclemaker", "distiller"],
  "add": [
    { "id": "bellwright", "name": { "en": "Bellwrights", "fr": "Campaniers" }, "family": "Metal", "tier": "Town",
      "weight": 0.1, "needs": ["Ore", "Fuel"], "craft": "Smith" }
  ]
}
```

`rename` and `forbid` take ids from the [list of trades](../reference/export.md#the-trades-of-a-town-schema-77). A name is
one text for every language, or one for `en`, `fr` or both. Where a language is missing, a renamed trade keeps the
engine’s word and an added one shows the other language. An added trade has these fields:

| Field | What it does |
|---|---|
| `id` | A handle of your own, which no other trade has. Needed |
| `name` | What the page calls those who do it, so in the plural. Needed |
| `family` | Where it is listed: `Fields`, `Herds`, `Wood`, `Building`, `Mines`, `Metal`, `Fire`, `Cloth`, `Leather`, `Table`, `Care`, `Letters`, `Roads`, `Water` or `Civic`. Needed |
| `tier` | The smallest place that has it: `Hamlet`, `Village`, `Town` or `City`. Needed |
| `weight` | How common it is beside the others, above 0 and up to 10: a smith is 1, a tailor 0.55, a hatter 0.12. Needed |
| `onTheLand` | `true` for a living off the country, counted in households. Left out: a shop |
| `mainstay` | `true` for a trade that only a place known for something has. It is counted among those who live by that, and takes no shop from the others. Its `needs` must name one of `Mine`, `Fishery`, `Trading`, `Clothmaking`, `Leatherwork`, `Metalwork`, `Shrine` or `Garrison` |
| `needs` | What the place must have, all of it: `Ore`, `Fuel`, `Stone`, `Woods` (around the town), `Timber` (here or one route away), `Wool`, `Hides`, `Grain`, `Fields`, `Pasture`, `Clay`, `RunningWater`, `Coast`, `Seagoing`, `Fishery` (it lives by fishing), `SaltGround`, `Curing` (salt or a cold sea wind), `Wealth`, `Connected` (it has a trade route), `Junction` (three routes or more meet there), `Market`, `Sand`, `Library`, `Mine` (it lives by its mine), `Vines` (the climate suits them), `Walls`, `Seat` (a capital), `Priests`; or what it is known for: `Trading`, `Clothmaking`, `Leatherwork`, `Metalwork`, `Shrine`, `Garrison` |
| `craft` | The craft it is a specialty of, such as `Smith`. Some of the smiths in the chronicle then keep this trade |

Changing the trades changes no event: the same seed tells the same history, and only the trades of towns and the
specialties of craftsmen differ. Every place shares its shops among its trades, so one more leaves a little less for
the others, and a small place may not have room for a rare one.

Trades that stand on a forbidden one go with it: `cabinetmaker` with `joiner`, `tiler` with `tilemaker`, `plasterer`
with `limeburner`, `embroiderer` with `tailor`, `illuminator` with `parchmentmaker`. The crafts marked with a star in
the list cannot be forbidden, because the chronicle names people who take them up. A new name for one of these is used
in the lists of trades, while the chronicle and the pages of its craftsmen keep the engine’s word.

The numbers on a town’s plan mark the best known trades of the engine. When one is forbidden, the next takes its
number. A trade you add has none.

In the viewer, **Edit the peoples** has a **Trades** page for this. It gives you `trades.json`, to put beside
`pack.json`, where it takes the place of the `trades` written there. Delete it to go back.

## Names

A list has the sections `[given]`, `[given.female]` and `[place]`, and optionally `[placesuffix]` and
`[peoplesuffix]`. Names are used as you wrote them, and a name listed under both given sections is given to both
sexes. Below 80 given names for one sex, more are invented in the same style; towns are named from the list in order,
then invented. Set `"use": "styleOnly"` to invent every name, or `"use": "listOnly"` so that people only ever bear a
name you wrote.

## Mistakes

The pack, its sheets, its histories, its schedule, its trades and its origins are read strictly. Two facts that rule
each other out, an unknown key, a missing file or a value out of range stops the run, and the message names the people
and the field or fact.

## Sharing a world

A world made from a pack cannot be [continued](cli.md#continuing-a-world) later; generate it again with more years
instead. A pack cannot be combined with `--prehistory` either.

**A world made from a pack contains its names.** `viewer/public/worlds/` is ignored by Git, but a build of the viewer
copies that folder, so check it before publishing a build.
