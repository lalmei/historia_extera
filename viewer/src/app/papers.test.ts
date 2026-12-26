import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bendLine, goodRows, isPaperAbout, keptLine, paperPlainText, paperText, plainParts, stateLine, type Paper, type PaperWorld,
} from './features/papers.ts';
import en from './i18n/lang/en.json' with { type: 'json' };
import fr from './i18n/lang/fr.json' with { type: 'json' };

const names: Record<string, string> = {
  'fig:1': 'Orla', 'fig:2': 'Ambert', 'set:1': 'Marrow', 'set:2': 'Ambry', 'civ:1': 'Tolm', 'civ:2': 'Essan',
  'art:1': 'Couronne de Tobbin', 'war:1': 'Guerre de Marrow', 'reg:1': 'Fenmark', 'reg:2': 'Ostrel', 'lib:1': 'Bibliothèque de Marrow',
};
const world: PaperWorld = { nameOf: (id) => names[id] ?? id, sexOf: (id) => (id === 'fig:1' ? 'Female' : id.startsWith('fig') ? 'Male' : undefined) };
const paper: Paper = {
  kind: 'Letter', case: 'Letter.Grief', year: 212, day: 3, season: 'Winter', dating: 'Reign', datingCount: 1,
  authorId: 'fig:1', toId: 'fig:2', placeId: 'set:2', realmId: 'civ:1',
  lines: ['open.close.Clerk', 'Letter.Grief.fact.Grown', 'Letter.Grief.house.Dog', 'close.close.Door'],
  names: { author: 'fig:1', to: 'fig:2', gone: 'fig:2', by: 'fig:1' }, numbers: { years: 20, cut: 2 }, words: { byTitle: 'Regent' },
  eventIds: [4], bend: 'WillSoon', keeper: 'House', keptAt: 'set:1', keptBy: 'lib:1',
};
const say = (language: 'en' | 'fr', of: Paper) => paperText(language, world, of).lines.map((line) => plainParts(line.parts, world));

test('it agrees with whoever writes, and joins the French articles', () => {
  const text = paperText('fr', world, paper);
  assert.equal(plainParts(text.dated, world), 'Ambry, le 3e jour de l’hiver, 1re année de la régente Orla (an 212)');
  assert.match(say('fr', paper)[0], /^Ambert, tu diras .* Je vis assise parmi/);
  assert.match(say('fr', paper)[1], /^Ambert est mort, à 20 ans\./);
  assert.match(say('fr', paper)[2], /Je suis la seule/);
  assert.equal(plainParts(keptLine('fr', world, paper), world), 'Dans la Bibliothèque de Marrow, à Marrow.');
  assert.equal(plainParts(paperText('en', world, paper).dated, world), 'Ambry, the 3rd day of winter, the 1st year of Regent Orla (year 212)');
  const lost: Paper = { ...paper, kind: 'Notice', case: 'Notice.Lost', authorId: 'set:2', lines: ['Notice.Lost.fact.Sack'], names: { author: 'set:2', thing: 'art:1' }, bend: 'ThingNever' };
  assert.match(say('fr', lost)[0], /^Perdue : la Couronne de Tobbin\./);
  assert.match(plainParts(bendLine('fr', world, lost), world), /pas retrouvée/);
});

test('fire takes the end and the name, water a few words, and a copy keeps all', () => {
  const burnt = paperText('en', world, { ...paper, damage: 'Burnt' });
  assert.equal(burnt.lines.length, paper.lines.length - 1);
  assert.match(plainParts(burnt.lines.at(-1)!.parts, world), /\[the rest is burned\]$/);
  assert.equal(burnt.signed.length, 0);
  assert.match(say('en', { ...paper, damage: 'Damp' })[2], /\S \[unreadable\] \S/);
  const copied = paperText('en', world, { ...paper, damage: 'Copied2', numbers: { ...paper.numbers, copied: 300 } });
  assert.deepEqual(copied.lines, paperText('en', world, paper).lines);
  assert.ok(copied.note);
  assert.match(plainParts(stateLine('en', world, { ...paper, damage: 'Copied2', numbers: { copied: 300 } }), world), /year 300/);
});

test('a treaty has numbered clauses and two seals, and an account its sums', () => {
  const treaty: Paper = {
    ...paper, kind: 'Treaty', case: 'Treaty.Peace', authorId: 'fig:2', toId: 'fig:1', lines: ['Treaty.Peace.open.Rulers', 'Treaty.Peace.quiet.Blow', 'Treaty.Peace.even.Keep', 'close.treaty.Hands'],
    names: { author: 'fig:2', to: 'fig:1', by: 'fig:2' }, words: { authorTitle: 'King', toTitle: 'Queen', byTitle: 'King' },
  };
  const text = paperPlainText('fr', world, treaty);
  assert.match(text, /^Entre le roi Ambert et la reine Orla/m);
  assert.match(text, /^1\. .*\n\n2\. /m);
  assert.match(text, /Sceau du roi Ambert\nSceau de la reine Orla/);
  const rows = goodRows('en', { ...paper, goods: [{ good: 'Salt', count: 4, price: 1200 }, { good: 'Toll', count: 0, price: -9 }] });
  assert.deepEqual(rows.map((row) => [row.count, row.got, row.paid]), [['4', '1,200', ''], ['', '', '9']]);
});

test('it is found by its writer, its reader and its subject, and not by the ruler it is dated by', () => {
  assert.deepEqual(['fig:1', 'fig:2', 'civ:1', 'set:1'].map((id) => isPaperAbout(paper, id as Paper['authorId'])), [true, true, true, true]);
  assert.equal(isPaperAbout({ ...paper, names: { author: 'fig:2', by: 'fig:1' } }, 'fig:1'), false);
});

test('both languages have the same lines, and leave no slot unfilled', () => {
  const keys = (value: unknown, at = ''): string[] => (typeof value === 'object' && value
    ? Object.entries(value).flatMap(([key, inner]) => keys(inner, `${at}.${key}`)) : [at.slice(1)]);
  assert.deepEqual(keys(fr.papers).sort(), keys(en.papers).sort());
  const slots = ['author', 'to', 'by', 'mourned', 'rival', 'child', 'wed', 'gone', 'winner', 'target', 'leader', 'member', 'one', 'other', 'who', 'foe', 'heir',
    'second', 'spouse', 'friend'].map((slot) => [slot, 'fig:1']);
  const towns = ['town', 'town1', 'town2', 'dest', 'partner', 'back', 'missed'].map((slot) => [slot, 'set:2']);
  const every: Paper = {
    ...paper,
    names: {
      ...Object.fromEntries([...slots, ...towns]), realm: 'civ:1', toRealm: 'civ:2', enemy: 'civ:2', owner: 'civ:1', faith: 'civ:1', land: 'reg:1', land2: 'reg:2',
      war: 'war:1', next: 'war:1', battle: 'war:1', relic: 'art:1', thing: 'art:1', book: 'art:1', house: 'lib:1',
    },
    numbers: Object.fromEntries(['age', 'years', 'later', 'told', 'dead', 'ours', 'foes', 'foesTold', 'killed', 'days', 'more', 'all', 'until', 'times', 'truce',
      'buried', 'lost', 'gain', 'named', 'living', 'copied', 'cut'].map((slot) => [slot, 3])),
    words: {
      claim: 'nobody comes back', reading: 'that it returns every 70 years', metal: 'iron', water: 'the river water', part: 'a whole quarter',
      worth: 'two thirds of what it had been', plague: 'Red Death', cause: 'poison', death: 'poison', way: 'thirst at sea', office: 'Governor', casus: 'Border',
    },
  };
  for (const language of ['en', 'fr'] as const) {
    for (const key of keys((language === 'en' ? en : fr).papers.lines)) {
      const text = say(language, { ...every, lines: [key, key] })[0];
      assert.doesNotMatch(text, /[{}|]|undefined| {2}|—|^\p{Ll}/u, `${language} ${key}: ${text}`);
      if (language === 'fr') assert.doesNotMatch(text, /\b(?:de|que|le|la) (?:Ambry|Orla|Essan)\b.*\b[dq]e [AEIO]|'/, `${key}: ${text}`);
    }
    for (const bend of keys((language === 'en' ? en : fr).papers.bend)) {
      const text = plainParts(bendLine(language, world, { ...every, bend }), world);
      assert.doesNotMatch(text, /[{}|]|undefined|—/, `${language} ${bend}: ${text}`);
    }
  }
});
