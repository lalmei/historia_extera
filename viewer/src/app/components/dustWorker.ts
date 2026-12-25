import { ease, follow, grainsOf, layOut, moonAngleAt, viewAt, MOON_RADIUS, STAGE_SECONDS, STRIDE, type DustSystem } from './dustScene.ts';
import { BODY, BODY_INK, DEBRIS, GRAIN, GRAIN_INK } from './dustShaders.ts';
import {
  backAt, debrisOf, driftAt, grownAt, impactorAt, meltAt, orbitedAt, placeMoons, widthOf, CONTACT, DEBRIS_STRIDE, HIT,
} from './impactScene.ts';
import { colourOf, heatOf, starSize, wanderersAt } from './skyScene.ts';
import { fallAt, groundFromSeen, hitsOf, joinedAt, landAt, landsOf, LANDS, POLE, spinAt, surfaceAt, surfaceTimes, type StartLand } from './surfaceScene.ts';
import { GROUND, GROUND_INK } from './surfaceShaders.ts';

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
  | { type: 'land'; land: StartLand }
  | { type: 'stage'; stage: number };

const scope = self as unknown as {
  onmessage: (event: MessageEvent<DustMessage>) => void;
  postMessage(message: 'drawn' | 'failed'): void;
  close(): void;
};

let frame: DustFrame;
let stage = 0, heard = 0, last = 0;
let draw: ((s: number) => void) | undefined;
/** The land arrives a few seconds in, usually long before it is told of. */
let start: StartLand | undefined, landed = 0;
let still = false;

scope.onmessage = ({ data }) => {
  if (data.type === 'frame') frame = data.frame;
  if (data.type === 'land') {
    start = data.land;
    landed = performance.now();
  }
  if (data.type === 'stage') {
    stage = data.stage;
    heard = performance.now();
  }
  if (data.type === 'start') {
    ({ frame, still } = data);
    last = data.system.stages.length - 1;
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
  let s = 0, before = performance.now();
  const step = () => {
    requestAnimationFrame(step);
    // A fast screen gets every other frame. The plates want the graphics chip too.
    if (s && performance.now() - before < 15) return;
    const now = performance.now(), dt = Math.min(0.1, (now - before) / 1000);
    before = now;
    // The page may turn the words late.
    // The last stage goes on turning until the plates are ready.
    const told = stage * STAGE_SECONDS + Math.min(stage < last ? STAGE_SECONDS : Infinity, (now - heard) / 1000);
    s = follow(s, told, dt);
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
    ['s', 'zoom', 'scale', 'front', 'grown', 'moonAngle', 'rest', 'size', 'focus', 'look', 'body'].map((name) => [name, dust.at(name)]),
  );
  const bodySize = body.at('size');
  const grainLayout = layout([4, 4, 4, 4, 4]);
  gl.bufferData(gl.ARRAY_BUFFER, grains, gl.STATIC_DRAW);
  const bodyLayout = layout([4, 3, 2, 4]);
  const starts = system.impact.stage * STAGE_SECONDS, homeMoons = placeMoons(system);
  const pieces = debrisOf(system, homeMoons), hitter = widthOf(system.impact.massEarth, system.impact.worldMassEarth);
  const debris = program(DEBRIS, GRAIN_INK), debrisLayout = layout([4, 4, 4, 4]);
  gl.bufferData(gl.ARRAY_BUFFER, pieces, gl.STATIC_DRAW);
  const inDebris = Object.fromEntries(['t', 'unit', 'front', 'size', 'focus'].map((name) => [name, debris.at(name)]));
  /** From the plane the moons keep to, to the screen, and how far towards us. */
  const seen = (px: number, py: number, up = 0) => {
    const y = py * 0.42 - up * 0.9;
    return [0.97 * px + 0.242 * y, -0.242 * px + 0.97 * y, 0.907 * py] as const;
  };
  const struck = seen(Math.cos(CONTACT), Math.sin(CONTACT));
  const times = surfaceTimes(system), hits = hitsOf(system, times);
  const surface = program(GROUND, GROUND_INK), noVertices = gl.createVertexArray();
  const inSurface = Object.fromEntries(
    ['size', 'place', 't', 'across', 'sun', 'sunlight', 'pole', 'ground', 'melt', 'water', 'rift', 'start', 'chart', 'lands', 'homes', 'joined', 'hits', 'ages'].map((name) => [name, surface.at(name)]),
  );
  const sunColour = colourOf(heatOf(system.star));
  const hitPlaces = new Float32Array(hits.flatMap((hit) => [...hit.ground, hit.size]));
  gl.enable(gl.BLEND);

  let placed: ReturnType<typeof landsOf> | undefined;
  const chart = gl.createTexture();
  const placeLand = (land: StartLand) => {
    placed = landsOf(system, times, land);
    gl.bindTexture(gl.TEXTURE_2D, chart);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, land.width, land.height, 0, gl.RED, gl.UNSIGNED_BYTE, land.level);
    for (const [name, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    gl.useProgram(surface.made);
    gl.uniform1i(inSurface.start, 0);
    gl.uniformMatrix3fv(inSurface.chart, true, placed.axes.flat());
    gl.uniform3fv(inSurface.homes, placed.lands.flatMap((piece) => piece.to));
  };
  const noLand = new Float32Array(4 * LANDS);

  return (s: number) => {
    if (start && !placed) placeLand(start);
    const { width, height, x, y, radius, scale } = frame;
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    const view = viewAt(s, planets[0], system.moon), arrived = view.zoom;
    const t = s - starts;
    // Room for the furthest moon on a narrow screen.
    const fits = homeMoons.length ? Math.min(0.8, (0.46 * width) / (3.4 * radius)) : 1;
    const pull = 1 + (fits - 1) * backAt(t);
    view.zoom *= pull;
    const project = (px: number, py: number) => {
      const dx = px - view.x, dy = (py - view.y) * 0.42;
      return [x + (0.97 * dx + 0.242 * dy) * scale * view.zoom, y + (-0.242 * dx + 0.97 * dy) * scale * view.zoom];
    };
    const place = (p: { radius: number; angle: number; turn: number }) =>
      [p.radius * Math.cos(p.angle + p.turn * s), p.radius * Math.sin(p.angle + p.turn * s)] as const;

    const star = project(0, 0), bodies: { data: number[]; depth: number; back?: boolean; world?: boolean }[] = [];
    // The light settles where the star is then shown, or the world's year would swing it round.
    const formed = s - times.magma, settled = ease(0, 4, formed);
    const skyStar = [Math.max(0.09 * width, x - 3.3 * radius), Math.max(0.07 * height, y - 1.3 * radius)];
    const skyAway = Math.hypot(skyStar[0] - x, skyStar[1] - y);
    const sunFrom = (sx: number, sy: number) => {
      const away = Math.hypot(star[0] - sx, star[1] - sy) || 1;
      return [
        ((star[0] - sx) / away) * (1 - settled) + ((skyStar[0] - x) / skyAway) * settled,
        ((star[1] - sy) / away) * (1 - settled) + ((skyStar[1] - y) / skyAway) * settled,
      ];
    };
    const addAt = (sx: number, sy: number, depth: number, r: number, colour: number[], melt = 0) => {
      if (r < 0.4) return;
      bodies.push({ depth, data: [sx, sy, r, 0, ...colour, ...sunFrom(sx, sy), ...struck, melt] });
    };
    const add = (px: number, py: number, r: number, colour: number[], melt = 0) => {
      const [sx, sy] = project(px, py);
      addAt(sx, sy, py, r, colour, melt);
    };
    // A world is a dot across the system and fills its place in the middle once the camera arrives.
    const close = ease(1, 13, arrived), dot = 0.006 * scale;
    planets.slice(1).forEach((p) => {
      const giant = p.massEarth > 10;
      add(...place(p), (1 - settled) * view.planet * dot * (giant ? 1.7 : 1) * view.zoom ** 0.5, giant ? [0.86, 0.72, 0.52] : [0.66, 0.55, 0.47]);
    });
    const [hx, hy] = place(planets[0]);
    const homeRadius = pull * view.planet * (dot + (radius - dot) * close) * (system.moon ? Math.max(1, arrived / 13) * 0.9 : 1);
    add(hx, hy, homeRadius, system.moon ? [0.91, 0.76, 0.54] : [0.72, 0.57, 0.48], system.moon ? 0 : meltAt(t));
    if (!system.moon && bodies.length) bodies[bodies.length - 1].world = true;
    const giant = system.moon ? bodies[bodies.length - 1] : undefined;
    const moonAngle = moonAngleAt(s);
    const mx = hx + MOON_RADIUS * Math.cos(moonAngle), my = hy + MOON_RADIUS * Math.sin(moonAngle);
    // What a moon still lacks, the collision brings.
    const moonRadius = view.moon * radius * (0.8 + 0.2 * ease(HIT, HIT + 2, t));
    if (system.moon) {
      const before = bodies.length;
      add(mx, my, moonRadius, [0.74, 0.58, 0.48], meltAt(t));
      if (bodies.length > before) bodies[before].world = true;
    }
    if (giant) giant.back = my >= hy;

    const unit = system.moon ? moonRadius : homeRadius, depth = system.moon ? my : hy;
    const local = (px: number, py: number, up: number, size: number, colour: number[]) => {
      const [dx, dy] = seen(px, py, up);
      addAt(x + dx * unit, y + dy * unit, depth + py * 1e-4, size * unit, colour);
    };
    const lights: number[][] = [];
    if (t > 0) {
      const body = impactorAt(t, hitter);
      local(body.x, body.y, body.up, body.size, [0.62, 0.5, 0.44]);
      const grown = grownAt(t);
      for (const moon of homeMoons) {
        const angle = moon.angle + moon.turn * orbitedAt(t), out = moon.radius * driftAt(t);
        local(out * Math.cos(angle), out * Math.sin(angle), 0, moon.size * grown, [0.78, 0.7, 0.62]);
      }
      const flash = t < HIT ? ease(HIT - 0.08, HIT, t) : Math.exp(-(t - HIT) / 0.45);
      if (flash > 0.01) {
        const bright = [1, 0.8, 0.5].map((c) => c * flash);
        lights.push([x + struck[0] * unit, y + struck[1] * unit, unit * (0.5 + 1.6 * ease(0, 0.5, t - HIT + 0.08)), 2, ...bright, 0, 0, 0, 0, 0, 0]);
      }
    }
    for (const hit of hits) {
      const rock = fallAt(hit, s);
      if (!rock) continue;
      const hot = ease(0.45, 0.05, hit.time - s);
      lights.push([
        x + rock[0] * unit, y + rock[1] * unit, unit * hit.size * (0.25 + 0.5 * hot), 2,
        0.75 + 0.25 * hot, 0.5 + 0.3 * hot, 0.32 + 0.2 * hot, 0, 0, 0, 0, 0, 0,
      ]);
    }
    bodies.sort((a, b) => a.depth - b.depth);

    const drawGrains = (front: number) => {
      if (t > 1.6) return;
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
      gl.uniform1f(at.moonAngle, moonAngle);
      gl.uniform1f(at.rest, 1 - ease(-0.4, 1.6, t));
      gl.drawArrays(gl.POINTS, 0, count);
    };
    const drawDebris = (front: number) => {
      if (t < HIT || t > 9) return;
      gl.useProgram(debris.made);
      gl.bindVertexArray(debrisLayout.array);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.uniform1f(inDebris.t, t);
      gl.uniform1f(inDebris.unit, unit);
      gl.uniform1f(inDebris.front, front);
      gl.uniform2f(inDebris.size, width, height);
      gl.uniform2f(inDebris.focus, x, y);
      gl.drawArrays(gl.POINTS, 0, pieces.length / DEBRIS_STRIDE);
    };
    const drawBodies = (list: number[][]) => {
      if (!list.length) return;
      gl.useProgram(body.made);
      gl.bindVertexArray(bodyLayout.array);
      gl.bindBuffer(gl.ARRAY_BUFFER, bodyLayout.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list.flat()), gl.DYNAMIC_DRAW);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(bodySize, width, height);
      gl.drawArrays(gl.POINTS, 0, list.length);
    };

    const drawSurface = () => {
      const now = surfaceAt(s, times), [sunX, sunY] = sunFrom(x, y), sunZ = 0.55 + 0.2 * settled;
      const long = Math.hypot(sunX, sunY, sunZ);
      gl.useProgram(surface.made);
      gl.bindVertexArray(noVertices);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(inSurface.size, width, height);
      gl.uniform3f(inSurface.place, x, y, unit);
      gl.uniform1f(inSurface.t, formed);
      gl.uniform1f(inSurface.across, unit);
      gl.uniform3f(inSurface.sun, sunX / long, sunY / long, sunZ / long);
      gl.uniform3f(inSurface.sunlight, ...sunColour);
      gl.uniform3f(inSurface.pole, ...POLE);
      gl.uniformMatrix3fv(inSurface.ground, false, groundFromSeen(spinAt(s, times)));
      gl.uniform4f(inSurface.melt, now.crust, now.heat, now.steam, now.rain);
      gl.uniform4f(inSurface.water, now.sea, now.life, now.rust, now.blue);
      gl.uniform1f(inSurface.rift, now.rift);
      // Late land rises from the sea too, and does not appear at once.
      const late = still ? 1 : ease(0, 1500, performance.now() - landed);
      gl.uniform4fv(inSurface.lands, placed?.lands.flatMap((land) => {
        const [lx, ly, lz, risen] = landAt(land, s, times);
        return [lx, ly, lz, risen * late];
      }) ?? noLand);
      gl.uniform1f(inSurface.joined, joinedAt(s, times));
      gl.uniform4fv(inSurface.hits, hitPlaces);
      gl.uniform1fv(inSurface.ages, hits.map((hit) => s - hit.time));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    drawGrains(0);
    const risen = ease(1, 4.5, formed);
    if (risen > 0) {
      const light = (sx: number, sy: number, r: number, glow: number, colour: readonly number[]) =>
        [sx, sy, r, glow, ...colour.map((c) => c * risen), 0, 0, 0, 0, 0, 0];
      const across = starSize(system, height);
      drawBodies([
        light(skyStar[0], skyStar[1], 0.05 * height, 2, sunColour.map((c) => 0.45 * c)),
        light(skyStar[0], skyStar[1], across, 1, sunColour),
        // Strung out along the plane of the system. Their angles from the star are squeezed to fit.
        ...wanderersAt(s, system, planets).map(({ apart, bright, massEarth }) => {
          const along = apart / Math.PI, end = 0.95 * width;
          const colour = massEarth > 50 ? [1, 0.86, 0.66] : massEarth > 10 ? [0.66, 0.84, 1] : [0.94, 0.82, 0.72];
          return light(
            skyStar[0] + (end - skyStar[0]) * along, skyStar[1] - 0.04 * height * along,
            (0.0014 + 0.0032 * bright) * height, 1, colour.map((c, i) => c * sunColour[i] * (0.55 + 0.45 * bright)),
          );
        }),
      ]);
    }
    drawBodies([
      [...star, 0.028 * scale * system.star.radiusSolar ** 0.4 * view.zoom ** 0.45, 1, ...sunColour, 0, 0, 0, 0, 0, 0],
      ...bodies.filter((b) => b.back).map((b) => b.data),
    ]);
    drawDebris(0);
    const shown = bodies.filter((b) => !b.back), world = shown.findIndex((b) => b.world);
    if (formed < 0 || world < 0) drawBodies(shown.map((b) => b.data));
    else {
      drawBodies(shown.slice(0, world).map((b) => b.data));
      drawSurface();
      drawBodies(shown.slice(world + 1).map((b) => b.data));
    }
    drawGrains(1);
    drawDebris(1);
    drawBodies(lights);
  };
}
