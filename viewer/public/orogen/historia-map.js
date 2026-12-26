// Historia Extera · World Orogen (GPL-3.0). The globe of the Prehistory and History eras: the same
// renderer, controls, grid and degree ring as the Planet era, showing whatever the reader paints.
// Isolate the import map, WebGL context and the renderer's window listeners in this document.
import * as THREE from 'three';
import { GlobeView } from './v2/js/app/globe-view.js';
import { TileLayers } from './v2/js/evolution/detail-view.js';
import { drawGraticule } from './v2/js/app/overlays.js';
import { createGraticuleFrame } from './js/graticule-frame.js';
import { qualityFor } from './historia-quality.js';
import { steer } from './historia-globe.js';

const GRID = 15;          // degrees, as the Planet era's grid lines open
const NEAREST = 1.15;     // how close to the globe's centre, in radii: the ground has the detail for it
const TILE_SPAN = 15;     // the most tiles across or down (historia-detail.js)
const LINES = 2048;       // the pixels of each of the two pictures of the lines
const SETTLE_MS = 140;
const canvas = document.querySelector('canvas');
const blank = Object.assign(document.createElement('canvas'), { width: 2, height: 1 });
// A disabled or exhausted WebGL context leaves the flat map available.
if (canvas.getContext('webgl2', { antialias: true })) mount();

function mount() {
    const globe = new GlobeView(canvas, blank, { space: true });
    globe.setSmooth(true);
    globe.controls.minDistance = NEAREST;
    // Fine enough that the ground seen from near is round, and lies where the marks over it are.
    globe.globe.geometry.dispose();
    globe.globe.geometry = new THREE.SphereGeometry(1, 512, 256);
    const ring = createGraticuleFrame(canvas), quality = qualityFor(globe.renderer);
    const sharpness = () => Math.min(devicePixelRatio || 1, quality.now.pixels);
    let ratio = globe.renderer.getPixelRatio();
    const layers = new TileLayers(globe, TILE_SPAN);
    const lines = linesOver(globe);
    let fine, drawn, told = '', seenFrom = '', wantedAt = 0, movedAt = 0, settled = true;

    // Nine by nine places of the view, as degrees east and north.
    const places = () => {
        const box = canvas.getBoundingClientRect(), out = [];
        for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) {
            const uv = globe.uvAt(box.left + box.width * i / 8, box.top + box.height * j / 8, box);
            out.push(uv ? [uv.x * 360 - 180, uv.y * 180 - 90] : null);
        }
        return out;
    };
    const near = () => {
        settled = true;
        if (lines.near(drawn?.windowOf(places()))) globe._dirty = true;
    };

    window.historiaMap = Object.assign(steer(globe, canvas), {
        /** `picture`: { base, lines, windowOf }, the surface to show, the image of the lines over it, and what to
         *  draw them sharply in (src/app/mapDetail.ts). */
        draw(picture) {
            const { base } = picture;
            if (drawn?.base !== base) {
                const width = Math.max(2048, base.surface.width), texture = document.createElement('canvas');
                texture.width = width;
                texture.height = width / 2;
                texture.getContext('2d').drawImage(base.surface, 0, 0, width, width / 2);
                globe.setSource(texture);
                globe.setSeaMask(base.sea);
                if (fine !== base.fine) {
                    layers.clear();
                    fine?.rest();
                    fine = base.fine;
                }
                movedAt = wantedAt = 0;
            }
            drawn = picture;
            lines.whole(picture.lines);
            near();
            globe._dirty = true;
        },
        /** 'auto', 'high', 'medium' or 'low'. */
        quality(level) { quality.choose(level); globe._dirty = true; },
        drawing: () => ({ level: quality.level, card: quality.card, weak: quality.weak }),
        /** The clouds of a planet's own climate, drifting, or none. */
        clouds(cover) {
            const light = quality.level === 'low' || matchMedia('(pointer: coarse)').matches, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
            globe.setClouds({ on: !!cover, fields: cover?.fields, storms: cover?.storms, drift: !still, lit: !light, shadow: !light });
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
            const now = performance.now();
            if (sharpness() !== ratio) {
                globe.renderer.setPixelRatio(ratio = sharpness());
                globe._dirty = true;
            }
            if (fine) layers.lay(fine.tiles, 0, fine.paint, 6);
            // The ground passes under the pointer at the same speed from any height.
            globe.controls.rotateSpeed = Math.min(0.6, 0.28 * (globe.camera.position.length() - 1));
            const at = globe.camera.position.toArray().join();
            const moved = at !== seenFrom;
            quality.frame(now, moved);
            seenFrom = at;
            if (moved) { movedAt = now; settled = false; }
            if (fine && movedAt >= wantedAt && now - wantedAt > 100) {
                wantedAt = now;
                fine.want(places(), canvas.clientHeight * sharpness());
            }
            if (!settled && now - movedAt > SETTLE_MS) near();
            if (!globe.renderIfNeeded()) return null;
            // Clouds drift many times a second. What is laid over the globe only moves with the camera.
            const view = [innerWidth, innerHeight, globe.home, at].join();
            if (view === told) return null;
            told = view;
            const seen = globe.frameView(), { cam, local, d } = seen;
            // As it is now: the reader asks later, when the globe may have turned on.
            const lens = new THREE.Matrix4().multiplyMatrices(globe.camera.projectionMatrix, globe.camera.matrixWorldInverse);
            const box = canvas.getBoundingClientRect(), at3 = new THREE.Vector3();
            ring.globe({ ...seen, spacing: GRID });
            return {
                width: innerWidth,
                height: innerHeight,
                zoom: (globe.home - 1) / (d - 1),
                project({ x, y }) {
                    const p = local((x / 50 - 1) * Math.PI, (0.5 - y / 100) * Math.PI);
                    // A point is on the near face when its outward normal faces the camera.
                    if (p[0] * cam[0] + p[1] * cam[1] + p[2] * cam[2] <= 1) return null;
                    at3.set(p[0], p[1], p[2]).applyMatrix4(lens);
                    return { x: box.left + (at3.x + 1) / 2 * box.width, y: box.top + (1 - at3.y) / 2 * box.height };
                },
            };
        },
    });
}

/**
 * Borders, rivers and the grid as pictures of their own over the ground: one of the whole world, and one of what is seen
 * from near, drawn again when the globe comes to rest. A year then costs the globe its lines and never its ground.
 */
function linesOver(globe) {
    const picture = () => {
        const surface = document.createElement('canvas');
        surface.width = LINES;
        surface.height = LINES;
        const texture = new THREE.CanvasTexture(surface);
        texture.premultiplyAlpha = true;
        texture.anisotropy = 4;
        return { surface, texture, ctx: surface.getContext('2d') };
    };
    const all = picture(), close = picture();
    all.surface.height = LINES / 2;
    all.texture.wrapS = THREE.RepeatWrapping;
    close.texture.minFilter = THREE.LinearFilter;
    close.texture.generateMipmaps = false;
    const box = new THREE.Vector4();
    const { material } = globe.globe, compile = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
        compile(shader, renderer);
        Object.assign(shader.uniforms, {
            uLines: { value: all.texture }, uNear: { value: close.texture }, uNearBox: { value: box },
        });
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform sampler2D uLines, uNear; uniform vec4 uNearBox;')
            .replace('diffuseColor *= sampledDiffuseColor;', `vec2 inNear = vec2(fract(tcS.x - uNearBox.x) / max(uNearBox.z, 1e-6), (1.0 - tcS.y - uNearBox.y) / max(uNearBox.w, 1e-6));
    bool isNear = uNearBox.z > 0.0 && inNear.x < 1.0 && inNear.y > 0.0 && inNear.y < 1.0;
    vec4 line = isNear ? texture2D(uNear, vec2(inNear.x, 1.0 - inNear.y)) : textureGrad(uLines, tcS, gxS, gyS);
    // Laid over in the screen's own values, as a canvas would.
    vec3 below = pow(max(sampledDiffuseColor.rgb, 0.0), vec3(1.0 / 2.2));
    diffuseColor.rgb *= pow(below * (1.0 - line.a) + line.rgb, vec3(2.2));`);
    };
    material.needsUpdate = true;

    let image, drawnBox;
    const clear = ({ ctx, surface }) => ctx.clearRect(0, 0, surface.width, surface.height);
    return {
        whole(next) {
            image = next;
            drawnBox = undefined;
            const { ctx, surface, texture } = all;
            clear(all);
            drawGraticule(ctx, surface.width, surface.height, GRID);
            if (image) ctx.drawImage(image, 0, 0, surface.width, surface.height);
            texture.needsUpdate = true;
        },
        /** Whether anything changed. */
        near(part) {
            const key = part && [part.x, part.y, part.width, part.height].join();
            if (key === drawnBox) return false;
            drawnBox = key;
            if (!part) { box.set(0, 0, 0, 0); return true; }
            const { ctx, texture } = close;
            clear(close);
            const X = fraction => (fraction - part.x) / part.width * LINES;
            const Y = fraction => (fraction - part.y) / part.height * LINES;
            ctx.strokeStyle = window.orogenTheme.token('map-grid') || 'rgba(255,255,255,0.22)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            const step = GRID / 360;
            for (let at = Math.ceil(part.x / step) * step; at < part.x + part.width; at += step) {
                ctx.moveTo(X(at), 0);
                ctx.lineTo(X(at), LINES);
            }
            for (let at = 2 * step; at < 1; at += 2 * step) {
                ctx.moveTo(0, Y(at));
                ctx.lineTo(LINES, Y(at));
            }
            ctx.stroke();
            // The image again on either side, for a view across the date line.
            if (image) for (let turn = Math.floor(part.x); turn < part.x + part.width; turn++) {
                const from = Math.max(turn, part.x), to = Math.min(turn + 1, part.x + part.width);
                ctx.drawImage(image,
                    (from - turn) * image.width, part.y * image.height, (to - from) * image.width, part.height * image.height,
                    X(from), 0, X(to) - X(from), LINES);
            }
            box.set(part.x - Math.floor(part.x), part.y, part.width, part.height);
            texture.needsUpdate = true;
            return true;
        },
    };
}
