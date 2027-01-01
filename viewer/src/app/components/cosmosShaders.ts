import { ARM_INNER_KPC, ARM_SPREAD, SOLAR_NEIGHBORHOOD_KPC } from '../galaxyShape.ts';
import { beginsAt, COSMOS_END, GAS } from './cosmosScene.ts';
import { EXACT_NOISE } from './dustShaders.ts';
import { glsl } from './impactScene.ts';

const at = (kind: Parameters<typeof beginsAt>[0], later = 0) => glsl(beginsAt(kind) + later);

/** Where the arms and the bar are, for the stars and for the haze of those too faint to tell apart. */
const ARMS = `
const mat2 TILT = mat2(0.970, -0.242, 0.242, 0.970);
// Radians past the middle of the nearest arm, for a place in a galaxy whose pattern has turned.
float pastArm(vec4 shape, float r, float a) {
  float arm = log(max(${glsl(ARM_INNER_KPC)}, r / shape.w) / ${glsl(SOLAR_NEIGHBORHOOD_KPC)}) / shape.y;
  float turns = (a - arm) * shape.x / 6.2831853;
  return (turns - floor(turns + 0.5)) * 6.2831853 / shape.x;
}
float near(float past, float spread) { return exp(-0.5 * past * past / (spread * spread)); }
float outside(vec4 shape, float r) { return smoothstep(shape.z * 0.7, shape.z + 0.08, r); }
float barAt(vec4 shape, float r, float a) {
  if (shape.z <= 0.0) return 0.0;
  float turned = a - log(shape.z / shape.w / ${glsl(SOLAR_NEIGHBORHOOD_KPC)}) / shape.y;
  return exp(5.0 * (abs(cos(turned)) - 1.0) * smoothstep(0.0, 0.1, r)) * (1.0 - smoothstep(shape.z * 0.85, shape.z * 1.1, r));
}`;
const SPREAD = glsl(ARM_SPREAD);

/** A point of the young universe, and in the end a star of the galaxy. */
export const POINT = `#version 300 es
layout(location=0) in vec4 free;    // where its nucleon forms, chance
layout(location=1) in vec4 packed;  // where the nucleon ends up; 0 small, 1 proton, 2 neutron
layout(location=2) in vec4 web;     // its place on the threads, chance
layout(location=3) in vec4 own;     // which of three colours, phase, chance, how late it falls in
layout(location=4) in vec4 star;    // radius, angle, height, 0 old to 1 disk
uniform float s, clock, scale, zoom, stretch, pattern, smoothed;
uniform vec4 shape;                 // arms, tangent of their pitch, bar, scene lengths in a kiloparsec
uniform vec3 look;
uniform vec2 size, focus;
out vec4 tint;
// Seen from above and from the south, so east is right and north is up, as on the galaxy's map.
${ARMS}
const float END = ${glsl(COSMOS_END)};
void main() {
  bool large = packed.w > 0.5;
  float chance = own.z, third = own.x * 2.0943951;

  // Quarks on their own, then in threes, then some of those in fours.
  float bound = smoothstep(${at('Nucleons', 0.2)}, ${at('Nucleons', 3)}, s + chance);
  float fused = smoothstep(${at('Nuclei', 0.3)}, ${at('Nuclei', 2.8)}, s + 0.8 * free.w);
  // Before that, space runs away. A point drifts off with it, and another takes its place.
  const float LIFE = 1.2;
  float back = max(0.0, -stretch), left = fract(back / LIFE + free.w);
  float space = exp(max(0.0, stretch) + (free.w - left) * LIFE * step(1e-4, back));
  float seen = mix(1.0, smoothstep(0.0, 0.25, left) * smoothstep(1.0, 0.7, left), smoothstep(0.0, 0.5, back));
  vec3 p = free.xyz;
  if (large) {
    vec3 apart = 0.42 * vec3(sin(own.y * 3.0), cos(own.y * 5.0), sin(own.y * 7.0));
    float spin = clock * 2.4 + third + free.x * 9.0;
    vec3 orbit = 0.0085 * vec3(cos(spin), sin(spin) * 1.6, 0.0);
    p = mix(p, packed.xyz, fused) * space + mix(apart * space, orbit, bound);
  } else p *= space;
  float hot = 1.0 - smoothstep(${at('Quarks')}, ${at('FirstLight')}, s);
  p += 0.012 * space * hot * vec3(sin(clock * 5.0 + own.y * 9.0), cos(clock * 4.3 + own.y * 13.0), sin(clock * 4.7 + own.y * 17.0));

  // Neutrinos stop meeting anything and leave in straight lines, each from where it is.
  bool neutrino = !large && chance < 0.11;
  float away = max(0.0, s - ${at('Neutrinos', 0.3)} - 1.2 * free.w);
  float inView = 1.0;
  if (neutrino && away > 0.0) {
    const float ROOM = 1.7;
    float up = 2.0 * fract(own.y * 7.31) - 1.0;
    p += 0.75 * away * vec3(sqrt(1.0 - up * up) * vec2(cos(own.y), sin(own.y)), up);
    // As many come into view as leave it.
    p = mod(p + ROOM, 2.0 * ROOM) - ROOM;
    vec3 edge = smoothstep(ROOM, 0.8 * ROOM, abs(p));
    inView = mix(1.0, edge.x * edge.y * edge.z, smoothstep(0.0, 0.4, away));
  }

  // Once the fog is gone the same points stand for gas, seen from much farther off. None shows as they change.
  float dark = step(${at('FirstLight', 2.6)}, s);
  float gathers = smoothstep(${at('FirstLight', 3)}, ${at('FirstStars', 3.2)}, s);
  p = mix(p, mix(free.xyz * ${glsl(GAS)}, web.xyz, gathers), dark);

  // Near knots fall in first. The far ones are the small galaxies that arrive late.
  float falls = ${at('GalaxyForms', -0.2)} + 5.2 * own.w * own.w + 0.7 * chance;
  float fallen = smoothstep(falls, falls + 2.8, s);
  float settled = smoothstep(${at('GalaxyForms', 2.5)}, ${at('GalaxyEvolves', 3.2)}, s);
  // What falls in was already going round a little, so it swings in and does not drop.
  float swing = -1.5 * fallen * smoothstep(0.0, 0.3, length(p.xy));
  p.xy = mat2(cos(swing), sin(swing), -sin(swing), cos(swing)) * p.xy;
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
  if (large) light *= smoothstep(${at('Quarks', -0.4)}, ${at('Quarks', 0.8)}, s);
  else {
    // Most matter meets antimatter. A flash, and it is gone.
    float met = s - ${at('Nucleons', 0.4)} - 3.4 * free.w;
    if (chance > 0.2) {
      float flash = exp(-pow(met * 7.0, 2.0)) * step(0.72, chance);
      light = mix(light, 0.05, smoothstep(0.0, 0.2, met)) + 1.1 * flash;
      wide += 0.012 * flash;
      colour = mix(colour, vec3(0.9, 0.95, 1.0), flash);
    }
  }
  if (neutrino) {
    colour = mix(colour, vec3(0.62, 0.42, 1.0), smoothstep(0.0, 0.4, away));
    light = mix(light, 1.1, smoothstep(0.0, 0.4, away)) * inView;
    wide = mix(wide, 0.015, smoothstep(0.0, 0.4, away));
    light *= 1.0 - smoothstep(3.4, 5.4, away);
  }
  light *= seen * smoothstep(${at('FirstLight', 2.5)}, ${at('FirstLight', 1)}, s);

  // The dark ages, and the first lights in them.
  float lit = step(0.9, web.w) * smoothstep(0.0, 0.5, s - ${at('FirstStars', 1.2)} - 2.4 * free.w);
  float gas = 0.42 * smoothstep(${at('FirstLight', 2.6)}, ${at('FirstStars', 0)}, s);
  colour = mix(colour, mix(vec3(0.34, 0.4, 0.66), vec3(0.7, 0.83, 1.0), lit), dark);
  light = mix(light, mix(gas, 1.0 + 0.25 * sin(clock * 3.0 + own.y * 5.0), lit), dark);
  wide = mix(wide, mix(0.0085, 0.006 + 0.011 * free.w, lit), dark);

  // Arms are where stars shine, not stars that travel together, so they do not wind up.
  float crest = 0.0, lane = 0.0;
  if (shape.x > 0.5) {
    float past = pastArm(shape, star.x, a - pattern), disk = star.w * outside(shape, star.x);
    // Where gas runs into an arm, on its inner side, it piles up as dust. Those stars formed from it come after.
    // The young keep close to the middle of an arm. The rest only crowd there.
    crest = disk * near(past, ${SPREAD} * mix(2.8, 1.3, step(0.55, own.z)));
    lane = disk * near(past - 1.9 * ${SPREAD}, 0.6 * ${SPREAD});
  }
  float bar = barAt(shape, star.x, a - pattern);
  vec3 old = vec3(1.0, 0.78, 0.52), young = mix(vec3(0.62, 0.76, 1.0), vec3(1.0, 0.45, 0.6), step(0.95, fract(web.w * 17.0)));
  vec3 shining = mix(old, mix(vec3(0.9, 0.82, 0.78), young, 0.3 + 0.7 * crest), star.w);
  float shape01 = shape.x > 0.5 ? mix(0.55, (0.2 + 1.0 * crest + 0.7 * bar) * (1.0 - 0.6 * lane), settled * star.w) : 0.32;
  colour = mix(colour, shining, fallen);
  light = mix(light, shape01 * (0.35 + 0.65 * chance), fallen);
  wide = mix(wide, 0.0045 + 0.008 * chance * chance * chance + 0.003 * crest, fallen);

  light *= smoothstep(0.9, 2.2, s);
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

/** Covers the whole view, for the two that follow. */
export const FOG = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }`;

/** The glow of the hot universe, and later of the cloud our star is born in, which has a radius. */
export const FOG_INK = `#version 300 es
precision highp float;
uniform vec2 size, focus;
uniform float scale, clock, strength, radius, stretch, mottled;
uniform vec3 colour;
out vec4 ink;
${EXACT_NOISE}
void main() {
  vec2 p = (vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) - focus) / scale;
  float d = length(p) / radius;
  // Ripples grow with space. As the largest fade out, new ones come in too small to see.
  // Each layer is turned, or the grid of the noise shows.
  mat2 turn = mat2(0.80, 0.60, -0.60, 0.80);
  float cloud = 0.0;
  vec2 q = p;
  for (int i = 0; i < 5; i++) {
    float finer = mod(float(i) - stretch * 1.442695, 5.0), weight = sin(finer * 0.6283185);
    q = turn * q;
    cloud += 0.4 * weight * weight * noise(vec3(q * 1.1 * exp2(finer), clock * 0.25 + float(i) * 7.0));
  }
  // The last of the fog keeps the ripples that will be galaxies.
  vec2 a1 = turn * p, a2 = turn * a1, a3 = turn * a2;
  float ripples = 0.4 * noise(vec3(a1 * 7.0, 3.0)) + 0.36 * noise(vec3(a2 * 14.0, 11.0)) + 0.24 * noise(vec3(a3 * 29.0, 23.0));
  float warm = smoothstep(0.22, 0.78, ripples);
  float thick = mix(0.5 + 0.55 * smoothstep(0.2, 0.8, cloud), 0.5 + 0.45 * warm, mottled);
  float a = min(1.0, strength * 1.05 * thick * exp(-1.6 * d * d));
  // Exaggerated: the real ripples differ by one part in a hundred thousand.
  vec3 tone = colour * mix(vec3(1.0), mix(vec3(0.88, 0.7, 0.62), vec3(1.0, 1.12, 1.3), warm), mottled);
  ink = vec4(min(tone, 1.0) * a, a);
}`;

/** The light of the stars too many and too faint to tell apart, and the dust in front of it. */
export const HAZE_INK = `#version 300 es
precision highp float;
uniform vec2 size, focus;
uniform vec3 look;
uniform vec4 shape;                 // as for the points
uniform vec4 body;                  // disk length, size of the old middle, its flatness, its share of the light
uniform float scale, zoom, pattern, strength, settled;
out vec4 ink;
${EXACT_NOISE}
${ARMS}
void main() {
  // Back from the view to the plane of the disk.
  vec2 seen = transpose(TILT) * (vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) - focus) / (scale * zoom);
  vec2 middle = seen + vec2(look.x, -look.y * 0.42 - look.z * 0.907);
  vec2 p = vec2(middle.x, -middle.y / 0.42);
  float r = length(p), a = atan(p.y, p.x) - pattern;

  // A ball that is a little flat looks less flat the more it is seen from above.
  float squash = sqrt(0.176 + 0.823 * body.z * body.z);
  float old = length(vec2(middle.x, middle.y / squash)) / body.y;
  vec3 light = vec3(1.0, 0.76, 0.48) * body.w * (1.7 * exp(-3.2 * pow(old, 0.6)) + 0.5 * exp(-old * old * 9.0));

  if (shape.x > 0.5) {
    float disk = exp(-r / body.x) * (1.0 - smoothstep(0.85, 1.15, r));
    float patches = 0.6 * noise(vec3(p * 9.0, 2.0)) + 0.4 * noise(vec3(p * 21.0, 5.0));
    float past = pastArm(shape, r, a) + 0.45 * (patches - 0.5), clear = outside(shape, r);
    float arm = near(past, 2.1 * ${SPREAD}) * clear;
    float lane = near(past - 1.9 * ${SPREAD}, 0.7 * ${SPREAD}) * clear * smoothstep(-0.1, 0.7, patches) * (1.0 - smoothstep(0.35, 0.85, r));
    float bar = barAt(shape, r, a);
    vec3 smoothDisk = mix(vec3(1.0, 0.8, 0.58), vec3(0.72, 0.76, 0.95), smoothstep(0.0, 0.7, r));
    light += disk * smoothDisk * mix(0.5, 0.28 + 0.3 * patches, settled);
    light += settled * sqrt(disk) * arm * vec3(0.5, 0.64, 1.0) * (0.1 + 0.42 * patches);
    light += settled * bar * vec3(1.0, 0.76, 0.5) * 0.22;
    // Dust lets red through before blue.
    light *= 1.0 - settled * lane * vec3(0.5, 0.62, 0.72);
  }
  light = 1.0 - exp(-1.5 * strength * light);
  ink = vec4(light, max(light.r, max(light.g, light.b)));
}`;
