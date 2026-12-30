import { COSMIC_STAGES, type Cosmic } from '../cosmos.ts';
import {
  beginsAt, cosmosView, galaxyOf, glowAt, homeAt, patternAt, pointsOf, spaceAt, COSMOS_END, POINT_STRIDE, type GalaxyScene,
} from './cosmosScene.ts';
import { FOG, FOG_INK, NEIGHBOUR, POINT } from './cosmosShaders.ts';
import { ease, randomStream } from './dustScene.ts';
import { BODY, BODY_INK, GRAIN_INK } from './dustShaders.ts';
import { openCanvas, play, type SceneFrame, type SceneMessage } from './sceneWorker.ts';
import { colourOf, heatOf } from './skyScene.ts';

/** The universe up to our star. This world's own galaxy may arrive while the first stages play. */
export type CosmosMessage = SceneMessage<object> | { type: 'galaxy'; cosmic: Cosmic };

const scope = self as unknown as {
  onmessage: (event: MessageEvent<CosmosMessage>) => void;
  postMessage(message: 'drawn' | 'failed'): void;
  close(): void;
};

let frame: SceneFrame;
let playing: ReturnType<typeof play> | undefined;
let place: ((cosmic: Cosmic) => void) | undefined;

scope.onmessage = ({ data }) => {
  if (data.type === 'start') {
    frame = data.frame;
    try {
      const made = scene(data.canvas);
      place = made.place;
      playing = play(made.draw, COSMIC_STAGES.length - 1, data.still);
      scope.postMessage('drawn');
    } catch (cause) {
      console.warn('The opening scene could not start:', cause);
      scope.postMessage('failed');
      scope.close();
    }
    return;
  }
  if (data.type === 'stage') return playing?.turn(data.stage);
  if (data.type === 'frame') frame = data.frame;
  if (data.type === 'galaxy') place?.(data.cosmic);
  playing?.changed();
};

const NEIGHBOURS = 1500;

function scene(canvas: OffscreenCanvas) {
  const { gl, program, layout } = openCanvas(canvas);
  const uniforms = (from: ReturnType<typeof program>, names: string[]) =>
    Object.fromEntries(names.map((name) => [name, from.at(name)]));
  const fog = program(FOG, FOG_INK), point = program(POINT, GRAIN_INK), near = program(NEIGHBOUR, GRAIN_INK), body = program(BODY, BODY_INK);
  const inFog = uniforms(fog, ['size', 'focus', 'scale', 'clock', 'strength', 'radius', 'mottled', 'colour']);
  const inPoint = uniforms(point, ['s', 'clock', 'scale', 'zoom', 'space', 'pattern', 'smoothed', 'shape', 'look', 'size', 'focus']);
  const inNear = uniforms(near, ['scale', 'zoom', 'look', 'home', 'size', 'focus']);
  const bodySize = body.at('size'), noVertices = gl.createVertexArray();

  const points = pointsOf(), count = points.length / POINT_STRIDE;
  const pointLayout = layout([4, 4, 4, 4]), starBuffer = gl.createBuffer();
  gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, starBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(count * 4), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(4);
  gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 16, 0);

  const random = randomStream(7), nearLayout = layout([4]);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(Array.from({ length: NEIGHBOURS }, () => {
    // As many at each distance as at half of it, so some are always going by.
    const r = 0.25 * 0.0015 ** random(), up = random() * 2 - 1, around = random() * 2 * Math.PI, flat = Math.sqrt(1 - up * up);
    return [r * flat * Math.cos(around), r * flat * Math.sin(around), r * up, random()];
  }).flat()), gl.STATIC_DRAW);
  const bodyLayout = layout([4, 3, 2, 4]);
  gl.enable(gl.BLEND);

  let galaxy: GalaxyScene | undefined, star: { colour: readonly number[]; radius: number } | undefined;

  const draw = (s: number) => {
    const { width, height, x, y, scale } = frame, clock = performance.now() / 1000 % 3600;
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    const view = cosmosView(s, galaxy?.home), glow = glowAt(s);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const lights = (list: number[][]) => {
      gl.useProgram(body.made);
      gl.bindVertexArray(bodyLayout.array);
      gl.bindBuffer(gl.ARRAY_BUFFER, bodyLayout.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list.flat()), gl.DYNAMIC_DRAW);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(bodySize, width, height);
      gl.drawArrays(gl.POINTS, 0, list.length);
    };
    const light = (at: readonly number[], radius: number, kind: number, colour: readonly number[], share: number) => {
      const d = at.map((c, i) => c - view.look[i]), up = d[1] * 0.42 + d[2] * 0.907;
      return [
        x + (0.97 * d[0] + 0.242 * up) * scale * view.zoom, y + (-0.242 * d[0] + 0.97 * up) * scale * view.zoom,
        radius, kind, ...colour.map((c) => c * share), 0, 0, 0, 0, 0, 0,
      ];
    };

    if (glow.strength > 0.002) {
      gl.useProgram(fog.made);
      gl.bindVertexArray(noVertices);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(inFog.size, width, height);
      gl.uniform2f(inFog.focus, x, y);
      gl.uniform1f(inFog.scale, scale);
      gl.uniform1f(inFog.clock, clock);
      gl.uniform1f(inFog.strength, glow.strength);
      gl.uniform1f(inFog.radius, glow.radius);
      gl.uniform1f(inFog.mottled, ease(beginsAt('FirstLight'), beginsAt('FirstLight') + 2, s));
      gl.uniform3f(inFog.colour, ...glow.colour);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    const bright = ease(beginsAt('GalaxyForms') + 0.5, beginsAt('GalaxyEvolves') + 2, s) * (1 - ease(0.1, 0.5, view.near));
    if (galaxy && bright > 0) {
      lights([light([0, 0, 0], (galaxy.smooth ? 0.42 : 0.26) * scale * view.zoom ** 0.5, 2, [1, 0.8, 0.55], 0.42 * bright)]);
    }

    gl.useProgram(point.made);
    gl.bindVertexArray(pointLayout.array);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.uniform1f(inPoint.s, galaxy ? s : Math.min(s, beginsAt('GalaxyForms') - 0.2));
    gl.uniform1f(inPoint.clock, clock);
    gl.uniform1f(inPoint.scale, scale);
    gl.uniform1f(inPoint.zoom, view.zoom);
    gl.uniform1f(inPoint.space, spaceAt(s));
    gl.uniform1f(inPoint.pattern, galaxy ? patternAt(s, galaxy.home) : 0);
    gl.uniform1f(inPoint.smoothed, galaxy?.smooth ? 1 : 0);
    gl.uniform4f(inPoint.shape, ...(galaxy?.shape ?? [0, 1, 0, 1] as const));
    gl.uniform3f(inPoint.look, ...view.look);
    gl.uniform2f(inPoint.size, width, height);
    gl.uniform2f(inPoint.focus, x, y);
    gl.drawArrays(gl.POINTS, 0, count);
    if (!galaxy || !star || view.near <= 0) return;

    const home = homeAt(s, galaxy.home);
    gl.useProgram(near.made);
    gl.bindVertexArray(nearLayout.array);
    gl.uniform1f(inNear.scale, scale);
    gl.uniform1f(inNear.zoom, view.zoom);
    gl.uniform3f(inNear.look, ...view.look);
    gl.uniform3f(inNear.home, ...home);
    gl.uniform2f(inNear.size, width, height);
    gl.uniform2f(inNear.focus, x, y);
    gl.drawArrays(gl.POINTS, 0, NEIGHBOURS);

    // The cloud it is born in, then the star itself as the dust scene draws it.
    const born = ease(COSMOS_END - 1.6, COSMOS_END - 0.1, s);
    lights([
      light(home, scale * (0.02 + 0.3 * view.near ** 3), 2, [0.85, 0.42, 0.44], 0.32 * ease(0.05, 0.6, view.near) * (1 - 0.8 * born)),
      light(home, star.radius * scale * (0.25 + 0.75 * born), 1, star.colour, ease(0, 0.15, view.near) * (0.4 + 0.6 * born)),
    ]);
  };

  return {
    draw,
    place(cosmic: Cosmic) {
      galaxy = galaxyOf(cosmic.galaxy);
      star = { colour: colourOf(heatOf(cosmic.star)), radius: 0.028 * cosmic.star.radiusSolar ** 0.4 };
      gl.bindBuffer(gl.ARRAY_BUFFER, starBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, galaxy.stars);
    },
  };
}
