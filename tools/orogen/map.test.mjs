import { test } from 'node:test';
import assert from 'node:assert/strict';
import { savedRaster } from '../../viewer/public/orogen/historia-relief.js';
import { ZipWriter } from '../../viewer/public/orogen/v2/js/save/zip-io.js';
import { encodeTree, binPieces } from '../../viewer/public/orogen/v2/js/save/tree-codec.js';
import {
    FORMAT, FORMAT_VERSION, FRAME_VERSION, FINISH_VERSION, FRAME_CODEC,
} from '../../viewer/public/orogen/v2/js/save/versions.js';

test('the reader can recover the detailed raster without unpacking any tectonic frames', async () => {
    const zip = new ZipWriter(), encode = text => [new TextEncoder().encode(text)];
    const raster = { w: 2, h: 1, heightM: Int16Array.of(-4200, 124), ocean: Uint8Array.of(1, 0), water: Uint8Array.of(0, 1) };
    const tree = encodeTree({ raster });
    await zip.add('manifest.json', encode(JSON.stringify({
        format: FORMAT, formatVersion: FORMAT_VERSION, frameVersion: FRAME_VERSION,
        finishVersion: FINISH_VERSION, frameCodec: FRAME_CODEC,
        history: { frames: 121 }, detail: { frame: 120 },
    })));
    await zip.add('detail/moment.json', encode(tree.json));
    await zip.add('detail/moment.bin', binPieces(tree));
    const file = zip.finish();
    assert.deepEqual(await savedRaster(file, new AbortController().signal), raster);
    await assert.rejects(savedRaster(file, AbortSignal.abort()), { name: 'AbortError' });
});
