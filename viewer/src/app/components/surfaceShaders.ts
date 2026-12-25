import { NOISE } from './dustShaders.ts';
import { HITS, LANDS } from './surfaceScene.ts';

/** How far the square goes past the world, for its air. In radii. */
const MARGIN = 1.3;

export const GROUND = `#version 300 es
uniform vec2 size;
uniform vec3 place;  // middle and radius, in pixels
out vec2 p;
void main() {
  p = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * ${MARGIN};
  vec2 clip = (place.xy + p * place.z) / size * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

export const GROUND_INK = `#version 300 es
precision highp float;
in vec2 p;
out vec4 ink;
uniform float t;              // seconds since the melt
uniform float across;         // radius in pixels
uniform vec3 sun, sunlight, pole;
uniform mat3 ground;          // from where a point is seen to where it is on the ground
uniform vec4 melt;            // crust, heat, steam, rain
uniform vec4 water;           // sea, life, rust, blue
uniform float rift;
uniform sampler2D start;      // the land the plates start from
uniform mat3 chart;           // from the ground to that map's axes
uniform vec4 lands[${LANDS}]; // where each piece of it is, and how much has risen
uniform vec3 homes[${LANDS}]; // where each belongs
uniform float joined;
uniform vec4 hits[${HITS}];   // where, and how wide
uniform float ages[${HITS}];  // seconds since each landed
${NOISE}
float cloudy(vec3 q) { return 0.5 * noise(q) + 0.3 * noise(q * 2.1 + 3.1) + 0.2 * noise(q * 4.3 + 8.7); }
float ridge(vec3 q) { return 1.0 - abs(2.0 * noise(q) - 1.0); }
vec3 somewhere(float n) {
  float z = 0.35 + 0.6 * hash(vec3(n, 1.7, 4.2)), a = 6.2832 * hash(vec3(n, 9.1, 2.6));
  return vec3(sqrt(1.0 - z * z) * vec2(cos(a), sin(a)), z);
}
// Height in km on that map.
float startHeight(vec3 at) {
  vec3 m = chart * at;
  vec2 uv = vec2(atan(m.y, m.x) / 6.2831853 + 0.5, 0.5 - asin(clamp(m.z, -1.0, 1.0)) / 3.1415927);
  return (texture(start, uv).r * 255.0 - 128.5) / 50.0;
}

void main() {
  float d = length(p), crust = melt.x, heat = melt.y, steam = melt.z;
  vec3 air = mix(mix(vec3(0.95, 0.52, 0.26), vec3(0.80, 0.68, 0.52), 1.0 - heat), vec3(0.32, 0.60, 1.0), water.w);
  vec3 rim = vec3(p / max(d, 1e-4), 0.0);
  float lit = clamp(0.25 + 0.9 * dot(rim, sun), 0.0, 1.0);

  // The air past the edge: deep while it is steam, thin after.
  float puffs = 0.55 + 0.9 * noise(ground * rim * 5.0 + vec3(0.0, 0.0, t * 0.25));
  float deep = mix(0.022, 0.065 * puffs, steam);
  float veil = exp(-max(0.0, d - 1.0) / deep) * (1.0 - smoothstep(1.15, 1.28, d));
  veil *= smoothstep(0.0, 1.5, t) * (0.30 + 0.35 * steam + 0.4 * water.w) * max(lit, 0.6 * heat * steam);
  vec3 halo = mix(air, vec3(0.86, 0.84, 0.82), steam * (1.0 - 0.7 * heat)) * veil;
  float edge = 1.0 - smoothstep(1.0 - 3.0 / across, 1.0, d);
  if (edge <= 0.0) { ink = vec4(halo, veil * 0.6); return; }

  vec3 n = vec3(p, sqrt(max(0.0, 1.0 - d * d))), q = ground * n;
  // The star's own colour, eased off as eyes would.
  vec3 day = mix(vec3(1.0), sunlight, 0.6) * (0.07 + 0.95 * max(0.0, dot(n, sun)));

  // Melt, starting as the collision left it, and the slabs of crust that close over it.
  float grit = 0.65 * noise(q * 3.5 + 7.0) + 0.35 * noise(q * 9.0);
  vec3 glow = mix(vec3(0.42, 0.10, 0.05), vec3(1.0, 0.56, 0.22), smoothstep(0.25, 0.7, grit)) * (0.45 + 0.6 * n.z);
  vec3 churn = q + 0.12 * vec3(noise(q * 4.0 + t * 0.08), noise(q * 4.0 + 5.0), noise(q * 4.0 - t * 0.08));
  float crack = max(ridge(churn * 3.2 + 2.0), 0.92 * ridge(churn * 6.5 + 11.0));
  float open = mix(0.30, 1.14, crust);
  float slab = 1.0 - smoothstep(open - 0.12, open, crack);
  slab *= smoothstep(0.0, 0.15, crust);
  float rough = cloudy(q * 7.0);
  vec3 basalt = vec3(0.25, 0.25, 0.25) * (0.6 + 0.8 * rough);
  vec3 colour = mix(glow * mix(vec3(0.75, 0.32, 0.2), vec3(1.0), heat), basalt * day, slab);
  // Slabs stay hot at their edges for a while.
  colour += slab * heat * vec3(0.55, 0.12, 0.03) * smoothstep(open - 0.45, open, crack) * n.z;

  // The sea fills the low ground first.
  float low = cloudy(q * 2.6 + 4.0), level = mix(0.12, 0.86, water.x);
  float wet = smoothstep(low - 0.02, low + 0.02, level) * step(0.001, water.x);
  float shelf = (1.0 - smoothstep(0.0, 0.16, level - low)) * 0.6;

  // Each piece carries its own part of the map with it.
  float height = -1.0, peaks = 0.0;
  for (int i = 0; i < ${LANDS}; i++) {
    vec4 land = lands[i];
    if (land.w < 0.01) continue;
    float near = dot(q, land.xyz);
    if (near < 0.2 && joined < 1.0) continue;
    // Turned back to where it belongs.
    vec3 both = land.xyz + homes[i];
    vec3 own = q - both * dot(q, both) / max(1e-4, 1.0 + dot(land.xyz, homes[i])) + 2.0 * near * homes[i];
    float km = startHeight(own), shore = km * (km > 0.0 ? 4.0 : 2.0);
    if (joined < 1.0) {
      vec3 bent = own + 0.16 * (vec3(noise(own * 5.0), noise(own * 5.0 + 5.0), noise(own * 5.0 + 9.0)) - 0.5);
      float rival = -1.0;
      for (int j = 0; j < ${LANDS}; j++) if (j != i) rival = max(rival, dot(bent, homes[j]));
      shore = min(shore, 9.0 * (dot(bent, homes[i]) - rival) + 2.0 * joined);
    }
    shore = min(shore, 1.2) - (1.0 - land.w) * (1.3 + 2.0 * acos(clamp(near, -1.0, 1.0)));
    if (shore > height) { height = shore; peaks = km; }
  }
  float dry = smoothstep(-0.03, 0.05, height);
  shelf = max(shelf, smoothstep(-0.55, 0.0, height));

  vec3 sea = mix(vec3(0.07, 0.20, 0.19), vec3(0.03, 0.12, 0.29), water.w);
  sea = mix(sea, mix(vec3(0.16, 0.36, 0.31), vec3(0.10, 0.40, 0.52), water.w), 0.75 * shelf);
  float patches = smoothstep(0.38, 0.62, cloudy(q * 6.0 + vec3(0.0, t * 0.03, 0.0)));
  sea = mix(sea, vec3(0.20, 0.58, 0.26), water.y * (1.0 - 0.6 * water.w) * patches * smoothstep(0.1, 0.8, shelf) * 0.85);
  // Rust starts where the cells are and spreads out to sea.
  float rusty = smoothstep(1.0 - water.z, 1.35 - water.z, 0.5 * shelf + 0.8 * patches * 0.6 + 0.25);
  sea = mix(sea, vec3(0.56, 0.25, 0.11), rusty * water.z * 0.85);
  float glint = pow(max(0.0, dot(reflect(-sun, n), vec3(0.0, 0.0, 1.0))), 40.0);
  colour = mix(colour, sea * day + vec3(1.0, 0.92, 0.8) * glint * 0.35, wet);

  vec3 rock = mix(vec3(0.43, 0.39, 0.35), vec3(0.62, 0.43, 0.28), water.w) * (0.62 + 0.75 * rough);
  rock = mix(rock, rock * 0.72, smoothstep(0.5, 1.2, height));
  rock = mix(rock, vec3(0.66, 0.60, 0.54), 0.6 * smoothstep(0.5, 2.0, peaks));
  float seam = smoothstep(0.90, 1.0, ridge(q * 2.3 + 21.0 + 0.5 * vec3(noise(q * 7.0), noise(q * 7.0 + 4.0), noise(q * 7.0 + 9.0)))) * smoothstep(0.1, 0.5, height);
  colour = mix(colour, rock * day, dry);
  colour += dry * seam * rift * vec3(0.75, 0.20, 0.05) * (0.8 + 0.2 * sin(t * 1.5));

  // Falling rock: a hot scar, then steam thrown outward.
  float thrown = 0.0;
  for (int i = 0; i < ${HITS}; i++) {
    float age = ages[i];
    if (age < 0.0 || age > 5.0) continue;
    float wide = hits[i].w, away = acos(clamp(dot(q, hits[i].xyz), -1.0, 1.0));
    if (away > wide * 4.5) continue;
    float ragged = away * (0.75 + 0.5 * noise(q * 18.0 + float(i)));
    float scar = exp(-ragged * ragged / (wide * wide * 0.5));
    colour = mix(colour, mix(vec3(0.85, 0.20, 0.05), vec3(1.0, 0.90, 0.66), exp(-age * 3.0)), scar * exp(-age * 0.9));
    float front = wide * (0.6 + 2.6 * (1.0 - exp(-age * 1.1))), off = (ragged - front) / (wide * 0.7);
    thrown = max(thrown, exp(-off * off) * exp(-age * 0.8) * 0.75);
  }

  // Clouds, stretched along the turning, and closed right over while they are steam.
  float north = dot(n, normalize(pole));
  vec3 wind = q * 2.7 + normalize(pole) * north * 2.6 + t * vec3(0.05, 0.02, 0.04);
  wind += 0.9 * vec3(noise(wind + 1.3), noise(wind + 6.1), noise(wind + 9.4));
  float bank = cloudy(wind);
  float cover = max(steam, 0.36 * smoothstep(0.02, 0.3, water.x));
  float cloud = smoothstep(0.80 - 0.75 * cover, 1.0 - 0.68 * cover, bank) * smoothstep(0.0, 0.12, cover);
  vec3 white = mix(vec3(0.86, 0.80, 0.72), vec3(0.95, 0.97, 1.0), water.w) * (0.55 + 0.7 * bank);
  // Storms, dark where they are thickest.
  white *= mix(1.0, 0.40 + 0.62 * smoothstep(0.66, 0.36, cloudy(wind * 1.7 + 4.0)), melt.w);
  // Curtains of rain.
  white *= 1.0 - 0.10 * melt.w * smoothstep(0.5, 0.9, noise(vec3(p.x * 80.0 + p.y * 16.0, p.y * 12.0 - t * 9.0, 3.0)));
  vec3 sky = white * day;
  // Lit from below by the melt, most where the steam is thin.
  sky += heat * steam * vec3(0.95, 0.36, 0.10) * (0.12 + 0.75 * smoothstep(0.62, 0.3, bank)) * (0.4 + 0.6 * n.z);
  // Two slow bolts at a time, each small: never more than about two flashes a second.
  for (int i = 0; i < 2; i++) {
    float beat = t * 0.85 + float(i) * 0.47, off = length(n - somewhere(floor(beat) + float(i) * 57.0));
    sky += melt.w * vec3(0.75, 0.82, 1.0) * exp(-5.0 * fract(beat)) * exp(-off * off * 26.0) * (0.3 + 1.3 * bank);
  }
  colour = mix(colour, sky, cloud * mix(0.8, 0.95, steam));
  colour = mix(colour, vec3(0.92, 0.88, 0.84) * day, thrown);

  // Air seen edge on.
  float thick = pow(1.0 - n.z, 3.0) * smoothstep(0.0, 1.5, t) * smoothstep(0.1, 0.6, max(steam, water.x));
  colour = mix(colour, air * (0.1 + 0.9 * day), 0.6 * thick);
  ink = vec4(mix(halo, colour, edge), max(edge, veil * 0.6));
}`;
