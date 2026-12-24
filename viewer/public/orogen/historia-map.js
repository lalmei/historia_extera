// Historia Extera · World Orogen (GPL-3.0). The same camera, light and controls as Evolution.
// Isolate the import map, WebGL context and the renderer's window listeners in this document.
import { GlobeView } from './v2/js/app/globe-view.js';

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

    window.historiaMap = {
        canvas,
        draw(base, lines, sea) {
            ctx.drawImage(base, 0, 0, texture.width, texture.height);
            if (lines) ctx.drawImage(lines, 0, 0, texture.width, texture.height);
            globe.setSeaMask(sea);
            globe.textureChanged();
        },
        zoom: factor => globe.zoomBy(factor),
        centre(x, y) {
            globe.lookAt(90 - y * 1.8, x * 3.6 - 180);
            globe.zoomBy(globe.home / globe.zoomTo);
        },
        turn(dx, dy) {
            const { x, y } = this.point(innerWidth / 2, innerHeight / 2);
            globe.lookAt(Math.min(89, Math.max(-89, 90 - y * 1.8 + dy)), x * 3.6 - 180 + dx);
            globe.zoomBy(1);
        },
        point(x, y) {
            const uv = globe.uvAt(x, y);
            return uv && { x: uv.x * 100, y: (1 - uv.y) * 100 };
        },
        render() {
            globe.resize();
            if (!globe.renderIfNeeded()) return null;
            const { cam, local, toScreen, d } = globe.frameView();
            return {
                zoom: (globe.home - 1) / (d - 1),
                project({ x, y }) {
                    const p = local((x / 50 - 1) * Math.PI, (0.5 - y / 100) * Math.PI);
                    // A point is on the near face when its outward normal faces the camera.
                    if (p[0] * cam[0] + p[1] * cam[1] + p[2] * cam[2] <= 1) return null;
                    const [sx, sy] = toScreen(p);
                    return { x: sx * 100 / innerWidth, y: sy * 100 / innerHeight };
                },
            };
        },
    };
}
