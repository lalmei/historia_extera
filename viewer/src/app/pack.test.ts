import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
  asKind, countFaults, CRAFTS, faultsOfFact, faultsOfPeople, faultsOfTrades, freshHandle, historyChanged, historyFile, newPeople, PackError,
  parseLoose, placed, pruned, readPack, sheetChanged, sheetFile, TIERS, TRADE_NEEDS, tradesChanged, tradesFile, type FolderFile, type Pack, type PackFact, type PackTrades,
} from './pack.ts';

const EXAMPLE = join(import.meta.dirname, '..', '..', '..', 'examples', 'peoples');
const folder = (root: string): FolderFile[] => readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((one) => one.isFile())
  .map((one) => {
    const file = join(one.parentPath, one.name);
    return { path: `mine/${file.slice(root.length + 1).replaceAll('\\', '/')}`, text: async () => readFileSync(file, 'utf8') };
  });
const files = (all: Record<string, unknown>): FolderFile[] => Object.entries(all)
  .map(([path, value]) => ({ path, text: async () => (typeof value === 'string' ? value : JSON.stringify(value)) }));

const pack = (values: { tobbin?: object; marrow?: object; facts?: object[]; theirs?: object[] } = {}): Promise<Pack> => readPack(files({
  'pack.json': { format: 1, peoples: [
    { id: 'tobbin', name: 'Tobbin', appears: 200, capital: 'Dunmere', ...values.tobbin },
    { id: 'marrow', name: 'Marrow', appears: 100, ...values.marrow },
  ] },
  'history/tobbin.json': { people: 'tobbin', facts: values.facts ?? [] },
  'history/marrow.json': { people: 'marrow', facts: values.theirs ?? [] },
}));
const said = async (fact: object, facts: object[] = [], more: object = {}) => {
  const open = await pack({ facts, ...more });
  const people = open.peoples[0]!;
  return faultsOfFact(open, people, { id: 'x', ...fact } as PackFact, people.history.facts).map((fault) => fault.text);
};

test('the example opens, has no fault, and is saved as it was', async () => {
  const open = await readPack(folder(EXAMPLE));
  assert.deepEqual(open.peoples.map((one) => one.sheet.id), ['lampfolk', 'reedmen']);
  assert.deepEqual(open.lists, ['names/lampfolk.txt']);
  for (const people of open.peoples) {
    assert.equal(countFaults(faultsOfPeople(open, people)), 0);
    assert.ok(!sheetChanged(people) && !historyChanged(people));
  }
  const [lamps] = open.peoples;
  assert.ok(lamps!.comments);
  const written = parseLoose(readFileSync(join(EXAMPLE, 'history', 'lampfolk.json'), 'utf8'));
  assert.deepEqual(JSON.parse(historyFile(lamps!.history)), written);
  assert.equal(JSON.parse(sheetFile(lamps!.sheet)).name, 'Lampfolk');
});

test('comments and spare commas are read, and text that looks like them is kept', () => {
  assert.deepEqual(parseLoose('\ufeff{ // one\n "a": "x // y, }", /* two */ "b": [1, 2,], }'), { a: 'x // y, }', b: [1, 2] });
  assert.throws(() => parseLoose('{ "a": '));
});

test('a sheet of its own takes the place of the pack’s, or adds a people', async () => {
  const open = await readPack(files({
    'deep/pack.json': { peoples: [{ id: 'a', name: 'Old', government: 'monarchy', language: { names: 'n.txt', use: 'listOnly' } }] },
    'deep/a.sheet.json': { id: 'a', name: 'New', government: 'republic' },
    'deep/b.sheet.json': { id: 'b', name: 'Other' },
    'deep/adopted/one.json': { facts: { b: [{ id: 'taken', kind: 'text', at: -5, text: 'So.' }] } },
    'elsewhere/a.sheet.json': 'not even JSON',
  }));
  assert.deepEqual(open.peoples.map(({ sheet }) => [sheet.name, sheet.government]), [['New', 'Republic'], ['Other', undefined]]);
  assert.equal(open.peoples[1]!.adopted[0]!.kind, 'Text');
});

test('a folder that is not a pack is refused with the file named', async () => {
  const refused = (all: Record<string, unknown>) => assert.rejects(readPack(files(all)), PackError);
  await refused({ 'notes.json': {} });
  await refused({ 'pack.json': '{' });
  await refused({ 'pack.json': { peoples: 3 } });
  await refused({ 'pack.json': { peoples: [{ id: 'a' }] }, 'b.sheet.json': { id: 'c' } });
});

test('dates are checked as the engine checks them', async () => {
  const text = { kind: 'Text', text: 'So.' };
  assert.deepEqual(await said({ ...text, at: -900 }), []);
  assert.deepEqual(await said({ ...text, at: Number.NaN }), ['Give a year.']);
  assert.deepEqual(await said({ ...text }), ['Give a year.']);
  assert.deepEqual(await said({ ...text, at: 3 }), ['Nothing can be dated after the last year.']);
  assert.deepEqual(await said({ ...text, from: -10, to: -20 }), ['The last year must come after the first.']);
  assert.deepEqual(await said({ kind: 'Never', what: ['Revolt'] }), []);
  assert.deepEqual(await said({ kind: 'Plague', from: -20, to: -10 }), ['Give a year.']);
  assert.deepEqual(await said({ kind: 'Plague', at: -201 }), ['It is older than the people itself. Only what is told can be that old.']);
});

test('towns must stand when a fact names them', async () => {
  const town = { id: 't', kind: 'TownFounded', at: -100, name: 'Linnet' };
  const famine = { kind: 'Famine', from: -50, to: -48, name: 'Linnet', loss: 0.2 };
  assert.deepEqual(await said(famine, [town]), []);
  assert.deepEqual(await said({ ...famine, name: 'Dunmere' }), []);
  assert.deepEqual(await said(famine), ['“{town}” is neither the capital nor a town founded by then.']);
  assert.deepEqual(await said(famine, [town, { id: 'l', kind: 'TownLost', at: -60, name: 'Linnet' }]), ['“{town}” is lost by then (fact “{id}”).']);
});

test('reigns do not meet and their ranks rise', async () => {
  const quell = { id: 'q', kind: 'Ruler', from: -100, to: -80, name: 'Quell', rank: 2, text: 'So.' };
  const next = { kind: 'Ruler', from: -79, to: -60, name: 'Corrin', rank: 3, text: 'So.' };
  assert.deepEqual(await said(next, [quell]), []);
  assert.deepEqual(await said({ ...next, from: -90 }, [quell]), ['It overlaps the reign of {name} (fact “{id}”).']);
  assert.deepEqual(await said({ ...next, rank: 1 }, [quell]), ['Its rank does not follow that of fact “{id}”.']);
  assert.deepEqual(await said({ ...next, age: 12, dies: -70 }, [quell]),
    ['The age goes from 16 to 95.', 'They cannot die before the fact, nor after the last year.']);
});

test('wars and peaces are held against what either side forbids', async () => {
  const war = { kind: 'War', with: 'marrow', at: -50 };
  const never = (what: string, more = {}) => ({ id: 'n', kind: 'Never', what: [what], ...more });
  const barred = ['The written history of {name} rules it out (fact “{id}”).'];
  assert.deepEqual(await said(war), []);
  assert.deepEqual(await said({ ...war, at: -150 }), ['{name} has not appeared yet.']);
  assert.deepEqual(await said({ ...war, with: 'tobbin' }), ['Choose another people.']);
  assert.deepEqual(await said(war, [never('DeclareWar')]), barred);
  assert.deepEqual(await said(war, [], { theirs: [never('DeclareWar')] }), []);
  assert.deepEqual(await said(war, [], { theirs: [never('Contact', { with: 'tobbin' })] }), barred);
  assert.deepEqual(await said(war, [never('War', { from: -40, to: -30 })]), []);
  const peace = { kind: 'Peace', with: 'marrow', at: -45 };
  assert.deepEqual(await said(peace), ['It ends no written war between the two.']);
  assert.deepEqual(await said(peace, [], { theirs: [{ ...war, id: 'w', with: 'tobbin' }] }), []);
});

test('changing the kind leaves nothing the new kind would not read', () => {
  const ruler: PackFact = { id: 'r', kind: 'Ruler', from: -20, to: -10, name: 'Pellam', rank: 2, sex: 'Male', text: 'So.', source: 'p. 3' };
  assert.deepEqual(asKind(ruler, 'War'), { id: 'r', kind: 'War', at: -20, name: 'Pellam', text: 'So.', source: 'p. 3' });
  assert.deepEqual(asKind({ id: 'p', kind: 'Plague', at: -9 }, 'Prosperity'), { id: 'p', kind: 'Prosperity', from: -9, to: 0, factor: 1.3 });
});

test('the trades open from the pack or from their own file, and are saved as they were', async () => {
  const written = {
    rename: { smith: { en: 'Emberwrights', fr: 'Braisiers' }, tailor: 'Threadwrights', potter: { fr: 'Tourneurs d’argile' } },
    forbid: ['locksmith'],
    add: [{ id: 'bellwright', name: 'Bellwrights', family: 'Metal', tier: 'Town', weight: 0.1, needs: ['Ore', 'RunningWater'], craft: 'Smith' }],
  };
  const peoples = [{ id: 'tobbin', name: 'Tobbin' }];
  const open = await readPack(files({ 'pack.json': { peoples, trades: written } }));
  assert.ok(!tradesChanged(open));
  assert.deepEqual(faultsOfTrades(open.trades), []);
  assert.deepEqual(JSON.parse(tradesFile(open.trades!)), written);
  assert.ok(tradesChanged({ ...open, trades: { ...open.trades!, forbid: [] } }));

  const loose = { add: [{ ...written.add[0], family: 'metal', tier: 'town', needs: ['ore'], craft: 'smith' }] };
  const apart = await readPack(files({ 'pack.json': { peoples, trades: written }, 'trades.json': loose }));
  assert.deepEqual([apart.trades!.rename, apart.trades!.forbid], [[], []]);
  const [{ family, tier, needs, craft }] = apart.trades!.add;
  assert.deepEqual([family, tier, needs, craft], ['Metal', 'Town', ['Ore'], 'Smith']);
  await assert.rejects(readPack(files({ 'pack.json': { peoples }, 'trades.json': [] })), PackError);

  const none = await readPack(files({ 'pack.json': { peoples } }));
  assert.ok(!tradesChanged(none));
  assert.equal(tradesFile(none.trades!), '{}\n');
  // A draft this browser kept from before the form had trades.
  assert.ok(!tradesChanged({ peoples: none.peoples, lists: [] }));
});

test('what is wrong with the trades is said as the engine would', () => {
  const wrong = (values: Partial<PackTrades>) => faultsOfTrades({ rename: [], forbid: [], add: [], ...values }).map(({ text }) => text);
  const quell = { id: 'quell', en: 'Quellmen', family: 'Cloth', tier: 'Town', weight: 1 };
  assert.deepEqual(wrong({ add: [quell] }), []);
  assert.deepEqual(wrong({ rename: [{ id: '' }] }), ['Choose a trade.']);
  assert.deepEqual(wrong({ rename: [{ id: 'smith' }] }), ['Give the trade a name: {name}.']);
  assert.deepEqual(wrong({ rename: [{ id: 'blaksmith', en: 'Pellam' }] }), ['The engine has no such trade: {name}.']);
  assert.deepEqual(wrong({ rename: [{ id: 'hatter', en: 'Pellam' }], forbid: ['hatter'] }), ['This trade is both renamed and removed: {name}.']);
  assert.deepEqual(wrong({ forbid: ['charcoalburner'] }), ['People of the chronicle take up this craft, so it can only be renamed: {name}.']);
  assert.deepEqual(wrong({ add: [quell, quell] }), ['This trade is there twice: {name}.']);
  assert.deepEqual(wrong({ add: [{ ...quell, id: 'hatter' }] }), ['The engine has a trade of this id. Rename that one instead: {name}.']);
  assert.deepEqual(wrong({ add: [{ ...quell, weight: 0 }] }), ['How common it is goes from just above 0 to 10: {name}.']);
  assert.deepEqual(wrong({ add: [{ ...quell, tier: undefined }] }), ['Choose the kind of work and the smallest place: {name}.']);
});

test('the form offers what the engine reads, and has French for all it says', () => {
  const engine = (file: string) => readFileSync(join(import.meta.dirname, '..', '..', '..', 'src', 'HistoryEngine', file), 'utf8');
  const listed = (file: string, name: string) => {
    const from = engine(file).split(`public enum ${name}`)[1]!;
    return [...from.slice(0, from.indexOf('\n}')).matchAll(/^ {4}(\w+) = /gm)].map(([, word]) => word!).filter((word) => word !== 'None');
  };
  assert.deepEqual([...TRADE_NEEDS], listed('World/TownTrades.cs', 'TradeNeed'));
  assert.deepEqual([...TIERS], listed('Entities/Settlement.cs', 'SettlementTier'));
  assert.deepEqual([...CRAFTS].sort(), listed('Entities/Craft.cs', 'Craft').sort());

  const words = (language: string) =>
    (JSON.parse(readFileSync(join(import.meta.dirname, 'i18n', 'lang', `${language}.json`), 'utf8')) as { common: Record<string, string> }).common;
  const [english, french] = [words('en'), words('fr')];
  for (const need of TRADE_NEEDS) assert.ok(english[`need:${need}`] && french[`need:${need}`], need);
  for (const file of ['views/TradesForm.tsx', 'components/formParts.tsx']) {
    for (const [, said] of readFileSync(join(import.meta.dirname, file), 'utf8').matchAll(/\bt\('([^']+)'/g)) assert.ok(french[said!], said);
  }
  for (const [, said] of readFileSync(join(import.meta.dirname, 'pack.ts'), 'utf8').matchAll(/say\('([^']*\{name\}[^']*)'/g)) {
    assert.ok(french[said!], said);
  }
});

test('small helpers', () => {
  assert.equal(freshHandle('Évêque d’Harrow', ['eveque-d-harrow']), 'eveque-d-harrow-2');
  assert.deepEqual(pruned({ a: '', b: { c: undefined }, d: [], e: false }), { e: false });
  assert.deepEqual(placed([1, 5, 3], 4, (one) => one), [1, 4, 5, 3]);
  const added = newPeople('Sorrel', []);
  assert.ok(sheetChanged(added) && !historyChanged(added));
});
