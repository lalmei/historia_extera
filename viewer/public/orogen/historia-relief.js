// Historia Extera · World Orogen (GPL-3.0). Paint once, independently of the year and camera.
import { openPlanet } from './v2/js/save/planet-file.js';
import { ZipReader } from './v2/js/save/zip-io.js';
import { allocArrays, arrayFiller, decodeTree } from './v2/js/save/tree-codec.js';
import { migrateMoment } from './v2/js/save/migrations.js';
import { heightLutOf } from './v2/js/evolution/looks.js';
import { paintFinished } from './v2/js/evolution/finish-view.js';

// Use Orogen's version checks, streaming CRC reader and migrations, but skip
// the mesh and plate history. Only the finished moment is needed on the map.
export async function savedRaster(file, signal) {
    const { manifest, detailBytes } = await openPlanet(file);
    if (!detailBytes) throw new Error('No readable detailed moment');
    const zip = await ZipReader.open(file);
    const tree = await zip.json('detail/moment.json');
    const arrays = allocArrays(tree.a);
    const fill = arrayFiller(tree.a, arrays);
    for await (const chunk of zip.pieces('detail/moment.bin')) {
        signal.throwIfAborted();
        fill.push(chunk);
    }
    fill.done();
    const { moment, note } = migrateMoment(decodeTree(tree, arrays), manifest.finishVersion);
    if (!moment) throw new Error(note);
    return moment.raster;
}

export function relief(raster) {
    if (!raster.w || raster.w !== 2 * raster.h ||
        !['heightM', 'water', 'ocean'].every(key => raster[key]?.length === raster.w * raster.h))
        throw new Error('Incomplete relief');
    const width = 2048;
    const surface = document.createElement('canvas'), sea = document.createElement('canvas');
    surface.width = sea.width = width;
    surface.height = sea.height = width / 2;
    const image = new ImageData(width, width / 2), mask = new ImageData(width, width / 2);
    paintFinished(raster, { width, image }, heightLutOf('relief'), {
        lakes: true, seaImage: mask.data, seaWidth: width,
    });
    surface.getContext('2d').putImageData(image, 0, 0);
    sea.getContext('2d').putImageData(mask, 0, 0);
    return { surface, sea };
}
