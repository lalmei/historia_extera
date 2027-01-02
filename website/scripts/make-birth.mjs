// Films how the planet at the top of the landing page came to be, from the Big Bang to its realms, for the page and the README.
// Usage: node scripts/make-birth.mjs [--only film|readme] [--frame <seconds> --to <file.png>] [--work ../build/website-world]
// The viewer's own scenes draw its birth, its plates are simulated again, and the page's globe draws its realms. All of it runs on a clock
// that waits for each frame, so a slow computer drops none. Run make-world.mjs first if the planet is to change.
// Needs `npm install` here, the .NET 10 SDK, Google Chrome (or CHROME=/path/to/it) and ffmpeg.
// @ts-check
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { rolldown } from 'rolldown';
import sharp from 'sharp';
import { startLand } from '../../viewer/public/orogen/historia-start.js';
import { VIEW } from '../src/lib/realms.ts';
import { EVERY_MYR, PLATE_MYR, platePictures } from './plates.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../..');
const { values } = parseArgs({
  options: { work: { type: 'string', default: path.join(root, 'build/website-world') }, only: { type: 'string' }, frame: { type: 'string' }, to: { type: 'string', default: 'frame.png' } },
});
const CHROME = process.env.CHROME ?? (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');

const media = path.join(here, '../public/world');
const planet = JSON.parse(readFileSync(path.join(here, '../src/data/world.json'), 'utf8')), seed = Number(planet.seed);

/** Seconds of film for each stage of the opening, then for each kind of stage of the world's own formation. */
const OPENING = [2.6, 2.2, 1.5, 1.6, 1.5, 2, 2.5, 2.2, 2.6, 2.2, 2.8];
/** @type {Record<string, number>} */
const WORLD = { GiantImpact: 2.6, MagmaOcean: 1.6, Supercontinent: 2.6 };
const USUAL = 1.5;
/** Then the plates, a picture for each frame, and the realms. */
const PLATES = PLATE_MYR / EVERY_MYR / 30, REALMS = 10;
/** Where the reader can go, by the stage each begins with: a number in the opening, or a stage of the world. */
const CHAPTERS = /** @type {const} */ ([
  [0, 'The Big Bang'], [1, 'The first three minutes'], [7, 'The first stars'], [8, 'A galaxy'], [10, 'A star'],
  ['Disk', 'Dust and planets'], ['GiantImpact', 'The last collision'], ['FirstRain', 'Rain and sea'], ['Continents', 'Land and life'],
]);

const birth = JSON.parse(execFileSync('dotnet', ['run', '-c', 'Release', '--project', 'src/HistoryEngine.Cli', '--', '--seed', String(seed), '--birth'],
  { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }));
const formation = birth.formation.filter((/** @type {{ kind: string }} */ { kind }) => kind !== 'ComplexLife');
const lasts = [...OPENING, ...formation.map((/** @type {{ kind: string }} */ { kind }) => WORLD[kind] ?? USUAL)];
const beginsAt = lasts.map((_, i) => lasts.slice(0, i).reduce((a, b) => a + b, 0)), born = lasts.reduce((a, b) => a + b, 0);
const seconds = born + PLATES + REALMS;
/** @type {{ at: number, name: string, count?: { of: 'myr' | 'year', from: number, to: number } }[]} */
const chapters = [...CHAPTERS.map(([stage, name]) => {
  const at = typeof stage === 'number' ? stage : OPENING.length + formation.findIndex((/** @type {{ kind: string }} */ { kind }) => kind === stage);
  return { at: Number(beginsAt[at].toFixed(2)), name };
}),
{ at: Number(born.toFixed(2)), name: 'Plates move', count: { of: 'myr', from: PLATE_MYR, to: 0 } },
{ at: Number((born + PLATES).toFixed(2)), name: 'Realms rise', count: { of: 'year', from: 1, to: planet.end } }];

/** A scene's worker with a clock of ours. It hands back a picture each time it is told to go on. */
const CLOCK = `let now = 0, waiting = [], canvas;
self.performance.now = () => now;
self.requestAnimationFrame = (then) => waiting.push(then);`;
const TICK = `const scene = self.onmessage;
self.onmessage = (event) => {
  if (event.data.type === 'start') canvas = event.data.canvas;
  if (!event.data.steps) return scene(event);
  for (const step of event.data.steps) { now += step; const due = waiting; waiting = []; for (const then of due) then(); }
  const picture = canvas.transferToImageBitmap();
  self.postMessage({ picture }, [picture]);
};`;
/** @param {string} name */
async function worker(name) {
  const bundle = await rolldown({ input: path.join(root, 'viewer/src/app/components', name), logLevel: 'silent' });
  const { output } = await bundle.generate({ format: 'iife' });
  return `${CLOCK}\n${output[0].code}\n${TICK}`;
}

/** Runs in the page. @param {any} film */
async function show({ width, height, fps, lasts, opening, words, system, cosmic, land, only, plates, realms, pictures, planet, view }) {
  const page = new OffscreenCanvas(width, height), paint = /** @type {OffscreenCanvasRenderingContext2D} */ (page.getContext('2d'));
  const frame = { width, height, x: width / 2, y: height * 0.47, radius: height * 0.19, scale: Math.min(width * 0.48, height * 0.8) };
  /** @param {string} url @param {object} start */
  const open = (url, start) => {
    const made = new Worker(url), canvas = new OffscreenCanvas(width, height);
    made.postMessage({ type: 'start', canvas, frame, still: false, ...start }, [canvas]);
    return made;
  };
  /** @param {Worker} from @param {number[]} steps @returns {Promise<ImageBitmap>} */
  const next = (from, steps) => new Promise((done, fail) => {
    from.onerror = (event) => fail(new Error(event.message));
    from.onmessage = ({ data }) => data === 'failed' ? fail(new Error('a scene failed')) : data.picture && done(data.picture);
    from.postMessage({ steps });
  });
  const cosmos = open('/cosmosWorker.js', {}), dust = open('/dustWorker.js', { system });
  cosmos.postMessage({ type: 'galaxy', cosmic });
  dust.postMessage({ type: 'land', land: { ...land, level: Uint8Array.from(land.level) } });
  let at = 0, count = 0;
  /** Writes the chapter on the film if it is to have words, and hands it over. */
  const send = async () => {
    if (words) {
      const now = count / fps, on = words.findLastIndex((/** @type {{ at: number }} */ word) => word.at <= now + 1e-6), { name, at: began, count: counts } = words[on];
      const share = (now - began) / ((words[on + 1]?.at ?? at) - began), value = counts && counts.from + (counts.to - counts.from) * share;
      const told = !counts ? '' : counts.of === 'year' ? `: year ${Math.floor(value)}` : value < 5 ? ': today' : `: ${Math.ceil(value / 10) * 10} million years ago`;
      paint.globalAlpha = Math.min(1, (now - began) / 0.35 + 0.15);
      paint.font = `600 ${height * 0.058}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
      paint.textAlign = 'center';
      paint.shadowColor = '#000';
      paint.shadowBlur = height * 0.03;
      paint.fillStyle = '#f2f7fa';
      paint.fillText(name + told, width / 2, height * 0.95);
      paint.shadowBlur = 0;
    }
    paint.globalAlpha = 1;
    await fetch('/frame', { method: 'POST', body: await page.convertToBlob({ type: 'image/png' }) });
  };
  /** @type {ImageBitmap | undefined} */
  let last;
  for (let stage = 0; stage < lasts.length; stage++) {
    const frames = Math.round((at + lasts[stage]) * fps) - Math.round(at * fps), step = 4500 / frames, parts = Math.ceil(step / 90);
    const steps = Array(parts).fill(step / parts);
    // Its last stage is not sent twice, which would begin it again.
    if (stage < opening) cosmos.postMessage({ type: 'stage', stage });
    dust.postMessage({ type: 'stage', stage: stage - opening });
    for (let i = 0; i < frames; i++, count++) {
      const early = stage <= opening, late = stage >= opening - 1;
      const [first, second] = await Promise.all([late && next(dust, steps), early && next(cosmos, steps)]);
      if (first) { last?.close(); last = first; }
      if (only !== undefined && count !== only) continue;
      paint.globalAlpha = 1;
      paint.fillStyle = '#0d0e11';
      paint.fillRect(0, 0, width, height);
      if (first && stage >= opening) paint.drawImage(first, 0, 0);
      // As the viewer does, the universe fades from around the star the dust already shows.
      paint.globalAlpha = stage < opening ? 1 : Math.max(0, 1 - (i * step) / 1200) ** 1.5;
      if (second) paint.drawImage(second, 0, 0);
      await send();
      if (only !== undefined) return;
    }
    at += lasts[stage];
  }

  // The planet the dust left in the middle comes closer, as the page's own globe.
  const { ball, drawTowns, ownersIn, ROOM } = await import(/** @type {any} */ ('/ball.js'));
  const ease = (/** @type {number} */ from, /** @type {number} */ to, /** @type {number} */ x) => { const s = Math.min(1, Math.max(0, (x - from) / (to - from))); return s * s * (3 - 2 * s); };
  const picture = async (/** @type {string} */ url) => createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const large = height * 0.41, sheet = new OffscreenCanvas(Math.ceil(2 * ROOM * large), Math.ceil(2 * ROOM * large)), names = new OffscreenCanvas(sheet.width, sheet.width);
  const gl = sheet.getContext('webgl', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true }), pen = names.getContext('2d');
  const globe = ball(gl, await picture('/provinces.png')), ground = await picture('/land.webp'), began = at;
  globe.owners(ownersIn([], 0));
  at += plates + realms;
  for (; count < Math.round(at * fps); count++) {
    if (only !== undefined && count !== only) continue;
    const now = count / fps - began, moving = Math.min(1, now / plates), ruled = Math.max(0, now - plates);
    const year = 1 + (planet.end - 1) * ruled / realms, grown = ease(0, 1.6, now), side = 2 * ROOM * height * (0.19 + 0.22 * grown);
    const seen = { lon: view.lon - 1.5 * (1 - ease(0, 1, moving)) + 0.25 * Math.sin(ruled / 3), lat: view.lat };
    /** @type {[number, number, number, number]} */
    const place = [width / 2 - side / 2, height * 0.47 - side / 2, side, side];
    paint.globalAlpha = 1;
    paint.fillStyle = '#0d0e11';
    paint.fillRect(0, 0, width, height);
    if (last && now < 0.8) { paint.globalAlpha = 1 - ease(0, 0.8, now); paint.drawImage(last, 0, 0); }
    const old = await picture(`/plates/${Math.min(pictures - 1, Math.round(moving * (pictures - 1)))}`);
    globe.land(old);
    old.close();
    if (ruled > 0) globe.owners(ownersIn(planet.changes, year));
    globe.paint(sheet.width, seen);
    paint.globalAlpha = ease(0, 0.6, now);
    paint.drawImage(sheet, ...place);
    // The land as it was left, with its climates.
    const today = ease(-0.5, 0.7, now - plates);
    if (today > 0) {
      globe.land(ground);
      globe.paint(sheet.width, seen);
      paint.globalAlpha = today;
      paint.drawImage(sheet, ...place);
    }
    if (ruled > 0) {
      drawTowns(pen, names.width, planet.towns, year, seen);
      paint.globalAlpha = ease(0, 0.6, ruled);
      paint.drawImage(names, ...place);
    }
    await send();
    if (only !== undefined) return;
  }
}

const plain = async (/** @type {string} */ input) => (await (await rolldown({ input, logLevel: 'silent' })).generate({ format: 'esm' })).output[0].code;
const pictures = await platePictures(seed, path.join(values.work, `plates-${seed}`));
/** @type {Record<string, string | Buffer>} */
const files = {
  '/ball.js': await plain(path.join(here, '../src/lib/ball.ts')),
  '/land.webp': readFileSync(path.join(media, 'land.webp')),
  '/provinces.png': readFileSync(path.join(media, 'provinces.png')),
  '/cosmosWorker.js': await worker('cosmosWorker.ts'),
  '/dustWorker.js': await worker('dustWorker.ts'),
};
const land = startLand({ seed: seed, continentPercent: 30, simCells: 40000, terrainCells: 160000 });
const mass = (/** @type {string} */ kind) => formation.find((/** @type {{ kind: string }} */ f) => f.kind === kind)?.massEarth;
// What dustSystem() makes of a birth.
const moon = birth.kind === 'Moon', worldMassEarth = (moon ? mass('MoonCloud') : undefined) ?? birth.home.massEarth;
const system = {
  star: birth.star, home: birth.home, neighbours: birth.neighbours ?? [], moon, moons: birth.moons ?? [],
  stages: formation.map((/** @type {{ kind: string }} */ { kind }) => kind),
  impact: {
    stage: formation.findIndex((/** @type {{ kind: string }} */ { kind }) => kind === 'GiantImpact'),
    massEarth: mass('GiantImpact') ?? 0.1 * worldMassEarth, worldMassEarth,
  },
};

/** @param {{ width: number, height: number, fps: number, words?: typeof chapters, only?: number }} size @param {(png: Buffer) => unknown} take */
async function film(size, take) {
  const profile = mkdtempSync(path.join(tmpdir(), 'historia-film-'));
  const given = JSON.stringify({ ...size, lasts, opening: OPENING.length, system, cosmic: { galaxy: birth.galaxy, star: birth.star }, land: { ...land, level: [...land.level] },
    plates: PLATES, realms: REALMS, pictures: pictures.length, planet: { end: planet.end, changes: planet.changes, towns: planet.towns }, view: VIEW });
  const html = `<!doctype html><script type="module">
    try { await (${show})(await (await fetch('/film.json')).json()); await fetch('/done', { method: 'POST' }); }
    catch (cause) { await fetch('/done', { method: 'POST', body: String(cause.stack ?? cause) }); }
  </script>`;
  /** @type {(cause: string) => void} */
  let done = () => {};
  const finished = new Promise((resolve) => { done = resolve; });
  const server = createServer(async (req, res) => {
    const parts = [];
    for await (const part of req) parts.push(part);
    const body = Buffer.concat(parts), url = req.url ?? '/';
    if (url === '/frame') await take(body);
    if (url === '/done') done(body.toString());
    res.setHeader('content-type', url.endsWith('.js') ? 'text/javascript' : url.endsWith('.json') ? 'application/json' : 'text/html');
    res.end(req.method === 'POST' ? '' : url === '/film.json' ? given : url.startsWith('/plates/') ? readFileSync(pictures[Number(url.slice(8))]) : files[url] ?? html);
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  const chrome = spawn(CHROME, ['--headless=new', '--no-first-run', '--mute-audio', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  chrome.once('error', (cause) => done(String(cause)));
  chrome.once('exit', () => done('Chrome closed before the film was finished'));
  const cause = await finished;
  chrome.removeAllListeners('exit');
  if (chrome.exitCode === null && chrome.kill()) await once(chrome, 'exit');
  server.close();
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  if (cause) throw new Error(cause);
}

/** @param {Parameters<typeof film>[0]} size @param {string[]} options */
async function encode(size, options) {
  const ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(size.fps), '-i', '-', ...options], { stdio: ['pipe', 'inherit', 'inherit'] });
  const closed = once(ffmpeg, 'close');
  await film(size, async (png) => { if (!ffmpeg.stdin.write(png)) await once(ffmpeg.stdin, 'drain'); });
  ffmpeg.stdin.end();
  const [code] = await closed;
  if (code) throw new Error(`ffmpeg stopped with ${code}`);
}

/** The colours a browser expects of a film this size. Without them the dark of the page and of the film would differ. */
const HD = ['-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
if (values.frame !== undefined) {
  await film({ width: 1280, height: 720, fps: 30, words: chapters, only: Math.round(Number(values.frame) * 30) }, (png) => writeFileSync(values.to, png));
} else {
  const h264 = path.join(media, 'birth.mp4');
  if (values.only !== 'readme') {
    await encode({ width: 1280, height: 720, fps: 30 }, [...HD, '-c:v', 'libx264', '-preset', 'slow', '-crf', '33', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-g', '60', h264]);
    // The galaxy as it gathers stands in until the film plays.
    const still = execFileSync('ffmpeg', ['-loglevel', 'error', '-ss', String(beginsAt[8] + 2.2), '-i', h264, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-'], { maxBuffer: 2 ** 26 });
    await sharp(still).webp({ quality: 80 }).toFile(path.join(media, 'birth.webp'));
    writeFileSync(path.join(here, '../src/data/birth.json'), JSON.stringify({ seed: seed, name: birth.name, kind: birth.kind, seconds: Number(seconds.toFixed(2)), chapters }, null, 2) + '\n');
  }
  // GitHub shows no video kept in a repository, only pictures that move.
  if (values.only !== 'film') {
    const fps = 8, /** @type {Buffer[]} */ frames = [];
    await film({ width: 560, height: 315, fps, words: chapters }, (png) => frames.push(png));
    await sharp(frames, { join: { animated: true } }).webp({ quality: 75, effort: 3, loop: 0, delay: frames.map(() => 1000 / fps) })
      .toFile(path.join(root, 'docs/screenshots/birth.webp'));
  }
}
