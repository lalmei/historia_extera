import assert from 'node:assert/strict';
import test from 'node:test';
import { century, found, stoneAge, type Habitat } from './evolution/stoneAgeModel.ts';
import { CHARACTER, mutate, neutral, shape, trait, type Trait } from './evolution/stoneCharacter.ts';
import { climate, cooling, glacialDepth, glaciations, iceOnset, seaIceOnset } from './evolution/stoneClimate.ts';
import { foodSupply, harvest, survival } from './evolution/stoneEcology.ts';
import { journey } from './evolution/stoneMigration.ts';
import { BASIC, breadth, focus, index, practice, SKILLS } from './evolution/stoneSkills.ts';

const cell = (over: Partial<Habitat> = {}): Habitat => ({
  x: 0.5, y: 0.3, quality: 0.8, temperature: 14, rain: 1000, wild: 0.23, game: 0.08, fish: 0.05,
  rainfed: 1.6, coast: false, lakeside: false, neighbors: [], straits: [], ...over,
});
const residents = (people = 120) => {
  const b = found({ origin: 0, seed: 7, learning: [1] }).bands.get(0)!;
  return { ...b, people, character: neutral() };
};
const leaning = (key: Trait, value: number) => {
  const character = neutral();
  character[trait[key]] = value;
  return character;
};

test('every planet has three ice ages between a warm start and a warm end', () => {
  for (let seed = 1; seed < 200; seed++) {
    const ages = glaciations(seed);
    assert.deepEqual(ages, glaciations(seed));
    assert.equal(ages.length, 3);
    for (const year of [0, 4000, 95000, 100000]) assert.equal(glacialDepth(ages, year), 0);
    for (const g of ages) {
      assert.ok(Math.abs(glacialDepth(ages, g.peak) - g.depth) < 1e-9);
      assert.ok(g.peak - g.start > g.end - g.peak, 'ice builds slower than it melts');
    }
  }
});

test('ice empties cold land, hurts mild land and spares hot land', () => {
  const cold = cell({ temperature: -2, y: 0.1 }), mild = cell(), hot = cell({ temperature: 31, y: 0.5 });
  const land = [cold, mild, hot];
  assert.equal(climate(land, 0), land);
  const [a, b, c] = climate(land, 1);
  assert.ok(a.wild! < 0.05 * cold.wild!);
  assert.ok(b.wild! < mild.wild! && b.wild! > a.wild!);
  assert.ok(c.wild! > 0.9 * hot.wild!);
  assert.ok(cooling(0.1, 1) > 2 * cooling(0.5, 1));
  for (const [i, now] of [a, b, c].entries()) {
    assert.ok(now.game! <= now.wild!);
    assert.equal(now.routes, land[i].routes);
    assert.ok(now.rainfed! < land[i].rainfed!);
  }
  assert.equal(mild.temperature, 14, 'the planet itself is never changed');
});

test('sheets need cold and snow, and reach further near the poles', () => {
  assert.ok(iceOnset(0, 800, 0.1) < iceOnset(5, 800, 0.1));
  assert.ok(iceOnset(0, 800, 0.1) < iceOnset(0, 50, 0.1));
  assert.ok(iceOnset(0, 800, 0.05) < iceOnset(0, 800, 0.3));
  assert.ok(seaIceOnset(2, 0.05) < seaIceOnset(8, 0.05));
});

test('nobody can live on an ice sheet, and the same land recovers when it melts', () => {
  const place = cell({ y: 0.08, quality: 0.6, temperature: -4, rain: 900 });
  assert.ok(iceOnset(place.temperature, place.rain, place.y) < 0.8);
  const [buried] = climate([place], 1);
  assert.equal(buried.quality, 0);
  assert.equal(buried.wild, 0);
  assert.equal(buried.fish, 0);
  assert.equal(climate([place], 0)[0], place);
});

test('a ruined herd recovers slower than a thinned one, and never quite dies out', () => {
  const c = cell();
  const gain = (game: number) =>
    foodSupply(c, residents().skills, 200, 7, { year: 100, plants: 1, game, fish: 1 }).game -
    foodSupply(c, residents().skills, 200, 7, { year: 200, plants: 1, game, fish: 1 }).game;
  assert.ok(gain(0.5) > 2 * gain(0.06));
  let stocks;
  const crowd = residents(20000);
  crowd.skills.fill(1);
  for (let year = 100; year < 20000; year += 100)
    stocks = harvest(c, crowd, foodSupply(c, crowd.skills, year, 7, stocks), year, stocks);
  assert.ok(stocks!.game >= 0.04 && stocks!.game < 0.1);
  const later = foodSupply(c, crowd.skills, 40000, 7, stocks);
  assert.ok(later.game > 0.99 * foodSupply(c, crowd.skills, 40000, 7).game);
});

test('better hunters and careless peoples leave less behind', () => {
  const c = cell(), supply = foodSupply(c, residents().skills, 100, 7);
  const left = (skill: number, character = neutral()) => {
    const b = residents(400);
    b.skills = b.skills.slice();
    b.skills[index.hunting] = skill;
    return harvest(c, { ...b, character }, supply, 100).game;
  };
  assert.ok(left(1) < left(0));
  assert.ok(left(1, leaning('stewardship', 0.9)) > left(1));
});

test('foragers excel at two to four skills and farmers at up to six', () => {
  const farm = { stage: 'farming' as const, knowledge: 1, selection: 1, effort: 1, origin: 0 };
  assert.equal(breadth(20), 2);
  assert.equal(breadth(1e6), 4);
  assert.equal(breadth(1e6, farm), 6);
  assert.equal(breadth(1e6, { ...farm, origin: undefined }), 4);
  const skills = new Float32Array(SKILLS.length).fill(0.5);
  for (const limit of [2, 3.5, 6]) {
    const weights = focus(cell({ coast: true }), skills, limit, index.fishing);
    assert.ok(Math.abs(weights.reduce((a, b) => a + b) - limit) < 1e-9);
  }
  const share = (game: number) =>
    focus(cell(), skills, 2, 0, { year: 0, plants: 1, game, fish: 1 })[index.hunting];
  assert.ok(share(1) >= share(0.05));
  assert.equal(share(0.05), 0, 'hunters without herds turn elsewhere');
});

test('a neglected skill rusts to basic competence, not to nothing', () => {
  const skills = new Float32Array(SKILLS.length).fill(0.9);
  const attention = SKILLS.map(() => 0);
  attention[index.hunting] = 1;
  const c = cell({ temperature: 2, coast: true });
  for (let i = 0; i < 1000; i++)
    practice(c, skills, 400, 0, index.hunting, () => 0.5, neutral(), 1, attention);
  assert.ok(skills[index.hunting] > 0.85);
  for (const key of ['fire', 'toolmaking', 'shelter'] as const)
    assert.ok(Math.abs(skills[index[key]] - BASIC) < 0.05, key);
  const novice = new Float32Array(SKILLS.length);
  for (let i = 0; i < 1000; i++)
    practice(c, novice, 400, 0, index.hunting, () => 0, neutral(), 1, SKILLS.map(() => 0));
  assert.ok(novice[index.fire] > 0.28, 'the basics still open the next techniques');
});

test('growers master the crafts fields need, faster than foragers could', () => {
  const farm = { stage: 'cultivation' as const, knowledge: 0.7, selection: 0.2, effort: 0.25, origin: 0 };
  const c = cell({ coast: true });
  function live(crops?: typeof farm) {
    const s = new Float32Array(SKILLS.length).fill(BASIC);
    for (let i = 0; i < 80; i++)
      practice(c, s, 600, 0, 0, () => 0.5, neutral(), 1, focus(c, s, breadth(600, crops), 0, undefined, crops), crops);
    return s;
  }
  const grower = live(farm), forager = live();
  for (const key of ['foraging', 'toolmaking', 'preservation'] as const)
    assert.ok(grower[index[key]] > 0.7, key);
  assert.ok(forager[index.preservation] < 0.4);
});

test('learning speeds discovery and tradition slows forgetting', () => {
  const after = (character: number[], start: number, over: Partial<Habitat> = {}) => {
    const s = new Float32Array(SKILLS.length);
    s[index.toolmaking] = 0.5;
    s[index.fishing] = start;
    for (let i = 0; i < 20; i++) practice(cell(over), s, 200, 0, 0, () => 0, character);
    return s;
  };
  assert.ok(after(leaning('learning', 0.9), 0)[index.toolmaking] > after(neutral(), 0)[index.toolmaking]);
  const lost = (c: number[]) => after(c, 0.8, { fish: 0 })[index.fishing];
  assert.ok(lost(leaning('tradition', 0.9)) > lost(neutral()));
});

test('sharing softens disasters, at a cost in ordinary years', () => {
  const people = (character: number[], draw: number, supply: number) =>
    survival(cell(), { ...residents(400), character }, supply, () => draw).people;
  assert.ok(people(leaning('sharing', 0.95), 0.001, 400) > people(neutral(), 0.001, 400));
  assert.ok(people(leaning('sharing', 0.95), 0.7, 400) < people(neutral(), 0.7, 400));
});

test('no disaster can kill more people than there are', () => {
  const b = residents(16);
  b.skills = b.skills.map(() => 0);
  b.character = neutral().map(() => 0.02);
  for (const kind of [0.001, 0.195, 0.485, 0.99])
    for (const force of [0.5, 0.999]) {
      let n = 0;
      const { people } = survival(cell({ temperature: 5 }), b, 20, () => (n++ === 1 ? kind : force));
      assert.ok(people >= 0, `${kind} ${people}`);
    }
});

test('wanderers leave sooner, the pious stay, and hunger can empty a region', () => {
  const cells = [cell({ neighbors: [1] }), cell({ x: 0.505, neighbors: [0] })];
  function trips(character: number[], crowding: number, room: number) {
    let left = 0, emptied = 0, x = 1;
    const random = () => ((x = (x * 48271) % 2147483647) / 2147483647);
    for (let i = 0; i < 4000; i++) {
      const t = journey(cells, 0, { ...residents(200), character }, crowding, false, () => room, random);
      if (t) left++;
      if (t?.arrived && t.sent === 200) emptied++;
    }
    return { left, emptied };
  }
  const base = trips(neutral(), 0.8, 1000);
  assert.ok(trips(leaning('wanderlust', 0.95), 0.8, 1000).left > 1.3 * base.left);
  assert.ok(trips(leaning('piety', 0.95), 0.8, 1000).left < 0.9 * base.left);
  assert.equal(base.emptied, 0);
  assert.ok(trips(neutral(), 2, 1000).emptied > 0);
  assert.equal(trips(neutral(), 2, 100).emptied, 0, 'nobody abandons home for a place without room');
});

test('only the hungry take full land, more often if fierce, and only from another people', () => {
  const cells = [cell({ neighbors: [1] }), cell({ x: 0.505, neighbors: [0] })];
  function raids(aggression: number, crowding: number, rival: boolean) {
    let won = 0, x = 1;
    const random = () => ((x = (x * 48271) % 2147483647) / 2147483647);
    for (let i = 0; i < 6000; i++) {
      const b = { ...residents(300), character: leaning('aggression', aggression) };
      const t = journey(cells, 0, b, crowding, false, () => 0, random, 1, () =>
        rival ? { people: 200, aggression: 0.5 } : undefined);
      if (!t) continue;
      assert.equal(t.sent, t.arrived + t.returned + t.deaths);
      if (t.casualties !== undefined) won++;
    }
    return won;
  }
  assert.ok(raids(0.9, 1.4, true) > 3 * raids(0.2, 1.4, true));
  assert.equal(raids(0.9, 0.9, true), 0);
  assert.equal(raids(0.9, 1.4, false), 0);
});

test('character stays in range, drifts around its founding, and daughters differ', () => {
  let x = 1;
  const random = () => ((x = (x * 48271) % 2147483647) / 2147483647);
  const start = CHARACTER.map((_, i) => 0.2 + 0.08 * i);
  const quiet = { hungry: false, depleted: false, disaster: false, visited: true };
  let c = start;
  const mean = CHARACTER.map(() => 0);
  for (let i = 0; i < 5000; i++) {
    c = shape(c, start, { ...quiet, disaster: random() < 0.06, depleted: random() < 0.5 }, random);
    assert.ok(c.every((v) => v > 0 && v < 1));
    c.forEach((v, k) => (mean[k] += v / 5000));
  }
  mean.forEach((v, k) => assert.ok(Math.abs(v - start[k]) < 0.06, CHARACTER[k]));
  assert.notDeepEqual(mutate(start, random), start);
});

test('switches isolate one cause at a time', () => {
  const cells = [cell({ neighbors: [1] }), cell({ x: 0.505, neighbors: [0] })];
  const life = { seed: 1, origin: 0, learning: [1] };
  const peak = Math.round(glaciations(1)[0].peak / 1000);
  assert.ok(stoneAge(cells, life)(peak).cold > 0.5);
  assert.equal(stoneAge(cells, life, { iceAges: 0 })(peak).cold, 0);
  assert.equal(stoneAge(cells, life, { depletion: false })(10).stocks.size, 0);
  const plain = stoneAge(cells, life, { character: false, focus: false })(10);
  for (const b of plain.bands.values()) {
    assert.ok(b.character.every((v) => Math.abs(v - 0.5) < 1e-9));
    assert.equal(b.focus, undefined);
  }
  // Ice must not leave traces on the cells shared by every run.
  const before = structuredClone(cells);
  const frame = found(life);
  for (let i = 0; i < 400; i++) century(cells, frame, 1);
  assert.deepEqual(cells, before);
});
