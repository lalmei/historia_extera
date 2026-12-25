// Historia Extera · World Orogen (GPL-3.0), 2026-12-24. One way to steer every era's globe.
// GlobeView keeps its own dragging, inertia and limits. This adds what the reader's buttons and
// keys need, and lets one era hand its view to the next.

const ASIDE = 1.18;       // how much farther out home is than GlobeView's own, leaving room for the degree ring
const GLIDE_MS = 450;

/** The meridian, in degrees, through the middle of a frame's land. */
export function landLongitude({ owner, type }, { numCells, xyz }) {
    let x = 0, y = 0;
    for (let i = 0; i < numCells; i++) if (owner[i] >= 0 && type[i]) { x += xyz[3 * i]; y += xyz[3 * i + 1]; }
    return Math.atan2(y, x) * 180 / Math.PI;
}

/** @param {import('./v2/js/app/globe-view.js').GlobeView} globe */
export function steer(globe, canvas) {
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const distance = globe.home * ASIDE;
    let flight = 0;

    // Percent of an equirectangular map, from the north-west corner, as the reader's own points are.
    const view = () => {
        const { x, y, z } = globe.camera.position, d = Math.hypot(x, y, z);
        return {
            x: (Math.atan2(-z, x) / (2 * Math.PI) + 0.5) * 100,
            y: (0.5 - Math.asin(y / d) / Math.PI) * 100,
            distance: globe.zoomTo,
        };
    };
    const face = (x, y) => {
        globe.lookAt(Math.max(-89, Math.min(89, 90 - y * 1.8)), x * 3.6 - 180);
        globe._dirty = true;
    };
    const stop = () => cancelAnimationFrame(flight);
    /** At once, for a globe nobody was looking at. */
    const show = to => {
        stop();
        globe.camera.position.setLength(to.distance);
        globe.zoomTo = to.distance;
        face(to.x, to.y);
    };
    /** Turn there the short way round. The zoom eases by itself. */
    const glide = (x, y) => {
        stop();
        if (still.matches || !canvas.clientWidth) return face(x, y);
        const from = view(), dx = x - from.x - 100 * Math.round((x - from.x) / 100), dy = y - from.y;
        const start = performance.now();
        const step = now => {
            const t = Math.min(1, Math.max(0, (now - start) / GLIDE_MS)), k = t * t * (3 - 2 * t);
            face(from.x + dx * k, from.y + dy * k);
            if (t < 1) flight = requestAnimationFrame(step);
        };
        flight = requestAnimationFrame(step);
    };

    const steered = {
        canvas,
        view,
        show,
        /** Where reset returns to. */
        home: view(),
        centre: glide,
        zoom(factor) {
            const flat = globe.map && globe.mapView;
            if (!flat) return globe.zoomBy(1 / factor);
            flat.anchor = null;
            flat.zoomTo = Math.max(0.5, Math.min(20, flat.zoomTo * factor));
        },
        reset() {
            if (globe.map) {
                Object.assign(globe.mapView, { zoom: 1, zoomTo: 1, panX: 0, panY: 0, anchor: null });
                globe._dirty = true;
                return;
            }
            globe.zoomTo = distance;
            glide(steered.home.x, steered.home.y);
        },
    };

    show({ ...steered.home, distance });
    canvas.tabIndex = 0;
    canvas.addEventListener('pointerdown', stop);
    canvas.addEventListener('wheel', stop, { passive: true });
    canvas.addEventListener('keydown', event => {
        const { key } = event;
        const dx = Number(key === 'ArrowRight') - Number(key === 'ArrowLeft');
        const dy = Number(key === 'ArrowDown') - Number(key === 'ArrowUp');
        if (dx || dy) {
            stop();
            const { x, y } = view();
            face(x + dx * 2.8, y + dy * 5.6);
        } else if (key === '+' || key === '=') steered.zoom(1.35);
        else if (key === '-' || key === '_') steered.zoom(1 / 1.35);
        else if (key === '0' || key === 'Escape') steered.reset();
        else return;
        event.preventDefault();
    });
    return steered;
}
