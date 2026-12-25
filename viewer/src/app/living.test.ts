import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { asEvent, rumoursAbout, rumoursToldIn } from './features/rumours.ts';
import { townFabricOf } from './features/townFires.ts';
import { getNarrationTemplates } from './i18n/narration.ts';
import { translationsIn, translationTree } from './i18n/translations.ts';
import { narrateText } from './narrate.ts';
import type { HistoryEvent } from './types.ts';

const names: Record<string, string> = {
  'set:1': 'Dunmere', 'set:2': 'Arlow', 'civ:1': 'Harrow', 'civ:2': 'Sorrel', 'rel:1': 'Lampites', 'fig:1': 'Ada',
  'war:1': 'Guerre de Corrin',
};
const told = (language: string, event: Partial<HistoryEvent>, viewpoint?: string) => narrateText(
  { id: 1, year: 40, day: 90, significance: 'Notable', ...event } as HistoryEvent,
  getNarrationTemplates(translationsIn('en', 'narration'), language),
  (id) => names[id] ?? id,
  viewpoint,
);

test('techniques, heresies, fires, signs and rumours are told in both languages', () => {
  const cases: [Partial<HistoryEvent>, string, string][] = [
    [{ kind: 'TechniqueFound', subject: 'set:1', object: 'fig:1', data: { technique: 'the horse collar' } },
      'The horse collar was first worked out in Dunmere, by Ada.',
      'On met au point le collier d’épaule à Dunmere, grâce à Ada.'],
    [{ kind: 'TechniqueLost', subject: 'set:1', data: { technique: 'the windmill', years: '80 years' } },
      'Nobody was left who knew the windmill, last practised in Dunmere, 80 years after it was learned.',
      'Plus personne ne connaît le moulin à vent, dont Dunmere gardait seule l’usage, 80 ans après sa découverte.'],
    [{ kind: 'HeresyArose', subject: 'rel:1', object: 'fig:1', location: 'set:1', data: { claim: 'nobody comes back' } },
      'At Dunmere, some of those who followed the Lampites began to teach that nobody comes back, Ada first among them.',
      'À Dunmere, des fidèles de Lampites se mettent à enseigner que personne ne revient, Ada en tête.'],
    [{ kind: 'HeresyTried', subject: 'civ:1', location: 'set:1', data: { dead: '12 people' } },
      'Harrow tried the heretics of Dunmere, and 12 people died.',
      'Harrow juge les hérétiques de Dunmere : 12 morts.'],
    [{ kind: 'TownBurned', subject: 'set:1', object: 'set:2', location: 'civ:1', data: { part: 'half of its houses', lost: '40' } },
      'A great fire took half of its houses in Dunmere, and 40 people with them. The homeless made for Arlow.',
      'Un grand incendie emporte la moitié des maisons de Dunmere et fait 40 morts. Les sans-abri partent pour Arlow.'],
    [{ kind: 'WaterSickened', subject: 'set:1', data: { water: 'the water of its wells', lost: '55' } },
      'The water of its wells sickened Dunmere, and 55 people died.',
      'L’eau des puits rend malade Dunmere : 55 morts.'],
    [{ kind: 'OmenSeen', subject: 'set:1', data: { sign: 'dead fish covered the shore' } },
      'At Dunmere, dead fish covered the shore.',
      'À Dunmere, des poissons morts couvrent le rivage.'],
    [{ kind: 'RumourGrown', subject: 'civ:2', location: 'set:1', data: { said: '400', true: '137' } },
      'In Sorrel, they say that 400 people died at Dunmere. There were 137.',
      'Chez Sorrel, on raconte que 400 personnes sont mortes à Dunmere. Il y en eut 137.'],
  ];
  for (const [event, english, french] of cases) {
    assert.equal(told('en', event), english);
    assert.equal(told('fr', event), french);
  }
  const labels = translationsIn('fr', 'eventLabels');
  for (const kind of Object.keys(translationsIn('en', 'narration'))) {
    if (/^(Technique|Heresy|TownBurned|TownRebuilt|Water|Omen)/.test(kind)) assert.ok(labels[kind.split('.')[0]], kind);
  }
  assert.equal(told('fr', { kind: 'HeresyArose', subject: 'rel:1', object: 'fig:1', location: 'set:1', data: { claim: 'no war is holy' } }, 'fig:1'),
    'Se met à enseigner à Dunmere que nulle guerre n’est sainte, contre la foi Lampites.');
});

test('every phrase the engine can put in a line has its French', () => {
  const words = translationTree('fr', 'narrationData') as Record<string, Record<string, string>>;
  const engine = (file: string) => readFileSync(new URL(`../../../src/HistoryEngine/${file}`, import.meta.url), 'utf8');
  const quoted = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((match) => match[1]);
  for (const technique of quoted(engine('World/Techniques.cs'), /=> "([^"]+)"/g)) assert.ok(words.technique[technique], technique);
  for (const sign of quoted(engine('World/Omens.cs'), /^\s+(?:.*signs\.Add\()?"([^"]+)"\)?[,;]$/gm)) assert.ok(words.omen[sign], sign);
  const heresies = engine('Systems/HeresySystem.cs');
  const claims = heresies.slice(heresies.indexOf('List<string> Claims'), heresies.indexOf('private static EntityId Teacher'));
  for (const claim of quoted(claims, /(?:=> |Add\()"([^"]+)"/g)) assert.ok(words.heresy[claim], claim);
  const fires = engine('Systems/TownFireSystem.cs');
  for (const phrase of quoted(fires, /(?:=> |[?:] )"([^"]+ [^"]+)"/g)) assert.ok(words.fire[phrase], phrase);
});

test('a town reads what befell it and what others say of it', () => {
  const fires = {
    towns: [{ settlementId: 'set:1', stone: 0.4 }],
    calamities: [
      { settlementId: 'set:1', year: 12, kind: 'Fire' as const, share: 0.3, lost: 9 },
      { settlementId: 'set:2', year: 15, kind: 'FoulWater' as const, share: 0.02, lost: 4 },
    ],
  };
  assert.equal(townFabricOf(fires, 'set:1')?.fires.length, 1);
  assert.equal(townFabricOf(fires, 'set:2'), undefined);
  assert.equal(townFabricOf(undefined, 'set:1'), undefined);

  const rumours = { all: [
    { about: 7, kind: 'RumourDenied', subject: 'civ:1', year: 14, location: 'set:1' },
    { about: 8, kind: 'RumourDenied', subject: 'civ:1', year: 13, location: 'set:2' },
  ] };
  const events = [{ id: 7, subject: 'set:1' }, { id: 8, subject: 'set:2' }];
  assert.deepEqual(rumoursAbout(rumours, 'set:1', events).map((one) => one.about), [7]);
  assert.equal(rumoursToldIn(rumours, 'civ:1').length, 2);
  assert.equal(asEvent(rumours.all[0]).id, 7);
});
