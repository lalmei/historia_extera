import assert from 'node:assert/strict';
import test from 'node:test';
import { phrase } from './i18n/french.ts';
import { getNarrationTemplates } from './i18n/narration.ts';
import { translationsIn } from './i18n/translations.ts';
import { narrateText } from './narrate.ts';
import { GOOD_LABELS, realmPrices, townPrices, widestGap } from './prices.ts';
import type { World } from './store.ts';
import type { HistoryEvent } from './types.ts';
import { companiesFor, helpersIn, HOMAGE_CAUSE_LABELS, HOMAGE_END_LABELS, oathsOf, overlordsAt, STANDING_LABELS } from './vassals.ts';

const names: Record<string, string> = {
  'civ:1': 'Dunmere', 'civ:2': 'Arlow', 'set:1': 'Corrin', 'war:1': 'War of Tallow', 'fig:1': 'Ada', 'fig:2': 'Tobbin',
};
const told = (language: string, event: Partial<HistoryEvent>, viewpoint?: string) => narrateText(
  { id: 1, year: 40, day: 90, significance: 'Notable', ...event } as HistoryEvent,
  getNarrationTemplates(translationsIn('en', 'narration'), language),
  (id) => language === 'fr' && id === 'war:1' ? 'Guerre de Tallow' : names[id] ?? id,
  viewpoint,
);

test('dear years, coins, oaths and companies are told in both languages', () => {
  const cases: [Partial<HistoryEvent>, string, string][] = [
    [{ kind: 'DearYear', subject: 'civ:1', data: { good: 'bread', times: 'twice', cause: 'after a poor harvest' } },
      'A dear year in Dunmere: bread cost twice its usual price, after a poor harvest.',
      'Dunmere connaît une année chère : le pain coûte deux fois son prix habituel, après une mauvaise récolte.'],
    [{ kind: 'CoinDebased', subject: 'civ:1', data: { ruler: 'Ada', worth: 'two thirds of what it had been', cause: 'to pay for the war' } },
      'Ada of Dunmere put less silver in the coin, and it was soon worth two thirds of what it had been, to pay for the war.',
      'Sous Ada, Dunmere met moins d’argent dans sa monnaie, qui ne vaut bientôt plus que les deux tiers de sa valeur, pour payer la guerre.'],
    [{ kind: 'CoinReformed', subject: 'civ:1', data: { ruler: 'Ada', years: '12 years' } },
      'Ada of Dunmere called in the bad coin and struck good silver again, after 12 years.',
      'Sous Ada, Dunmere retire la mauvaise monnaie et frappe de nouveau du bon argent, après 12 ans.'],
    [{ kind: 'MarketRuined', subject: 'set:1', object: 'fig:2', data: { cause: 'its roads closed by war' } },
      'The market of Corrin was ruined, its roads closed by war, and Tobbin lost everything with it.',
      'Le marché de Corrin est ruiné, ses routes fermées par la guerre ; Tobbin y perd tout.'],
    [{ kind: 'HomageSworn', subject: 'civ:1', object: 'civ:2', extra: ['war:1', 'fig:1'], data: { ruler: 'Ada' } },
      'Ada of Dunmere swore homage to Arlow after the War of Tallow, and owed it tribute from then on.',
      'Sous Ada, Dunmere prête hommage à Arlow après la Guerre de Tallow, et lui doit désormais un tribut.'],
    [{ kind: 'TributeRefused', subject: 'civ:1', object: 'civ:2', data: { ruler: 'Ada', years: '30 years', cause: 'having paid long enough' } },
      'Ada of Dunmere refused Arlow its tribute, after 30 years, having paid long enough.',
      'Sous Ada, Dunmere refuse son tribut à Arlow, après 30 ans, estimant avoir assez payé.'],
    [{ kind: 'VassalFreed', subject: 'civ:1', object: 'civ:2', data: { years: '30 years', cause: 'when its overlord fell' } },
      'Dunmere was no longer the vassal of Arlow, after 30 years, when its overlord fell.',
      'Dunmere n’est plus vassal d’Arlow, après 30 ans, à la chute de son suzerain.'],
    [{ kind: 'VassalAnnexed', subject: 'civ:1', object: 'civ:2', data: { years: '30 years', cause: 'its throne having no heir' } },
      'Arlow took Dunmere, its vassal for 30 years, into its own realm, its throne having no heir.',
      'Arlow réunit Dunmere, son vassal depuis 30 ans, à ses propres terres, son trône étant sans héritier.'],
    [{ kind: 'CompanyRaised', subject: 'set:1', object: 'fig:2', extra: ['war:1'], data: { company: 'the Grey Company of Corrin', men: '300' } },
      'The Grey Company of Corrin was raised at Corrin under Tobbin, 300 soldiers left over from the War of Tallow.',
      'La Compagnie grise de Corrin se forme à Corrin sous Tobbin, avec 300 soldats que laisse la Guerre de Tallow.'],
    [{ kind: 'CompanyHired', subject: 'civ:1', object: 'war:1', extra: ['fig:2'], data: { company: 'the Lost Banner of Corrin' } },
      'Dunmere took the Lost Banner of Corrin into its pay under Tobbin in the War of Tallow.',
      'Dunmere prend la Bannière perdue de Corrin à sa solde, sous Tobbin, dans la Guerre de Tallow.'],
    [{ kind: 'CompanyTurnedRobber', subject: 'set:1', object: 'civ:1', data: { company: 'the Winter Company of Corrin' } },
      'The Winter Company of Corrin took to robbing the roads around Corrin, left unpaid by Dunmere.',
      'La Compagnie d’hiver de Corrin se met à piller les routes autour de Corrin, faute d’être payée par Dunmere.'],
    [{ kind: 'CompanyDisbanded', subject: 'set:1', data: { company: 'the Iron Company of Corrin', years: '9 years', cause: 'hunted down by the levies of Arlow' } },
      'The Iron Company of Corrin broke up at Corrin after 9 years, hunted down by the levies of Arlow.',
      'La Compagnie de fer de Corrin se disperse à Corrin après 9 ans, traquée par les levées d’Arlow.'],
  ];
  const labels = translationsIn('fr', 'eventLabels');
  for (const [event, english, french] of cases) {
    assert.equal(told('en', event), english);
    assert.equal(told('fr', event), french);
    assert.ok(labels[event.kind!], event.kind!);
  }
  assert.equal(
    told('fr', { kind: 'CompanyRaised', subject: 'set:1', object: 'fig:2', data: { company: 'the Old Company of Corrin', men: '90' } }, 'fig:2'),
    'Forme la Vieille Compagnie de Corrin à Corrin.');
});

test('every word of the panels has its French', () => {
  const common = translationsIn('fr', 'common');
  for (const label of [GOOD_LABELS, HOMAGE_CAUSE_LABELS, HOMAGE_END_LABELS, STANDING_LABELS].flatMap((one) => Object.values(one))) {
    assert.ok(Object.hasOwn(common, label), label);
  }
  assert.equal(phrase('fr', 'company', 'the Red Company of Corrin'), 'la Compagnie rouge de Corrin');
});

const world = {
  export: {
    meta: { startYear: 1, endYear: 100 },
    features: {
      markets: {
        goods: ['Grain', 'Metal'],
        realms: [{ realmId: 'civ:1', fromYear: 5, prices: [[100, 200], [90, 95]], shortages: [{ good: 'Grain', from: 6 }] }],
      },
      vassals: {
        homages: [
          { vassalId: 'civ:1', overlordId: 'civ:2', since: 10, until: 40, cause: 'Beaten', end: 'Freed' },
          { vassalId: 'civ:3', overlordId: 'civ:2', since: 60, cause: 'Afraid' },
        ],
        calls: [{ warId: 'war:1', realmId: 'civ:1', forId: 'civ:2', asVassal: true }],
        companies: [
          { name: 'Grey Company of Corrin', originId: 'civ:1', contracts: [{ employerId: 'civ:2', warId: 'war:1', from: 20, unpaid: true }] },
          { name: 'Red Company of Corrin', originId: 'civ:3' },
        ],
      },
    },
  },
} as unknown as World;

test('prices are read by year, and a route knows which end was dearer', () => {
  const [grain] = realmPrices(world, world.export.features!.markets!.realms![0]);
  assert.deepEqual(grain.lines[0].years, [5, 6]);
  assert.deepEqual(grain.scarce, [{ from: 6, to: 100 }]);

  const stories = townPrices(world, [
    { townId: 'set:1', years: [3, 5, 10, 15], prices: [[300, 100, 100, 100], [80, 80, 80, 80]] },
    { townId: 'set:2', years: [5, 10, 15], prices: [[105, 100, 110], [120, 120, 120]] },
  ], 5, 10);
  assert.deepEqual(stories[0].lines[0], { years: [5, 10], values: [100, 100] });
  assert.deepEqual(widestGap(stories), { good: 'Metal', dearer: 1, percent: 50 });
  assert.equal(widestGap([stories[0]]), undefined, 'a few hundredths are no gap');
});

test('oaths, calls and pay are found from either side', () => {
  assert.deepEqual([...overlordsAt(world, 39)], [['civ:1', 'civ:2']]);
  assert.deepEqual([...overlordsAt(world, 40)], []);
  assert.deepEqual([...overlordsAt(world, 99)], [['civ:3', 'civ:2']]);
  assert.equal(oathsOf(world, 'civ:2').length, 2);
  assert.deepEqual(companiesFor(world, 'civ:2').map((one) => one.name), ['Grey Company of Corrin']);

  const { calls, hired } = helpersIn(world, 'war:1');
  assert.equal(calls.length, 1);
  assert.deepEqual(hired.map(({ employerId, unpaid }) => [employerId, unpaid]), [['civ:2', true]]);

  const plain = { export: { meta: {} } } as unknown as World;
  assert.equal(overlordsAt(plain, 10).size, 0);
  assert.deepEqual(helpersIn(plain, 'war:1'), { calls: [], hired: [] });
});
