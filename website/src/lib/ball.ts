// A planet as a ball lit from one side, coloured by who holds the land in a year, with its towns.
// The first screen draws it in the page, and scripts/make-birth.mjs in the film of how the planet came to be.

import { REALMS } from './realms.ts';

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export interface View { lon: number; lat: number }

/** The ball's radius is this much smaller than half its canvas, to leave room for the glow of its air. */
export const ROOM = 1.08;

const VERTEX = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }';
const FRAGMENT = `precision highp float;
uniform sampler2D land, provinces, owners;
uniform float size;
uniform vec2 turn;
const float PI = 3.14159265;
vec4 holder(vec2 at) {
  return texture2D(owners, vec2((floor(texture2D(provinces, at).r * 255. + .5) + .5) / 256., .5));
}
void main() {
  vec2 p = (gl_FragCoord.xy / size * 2. - 1.) * 1.08;
  float r = length(p), pixel = 2.16 / size;
  vec3 sun = normalize(vec3(-.55, .5, .75));
  vec3 air = vec3(.45, .74, 1.);
  if (r > 1.) {
    float glow = exp(-(r - 1.) * 34.) * .6 * smoothstep(-.9, .7, dot(p / r, sun.xy)) * smoothstep(1.08, 1.03, r);
    gl_FragColor = vec4(air * glow, glow);
    return;
  }
  vec3 n = vec3(p, sqrt(1. - r * r));
  float c = cos(turn.y), s = sin(turn.y);
  vec3 q = vec3(n.x, c * n.y + s * n.z, c * n.z - s * n.y);
  vec2 at = vec2(fract((atan(q.x, q.z) + turn.x) / (2. * PI)), .5 - asin(clamp(q.y, -1., 1.)) / PI);
  vec3 colour = texture2D(land, at).rgb;
  vec4 mine = holder(at);
  vec2 e = vec2(1.3 / 2048., 1.3 / 1024.);
  float edge = 0.;
  edge += step(.02, distance(mine, holder(at + vec2(e.x, 0.))));
  edge += step(.02, distance(mine, holder(at - vec2(e.x, 0.))));
  edge += step(.02, distance(mine, holder(at + vec2(0., e.y))));
  edge += step(.02, distance(mine, holder(at - vec2(0., e.y))));
  if (mine.a > .5) colour = mix(colour, mine.rgb, .44 + .46 * min(1., edge * .5));
  float light = dot(n, sun);
  colour *= .2 + 1.05 * smoothstep(-.25, .95, light);
  float rim = pow(1. - n.z, 3.);
  colour = mix(colour, air, rim * .62 * smoothstep(-.3, .6, light));
  float cover = smoothstep(1., 1. - 1.5 * pixel, r);
  gl_FragColor = vec4(colour * cover, cover);
}`;

export interface Ball {
  land(picture: TexImageSource): void;
  owners(strip: Uint8Array): void;
  paint(size: number, view: View): void;
}

export function ball(gl: WebGLRenderingContext, provinces: TexImageSource): Ball {
  const program = gl.createProgram()!;
  for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(gl.getAttribLocation(program, 'a'), 2, gl.FLOAT, false, 0, 0);

  // The numbers must reach the shader as they were written.
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  const texture = (unit: number, name: string, filter: number, wrap: number) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(program, name), unit);
  };
  texture(0, 'land', gl.LINEAR, gl.REPEAT);
  texture(1, 'provinces', gl.NEAREST, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, provinces);
  texture(2, 'owners', gl.NEAREST, gl.CLAMP_TO_EDGE);
  const sizeAt = gl.getUniformLocation(program, 'size'), turnAt = gl.getUniformLocation(program, 'turn');
  return {
    land(picture) {
      gl.activeTexture(gl.TEXTURE0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, picture);
    },
    owners(strip) {
      gl.activeTexture(gl.TEXTURE2);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, strip);
    },
    paint(size, { lon, lat }) {
      gl.viewport(0, 0, size, size);
      gl.uniform1f(sizeAt, size);
      gl.uniform2f(turnAt, lon, lat);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}

const colours = REALMS.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));

/** One colour for each province in a year, clear where nobody holds it. */
export function ownersIn(changes: number[][], year: number): Uint8Array {
  const strip = new Uint8Array(256 * 4);
  for (const [when, province, realm] of changes) {
    if (when > year) break;
    if (realm) strip.set([...colours[(realm - 1) % colours.length], 255], province * 4);
    else strip.fill(0, province * 4, province * 4 + 4);
  }
  return strip;
}

/** The towns that stand in a year, and the names of the largest that have room. */
export function drawTowns(pen: Pen, across: number, towns: (string | number)[][], year: number, { lon, lat }: View) {
  const radius = across / 2 / ROOM, middle = across / 2, taken: number[][] = [];
  pen.clearRect(0, 0, across, across);
  pen.font = '600 14px "Alegreya Sans", sans-serif';
  pen.lineJoin = 'round';
  let told = 0;
  const most = across > 620 ? 11 : 6;
  for (const [name, u, v, from, until, people] of towns as [string, number, number, number, number, number][]) {
    if (from > year || (until && until <= year)) continue;
    const a = u * 2 * Math.PI - lon, b = (0.5 - v) * Math.PI;
    const x = Math.cos(b) * Math.sin(a), y0 = Math.sin(b), z0 = Math.cos(b) * Math.cos(a);
    const y = Math.cos(lat) * y0 - Math.sin(lat) * z0, z = Math.sin(lat) * y0 + Math.cos(lat) * z0;
    if (z < 0.25) continue;
    const px = middle + x * radius, py = middle - y * radius;
    pen.beginPath();
    pen.arc(px, py, people > 3500 ? 3.2 : 2, 0, 7);
    pen.fillStyle = '#fff';
    pen.strokeStyle = '#0a1f3c';
    pen.lineWidth = 1.5;
    pen.stroke();
    pen.fill();
    const wide = pen.measureText(name).width;
    const box = [px + 6, py - 9, px + 10 + wide, py + 9];
    if (told >= most || z < 0.5 || taken.some((o) => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1])) continue;
    taken.push(box);
    told++;
    pen.lineWidth = 3.5;
    pen.strokeText(name, px + 7, py + 4.5);
    pen.fillText(name, px + 7, py + 4.5);
  }
}
