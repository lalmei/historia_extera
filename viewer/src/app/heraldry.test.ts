import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  armsKey, armsOf, armsOfWorld, isMetal, mainTincture, tinctures,
  type Arms, type HeraldicWorld,
} from './heraldry/arms.ts';
import { blazon } from './heraldry/blazon.ts';
import { figureNames, figures } from './heraldry/charges.ts';
import { drawArms } from './heraldry/draw.ts';
import { bandNames, divisionNames, edgeNames, patternNames, shieldNames } from './heraldry/shapes.ts';
import { localizeWorld } from './i18n/world.ts';
import { translationTree } from './i18n/translations.ts';
import type { World } from './store.ts';

type Data = HeraldicWorld['export'];
type Town = Data['settlements'][number];

const town = (id: string, more: Partial<Town> = {}): Town => ({
  id, civilizationId: 'civ:0', foundedBy: 'civ:0', specialization: 'None', site: 'Plain',
  isCapital: false, isFortified: false, ...more,
});

function world(seed: number, more: Partial<Data> = {}): HeraldicWorld {
  return {
    export: {
      meta: { seed },
      cultures: [{ id: 'cul:0' }, { id: 'cul:1' }, { id: 'cul:2' }],
      civilizations: Array.from({ length: 12 }, (_, i) => ({ id: `civ:${i}`, cultureId: `cul:${i % 3}` })),
      dynasties: Array.from({ length: 12 }, (_, i) => ({ id: `dyn:${i}`, cultureId: `cul:${i % 3}` })),
      settlements: [
        town('set:0', { specialization: 'Mining', isCapital: true }),
        town('set:1', { specialization: 'Fishing', civilizationId: 'civ:1' }),
        town('set:2', { site: 'Estuary' }),
        town('set:3'),
        town('set:4', { isFortified: true }),
      ],
      events: [
        { kind: 'RevoltSeceded', object: 'civ:2', location: 'civ:10' },
        { kind: 'RevoltSeceded', object: 'civ:10', location: 'civ:11' },
      ],
      ...more,
    },
  };
}

test('the same seed and id give the same arms, whatever is asked first', () => {
  const one = world(42), two = world(42);
  const ids = [...armsOfWorld(one).keys()];
  const forwards = ids.map((id) => armsOf(one, id));
  const backwards = [...ids].reverse().map((id) => armsOf(two, id)).reverse();
  assert.deepEqual(forwards, backwards);
  assert.notDeepEqual(armsOf(one, 'civ:0'), armsOf(world(43), 'civ:0'));
  assert.equal(armsOf(one, 'reg:0'), undefined);
  assert.equal(armsOf(one, undefined), undefined);
});

test('one realm, house or town more leaves the others as they were', () => {
  const base = world(7);
  const more = world(7, {
    civilizations: [...base.export.civilizations, { id: 'civ:12', cultureId: 'cul:0' }],
    dynasties: [...base.export.dynasties, { id: 'dyn:12', cultureId: 'cul:1' }],
    settlements: [...base.export.settlements, town('set:5')],
  });
  const after = armsOfWorld(more);
  for (const [id, arms] of armsOfWorld(base)) assert.deepEqual(after.get(id), arms, id);
});

/** Light against dark, between two plain colours that touch. A field of two colours takes either. */
function assertFacing(arms: Arms, where: string): void {
  if (arms.field.kind !== 'plain') {
    assert.notEqual(isMetal(arms.field.of[0]), isMetal(arms.field.of[1]), `${where}: field`);
  }
  const [ground] = arms.field.of;
  if (arms.bearing && arms.bearing.tincture !== 'counterchanged') {
    assert.equal(arms.field.kind, 'plain', `${where}: a figure on a field of two colours is counterchanged`);
    assert.notEqual(isMetal(ground), isMetal(arms.bearing.tincture), `${where}: figure`);
  }
  for (const band of arms.bands) {
    if (arms.field.kind === 'plain' && band.name !== 'label') {
      assert.notEqual(isMetal(ground), isMetal(band.tincture), `${where}: ${band.name}`);
    }
    if (band.bearing) {
      assert.notEqual(isMetal(band.bearing.tincture as never), isMetal(band.tincture), `${where}: on ${band.name}`);
    }
  }
}

test('over a thousand seeds, light lies on dark and no two realms look alike', () => {
  for (let seed = 0; seed < 1000; seed++) {
    const w = world(seed);
    const arms = armsOfWorld(w);
    for (const [id, one] of arms) assertFacing(one, `seed ${seed}, ${id}`);
    const realms = w.export.civilizations.map((civ) => armsKey(arms.get(civ.id)!));
    assert.equal(new Set(realms).size, realms.length, `seed ${seed}`);
  }
});

test('a town says its trade, or its ground, or nothing it cannot know', () => {
  for (let seed = 0; seed < 50; seed++) {
    const arms = armsOfWorld(world(seed));
    assert.equal(arms.get('set:0')!.bearing!.figure, 'picks');
    assert.equal(arms.get('set:1')!.bearing!.figure, 'fish');
    assert.equal(arms.get('set:2')!.bearing!.figure, 'waveStar');
    assert.equal(arms.get('set:4')!.bearing!.figure, 'tower');
    assert.ok(!['picks', 'fish', 'wheat', 'anchor'].includes(arms.get('set:3')!.bearing!.figure));
    assert.equal(arms.get('set:0')!.crowned, true);
    assert.equal(arms.get('set:1')!.crowned, undefined);
  }
});

test('a conquered town keeps the colour and the outline of the realm that founded it', () => {
  for (let seed = 0; seed < 50; seed++) {
    const arms = armsOfWorld(world(seed));
    const founder = arms.get('civ:0')!;
    const taken = arms.get('set:1')!;
    assert.equal(taken.bands[0].name, 'chief');
    assert.equal(taken.bands[0].tincture, mainTincture(founder));
    assert.equal(taken.shield, founder.shield);
  }
  // A file written before founders were recorded falls back on who holds the town.
  const old = armsOfWorld(world(3, { settlements: [town('set:0', { civilizationId: 'civ:1', foundedBy: undefined })] }));
  assert.equal(old.get('set:0')!.bands[0].tincture, mainTincture(old.get('civ:1')!));
});

test('one people has one outline, for its realms and its houses', () => {
  const w = world(11);
  const arms = armsOfWorld(w);
  const outlines = new Map<string, Set<string>>();
  for (const one of [...w.export.civilizations, ...w.export.dynasties]) {
    outlines.set(one.cultureId, (outlines.get(one.cultureId) ?? new Set()).add(arms.get(one.id)!.shield));
  }
  assert.deepEqual([...outlines.values()].map((set) => set.size), [1, 1, 1]);
  assert.equal(new Set([...outlines.values()].flatMap((set) => [...set])).size, 3);
});

test('a realm born of a revolt bears the old arms in other colours, with a mark', () => {
  for (let seed = 0; seed < 100; seed++) {
    const arms = armsOfWorld(world(seed));
    const [old, born, again] = ['civ:2', 'civ:10', 'civ:11'].map((id) => arms.get(id)!);
    assert.equal(born.bearing!.figure, old.bearing!.figure);
    assert.equal(born.field.kind, old.field.kind);
    assert.notDeepEqual(born.field.of.concat(born.bearing!.tincture as never), old.field.of.concat(old.bearing!.tincture as never));
    assert.ok(born.bands.some((band) => band.name === 'bordure'));
    assert.equal(again.bearing!.figure, old.bearing!.figure);
    assert.ok(again.bands.some((band) => band.name === 'label'));
  }
});

test('the French and the English view of a world bear the same arms', () => {
  const data = world(5).export;
  const both = {
    export: { ...data, world: {}, wars: [], battles: [], holySites: [], artifacts: [] },
    byId: new Map(), nameOf: (id: string) => id,
  } as unknown as World;
  const french = localizeWorld(both, 'fr');
  assert.notEqual(french, both);
  for (const id of armsOfWorld(both).keys()) assert.deepEqual(armsOf(french, id), armsOf(both, id));
});

test('every figure names its author and licence, and none is a cross', () => {
  for (const name of figureNames) {
    const { author, licence, parts } = figures[name];
    assert.ok(author === 'Azgaar' && licence === 'CC0-1.0' ||
      author === 'Historia Extera' && licence === 'AGPL-3.0-only', name);
    assert.ok(parts.length > 0, name);
    assert.doesNotMatch(name, /cross|lion|eagle|dragon/i);
  }
  assert.equal(figureNames.filter((name) => figures[name].author === 'Azgaar').length, 33);
  for (const shield of ['gondor', 'noldor', 'erebor', 'moriaOrc', 'urukHai', 'ironHills', 'easterling']) {
    assert.ok(!(shieldNames as string[]).includes(shield));
  }
});

test('twenty shields on a page share no id, find their own, and speak when titled', () => {
  const ids: string[] = [];
  const all = [...armsOfWorld(world(9)).values()].slice(0, 20);
  assert.equal(all.length, 20);
  all.forEach((arms, index) => {
    const svg = renderToStaticMarkup(drawArms(arms, `arms${index}`, { size: 20, title: 'Arms of Tobbin' }));
    assert.match(svg, /role="img" aria-label="Arms of Tobbin"/);
    assert.doesNotMatch(svg, /NaN|undefined/);
    const own = [...svg.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
    for (const [, used] of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(own.includes(used), used);
    ids.push(...own);
  });
  assert.equal(new Set(ids).size, ids.length);
  assert.match(renderToStaticMarkup(drawArms(all[0], 'x', { size: 20 })), /aria-hidden="true"/);
});

test('every element has its words in both languages', () => {
  const keys = {
    tincture: tinctures, edge: edgeNames, division: divisionNames, pattern: patternNames, band: bandNames,
    figure: [...figureNames, 'roundelOfMetal'], count: ['2', '3', '4'],
  };
  for (const language of ['en', 'fr']) {
    const words = translationTree(language, 'heraldry') as Record<string, Record<string, string>>;
    for (const [group, names] of Object.entries(keys)) {
      assert.deepEqual(Object.keys(words[group]).sort(), [...names].sort(), `${language} ${group}`);
    }
    for (const [name, entry] of Object.entries(words.figure)) {
      assert.match(entry, language === 'fr' ? /^[^|]+\|[mf]\|[^|]+$/ : /^[^|]+\|an?\|[^|]+$/, name);
    }
  }
});

const plain = (more: Partial<Arms>): Arms =>
  ({ rules: 1, shield: 'heater', field: { kind: 'plain', of: ['azure'] }, bands: [], ...more });

test('the words read as each language writes them', () => {
  const cases: [Arms, string, string][] = [
    [plain({ bearing: { figure: 'sun', count: 1, tincture: 'or' } }), 'Azure, a sun Or', 'D’azur au soleil d’or'],
    [plain({ bearing: { figure: 'sword', count: 1, tincture: 'argent' } }), 'Azure, a sword Argent', 'D’azur à l’épée d’argent'],
    [
      plain({
        bearing: { figure: 'key', count: 3, tincture: 'or' }, crowned: true,
        bands: [{ name: 'chief', edge: 'wavy', tincture: 'or' }],
      }),
      'Azure, three keys Or, a chief wavy Or, the shield ensigned with a crown Or',
      'D’azur à trois clefs d’or, au chef ondé d’or, l’écu timbré d’une couronne d’or',
    ],
    [
      plain({ bearing: { figure: 'tower', count: 3, tincture: 'or' }, bands: [{ name: 'fess', edge: 'embattled', tincture: 'argent' }] }),
      'Azure, a fess embattled Argent between three towers Or',
      'D’azur à la fasce crénelée d’argent accompagnée de trois tours d’or',
    ],
    [
      plain({ bands: [{ name: 'pale', tincture: 'or', bearing: { figure: 'key', count: 1, tincture: 'gules' } }] }),
      'Azure, on a pale Or a key Gules', 'D’azur au pal d’or chargé d’une clef de gueules',
    ],
    [
      plain({
        field: { kind: 'divided', by: 'perPale', of: ['or', 'vert'] },
        bearing: { figure: 'wolf', count: 1, tincture: 'counterchanged' },
        bands: [{ name: 'bordure', tincture: 'gules' }],
      }),
      'Per pale Or and Vert, a wolf\'s head counterchanged, all within a bordure Gules',
      'Parti d’or et de sinople, à la tête de loup de l’un en l’autre, à la bordure de gueules',
    ],
    [plain({ field: { kind: 'patterned', by: 'ermine', of: ['argent', 'sable'] } }), 'Ermine', 'D’hermine'],
    [plain({ bearing: { figure: 'roundel', count: 1, tincture: 'or' } }), 'Azure, a roundel Or', 'D’azur au besant d’or'],
  ];
  for (const [arms, english, french] of cases) {
    assert.equal(blazon(arms, 'en'), english);
    assert.equal(blazon(arms, 'fr'), french);
  }
});
