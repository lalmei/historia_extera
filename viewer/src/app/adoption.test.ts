import assert from 'node:assert/strict';
import test from 'node:test';
import { adoptedFile, adoptedFileName, dateOf, pieceOf, type Piece } from './adoption.ts';
import { between } from './between.ts';
import type { World } from './store.ts';
import type { HistoryEvent } from './types.ts';

const END = 200;
const people = (id: string, n: number) =>
  ({ id, name: id, civilizationId: `civ:${n}`, cultureId: `cul:${n}`, provisional: false, eras: [], facts: [] });
const realm = (n: number, relations: object[] = [], allies: object[] = []) =>
  ({ id: `civ:${n}`, name: `R${n}`, cultureId: `cul:${n}`, foundedYear: 1, relations, allies });

const wars = [
  { id: 'war:0', cause: 'Conquest', outcome: 'AggressorVictory', startYear: 100, endYear: 105, aggressorId: 'civ:0', defenderId: 'civ:1', attackers: ['civ:0'], defenders: ['civ:1'], battleIds: [] },
  { id: 'war:1', cause: 'RelicClaim', outcome: 'Ongoing', startYear: 198, aggressorId: 'civ:1', defenderId: 'civ:0', attackers: ['civ:1'], defenders: ['civ:0'], battleIds: [] },
  { id: 'war:2', cause: 'Conquest', outcome: 'Stalemate', startYear: 120, endYear: 121, aggressorId: 'civ:2', defenderId: 'civ:0', attackers: ['civ:2', 'civ:1'], defenders: ['civ:0'], battleIds: [] },
];
const towns = [
  { id: 'set:0', name: 'Dunmere', foundedBy: 'civ:0', civilizationId: 'civ:0', foundedYear: 1, x: 1, z: 2 },
  { id: 'set:1', name: 'Harrow', foundedBy: 'civ:0', civilizationId: 'civ:0', foundedYear: 50, abandonedYear: 90, x: 3, z: 4 },
  { id: 'set:2', name: 'Sorrel', foundedBy: 'civ:0', civilizationId: 'civ:1', foundedYear: 60, x: 5, z: 6 },
];
const figures = [
  { id: 'fig:0', name: 'Quell II', sex: 'Female', cultureId: 'cul:0', civilizationId: 'civ:0', birthYear: 40, deathYear: 95, titles: [{ kind: 'Ruler', civilizationId: 'civ:0', fromYear: 70, toYear: 95 }, { kind: 'Ruler', civilizationId: 'civ:0', fromYear: 96, toYear: 97 }] },
  { id: 'fig:1', name: 'Linnet', sex: 'Male', cultureId: 'cul:1', civilizationId: 'civ:0', birthYear: 50, titles: [] },
];
let next = 0;
const event = (kind: string, year: number, values: Partial<HistoryEvent> = {}): HistoryEvent =>
  ({ id: next++, year, day: 0, kind, significance: 'Notable', ...values });

const events = [
  event('FigureMarried', 72, { subject: 'fig:0', object: 'fig:1' }),
  event('AllianceFormed', 80, { subject: 'civ:0', object: 'civ:1' }),
  event('AllianceBroken', 90, { subject: 'civ:0', object: 'civ:1' }),
  event('WarDeclared', 100, { subject: 'civ:0', object: 'civ:1', location: 'war:0' }),
  event('RegionCeded', 105, { subject: 'reg:0', object: 'civ:0' }),
  event('RegionCeded', 105, { subject: 'reg:1', object: 'civ:0' }),
  event('WarEnded', 105, { subject: 'war:0' }),
  event('RegionCeded', 121, { subject: 'reg:1', object: 'civ:1' }),
];
const holdings: Record<string, { owner: string; since: number; until?: number }[]> = {
  'reg:0': [{ owner: 'civ:1', since: 1, until: 105 }, { owner: 'civ:0', since: 105 }],
  'reg:1': [{ owner: 'civ:1', since: 1, until: 105 }, { owner: 'civ:0', since: 105, until: 121 }, { owner: 'civ:1', since: 121 }],
};
const realms = [
  realm(0, [{ civilizationId: 'civ:1', opinion: -0.2, truceUntilYear: 210 }]),
  realm(1, [{ civilizationId: 'civ:0', opinion: -0.7 }]),
  realm(2),
];
const world = {
  export: {
    meta: { seed: 7, configHash: 'abc', startYear: 1, endYear: END },
    authored: { peoples: [people('a', 0), people('b', 1)], schedule: [], canon: [], canonEvents: [], scheduled: [], scheduledEvents: [] },
    civilizations: realms, wars, events, tradeRoutes: [],
  },
  byId: new Map<string, unknown>([...realms, ...wars, ...towns, ...figures].map((one) => [one.id, one])),
  timeline: {
    realmAt: (town: string) => towns.find((one) => one.id === town)?.civilizationId,
    historyOf: (region: string) => holdings[region] ?? [],
    holdingAt: (region: string) => holdings[region]?.at(-1),
  },
} as unknown as World;

const piece = (one: HistoryEvent): Piece | undefined => pieceOf(world, one, () => 'It was told.', (name) => `Reign of ${name}.`);

test('a year is counted back from the end the way the engine reads it', () => {
  // HistoryLock.YearOf: min(end, end + date + 1).
  for (const year of [1, 50, END - 1, END]) assert.equal(Math.min(END, END + dateOf(END, year) + 1), year);
  assert.equal(dateOf(END, END), 0);
});

test('a war comes back with its cause and its peace, from either end', () => {
  const declared = piece(events[3])!;
  assert.deepEqual(declared.facts.map(({ kind, at, with: other, over }) => [kind, at, other, over]),
    [['War', -101, 'b', 'Conquest'], ['Peace', -96, 'b', undefined]]);
  const file = adoptedFile(world, [declared, piece(events[6])!]);
  assert.equal(file.facts.a.length, 2, 'ticked at both ends, it is one war');
});

test('a war over a relic comes back without a cause the pack would refuse', () => {
  const [fact, ...rest] = piece(event('WarDeclared', 198, { subject: 'civ:1', object: 'civ:0', location: 'war:1' }))!.facts;
  assert.equal(fact.over, undefined);
  assert.deepEqual(rest, []);
});

test('a town comes back with its end, unless it came with the people or was conquered', () => {
  const founded = (subject: string, year: number) => piece(event('SettlementFounded', year, { subject, object: 'civ:0' }))!;
  assert.deepEqual(founded('set:1', 50).facts.map(({ kind, at, name, x }) => [kind, at, name, x]),
    [['TownFounded', -151, 'Harrow', 3], ['TownLost', -111, 'Harrow', undefined]]);
  assert.equal(founded('set:0', 1).facts[0].kind, 'Text');
  assert.equal(founded('set:2', 60).facts[0].kind, 'Text');
});

test('a reign ends the year before the next begins, under a name without its number', () => {
  const [fact] = piece(event('RulerCrowned', 70, { subject: 'fig:0', object: 'civ:0' }))!.facts;
  assert.deepEqual([fact.kind, fact.from, fact.to, fact.name, fact.age, fact.dies, fact.text],
    ['Ruler', -131, -107, 'Quell', 30, -106, 'Reign of Quell II.']);
  const brief = piece(event('RulerCrowned', 96, { subject: 'fig:0', object: 'civ:0' }))!;
  assert.equal(brief.facts[0].kind, 'Text', 'one year is too short to be held');
});

test('an alliance comes back as an instruction for as long as it lasted', () => {
  const pact = piece(events[1])!;
  assert.deepEqual(pact.facts, []);
  assert.deepEqual([pact.schedule[0].do, pact.schedule[0].from, pact.schedule[0].to], ['Alliance', -121, -111]);
});

test('what is the author’s, or touches none of their peoples, is not adopted', () => {
  assert.equal(piece(event('PlagueBegan', 40, { object: 'civ:2', data: { name: 'Ague' } })), undefined);
  const canon = { ...world, export: { ...world.export, authored: { ...world.export.authored!, canonEvents: [events[3].id] } } };
  assert.equal(pieceOf(canon, events[3], () => 'x', (name) => name), undefined);
});

test('the same choice always makes the same file', () => {
  const text = JSON.stringify(adoptedFile(world, [piece(events[3])!]));
  assert.equal(adoptedFileName(world, text), adoptedFileName(world, text));
  assert.notEqual(adoptedFileName(world, text), adoptedFileName(world, `${text} `));
});

test('a sheet holds what the two did, and only what is still open', () => {
  const sheet = between(world, realms[0] as never, realms[1] as never);
  assert.equal(sheet.first?.kind, 'FigureMarried');
  assert.deepEqual(sheet.wars.map(({ id }) => id), ['war:0', 'war:1']);
  assert.deepEqual(sheet.sideWars.map(({ id }) => id), ['war:2']);
  assert.deepEqual(sheet.sides.map(({ relation }) => relation?.opinion), [-0.2, -0.7]);
  assert.deepEqual(sheet.sides[1].grievances.map(({ kind }) => kind), ['WarDeclared', 'RegionCeded', 'RegionCeded', 'WarEnded']);
  // The second region was won back, so only the first still rankles.
  assert.deepEqual(sheet.quarrels.map((one) => [one.kind, 'region' in one ? one.region : undefined]),
    [['war', undefined], ['land', 'reg:0'], ['truce', undefined], ['alliance', undefined]]);
});
