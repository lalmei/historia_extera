// Historia Extera, 2026-12-25. The sun, its shadows, the air and the clouds of historia-land.js. Lengths are in kilometres.
import * as THREE from 'three';

const DEGREE = Math.PI / 180, CLOUDS = 2048;
/** Shadows are drawn again once the view has gone so many of their dots, and `WAIT_MS` after the last time for new ground. */
const STRIDE = 48, WAIT_MS = 150;
/** The highest ground, and how high the clouds are for each time the ground is raised. */
export const HIGHEST = 9;
const cloudsAt = tall => 2 + 3.2 * tall;

/**
 * The way to the sun for an hour of the day at a place, whose up, east and north are given. The hour is the place's own,
 * so that the light stays while the reader travels. Places near the poles get the sun of a lower latitude, or they would
 * hardly have a day to look at.
 */
export function sunOver({ up, east, north }, latitude, hour, out) {
    const lat = Math.max(-48, Math.min(48, latitude)) * DEGREE, tip = 14 * DEGREE * Math.tanh(latitude / 12), turn = (hour - 12) * 15 * DEGREE;
    return out.set(0, 0, 0)
        .addScaledVector(up, Math.sin(lat) * Math.sin(tip) + Math.cos(lat) * Math.cos(tip) * Math.cos(turn))
        .addScaledVector(east, -Math.cos(tip) * Math.sin(turn))
        .addScaledVector(north, Math.cos(lat) * Math.sin(tip) - Math.sin(lat) * Math.cos(tip) * Math.cos(turn))
        .normalize();
}

/** The colour of the air along a ray, over a place whose up is given: blue by day, warm towards a low sun. */
export const AIR = `
    uniform vec3 uSun;
    float dayAt(vec3 up) { return smoothstep(-0.2, 0.2, dot(up, uSun)); }
    vec3 airOf(vec3 ray, vec3 up) {
        float high = dot(up, uSun), near = 0.5 + 0.5 * dot(ray, uSun);
        vec3 air = mix(vec3(0.03, 0.04, 0.075), vec3(0.5, 0.64, 0.84), dayAt(up));
        return mix(air, vec3(0.95, 0.58, 0.34), exp(-pow(high / 0.15, 2.0)) * (0.12 + 0.62 * near * near * near));
    }
    vec3 sunlight(float high) { return mix(vec3(1.0, 0.52, 0.27), vec3(1.0, 0.97, 0.92), smoothstep(0.0, 0.36, high)); }`;

/** How much cloud there is over a place, from its direction. The clouds go round with the hour. */
export const CLOUD = `
    #define CLEAR 0.5
    #define FULL 0.95
    uniform sampler2D uClouds; uniform float uDrift, uCloudy, uCloudHigh;
    float cloudOver(vec3 up) {
        vec2 at = vec2(atan(-up.z, up.x) / 6.2831853 + 0.5 + uDrift, asin(clamp(up.y, -1.0, 1.0)) / 3.14159265 + 0.5);
        return textureLod(uClouds, at, 0.0).r;
    }`;

/** The light on a place at `at`, whose up is given: from the sky, and from the sun where neither ground nor cloud is before it. */
export const SUNLIT = `
    uniform sampler2D uShade; uniform mat4 uShadeAt; uniform float uShadeTexel, uShaded, uShades; uniform bool uSoft;
    /** How much of the sun gets past the ground, from 0 to 1. */
    float sunAt(vec3 at, vec3 normal) {
        if (uShaded <= 0.0) return 1.0;
        vec3 spotAt = (uShadeAt * vec4(at + (2.2 * normal + uSun) * uShadeTexel, 1.0)).xyz;
        vec2 edge = min(spotAt.xy, 1.0 - spotAt.xy);
        if (min(edge.x, edge.y) <= 0.0) return 1.0;
        vec2 spot = spotAt.xy * uShades - 0.5, part = fract(spot), corner = floor(spot) + 0.5;
        float lit = 0.0;
        if (!uSoft) {
            for (int j = 0; j <= 1; j++) for (int i = 0; i <= 1; i++) {
                float wide = (i == 0 ? 1.0 - part.x : part.x) * (j == 0 ? 1.0 - part.y : part.y);
                lit += wide * step(spotAt.z, textureLod(uShade, (corner + vec2(i, j)) / uShades, 0.0).r);
            }
            return mix(1.0, lit, uShaded * smoothstep(0.0, 0.08, min(edge.x, edge.y)));
        }
        // Sixteen dots, the outer ones by how far the place lies towards them.
        for (int j = -1; j <= 2; j++) for (int i = -1; i <= 2; i++) {
            float wide = (i == -1 ? 1.0 - part.x : i == 2 ? part.x : 1.0) * (j == -1 ? 1.0 - part.y : j == 2 ? part.y : 1.0);
            lit += wide * step(spotAt.z, textureLod(uShade, (corner + vec2(i, j)) / uShades, 0.0).r);
        }
        return mix(1.0, lit / 9.0, uShaded * smoothstep(0.0, 0.08, min(edge.x, edge.y)));
    }
    /** The normal is the slope the light finds, and the lie the slope as it is drawn. Gives the share of the sun back too. */
    vec3 lightOn(vec3 at, vec3 up, vec3 normal, vec3 lie, out float sun) {
        float high = dot(up, uSun);
        sun = smoothstep(-0.02, 0.07, high) * sunAt(at, lie);
        if (uCloudy > 0.0) sun *= 1.0 - 0.5 * uCloudy * smoothstep(CLEAR, FULL, cloudOver(normalize(at + uSun * uCloudHigh / max(0.25, high))));
        // The eye gets used to a low sun, so the ground does not go dark with it at once.
        float lit = sun * max(0.0, dot(normal, uSun)) / (0.36 + 0.64 * max(0.0, high));
        return mix(vec3(0.17, 0.19, 0.29), vec3(0.34, 0.37, 0.43), dayAt(up)) * (0.6 + 0.4 * dot(normal, up)) + 0.76 * sunlight(high) * lit;
    }
    /** How dark it is: people light their lamps before the sun is quite down. */
    float nightAt(vec3 up) { return 1.0 - smoothstep(-0.06, 0.14, dot(up, uSun)); }`;

// Whole numbers, as each corner is asked for by eight cells and must answer them all alike.
export const NOISE = `
    float slope(ivec3 at, vec3 f) {
        uvec3 q = uvec3(at + 32768) * uvec3(1597334677u, 3812015801u, 2798796415u);
        uint h = (q.x ^ q.y ^ q.z) * 1597334677u;
        h ^= h >> 15u;
        return dot(vec3(uvec3(h, h >> 10u, h >> 20u) & 1023u) / 511.5 - 1.0, f);
    }
    /** From about 0 to 1, with features about one unit wide. */
    float noise(vec3 p) {
        ivec3 i = ivec3(floor(p)); vec3 f = fract(p), w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); ivec2 o = ivec2(0, 1);
        return 0.5 + 0.8 * mix(
            mix(mix(slope(i, f), slope(i + o.yxx, f - vec3(o.yxx)), w.x), mix(slope(i + o.xyx, f - vec3(o.xyx)), slope(i + o.yyx, f - vec3(o.yyx)), w.x), w.y),
            mix(mix(slope(i + o.xxy, f - vec3(o.xxy)), slope(i + o.yxy, f - vec3(o.yxy)), w.x), mix(slope(i + o.xyy, f - vec3(o.xyy)), slope(i + o.yyy, f - vec3(1.0)), w.x), w.y), w.z);
    }
    float cloth(vec3 p, int folds) {
        float total = 0.0, high = 0.5, all = 0.0;
        // Turned with every fold, so that the grain of none lines up with another's.
        for (int q = 0; q < folds; q++) {
            total += high * noise(p); all += high; high *= 0.52;
            p = 2.03 * mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6) * p + 11.7;
        }
        return total / all;
    }`;

const across = `varying vec2 vPlace; void main() { vPlace = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const alongRays = `uniform mat4 uBack, uTurn; varying vec3 vRay;
    void main() { vRay = mat3(uTurn) * (uBack * vec4(position.xy, 1.0, 1.0)).xyz; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const screen = (vertexShader, fragmentShader, uniforms, more) => {
    const scene = new THREE.Scene(), mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...more }));
    mesh.frustumCulled = false;
    scene.add(mesh);
    return scene;
};

/**
 * @param camera the one the ground is seen with
 * @param shared uniforms the ground uses too: `uTall`, how many times taller it is drawn, and `uHaze`
 */
export function skyOver(renderer, camera, shared, radius) {
    const flat = new THREE.Camera(), sun = new THREE.Vector3(0, 1, 0);
    const targetOf = dots => {
        const made = new THREE.WebGLRenderTarget(dots, dots, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
        made.depthTexture = new THREE.DepthTexture(dots, dots, THREE.UnsignedIntType);
        return made;
    };
    let dots = 1024, target = targetOf(dots);
    Object.assign(shared, {
        uSun: { value: sun }, uClouds: { value: null }, uDrift: { value: 0 }, uCloudy: { value: 0 }, uCloudHigh: { value: 1 },
        uShade: { value: target.depthTexture }, uShadeAt: { value: new THREE.Matrix4() }, uShadeTexel: { value: 1 }, uShaded: { value: 0 },
        uShades: { value: dots }, uSoft: { value: true },
    });
    const seen = {
        uBack: { value: camera.projectionMatrixInverse }, uTurn: { value: camera.matrixWorld }, uFrom: { value: camera.position },
    };

    // The air: blue near the horizon and overhead when low, and only a thin rim from space. It is raised with the ground.
    const air = screen(alongRays, `${AIR} uniform vec3 uFrom; uniform float uTall; varying vec3 vRay;
        void main() {
            vec3 ray = normalize(vRay); float far = length(uFrom), along = dot(uFrom, ray) / far;
            float low = (along < 0.0 ? far * sqrt(1.0 - along * along) : far) - ${radius.toFixed(1)};
            vec3 up = normalize(uFrom + ray * max(0.0, -along * far));
            float thick = exp(-max(0.0, low) / (40.0 + 14.0 * uTall)) * (0.35 + 0.65 * exp(-3.0 * max(0.0, along)));
            vec3 colour = mix(vec3(0.02, 0.023, 0.035), airOf(ray, up), thick);
            float close = dot(ray, uSun), high = dot(up, uSun);
            colour += sunlight(high) * (smoothstep(0.99985, 0.99993, close) + 0.35 * thick * pow(max(0.0, close), 400.0) + 0.2 * thick * pow(max(0.0, close), 24.0)) * smoothstep(-0.12, 0.0, high);
            gl_FragColor = vec4(min(colour, 1.0), 1.0);
        }`, { ...shared, ...seen }, { depthTest: false, depthWrite: false });

    // Weather for the whole planet, drawn once when clouds are first wanted: bands of it, drawn out along the winds.
    const weather = () => {
        const map = new THREE.WebGLRenderTarget(CLOUDS, CLOUDS / 2, { depthBuffer: false, wrapS: THREE.RepeatWrapping });
        const scene = screen(across, `${NOISE} varying vec2 vPlace;
            void main() {
                float lon = (vPlace.x - 0.5) * 6.2831853, lat = (vPlace.y - 0.5) * 3.14159265;
                vec3 up = vec3(cos(lat) * cos(lon), sin(lat), -cos(lat) * sin(lon));
                vec3 bend = vec3(cloth(up * 2.6 + 3.0, 4), cloth(up * 2.6 + 17.0, 4), cloth(up * 2.6 + 41.0, 4)) - 0.5;
                vec3 at = vec3(up.x, up.y * 1.7, up.z) + 0.9 * bend;
                float cover = 0.62 * cloth(at * 5.0, 7) + 0.38 * cloth(at * 17.0 + bend * 6.0, 6);
                float bands = 0.05 * cos(lat * 2.0) * exp(-pow(lat / 0.12, 2.0)) + 0.045 * exp(-pow((abs(lat) - 0.95) / 0.25, 2.0)) - 0.05 * exp(-pow((abs(lat) - 0.42) / 0.16, 2.0));
                gl_FragColor = vec4(vec3(clamp((cover + bands - 0.5) * 2.6 + 0.42, 0.0, 1.0)), 1.0);
            }`, {}, { depthTest: false, depthWrite: false });
        renderer.setRenderTarget(map);
        renderer.render(scene, flat);
        renderer.setRenderTarget(null);
        scene.children[0].geometry.dispose();
        scene.children[0].material.dispose();
        return map.texture;
    };

    const shell = { uFolds: { value: 6 }, uShell: { value: 0 }, uNear: { value: new THREE.Vector2() }, uBehind: { value: new THREE.Vector3() } };
    const clouds = screen(alongRays, `${AIR} ${CLOUD} ${NOISE}
        uniform vec3 uFrom, uBehind; uniform vec2 uNear; uniform float uShell, uHaze; uniform int uFolds; varying vec3 vRay;
        void main() {
            vec3 ray = normalize(vRay); float b = dot(uFrom, ray), inside = b * b - uShell;
            if (inside < 0.0) discard;
            float t = uShell < 0.0 ? -b + sqrt(inside) : -b - sqrt(inside);
            if (t <= 0.0) discard;
            vec3 up = normalize(uFrom + ray * t);
            float cover = cloudOver(up), fine = 1.0 - smoothstep(500.0, 2600.0, t);
            if (cover < 0.15) discard;
            // Ragged from near, where the weather map is a blur.
            if (fine > 0.0 && uFolds > 0) cover += fine * 0.62 * (cloth(up * ${(radius / 26).toFixed(1)}, t < 160.0 ? uFolds : min(uFolds, 4)) - 0.5);
            float thick = smoothstep(CLEAR, FULL, cover), high = dot(up, uSun);
            // A side turned from the sun is darker: there is more cloud between them.
            float before = cloudOver(normalize(up + (uSun - up * high) * 0.006));
            float lit = clamp(1.0 - 1.5 * max(0.0, before - cloudOver(up)) - 0.18 * thick, 0.35, 1.0) * smoothstep(-0.1, 0.18, high);
            vec3 colour = mix(vec3(0.07, 0.08, 0.13), vec3(0.42, 0.47, 0.56), dayAt(up)) + sunlight(high) * 0.62 * lit;
            float haze = 1.0 - exp(-pow(t / uHaze, 3.0));
            float deep = t * dot(ray, uBehind);
            gl_FragDepth = clamp(0.5 + 0.5 * (uNear.x * deep + uNear.y) / -deep, 0.0, 1.0);
            // None right before the eye, or the ground could not be seen from among them.
            float alpha = 0.82 * thick * uCloudy * smoothstep(0.3 * uCloudHigh, 2.2 * uCloudHigh, t);
            gl_FragColor = vec4(mix(min(colour, 1.0), airOf(ray, up), 0.8 * haze), alpha * (1.0 - 0.5 * haze));
        }`, { ...shared, ...seen, ...shell }, { transparent: true, depthWrite: false });

    const lamp = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), middle = new THREE.Vector3(), side = new THREE.Vector3(), over = new THREE.Vector3();
    const casting = new THREE.ShaderMaterial({
        side: THREE.DoubleSide, colorWrite: false, uniforms: { uTall: shared.uTall },
        vertexShader: `attribute vec3 up; attribute vec2 tall; uniform float uTall;
            void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position + up * (tall.x * uTall - tall.y), 1.0); }`,
        fragmentShader: 'void main() {}',
    });
    let cast = '', casted = '', castAt = -Infinity, hour = 10;

    return {
        /** The hour from 0 to 24, and whether there are clouds. */
        set(next, cloudy) {
            hour = next;
            shared.uCloudy.value = cloudy ? 1 : 0;
            shared.uDrift.value = hour / 24 * 0.06;
        },
        /** What a level of historia-quality.js gives shadows and clouds. */
        quality({ shades, soft, folds }) {
            shared.uSoft.value = soft;
            shell.uFolds.value = folds;
            if (shades === dots) return;
            dots = shades;
            target.depthTexture.dispose();
            target.dispose();
            target = targetOf(dots);
            shared.uShade.value = target.depthTexture;
            shared.uShades.value = dots;
            cast = '';
        },
        /** Points the sun, once the camera and what it looks at are in place. */
        aim(frame, latitude) {
            sunOver(frame, latitude, hour, sun);
            const high = shared.uCloudHigh.value = cloudsAt(shared.uTall.value), away = camera.position.length();
            shell.uShell.value = (away - radius - high) * (away + radius + high);
            const { elements } = camera.projectionMatrix;
            shell.uNear.value.set(elements[10], elements[14]);
            camera.getWorldDirection(shell.uBehind.value).negate();
        },
        /**
         * The shadows of the ground within `reach` of a place.
         * @param casters shows the tiles for which it is given true, and no others
         * @param stamp changes with the tiles there are
         * @returns whether they are to be drawn again, a little later
         */
        shade(scene, place, up, reach, casters, stamp) {
            const high = sun.dot(up);
            shared.uShaded.value = high > 0 ? 1 - THREE.MathUtils.smoothstep(reach, 3500, 7000) : 0;
            if (shared.uShaded.value === 0) return false;
            // In steps of its own dots, so that the edges of the shadows stay as the reader travels, and of many, as they are costly.
            const wide = 2 ** (Math.ceil(2 * Math.log2(reach)) / 2), texel = 2 * wide / dots, step = STRIDE * texel;
            side.crossVectors(Math.abs(sun.y) < 0.9 ? over.set(0, 1, 0) : over.set(1, 0, 0), sun).normalize();
            over.crossVectors(sun, side);
            const x = Math.round(place.dot(side) / step) * step, y = Math.round(place.dot(over) / step) * step, z = place.dot(sun);
            const key = [x, y, Math.round(z / wide * 8), wide, shared.uTall.value, ...sun.toArray().map(c => c.toFixed(3))].join();
            if (key === cast && stamp === casted) return false;
            // Finer ground changes them little, and comes in many small parts.
            const now = performance.now();
            if (key === cast && now - castAt < WAIT_MS) return true;
            cast = key;
            casted = stamp;
            castAt = now;
            const back = 2 * wide + shared.uTall.value * HIGHEST / Math.max(0.08, high);
            middle.set(0, 0, 0).addScaledVector(side, x).addScaledVector(over, y).addScaledVector(sun, z);
            lamp.position.copy(middle).addScaledVector(sun, back);
            lamp.up.copy(over);
            lamp.lookAt(middle);
            Object.assign(lamp, { left: -wide, right: wide, top: wide, bottom: -wide, near: 0, far: back + 2 * wide });
            lamp.updateProjectionMatrix();
            lamp.updateMatrixWorld();
            shared.uShadeTexel.value = texel;
            shared.uShadeAt.value.makeScale(0.5, 0.5, 0.5).setPosition(0.5, 0.5, 0.5).multiply(lamp.projectionMatrix).multiply(lamp.matrixWorldInverse);
            const spot = new THREE.Vector3();
            casters((centre, size) => {
                spot.copy(centre).sub(middle);
                return Math.abs(spot.dot(side)) < wide + size && Math.abs(spot.dot(over)) < wide + size && spot.dot(sun) > -2 * wide - size;
            });
            scene.overrideMaterial = casting;
            renderer.setRenderTarget(target);
            renderer.clear();
            renderer.render(scene, lamp);
            renderer.setRenderTarget(null);
            scene.overrideMaterial = null;
            return false;
        },
        behind() { renderer.render(air, flat); },
        before() {
            if (!shared.uCloudy.value) return;
            shared.uClouds.value ??= weather();
            renderer.render(clouds, flat);
        },
        state: () => ({ hour, clouds: Boolean(shared.uCloudy.value), sun: sun.toArray().map(c => Math.round(c * 100) / 100) }),
    };
}
