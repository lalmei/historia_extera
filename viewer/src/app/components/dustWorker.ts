import {
  ease, grainsOf, layOut, viewAt, MOON_ANGLE, MOON_RADIUS, MOON_TURN, STAGE_SECONDS, STRIDE, type DustSystem,
} from './dustScene.ts';

/** Drawn here and not on the page, which stands still for whole seconds while a planet is laid out. */

export interface DustFrame {
  width: number;
  height: number;
  /** Where the world ends up, and the radius it ends with, in canvas pixels. */
  x: number;
  y: number;
  radius: number;
  scale: number;
}
export type DustMessage =
  | { type: 'start'; canvas: OffscreenCanvas; system: DustSystem; frame: DustFrame; still: boolean }
  | { type: 'frame'; frame: DustFrame }
  | { type: 'stage'; stage: number };

const GRAIN = `#version 300 es
layout(location=0) in vec4 knot;    // radius, angle, turn, when caught
layout(location=1) in vec4 spread;  // across, along, above, chance
layout(location=2) in vec4 planet;  // radius, angle, turn, how far behind
layout(location=3) in vec4 swirl;   // radius, angle, turn, ours
layout(location=4) in vec4 moon;    // when it joins, how far behind, chance, stray
uniform float s, zoom, scale, front, grown, body;  // body: our planet's radius in pixels
uniform vec2 size, focus, look;
out vec4 tint;
const mat2 TILT = mat2(0.970, -0.242, 0.242, 0.970);
vec2 polar(float r, float a) { return r * vec2(cos(a), sin(a)); }
void main() {
  float stray = moon.w;
  float bunch = smoothstep(3.2, 8.6, s) * (1.0 - stray);
  float caught = smoothstep(0.0, 3.0 + spread.w, s - knot.w);
  float r = knot.x + spread.x * mix(1.0, 0.2, bunch);
  float a = s < knot.w ? knot.y + knot.z * s : planet.y + planet.z * s + planet.w * (1.0 - caught);
  vec2 at = polar(mix(r, planet.x, caught), a + spread.y * mix(1.0, 0.05, bunch) * (1.0 - caught));

  float joined = smoothstep(0.0, 2.2, s - moon.x);
  float lr = swirl.x * mix(1.0, 0.72, smoothstep(10.0, 18.0, s));
  float la = s < moon.x ? swirl.y + swirl.z * s : ${MOON_ANGLE} + ${MOON_TURN} * s + moon.y * (1.0 - joined);
  vec2 local = polar(mix(lr, ${MOON_RADIUS}, joined), la);
  local += joined * polar(0.003 + 0.013 * moon.z * moon.z, swirl.y * 7.0 + s * (0.5 + moon.z));
  at += local * caught;
  float up = spread.z * mix(1.0, 0.25, caught) * mix(1.0, 0.35, joined);

  vec2 d = at - look;
  // Seen from above and to one side.
  vec2 seen = TILT * vec2(d.x, d.y * 0.42 + up);
  vec2 px = focus + seen * scale * zoom;
  // The far half is drawn before the body in the middle and the near half after it.
  bool near = d.y > 0.0;
  vec2 clip = px / size * 2.0 - 1.0;
  gl_Position = near == (front > 0.5) ? vec4(clip.x, -clip.y, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
  float big = spread.w * spread.w;
  gl_PointSize = scale * (0.0055 + 0.008 * big) * pow(zoom, 0.32);

  float warm = exp(-3.2 * length(at));
  vec3 colour = mix(vec3(0.62, 0.55, 0.52), vec3(1.0, 0.70, 0.36), warm);
  colour = mix(colour, vec3(0.45, 0.55, 0.72), smoothstep(0.55, 1.0, length(at)) * 0.7);
  float fade = mix(1.0, 0.35, stray * smoothstep(6.0, 12.0, s));
  // What has reached the body is part of it.
  if (swirl.w > 0.5) fade *= mix(1.0, smoothstep(0.75, 1.25, length(vec2(local.x, local.y * 0.42 + up)) * scale * zoom / max(body, 1.0)), grown);
  // Hundreds of grains share the moon's small patch, and their light adds up.
  fade *= mix(1.0, 0.22, joined);
  tint = vec4(colour, fade * (0.3 + 0.5 * big) * mix(1.0, 0.6, smoothstep(4.0, 13.0, zoom)) * smoothstep(0.0, 1.5, s));
}`;
const GRAIN_INK = `#version 300 es
precision mediump float;
in vec4 tint; out vec4 ink;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = tint.a * exp(-3.5 * d * d) * (1.0 - smoothstep(0.8, 1.0, d));
  ink = vec4(tint.rgb * a, a);
}`;
const BODY = `#version 300 es
layout(location=0) in vec4 place;   // x, y, radius in pixels, glow
layout(location=1) in vec3 light;
layout(location=2) in vec2 sun;
uniform vec2 size;
out vec3 lit; out vec2 toSun; out float glow;
void main() {
  vec2 clip = place.xy / size * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  gl_PointSize = place.z * 2.0 * (place.w > 0.5 ? 5.0 : 1.0);
  lit = light; toSun = sun; glow = place.w;
}`;
const BODY_INK = `#version 300 es
precision mediump float;
in vec3 lit; in vec2 toSun; in float glow; out vec4 ink;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = length(p);
  if (glow > 0.5) {
    float a = 1.0 - smoothstep(0.16, 0.22, d);
    a = max(a, 0.55 * exp(-5.0 * d) * (1.0 - smoothstep(0.7, 1.0, d)));
    ink = vec4(lit * a, a * 0.6);
    return;
  }
  float edge = 1.0 - smoothstep(0.96, 1.0, d);
  vec3 n = vec3(p, sqrt(max(0.0, 1.0 - d * d)));
  float day = max(0.0, dot(n, normalize(vec3(toSun, 0.55))));
  ink = vec4(lit * (0.07 + 0.95 * day) * edge, edge);
}`;

const scope = self as unknown as {
  onmessage: (event: MessageEvent<DustMessage>) => void;
  postMessage(message: 'drawn' | 'failed'): void;
  close(): void;
};

let frame: DustFrame;
let stage = 0, heard = 0;
let draw: ((s: number) => void) | undefined;
let still = false;

scope.onmessage = ({ data }) => {
  if (data.type === 'frame') frame = data.frame;
  if (data.type === 'stage') {
    stage = data.stage;
    heard = performance.now();
  }
  if (data.type === 'start') {
    ({ frame, still } = data);
    heard = performance.now();
    try {
      draw = scene(data.canvas, data.system);
      run();
      scope.postMessage('drawn');
    } catch (cause) {
      console.warn('The dust scene could not start:', cause);
      scope.postMessage('failed');
      scope.close();
    }
  } else if (still) draw?.((stage + 0.85) * STAGE_SECONDS);
};

function run() {
  if (still) return draw!(0.85 * STAGE_SECONDS);
  let s = 0, last = performance.now();
  const step = () => {
    requestAnimationFrame(step);
    // A fast screen gets every other frame. The plates want the graphics chip too.
    if (s && performance.now() - last < 15) return;
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    // Follow the words, which the page may turn late, by running a little fast or slow.
    const told = stage * STAGE_SECONDS + Math.min(STAGE_SECONDS, (now - heard) / 1000);
    s += dt * Math.min(2, Math.max(0.25, 1 + 0.6 * (told - s)));
    draw!(s);
  };
  step();
}

function scene(canvas: OffscreenCanvas, system: DustSystem) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'low-power' });
  if (!gl) throw new Error('no WebGL');
  const program = (...sources: string[]) => {
    const made = gl.createProgram()!;
    sources.forEach((source, i) => {
      const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
      gl.attachShader(made, shader);
    });
    gl.linkProgram(made);
    if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(made) ?? 'program');
    return { made, at: (name: string) => gl.getUniformLocation(made, name) };
  };
  /** Vertex layout from the sizes of its groups of floats. */
  const layout = (groups: number[]) => {
    const array = gl.createVertexArray(), buffer = gl.createBuffer();
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const stride = 4 * groups.reduce((a, b) => a + b, 0);
    let offset = 0;
    groups.forEach((size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, offset);
      offset += 4 * size;
    });
    return { array, buffer };
  };

  const planets = layOut(system), grains = grainsOf(system, planets), count = grains.length / STRIDE;
  const dust = program(GRAIN, GRAIN_INK), body = program(BODY, BODY_INK);
  const at = Object.fromEntries(
    ['s', 'zoom', 'scale', 'front', 'grown', 'size', 'focus', 'look', 'body'].map((name) => [name, dust.at(name)]),
  );
  const bodySize = body.at('size');
  const grainLayout = layout([4, 4, 4, 4, 4]);
  gl.bufferData(gl.ARRAY_BUFFER, grains, gl.STATIC_DRAW);
  const bodyLayout = layout([4, 3, 2]);
  gl.enable(gl.BLEND);

  return (s: number) => {
    const { width, height, x, y, radius, scale } = frame;
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    const view = viewAt(s, planets[0], system.moon);
    const project = (px: number, py: number) => {
      const dx = px - view.x, dy = (py - view.y) * 0.42;
      return [x + (0.97 * dx + 0.242 * dy) * scale * view.zoom, y + (-0.242 * dx + 0.97 * dy) * scale * view.zoom];
    };
    const place = (p: { radius: number; angle: number; turn: number }) =>
      [p.radius * Math.cos(p.angle + p.turn * s), p.radius * Math.sin(p.angle + p.turn * s)] as const;

    const star = project(0, 0), bodies: { data: number[]; depth: number }[] = [];
    const add = (px: number, py: number, r: number, colour: number[]) => {
      if (r < 0.4) return;
      const [sx, sy] = project(px, py), away = Math.hypot(star[0] - sx, star[1] - sy) || 1;
      bodies.push({ depth: py, data: [sx, sy, r, 0, ...colour, (star[0] - sx) / away, (star[1] - sy) / away] });
    };
    // A world is a dot across the system and fills its place in the middle once the camera arrives.
    const close = ease(1, 13, view.zoom), dot = 0.006 * scale;
    planets.slice(1).forEach((p) => {
      const giant = p.massEarth > 10;
      add(...place(p), view.planet * dot * (giant ? 1.7 : 1) * view.zoom ** 0.5, giant ? [0.86, 0.72, 0.52] : [0.66, 0.55, 0.47]);
    });
    const [hx, hy] = place(planets[0]);
    const homeRadius = view.planet * (dot + (radius - dot) * close) * (system.moon ? Math.max(1, view.zoom / 13) * 0.9 : 1);
    add(hx, hy, homeRadius, system.moon ? [0.91, 0.76, 0.54] : [0.72, 0.57, 0.48]);
    const mx = hx + MOON_RADIUS * Math.cos(MOON_ANGLE + MOON_TURN * s), my = hy + MOON_RADIUS * Math.sin(MOON_ANGLE + MOON_TURN * s);
    if (system.moon) add(mx, my, view.moon * radius * 0.8, [0.74, 0.58, 0.48]);
    bodies.sort((a, b) => a.depth - b.depth);

    const drawGrains = (front: number) => {
      gl.useProgram(dust.made);
      gl.bindVertexArray(grainLayout.array);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.uniform1f(at.s, s);
      gl.uniform1f(at.zoom, view.zoom);
      gl.uniform1f(at.scale, scale);
      gl.uniform1f(at.front, front);
      gl.uniform1f(at.grown, close);
      gl.uniform2f(at.size, width, height);
      gl.uniform2f(at.focus, x, y);
      gl.uniform2f(at.look, view.x, view.y);
      gl.uniform1f(at.body, homeRadius);
      gl.drawArrays(gl.POINTS, 0, count);
    };
    const drawBodies = (list: number[][]) => {
      gl.useProgram(body.made);
      gl.bindVertexArray(bodyLayout.array);
      gl.bindBuffer(gl.ARRAY_BUFFER, bodyLayout.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list.flat()), gl.DYNAMIC_DRAW);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(bodySize, width, height);
      gl.drawArrays(gl.POINTS, 0, list.length);
    };

    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    drawGrains(0);
    drawBodies([[...star, 0.028 * scale * view.zoom ** 0.45, 1, 1, 0.86, 0.6, 0, 0], ...bodies.map((b) => b.data)]);
    drawGrains(1);
  };
}
