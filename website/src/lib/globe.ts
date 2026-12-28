// The planet of the first screen: a ball lit from one side, coloured by who holds the land in a year.
// Provinces come as a picture of numbers. The year only rewrites a strip of 256 colours, so moving through time costs nothing.

import { REALMS, VIEW } from './realms.ts';

export interface GlobeData {
  end: number;
  changes: number[][];
  towns: (string | number)[][];
  chronicle: (string | number)[][];
}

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

const picture = (src: string) => new Promise<HTMLImageElement>((done, fail) => {
  const image = new Image();
  image.onload = () => done(image);
  image.onerror = () => fail(new Error(`${src} did not load`));
  image.src = src;
});

export interface Globe { show(year: number): void; dispose(): void }

export async function globe(ball: HTMLCanvasElement, names: HTMLCanvasElement, data: GlobeData, files: { land: string; provinces: string }, still: boolean): Promise<Globe> {
  const gl = ball.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
  const pen = names.getContext('2d');
  if (!gl || !pen) throw new Error('no WebGL here');
  const [land, provinces] = await Promise.all([picture(files.land), picture(files.provinces), document.fonts.ready]);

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
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, land);
  texture(1, 'provinces', gl.NEAREST, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, provinces);
  texture(2, 'owners', gl.NEAREST, gl.CLAMP_TO_EDGE);
  const sizeAt = gl.getUniformLocation(program, 'size'), turnAt = gl.getUniformLocation(program, 'turn');

  const colours = REALMS.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  const strip = new Uint8Array(256 * 4);
  let { lon, lat } = VIEW, year = 1, waiting = 0, across = 0;

  const paint = () => {
    waiting = 0;
    if (!across) return;
    gl.viewport(0, 0, ball.width, ball.height);
    gl.uniform1f(sizeAt, ball.width);
    gl.uniform2f(turnAt, lon, lat);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const radius = across / 2 / 1.08, middle = across / 2, taken: number[][] = [];
    pen.setTransform(names.width / across, 0, 0, names.height / across, 0, 0);
    pen.clearRect(0, 0, across, across);
    pen.font = '600 14px "Alegreya Sans", sans-serif';
    pen.lineJoin = 'round';
    let told = 0;
    const most = across > 620 ? 11 : 6;
    for (const [name, u, v, from, until, people] of data.towns as [string, number, number, number, number, number][]) {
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
  };
  const ask = () => { waiting ||= requestAnimationFrame(paint); };

  const show = (next: number) => {
    year = next;
    strip.fill(0);
    for (const [when, province, realm] of data.changes) {
      if (when > year) break;
      if (realm) strip.set([...colours[(realm - 1) % colours.length], 255], province * 4);
      else strip.fill(0, province * 4, province * 4 + 4);
    }
    gl.activeTexture(gl.TEXTURE2);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, strip);
    ask();
  };

  const sized = new ResizeObserver(() => {
    across = ball.clientWidth;
    const dots = Math.min(2, devicePixelRatio);
    ball.width = ball.height = names.width = names.height = Math.round(across * dots);
    ask();
  });
  sized.observe(ball);

  // Turned by hand. Up and down stays with the page, for a finger that means to scroll.
  let held = false;
  names.addEventListener('pointerdown', (event) => { held = true; names.setPointerCapture(event.pointerId); });
  names.addEventListener('pointermove', (event) => {
    if (!held) return;
    lon -= event.movementX / across * 2.4;
    if (event.pointerType === 'mouse') lat = Math.max(-1.2, Math.min(1.2, lat + event.movementY / across * 2.4));
    ask();
  });
  for (const end of ['pointerup', 'pointercancel'] as const) names.addEventListener(end, () => { held = false; });

  // A slow sway keeps the inhabited side in view.
  let swaying = 0, before = 0, phase = 0;
  const sway = (now: number) => {
    const passed = Math.min(50, now - before);
    before = now;
    if (!held) {
      const was = Math.sin(phase);
      phase += passed / 9000;
      lon += (Math.sin(phase) - was) * 0.3;
      ask();
    }
    swaying = requestAnimationFrame(sway);
  };
  const seen = new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(swaying);
    if (entry.isIntersecting && !still) { before = performance.now(); swaying = requestAnimationFrame(sway); }
  });
  seen.observe(ball);

  return { show, dispose() { sized.disconnect(); seen.disconnect(); cancelAnimationFrame(swaying); } };
}
