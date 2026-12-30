// The planet of the first screen, which turns by hand and sways by itself.
// Provinces come as a picture of numbers. The year only rewrites a strip of 256 colours, so moving through time costs nothing.

import { ball as ballOf, drawTowns, ownersIn } from './ball.ts';
import { VIEW } from './realms.ts';

export interface GlobeData {
  end: number;
  changes: number[][];
  towns: (string | number)[][];
  chronicle: (string | number)[][];
}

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

  const planet = ballOf(gl, provinces);
  planet.land(land);

  let { lon, lat } = VIEW, year = 1, waiting = 0, across = 0;

  const paint = () => {
    waiting = 0;
    if (!across) return;
    planet.paint(ball.width, { lon, lat });
    pen.setTransform(names.width / across, 0, 0, names.height / across, 0, 0);
    drawTowns(pen, across, data.towns, year, { lon, lat });
  };
  const ask = () => { waiting ||= requestAnimationFrame(paint); };

  const show = (next: number) => {
    year = next;
    planet.owners(ownersIn(data.changes, year));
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
