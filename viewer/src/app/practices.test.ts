import assert from 'node:assert/strict';
import test from 'node:test';
import { retainedWorlds } from '../../test-fixtures/worlds.ts';
import { availableLanguages, type LinkedPart } from './i18n/translations.ts';
import { readKnowledge } from './knowledge.ts';
import {
  byCraftName,
  overviewColumns,
  PRACTICES_SINCE,
  readPractices,
  silenceOf,
  tenureParts,
  townPracticeLines,
} from './practices.ts';
import { buildWorld } from './store.ts';
import type { PracticeHolding, WorldExport } from './types.ts';

const RASTER = {
  resolution: 1, minHeight: 0, maxHeight: 1, height: 'AA==', biome: 'AA==', flags: 'AA==',
};

const REALMS = [
  { id: 'civ:0', name: 'Aral', foundedYear: 1 },
  { id: 'civ:1', name: 'Beriv', foundedYear: 1 },
];

function town(id: string, regionId: string, civilizationId: string, practices?: PracticeHolding[]) {
  return { id, name: id, regionId, civilizationId, foundedYear: 1, tier: 'Town', practices };
}

function claimed(regionId: string, civ: string, year: number, kind = 'RegionClaimed') {
  return { id: year, year, kind, subject: regionId, object: civ };
}

function worldWith(input: Record<string, unknown>) {
  return buildWorld({
    schemaVersion: PRACTICES_SINCE,
    meta: { startYear: 1, endYear: 300, yearsSimulated: 300 },
    world: { raster: RASTER },
    civilizations: REALMS,
    ...input,
  } as unknown as WorldExport);
}

/** The line as a reader sees it, with each link standing as its id. */
const told = (parts: LinkedPart[]) =>
  parts.map((part) => (part.type === 'text' ? part.text : `[${part.id}]`)).join('');

test('a craft held, lost and learned again is two lines, each with its own origin', () => {
  const settlement = {
    practices: [
      { craft: 'Goldsmith', sinceYear: 144, origin: 'Followed', fromSettlementId: 'set:4', lostYear: 231, loss: 'Sacked' },
      { craft: 'Goldsmith', sinceYear: 260, origin: 'Carried', carrierId: 'fig:9', fromSettlementId: 'set:5' },
    ] as PracticeHolding[],
  };

  assert.deepEqual(
    townPracticeLines(settlement, 'en').map((line) => [line.title, told(line.parts)]),
    [
      ['Goldsmith, 144–231', 'Came along the trade route from [set:4]. Lost in the sack.'],
      ['Goldsmith, since 260', 'Brought by [fig:9] from [set:5].'],
    ],
  );
  assert.deepEqual(
    townPracticeLines(settlement, 'fr').map((line) => [line.title, told(line.parts)]),
    [
      ['Orfèvre, 144–231', 'Arrivé par la route commerciale depuis [set:4]. Perdu lors du sac.'],
      ['Orfèvre, depuis l’an 260', 'Apporté par [fig:9], depuis [set:5].'],
    ],
  );
});

test('every origin and every loss has its words in every language', () => {
  const practices: PracticeHolding[] = [];
  for (const origin of ['Founding', 'Carried', 'Followed', 'Arose', 'Neighbours'] as const) {
    for (const loss of ['Abandoned', 'Sacked', 'Decline'] as const) {
      for (const fromSettlementId of [undefined, 'set:4']) {
        const carrierId = origin === 'Carried' ? 'fig:1' : undefined;
        practices.push({ craft: 'Dyer', sinceYear: 1, origin, carrierId, fromSettlementId, lostYear: 9, loss });
      }
    }
  }

  for (const { code } of availableLanguages()) {
    for (const { parts } of townPracticeLines({ practices }, code)) {
      assert.doesNotMatch(told(parts), /origin\.|loss\.|<<|\{/);
    }
  }
});

test('two towns that came to a craft apart stay apart', () => {
  const world = worldWith({
    regions: [
      { id: 'reg:1', name: 'r1', owner: 'civ:0' },
      { id: 'reg:2', name: 'r2', owner: 'civ:1' },
    ],
    events: [claimed('reg:1', 'civ:0', 1), claimed('reg:2', 'civ:1', 1)],
    settlements: [
      town('set:1', 'reg:1', 'civ:0', [{ craft: 'Shipwright', sinceYear: 1, origin: 'Founding', lostYear: 40, loss: 'Decline' }]),
      town('set:2', 'reg:2', 'civ:1', [{ craft: 'Shipwright', sinceYear: 80, origin: 'Arose' }]),
    ],
  });

  const index = readPractices(world);
  assert.deepEqual(index.crafts, [
    { craft: 'Shipwright', span: { from: 1, to: undefined }, settlementIds: ['set:1', 'set:2'] },
  ]);
  assert.deepEqual(index.byRealm.get('civ:0')!.map((known) => known.spans), [[{ from: 1, to: 40 }]]);
  assert.deepEqual(index.byRealm.get('civ:1')!.map((known) => known.spans), [[{ from: 80, to: undefined }]]);
});

test('a town that changes realm stands under both, each for its own years', () => {
  const world = worldWith({
    regions: [
      { id: 'reg:1', name: 'r1', owner: 'civ:1' },
      { id: 'reg:2', name: 'r2', owner: 'civ:1' },
    ],
    events: [
      claimed('reg:1', 'civ:0', 1),
      claimed('reg:2', 'civ:1', 1),
      claimed('reg:1', 'civ:1', 120, 'RegionCeded'),
    ],
    settlements: [
      town('set:1', 'reg:1', 'civ:1', [{ craft: 'Dyer', sinceYear: 50, origin: 'Founding', lostYear: 200, loss: 'Sacked' }]),
      town('set:2', 'reg:2', 'civ:1', [{ craft: 'Dyer', sinceYear: 230, origin: 'Followed', fromSettlementId: 'set:1' }]),
    ],
  });

  const { byRealm } = readPractices(world);
  const [before] = byRealm.get('civ:0')!;
  const [after] = byRealm.get('civ:1')!;

  assert.deepEqual(before.spans, [{ from: 50, to: 120 }]);
  assert.deepEqual(before.tenures.map((tenure) => told(tenureParts(tenure, 'en'))), [
    '[set:1], 50–120, then left with the town',
  ]);
  // Thirty years in which no town of the realm knew it are not papered over.
  assert.deepEqual(after.spans, [{ from: 120, to: 200 }, { from: 230, to: undefined }]);
  assert.deepEqual(after.tenures.map((tenure) => told(tenureParts(tenure, 'en'))), [
    'came with [set:1], 120–200',
    '[set:2], since 230',
  ]);
});

test('a craft lost the year the town was taken never reaches the conqueror', () => {
  const world = worldWith({
    regions: [{ id: 'reg:1', name: 'r1', owner: 'civ:1' }],
    events: [claimed('reg:1', 'civ:0', 1), claimed('reg:1', 'civ:1', 90, 'RegionCeded')],
    settlements: [
      town('set:1', 'reg:1', 'civ:1', [{ craft: 'Dyer', sinceYear: 50, origin: 'Founding', lostYear: 90, loss: 'Sacked' }]),
    ],
  });

  const { byRealm } = readPractices(world);
  assert.deepEqual(byRealm.get('civ:0')![0].spans, [{ from: 50, to: 90 }]);
  assert.equal(byRealm.get('civ:1'), undefined);
});

test('a world with crafts and no readings has a Practice column to show', () => {
  const world = worldWith({
    regions: [{ id: 'reg:1', name: 'r1', owner: 'civ:0' }],
    events: [claimed('reg:1', 'civ:0', 1)],
    settlements: [town('set:1', 'reg:1', 'civ:0', [{ craft: 'Bookbinder', sinceYear: 3, origin: 'Founding' }])],
  });

  const claims = readKnowledge(world);
  const practices = readPractices(world);
  assert.equal(claims.claims.length, 0);
  assert.deepEqual(claims.columns, [], 'a craft is not filed among the claims');
  assert.deepEqual(overviewColumns(claims, practices), ['Practice']);
  assert.equal(silenceOf(practices, practices.crafts.length), undefined);
});

test('crafts are listed by name in the reader\'s language', () => {
  const crafts = [{ craft: 'Shipwright' }, { craft: 'Dyer' }, { craft: 'Goldsmith' }] as const;
  assert.deepEqual(byCraftName(crafts, 'en').map((entry) => entry.craft), ['Dyer', 'Goldsmith', 'Shipwright']);
  // Charpentier naval, Orfèvre, Teinturier.
  assert.notDeepEqual(byCraftName(crafts, 'fr'), byCraftName(crafts, 'en'));
});

test('a current world where nobody knew a craft says so, and an older file says it cannot tell', () => {
  const quiet = readPractices(worldWith({ settlements: [town('set:1', 'reg:1', 'civ:0')] }));
  assert.equal(silenceOf(quiet, 0), 'NoneKnown');

  const [{ read }] = retainedWorlds(52);
  const old = readPractices(buildWorld(read()));
  assert.deepEqual(old.crafts, []);
  assert.equal(silenceOf(old, 0), 'NotInThisFile');
});
