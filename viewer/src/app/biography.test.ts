import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  affinityAt,
  bondAt,
  buildBiographyEpisodes,
  buildConstellation,
  buildLifeArc,
  deedsOf,
  groupJourneys,
  historicalSignificance,
  knownFor,
  lifeSummary,
  plotAt,
  ripplesAfter,
  standingAt,
  standingSentence,
  tiesUntoldAt,
  undertakingAt,
  visibleMemoryAt,
  weddingYear,
  type LifeContext,
} from './biography.ts';
import { getNarrationTemplates } from './i18n/narration.ts';
import type {
  Affinity,
  BondState,
  Figure,
  FigureBond,
  HistoryEvent,
  Journey,
  Plot,
  SalientMemory,
  Undertaking,
} from './types.ts';
import { MEMORY_LABELS } from './types.ts';

test('routine journeys aggregate without swallowing a notable outcome', () => {
  const journeys: Journey[] = [
    trip(12, 'Returned'),
    trip(10, 'Returned'),
    trip(13, 'Waylaid'),
    trip(18, 'Returned'),
  ];

  const groups = groupJourneys(journeys, 15);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].journeys.map((journey) => journey.year), [10, 12]);
  assert.equal(groups[0].firstYear, 10);
  assert.equal(groups[0].lastYear, 12);
  assert.equal(groups[1].journeys[0].outcome, 'Waylaid');
});

test('separate dated itineraries remain selectable for repeated pilgrimages', () => {
  const first: Journey = {
    ...trip(205, 'Returned'),
    kind: 'Pilgrimage',
    fromSettlementId: 'set:3',
    toSettlementId: 'set:5',
    settlementIds: ['set:3', 'set:4', 'set:5'],
  };
  const second: Journey = { ...first, year: 208, settlementIds: ['set:3', 'set:7', 'set:5'] };
  const groups = groupJourneys([second, first], 208);
  assert.deepEqual(groups.map(group => group.journeys), [[first], [second]]);
});

test('plot visibility waits for public knowledge and hides a future ending', () => {
  const targetPlot = plot('Target');
  assert.equal(plotAt(targetPlot, 'fig:2', 14), undefined);
  assert.equal(plotAt(targetPlot, 'fig:2', 15)?.outcome, 'Ongoing');
  assert.equal(plotAt(targetPlot, 'fig:2', 18)?.outcome, 'Failed');

  const memberPlot = plot('Member');
  assert.equal(plotAt(memberPlot, 'fig:3', 11), undefined);
  assert.equal(plotAt(memberPlot, 'fig:3', 12), undefined);
  assert.equal(plotAt(memberPlot, 'fig:3', 15)?.outcome, 'Ongoing');

  const neverPublic = { ...memberPlot, publicYear: undefined };
  assert.equal(plotAt(neverPublic, 'fig:3', 18), undefined);
});

test('a future bond mutation is not leaked into an earlier biography', () => {
  const bond = {
    sinceYear: 4,
    lastChangedYear: 9,
    earlier: [] as BondState[],
  } as FigureBond;
  assert.equal(bondAt(bond, 8), undefined);
  assert.equal(bondAt(bond, 9), bond);
});

test('a relationship reads as it stood in the year asked for', () => {
  const tie = bond('fig:9', {
    kinds: ['Friend', 'Spouse', 'Kin'],
    sinceYear: 47,
    lastChangedYear: 71,
    lastCause: 'Bereavement',
    affection: 0.8,
    fear: 0.18,
    earlier: [
      { year: 47, kinds: [], cause: 'Friendship', sourceKind: 'AcquaintanceFormed', affection: 0.06, trust: 0.05 },
      { year: 58, kinds: ['Friend', 'Spouse'], cause: 'Marriage', sourceKind: 'FigureMarried', sourceEntityId: 'fig:35', affection: 0.62, obligation: 0.3 },
    ],
  });
  const at = (year: number) => {
    const then = bondAt(tie, year);
    return then && [then.kinds, then.lastChangedYear, then.lastCause, then.affection, then.trust, then.fear];
  };

  assert.equal(at(46), undefined);
  assert.deepEqual(at(47), [[], 47, 'Friendship', 0.06, 0.05, 0]);
  assert.deepEqual(at(57), at(47));
  // A reading the state leaves out is zero, not the reading of the state before it or of today.
  assert.deepEqual(at(58), [['Friend', 'Spouse'], 58, 'Marriage', 0.62, 0, 0]);
  assert.deepEqual(at(70), at(58));
  assert.equal(bondAt(tie, 71), tie);

  assert.equal(bondAt(tie, 60)!.lastEntityId, 'fig:35');
  assert.equal(bondAt(tie, 60)!.lastLocationId, undefined);
});

test('a friend counts as a ruler known once they rule', () => {
  const friend = person({
    id: 'fig:9',
    birthYear: 1,
    titles: [{ kind: 'Ruler', title: 'Consul', civilizationId: 'civ:1', fromYear: 60 }],
  });
  const figure = person({
    birthYear: 1,
    bonds: [bond('fig:9', {
      kinds: ['Friend'], sinceYear: 20, lastChangedYear: 80,
      earlier: [{ year: 20, kinds: ['Friend'], cause: 'Friendship', sourceKind: 'AcquaintanceFormed' }],
    })],
  });
  const ctx = context([figure, friend]);
  const known = (year: number) => historicalSignificance(figure, [], year, ctx).reasons.join(' ');

  assert.doesNotMatch(known(40), /known to/);
  assert.match(known(70), /known to 1 ruler/);
});

test('friends who married are married from the wedding', () => {
  const states: BondState[] = [
    { year: 47, kinds: ['Friend'], cause: 'Friendship', sourceKind: 'AcquaintanceFormed' },
    { year: 58, kinds: ['Friend', 'Spouse'], cause: 'Marriage', sourceKind: 'FigureMarried' },
  ];
  const widowed = bond('fig:9', { kinds: ['Friend', 'Spouse'], sinceYear: 47, lastChangedYear: 71, earlier: states });
  const newlywed = { ...widowed, lastChangedYear: 58, earlier: states.slice(0, 1) };

  assert.equal(weddingYear(widowed), 58);
  assert.equal(weddingYear(newlywed), 58);
  assert.equal(weddingYear(bond('fig:9', { kinds: ['Friend'], sinceYear: 47 })), undefined);
  // An older file offers the year the relationship began and nothing better.
  assert.equal(weddingYear({ ...widowed, earlier: [] }), 47);

  const spouse = person({ id: 'fig:9', name: 'Ainikka', birthYear: 30, deathYear: 71 });
  const figure = person({ birthYear: 28, bonds: [widowed] });
  const ctx = context([figure, spouse]);
  assert.equal(standingAt(figure, 50, ctx).household, 'unmarried');
  assert.equal(standingAt(figure, 58, ctx).household, 'married');
  assert.equal(standingAt(figure, 80, ctx).household, 'widowed');
  assert.deepEqual(
    buildLifeArc(figure, [], ctx).moments.filter((moment) => moment.kind === 'Marriage').map((moment) => moment.year),
    [58],
  );
});

test('ties are drawn as they stood, and an older file says which it cannot show', () => {
  const friend = person({ id: 'fig:9', name: 'Ainikka', birthYear: 1 });
  const earlier: BondState[] = [
    { year: 20, kinds: ['Friend'], cause: 'Friendship', sourceKind: 'AcquaintanceFormed', affection: 0.5 },
  ];
  const turned = bond('fig:9', { kinds: ['Friend', 'Enemy'], sinceYear: 20, lastChangedYear: 40, grievance: 0.7, earlier });
  const figure = person({ birthYear: 1, bonds: [turned] });
  const ctx = context([figure, friend]);

  assert.deepEqual(buildConstellation(figure, 30, ctx).map((node) => [node.tie, node.reading]), [['friend', 'held dear']]);
  assert.deepEqual(buildConstellation(figure, 40, ctx).map((node) => [node.tie, node.reading]), [['rival', 'a bitter grievance']]);
  assert.equal(tiesUntoldAt(figure, 30), false);

  const old = person({ birthYear: 1, bonds: [{ ...turned, earlier: [] }] });
  assert.deepEqual(buildConstellation(old, 30, ctx), []);
  assert.equal(tiesUntoldAt(old, 19), false);
  assert.equal(tiesUntoldAt(old, 30), true);
  assert.equal(tiesUntoldAt(old, 40), false);
});

test('future memory reinforcement and undertaking outcomes stay hidden', () => {
  const memory = { year: 6, lastReinforcedYear: 11 } as SalientMemory;
  assert.equal(visibleMemoryAt(memory, 10), false);
  assert.equal(visibleMemoryAt(memory, 11), true);

  const undertaking = {
    startYear: 8,
    endYear: 14,
    state: 'Succeeded',
    outcome: 'reached the destination',
    requiredProgress: 2,
    progress: 2,
    steps: [
      { year: 9 },
      { year: 14 },
    ],
  } as Undertaking;
  const earlier = undertakingAt(undertaking, 10);
  assert.equal(earlier?.state, 'Active');
  assert.equal(earlier?.outcome, undefined);
  assert.deepEqual(earlier?.steps.map((step) => step.year), [9]);
  assert.equal(undertakingAt(undertaking, 14)?.outcome, 'reached the destination');
});

test('episode selection is deterministic and retains source event ids', () => {
  const figure = {
    id: 'fig:1',
    undertakings: [
      {
        id: 3,
        kind: 'Pilgrimage',
        state: 'Succeeded',
        startYear: 20,
        endYear: 23,
        objective: 'reach the shrine',
        destinationId: 'hol:1',
        progress: 2,
        requiredProgress: 2,
        motive: 'Journey',
        motiveSourceKind: 'JourneyMade',
        deadlineYear: 25,
        lastProgressYear: 23,
        participantIds: [],
        steps: [
          {
            year: 21,
            sourceKind: 'JourneyMade',
            placeId: 'set:2',
            outcome: 'arrived',
          },
        ],
      },
    ],
    disputes: [],
    plots: [],
    campaigns: [],
  } as unknown as Figure;
  const events = [
    {
      id: 41,
      year: 21,
      kind: 'JourneyMade',
      significance: 'Routine',
      subject: 'fig:1',
      object: 'hol:1',
    },
  ] as HistoryEvent[];

  const episodes = buildBiographyEpisodes(figure, events, 23);
  assert.equal(episodes.length, 1);
  assert.equal(episodes[0].key, 'undertaking:3:20');
  assert.deepEqual(episodes[0].sourceEventIds, [41]);
  assert.deepEqual(episodes[0].relatedIds, ['hol:1']);
});

function trip(year: number, outcome: Journey['outcome']): Journey {
  return {
    kind: 'Trade',
    year,
    day: 0,
    fromSettlementId: 'set:1',
    toSettlementId: 'set:2',
    viaId: 'rte:1',
    durationDays: 40,
    outcome,
    returnSettlementId: 'set:1',
    returnYear: year,
    returnDay: 40,
  };
}

function plot(viewpoint: Plot['viewpoint']): Plot {
  return {
    id: 1,
    leaderId: 'fig:1',
    targetId: 'fig:2',
    viewpoint,
    objective: 'Assassinate',
    cause: 'OfficeRevoked',
    sourceKind: 'OfficeRevoked',
    phase: 'Ready',
    outcome: 'Failed',
    resolution: 'the attempt missed',
    startYear: 10,
    endYear: 18,
    publicYear: 15,
    progress: 2,
    requiredProgress: 2,
    secrecy: 0.3,
    suspicion: 0.7,
    access: 0.8,
    members: [
      {
        figureId: 'fig:3',
        joinedYear: 12,
        tie: 'TrustInLeader',
        witting: true,
      },
    ],
    acts: [
      {
        year: 10,
        sourceKind: 'OfficeRevoked',
        phase: 'Gathering',
        actorId: 'fig:1',
        detail: 'resolved on an attempt',
        known: false,
      },
      {
        year: 16,
        sourceKind: 'UndertakingStarted',
        phase: 'Access',
        actorId: 'fig:1',
        detail: 'moved a step closer',
        known: false,
      },
      {
        year: 18,
        sourceKind: 'ConspiracyAttempted',
        phase: 'Ready',
        actorId: 'fig:1',
        detail: 'the attempt missed',
        known: true,
      },
    ],
  };
}

test('a friendship read before its ending carries neither the ending nor the betrayal', () => {
  const friendship = {
    id: 1,
    otherId: 'fig:2',
    sought: true,
    origin: 'SharedResidence',
    stage: 'Friendship',
    outcome: 'Betrayed',
    resolution: 'one of them turned on the other',
    betrayerId: 'fig:2',
    placeId: 'set:9',
    startYear: 10,
    endYear: 20,
    lastActionYear: 20,
    acts: [
      { year: 10, stage: 'Acquaintance', detail: 'they lived in the same town' },
      { year: 14, stage: 'Kindness', detail: 'a good turn was done' },
      { year: 20, stage: 'Friendship', detail: 'turned on them' },
    ],
  } as Affinity;

  assert.equal(affinityAt(friendship, 9), undefined);

  const during = affinityAt(friendship, 15);
  assert.equal(during?.outcome, 'Open');
  assert.equal(during?.stage, 'Kindness');
  assert.equal(during?.betrayerId, undefined);
  assert.equal(during?.resolution, undefined);
  // The town is where the turn happened, and the turn has not happened yet.
  assert.equal(during?.placeId, undefined);
  assert.equal(during?.lastActionYear, 14);
  assert.deepEqual(during?.acts.map((act) => act.year), [10, 14]);

  const after = affinityAt(friendship, 20);
  assert.equal(after?.outcome, 'Betrayed');
  assert.equal(after?.betrayerId, 'fig:2');
  assert.equal(after?.acts.length, 3);
});

// ---------------------------------------------------------------------------
// The whole-life derivations.
// ---------------------------------------------------------------------------

/** Every dial at rest, so a test can raise exactly the one it is about. */
const DISPOSITION = {
  aggression: 0.1,
  expansionism: 0.1,
  piety: 0.1,
  tradition: 0.1,
  mercantile: 0.1,
  learning: 0.1,
  centralism: 0.1,
};

function person(overrides: Partial<Figure>): Figure {
  return {
    id: 'fig:1',
    name: 'Kullerwa',
    sex: 'Female',
    civilizationId: 'civ:1',
    cultureId: 'cul:1',
    birthYear: 10,
    deathYear: undefined,
    deathCause: 'Unknown',
    origin: 'Unrecorded',
    residences: [],
    titles: [],
    service: [], letters: [],
    campaigns: [],
    journeys: [],
    bonds: [],
    memories: [],
    injuries: [],
    undertakings: [],
    disputes: [],
    affinities: [],
    plots: [],
    guardianships: [],
    mentorships: [],
    observations: [],
    claims: [],
    childIds: [],
    spouseIds: [],
    ...overrides,
  } as Figure;
}

function bond(otherId: string, overrides: Partial<FigureBond> = {}): FigureBond {
  return {
    otherId,
    kinds: ['Kin'],
    sinceYear: 0,
    lastChangedYear: 0,
    lastCause: 'SharedResidence',
    originEventKind: 'FigureBorn',
    lastEventKind: 'FigureBorn',
    affection: 0.5,
    trust: 0.5,
    obligation: 0.2,
    fear: 0,
    grievance: 0,
    earlier: [],
    ...overrides,
  } as FigureBond;
}

function context(figures: Figure[], events: Record<string, HistoryEvent[]> = {}): LifeContext {
  const byId = new Map(figures.map((figure) => [figure.id, figure]));
  return {
    endYear: 200,
    figureOf: (id) => byId.get(id),
    eventsFor: (id) => events[id] ?? [],
    nameOf: (id) => byId.get(id)?.name ?? id,
  };
}

test('the life arc keeps birth and death, collapses the children, and reads in order', () => {
  const children = [
    person({ id: 'fig:2', name: 'Olaw', birthYear: 40 }),
    person({ id: 'fig:3', name: 'Elinamo', birthYear: 43 }),
    person({ id: 'fig:4', name: 'Ainikka', birthYear: 47 }),
  ];
  const figure = person({
    deathYear: 80,
    childIds: ['fig:2', 'fig:3', 'fig:4'],
    bonds: [bond('fig:9', { kinds: ['Spouse'], sinceYear: 35, lastChangedYear: 35 })],
    titles: [
      { kind: 'Governor', title: 'Warden', civilizationId: 'civ:1', fromYear: 55 },
      { kind: 'Ruler', title: 'Consul', civilizationId: 'civ:1', fromYear: 60, toYear: 65 },
      { kind: 'Ruler', title: 'Consul', civilizationId: 'civ:1', fromYear: 70 },
    ] as Figure['titles'],
  });

  const arc = buildLifeArc(figure, [], context([figure, ...children]));
  const kinds = arc.moments.map((moment) => moment.kind);
  assert.equal(kinds[0], 'Birth');
  assert.equal(kinds.at(-1), 'Death');
  assert.deepEqual(
    arc.moments.map((moment) => moment.year),
    [...arc.moments.map((moment) => moment.year)].sort((a, b) => a - b),
  );

  // Three children are one turn in a life, dated to the first of them.
  const born = arc.moments.filter((moment) => moment.kind === 'Children');
  assert.equal(born.length, 1);
  assert.equal(born[0].year, 40);
  assert.equal(born[0].label, 'First of 3');
  assert.equal(born[0].age, 30);

  // The height of a repeated office is the first time it was reached, not the last renewal.
  const consul = arc.moments.find((moment) => moment.label === 'Consul');
  assert.equal(consul?.year, 60);
});

test('the arc weighs a busy year above a quiet one, and a notable year above a busy one', () => {
  const figure = person({ deathYear: 30 });
  const events = [12, 12, 12, 20].map(
    (year, index) => ({ id: index, year, kind: 'FigureMoved', significance: 'Routine' }) as HistoryEvent,
  );

  const arc = buildLifeArc(figure, events, context([figure]));
  assert.equal(arc.busiestYear, 12);
  assert.deepEqual(arc.density, [
    { year: 12, weight: 1, count: 3, notable: 0 },
    { year: 20, weight: 1 / 3, count: 1, notable: 0 },
  ]);

  // One siege outweighs three journeys: the chronicle's own significance is what makes a year
  // stand tall, rather than the number of lines it happened to take.
  const withASiege = buildLifeArc(
    figure,
    [...events, { id: 9, year: 20, kind: 'SiegeBegan', significance: 'Notable' } as HistoryEvent],
    context([figure]),
  );
  assert.equal(withASiege.busiestYear, 20);

  // The counts travel with the weight so a bar can say what it is made of: two events, one of
  // them the siege, in a year drawn taller than the three journeys before it.
  assert.deepEqual(withASiege.density, [
    { year: 12, weight: 3 / 4, count: 3, notable: 0 },
    { year: 20, weight: 1, count: 2, notable: 1 },
  ]);
});

test('standing past a death reports the year they stopped, and says the year asked for', () => {
  const spouse = person({ id: 'fig:9', name: 'Ainikka', birthYear: 8, deathYear: 60 });
  const figure = person({
    deathYear: 70,
    childIds: ['fig:2'],
    bonds: [bond('fig:9', { kinds: ['Spouse'], sinceYear: 30, lastChangedYear: 30 })],
    titles: [
      { kind: 'Ruler', title: 'Consul', civilizationId: 'civ:1', fromYear: 50, toYear: 70 },
    ] as Figure['titles'],
  });
  const child = person({ id: 'fig:2', birthYear: 35 });
  const ctx = context([figure, spouse, child]);

  const atEnd = standingAt(figure, 200, ctx);
  assert.equal(atEnd.year, 200, 'the year asked for is what the reader chose');
  assert.equal(atEnd.age, 60, 'the age is the one they died at');
  assert.equal(atEnd.alive, false);
  assert.equal(atEnd.position, 'Consul', 'not "no recorded position" six centuries later');
  assert.equal(atEnd.household, 'widowed');
  assert.equal(atEnd.childCount, 1);

  const before = standingAt(figure, 40, ctx);
  assert.equal(before.position, undefined, 'the office was not held yet');
  assert.equal(before.household, 'married');
  assert.equal(before.childCount, 1);
});

test('the standing sentence reports the fields and invents nothing to fill a gap', () => {
  const spouse = person({ id: 'fig:9', name: 'Ainikka', birthYear: 8 });
  const child = person({ id: 'fig:2', birthYear: 35 });
  const figure = person({
    childIds: ['fig:2'],
    disposition: { ...DISPOSITION, tradition: 0.9 },
    bonds: [bond('fig:9', { kinds: ['Spouse'], sinceYear: 30, lastChangedYear: 30, trust: 0.8 })],
    titles: [
      { kind: 'Ruler', title: 'Consul', civilizationId: 'civ:1', fromYear: 50 },
    ] as Figure['titles'],
  });
  const ctx = context([figure, spouse, child]);

  const said = (year: number, place?: string) =>
    standingSentence(figure, standingAt(figure, year, ctx), ctx, place)
      .map((part) => (part.type === 'text' ? part.text : ctx.nameOf(part.id)))
      .join('');

  const held = said(64, 'Orvinowotsi');
  assert.match(held, /At age 54, Kullerwa was a consul in Orvinowotsi\./);
  assert.match(held, /She was married with one child/);
  assert.match(held, /the person closest to her was Ainikka \(deeply trusted\)/);
  assert.doesNotMatch(held, /tradition ran strongest/);

  const before = said(20);
  assert.match(before, /held no position the record names/, 'no office is a shorter sentence');
  assert.match(before, /unmarried with no children/);
  assert.doesNotMatch(before, / in undefined/, 'a place nobody passed is left out, not printed');
});

test('the standing sentence follows the recorded sex, and says how far the record outlives them', () => {
  const figure = person({ id: 'fig:7', name: 'Olaw', sex: 'Male', deathYear: 70 });
  const ctx = context([figure]);
  const said = standingSentence(figure, standingAt(figure, 200, ctx), ctx)
    .map((part) => (part.type === 'text' ? part.text : ctx.nameOf(part.id)))
    .join('');

  assert.match(said, /He was unmarried with no children/);
  assert.match(said, /He died in 70, and the record runs 130 years past him\./);
});

test('the constellation drops whoever is not alive in the year drawn', () => {
  const living = person({ id: 'fig:2', name: 'Ainikka', birthYear: 5 });
  const dead = person({ id: 'fig:3', name: 'Olaw', birthYear: 5, deathYear: 40 });
  const unborn = person({ id: 'fig:4', name: 'Elinamo', birthYear: 60 });
  const rival = person({ id: 'fig:5', name: 'Maelan', birthYear: 5 });
  const figure = person({
    bonds: [
      bond('fig:2', { kinds: ['Friend'] }),
      bond('fig:3', { kinds: ['Sibling'] }),
      bond('fig:4', { kinds: ['Child'] }),
      bond('fig:5', { kinds: ['Rival'], grievance: 0.9 }),
    ],
  });
  const ctx = context([figure, living, dead, unborn, rival]);

  const at30 = buildConstellation(figure, 30, ctx).map((node) => node.id);
  assert.deepEqual(at30.sort(), ['fig:2', 'fig:3', 'fig:5']);

  const at50 = buildConstellation(figure, 50, ctx);
  assert.deepEqual(
    at50.map((node) => node.id).sort(),
    ['fig:2', 'fig:5'],
    'the sibling died in 40 and their line goes out',
  );
  assert.equal(at50.find((node) => node.id === 'fig:5')?.tie, 'rival');
  assert.equal(at50.find((node) => node.id === 'fig:2')?.tie, 'friend');
  assert.equal(Math.max(...at50.map((node) => node.strength)), 1);
});

test('what someone is known for is counted through the selected year alone', () => {
  const child = person({ id: 'fig:2', birthYear: 40 });
  const late = person({ id: 'fig:3', birthYear: 55 });
  const figure = person({
    deathYear: 90,
    childIds: ['fig:2', 'fig:3'],
    service: [
      { rank: 'Soldier', title: 'Of the line', civilizationId: 'civ:1', year: 30 },
      { rank: 'Captain', title: 'Centurion', civilizationId: 'civ:1', year: 62 },
    ] as Figure['service'],
  });
  const ctx = context([figure, child, late]);

  const early = knownFor(figure, [], 50, ctx).map((line) => `${line.before}${line.after}`);
  assert.ok(early.includes('Raised 1 child'), early.join(' / '));
  // Only one year under arms is on the record by then: a span it cannot defend is not claimed.
  assert.ok(early.some((line) => line === 'Took to arms in 30'), early.join(' / '));

  const whole = knownFor(figure, [], 90, ctx).map((line) => `${line.before}${line.after}`);
  assert.ok(whole.includes('Raised 2 children'), whole.join(' / '));
  assert.ok(whole.some((line) => line === '32 years under arms'), whole.join(' / '));
});

test('rulers lived under are counted where the figure lived, not where they ended', () => {
  // Born in civ:1's town, moved to civ:2's on marrying at 50, and dies civ:2's subject. Each
  // realm crowns twice, but only one accession in each falls inside the years she was there.
  const figure = person({
    birthYear: 10,
    deathYear: 90,
    civilizationId: 'civ:2',
    residences: [
      { settlementId: 'set:1', fromYear: 10, reason: 'Birth' },
      { settlementId: 'set:2', fromYear: 50, reason: 'Marriage' },
    ] as Figure['residences'],
  });
  const events = {
    'civ:1': [
      { id: 1, year: 30, kind: 'RulerCrowned', significance: 'Notable' },
      { id: 2, year: 70, kind: 'RulerCrowned', significance: 'Notable' },
    ] as HistoryEvent[],
    'civ:2': [
      { id: 3, year: 40, kind: 'RulerCrowned', significance: 'Notable' },
      { id: 4, year: 80, kind: 'RulerCrowned', significance: 'Notable' },
    ] as HistoryEvent[],
  };
  const realms: Record<string, string> = { 'set:1': 'civ:1', 'set:2': 'civ:2' };
  const ctx = { ...context([figure], events), realmAt: (id: string) => realms[id] };

  const lines = knownFor(figure, [], 90, ctx).map((line) => `${line.before}${line.after}`);
  // Counted against the ending realm alone this would read four, half of them crowned over a
  // realm she was not living in.
  assert.ok(lines.includes('Lived under 2 rulers'), lines.join(' / '));

  // Without a timeline to ask, the old reading stands rather than the line disappearing.
  const blind = knownFor(figure, [], 90, context([figure], events)).map(
    (line) => `${line.before}${line.after}`,
  );
  assert.ok(blind.includes('Lived under 2 rulers'), blind.join(' / '));
});

test('significance leaves an ordinary life ordinary and puts a ruler above a soldier', () => {
  const townsman = person({ childIds: [], journeys: [] });
  const soldier = person({
    id: 'fig:2',
    service: [{ rank: 'Captain', title: 'Centurion', civilizationId: 'civ:1', year: 30 }] as Figure['service'],
    campaigns: [
      { warId: 'war:1', battleId: 'bat:1', sideId: 'civ:1', year: 31, role: 'Fought', fate: 'ReturnedUnharmed', renownGained: 1, traumatized: false, deserted: false },
    ] as Figure['campaigns'],
  });
  const ruler = person({
    id: 'fig:3',
    titles: [
      { kind: 'Ruler', title: 'Consul', civilizationId: 'civ:1', fromYear: 40 },
      { kind: 'Marshal', title: 'War-leader', civilizationId: 'civ:1', fromYear: 35 },
    ] as Figure['titles'],
    campaigns: [
      { warId: 'war:1', battleId: 'bat:1', sideId: 'civ:1', year: 41, role: 'Commanded', fate: 'ReturnedUnharmed', renownGained: 3, traumatized: false, deserted: false },
    ] as Figure['campaigns'],
  });
  const ctx = context([townsman, soldier, ruler]);

  assert.equal(historicalSignificance(townsman, [], 100, ctx).band, 'Ordinary');
  const soldierScore = historicalSignificance(soldier, [], 100, ctx);
  const rulerScore = historicalSignificance(ruler, [], 100, ctx);
  assert.ok(rulerScore.score > soldierScore.score);
  assert.ok(soldierScore.score > historicalSignificance(townsman, [], 100, ctx).score);
  assert.ok(rulerScore.reasons.length > 0);
});

test('ripples name the line that continued and the successor who took the seat', () => {
  const heir = person({ id: 'fig:2', name: 'Olaw', birthYear: 40, childIds: ['fig:5', 'fig:6'] });
  const successor = person({ id: 'fig:7', name: 'Elinamo', birthYear: 45 });
  const grandchildren = [
    person({ id: 'fig:5', birthYear: 70 }),
    person({ id: 'fig:6', birthYear: 72 }),
  ];
  const figure = person({
    deathYear: 80,
    childIds: ['fig:2'],
    titles: [{ kind: 'Ruler', title: 'Consul', civilizationId: 'civ:1', fromYear: 60 }] as Figure['titles'],
  });
  const ctx = context([figure, heir, successor, ...grandchildren], {
    'civ:1': [
      { id: 1, year: 60, kind: 'RulerCrowned', significance: 'Notable', subject: 'fig:1' },
      { id: 2, year: 81, kind: 'RulerCrowned', significance: 'Notable', subject: 'fig:7' },
    ] as HistoryEvent[],
    'fig:5': [
      { id: 3, year: 95, kind: 'FigureMarried', significance: 'Notable', subject: 'fig:5' },
    ] as HistoryEvent[],
  });

  const ripples = ripplesAfter(figure, ctx);
  const rendered = ripples.map((ripple) => `${ripple.before}[${ripple.aboutId ?? ''}]${ripple.after}`);
  assert.ok(rendered.includes('[fig:2] continued the line — 2 children'), rendered.join(' / '));
  assert.ok(rendered.includes('[fig:7] took the seat in civ:1, in 81'), rendered.join(' / '));
  assert.ok(
    rendered.includes('Descendants stood in 1 later recorded event[]'),
    rendered.join(' / '),
  );

  assert.deepEqual(ripplesAfter(person({ deathYear: undefined }), ctx), [], 'nothing follows the living');
});

test('every kind of memory a world can hold has a name to show', () => {
  // A kind with no label reached the French catalogue as `undefined` and took the page down.
  const source = readFileSync(
    new URL('../../../src/HistoryEngine/Entities/FigureLife.cs', import.meta.url),
    'utf8',
  );
  const body = /enum MemoryKind\s*\{([\s\S]*?)\r?\n\}/.exec(source)![1];
  const kinds = [...body.matchAll(/^\s+(\w+) = \d+,/gm)].map((match) => match[1]);
  assert.ok(kinds.length > 10);
  assert.deepEqual(kinds.filter((kind) => !(kind in MEMORY_LABELS)), []);
});

const chronicle = (...entries: Partial<HistoryEvent>[]) =>
  entries.map((entry, id) => ({ id, significance: 'Notable', ...entry })) as HistoryEvent[];

test('a deed is read from the event where the person is founder or leader, and in its own year', () => {
  const figure = person({ deathYear: 90 });
  const events = chronicle(
    { year: 30, kind: 'SettlementFounded', subject: 'set:1', object: 'civ:1', extra: ['fig:1'] },
    { year: 45, kind: 'SettlementFounded', subject: 'set:2', object: 'civ:1', extra: ['fig:1'] },
    { year: 50, kind: 'ReligionFounded', subject: 'rel:1', object: 'fig:1' },
    { year: 55, kind: 'DynastyFounded', subject: 'dyn:1', object: 'fig:9' },
  );
  assert.deepEqual(deedsOf(figure, events, 40, {}).map(deed => [deed.key, deed.aboutId, deed.more]), [['town', 'set:1', 0]]);
  assert.deepEqual(deedsOf(figure, events, 90, {}).map(deed => [deed.key, deed.aboutId, deed.more]),
    [['faith', 'rel:1', 0], ['town', 'set:1', 1]]);

  const lead = (language: string) => {
    const line = knownFor(figure, events, 90, { ...context([figure]), language })[1];
    return line.before + line.aboutId + line.after;
  };
  assert.equal(lead('en'), 'Led the settlers who founded set:1 and 1 other town');
  const third = chronicle(...events, { year: 60, kind: 'SettlementFounded', subject: 'set:3', extra: ['fig:1'] });
  assert.equal(knownFor(figure, third, 90, { ...context([figure]), language: 'fr' })[1].after, ' et 2 autres villes');
});

test('winning a battle is not winning the war, and a war is not won before it ends', () => {
  const campaign = (role: string, battleId?: string) =>
    [{ warId: 'war:1', battleId, sideId: 'civ:1', year: 40, role, triumphant: true }] as Figure['campaigns'];
  const ctx = { warEndOf: () => 48 };
  const commander = person({ campaigns: campaign('Commanded', 'bat:1') });
  assert.deepEqual(deedsOf(commander, [], 90, ctx).map(deed => deed.key), ['command']);

  const ruler = person({ campaigns: campaign('Ruled') });
  assert.deepEqual(deedsOf(ruler, [], 47, ctx), []);
  assert.deepEqual(deedsOf(ruler, [], 48, ctx).map(deed => deed.key), ['victory']);
  assert.deepEqual(deedsOf(ruler, [], 90, { warEndOf: () => undefined }), [], 'a war still open');
});

test('a life opens with the highest place reached so far, two deeds and how it ended', () => {
  const figure = person({
    deathYear: 80,
    titles: [{ kind: 'Ruler', title: 'Archon', civilizationId: 'civ:1', fromYear: 50 }] as Figure['titles'],
    birthSettlementId: 'set:9',
  });
  const events = chronicle(
    { year: 52, kind: 'DynastyFounded', subject: 'dyn:1', object: 'fig:1' },
    { year: 60, kind: 'ArtifactCreated', subject: 'art:1', object: 'fig:1' },
    { year: 80, kind: 'FigureDied', subject: 'fig:1' },
  );
  const told = (year: number, language: string) =>
    lifeSummary(figure, events, year, { ...context([figure]), language },
      getNarrationTemplates({ FigureDied: '{subject} died.' }, language))
      .map(part => part.type === 'text' ? part.text : part.id).join('');

  assert.equal(told(40, 'en'), 'Kullerwa (b. 10) was born in set:9. She was still living in 40, aged 30.');
  assert.equal(told(80, 'en'),
    'Kullerwa (10–80) ruled civ:1 as Archon. She founded dyn:1, and commissioned art:1. fig:1 died.');
  assert.equal(told(40, 'fr'), 'Kullerwa (née en 10) naquit à set:9. Elle vivait encore en 40, à 30 ans.');
  assert.match(told(80, 'fr'), /^Kullerwa \(10–80\) régna sur civ:1 comme Archonte\. Elle fonda la maison dyn:1 et commanda art:1\./);
});
