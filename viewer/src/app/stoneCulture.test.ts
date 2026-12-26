import assert from 'node:assert/strict';
import test from 'node:test';
import { describe, found, type Frame, type Habitat } from './evolution/stoneAgeModel.ts';
import { evolveCultures } from './evolution/stoneCulture.ts';
import { index } from './evolution/stoneSkills.ts';

function cell(neighbors: number[] = []): Habitat {
  return {
    x: 0.5,
    y: 0.5,
    quality: 1,
    temperature: 19,
    rain: 1100,
    coast: false,
    lakeside: false,
    neighbors,
    straits: [],
  };
}

function population(...sizes: number[]) {
  const frame = found({ origin: 0, seed: 1, learning: [0, 1] });
  const founder = frame.bands.get(0)!;
  sizes.forEach((people, i) => frame.bands.set(i, { ...structuredClone(founder), people }));
  return frame;
}

function advance(cells: Habitat[], frame: Frame, ticks: number, rate = 1) {
  for (let t = 0; t < ticks; t++) {
    frame.year += 100;
    evolveCultures(cells, frame, [], () => 0.5, rate);
  }
}

test('isolation alone never splits communities whose practices remain identical', () => {
  const frame = population(120, 60);
  advance([cell(), cell()], frame, 500);
  assert.equal(frame.cultures.length, 1);
  assert.equal(frame.contacts.length, 0);
});

test('a learned specialization persists in a daughter lineage after a long separation', () => {
  const frame = population(120, 40, 60);
  const coast = { ...cell([2]), coast: true, wild: 0.01, fish: 0.5 };
  const cells = [cell(), coast, { ...coast, neighbors: [1] }];
  const first = frame.bands.get(1)!,
    second = frame.bands.get(2)!;
  first.skills[index.fishing] = 1;
  second.skills[index.fishing] = 1;
  advance(cells, frame, 5);
  assert.equal(frame.cultures.length, 1);
  advance(cells, frame, 100);
  assert.equal(frame.cultures.length, 2);
  const daughter = frame.cultures[1];
  assert.equal(first.culture, daughter.id);
  assert.equal(second.culture, daughter.id);
  assert.equal(daughter.region, 2);
  assert.equal(daughter.parent, 0);
  assert.equal(daughter.specialty, index.fishing);
  assert.ok(first.traits![2] > first.traits![0]);
  assert.equal(frame.events.find((e) => e.kind === 'split')!.year, daughter.year);
  first.skills.fill(0);
  assert.equal(daughter.founding[index.fishing], 1);
  assert.equal(describe(frame).people, 220);
});

test('knowledge moves one encounter at a time and ties fade without renewed visits', () => {
  const frame = population(210, 150, 120);
  const cells = [cell([1]), cell([0, 2]), cell([1])];
  const middle = frame.bands.get(1)!,
    end = frame.bands.get(2)!;
  const before = middle.skills[index.foraging];
  frame.bands.get(0)!.skills[index.foraging] = 1;
  advance(cells, frame, 1);
  assert.ok(middle.skills[index.foraging] > before);
  assert.equal(end.skills[index.foraging], before);
  assert.equal(frame.contacts.length, 2);
  const ties = frame.contacts,
    copy = structuredClone(ties);
  advance(cells, frame, 20, 0);
  assert.deepEqual(ties, copy);
  assert.equal(frame.contacts.length, 0);
});

test('neither teaching nor intermarriage can bypass a closed strait', () => {
  const frame = population(150, 120);
  const cells = [0, 1].map((i) => ({ ...cell(), coast: true, straits: [1 - i] }));
  const source = frame.bands.get(0)!;
  source.skills[index.foraging] = 1;
  advance(cells, frame, 2);
  assert.equal(frame.contacts.length, 0);
  source.skills.fill(1);
  advance(cells, frame, 1);
  assert.equal(frame.contacts.length, 1);
  source.skills[index.navigation] = 0;
  advance(cells, frame, 1);
  assert.equal(frame.contacts.length, 0);
});

test('renewed ties blend traditions before assimilation and preserve the ancestry record', () => {
  const frame = population(350, 200);
  const small = frame.bands.get(1)!;
  small.skills.fill(1);
  const cells = [cell(), cell()];
  advance(cells, frame, 50);
  assert.equal(frame.cultures.length, 2);
  // Customs go on changing in a living tradition. What it descends from does not.
  const ancestry = () => frame.cultures.map(({ customs: _, ...rest }) => rest);
  const archive = structuredClone(ancestry());
  cells[0].neighbors = [1];
  cells[1].neighbors = [0];
  advance(cells, frame, 10);
  assert.ok(small.share > 0);
  assert.equal(small.minority, 0);
  assert.equal(small.culture, 1);
  advance(cells, frame, 100);
  assert.equal(small.culture, 0);
  assert.equal(describe(frame).people, 550);
  assert.equal(describe(frame).census.size, 1);
  assert.deepEqual(ancestry(), archive);
  assert.equal(frame.events.filter((e) => e.kind === 'merge' && e.into === 0 && e.culture === 1).length, 1);
});

test('a migrant encounter counts once per pair and fades when either endpoint empties', () => {
  const frame = population(200, 150);
  const cells = [cell([1]), cell([0])];
  const moves = [
    { from: 0, to: 1, strength: 1, migrants: 20 },
    { from: 1, to: 0, strength: 1, migrants: 30 },
  ];
  evolveCultures(cells, frame, moves, () => 0.5, 0);
  assert.equal(frame.contacts.length, 1);
  assert.equal(frame.contacts[0].migrants, 50);
  assert.equal(moves[0].migrants, 20);
  frame.bands.delete(1);
  advance(cells, frame, 1);
  assert.deepEqual(frame.contacts, []);
});
