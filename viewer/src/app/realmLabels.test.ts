import assert from 'node:assert/strict';
import test from 'node:test';
import { contains, layoutNames, overlaps, type Box, type Town } from './mapLabels.ts';
import { initialView, mapScale } from './mapView.ts';
import {
  layoutRealmNames, realmNamesOpacity, realmPlaces, type RealmName, type RealmPlace,
} from './realmLabels.ts';
import { buildGrid } from './territory.ts';
import type { ExportWorld, Region } from './types.ts';

/** A world drawn as text: one letter per region, named after the realm that owns it. */
function draw(rows: string[], periodic = false) {
  const width = rows[0].length;
  const world = {
    minX: 0, minZ: 0, width, height: rows.length, regionSize: 1, eastWestPeriodic: periodic,
  } as ExportWorld;
  const owners = new Map<string, string>();
  const regions = rows.flatMap((row, z) => [...row].map((letter, x) => {
    const id = `reg:${z * width + x}`;
    if (letter !== '.') owners.set(id, letter);
    return { id, minX: x, minZ: z, width: 1, height: 1 } as Region;
  }));
  return realmPlaces(buildGrid(world, regions), owners);
}

const measure = (name: string, size: number) => name.length * size / 2;

function realm(id: string, x: number, y: number, regions = 1): RealmName {
  return { id, name: `Realm ${id}`, x, y, regions, area: regions * 9, colour: 'red', faded: false };
}

function layout(realms: RealmName[], side = 800, view = initialView, controls: Box[] = [], periodic = false) {
  return layoutRealmNames(realms, view, side, periodic, controls, measure);
}

const middle = (box: Box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test('a name sits on the largest part of its realm', () => {
  const [one] = draw(['..........', '...A......', ...Array(8).fill('..........')]);
  assert.deepEqual(one, { id: 'A', x: 35, y: 15, regions: 1, area: 100 });

  const [several] = draw(['A...AAA...', '....AAA...', 'AA........', ...Array(7).fill('..........')]);
  assert.deepEqual(several, { id: 'A', x: 55, y: 10, regions: 9, area: 600 });
});

test('corners do not join two parts, and equal parts always give the first in reading order', () => {
  const rows = ['A.........', '.A........', ...Array(8).fill('..........')];
  const [place] = draw(rows);
  assert.deepEqual([place.x, place.y, place.regions], [5, 5, 2]);
  assert.deepEqual(draw(rows), [place]);
});

test('a realm across the seam has one part and one name', () => {
  const rows = ['AA......AA', ...Array(9).fill('..........')];
  const places = draw(rows, true);
  assert.equal(places.length, 1);
  near(places[0].x % 100, 0);
  assert.equal(places[0].area, 400);
  assert.deepEqual([draw(rows)[0].x, draw(rows)[0].area], [10, 200]);
  // Two regions west of the seam and one east of it: the centre is west, on the far side.
  near(draw(['A.......AA', ...rows.slice(1)], true)[0].x, 95);
});

test('a crescent keeps its name off the land it surrounds', () => {
  const places = draw(['AAA.......', 'ABA.......', 'AAA.......', ...Array(7).fill('..........')]);
  const a = places.find((place) => place.id === 'A')!;
  assert.ok(!(a.x > 10 && a.x < 20 && a.y > 10 && a.y < 20));
  assert.ok(a.x < 30 && a.y < 30);
});

test('a realm without land has no name, and others keep their place', () => {
  const before = draw(['A...B.....', ...Array(9).fill('..........')]);
  const after = draw(['A.........', ...Array(9).fill('..........')]);
  const placeOf = (places: RealmPlace[], id: string) => places.find((place) => place.id === id);
  assert.equal(placeOf(after, 'B'), undefined);
  assert.deepEqual(placeOf(after, 'A'), placeOf(before, 'A'));
});

test('text grows with the realm on the screen, within bounds', () => {
  const size = (regions: number, zoom: number) => {
    const pan = { x: (1 - zoom) / 2, y: (1 - zoom) / 2 };
    return layout([realm('A', 50, 50, regions)], 800, { zoom, pan })[0].size;
  };
  assert.equal(size(1, 1), 12);
  assert.ok(size(16, 1) > size(4, 1));
  assert.ok(size(4, 4) > size(4, 1));
  assert.equal(size(400, 4), 26);
});

test('a name is centred, and the larger realm wins a disputed place', () => {
  const small = realm('small', 50, 50, 1);
  const large = realm('large', 50, 50, 4);
  const labels = layout([small, large]);
  assert.deepEqual(labels.map((label) => label.realm.id), ['large', 'small']);
  assert.deepEqual(middle(labels[0]), { x: 400, y: 400 });
  assert.ok(middle(labels[1]).y < 400);
  assert.ok(!overlaps(labels[0], labels[1]));

  const crowd = layout([1, 2, 3, 4, 5].map((n) => realm(String(n), 50, 50, 1)));
  assert.deepEqual(crowd.map((label) => middle(label).y - 400), [0, -19, 19]);
});

test('names keep clear of the controls and inside the map', () => {
  const [low] = layout([realm('A', 50, 50)], 800, initialView, [{ x: 300, y: 330, width: 200, height: 78 }]);
  assert.ok(middle(low).y > 400);
  const [edge] = layout([realm('A', 0.5, 0.5)]);
  assert.deepEqual([edge.x, edge.y], [0, 0]);
  assert.deepEqual(layout([{ ...realm('A', 50, 50), name: 'x'.repeat(200) }]), []);
});

test('a town name never covers a realm name, though its dot may lie under one', () => {
  const taken = layout([realm('A', 50, 50, 4)]);
  const towns: Town[] = [0, 1, 2, 3].map((i) => ({
    id: `set:${i}`, name: `Town ${i}`, tier: 'City', capital: true, faded: false, x: 50 + i, y: 50,
  }));
  assert.ok(contains(taken[0], { x: 400, y: 400 }));
  const view = { zoom: 2, pan: { x: -0.5, y: -0.5 } };
  const labels = layoutNames({ towns, obstacles: [] }, view, 800, false,
    mapScale(2, 800).symbols, [], measure, undefined, taken);
  assert.ok(labels.length > 0);
  for (const label of labels) assert.ok(!overlaps(label, taken[0]));
});

test('names fade out as hamlets get theirs', () => {
  assert.deepEqual([1, 7, 8, 9, 64].map(realmNamesOpacity), [1, 1, 0.5, 0, 0]);
  assert.deepEqual(layout([realm('A', 50, 50)], 800, { zoom: 9, pan: { x: -4, y: -4 } }), []);
});

test('on a wrapped flat map a name follows the copy of its realm in view', () => {
  const view = { zoom: 2, pan: { x: 0.5, y: -0.5 } };
  assert.equal(layout([realm('A', 90, 50)], 800, view).length, 0);
  const [label] = layout([realm('A', 90, 50)], 800, view, [], true);
  near(middle(label).x, 240);
});

test('on the globe a realm on the far side has no name and one near the edge has a smaller one', () => {
  // Look straight at the point (50, 50) of a sphere that fills the map.
  const project = ({ x, y }: { x: number; y: number }) => {
    const lon = (x / 50 - 1) * Math.PI;
    const lat = (0.5 - y / 100) * Math.PI;
    if (Math.cos(lat) * Math.cos(lon) <= 0) return null;
    return { x: 50 + 50 * Math.cos(lat) * Math.sin(lon), y: 50 - 50 * Math.sin(lat) };
  };
  const realms = [realm('front', 50, 50, 4), realm('edge', 70, 50, 3), realm('back', 0, 50, 2)];
  const labels = layoutRealmNames(realms, initialView, 800, false, [], measure, project);
  assert.deepEqual(labels.map((label) => label.realm.id), ['front', 'edge']);
  assert.deepEqual(middle(labels[0]), { x: 400, y: 400 });
  assert.ok(labels[1].size < labels[0].size);
});

test('one year of a full world takes under 4 ms, since playback redraws every year', () => {
  const rows = Array.from({ length: 32 }, (_, z) => Array.from({ length: 32 }, (_, x) =>
    String.fromCharCode(65 + Math.floor(z / 8) * 4 + Math.floor(x / 8))).join(''));
  const times = Array.from({ length: 21 }, () => {
    const start = performance.now();
    layout(draw(rows).map((place) => ({ ...realm(place.id, 0, 0), ...place })));
    return performance.now() - start;
  }).sort((a, b) => a - b);
  assert.ok(times[10] < 4, `median ${times[10]} ms`);
});
