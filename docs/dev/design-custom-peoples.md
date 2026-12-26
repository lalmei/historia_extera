# Design: your own peoples, a locked history, and what the engine fills in

Status: **validated**. Coded in the order of section 10.
Read against `main` at `c6963b96`. Paths are under `src/HistoryEngine/` unless they say otherwise.

This replaces the first version (`e100fcc`), in which an authored people was only a starting point.

## 1. Goal

A worldbuilder has peoples whose history is **already written**: eras in a fixed order, named rulers,
places, disasters, an ending. That text must not change. What is missing is everything around it:

1. **Before**: how humans appeared, spread, settled and became those peoples.
2. **Between**: what the peoples did to each other. Their texts are silent about it, because keeping
   several histories consistent by hand is hard. This is the main thing asked of the engine.
3. **After the last page**: nothing. The simulation stops where the text stops.

The output feeds roleplay: who fought whom, over what, and what each side still resents.

## 2. Decisions

| Subject | Decision |
|---|---|
| Peoples in the world | The author's only, by default; a setting adds rolled ones |
| Before the ending | The author's history wins over the simulation, always |
| Before the first written era | The engine is free, but must arrive at the written state |
| Undated eras | Durations are proposed, the author validates them; they stay in the pack |
| What may be invented during written eras | Two levels, chosen per people and per era (section 6) |
| End | At the last written era. No simulation beyond |
| Contacts between peoples | Free, and the author can schedule tensions and wars |
| Editing | Files first, then a form in the viewer |

The rule for silence: **what a text does not say is open, what it says is closed.** A text that never
mentions a neighbour does not forbid a war with one. A text that says "we were alone" does.

## 3. What the engine does today

| Fact | Proof |
|---|---|
| Founding peoples are made in one function | `World/WorldBuilder.cs`, `FoundCivilization` |
| A culture is six values, one of five governments and a language seed | `Entities/Culture.cs` |
| Titles and succession are derived from the government | `Culture.RulerTitle`, `TitleFor`, `RankTitle`; `Entities/SuccessionLaw.cs` |
| Names come from eight embedded corpora; the parser accepts any text | `Naming/NameCorpus.cs`, `Parse` |
| No realm has a faith at the start | `Systems/ReligionSystem.cs`, `Found` |
| Wars are declared in one place, with a cause from a fixed list | `World/Warfare.cs:136`; `Systems/DiplomacySystem.cs:482`; `Entities/War.cs`, `CasusBelli` |
| A foreign input is hashed by content, and left out when absent | `World/WorldConfig.cs`, `TerrainSource` |
| A Stone Age exists, in the viewer only: 100,000 years from one homeland, by centuries, with culture lineages | `viewer/src/app/evolution/stoneAgeModel.ts`, `stoneAge`, `Culture.parent` |
| It needs a World Orogen planet, is not saved, has no farming, and does not reach the simulation | `docs/guide/viewer.md`; `Evolution.tsx` |

Measured for this design:

- **A world replays identically.** Seed 42 for 150 and 200 years: the same 5,046 events up to year 150.
- **900 years with four peoples works**: 70 to 105 seconds with four runs in parallel, 43 to 67 MB of
  JSON, 4 to 6 MB compressed (seeds 1, 7, 42, 99).
- **Survival is not guaranteed.** 15 of 16 founding realms stood at the end; one fell in year 782.
  Between 4 and 6 capitals moved per world.
- **Wars come late and unevenly**: 21 to 42 per world, the first between years 167 and 458.

So a written history cannot be hoped for by trying seeds. It has to be protected.

## 4. Eras

| Era | Written by | Made by |
|---|---|---|
| 1. First humans and migrations | Engine | The existing Stone Age, run from Node instead of a session |
| 2. Farming and first villages | Engine | New, same model and same century step |
| 3. Birth of the peoples, first towns | Engine, aimed at the text | New: the handover |
| 4. Written eras | **Author, locked** | The yearly simulation, held by the lock |
| 5. The ending | **Author, locked** | Text only. The run stops |

**Eras 1 and 2** continue one model. Era 2 adds crops, herds, storage and villages where water and
climate allow. It stays in TypeScript beside the Stone Age and runs under Node. Its result is a
**handover file**, read by the engine like terrain and identified by its digest, so differences in
floating-point maths between machines cannot silently change a history.

**Era 3, the handover.** For each authored people, find its homeland (wanted climate, coast, river, or an
exact position), then look at who lives there at the end of era 2. That culture *is* the ancestor. Its
lineage back to the first humans is its true descent, and two peoples whose lineages split late are
distant kin. Nothing is forced: the ancestors are found, not placed. If nobody lives there, the nearest
population migrates in, and the chronicle says so.

Peoples may start in different years. The engine founds them all in the first year today, so founding
in year N is new work.

**Belief and record.** A creation story is a belief and is stored as one. The people's page tells it in
the author's words; the world's record shows migrations. Neither corrects the other.

**The planet is chosen once.** A planet takes 9 to 14 minutes to grow at full settings, a history about a
minute. The planet is picked first for its climates and homelands, then many histories are tried on it.

## 5. The pack

A folder, private by default:

```text
my-peoples/
  pack.json             world, peoples, starting relations, schedule
  names/<language>.txt  the corpus format the engine already reads
  history/<people>.json locked eras and facts
```

**A people** has an `id` and a `name`, then optionally: language, government, succession, titles, the six
values, homeland, capital, first houses, faith and a free note. Anything left out is rolled as today.

**A history** lists eras in order, each with its facts:

```json
{
  "people": "northerners",
  "eras": [
    {
      "id": "long-winter",
      "title": "The Long Winter",
      "from": -210, "to": -207,
      "invent": "free",
      "source": "history/04.md",
      "facts": [
        { "id": "no-harvest", "kind": "famine", "at": -209, "text": "Three harvests failed." },
        { "id": "oren", "kind": "ruler", "name": "Oren", "from": -230, "to": -200 },
        { "id": "alone", "kind": "noContact", "with": "*", "text": "Nobody came that year." }
      ]
    }
  ]
}
```

Years count back from the ending, year 0. The engine converts them to its own calendar.

**The author's files are never written to.** The pack is a copy made for the engine; `source` names the
page each fact comes from, and a digest of that page lets the tool say "this page changed since the
fact was taken".

Languages: `listFirst` (default) hands out the listed names as written, then invents in the same style;
`styleOnly` invents every name; `listOnly` never invents a person's name. No sound shift is applied to an authored language. They are registered
inside `MarkovNameGenerator`, because `World/HolySites.cs:323` and `Serialization/WorldExporter.cs` test
for that class.

## 6. The lock

Three mechanisms, in this order.

**Protections**, applied before the engine acts, for the whole of the written eras:

- an authored people cannot fall, and its government, name, language and titles do not change;
- its capital and any town named by a fact cannot be lost, moved or abandoned before the text says so;
- a war that would take them ends in a peace instead.

This narrows an earlier choice (a people may disappear): that now holds only for rolled peoples, since a
written people must reach its ending.

**Facts**, applied at their date:

| Kind | In the simulation |
|---|---|
| `ruler`, `figure` | A person of the simulation is given this name and role (casting, below) |
| `townFounded`, `townLost` | Done, at the place or the nearest that fits |
| `famine`, `plague`, `exodus`, `war`, `peace` | Imposed, with the author's text as the wording |
| `faith`, `law`, `custom`, `text` | Shown in the chronicle in the author's words, no effect |
| `noContact`, `never` | A prohibition, checked all along |

Things with no counterpart (a lake that dies, a summer that never comes) are `text`. Any effect they had,
such as a famine or abandoned villages, is imposed only if the author states it as its own fact.

**Casting.** The engine decides who is born and who reigns; the author has named some of them. A first
pass finds the ruler who best fits the dates, a second identical pass runs with that person named from
birth. This rests on names not changing outcomes. Names are used for regnal numbers (`World/Houses.cs`,
`Number`), a matter of wording; the assumption gets its own test before anything is built on it. When no
one fits, the reign is shortened or extended at its ends by the ordinary death path.

**The check.** After each run, every fact gets one verdict: **kept**, **shown as text**, or
**contradicted**. One contradiction and the world is refused, with the reason. The tool then tries the
next seed, up to a limit, and reports which fact fails most often, so the author can see if two of their
own facts conflict.

### Two levels of invention

| Level | During the era, the engine may add |
|---|---|
| `minor` | hamlets, ordinary families, harvests, trade, marriages, small events |
| `free` | all of that, plus wars, treaties, rulers the text does not name, schisms, disasters, provided no fact is contradicted |

`free` is the default. A people at `minor` neither declares nor receives a rolled war during that era; a
scheduled one still happens.

### Two labels

Every event, person and place carries its origin: **Canon** for a fact, **Scheduled** for something the
author asked for, **Generated** for the rest. The viewer shows it and can filter on it. Generated content
is raw material: it never becomes canon by itself.

## 7. Contacts, tensions and wars

With a map, homelands and dates, the engine already produces contacts: distance and routes decide who
meets, opinion builds up, wars, alliances and marriages follow. Nothing is needed for that but the lock.

The author can also steer, through a schedule:

```json
{ "id": "pastures", "do": "Tension", "people": "northerners", "with": "rivermen", "from": -140, "to": -110,
  "level": 0.7, "over": "BorderDispute", "text": "The upper pastures." }
{ "id": "pasture-war", "do": "War", "people": "northerners", "with": "rivermen", "from": -112, "to": -105 }
```

| Instruction | Meaning | Rests on |
|---|---|---|
| `Contact` | The two know of each other from this date | `Diplomacy.Neighbours` |
| `Tension` | Opinion is pushed down over the period; war becomes likely, not certain | `Diplomacy.SetRelation`, `Nudge` |
| `War` | A war starts in this window; its outcome is simulated | `Warfare.Declare` |
| `Truce`, `Alliance` | Imposed until a date | `Diplomacy.SwearTruce`; `Civilization.Allies` |
| `Opinion`, `Values`, `RulerDies` | As named | `Diplomacy.SetRelation`; `BaseValues`; the death path |

A date can be a window, which leaves the engine the best moment. **The engine decides who wins.** An instruction that can only
contradict a fact is refused when the pack is read. One that cannot be carried out is reported with its
reason, never faked, and never refuses a world.

Causes come from the six the engine knows. A seventh, water or a shared resource, would need its own
rules and is not in this design.

**Trying alternatives.** `--branch <file>` adds instructions to the pack's schedule and reruns the same seed. Everything before that year is identical, everything after is new.

## 8. The tension sheet

For each pair of peoples, one page made from the finished world, for whoever runs the roleplay:

- first contact, wars with cause, dates, outcome and losses, towns and land taken or returned;
- treaties, marriages, trade, shared or opposed faiths;
- **what each side remembers**, since the two sides hold different grudges (`Civilization.Relations` is
  one-way);
- the state of relations on the last day, and the open quarrels: land never returned, a relic held, a
  broken treaty;
- for every line, its label (Canon, Scheduled or Generated) and a link to the event.

It is readable in the viewer in both languages and exports to Markdown. **Adoption** is a tick beside an
event: ticked events go to a separate file in the pack, `adopted.json`, and come back as locked facts in
the next run. The author's own pages are still not written to; copying a war into them is a human act.

This is what makes several histories consistent: adopt what is good, rerun, and the engine rebuilds the
rest around it.

## 9. Determinism, compatibility, privacy

- `WorldConfig` gains a digest of the pack and one of the handover file. Each enters `ConfigHash` only
  when used. **A world without a pack stays byte-identical**, and the golden test must pass unchanged.
- Rolls are still drawn for authored fields, then overridden, so filling one field does not move others.
- `ExportGenerationRecipe` marks the world as needing its pack to be rerun.
- One schema bump: origin labels, eras, facts with their verdict, imposed events.
- JSON is read strictly. An unknown key, a missing file or an impossible date is an error naming the
  people, the era and the field.
- Packs live outside the repository or in `peoples/`, ignored by Git, never in `viewer/public/`: a site
  build copies that folder. **A generated world contains its pack's names and texts**, so a build holding
  one must not be published by mistake.
- The repository ships one small invented example, nothing else.

Limits: five governments only; gods are not named by the engine; thirteen biomes; a feature of the
written land that the planet lacks (one particular lake) is a named place on the map, not real water.

## 10. Work and tests

| Step | Content | Size |
|---|---|---|
| 1 | Pack reader, validation, digest, `--peoples <folder>` | M |
| 2 | Founding peoples from the pack: values, titles, homeland, capital, languages, faith, late founding | L |
| 3 | Protections, facts, prohibitions, the check and its report | L |
| 4 | Casting of named people | M |
| 5 | Schedule: contacts, tensions, wars, branches | L |
| 6 | Labels, eras and people's page in the viewer, both languages | M |
| 7 | Tension sheet, adoption | M |
| 8 | Stone Age under Node, farming era, handover | XL |
| 9 | Form in the viewer | L |

Steps 1 to 7 are useful alone: the peoples start at their first written era, with a history between them.
Step 8 adds the origins underneath without touching the rest, which is why it can come later.

Tests, only those related: golden export unchanged without a pack; same pack twice, same fingerprint;
every fact kept in a sample pack over ten seeds; each protection holds against a war that would break it;
renaming a person changes no outcome; a contradiction is caught and named; a branch leaves earlier events
identical on three seeds; the handover gives every people an ancestor.

Main risks:

- **Too many locks make a stiff world.** The report shows how many events were blocked per century.
- **The lock leaking.** Many systems can end a realm or a town. Step 3 starts by listing them all.
- **A few peoples in a large world may never meet.** `contact`, world size and rolled neighbours are the
  remedies, in that order.
- **Farming is a new model** with nothing to compare against. It aims for plausible, and says so.

## 11. Settled details

1. The first pack holds three peoples. One is marked provisional, because its text is not final.
2. The proposed durations are accepted. They live in the pack, stay editable, and are not listed here.
3. Steps 1 to 7 are delivered before step 8: contacts and tensions first, origins after.
4. No minor rolled peoples at first. They are added only if the authored peoples meet too rarely.
5. A realm starts with its first leader. What came before it is told, not simulated.

### The lock as built (step 3)

- `Peoples/HistoryLock.cs` protects, applies and forbids; `Peoples/HistoryCheck.cs` judges the finished
  world from its chronicle, not from the lock's own account. Without histories there is no lock, and the
  history of a world without a pack is unchanged.
- Facts are applied at the start of their year, before any system acts. A fact leaves every year before it
  as it was.
- A rising that could only end in a protected town leaving is put down. A march on the seat may still take
  the throne.
- A protected place never falls under a small number of people, so it can be poor for a long time.
- A written war ends the rolled wars of both sides first. With a written peace ahead, it does not end early.
- Added to the kinds of section 6: `Prosperity`. Prohibitions: `War`, `DeclareWar`, `Revolt`, `Secession`,
  `Adoption`, `Coast`, `Mine`.
- Left for later: the season of a war, temples and the size of cities cannot be
  forbidden yet.

### People of a history as built (step 4)

- One pass, not the two of section 6. A person's name can be changed when they are cast, because events
  carry ids and the few names written into them are rewritten, as a regnal number already does.
- `Peoples/Casting.cs` places people at the start of the year, before the facts are told, so the author's
  sentence comes after the coronation it speaks of.
- A `Ruler` lasting `from` one year `to` another is a planned reign. A `Ruler` `at` a date takes the sitting
  ruler when sex and age allow, and otherwise a new one. If any ruler has a `rank`, every reign up to the
  last ranked one is planned: boundaries are spread between the anchors, with a small seeded shift.
- The next ruler comes from the engine's own line of succession when someone in it fits, then from the rest
  of the realm. Only when nobody fits is someone created.
- In an elective realm a planned reign goes to somebody old, or at least grown, so short reigns end by themselves.
- Somebody named without a crown never takes one: they are kept out of the line, and the check looks for it.
- A planned ruler and a cast person cannot die, or lose the throne, before their last date. Where an event
  would have told the death first, the event has another outcome instead. The draws are still made, so the
  years before are untouched.
- A planned reign ends by death, or by stepping down when the history says `renounce`.
- A ruler who `dies` in the last year of the run leaves the throne empty.
- Names written for people are kept out of the name generator.
- New prohibitions: `Inheritance`, `OtherHouse`, `MarriedRuler`. New kind: `Adoption`.
- The check reads offices, names, ranks, deaths, kinship and marriages from the finished world. Nothing is
  pending any more.
- Not modelled: kinship between two named people, offices the engine does not have, and a group the ruler
  must be chosen from.

### The schedule as built (step 5)

- `Peoples/AuthoredSchedule.cs` reads and checks it; `Peoples/Agenda.cs`, owned by the lock, carries it out
  after the facts of the year. A pack with a schedule and no history has a lock with nothing to protect.
- Instructions have the same shape as facts: `people`, `with`, `at` or `from` and `to`.
- **A tension is a lid, not a push.** The engine pulls every opinion back to its natural level, so a yearly
  push would settle wherever the two forces met. The lid comes down over a third of the period, ten years
  at most, and both sides stay under it.
- **A war in a window** waits for a year in which the attacker is hostile, has a ruler and 2,000 people, no
  truce holds and neither side is fighting. The last year that no fact or pledge rules out goes ahead
  regardless. It ends rolled and earlier scheduled wars of both sides, never a written one.
- A quiet era (`Minor`) lets scheduled wars in; a `Never` fact does not, and ends one that runs into it.
- War has no limit of distance in the engine, so a scheduled war between distant realms is fought.
- Contact brings two distant realms to the edge of contact, where there is no friction yet: opinions form
  from trade, faith and marriage alone.
- `Never` `Contact` closes diplomacy, war, trade routes, visits and arranged marriages. The check looks for
  wars, alliances and trade routes; roads of a town that changed hands are left out, because the chronicle
  does not say whose it was. Sickness, refugees and marriages for love are not stopped.
- `Values` changes the realm's temper (`BaseValues`), which decides wars and government. The slower pull on
  opinions still reads the culture as it was founded.
- The author's sentence uses the existing `HistoryWritten` event, with a `scheduled` id in its data. No
  schema change; labels come with step 6.
- Not possible: taking an instruction of the pack away in a branch. It can only be replaced.

### The labels as built (step 6)

- `Peoples/Origins.cs` sorts the finished world into what the author wrote, what they asked for and the rest,
  once events have the ids they keep. It changes nothing in the run. Schema 70 carries the result as
  `authored`, absent without a pack.
- An event is canon only when it is the very thing a fact states. What follows from it, such as the battles
  of a written war, is generated.
- The viewer shows Canon, Scheduled and Generated above every entity page and as a filter on every chronicle.
  In a chronicle only the first two are marked line by line, and they are never put away in the register.
- The Written history pages show each people's eras, the facts of each with their verdict, the schedule with
  its outcomes, and the chronicle of the realm one era at a time.
- The engine writes outcomes in English. The viewer translates the sentences it knows and links the wars.

### Tension sheet and adoption as built (step 7)

- The sheet is derived by the viewer from the finished world (`between.ts`); the export did not change for it.
  It shows only what is recorded: **first dealing** is the first event between the two, not when they learned
  of each other, and **what one suffered** lists events, because the engine keeps an opinion but not its reasons.
- Land or a relic is an open quarrel while its taker still holds it, unless the taker was winning it back.
- Adoption writes a new file each time, into `adopted/`, instead of one `adopted.json`: two choices never
  overwrite each other, and taking one back is deleting its file. A page cannot write into the pack, so the
  reader saves the file there.
- Wars, their peace, towns, reigns, plagues and alliances come back as themselves. Everything else keeps its
  sentence, in the language it was read in, and has no effect.
- The outcome of an adopted war is simulated again: the lock has no fact for who wins.
- Not adoptable as themselves: a town that changed hands (its founder would be made to keep it), a people's
  first town, a reign of a single year. These are told.

### The first eras as built (step 8)

- **Farming is fed by Orogen.** `surfaceOf` keeps what crops by rain, crops on flooded plains and herds would
  feed. `farmingModel.ts` decides only how fast people learn: practices begin alone in a few crowded places,
  spread to neighbours, and travel with families who move. Early farming reaches 3% of the pre-industrial
  yield. These rates are chosen to look plausible and are compared with nothing.
- The era lasts 80 centuries, after the 1,000 of the Stone Age. The handover is the first year of the run.
- **The cradle is inside the window.** Left to itself the model never reached the first continent it was tried
  on: the nearest land is 225 km away, and people cross 60.
- `viewer/dev/find-origins.mjs` writes the handover file. It lies in the pack and is named by `pack.json`, so
  the digest of the pack covers it and `WorldConfig` has no new field.
- `Peoples/Prehistory.cs` reads the file. `Peoples/Ancestry.cs` finds the ancestors after the homelands are
  chosen, so a prehistory never moves a written people.
- **This replaces "no minor rolled peoples at first"** for packs with origins: some of the other populations
  become small realms, the rest join whoever takes their country. Both can be turned off.
- A small realm may still win land in a war. Nothing protects it, and it can disappear.
- Being absorbed has no effect on population. The two eras count people on an Earth-sized planet and the
  engine does not, so their numbers must not be added up.
- The sentence is a `HistoryWritten` event with an `origin` in its data, and counts as generated.
