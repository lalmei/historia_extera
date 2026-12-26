# Papers of the time

An optional feature, `--with papers`: letters, treaties, records of a trial, notices, travel notes, wills, reports, petitions and
merchants' accounts. Each is written from where its author stood. The feature only reads the finished history: it adds
`features.papers` to the export and changes nothing else in it.

Code: `World/Papers.cs` (which papers, who writes, what became of them), `World/PaperCases.cs` (one method for each situation),
`World/PaperFacts.cs` (what the history knows of a year), `World/PaperLines.cs` (which passages exist and when they fit),
`Serialization/ExportPapers.cs`. In the viewer: `features/papers.ts` (the text), `views/Papers.tsx` (the pages), and the sentences in
`i18n/lang/en.json` and `fr.json`, under `papers`.

## 1. A fact first

A paper exists because of an event of the chronicle: a defeat, a hungry year, a journey, a wedding. Its author was alive and had
a reason to write; the person it is written to was alive too. Author, addressee, place, date and events carry their ids. A
situation with too little behind it gives no paper: nobody writes a grave report about two dead.

| Kind | Situations |
|---|---|
| `Letter` | A post taken up, lost or missed, a debt, love, a break, grief and comfort, a plot, a teaching, a sign in the sky, a finished building, a lost library, a declaration of war, the reply to a petition |
| `Treaty` | Peace and alliance |
| `Trial` | A charge, a plot, a heresy |
| `Notice` | Robbers, somebody missing, a lost thing, sickness, foul water, a new coin, a forbidden teaching |
| `Travel`, `Account` | A journey the history recorded, by a traveller or by a merchant |
| `Will` | Somebody who died soon after |
| `Report` | A battle won or lost, a siege, a revolt, a sickness |
| `Petition` | A sack, a fire, a famine, a thinning road, an empty mine |

## 2. How many, and which

20 papers, and 3 more for every 50 years, up to 90. They are taken one at a time. Each time, the next is one of the kind, situation,
realm and half century that have had least, with some luck. In every situation the gravest events are candidates, and so are 24
spread over the whole history, because small lives leave papers too. Nobody writes two, and no event is told twice, except in a
pair.

A pair is two papers on the same matter, such as a petition and its reply, a peace and what a signer wrote home, or two
commanders after one battle. `answersTo` links them.

## 3. The words

The engine never writes a sentence. It picks the names of passages, and the viewer has each passage whole, in English and in French.
Nothing is put together from halves of sentences. A paper has an opening, a few passages on its matter and a close.

Each passage may ask for something: a detail of the event (a town taken by storm), or something about the author (hot-tempered,
devout, learned, grieving, wounded, unable to write). A passage that asks for more and gets it is preferred to a plain one, and one that has already
been used is put off. Two generals therefore do not write alike.

Years are counted as the author would: by reign in a monarchy or a republic, from the founding of its faith in a theocracy,
since the last bad year in a chiefdom, or from the founding of the town. The common year stands beside it.

## 4. What the author leaves out

A paper may lie, and the viewer never lets it do so alone. Beside it stand the events as the chronicle has them, and one line, named by
`bend`: the report says 120 dead and the chronicle 213; the office was never given back; the author died two years later. If
the chronicle holds nothing against a paper, the line says so.

Some things in a paper are the author's own voice and are not in the chronicle: the prices of an account, a borrowed cloak, the
weather on a road. They never name a person, a town or an event that is not in the world. No other feature may
read them as facts.

## 5. Where it is

A paper went to its addressee. It is kept in the last year by a descendant, a house of letters or the council of that town. If
the town is empty, half of the papers were carried to a house of letters of the same realm and the rest lie in the ruin.

Water, fire and tearing need a reason: a fire, a sack or a flood of the place that kept it, or the years in a ruin. A gap takes some words
out of one passage and never a name from the heading. A copy has a note by its copyist.

## 6. The peoples an author wrote

Without `free-peoples` no paper is by, to or about a written people, its towns or its people, and none is kept by them. In
a world where every realm is written, there are no papers.

## 7. Figures

| World (`--with all`) | Papers | In the file | Words in one, English |
|---|---|---|---|
| Seed 7, 500 years | 50 | 31 KB | 69 to 154 |
| Seed 11, 1000 years | 80 | 48 KB | 76 to 175 |

The papers of the first took about 0.4 s of a run of 34 s. Every draw is a fork of `world.Root` named `papers`, so nothing else moves.

## 8. Adding a passage

Add its name in `PaperLines.cs` with what it asks for, and the passage in both language files. `{author}`, `{to}` and the other slots are
the keys of `names`, `numbers` and `words`. In French, `{le:x}`, `{de:x}` and `{a:x}` put the right article, and `{author|il|elle}`
agrees with the person. `PapersTests` and `papers.test.ts` check that every name has its words and every slot its value.
