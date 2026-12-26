import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  customEvents, customLine, customName, customsOfTown, customText, feastDate, feastsNear, isGone, namesOnly, seasonOf, yearNote,
  type Custom, type CustomSlot, type ExportCustoms, type Feast, type Law, type RealmCustoms, type Saying, type WayFate, type WaySource,
} from './features/customs.ts';
import { plainLine } from './features/legends.ts';
import en from './i18n/lang/en.json' with { type: 'json' };
import fr from './i18n/lang/fr.json' with { type: 'json' };

const names: Record<string, string> = {
  'civ:1': 'Arrel', 'civ:2': 'Ostrane', 'set:1': 'Ambry', 'set:2': 'Marrow', 'fig:1': 'Orla', 'rel:1': 'Tellan',
};
const world = namesOnly((id) => names[id] ?? id);
const source: WaySource = { fact: 'Flood', eventId: 7, year: 100, placeId: 'set:1', whoId: 'fig:1', foeId: 'civ:2', what: 'salt' };
const kept: WayFate = { state: 'Kept', why: 'Plain' };
const law: Law = { kind: 'Trade', line: 'FalseScale', source, year: 102, rulerId: 'fig:1', fate: kept };
const feast: Feast = { line: 'OpenWindows', source, since: 101, day: 95, dated: false, food: Object.keys(en.customs.food)[0], fate: kept };
const saying: Saying = { kind: 'Proverb', line: 'DryRoof', source };
const realm: RealmCustoms = { realmId: 'civ:1', seasons: ['Winter', 'Spring', 'Summer', 'Autumn'], laws: [law], feasts: [feast], sayings: [saying] };
const all: ExportCustoms = { daysPerYear: 360, seasonsPerYear: 4, realms: [realm] };

const say = (language: 'en' | 'fr', custom: Custom, slot: CustomSlot) => plainLine(customLine(language, world, custom, slot), world);

test('both languages have the same lines, and leave no slot unfilled', () => {
  const keys = (value: unknown, at = ''): string[] => (typeof value === 'object' && value
    ? Object.entries(value).flatMap(([key, inner]) => keys(inner, `${at}.${key}`)) : [at]);
  assert.deepEqual(keys(fr.customs).sort(), keys(en.customs).sort());

  for (const language of ['en', 'fr'] as const) {
    const words = (language === 'en' ? en : fr).customs as unknown as Record<string, Record<string, Record<string, object>>>;
    const full = (custom: Custom) => {
      const text = customText(language, world, custom);
      assert.doesNotMatch(text, /[{}]|\b[a-z]+\.[A-Za-z]+\b|undefined|—|  /, `${language} ${custom.type} ${custom.of.line}: ${text}`);
    };
    const taken = { fromId: 'civ:2', through: 'Ally', year: 90, eventId: 3 };
    for (const line of Object.keys(words.laws)) full({ type: 'law', realm, of: { ...law, line } });
    for (const line of Object.keys(words.feasts)) full({ type: 'feast', realm, of: { ...feast, line } });
    for (const line of Object.keys(words.sayings)) full({ type: 'saying', realm, of: { ...saying, line } });
    for (const food of Object.keys(words.food)) full({ type: 'feast', realm, of: { ...feast, food } });
    for (const wear of Object.keys(words.wear)) full({ type: 'feast', realm, of: { ...feast, wear } });
    for (const ban of Object.keys(words.ban)) full({ type: 'feast', realm, of: { ...feast, ban, heldIn: 'set:1' } });
    for (const through of Object.keys(words.taken)) full({ type: 'saying', realm, of: { ...saying, taken: { ...taken, through } } });
    for (const [type, group] of [['law', 'lawState'], ['feast', 'feastState']] as const) {
      for (const [state, causes] of Object.entries(words[group])) {
        for (const [why, ways] of Object.entries(causes)) {
          Object.keys(ways).forEach((_, turn) => {
            const fate = { state, why, year: 200, eventId: 9, byId: why === 'Faith' ? 'rel:1' : 'fig:1', placeId: 'set:2' } as WayFate;
            full({ type, realm: { ...realm, realmId: `civ:${turn}` }, of: { ...(type === 'law' ? law : feast), fate } } as Custom);
          });
        }
      }
    }
  }
});

test('a custom says who made it, where it holds, and what changed it', () => {
  const fate: WayFate = { state: 'Reversed', why: 'Faith', year: 180, eventId: 12, byId: 'rel:1' };
  const one: Custom = { type: 'law', realm, of: { ...law, heldIn: 'set:1', fate } };
  assert.equal(say('fr', one, 'since'), 'En vigueur depuis 102, au temps d’Orla.');
  assert.equal(say('fr', one, 'held'), 'Seulement à Ambry');
  assert.match(say('en', one, 'fate'), /180.*Tellan|Tellan.*180/);
  assert.equal(isGone(one), true);
  assert.deepEqual(customEvents(one), [7, 12]);
  assert.deepEqual(customLine('en', world, one, 'since').filter((part) => part.type !== 'text').map((part) => part.id), ['fig:1']);
  assert.equal(customName('en', world, { type: 'saying', realm, of: saying }), 'A dry roof is a boat that waited.');
});

test('laws of one realm that are all kept do not all say so in the same words', () => {
  const laws = ['FalseScale', 'WellShare', 'CrackedCup'].map((line) => ({ ...law, line }));
  const said = laws.map((of) => say('en', { type: 'law', realm: { ...realm, laws }, of }, 'fate'));
  assert.equal(new Set(said).size, 3);
});

test('the calendar counts as the chronicle does, and finds feasts that crowd each other', () => {
  assert.equal(seasonOf(all, realm, 95), 'Spring');
  assert.equal(feastDate('en', all, realm, 95), 'early spring, day 95 of 360');
  assert.equal(feastDate('fr', all, realm, 359), 'fin de l’automne, jour 359 sur 360');
  assert.equal(feastDate('en', all, { ...realm, seasons: undefined }, 95), 'day 95 of 360');
  const first = { ...feast, line: 'Harvest', day: 1 };
  const last = { ...feast, line: 'Planting', day: 358 };
  const crowded = { ...realm, feasts: [first, feast, last] };
  assert.deepEqual(feastsNear(all, crowded, first).map((one) => [one.feast.line, one.days]), [['Planting', 3]]);
  assert.deepEqual(feastsNear(all, crowded, feast), []);
  assert.match(yearNote('en', all, 50.2), /360 days.*50 Earth days/);
});

test('a town has what it keeps alone, and what speaks of it', () => {
  const own = { ...feast, line: 'StandStill', heldIn: 'set:2', source: { ...source, placeId: 'set:2' } };
  const borrowed = { ...law, line: 'WellShare', taken: { fromId: 'civ:2', through: 'Ally', year: 90, eventId: 3 } };
  const some: ExportCustoms = { ...all, realms: [{ ...realm, laws: [law, borrowed], feasts: [own] }] };
  assert.deepEqual(customsOfTown(some, 'set:1').map((one) => one.of.line), ['FalseScale', 'DryRoof']);
  assert.deepEqual(customsOfTown(some, 'set:2').map((one) => one.of.line), ['StandStill']);
});
