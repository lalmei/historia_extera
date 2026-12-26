import assert from 'node:assert/strict';
import test from 'node:test';
import type { War } from './types.ts';
import {
  arrowBetween,
  circlePlaces,
  countCrossings,
  graphRealms,
  linkWidth,
  opponentCount,
  pairsOf,
  untangle,
  warLinks,
  warsByRealm,
} from './warGraph.ts';

let nextWar = 0;

function war(aggressor: number, defender: number, startYear: number, endYear?: number, extra: Partial<War> = {}): War {
  const aggressorId = `civ:${aggressor}`;
  const defenderId = `civ:${defender}`;
  nextWar++;
  return {
    id: `war:${nextWar}`,
    name: `War ${nextWar}`,
    cause: 'Conquest',
    outcome: endYear === undefined ? 'Ongoing' : 'Stalemate',
    startYear,
    endYear,
    aggressorId,
    defenderId,
    attackers: [aggressorId],
    defenders: [defenderId],
    battleIds: [],
    cededRegionIds: [],
    attackerLosses: 10,
    defenderLosses: 5,
    ...extra,
  } as War;
}

const realms = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `civ:${index + 1}` }));

test('a pair at war one way has one link, and a pair at war both ways has two', () => {
  const wars = [war(1, 2, 30, 35), war(1, 2, 10, 12), war(2, 1, 50, 51), war(3, 1, 20, 22)];
  const links = warLinks(wars, 100);

  assert.deepEqual(
    links.map((link) => [link.key, link.wars.length, link.dead]),
    [['civ:1>civ:2', 2, 30], ['civ:3>civ:1', 1, 15], ['civ:2>civ:1', 1, 15]],
  );
  assert.deepEqual(links[0].wars.map((one) => one.startYear), [10, 30]);
  assert.equal(pairsOf(wars).length, 2);
});

test('the last year holds every war once and a year before the first holds none', () => {
  const wars = [war(1, 2, 10, 12), war(2, 3, 20, 25), war(1, 2, 99)];
  assert.deepEqual(warLinks(wars, 9), []);
  assert.equal(warLinks(wars, 10).length, 1);

  const all = warLinks(wars, 100).flatMap((link) => link.wars.map((one) => one.id));
  assert.deepEqual(all.sort(), wars.map((one) => one.id).sort());
});

test('a war is under way from its first year to its last, and unfinished only without an end', () => {
  const ended = [war(1, 2, 10, 12)];
  assert.deepEqual([10, 12, 13].map((year) => warLinks(ended, year)[0].underWay), [true, true, false]);
  assert.equal(warLinks(ended, 11)[0].unfinished, false);

  const [open] = warLinks([war(1, 2, 10)], 80);
  assert.equal(open.unfinished, true);
  assert.equal(open.underWay, true);
});

test('allies are counted and listed but never linked', () => {
  const wars = [
    war(1, 2, 10, 12, { attackers: ['civ:1', 'civ:3'], defenders: ['civ:2'] }),
    war(2, 1, 40, 41),
  ];
  assert.deepEqual(graphRealms(realms(4), wars), {
    circle: ['civ:1', 'civ:2'],
    alliesOnly: ['civ:3'],
    neverAtWar: ['civ:4'],
  });
  assert.equal(warLinks(wars, 50).some((link) => link.key.includes('civ:3')), false);
  assert.deepEqual([...warsByRealm(wars, 20)], [['civ:1', 1], ['civ:2', 1], ['civ:3', 1]]);
  assert.equal(warsByRealm(wars, 50).get('civ:1'), 2);
  assert.equal(opponentCount(wars, 'civ:1'), 1);
  assert.equal(opponentCount(wars, 'civ:3'), 0);
});

test('a world without war and a world with one war', () => {
  assert.deepEqual(graphRealms(realms(2), []), { circle: [], alliesOnly: [], neverAtWar: ['civ:1', 'civ:2'] });
  assert.deepEqual(warLinks([], 100), []);
  assert.deepEqual(graphRealms(realms(2), [war(2, 1, 5, 6)]).circle, ['civ:1', 'civ:2']);
});

test('the order around the circle removes crossings and never changes for one world', () => {
  const wars = [war(1, 3, 1, 2), war(2, 4, 1, 2)];
  const order = realms(4).map((realm) => realm.id);
  assert.equal(countCrossings(order, pairsOf(wars)), 1);
  const { circle } = graphRealms(realms(4), wars);
  assert.equal(countCrossings(circle, pairsOf(wars)), 0);
  assert.deepEqual(graphRealms(realms(4), wars).circle, circle);
  assert.deepEqual([...circle].sort(), order);
});

test('no single swap of two realms would remove another crossing', () => {
  const order = realms(9).map((realm) => realm.id);
  const pairs = [[1, 4], [1, 6], [2, 5], [2, 8], [3, 7], [3, 9], [4, 8], [5, 9], [6, 9], [1, 7]]
    .map(([a, b]): [string, string] => [`civ:${a}`, `civ:${b}`]);
  const sorted = untangle(order, pairs);
  const best = countCrossings(sorted, pairs);
  assert.ok(best < countCrossings(order, pairs));
  for (let a = 0; a < sorted.length; a++) {
    for (let b = a + 1; b < sorted.length; b++) {
      const swapped = [...sorted];
      [swapped[a], swapped[b]] = [swapped[b], swapped[a]];
      assert.ok(countCrossings(swapped, pairs) >= best);
    }
  }
});

test('forty realms at war are put in order in less than 50 ms, with no more crossings than before', (t) => {
  const wars = Array.from({ length: 400 }, (_, index) => {
    const aggressor = (index * 7) % 40;
    return war(aggressor + 1, ((aggressor + 1 + ((index * 13) % 5)) % 40) + 1, index);
  });
  // A second family of opponents across the circle, so there is something to untangle.
  wars.push(...Array.from({ length: 40 }, (_, index) => war(index + 1, ((index * 11 + 3) % 40) + 1, index)));
  const pairs = pairsOf(wars.filter((one) => one.aggressorId !== one.defenderId));
  const order = realms(40).map((realm) => realm.id);

  let sorted: string[] = [];
  // The best of ten: the others measure what else the machine was doing.
  const elapsed = Math.min(...Array.from({ length: 10 }, () => {
    const start = performance.now();
    sorted = untangle(order, pairs);
    return performance.now() - start;
  }));

  assert.ok(countCrossings(sorted, pairs) < countCrossings(order, pairs));
  assert.deepEqual([...sorted].sort(), [...order].sort());
  t.diagnostic(`${elapsed.toFixed(1)} ms for ${pairs.length} pairs`);
  assert.ok(elapsed < 50, `${elapsed.toFixed(1)} ms for ${pairs.length} pairs`);
});

test('each further war widens an arrow by the same amount, up to a limit', () => {
  assert.equal(linkWidth(1, 1), linkWidth(1, 40));
  assert.ok(Math.abs(linkWidth(3, 20) - linkWidth(2, 20) - (linkWidth(20, 20) - linkWidth(19, 20))) < 1e-9);
  assert.ok(linkWidth(2, 3) > linkWidth(1, 3));
  assert.equal(linkWidth(40, 40), 10);
});

test('the circle starts at the top, and the two arrows of a pair do not lie on each other', () => {
  const [top, , bottom] = circlePlaces(4, 100);
  assert.ok(Math.abs(top.x) < 1e-9 && Math.abs(top.y + 100) < 1e-9);

  const a = { ...top, r: 5 };
  const b = { ...bottom, r: 5 };
  const there = arrowBetween(a, b, 2, true);
  const back = arrowBetween(b, a, 2, true);
  assert.ok(there.label.x * back.label.x < 0, 'one on each side');
  assert.ok(Math.abs(arrowBetween(a, b, 2, false).label.x) < 1e-9, 'a lone arrow is straight');
  assert.ok(arrowBetween(a, b, 2, false).head.startsWith('0.00,93.00 '), 'the head stops short of the dot');
});
