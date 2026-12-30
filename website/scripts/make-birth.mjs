// Films the birth of a world for the landing page and the README, from the Big Bang to its first supercontinent.
// Usage: node scripts/make-birth.mjs [--seed 11] [--only film|readme] [--frame <seconds> --to <file.png>]
// The viewer's own scenes draw every frame, on a clock that waits for them, so a slow computer drops none.
// Needs `npm install` here, the .NET 10 SDK, Google Chrome (or CHROME=/path/to/it) and ffmpeg.
// @ts-check
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { rolldown } from 'rolldown';
import sharp from 'sharp';
import { startLand } from '../../viewer/public/orogen/historia-start.js';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../..');
const { values } = parseArgs({
  options: { seed: { type: 'string', default: '11' }, only: { type: 'string' }, frame: { type: 'string' }, to: { type: 'string', default: 'frame.png' } },
});
const CHROME = process.env.CHROME ?? (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');

/** Seconds of film for each stage of the opening, then for each kind of stage of the world's own formation. */
const OPENING = [2.6, 1.7, 1.5, 1.6, 1.5, 1.7, 1.8, 2.2, 2.6, 3.4, 2.8];
/** @type {Record<string, number>} */
const WORLD = { GiantImpact: 2.6, MagmaOcean: 1.6, Supercontinent: 2.6 };
const USUAL = 1.5;
/** Where the reader can go, by the stage each begins with: a number in the opening, or a stage of the world. */
const CHAPTERS = /** @type {const} */ ([
  [0, 'The Big Bang'], [1, 'The first three minutes'], [7, 'The first stars'], [8, 'A galaxy'], [10, 'A star'],
  ['Disk', 'Dust and planets'], ['GiantImpact', 'The last collision'], ['FirstRain', 'Rain and sea'], ['Continents', 'Land and life'],
]);

const birth = JSON.parse(execFileSync('dotnet', ['run', '-c', 'Release', '--project', 'src/HistoryEngine.Cli', '--', '--seed', values.seed, '--birth'],
  { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }));
const formation = birth.formation.filter((/** @type {{ kind: string }} */ { kind }) => kind !== 'ComplexLife');
const lasts = [...OPENING, ...formation.map((/** @type {{ kind: string }} */ { kind }) => WORLD[kind] ?? USUAL)];
const beginsAt = lasts.map((_, i) => lasts.slice(0, i).reduce((a, b) => a + b, 0)), seconds = lasts.reduce((a, b) => a + b, 0);
const chapters = CHAPTERS.map(([stage, name]) => {
  const at = typeof stage === 'number' ? stage : OPENING.length + formation.findIndex((/** @type {{ kind: string }} */ { kind }) => kind === stage);
  return { at: Number(beginsAt[at].toFixed(2)), name };
});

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
async function show({ width, height, fps, lasts, opening, words, system, cosmic, land, only }) {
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
  for (let stage = 0; stage < lasts.length; stage++) {
    const frames = Math.round((at + lasts[stage]) * fps) - Math.round(at * fps), step = 4500 / frames, parts = Math.ceil(step / 90);
    const steps = Array(parts).fill(step / parts);
    // Its last stage is not sent twice, which would begin it again.
    if (stage < opening) cosmos.postMessage({ type: 'stage', stage });
    dust.postMessage({ type: 'stage', stage: stage - opening });
    for (let i = 0; i < frames; i++, count++) {
      const early = stage <= opening, late = stage >= opening - 1;
      const [first, second] = await Promise.all([late && next(dust, steps), early && next(cosmos, steps)]);
      if (only !== undefined && count !== only) continue;
      paint.globalAlpha = 1;
      paint.fillStyle = '#0d0e11';
      paint.fillRect(0, 0, width, height);
      if (first && stage >= opening) paint.drawImage(first, 0, 0);
      // As the viewer does, the universe fades from around the star the dust already shows.
      paint.globalAlpha = stage < opening ? 1 : Math.max(0, 1 - (i * step) / 1200) ** 1.5;
      if (second) paint.drawImage(second, 0, 0);
      if (words) {
        const now = count / fps, on = words.findLastIndex((/** @type {{ at: number }} */ word) => word.at <= now + 1e-6);
        paint.globalAlpha = Math.min(1, (now - words[on].at) / 0.35 + 0.15);
        paint.font = `600 ${height * 0.058}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
        paint.textAlign = 'center';
        paint.shadowColor = '#000';
        paint.shadowBlur = height * 0.03;
        paint.fillStyle = '#f2f7fa';
        paint.fillText(words[on].name, width / 2, height * 0.93);
        paint.shadowBlur = 0;
      }
      await fetch('/frame', { method: 'POST', body: await page.convertToBlob({ type: 'image/png' }) });
      if (only !== undefined) return;
    }
    at += lasts[stage];
  }
}

const files = {
  '/cosmosWorker.js': await worker('cosmosWorker.ts'),
  '/dustWorker.js': await worker('dustWorker.ts'),
};
const land = startLand({ seed: Number(values.seed), continentPercent: 30, simCells: 40000, terrainCells: 160000 });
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
  const given = JSON.stringify({ ...size, lasts, opening: OPENING.length, system, cosmic: { galaxy: birth.galaxy, star: birth.star }, land: { ...land, level: [...land.level] } });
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
    res.end(req.method === 'POST' ? '' : url === '/film.json' ? given : files[/** @type {keyof typeof files} */ (url)] ?? html);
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
const media = path.join(here, '../public/world');
if (values.frame !== undefined) {
  await film({ width: 1280, height: 720, fps: 30, words: chapters, only: Math.round(Number(values.frame) * 30) }, (png) => writeFileSync(values.to, png));
} else {
  const h264 = path.join(media, 'birth.mp4');
  if (values.only !== 'readme') {
    await encode({ width: 1280, height: 720, fps: 30 }, [...HD, '-c:v', 'libx264', '-preset', 'slow', '-crf', '33', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-g', '60', h264]);
    // The galaxy, whole, stands in until the film has loaded.
    const still = execFileSync('ffmpeg', ['-loglevel', 'error', '-ss', String(beginsAt[10] - 0.1), '-i', h264, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-'], { maxBuffer: 2 ** 26 });
    await sharp(still).webp({ quality: 80 }).toFile(path.join(media, 'birth.webp'));
    writeFileSync(path.join(here, '../src/data/birth.json'), JSON.stringify({ seed: Number(values.seed), name: birth.name, kind: birth.kind, seconds: Number(seconds.toFixed(2)), chapters }, null, 2) + '\n');
  }
  // GitHub shows no video kept in a repository, only pictures that move.
  if (values.only !== 'film') {
    const fps = 10, /** @type {Buffer[]} */ frames = [];
    await film({ width: 640, height: 360, fps, words: chapters }, (png) => frames.push(png));
    await sharp(frames, { join: { animated: true } }).webp({ quality: 75, effort: 3, loop: 0, delay: frames.map(() => 1000 / fps) })
      .toFile(path.join(root, 'docs/screenshots/birth.webp'));
  }
}
