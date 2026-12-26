import assert from 'node:assert/strict';
import { test } from 'node:test';
import { conflictLine, conflictsAbout, conflictsOf, leversOf, mayOf, type Conflict } from './conflicts.ts';
import { plainLine, type TaleWorld } from './features/legends.ts';
import {
  aimLine, clueLine, endLine, groupName, groupsAt, leadLine, secretLine, trailsAt,
  type ExportSecrets, type HiddenGroup, type Secret, type SecretKind,
} from './features/secrets.ts';
import en from './i18n/lang/en.json' with { type: 'json' };
import fr from './i18n/lang/fr.json' with { type: 'json' };
import type { Language, LinkedPart } from './i18n/translations.ts';
import type { World } from './store.ts';

const names: Record<string, string> = {
  'fig:1': 'Orla', 'fig:2': 'Tobbin', 'fig:3': 'Edda', 'set:1': 'Marrow', 'set:2': 'Ambry', 'civ:1': 'Aans', 'civ:2': 'Bens',
};
const world: TaleWorld = {
  nameOf: (id) => names[id] ?? id, sexOf: (id) => (id === 'fig:1' || id === 'fig:3' ? 'Female' : 'Male'), isEmpty: () => false,
};
const group: HiddenGroup = { kind: 'Brotherhood', key: 'LeftGlove', name: 'the Left Glove', townId: 'set:2', aim: 0, year: 90, endedYear: 130, end: 'Uncovered' };
const secret: Secret = {
  kind: 'Murder', year: 100, placeId: 'set:1', subjectId: 'fig:1', whoId: 'fig:2', otherId: 'civ:2', truth: 'Warned', liarId: 'fig:3', cover: 0,
  clues: [
    { kind: 'Kin', line: 0, atId: 'fig:3', whoId: 'fig:3', aboutId: 'fig:1', year: 100 },
    { kind: 'Tell', line: 0, atId: 'set:1', year: 100 },
  ],
  next: 1,
};
const made: ExportSecrets = { groups: [group], all: [secret, { ...secret, year: 120, group: 0, truth: 'GroupThree', next: undefined }] };
const text = (parts: LinkedPart[] | null) => plainLine(parts ?? [], world);
const UNFILLED = /[{}]|^(title|truth|cover|clue|tell|lead|aim|end|open|lever)\.|undefined/;

test('what is read before the truth does not name who did it', () => {
  for (const language of ['en', 'fr'] as const) {
    const before = [
      secretLine(language, world, made, secret, 'title'), secretLine(language, world, made, secret, 'cover'),
      ...secret.clues.map((clue) => clueLine(language, world, made, secret, clue)),
    ].map(text).join(' ');
    assert.doesNotMatch(before, /Tobbin/);
    assert.match(text(secretLine(language, world, made, secret, 'truth')), /Tobbin/);
  }
  assert.match(text(secretLine('fr', world, made, made.all![1], 'truth')), /du Gant gauche/);
  assert.equal(groupName('fr', group), 'le Gant gauche');
});

test('a clue is found on the page of whoever holds it, and leads on', () => {
  assert.deepEqual(trailsAt(made, 'fig:3').map(({ index, clue }) => [index, clue?.kind]), [[0, 'Kin'], [1, 'Kin']]);
  // The one who did it is not told on their own page.
  assert.deepEqual(trailsAt(made, 'fig:2'), []);
  assert.deepEqual(trailsAt(undefined, 'fig:3'), []);
  assert.deepEqual(groupsAt(made, 'set:2'), [group]);
  assert.match(text(leadLine('en', world, made, secret, 1)), /120/);
  assert.equal(leadLine('en', world, made, made.all![1], 1), null);
});

const keys = (value: unknown, at = ''): string[] => (typeof value === 'object' && value
  ? Object.entries(value).flatMap(([key, inner]) => keys(inner, `${at}.${key}`)) : [at]);

test('both languages have the same lines, and leave no slot unfilled', () => {
  assert.deepEqual(keys(fr.secrets).sort(), keys(en.secrets).sort());
  for (const language of ['en', 'fr'] as Language[]) {
    const words = (language === 'en' ? en : fr).secrets as unknown as Record<string, Record<string, Record<string, string>>>;
    const said = (where: string, parts: LinkedPart[] | null) => {
      const line = text(parts);
      assert.ok(line.trim(), where);
      assert.doesNotMatch(line, UNFILLED, `${language} ${where}: ${line}`);
      assert.doesNotMatch(line, /—|\bde (le|les) |\bà (le|les) /, `${language} ${where}: ${line}`);
    };
    for (const kind of Object.keys(words.truth) as SecretKind[]) {
      for (const truth of Object.keys(words.truth[kind])) {
        const one: Secret = { ...secret, kind, truth, group: 0 };
        for (const slot of ['title', 'truth'] as const) said(`${kind}.${truth}.${slot}`, secretLine(language, world, made, one, slot));
        for (const cover of [0, 1, 2]) said(`${kind}.cover`, secretLine(language, world, made, { ...one, cover }, 'cover'));
        if (words.tell[kind][truth]) said(`tell.${kind}.${truth}`, clueLine(language, world, made, one, secret.clues[1]));
      }
    }
    for (const kind of Object.keys(words.clue)) {
      Object.keys(words.clue[kind]).forEach((line) => {
        const clue = { ...secret.clues[0], kind, line: Number(line) };
        const one = { ...secret, group: 0, clues: [clue, clue] };
        said(`clue.${kind}.${line}`, clueLine(language, world, made, one, clue));
        for (const year of [100, 101]) said(`lead.${kind}`, leadLine(language, world, made, { ...one, year }, 0));
      });
    }
    for (const kind of Object.keys(words.aim) as HiddenGroup['kind'][]) {
      for (const aim of Object.keys(words.aim[kind])) said(`aim.${kind}`, aimLine(language, world, { ...group, kind, aim: Number(aim) }));
    }
    for (const end of ['DiedOut', 'Uncovered', 'Scattered', undefined] as const) said(`end.${end}`, endLine(language, world, { ...group, end }));
  }
});

/** Two realms with a war between them, and no more than the readers of a world need. */
function small(over: object = {}): World {
  const realm = (id: string, relations: object[] = []) => ({ id, name: names[id], relations, allies: [], rulerIds: [], endedYear: undefined });
  const town = (id: string, civilizationId: string) => ({
    id, name: names[id], civilizationId, foundedBy: civilizationId, foundedYear: 1, population: 900, regionId: 'reg:1', isFortified: false,
  });
  const data = {
    meta: { startYear: 0, endYear: 200 }, civilizations: [realm('civ:1'), realm('civ:2')], settlements: [town('set:1', 'civ:1'), town('set:2', 'civ:2')],
    wars: [{ id: 'war:1', aggressorId: 'civ:1', defenderId: 'civ:2', startYear: 190, cause: 'BorderDispute' }],
    figures: [], events: [], tradeRoutes: [], artifacts: [], religions: [], ...over,
  };
  const byId = new Map([...data.civilizations, ...data.settlements].map((one) => [one.id, one]));
  return {
    export: data, byId, nameOf: (id: string) => names[id] ?? id, eventsFor: () => [],
    timeline: { holdingAt: () => undefined, realmAt: () => undefined },
  } as unknown as World;
}

test('a war that goes on is an open conflict of both realms', () => {
  const at = small();
  const [war] = conflictsOf(at);
  assert.equal(war.kind, 'War');
  assert.deepEqual(conflictsAbout(at, 'civ:2'), [war]);
  assert.deepEqual(conflictsAbout(at, 'set:1'), []);
  assert.match(text(conflictLine('en', at, war, 'why')), /190, over a frontier/);
  assert.match(text(leversOf('en', at, war, 'a')[0]), /one town, and 900 people/);
});

test('what may happen is only ever a possibility, three at a time', () => {
  for (const language of ['en', 'fr'] as const) {
    const open = (language === 'en' ? en : fr).secrets.open as unknown as Record<string, { may: Record<string, string> }>;
    for (const [kind, { may }] of Object.entries(open)) {
      for (const line of Object.values(may)) {
        assert.match(line, language === 'en' ? /\b(may|might|could|would)\b/ : /(rait|raient)\b/, `${kind}: ${line}`);
      }
      for (const year of [100, 101, 102, 103]) {
        const one: Conflict = {
          kind, weight: 1, a: 'fig:1', b: 'fig:2', c: 'set:1', d: 'set:2', year, n: 3, claim: 'x', company: { name: 'Grey Hand', men: 40 }, eventIds: [],
        };
        const lines = mayOf(one);
        assert.equal(new Set(lines).size, 3);
        for (const slot of ['title', 'a', 'b', 'why', ...lines] as const) {
          assert.doesNotMatch(text(conflictLine(language, { byId: new Map(), nameOf: world.nameOf } as unknown as World, one, slot)), UNFILLED, `${language} ${kind} ${slot}`);
        }
      }
    }
  }
});
