import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { surfaceOf, riverLines, plateMap, platesRow } from '../../viewer/public/orogen/historia.js';
import { DEPOSITS, METALS } from '../../viewer/public/orogen/v2/js/geology/deposits.js';
import { projectLayer } from '../../viewer/public/orogen/v2/js/view/projections.js';

test('the offline bundle includes the module workers and their transitive imports', () => {
    const root = new URL('../../viewer/public/orogen/', import.meta.url);
    const html = readFileSync(new URL('evolution.html', root), 'utf8');
    const imports = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
    const files = new Set();
    for (const [, path] of html.matchAll(/<script [^>]*src="([^"]+)"/g)) files.add(new URL(path, root).href);
    for (const file of files) {
        assert.ok(file.startsWith(root.href), file);
        const source = readFileSync(new URL(file), 'utf8');
        for (const [, path] of source.matchAll(/['"](\.\.?\/[^'"]+?\.js)['"]/g)) files.add(new URL(path, file).href);
        for (const [, name] of source.matchAll(/\bfrom ['"]([\w@][\w@./-]+)['"]/g)) {
            const key = Object.keys(imports).find(k => k === name || k.endsWith('/') && name.startsWith(k));
            assert.ok(key, name);
            files.add(new URL(imports[key] + name.slice(key.length), root).href);
        }
    }
    assert.ok([...files].some(path => path.endsWith('/history-worker.js')));
    assert.ok([...files].some(path => path.endsWith('/finish-worker.js')));
    assert.ok([...files].some(path => path.endsWith('/OrbitControls.js')));
});

test('sampled coast, lake and annual climate preserve the original planet', () => {
    const raster = {
        w: 2, h: 2, heightM: [12, -3, -103, 401], ocean: [1, 0, 1, 0], water: [2, 3, 0, 0],
        geology: { rock: [] }, farming: { crops: [] },
    };
    const climate = { raster: {
        w: 1, h: 2, tAnnual: [-32768, -1250], pAnnual: [0, 1340], koppen: [0, 21], sat: {},
    } };
    const s = surfaceOf({ raster, climate });
    assert.equal(s.width, 1024);
    assert.equal(s.height, 512);
    const corners = a => [a[0], a[1023], a.at(-1024), a.at(-1)];
    assert.deepEqual(corners(s.heightM), [-1, 0, -103, 401]);
    assert.deepEqual(corners(s.lake), [0, 1, 0, 0]);
    assert.deepEqual(corners(s.ocean), [1, 0, 1, 0]);
    assert.deepEqual(corners(s.temperatureC), [15, 15, -12.5, -12.5]);
    assert.deepEqual(corners(s.rainfallMm), [800, 800, 1340, 1340]);
    assert.deepEqual(raster.heightM, [12, -3, -103, 401]);
    assert.throws(() => surfaceOf({ raster, climate: { raster: { ...climate.raster, pAnnual: [] } } }), /missing/);
});

test('ore is the richest metal worth mining, and is absent without deposits', () => {
    const rows = DEPOSITS.length + METALS.length, cells = [0, 1, 2, 3], data = new Uint8Array(rows * 4);
    const put = (metal, cell, v) => { data[(DEPOSITS.length + METALS.findIndex(m => m.id === metal)) * 4 + cell] = v; };
    put('iron', 0, 250);                              // under the sea
    put('copper', 1, 40); put('tin', 1, 90);          // the richer of two
    put('coal', 2, 200); put('salt', 2, 200);         // neither is a metal to mine here
    put('leadZinc', 3, 120);
    data[3] = 255;                                    // a system's row, not a metal's
    const raster = {
        w: 2, h: 2, heightM: [-5, 10, 10, 10], ocean: [1, 0, 0, 0], water: [2, 0, 0, 0],
        geology: { rock: [], deposits: { w: 2, h: 2, cells, data, rows } }, farming: { crops: [] },
    };
    const climate = { raster: { w: 1, h: 1, tAnnual: [900], pAnnual: [700], koppen: [0], sat: {} } };
    const at = s => [s.ore[0], s.ore[1023], s.ore.at(-1024), s.ore.at(-1)];
    assert.deepEqual(at(surfaceOf({ raster, climate })), [0, 90, 0, 120]);
    raster.geology.deposits.rows = rows - 1;
    assert.equal(surfaceOf({ raster, climate }).ore, undefined);
    raster.geology.deposits = null;
    assert.equal(surfaceOf({ raster, climate }).ore, undefined);
});

test('rivers keep their direction and meetings, and lose their dry stretches', () => {
    const rivers = {
        start: [0, 3, 5], lat: [40, 41, 42, 42, 43, 10, 11, 12, 13], lon: [-180, -170, -160, -160, -150, 0, 1, 2, 3],
        q: [100, 100, 100, 400, 400, 25, 25, 25, 25], regime: [0, 1, 0, 2, 0, 2, 3, 2, 0],
    };
    const lines = riverLines(rivers, 1024, 512);
    assert.deepEqual(lines.map(l => l.length / 3), [3, 2, 2, 2]);
    assert.equal(lines[0][0], 0);                                  // the first pixel's centre is the edge
    assert.deepEqual(lines[0].slice(6, 8), lines[1].slice(0, 2));  // a meeting is one and the same point
    assert.deepEqual([lines[0][2], lines[1][2], lines[2][2]], [32768, 65535, 16384]);
    assert.ok(lines[2][4] > lines[3][1]);                          // from the dry point on, a new line
    assert.equal(riverLines({ ...rivers, q: rivers.q.map(() => 0) }, 1024, 512), undefined);
    assert.equal(riverLines(undefined, 1024, 512), undefined);
});

test('plate colors and IDs follow the same meridian without blending adjacent IDs', () => {
    const mesh = { numCells: 3, index: { nearest: (x, y, z) => z < 0 ? 2 : y < 0 ? 0 : 1 } };
    const frame = { owner: [0, 300, -1], type: [1, 1, 0] };
    const map = (variant, centerLon = 0) =>
        plateMap(mesh, { W: 64, look: { frame, centerLon } }, { row: platesRow, variant });
    const ids = map('data');
    assert.equal(ids.kind, 'gray16');
    assert.equal(ids.data[0], 1);
    assert.equal(ids.data[63], 301);
    assert.equal(ids.data.at(-1), 0);
    assert.equal(map('data', 180).data[0], 301);
    assert.deepEqual(new Set(projectLayer(ids, 'robinson').data), new Set([0, 1, 301]));
    const rgba = map('colour').data;
    assert.equal(rgba[3], 255);
    assert.notDeepEqual(rgba.slice(0, 4), rgba.slice(252, 256));
    assert.deepEqual(map('colour', 180).data.slice(0, 4), rgba.slice(252, 256));
});

test('prehistory samples Orogen gathering independently of crops, masking ocean and lake', () => {
    const farming = { w: 2, h: 2, crops: [] };
    for (const key of ['rain', 'warm', 'flood', 'canal', 'pasture', 'soil', 'slope', 'wetland'])
        farming[key] = [255, 255, 0, 255];
    const raster = {
        w: 2, h: 2, heightM: [-12, 3, 10, 10], ocean: [1, 0, 0, 0], water: [2, 3, 0, 0],
        geology: { rock: [] }, farming,
    };
    const climate = { raster: { w: 1, h: 1, tAnnual: [1300], pAnnual: [730], koppen: [7], sat: {} } };
    const { food } = surfaceOf({ raster, climate });
    for (const values of [food.wild, food.fish]) {
        assert.deepEqual([values[0], values[1023], values.at(-1024)], [0, 0, 0]);
        assert.ok(values.at(-1) > 0);
    }
    delete farming.pasture;
    assert.equal(surfaceOf({ raster, climate }).food, undefined);
});
