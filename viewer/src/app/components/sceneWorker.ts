import { follow, STAGE_SECONDS } from './dustScene.ts';

/** What the scenes behind the story share. Each is drawn in a worker of its own. */

export interface SceneFrame {
  width: number;
  height: number;
  /** Where the world ends up, and the radius it ends with, in canvas pixels. */
  x: number;
  y: number;
  radius: number;
  scale: number;
}
export type SceneMessage<Start> =
  | ({ type: 'start'; canvas: OffscreenCanvas; frame: SceneFrame; still: boolean; pace?: number } & Start)
  | { type: 'frame'; frame: SceneFrame }
  | { type: 'stage'; stage: number };

export function openCanvas(canvas: OffscreenCanvas) {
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
  return { gl, program, layout };
}

/** Plays a scene alongside the words. The last stage goes on until something else takes over. `pace` is how fast its time runs against the reader's. */
export function play(draw: (s: number) => void, last: number, still: boolean, pace = 1) {
  let stage = 0, heard = performance.now(), s = 0, before = heard;
  const rest = () => draw((stage + 0.85) * STAGE_SECONDS);
  const step = () => {
    requestAnimationFrame(step);
    // A fast screen gets every other frame. The plates want the graphics chip too.
    if (s && performance.now() - before < 15) return;
    const now = performance.now(), dt = pace * Math.min(0.1, (now - before) / 1000);
    before = now;
    // The page may turn the words late.
    const told = stage * STAGE_SECONDS + Math.min(stage < last ? STAGE_SECONDS : Infinity, pace * (now - heard) / 1000);
    s = follow(s, told, dt);
    draw(s);
  };
  if (still) rest();
  else step();
  return {
    turn(to: number) {
      stage = to;
      heard = performance.now();
      if (still) rest();
    },
    /** Something other than the time has changed. */
    changed() { if (still) rest(); },
  };
}
