import assert from 'node:assert/strict';
import test from 'node:test';
// @ts-ignore: a script of the exporter, without types of its own
import { legendEdges, stretched } from '../../dev/game/settings.mjs';
// @ts-ignore: as above
import { scaleOf } from '../../dev/game/scale.mjs';

test('a planet of legend has its hot south at the equator and its cold north at the top', () => {
  for (const [north, south] of [[70, -55], [60, -50], [88, -60]]) {
    const [top, bottom] = legendEdges(north, south);
    assert.equal(bottom, 0);
    assert.ok(top > 60 && top <= 90, `${top}`);
  }
  assert.ok(legendEdges(88, -60)[0] > legendEdges(60, -50)[0]);
});

test('the sea level is given for a picture stretched from its darkest to its lightest grey', () => {
  const scale = scaleOf({ coast: 0.3, top: 3600 }), whole = stretched(scale, [0, 65535]), part = stretched(scale, [1200, 52000]);
  assert.ok(Math.abs(whole.sea - 0.3) < 1e-9 && whole.highest === 5000);
  assert.ok(Math.abs(1200 + part.sea * (52000 - 1200) - 0.3 * 65535) < 1e-6);
  // The sea stands as far between the lowest and the highest metre as between the greys.
  assert.ok(Math.abs(-part.lowest / (part.highest - part.lowest) - part.sea) < 1e-3);
});
