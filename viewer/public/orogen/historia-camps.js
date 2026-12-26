// Historia Extera, 2026-12-25. Camps, hamlets and old monuments on the ground of historia-land.js, which
// src/app/town/camp.ts makes. Lengths are in kilometres. Nothing is levelled for them: each tent, hut and stone
// stands on the ground under it. One material serves them all.
import * as THREE from 'three';
import { AIR, CLOUD, SUNLIT } from './historia-sky.js';
import { HAZE } from './historia-towns.js';

export function campsOver(scene, shared, radius, frameAt) {
    const standing = new Map();
    const material = new THREE.ShaderMaterial({
        uniforms: { ...shared, uFaded: { value: 0 } },
        vertexShader: `attribute vec4 colour; attribute float lift; varying vec4 vColour; varying vec3 vUp, vRay, vAt, vNormal;
            void main() {
                vColour = colour; vNormal = mat3(modelMatrix) * normal;
                vec3 at = vec3(position.xy, position.z + lift);
                vec4 world = modelMatrix * vec4(at, 1.0), seen = modelViewMatrix * vec4(at, 1.0);
                vAt = world.xyz; vUp = world.xyz; vRay = (vec4(seen.xyz, 0.0) * viewMatrix).xyz; gl_Position = projectionMatrix * seen; }`,
        fragmentShader: `${AIR} ${CLOUD} ${SUNLIT} uniform float uHaze, uFaded; varying vec4 vColour; varying vec3 vUp, vRay, vAt, vNormal;
            void main() {
                vec3 up = normalize(vUp), ray = normalize(vRay), normal = normalize(vNormal), colour = vColour.rgb; float sun, alpha = 1.0, dark = nightAt(up);
                if (vColour.a > 0.5) colour *= 0.75 + 1.3 * dark;
                else colour = colour * lightOn(vAt, up, normal, normal, sun) + dark * colour * vec3(0.3, 0.16, 0.06);
                ${HAZE}
            }`,
    });

    // The light of the fires round a camp, as one point, so that no slope cuts it.
    const glow = new THREE.ShaderMaterial({
        uniforms: { uSun: shared.uSun, uPixels: { value: 500 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: `uniform float uPixels; varying vec3 vUp;
            void main() { vec4 seen = modelViewMatrix * vec4(position, 1.0); vUp = (modelMatrix * vec4(position, 1.0)).xyz;
                gl_Position = projectionMatrix * seen; gl_PointSize = min(900.0, uPixels * projectionMatrix[1][1] * 4.6 / max(0.1, gl_Position.w)); }`,
        fragmentShader: `uniform vec3 uSun; varying vec3 vUp;
            void main() { float away = length(gl_PointCoord * 2.0 - 1.0), light = max(0.0, 1.0 - away);
                gl_FragColor = vec4(vec3(1.0, 0.55, 0.2) * (1.0 - smoothstep(-0.06, 0.14, dot(normalize(vUp), uSun))) * light * light * 0.55, 1.0); }`,
    });

    function raise({ x, y, made }) {
        const [u, v] = [x / 100, y / 100], frame = frameAt(u, v), group = new THREE.Group();
        group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(frame.east, frame.north, frame.up));
        group.position.copy(frame.up).multiplyScalar(radius);
        // Arrays of this page: three.js does not know another page's.
        const shape = new THREE.BufferGeometry(), lift = new THREE.BufferAttribute(new Float32Array(made.item.length), 1);
        shape.setAttribute('position', new THREE.BufferAttribute(new Float32Array(made.solid.position), 3));
        shape.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(made.solid.normal), 4, true));
        shape.setAttribute('colour', new THREE.BufferAttribute(new Uint8Array(made.solid.colour), 4, true));
        shape.setAttribute('lift', lift);
        shape.setIndex(new THREE.BufferAttribute(new Uint32Array(made.solid.index), 1));
        const mesh = new THREE.Mesh(shape, material), narrow = Math.max(0.05, Math.sin(Math.PI * v));
        mesh.frustumCulled = false;
        mesh.layers.set(1);             // too small for shadows, which are costly
        const light = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3)), glow);
        light.frustumCulled = false;
        light.layers.set(1);
        light.visible = made.fires > 0;
        group.add(mesh, light);
        scene.add(group);
        const places = made.places.map(([a, b]) => [u + a / (2 * Math.PI * radius * narrow), v - b / (Math.PI * radius), -(a * a + b * b) / (2 * radius)]);
        return { made, x, y, stamp: '', settle(heightAt) {
            const high = places.map(([a, b, drop]) => heightAt(a, b) + drop);
            for (let i = 0; i < made.item.length; i++) lift.array[i] = high[made.item[i]];
            lift.needsUpdate = true;
            light.position.z = high[0] + 0.35;
        }, drop() { scene.remove(group); shape.dispose(); light.geometry.dispose(); } };
    }

    return {
        show(camps) {
            const wanted = new Map(camps.map(camp => [camp.id, camp]));
            for (const [id, camp] of standing) {
                const next = wanted.get(id);
                if (next?.made !== camp.made || next.x !== camp.x || next.y !== camp.y) { camp.drop(); standing.delete(id); }
            }
            for (const [id, camp] of wanted) if (!standing.has(id)) standing.set(id, raise(camp));
        },
        /** Puts everything on the ground again, when `stamp` says that it is another. */
        settle(heightAt, stamp) {
            glow.uniforms.uPixels.value = innerHeight * Math.min(devicePixelRatio || 1, 1.5) / 2;
            for (const camp of standing.values()) if (camp.stamp !== stamp) { camp.stamp = stamp; camp.settle(heightAt); }
        },
        get count() { return standing.size; },
    };
}
