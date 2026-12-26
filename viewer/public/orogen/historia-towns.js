// Historia Extera, 2026-12-25. Towns on the ground of historia-land.js: the picture that lies on it,
// and their buildings, which src/app/town/solid.ts makes. Lengths are in kilometres.
import * as THREE from 'three';
import { AIR, CLOUD, NOISE, SUNLIT } from './historia-sky.js';

/** The picture lies a little over the ground, and the buildings stand on it. */
const LIFT = 0.02;
export const HAZE = `float haze = 1.0 - exp(-pow(length(vRay) / uHaze, 3.0));
    gl_FragColor = vec4(mix(mix(colour, vec3(dot(colour, vec3(0.3, 0.5, 0.2))) * 0.8, 0.7 * uFaded), airOf(ray, up), 0.8 * haze), alpha);`;

/** The towns of a scene. `frameAt` gives up, east and north at a place. */
export function townsOver(scene, shared, radius, frameAt) {
    const standing = new Map();
    const materials = (texture, faded, lit) => {
        const uniforms = { ...shared, uPlan: { value: texture }, uFaded: { value: faded }, uLit: { value: lit } };
        const shape = `varying vec3 vUp, vRay, vAt, vNormal; void lay(vec3 at) {
            vec4 world = modelMatrix * vec4(at, 1.0), seen = modelViewMatrix * vec4(at, 1.0);
            vAt = world.xyz; vUp = world.xyz; vRay = (vec4(seen.xyz, 0.0) * viewMatrix).xyz; gl_Position = projectionMatrix * seen; }`;
        const seen = `${AIR} ${CLOUD} ${SUNLIT} uniform float uHaze, uFaded, uLit; varying vec3 vUp, vRay, vAt, vNormal;`;
        return {
            ground: new THREE.ShaderMaterial({
                uniforms, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8,
                vertexShader: `${shape} varying vec2 vPlace; void main() { vPlace = uv; vNormal = vec3(0.0); lay(position); }`,
                fragmentShader: `${seen} ${NOISE} uniform sampler2D uPlan; varying vec2 vPlace;
                    void main() {
                        vec3 up = normalize(vUp), ray = normalize(vRay); float away = length(vPlace * 2.0 - 1.0), sun;
                        float alpha = 1.0 - smoothstep(0.66, 0.98, away);
                        if (alpha <= 0.0) discard;
                        // The grain of the country around, which a picture of one colour does not have.
                        float grain = 0.94 + 0.13 * cloth(vec3(vPlace * 9.0, 3.0), 4) * (0.6 + 0.8 * cloth(vec3(vPlace * 60.0, 9.0), 3));
                        vec3 colour = texture2D(uPlan, vPlace).rgb * grain * lightOn(vAt, up, up, up, sun);
                        // The light of windows on the streets.
                        colour += uLit * nightAt(up) * vec3(0.27, 0.155, 0.06) * (1.0 - smoothstep(0.1, 0.62, away));
                        ${HAZE}
                    }`,
            }),
            solid: new THREE.ShaderMaterial({
                uniforms,
                vertexShader: `${shape} attribute vec4 colour; attribute vec2 wall; varying vec4 vColour; varying vec2 vWall; varying vec2 vHouse;
                    void main() { vColour = colour; vWall = wall; vHouse = position.xy; vNormal = mat3(modelMatrix) * normal; lay(position); }`,
                fragmentShader: `${seen} varying vec4 vColour; varying vec2 vWall, vHouse;
                    float chance(vec2 at) { return fract(sin(dot(at, vec2(12.9898, 78.233))) * 43758.5453); }
                    void main() {
                        vec3 up = normalize(vUp), ray = normalize(vRay), normal = normalize(vNormal), colour = vColour.rgb; float sun, alpha = 1.0;
                        vec3 light = lightOn(vAt, up, normal, normal, sun);
                        if (vColour.a > 0.5) {
                            vec2 cell = vWall / vec2(1.05, 1.35), part = abs(fract(cell) - vec2(0.5, 0.58)), wide = fwidth(cell);
                            float pane = (1.0 - smoothstep(0.17, 0.17 + wide.x, part.x)) * (1.0 - smoothstep(0.2, 0.2 + wide.y, part.y));
                            // Too far to tell them apart, a wall has the mean of its windows.
                            float blur = smoothstep(0.35, 0.9, max(wide.x, wide.y));
                            pane = mix(pane, 0.14, blur);
                            float home = step(0.35, chance(floor(cell) + floor(vHouse * 3.0)));
                            colour = mix(colour, colour * 0.34, pane) * mix(0.78, 1.0, smoothstep(0.0, 0.8, vWall.y)) * light;
                            // Lamps dazzle, so that a town is still seen by its light from far off.
                            colour += uLit * nightAt(up) * pane * mix(home, 2.6, blur) * vec3(1.0, 0.66, 0.28);
                        } else colour *= light;
                        colour += uLit * nightAt(up) * vColour.rgb * vec3(0.24, 0.14, 0.055);
                        ${HAZE}
                    }`,
            }),
        };
    };

    function raise({ x, y, turn, width, reach, made, faded }) {
        const frame = frameAt(x / 100, y / 100), group = new THREE.Group(), scale = width / 2 / reach;
        const angle = -turn * Math.PI / 180, [c, s] = [Math.cos(angle), Math.sin(angle)];
        const east = frame.east.clone().multiplyScalar(c).addScaledVector(frame.north, s);
        const north = frame.north.clone().multiplyScalar(c).addScaledVector(frame.east, -s);
        group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(east, north, frame.up));

        const sheet = Object.assign(document.createElement('canvas'), { width: made.ground.width, height: made.ground.height });
        sheet.getContext('2d').drawImage(made.ground, 0, 0);
        const texture = new THREE.CanvasTexture(sheet);
        texture.anisotropy = 8;
        const { ground, solid } = materials(texture, faded ? 1 : 0, made.lit);
        // Everything follows the curve of the planet.
        const drop = (a, b) => -(a * a + b * b) / (2 * radius);
        const sheetShape = new THREE.PlaneGeometry(width, width, 16, 16), lies = sheetShape.attributes.position;
        for (let i = 0; i < lies.count; i++) lies.setZ(i, drop(lies.getX(i), lies.getY(i)));
        const floor = new THREE.Mesh(sheetShape, ground);
        floor.layers.set(1);            // it lies on the ground and casts no shadow

        // Arrays of this page: three.js does not know another page's.
        const at = new Float32Array(made.solid.position);
        for (let i = 0; i < at.length; i += 3) {
            const [a, b] = [at[i] * scale, at[i + 1] * scale];
            at[i] = a; at[i + 1] = b; at[i + 2] = at[i + 2] * scale + drop(a, b);
        }
        const shape = new THREE.BufferGeometry();
        shape.setAttribute('position', new THREE.BufferAttribute(at, 3));
        shape.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(made.solid.normal), 4, true));
        shape.setAttribute('colour', new THREE.BufferAttribute(new Uint8Array(made.solid.colour), 4, true));
        shape.setAttribute('wall', new THREE.BufferAttribute(new Float32Array(made.solid.wall), 2));
        shape.setIndex(new THREE.BufferAttribute(new Uint32Array(made.solid.index), 1));
        const buildings = new THREE.Mesh(shape, solid);
        for (const mesh of [floor, buildings]) { mesh.frustumCulled = false; group.add(mesh); }
        scene.add(group);
        return { group, up: frame.up, u: x / 100, v: y / 100, high: NaN, made, faded, uniforms: [ground.uniforms, solid.uniforms],
            drop() {
                scene.remove(group);
                texture.dispose();
                for (const mesh of [floor, buildings]) { mesh.geometry.dispose(); mesh.material.dispose(); }
            } };
    }

    let changes = 0;
    return {
        /** What stands: { id, x, y, turn, width, reach, faded, made: { solid, ground, lit } }, where
         * `lit` is the share of its houses with people in them. A town is built again only when `made` is new. */
        show(towns) {
            const wanted = new Map(towns.map(town => [town.id, town]));
            for (const [id, town] of standing) if (wanted.get(id)?.made !== town.made) { town.drop(); standing.delete(id); changes++; }
            for (const [id, town] of wanted) {
                const known = standing.get(id);
                if (!known) { standing.set(id, raise(town)); changes++; }
                else if (known.faded !== town.faded) { known.faded = town.faded; for (const one of known.uniforms) one.uFaded.value = town.faded ? 1 : 0; }
            }
        },
        /** Puts every town on the ground, whose height at a place is given. */
        settle(heightAt) {
            for (const town of standing.values()) {
                const high = heightAt(town.u, town.v);
                if (high === town.high) continue;
                town.high = high;
                town.group.position.copy(town.up).multiplyScalar(radius + high + LIFT);
                changes++;
            }
            return changes;
        },
        get count() { return standing.size; },
    };
}
