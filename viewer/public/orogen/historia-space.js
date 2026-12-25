// Historia Extera · World Orogen (GPL-3.0), 2026-12-25. The finished planet as from space, for the Prehistory era to lay
// its ice ages on: the Satellite view's own picture, the sea's temperature, and the clouds of its climate.
import { satelliteMap } from './v2/js/evolution/export.js';
import { heightLutOf } from './v2/js/evolution/looks.js';
import { prepareSatellite } from './v2/js/evolution/sat-style.js';
import { cloudFields, cloudGrid, cloudPicture, cloudStorms } from './v2/js/view/clouds.js';

const WIDTH = 2048;
const STILL = 1024;        // the flat map's clouds, which do not drift
const SLICE_MS = 12;

const pause = () => new Promise(done => setTimeout(done));

/** Drawn a slice at a time, so that the page around it goes on answering. */
export async function spaceView(fin, seed) {
    const { raster, climate, rivers } = fin, R = climate.raster;
    while (!prepareSatellite(R, 'year', raster.heightM, raster.w, rivers, raster.water, raster, SLICE_MS)) await pause();
    const { data, W, H } = satelliteMap(fin, WIDTH, 'year', { lut: heightLutOf('relief'), exaggeration: 20 });
    let clouds;
    if (climate.P && climate.T && climate.slp) {
        const fields = cloudFields(climate, 'year'), storms = cloudStorms(seed ?? 0, climate, 'year');
        let still;
        clouds = {
            fields, storms,
            picture() {
                if (still) return still;
                still = document.createElement('canvas');
                still.width = STILL;
                still.height = STILL / 2;
                const pixels = new Uint8ClampedArray(cloudPicture(cloudGrid(fields, storms, STILL), STILL));
                still.getContext('2d').putImageData(new ImageData(pixels, STILL, STILL / 2), 0, 0);
                return still;
            },
        };
    }
    const sea = climate.Tsea && climate.sea
        ? { w: climate.grid.w, h: climate.grid.h, temperatureC: climate.Tsea.year, mask: climate.sea } : undefined;
    return { w: W, h: H, pixels: data, sea, clouds };
}
