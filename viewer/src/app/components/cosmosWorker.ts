import { COSMIC_STAGES } from '../cosmicStages.ts';
import type { Cosmic } from '../cosmos.ts';
import {
  beginsAt, cosmosView, galaxyOf, glowAt, homeAt, onScreen, patternAt, pointsOf, stretchAt, COSMOS_END, POINT_STRIDE, type GalaxyScene,
} from './cosmosScene.ts';
import { FOG, FOG_INK, HAZE_INK, NEIGHBOUR, POINT } from './cosmosShaders.ts';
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
      playing = play(made.draw, COSMIC_STAGES.length - 1, data.still, data.pace);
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
  const fog = program(FOG, FOG_INK), haze = program(FOG, HAZE_INK), point = program(POINT, GRAIN_INK), near = program(NEIGHBOUR, GRAIN_INK), body = program(BODY, BODY_INK);
  const inFog = uniforms(fog, ['size', 'focus', 'scale', 'clock', 'strength', 'radius', 'stretch', 'mottled', 'colour']);
  const inHaze = uniforms(haze, ['size', 'focus', 'scale', 'zoom', 'pattern', 'strength', 'settled', 'shape', 'body', 'look']);
  const inPoint = uniforms(point, ['s', 'clock', 'scale', 'zoom', 'stretch', 'pattern', 'smoothed', 'shape', 'look', 'size', 'focus']);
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
      const [right, down] = onScreen(at.map((c, i) => c - view.look[i]));
      return [
        x + right * scale * view.zoom, y + down * scale * view.zoom,
        radius, kind, ...colour.map((c) => c * share), 0, 0, 0, 0, 0, 0,
      ];
    };

    const spread = (at: readonly [number, number], strength: number, radius: number, mottled: number, colour: readonly [number, number, number]) => {
      gl.useProgram(fog.made);
      gl.bindVertexArray(noVertices);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(inFog.size, width, height);
      gl.uniform2f(inFog.focus, ...at);
      gl.uniform1f(inFog.scale, scale);
      gl.uniform1f(inFog.clock, clock);
      gl.uniform1f(inFog.strength, strength);
      gl.uniform1f(inFog.radius, radius);
      gl.uniform1f(inFog.stretch, stretchAt(s));
      gl.uniform1f(inFog.mottled, mottled);
      gl.uniform3f(inFog.colour, ...colour);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    if (glow.strength > 0.002) {
      spread([x, y], glow.strength, 2.3, ease(beginsAt('FirstLight') - 0.3, beginsAt('FirstLight') + 1.4, s), glow.colour);
    }
    const bright = ease(beginsAt('GalaxyForms') + 0.8, beginsAt('GalaxyEvolves') + 1.5, s) * (1 - ease(0.15, 0.55, view.near));
    if (galaxy && bright > 0) {
      gl.useProgram(haze.made);
      gl.bindVertexArray(noVertices);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(inHaze.size, width, height);
      gl.uniform2f(inHaze.focus, x, y);
      gl.uniform1f(inHaze.scale, scale);
      gl.uniform1f(inHaze.zoom, view.zoom);
      gl.uniform1f(inHaze.pattern, patternAt(s, galaxy.home));
      gl.uniform1f(inHaze.strength, bright);
      gl.uniform1f(inHaze.settled, ease(beginsAt('GalaxyForms') + 2.5, beginsAt('GalaxyEvolves') + 3.2, s));
      gl.uniform4f(inHaze.shape, ...galaxy.shape);
      gl.uniform4f(inHaze.body, ...galaxy.body);
      gl.uniform3f(inHaze.look, ...view.look);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.useProgram(point.made);
    gl.bindVertexArray(pointLayout.array);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.uniform1f(inPoint.s, galaxy ? s : Math.min(s, beginsAt('GalaxyForms') - 0.2));
    gl.uniform1f(inPoint.clock, clock);
    gl.uniform1f(inPoint.scale, scale);
    gl.uniform1f(inPoint.zoom, view.zoom);
    gl.uniform1f(inPoint.stretch, stretchAt(s));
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

    // The cloud it is born in, which falls together, then the star itself as the dust scene draws it.
    const born = ease(COSMOS_END - 1.6, COSMOS_END - 0.1, s), [right, down] = onScreen(home.map((c, i) => c - view.look[i]));
    const falls = ease(COSMOS_END - 2.2, COSMOS_END - 0.3, s);
    spread(
      [x + right * scale * view.zoom, y + down * scale * view.zoom],
      0.6 * ease(0.05, 0.6, view.near) * (1 - 0.95 * born), (0.02 + 0.75 * view.near ** 3) * (1 - 0.72 * falls), 0, [0.85, 0.42, 0.44],
    );
    lights([light(home, star.radius * scale * (0.25 + 0.75 * born), 1, star.colour, ease(0, 0.15, view.near) * (0.4 + 0.6 * born))]);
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
