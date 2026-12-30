import { ARM_INNER_KPC, ARM_SPREAD, SOLAR_NEIGHBORHOOD_KPC } from '../galaxyShape.ts';
import { beginsAt, COSMOS_END } from './cosmosScene.ts';
import { NOISE } from './dustShaders.ts';
import { glsl } from './impactScene.ts';

const at = (kind: Parameters<typeof beginsAt>[0], later = 0) => glsl(beginsAt(kind) + later);

/** A point of the young universe, and in the end a star of the galaxy. */
export const POINT = `#version 300 es
layout(location=0) in vec4 free;    // where its nucleon forms, chance
layout(location=1) in vec4 packed;  // where the nucleon ends up; 0 small, 1 proton, 2 neutron
layout(location=2) in vec4 web;     // its place on the threads, chance
layout(location=3) in vec4 own;     // which of three colours, phase, chance, how late it falls in
layout(location=4) in vec4 star;    // radius, angle, height, 0 old to 1 disk
uniform float s, clock, scale, zoom, space, pattern, smoothed;
uniform vec4 shape;                 // arms, tangent of their pitch, bar, scene lengths in a kiloparsec
uniform vec3 look;
uniform vec2 size, focus;
out vec4 tint;
// Seen from above and from the south, so east is right and north is up, as on the galaxy's map.
const mat2 TILT = mat2(0.970, -0.242, 0.242, 0.970);
const float END = ${glsl(COSMOS_END)};
void main() {
  bool large = packed.w > 0.5;
  float chance = own.z, third = own.x * 2.0943951;

  // Quarks on their own, then in threes, then some of those in fours.
  float bound = smoothstep(${at('Nucleons', 0.2)}, ${at('Nucleons', 3)}, s + chance);
  float fused = smoothstep(${at('Nuclei', 0.3)}, ${at('Nuclei', 2.8)}, s + 0.8 * free.w);
  vec3 p = free.xyz;
  if (large) {
    vec3 apart = 0.42 * vec3(sin(own.y * 3.0), cos(own.y * 5.0), sin(own.y * 7.0));
    float spin = clock * 2.4 + third + free.x * 9.0;
    vec3 orbit = 0.0085 * vec3(cos(spin), sin(spin) * 1.6, 0.0);
    p = mix(p, packed.xyz, fused) * space + mix(apart * space, orbit, bound);
  } else p *= space;
  float hot = 1.0 - smoothstep(${at('Quarks')}, ${at('FirstLight')}, s);
  p += 0.012 * space * hot * vec3(sin(clock * 5.0 + own.y * 9.0), cos(clock * 4.3 + own.y * 13.0), sin(clock * 4.7 + own.y * 17.0));

  // Neutrinos stop meeting anything and leave in straight lines.
  bool neutrino = !large && chance < 0.16;
  float away = max(0.0, s - ${at('Neutrinos', 0.3)} - 1.2 * free.w);
  float flown = 0.0;
  if (neutrino && away > 0.0) {
    // A steady stream: what leaves the view starts again from the middle.
    flown = fract(length(p) / 2.6 + 0.3 * away);
    p = normalize(p + 1e-4) * mix(length(p), flown * 2.6, step(0.001, away));
  }

  float gathers = smoothstep(${at('FirstLight', 2.5)}, ${at('FirstStars', 3.4)}, s);
  p = mix(p, web.xyz, gathers);

  // Near knots fall in first. The far ones are the small galaxies that arrive late.
  float falls = ${at('GalaxyForms', -0.2)} + 5.2 * own.w * own.w + 0.7 * chance;
  float fallen = smoothstep(falls, falls + 2.8, s);
  float settled = smoothstep(${at('GalaxyForms', 2.5)}, ${at('GalaxyEvolves', 3.2)}, s);
  float r = star.x * mix(0.62, 1.0, settled);
  float turn = -0.15 / (star.x + 0.12);
  float a = star.y + turn * (min(s, END) - END);
  // Gas thins into a disk. Mergers do the opposite and stir a disk into a ball.
  float height = star.z * mix(mix(5.0, 1.0, settled), mix(0.3, 1.0, settled), smoothed);
  vec3 inGalaxy = vec3(r * cos(a), r * sin(a), height);
  p = mix(p, inGalaxy, fallen);

  vec3 d = p - look;
  vec2 px = focus + TILT * vec2(d.x, -d.y * 0.42 - d.z * 0.907) * scale * zoom;
  vec2 clip = px / size * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);

  // --- Light ---
  vec3 quark = 0.55 + 0.45 * cos(third - vec3(0.0, 2.0943951, 4.1887902));
  vec3 whole = packed.w > 1.5 ? vec3(0.62, 0.78, 1.0) : vec3(1.0, 0.72, 0.42);
  vec3 colour = large ? mix(quark, whole, bound) : mix(vec3(1.0, 0.95, 0.85), vec3(1.0, 0.75, 0.5), chance);
  float light = large ? 0.85 : 0.32;
  float wide = large ? mix(0.017, 0.0125, bound) : 0.0075;
  // Joining gives off light.
  if (large) light += 0.8 * exp(-pow((s - ${at('Nuclei', 2.2)}) * 2.0, 2.0)) * step(0.0001, distance(free.xyz, packed.xyz));
  // Large ones appear when there is something to be told of them.
  if (large) light *= smoothstep(${at('Inflation', 3)}, ${at('Quarks', 0.6)}, s);
  if (neutrino) {
    colour = mix(colour, vec3(0.62, 0.42, 1.0), smoothstep(0.0, 0.4, away));
    light = mix(light, 1.3 * smoothstep(0.0, 0.12, flown), smoothstep(0.0, 0.4, away));
    wide = mix(wide, 0.015, smoothstep(0.0, 0.4, away));
    light *= 1.0 - smoothstep(3.4, 5.4, away) * (1.0 - gathers);
  }

  // The dark ages, and the first lights in them.
  float dark = smoothstep(${at('FirstLight', 1)}, ${at('FirstStars', 0.4)}, s);
  float lit = step(0.9, web.w) * smoothstep(0.0, 0.5, s - ${at('FirstStars', 1.4)} - 2.6 * free.w);
  colour = mix(colour, mix(vec3(0.36, 0.42, 0.62), vec3(0.75, 0.86, 1.0), lit), dark);
  light = mix(light, mix(0.24, 1.0 + 0.25 * sin(clock * 3.0 + own.y * 5.0), lit), dark);
  wide = mix(wide, mix(0.0075, 0.018, lit), dark);

  // Arms are where stars shine, not stars that travel together, so they do not wind up.
  float crest = 0.0;
  if (shape.x > 0.5) {
    float arm = log(max(${glsl(ARM_INNER_KPC)}, star.x / shape.w) / ${glsl(SOLAR_NEIGHBORHOOD_KPC)}) / shape.y;
    crest = exp((cos(shape.x * (a - pattern - arm)) - 1.0) / (shape.x * shape.x * ${glsl(ARM_SPREAD ** 2)})) * star.w * smoothstep(shape.z * 0.7, shape.z + 0.08, star.x);
  }
  float bar = 0.0;
  if (shape.z > 0.0) {
    float turned = a - pattern - log(shape.z / shape.w / ${glsl(SOLAR_NEIGHBORHOOD_KPC)}) / shape.y;
    bar = exp(5.0 * (abs(cos(turned)) - 1.0) * smoothstep(0.0, 0.1, star.x)) * (1.0 - smoothstep(shape.z * 0.85, shape.z * 1.1, star.x));
  }
  vec3 old = vec3(1.0, 0.78, 0.52), young = mix(vec3(0.62, 0.76, 1.0), vec3(1.0, 0.45, 0.6), step(0.95, web.w));
  vec3 shining = mix(old, mix(vec3(0.9, 0.82, 0.78), young, 0.3 + 0.7 * crest), star.w);
  float shape01 = shape.x > 0.5 ? mix(0.55, 0.2 + 1.25 * crest + 0.9 * bar, settled * star.w) : 0.5;
  colour = mix(colour, shining, fallen);
  light = mix(light, shape01 * (0.35 + 0.65 * chance), fallen);
  wide = mix(wide, 0.006 + 0.007 * chance * chance + 0.004 * crest, fallen);

  light *= smoothstep(0.85, 1.6, s);
  tint = vec4(colour, light);
  gl_PointSize = max(1.5, scale * wide);
}`;

/** Our star's neighbours, passed on the way in. */
export const NEIGHBOUR = `#version 300 es
layout(location=0) in vec4 place;   // from our star, chance
uniform float scale, zoom;
uniform vec3 look, home;
uniform vec2 size, focus;
out vec4 tint;
const mat2 TILT = mat2(0.970, -0.242, 0.242, 0.970);
void main() {
  vec3 d = home + place.xyz - look;
  vec2 px = focus + TILT * vec2(d.x, -d.y * 0.42 - d.z * 0.907) * scale * zoom;
  vec2 clip = px / size * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  // Lost in the haze of the others until there is room between them.
  float room = length(place.xyz) * zoom;
  tint = vec4(mix(vec3(1.0, 0.8, 0.62), vec3(0.74, 0.85, 1.0), place.w), smoothstep(0.08, 0.5, room) * (0.35 + 0.5 * place.w) * smoothstep(1.5, 6.0, zoom));
  gl_PointSize = max(1.5, scale * (0.006 + 0.009 * place.w * place.w));
}`;

/** The glow of the hot universe, over the whole view. */
export const FOG = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }`;
export const FOG_INK = `#version 300 es
precision highp float;
uniform vec2 size, focus;
uniform float scale, clock, strength, radius, mottled;
uniform vec3 colour;
out vec4 ink;
${NOISE}
void main() {
  vec2 p = (vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) - focus) / scale;
  float d = length(p) / radius;
  vec3 q = vec3(p * 2.6, clock * 0.22);
  float cloud = 0.6 * noise(q + 3.0) + 0.4 * noise(q * 2.7 + 9.0);
  // The last of the fog keeps the ripples that will be galaxies.
  // Each layer is turned, or the grid of the noise shows.
  mat2 turn = mat2(0.80, 0.60, -0.60, 0.80);
  vec2 a1 = turn * p, a2 = turn * a1, a3 = turn * a2;
  float ripples = 0.45 * noise(vec3(a1 * 6.0, a1.x * 2.0)) + 0.33 * noise(vec3(a2 * 13.0, a2.y * 5.0)) + 0.22 * noise(vec3(a3 * 27.0, a3.x * 11.0));
  float thick = mix(0.35 + 0.75 * cloud, 0.12 + 1.1 * smoothstep(0.22, 0.8, ripples), mottled);
  float core = exp(-9.0 * d * d);
  float a = strength * (1.05 * thick * exp(-1.6 * d * d) + 1.3 * core * smoothstep(1.4, 0.1, radius));
  a = min(1.0, a);
  ink = vec4(mix(colour, vec3(1.0), 0.8 * core * smoothstep(1.4, 0.1, radius)) * a, a);
}`;
