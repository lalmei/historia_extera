// Historia Extera, 2026-12-25. The planet's ground in three dimensions, to fly over. It has the shape of the globe and is
// built of square tiles, finer towards the reader, whose heights and colours come from historia-ground.js. The page that
// holds it speaks to it as it does to the globe of historia-map.js. Lengths are in kilometres, and places in fractions of
// the map from its north-west corner.
import * as THREE from 'three';
import { AIR, CLOUD, HIGHEST, skyOver, SUNLIT } from './historia-sky.js';
import { qualityFor } from './historia-quality.js';
import { levelled } from './historia-level.js';
import { campsOver } from './historia-camps.js';
import { townsOver } from './historia-towns.js';

const RADIUS = 6371, TILE = 256, CELLS = 64, FIRST = 2, LAST = 12;
/** How long after it moved the view counts as at rest, and is drawn in full. */
const REST_MS = 170;
const NEAREST = 4, FARTHEST = 7000, FOV = 45;
/** How far off the globe shows the same width of country, and how far out it starts, to agree with it on both. */
const FROM_GLOBE = 0.55, WHOLE = 3.2 * RADIUS;

const canvas = document.querySelector('canvas');
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
const wrap = u => u - Math.floor(u);

/** Up, east and north at a place. */
function frameAt(u, v) {
    const lon = (2 * u - 1) * Math.PI, lat = (0.5 - v) * Math.PI;
    const cl = Math.cos(lon), sl = Math.sin(lon), cp = Math.cos(lat), sp = Math.sin(lat);
    return {
        up: new THREE.Vector3(cp * cl, sp, -cp * sl),
        east: new THREE.Vector3(-sl, 0, -cl),
        north: new THREE.Vector3(-sp * cl, cp, sp * sl),
    };
}
const placeOf = p => ({ u: Math.atan2(-p.z, p.x) / (2 * Math.PI) + 0.5, v: 0.5 - Math.asin(clamp(p.y / p.length(), -1, 1)) / Math.PI });

function mount(renderer) {
    renderer.autoClear = false;
    const quality = qualityFor(renderer);
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;     // the pictures are shown as they were painted
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 1, 1000);
    const shared = { uTall: { value: 6 }, uSteep: { value: 6 }, uHaze: { value: 1000 } };
    const sky = skyOver(renderer, camera, shared, RADIUS), towns = townsOver(scene, shared, RADIUS, frameAt), camps = campsOver(scene, shared, RADIUS, frameAt);
    camera.layers.enable(1);        // what is seen and casts no shadow
    /** Where the ground is level for a town, and whether that has changed. */
    let sites = [], sited = '';
    const tiles = new Map(), indices = tileIndices();
    let picture, version = 0, dirty = true, clock = 0, finest = FIRST, ordered = '', built = 0, seenFrom = '', movedAt = -Infinity;

    // ------------------------------------------------------------------------------------------------ the camera
    /** What the camera turns about, how far off it is, its bearing, and its height above the ground as an angle. */
    const eye = { u: 0.5, v: 0.5, far: 1800, bearing: 0, tilt: 0.7 };
    let farTo = eye.far, floor = 0;
    const steered = { home: { x: 50, y: 50 } };

    /** The height of the ground, from the finest tile there is of it. */
    const heightAt = (u, v) => {
        u = wrap(u);
        for (let L = finest; L >= FIRST; L--) {
            const n = 1 << L, tx = Math.floor(u * n), ty = clamp(Math.floor(v * n / 2), 0, n / 2 - 1), tile = tiles.get(keyOf(L, tx, ty));
            if (!tile?.high) continue;
            const x = clamp((u * n - tx) * CELLS, 0, CELLS - 1e-6), y = clamp((v * n / 2 - ty) * CELLS, 0, CELLS - 1e-6);
            const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, at = j * (CELLS + 1) + i, h = tile.high;
            return (1 - fy) * ((1 - fx) * h[at] + fx * h[at + 1]) + fy * ((1 - fx) * h[at + CELLS + 1] + fx * h[at + CELLS + 2]);
        }
        return 0;
    };
    const tall = () => shared.uTall.value;
    const above = p => { const { u, v } = placeOf(p); return p.length() - RADIUS - tall() * heightAt(u, v); };

    function aim() {
        const frame = frameAt(eye.u, eye.v), { up, east, north } = frame;
        const ahead = north.clone().multiplyScalar(Math.cos(eye.bearing)).addScaledVector(east, Math.sin(eye.bearing));
        // The ground under the middle changes as finer tiles come, and the camera follows without a jolt.
        const target = up.clone().multiplyScalar(RADIUS + floor);
        camera.position.copy(target).addScaledVector(up, eye.far * Math.sin(eye.tilt)).addScaledVector(ahead, -eye.far * Math.cos(eye.tilt));
        const least = 0.06 * eye.far + 0.2, clear = above(camera.position);
        if (clear < least) camera.position.setLength(camera.position.length() + least - clear);
        camera.up.copy(up).multiplyScalar(Math.cos(eye.tilt)).addScaledVector(ahead, Math.sin(eye.tilt));
        camera.lookAt(target);
        const over = Math.max(0.1, camera.position.length() - RADIUS);
        const horizon = Math.sqrt(over * (2 * RADIUS + over));
        camera.near = 0.2 * Math.max(0.2, Math.min(Math.max(least, clear), eye.far));
        camera.far = horizon + Math.sqrt(2 * RADIUS * (1 + tall() * HIGHEST)) + 100;
        shared.uHaze.value = 0.9 * horizon + 0.6 * eye.far + 80;
        camera.aspect = Math.max(1e-3, innerWidth / Math.max(1, innerHeight));
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        sky.aim(frame, 90 - 180 * eye.v);
        return { horizon, up, middle: target.addScaledVector(ahead, 0.7 * eye.far) };
    }

    // ------------------------------------------------------------------------------------------------ the tiles
    const frustum = new THREE.Frustum(), ball = new THREE.Sphere(), matrix = new THREE.Matrix4();
    /** Whether a tile can be seen, and how near its nearest ground is. */
    function sight(L, tx, ty, horizon) {
        const n = 1 << L, { up } = frameAt((tx + 0.5) / n, (ty + 0.5) * 2 / n);
        const half = Math.min(1.42 * RADIUS, Math.PI * RADIUS / n * Math.SQRT2);
        ball.center.copy(up).multiplyScalar(RADIUS);
        ball.radius = half + tall() * HIGHEST * 0.6;
        const away = camera.position.distanceTo(ball.center);
        if (away - ball.radius > horizon + Math.sqrt(2 * RADIUS * tall() * 4) || !frustum.intersectsSphere(ball)) return null;
        return Math.max(away - half, camera.near * 2, 0.7 * (camera.position.length() - RADIUS - tall() * 2));
    }

    function choose(horizon) {
        frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        // The sizes of a texel of the first level, seen from a kilometre off, in pixels.
        const pixels = innerHeight * Math.min(devicePixelRatio || 1, quality.now.pixels) / (2 * Math.tan(FOV * Math.PI / 360));
        const wanted = [], shown = [], waiting = [], leaves = [];
        const leaf = (L, tx, ty) => {
            const away = sight(L, tx, ty, horizon);
            return away === null ? null : { L, tx, ty, away, coarse: 2 * Math.PI * RADIUS / ((1 << L) * TILE) / away * pixels, inside: null };
        };
        const n = 1 << FIRST;
        for (let ty = 0; ty < n / 2; ty++) for (let tx = 0; tx < n; tx++) { const one = leaf(FIRST, tx, ty); if (one) leaves.push(one); }
        // The ground that is coarsest to the eye is parted first, so that where there are too many tiles the far ones stay whole.
        const part = one => { if (one.L < LAST && one.coarse > 1.7) waiting.push(one); };
        leaves.forEach(part);
        for (let count = leaves.length; waiting.length && count < quality.now.tiles;) {
            let at = 0;
            for (let i = 1; i < waiting.length; i++) if (waiting[i].coarse > waiting[at].coarse) at = i;
            const [one] = waiting.splice(at, 1);
            one.inside = [0, 1, 2, 3].map(q => leaf(one.L + 1, 2 * one.tx + (q & 1), 2 * one.ty + (q >> 1))).filter(Boolean);
            count += one.inside.length;
            one.inside.forEach(part);
        }
        const visit = ({ L, tx, ty, away, inside }) => {
            const tile = tiles.get(keyOf(L, tx, ty)), ready = Boolean(tile?.mesh);
            if (tile) tile.used = ++clock;
            wanted.push({ L, tx, ty, order: 1000 * L + away / RADIUS * 100 });
            if (inside) {
                const from = shown.length;
                // A tile gives way only once everything finer that is in view is there.
                if (inside.map(visit).every(Boolean)) return true;
                shown.length = from;
            }
            if (ready) shown.push(tile);
            return ready;
        };
        leaves.forEach(visit);
        return { wanted, shown };
    }

    /** Shows the finest ground there is wherever `near` says so, also behind the reader, for its shadows. */
    function casters(near) {
        for (const tile of tiles.values()) if (tile.mesh) tile.mesh.visible = false;
        const visit = (L, tx, ty) => {
            const tile = tiles.get(keyOf(L, tx, ty)), n = 1 << L;
            const centre = tile?.mesh?.position ?? frameAt((tx + 0.5) / n, (ty + 0.5) * 2 / n).up.multiplyScalar(RADIUS);
            if (!near(centre, Math.min(1.42 * RADIUS, Math.PI * RADIUS / n * Math.SQRT2) + tall() * HIGHEST)) return;
            const inside = [0, 1, 2, 3].map(q => [2 * tx + (q & 1), 2 * ty + (q >> 1)]);
            if (!tile?.shown && L < finest && inside.some(([x, y]) => tiles.get(keyOf(L + 1, x, y))?.mesh)) {
                for (const [x, y] of inside) visit(L + 1, x, y);
            } else if (tile?.mesh) tile.mesh.visible = true;
        };
        const n = 1 << FIRST;
        for (let ty = 0; ty < n / 2; ty++) for (let tx = 0; tx < n; tx++) visit(FIRST, tx, ty);
    }

    function fetchTiles(wanted) {
        const keys = new Set(wanted.map(({ L, tx, ty }) => keyOf(L, tx, ty)));
        for (const [key, tile] of tiles) if (tile.stop && !keys.has(key)) { tile.stop.abort(); tiles.delete(key); }
        for (const { L, tx, ty, order } of wanted) {
            const key = keyOf(L, tx, ty), known = tiles.get(key);
            if (known) { if (known.ticket) known.ticket.order = order; continue; }
            // Two pixels more all round, for the slopes and for heights that agree along the sides.
            const W = TILE * (1 << L), win = { W, x0: tx * TILE - 2, y0: ty * TILE - 2, w: TILE + 4, h: TILE + 4 };
            const tile = { L, tx, ty, win, stop: new AbortController(), ticket: { order }, used: ++clock, version: -1 };
            const { land } = picture.base;
            tiles.set(key, tile);
            land.dig(win, tile.stop.signal, tile.ticket).then(async data => {
                // Two cells of a town at least, or the ground cannot follow.
                const level = await levelled(data, win, sites, RADIUS, 2 * TILE / CELLS);
                if (tiles.get(key) !== tile) return;
                tile.data = data;
                tile.stop = tile.ticket = undefined;
                tile.high = heightsOf(level);
                tile.slopes = slopesOf(level, win);
                finest = Math.max(finest, L);
                dirty = true;
            }, cause => {
                if (cause.name === 'AbortError') { if (tiles.get(key) === tile) tiles.delete(key); return; }
                // The tile stays, without ground, so that it is not asked for again with every frame.
                tile.stop = tile.ticket = undefined;
                console.error(cause);
            });
        }
        const { keep } = quality.now;
        if (tiles.size > keep) {
            const old = [...tiles].filter(([key, tile]) => !keys.has(key) && tile.L > FIRST).sort((a, b) => a[1].used - b[1].used);
            for (const [key, tile] of old.slice(0, tiles.size - keep)) { drop(tile); tiles.delete(key); }
        }
    }

    function drop(tile) {
        tile.stop?.abort();
        if (!tile.mesh) return;
        scene.remove(tile.mesh);
        tile.mesh.geometry.dispose();
        tile.mesh.material.uniforms.uGround.value.dispose();
        tile.mesh.material.uniforms.uSlopes.value.dispose();
        tile.mesh.material.dispose();
    }

    function dropAll() {
        for (const tile of tiles.values()) drop(tile);
        tiles.clear();
        finest = FIRST;
        dirty = true;
    }

    const sheets = new Map();
    const sheetOf = size => {
        if (!sheets.has(size)) sheets.set(size, Object.assign(document.createElement('canvas'), { width: size, height: size }).getContext('2d'));
        return sheets.get(size);
    };
    /** The ground of a tile, and the borders, rivers and roads that cross it. */
    function paint(tile) {
        const { base, lines } = picture, n = 1 << tile.L;
        // A tile keeps the size it was first painted at.
        const size = tile.painted ??= quality.now.painted, ctx = sheetOf(size);
        if (tile.data) {
            tile.ground = base.land.paint?.(tile.data, tile.win);
            tile.data = undefined;
        }
        const part = (image, w, h) => ctx.drawImage(image, tile.tx / n * w, 2 * tile.ty / n * h, w / n, 2 * h / n, 0, 0, size, size);
        ctx.imageSmoothingQuality = 'high';
        if (tile.ground) ctx.drawImage(tile.ground, 2, 2, TILE, TILE, 0, 0, size, size);
        else part(base.surface, base.surface.width, base.surface.height);
        if (lines) part(lines, lines.width, lines.height);
        tile.version = version;
        if (!tile.mesh) {
            const texture = new THREE.CanvasTexture(ctx.canvas);
            texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
            tile.mesh = meshOf(tile, indices, shared, texture);
            tile.slopes = undefined;
            built++;
            tile.mesh.visible = false;
            scene.add(tile.mesh);
        }
        // Tiles are painted on the same sheet, so its picture goes to the graphics card at once.
        const texture = tile.mesh.material.uniforms.uGround.value;
        texture.needsUpdate = true;
        renderer.initTexture(texture);
    }

    // ------------------------------------------------------------------------------------------- what is where
    /** The ground under a point of the screen. */
    function pick(x, y) {
        const ray = new THREE.Vector3(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2, 0.5).unproject(camera).sub(camera.position).normalize();
        const p = new THREE.Vector3();
        let before = 0;
        for (let t = camera.near, k = 0; k < 400 && t < camera.far; k++) {
            const over = above(p.copy(camera.position).addScaledVector(ray, t));
            if (over <= 0) {
                let from = before, to = t;
                for (let q = 0; q < 18; q++) {
                    const middle = (from + to) / 2;
                    if (above(p.copy(camera.position).addScaledVector(ray, middle)) > 0) from = middle; else to = middle;
                }
                return placeOf(p);
            }
            before = t;
            t += Math.max(0.35 * over, 0.004 * t, 0.02);
        }
        return null;
    }

    const spot = new THREE.Vector3(), step = new THREE.Vector3();
    /** What the camera sees now, to ask of later, when it may have moved on. */
    function seenNow() {
        const from = camera.position.clone(), lens = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        const field = new THREE.Frustum().setFromProjectionMatrix(lens);
        return { project: place => project(place, from, lens), across: (place, km) => across(place, km, from, field) };
    }

    function project({ x, y }, from, lens) {
        const u = x / 100, v = y / 100;
        const ground = frameAt(u, v).up.multiplyScalar(RADIUS + tall() * heightAt(u, v));
        spot.copy(ground).applyMatrix4(lens);
        if (spot.z > 1 || spot.z < -1 || Math.abs(spot.x) > 1.6 || Math.abs(spot.y) > 1.6) return null;
        // Behind a mountain, or beyond the horizon.
        const away = ground.distanceTo(from), up = ground.length();
        for (let t = 0.02; t < 0.95; t *= 1.35) {
            step.copy(ground).lerp(from, t);
            if (above(step) < -0.004 * away * (t < 0.1 ? 1 : 0.2) || step.length() < Math.min(up, RADIUS) - 0.01 * away) return null;
        }
        return { x: (spot.x + 1) / 2 * innerWidth, y: (1 - spot.y) / 2 * innerHeight };
    }

    /** How many pixels something `km` wide has at a place, or null out of sight. */
    function across({ x, y }, km, from, field) {
        const u = x / 100, v = y / 100;
        ball.center.copy(frameAt(u, v).up).multiplyScalar(RADIUS + tall() * heightAt(u, v));
        ball.radius = km / 2;
        const away = from.distanceTo(ball.center), over = Math.max(0.1, from.length() - RADIUS);
        if (away > Math.sqrt(over * (2 * RADIUS + over)) + 3 * km || !field.intersectsSphere(ball)) return null;
        return km / Math.max(away, km / 2) * innerHeight / (2 * Math.tan(FOV * Math.PI / 360));
    }

    // ------------------------------------------------------------------------------------------------ steering
    const moveTo = (u, v) => { eye.u = wrap(u); eye.v = clamp(v, 0.03, 0.97); dirty = true; };
    /** Over the ground, in kilometres to the right and ahead. */
    const travel = (right, ahead) => {
        const s = Math.sin(eye.bearing), c = Math.cos(eye.bearing), east = right * c + ahead * s, north = ahead * c - right * s;
        const narrow = Math.max(0.1, Math.sin(Math.PI * eye.v));
        moveTo(eye.u + east / (2 * Math.PI * RADIUS * narrow), eye.v - north / (Math.PI * RADIUS));
    };
    const turn = (bearing, tilt) => {
        eye.bearing += bearing;
        eye.tilt = clamp(eye.tilt + tilt, 0.12, 1.55);
        dirty = true;
    };
    const zoom = (factor, x = innerWidth / 2, y = innerHeight / 2) => {
        const next = clamp(farTo / factor, NEAREST, FARTHEST), place = factor > 1 && pick(x, y);
        // Coming closer, it goes to what is under the pointer.
        if (place && farTo > next) {
            const share = 1 - next / farTo, du = place.u - eye.u;
            if (Math.abs(place.v - eye.v) < 0.25) moveTo(eye.u + (du - Math.round(du)) * share, eye.v + (place.v - eye.v) * share);
        }
        farTo = next;
        dirty = true;
    };
    const perPixel = () => 2 * eye.far * Math.tan(FOV * Math.PI / 360) / Math.max(1, innerHeight);

    const held = new Map();
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    canvas.addEventListener('pointerdown', event => {
        canvas.setPointerCapture(event.pointerId);
        held.set(event.pointerId, { x: event.clientX, y: event.clientY, turning: event.button === 2 || event.ctrlKey || event.shiftKey });
    });
    canvas.addEventListener('pointermove', event => {
        const last = held.get(event.pointerId);
        if (!last) return;
        const dx = event.clientX - last.x, dy = event.clientY - last.y, other = [...held].find(([id]) => id !== event.pointerId)?.[1];
        if (other) {
            // Two fingers: apart to come closer, round to turn, and together up or down to tilt.
            const ax = last.x - other.x, ay = last.y - other.y, bx = ax + dx, by = ay + dy;
            zoom(clamp(Math.hypot(bx, by) / Math.max(1, Math.hypot(ax, ay)), 0.8, 1.25));
            turn(-Math.atan2(ax * by - ay * bx, ax * bx + ay * by), dy * 0.002);
        } else if (last.turning) turn(dx * 0.005, dy * 0.005);
        else travel(-dx * perPixel(), dy * perPixel() / Math.max(0.35, Math.sin(eye.tilt)));
        last.x = event.clientX;
        last.y = event.clientY;
    });
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(end, event => held.delete(event.pointerId));
    canvas.addEventListener('wheel', event => {
        event.preventDefault();
        const steps = event.deltaY / (event.deltaMode === 0 ? 100 : event.deltaMode === 1 ? 3 : 1);
        zoom(1.18 ** clamp(-steps, -2, 2), event.clientX, event.clientY);
    }, { passive: false });

    // Keys are held down to fly, so they act with every frame.
    const keys = new Set();
    let shifted = false;
    const flying = {
        ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
    }, turning = { KeyQ: [-1, 0], KeyE: [1, 0], PageUp: [0, 1], KeyR: [0, 1], PageDown: [0, -1], KeyF: [0, -1] };
    canvas.addEventListener('keydown', event => {
        shifted = event.shiftKey;
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        if (flying[event.code] || turning[event.code]) keys.add(event.code);
        else if (event.key === '+' || event.key === '=') zoom(1.35);
        else if (event.key === '-' || event.key === '_') zoom(1 / 1.35);
        else if (event.key === '0' || event.key === 'Escape') steered.reset();
        else return;
        event.preventDefault();
    });
    canvas.addEventListener('keyup', event => { shifted = event.shiftKey; keys.delete(event.code); });
    canvas.addEventListener('blur', () => keys.clear());
    let before = performance.now();
    function fly(now) {
        const seconds = Math.min(0.1, (now - before) / 1000);
        before = now;
        for (const key of keys) {
            if (flying[key] && shifted) turn(flying[key][0] * 0.9 * seconds, flying[key][1] * 0.6 * seconds);
            else if (flying[key]) travel(flying[key][0] * eye.far * 0.7 * seconds, flying[key][1] * eye.far * 0.7 * seconds);
            else turn(turning[key][0] * 0.9 * seconds, turning[key][1] * 0.6 * seconds);
        }
        if (Math.abs(farTo / eye.far - 1) > 0.002) { eye.far *= (farTo / eye.far) ** Math.min(1, 9 * seconds); dirty = true; }
        const ground = tall() * heightAt(eye.u, eye.v);
        if (Math.abs(ground - floor) > 0.0005 * eye.far) { floor += (ground - floor) * Math.min(1, 7 * seconds); dirty = true; }
    }

    Object.assign(steered, {
        canvas,
        view: () => ({ x: eye.u * 100, y: eye.v * 100, distance: Math.max(1.16, 1 + eye.far / RADIUS / FROM_GLOBE) }),
        show({ x, y, distance }) {
            moveTo(x / 100, y / 100);
            eye.far = farTo = clamp(((distance ?? 1.5) - 1) * RADIUS * FROM_GLOBE, NEAREST, 1800);
        },
        centre: (x, y) => moveTo(x / 100, y / 100),
        zoom: factor => zoom(factor),
        reset() {
            Object.assign(eye, { bearing: 0, tilt: 0.7 });
            farTo = 1800;
            moveTo(steered.home.x / 100, steered.home.y / 100);
        },
        /** How many times taller the ground is than it should be. */
        raise(times) {
            shared.uTall.value = times;
            // The light finds the relief also where it is drawn no taller than it is, and does not tear it where it is.
            shared.uSteep.value = 1.8 * times ** 0.65;
            dirty = true;
        },
        /** The hour of the day where the reader looks, and whether clouds are drawn. */
        light(hour, clouds) { sky.set(hour, clouds); dirty = true; },
        /** `picture`: { base, lines }, the surface with its `land` and the image of the lines over it. */
        draw(next) {
            // The same ground under another layer's colours keeps its shape.
            if (picture?.base.land !== next.base.land) dropAll();
            picture = next;
            version++;
            dirty = true;
        },
        /** Level ground for towns: { x, y, reach, level() }, in hundredths of the map and kilometres. */
        level(places) {
            sites = places.map(({ x, y, reach, level }) => ({ u: wrap(x / 100), v: y / 100, reach, level }));
            const next = sites.map(({ u, v, reach }) => [u, v, reach].join()).join(';');
            if (next !== sited) dropAll();
            sited = next;
        },
        towns(list) { towns.show(list); dirty = true; },
        /** Camps, which stand on the ground as it is: { id, x, y, made }. */
        camps(list) { camps.show(list); dirty = true; },
        point(x, y) {
            const place = pick(x, y);
            return place && { x: place.u * 100, y: place.v * 100 };
        },
        render() {
            if (!innerWidth || !innerHeight) return null;
            const now = performance.now();
            fly(now);
            const at = [eye.u, eye.v, eye.far, eye.bearing, eye.tilt].join(), moves = at !== seenFrom;
            if (moves) movedAt = now;
            seenFrom = at;
            // While the view moves it has fewer pixels, and all of them again as soon as it rests.
            const { pixels, moving } = quality.now, ratio = Math.min(devicePixelRatio || 1, pixels) * (now - movedAt < REST_MS ? moving : 1);
            const size = [innerWidth, innerHeight, ratio].join();
            if (size !== ordered) {
                ordered = size;
                renderer.setPixelRatio(ratio);
                renderer.setSize(innerWidth, innerHeight, false);
                dirty = true;
            }
            const drawn = dirty;
            if (quality.frame(now, moves && drawn)) sky.quality(quality.now);
            if (!drawn) return null;
            dirty = false;
            const { horizon, up, middle } = aim();
            if (picture?.base.land) {
                const { wanted, shown } = choose(horizon);
                fetchTiles(wanted);
                // A few pictures a frame. What is already drawn keeps its old lines until its turn comes.
                const until = performance.now() + quality.now.paintMs, due = wanted
                    .map(({ L, tx, ty, order }) => [tiles.get(keyOf(L, tx, ty)), order])
                    .filter(([tile]) => tile?.high && tile.version !== version)
                    .sort(([a, x], [b, y]) => Number(Boolean(a.mesh)) - Number(Boolean(b.mesh)) || x - y);
                for (const [tile] of due) {
                    dirty = true;
                    if (performance.now() > until) break;
                    paint(tile);
                }
                for (const tile of tiles.values()) tile.shown = false;
                for (const tile of shown) tile.shown = true;
                const settled = towns.settle((u, v) => tall() * heightAt(u, v));
                camps.settle((u, v) => tall() * heightAt(u, v), `${built}:${shown.length}:${tall()}`);
                if (sky.shade(scene, middle, up, 2.4 * eye.far, casters, [built, shown.length, settled].join(':'))) dirty = true;
                for (const tile of tiles.values()) if (tile.mesh) tile.mesh.visible = tile.shown;
            }
            renderer.clear();
            sky.behind();
            renderer.render(scene, camera);
            sky.before();
            return { width: innerWidth, height: innerHeight, zoom: Math.max(0.5, WHOLE / eye.far * FROM_GLOBE), ...seenNow() };
        },
        /** 'auto', 'high', 'medium' or 'low'. */
        quality(level) { quality.choose(level); sky.quality(quality.now); dirty = true; },
        drawing: () => ({ level: quality.level, card: quality.card, weak: quality.weak }),
        /** For tests and curious readers. */
        state: () => ({ ...eye, ...sky.state(), quality: quality.level, pixels: renderer.getPixelRatio(), tiles: tiles.size, towns: towns.count, camps: camps.count, shown: [...tiles.values()].filter(tile => tile.mesh?.visible).length,
            waiting: [...tiles.values()].filter(tile => tile.stop).length, finest }),
    });
    sky.quality(quality.now);
    window.historiaMap = steered;
}

const keyOf = (L, tx, ty) => L * 2 ** 40 + tx * 2 ** 20 + ty;

/** Heights at the corners of a tile's cells, in kilometres, with water level. Corners are shared with the tiles beside. */
function heightsOf({ h, sea }) {
    const out = new Float32Array((CELLS + 1) ** 2), pixels = TILE / CELLS, w = TILE + 4;
    const high = i => sea[i] ? 0 : Math.max(0, h[i]);
    for (let j = 0; j <= CELLS; j++) for (let i = 0; i <= CELLS; i++) {
        const at = (j * pixels + 1) * w + i * pixels + 1;
        out[j * (CELLS + 1) + i] = (high(at) + high(at + 1) + high(at + w) + high(at + w + 1)) / 4;
    }
    return out;
}

/** The slope of every pixel of a tile to the east and to the north, and whether it is water, for the light. */
function slopesOf({ h, sea, wat }, { W, y0 }) {
    const w = TILE + 4, out = new Uint16Array(4 * TILE * TILE), half = THREE.DataUtils.toHalfFloat, pixelKm = 2 * Math.PI * RADIUS / W;
    const dry = new Uint16Array(2);
    dry[1] = half(1);
    const high = i => sea[i] ? 0 : h[i];
    for (let y = 0; y < TILE; y++) {
        const narrow = Math.max(0.05, Math.sin(Math.PI * clamp((y0 + y + 2.5) / (W / 2), 0, 1)));
        for (let x = 0; x < TILE; x++) {
            const at = (y + 2) * w + x + 2, to = 4 * ((TILE - 1 - y) * TILE + x), water = sea[at] || wat[at] === 1 || wat[at] === 2;
            if (!water) {
                out[to] = half(clamp((high(at + 1) - high(at - 1)) / (2 * pixelKm * narrow), -50, 50));
                out[to + 1] = half(clamp((high(at - w) - high(at + w)) / (2 * pixelKm), -50, 50));
            }
            out[to + 2] = dry[water ? 1 : 0];
        }
    }
    return out;
}

/** Triangles of a tile, and of a skirt round it that hides the cracks beside coarser neighbours. */
function tileIndices() {
    const n = CELLS + 1, out = [];
    for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
        const a = j * n + i;
        out.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
    let low = n * n;
    for (const corner of rimOf()) {
        for (let k = 0; k < CELLS; k++) out.push(corner(k), corner(k + 1), low + k, low + k, corner(k + 1), low + k + 1);
        low += n;
    }
    return new THREE.BufferAttribute(new Uint16Array(out), 1);
}
const rimOf = () => {
    const n = CELLS + 1;
    return [k => k, k => (n - 1) * n + k, k => k * n, k => k * n + n - 1];
};

function meshOf({ L, tx, ty, high, slopes }, indices, shared, texture) {
    const n = 1 << L, side = CELLS + 1, count = side * side + 4 * side, centre = frameAt((tx + 0.5) / n, (ty + 0.5) * 2 / n).up.multiplyScalar(RADIUS);
    const position = new Float32Array(3 * count), up = new Float32Array(3 * count), uv = new Float32Array(2 * count), tall = new Float32Array(2 * count);
    // Every column has one longitude and every row one latitude.
    const cosines = turn => { const angles = Array.from({ length: side }, (_, k) => turn(k)); return [angles.map(Math.cos), angles.map(Math.sin)]; };
    const [cl, sl] = cosines(i => (2 * (tx + i / CELLS) / n - 1) * Math.PI), [cp, sp] = cosines(j => (0.5 - (ty + j / CELLS) * 2 / n) * Math.PI);
    const put = (at, i, j, down) => {
        const x = cp[j] * cl[i], y = sp[j], z = -cp[j] * sl[i], a = 3 * at, b = 2 * at;
        // From the middle of the tile, as the graphics card's numbers are too short for metres on a planet.
        position[a] = x * RADIUS - centre.x; position[a + 1] = y * RADIUS - centre.y; position[a + 2] = z * RADIUS - centre.z;
        up[a] = x; up[a + 1] = y; up[a + 2] = z;
        uv[b] = i / CELLS; uv[b + 1] = 1 - j / CELLS;
        tall[b] = high[j * side + i]; tall[b + 1] = down;
    };
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) put(j * side + i, i, j, 0);
    let at = side * side;
    const down = 0.02 * 2 * Math.PI * RADIUS / n;
    for (const corner of rimOf()) for (let k = 0; k < side; k++) { const c = corner(k); put(at++, c % side, Math.floor(c / side), down); }

    // The graphics card has them from the first picture on, and the page needs them no more.
    const sent = (array, size) => new THREE.BufferAttribute(array, size).onUpload(function () { this.array = null; });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', sent(position, 3));
    geometry.setAttribute('up', sent(up, 3));
    geometry.setAttribute('uv', sent(uv, 2));
    geometry.setAttribute('tall', sent(tall, 2));
    geometry.setIndex(indices);
    // three.js sorts by it, and would look for the places that are gone.
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.PI * RADIUS / n * Math.SQRT2);
    const lie = new THREE.DataTexture(slopes, TILE, TILE, THREE.RGBAFormat, THREE.HalfFloatType);
    lie.minFilter = lie.magFilter = THREE.LinearFilter;
    lie.needsUpdate = true;
    lie.onUpdate = () => { lie.image.data = null; lie.onUpdate = null; };
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
        uniforms: { ...shared, uGround: { value: texture }, uSlopes: { value: lie } },
        side: THREE.DoubleSide,
        vertexShader: `attribute vec3 up; attribute vec2 tall; uniform float uTall; varying vec2 vPlace; varying vec3 vUp, vRay, vAt;
            void main() {
                vec4 at = modelMatrix * vec4(position + up * (tall.x * uTall - tall.y), 1.0), seen = modelViewMatrix * vec4(position + up * (tall.x * uTall - tall.y), 1.0);
                vPlace = uv; vUp = up; vAt = at.xyz; vRay = (vec4(seen.xyz, 0.0) * viewMatrix).xyz;
                gl_Position = projectionMatrix * seen;
            }`,
        fragmentShader: `${AIR} ${CLOUD} ${SUNLIT}
            uniform sampler2D uGround, uSlopes; uniform float uTall, uSteep, uHaze;
            varying vec2 vPlace; varying vec3 vUp, vRay, vAt;
            void main() {
                vec3 up = normalize(vUp), ray = normalize(vRay), east = normalize(vec3(up.z, 0.0, -up.x)), north = cross(up, east);
                vec4 lie = texture2D(uSlopes, vPlace);
                vec3 tilt = east * lie.x + north * lie.y, normal = normalize(up - uSteep * tilt);
                float high = dot(up, uSun), far = length(vRay), sun;
                vec3 colour = texture2D(uGround, vPlace).rgb * lightOn(vAt, up, normal, normalize(up - uTall * tilt), sun);
                if (lie.z > 0.01) {
                    // The sun in the water, and the sky where it is seen from low.
                    float glint = max(0.0, dot(up, normalize(uSun - ray)));
                    colour += lie.z * sun * sunlight(high) * (0.55 * pow(glint, 420.0) + 0.16 * pow(glint, 40.0));
                    colour = mix(colour, airOf(ray, up), lie.z * 0.45 * pow(1.0 - max(0.0, -dot(ray, up)), 5.0));
                }
                float haze = 1.0 - exp(-pow(far / uHaze, 3.0));
                gl_FragColor = vec4(mix(colour, airOf(ray, up), 0.8 * haze), 1.0);
            }`,
    }));
    mesh.position.copy(centre);
    mesh.frustumCulled = false;         // the choice of tiles has seen to it
    return mesh;
}

let renderer;
// Without WebGL the page falls back to the flat map.
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch { /* no context */ }
if (renderer) mount(renderer);
