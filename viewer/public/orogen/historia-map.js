// Historia Extera · World Orogen (GPL-3.0). The globe of the Prehistory and History eras: the same
// renderer, controls, grid and degree ring as the Planet era, showing whatever the reader paints.
// Isolate the import map, WebGL context and the renderer's window listeners in this document.
import { GlobeView } from './v2/js/app/globe-view.js';
import { drawGraticule } from './v2/js/app/overlays.js';
import { createGraticuleFrame } from './js/graticule-frame.js';
import { steer } from './historia-globe.js';

const GRID = 15;          // degrees, as the Planet era's grid lines open
const canvas = document.querySelector('canvas');
const texture = document.createElement('canvas');
texture.width = 2048;
texture.height = 1024;
const ctx = texture.getContext('2d');
// A disabled or exhausted WebGL context leaves the flat map available.
if (canvas.getContext('webgl2', { antialias: true })) mount();

function mount() {
    const globe = new GlobeView(canvas, texture, { space: true });
    globe.setSmooth(true);
    const ring = createGraticuleFrame(canvas);

    let seen = '';

    window.historiaMap = Object.assign(steer(globe, canvas), {
        draw(base, lines, sea) {
            ctx.drawImage(base, 0, 0, texture.width, texture.height);
            drawGraticule(ctx, texture.width, texture.height, GRID);
            if (lines) ctx.drawImage(lines, 0, 0, texture.width, texture.height);
            globe.setSeaMask(sea);
            globe.textureChanged();
        },
        /** The clouds of a planet's own climate, drifting, or none. */
        clouds(cover) {
            const touch = matchMedia('(pointer: coarse)').matches, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
            globe.setClouds({ on: !!cover, fields: cover?.fields, storms: cover?.storms, drift: !still, lit: !touch, shadow: !touch });
        },
        /** The place under a point of this document, or null off the globe. */
        point(x, y) {
            const uv = globe.uvAt(x, y);
            return uv && { x: uv.x * 100, y: (1 - uv.y) * 100 };
        },
        /** The new view, in pixels of this document, when it has changed. */
        render() {
            // Out of sight there is nothing to measure. Coming back is a resize, which draws again.
            if (!innerWidth || !innerHeight) return null;
            globe.resize();
            if (!globe.renderIfNeeded()) return null;
            // Clouds drift many times a second. What is laid over the globe only moves with the camera.
            const now = [innerWidth, innerHeight, ...globe.camera.position.toArray()].join();
            if (now === seen) return null;
            seen = now;
            const view = globe.frameView(), { cam, local, toScreen, d } = view;
            ring.globe({ ...view, spacing: GRID });
            return {
                width: innerWidth,
                height: innerHeight,
                zoom: (globe.home - 1) / (d - 1),
                project({ x, y }) {
                    const p = local((x / 50 - 1) * Math.PI, (0.5 - y / 100) * Math.PI);
                    // A point is on the near face when its outward normal faces the camera.
                    if (p[0] * cam[0] + p[1] * cam[1] + p[2] * cam[2] <= 1) return null;
                    const [sx, sy] = toScreen(p);
                    return { x: sx, y: sy };
                },
            };
        },
    });
}
