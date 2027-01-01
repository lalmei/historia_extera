import { glsl, CONTACT, HIT, RISE, SPREAD } from './impactScene.ts';
import { MOON_RADIUS } from './dustScene.ts';

/** Smooth noise between 0 and 1. */
const noiseFrom = (hash: string) => `
${hash}
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}`;
export const NOISE = noiseFrom(
  'float hash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
);
/** The same, hashed in whole numbers. Rounding can make two cells disagree about the corner they share, and that shows as an edge in a thin haze. */
export const EXACT_NOISE = noiseFrom(`float hash(vec3 p) {
  uvec3 h = uvec3(ivec3(p)) * uvec3(1597334673u, 3812015801u, 2798796415u);
  uint n = (h.x ^ h.y ^ h.z) * 1597334673u;
  return float((n ^ (n >> 16)) & 0xffffu) / 65535.0;
}`);

export const GRAIN = `#version 300 es
layout(location=0) in vec4 knot;    // radius, angle, turn, when caught
layout(location=1) in vec4 spread;  // across, along, above, chance
layout(location=2) in vec4 planet;  // radius, angle, turn, how far behind
layout(location=3) in vec4 swirl;   // radius, angle, turn, ours
layout(location=4) in vec4 moon;    // when it joins, how far behind, chance, stray
uniform float s, zoom, scale, front, grown, moonAngle, rest, body;  // body: our planet's radius in pixels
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
  float la = s < moon.x ? swirl.y + swirl.z * s : moonAngle + moon.y * (1.0 - joined);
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
  fade *= rest;
  tint = vec4(colour, fade * (0.3 + 0.5 * big) * mix(1.0, 0.6, smoothstep(4.0, 13.0, zoom)) * smoothstep(0.0, 1.5, s));
}`;
export const GRAIN_INK = `#version 300 es
precision mediump float;
in vec4 tint; out vec4 ink;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = tint.a * exp(-3.5 * d * d) * (1.0 - smoothstep(0.8, 1.0, d));
  ink = vec4(tint.rgb * a, a);
}`;
export const BODY = `#version 300 es
layout(location=0) in vec4 place;   // x, y, radius in pixels, glow
layout(location=1) in vec3 light;
layout(location=2) in vec2 sun;
layout(location=3) in vec4 struck;  // where it was hit, seen from the centre, and how far the melt has run
uniform vec2 size;
out vec3 lit; out vec2 toSun; out float glow; out vec4 melt;
void main() {
  vec2 clip = place.xy / size * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  gl_PointSize = place.z * 2.0 * (place.w > 0.5 ? 5.0 : 1.0);
  lit = light; toSun = sun; glow = place.w; melt = struck;
}`;
export const BODY_INK = `#version 300 es
precision highp float;
in vec3 lit; in vec2 toSun; in float glow; in vec4 melt; out vec4 ink;
${NOISE}
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = length(p);
  if (glow > 1.5) {
    float a = exp(-6.0 * d * d) * (1.0 - smoothstep(0.7, 1.0, d));
    ink = vec4(lit * a, lit.r * a);
    return;
  }
  if (glow > 0.5) {
    float a = 1.0 - smoothstep(0.16, 0.22, d);
    a = max(a, 0.55 * exp(-5.0 * d) * (1.0 - smoothstep(0.7, 1.0, d)));
    ink = vec4(lit * a, a * 0.6);
    return;
  }
  float edge = 1.0 - smoothstep(0.96, 1.0, d);
  vec3 n = vec3(p, sqrt(max(0.0, 1.0 - d * d)));
  float day = max(0.0, dot(n, normalize(vec3(toSun, 0.55))));
  vec3 colour = lit * (0.07 + 0.95 * day);
  if (melt.w > 0.0) {
    float grit = 0.65 * noise(n * 3.5 + 7.0) + 0.35 * noise(n * 9.0);
    float away = acos(clamp(dot(n, melt.xyz), -1.0, 1.0)) + 0.7 * (grit - 0.5);
    float molten = 1.0 - smoothstep(melt.w - 0.3, melt.w, away);
    // White at the leading edge, dulling to the magma ocean behind it.
    float fresh = exp(-1.6 * max(0.0, melt.w - away));
    vec3 magma = mix(vec3(0.42, 0.10, 0.05), vec3(1.0, 0.56, 0.22), smoothstep(0.25, 0.7, grit));
    magma = mix(magma, vec3(1.0, 0.88, 0.58), 0.75 * fresh) * (0.45 + 0.6 * n.z);
    colour = mix(colour, magma, molten);
  }
  ink = vec4(colour * edge, edge);
}`;

/** What the collision throws out. Lengths are in radii of the world it hit. */
export const DEBRIS = `#version 300 es
layout(location=0) in vec4 flight;  // delay, radius it settles at, angle it spreads, height
layout(location=1) in vec4 fate;    // 0 falls back, 1 stays in orbit, 2 escapes; seconds aloft; chance; turn
layout(location=2) in vec4 moon;    // radius, angle, turn, when caught
layout(location=3) in vec4 swirl;   // how far behind, radius, angle, turn
uniform float t, unit, front;       // seconds into the collision; the world's radius in pixels
uniform vec2 size, focus;
out vec4 tint;
const mat2 TILT = mat2(0.970, -0.242, 0.242, 0.970);
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 1.0;
  tint = vec4(0.0);
  float s = t - ${glsl(HIT)} - flight.x;
  if (s < 0.0) return;
  float out1 = 1.0 - exp(-s / ${glsl(RISE)});
  float r = 1.0 + (flight.y - 1.0) * out1;
  float a = ${glsl(CONTACT)} + flight.z * (1.0 - exp(-s / ${glsl(SPREAD)})) + fate.w * s;
  float up = flight.w * exp(-s / 1.3) * min(1.0, 2.0 * s) + 0.05 * (fate.z - 0.5);
  float fade = 1.0;
  if (fate.x < 0.5) {
    float x = s / fate.y;
    if (x > 1.0) return;
    r = 0.97 + (flight.y - 1.0) * 4.0 * x * (1.0 - x);
  } else if (fate.x > 1.5) {
    r = 1.0 + flight.y * s;
    fade = 1.0 - smoothstep(1.0, 3.2, s);
  }
  float caught = smoothstep(0.0, 1.5, t - moon.w);
  vec2 local = vec2(0.0);
  if (t > moon.w) {
    r = mix(r, moon.x, caught);
    a = moon.y + moon.z * t + swirl.x * (1.0 - caught);
    float close = swirl.y * mix(1.0, 0.35, smoothstep(6.4, 8.2, t));
    local = caught * close * vec2(cos(swirl.z + swirl.w * t), sin(swirl.z + swirl.w * t));
    up *= 1.0 - 0.7 * caught;
    fade *= mix(1.0, 0.3, caught) * (1.0 - smoothstep(7.0, 8.8, t));
  } else if (fate.x > 0.5 && fate.x < 1.5) fade *= 1.0 - smoothstep(6.0, 8.0, t);
  vec2 at = r * vec2(cos(a), sin(a)) + local;
  if ((at.y > 0.0) != (front > 0.5)) return;
  vec2 px = focus + TILT * vec2(at.x, at.y * 0.42 - up * 0.9) * unit;
  vec2 clip = px / size * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  float big = fate.z * fate.z, hot = exp(-s / (0.7 + 1.1 * fate.z));
  gl_PointSize = max(1.5, unit * (0.022 + 0.035 * big) * (1.0 + 0.8 * hot));
  vec3 colour = mix(vec3(0.86, 0.68, 0.52), vec3(1.0, 0.46, 0.14), smoothstep(0.02, 0.35, hot));
  colour = mix(colour, vec3(1.0, 0.86, 0.55), smoothstep(0.4, 0.9, hot));
  tint = vec4(colour, fade * (0.3 + 0.5 * big));
}`;
