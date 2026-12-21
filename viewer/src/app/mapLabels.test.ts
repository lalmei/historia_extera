import assert from 'node:assert/strict';
import test from 'node:test';
import { contains, layoutNames, type Box, type Town } from './mapLabels.ts';
import { mapScale } from './mapView.ts';

function town(name: string, tier: Town['tier'], x: number, y = 50): Town {
  return { id: name, name, tier, x, y, capital: false, faded: false };
}

const measure = (name: string) => name.length * 8;

function atZoom(towns: Town[], zoom: number, controls: Box[] = []) {
  const centre = (1 - zoom) / 2;
  return layoutNames(
    { towns, obstacles: [] }, { zoom, pan: { x: centre, y: centre } },
    800, false, mapScale(zoom, 800).symbols, controls, measure,
  );
}

test('names appear by current tier, with a capital eligible at the first zoom step', () => {
  const towns = [
    town('Mill', 'Hamlet', 55),
    town('Oak', 'Village', 52),
    town('Port', 'Town', 50),
    town('City', 'City', 48),
    { ...town('Seat', 'Town', 45), capital: true },
  ];
  const names = (zoom: number) => atZoom(towns, zoom).map(({ town }) => town.name);
  assert.deepEqual(names(1), []);
  assert.deepEqual(names(1.35), ['Seat', 'City']);
  assert.deepEqual(names(2), ['Seat', 'City', 'Port']);
  assert.deepEqual(names(4), ['Seat', 'City', 'Port', 'Oak']);
  assert.deepEqual(names(8), ['Seat', 'City', 'Port', 'Oak', 'Mill']);
});

function assertSeparate(boxes: Box[]) {
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) {
      assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x ||
        a.y + a.height <= b.y || b.y + b.height <= a.y);
    }
  }
}

test('a crowded group leaves dots and controls clear and defers names that cannot fit', () => {
  const group = Array.from({ length: 14 }, (_, i) => town('Village ' + i, 'Village', 50 + i / 100));
  const towns = [...group, town('Capital', 'City', 50, 49.9)];
  const controls = [{ x: 405, y: 335, width: 160, height: 125 }];
  const labels = atZoom(towns, 5, controls);
  assert.equal(labels[0].town.name, 'Capital');
  assert.ok(labels.length > 1 && labels.length < towns.length);
  assertSeparate([...labels, ...controls]);
  for (const label of labels) {
    for (const { x, y } of towns) {
      assert.ok(!contains(label, { x: 400 + (x - 50) * 40, y: 400 + (y - 50) * 40 }));
    }
  }
});

test('neighbours on opposite sides of the seam share one layout on a narrow screen', () => {
  const towns = [town('Phaselitsa', 'City', 0), town('Tenajradec', 'Town', 99.609375)];
  const view = { zoom: 64, pan: { x: 0.375, y: -31.5 } };
  const labels = layoutNames({ towns, obstacles: [] }, view, 300, true, mapScale(64, 300).symbols, [], measure);
  assert.equal(labels.length, 2);
  assertSeparate(labels);
  for (const label of labels) {
    assert.ok(label.x >= 0 && label.x + label.width <= 300);
    assert.ok(label.y >= 0 && label.y + label.height <= 300);
  }
  const bounded = layoutNames({ towns, obstacles: [] }, view, 300, false, mapScale(64, 300).symbols, [], measure);
  assert.deepEqual(bounded.map((label) => label.town.name), ['Phaselitsa']);
});

test('labels reposition around other map marks and never truncate a long name', () => {
  const towns = [town('Harbour', 'Town', 50)];
  const view = { zoom: 2, pan: { x: -0.5, y: -0.5 } };
  const icon = { x: 50, y: 50, offset: { mx: 52, my: 50 }, radius: 1.2 };
  const [label] = layoutNames({ towns, obstacles: [icon] }, view, 800, false, mapScale(2, 800).symbols, [], measure);
  assert.ok(label.x + label.width < 400);
  assert.deepEqual(atZoom([town('x'.repeat(110), 'City', 50)], 2), []);
});
