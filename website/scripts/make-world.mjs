// Makes the world the landing page shows: a planet, a history of it, and the few files the page needs from both.
// Usage: node scripts/make-world.mjs [--seed 7] [--years 1000] [--civs 9] [--work ../build/website-world] [--town <name>]
// The first run grows the planet, which takes several minutes. Later runs reuse what is in the work folder.
// Everything is drawn by the game's own code, so the page shows what the viewer would.
// @ts-check
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { deserialize } from 'node:v8';
import { gunzipSync } from 'node:zlib';
import sharp from 'sharp';
import { bordersOf } from '../../viewer/public/orogen/historia-borders.js';
import { groundOf } from '../../viewer/public/orogen/historia-ground.js';
import { squaresOf } from '../../viewer/src/app/borders.ts';
import { bendLine, paperText, paperTitle, plainParts, stateLine, keptLine } from '../../viewer/src/app/features/papers.ts';
import { translateIn } from '../../viewer/src/app/i18n/translations.ts';
import { landCover, riverStretches } from '../../viewer/src/app/mapDetail.ts';
import { narrateText } from '../../viewer/src/app/narrate.ts';
import { reliefOf } from '../../viewer/src/app/planetMap.ts';
import { buildWorld } from '../../viewer/src/app/store.ts';
import { buildGrid } from '../../viewer/src/app/territory.ts';
import { homesFor } from '../../viewer/src/app/town/houses.ts';
import { townLayout } from '../../viewer/src/app/town/layout.ts';
import { planFile } from '../../viewer/src/app/town/saveSvg.ts';
import { stateAt } from '../../viewer/src/app/town/state.ts';
import { REALMS, VIEW } from '../src/lib/realms.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const { values } = parseArgs({
  options: {
    seed: { type: 'string', default: '7' },
    years: { type: 'string', default: '1000' },
    civs: { type: 'string', default: '9' },
    work: { type: 'string', default: path.join(root, 'build/website-world') },
    town: { type: 'string' },
    letter: { type: 'string' },
    list: { type: 'boolean', default: false },
  },
});
const { seed, years, civs, work } = values;
const source = path.join(work, `${seed}.source`), history = path.join(work, `world-${seed}-${years}-${civs}.json.gz`);
mkdirSync(work, { recursive: true });

if (!existsSync(history) && !existsSync(source)) {
  console.log('Growing the planet');
  execFileSync('node', ['dev/grow-planet.mjs', seed, path.join(work, `${seed}.planet`), '--terrain', '1200000', '--source', source],
    { cwd: path.join(root, 'viewer'), stdio: 'inherit' });
}

if (!existsSync(history)) {
  // The same files viewer/dev/orogen-terrain.mjs writes for a planet grown in the browser.
  const { surface } = deserialize(readFileSync(source)), { width, height } = surface, land = path.join(work, `terrain-${seed}`);
  mkdirSync(land, { recursive: true });
  /** @param {string} name @param {ArrayLike<number>} plane @param {number} min @param {number} max */
  const layer = (name, plane, min, max) => {
    const head = Buffer.from(`P5\n${width} ${height}\n65535\n`), image = Buffer.alloc(head.length + 2 * width * height);
    head.copy(image);
    for (let i = 0; i < width * height; i++) {
      image.writeUInt16BE(Math.round(Math.min(1, Math.max(0, (plane[i] - min) / (max - min))) * 65535), head.length + 2 * i);
    }
    writeFileSync(path.join(land, `${name}.pgm`), image);
  };
  layer('height', surface.heightM, -12000, 12000);
  layer('temperature', surface.temperatureC, -80, 60);
  layer('rainfall', surface.rainfallMm, 0, 2000);
  layer('water', surface.lake, 0, 1);
  if (surface.ore) layer('ore', surface.ore, 0, 255);
  if (surface.rivers?.length) writeFileSync(path.join(land, 'rivers.json'), JSON.stringify({ lines: surface.rivers }));
  writeFileSync(path.join(land, 'terrain.json'), JSON.stringify({
    worldSize: 4096,
    height: { file: 'height.pgm', min: -12000, max: 12000, seaLevel: 0.5 },
    temperature: { file: 'temperature.pgm', min: -80, max: 60 },
    rainfall: { file: 'rainfall.pgm' },
    water: { file: 'water.pgm' },
    ...(surface.ore ? { ore: { file: 'ore.pgm' } } : {}),
    ...(surface.rivers?.length ? { rivers: 'rivers.json' } : {}),
    eastWestPeriodic: true,
  }));
  execFileSync('dotnet', ['run', '-c', 'Release', '--project', 'src/HistoryEngine.Cli', '--', '--seed', seed, '--years', years, '--civs', civs,
    '--terrain', path.join(land, 'terrain.json'), '--raster', '512', '--with', 'customs,papers,legends,ruins,nature,travel',
    '--no-state', '--sample', '0', '--out', history], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
}

const world = buildWorld(JSON.parse(gunzipSync(readFileSync(history)).toString('utf8')));
const data = world.export, { nameOf } = world;
const { minX, minZ, width, height } = data.world;
const sexOf = (/** @type {string} */ id) => /** @type {any} */ (world.byId.get(id))?.sex;
/** What papers.ts asks names of. @type {import('../../viewer/src/app/features/papers.ts').PaperWorld} */
const names = { nameOf, sexOf };
const say = (/** @type {any} */ event) => narrateText(event, data.narration, nameOf, undefined, sexOf);
const living = data.settlements.filter((town) => !town.abandonedYear).sort((a, b) => b.population - a.population);
const papers = data.features?.papers?.all ?? [];
const letters = papers.filter((paper) => paper.kind === 'Letter');

if (values.list) {
  for (const town of living.slice(0, 20)) console.log(town.id, town.name, town.population, 'peak', town.peakPopulation, 'from', town.foundedYear, town.specialization);
  for (const paper of letters) {
    console.log(`\n${papers.indexOf(paper)} ${paperTitle('en', names, paper)} (${paper.year}) ${paper.damage ?? ''}`);
    for (const line of paperText('en', names, paper).lines) console.log('  ' + plainParts(line.parts, names));
    console.log('  >> ' + paper.eventIds.map((id) => say(data.events.find((event) => event.id === id))).join(' | ') + ' >> ' + plainParts(bendLine('en', names, paper), names));
  }
  process.exit(0);
}

// The ground from space, lit from the north-west as the flat map is.
const W = 2048, H = 1024, { resolution: n, biome } = world.raster;
const rivers = riverStretches(data.world.rivers, data.world);
const draw = groundOf({ ...reliefOf(world.raster), cover: landCover(n, n, (i) => biome[i]), rivers });
const ground = draw({ W, x0: 0, y0: 0, w: W, h: H, skin: true });
const picture = Buffer.alloc(3 * W * H);
// The sea is painted lighter than in the viewer, to stand out from the page, and without its ice, which is square near the poles.
const DEEP = [16, 52, 104], SHELF = [54, 128, 172];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = y * W + x, skin = ground.skin;
  if (!skin) throw new Error('the ground came without its colours');
  if (ground.sea[i]) {
    const shelf = Math.exp(ground.h[i] / 0.9);
    for (let c = 0; c < 3; c++) picture[3 * i + c] = DEEP[c] + (SHELF[c] - DEEP[c]) * shelf;
    continue;
  }
  let light = 1;
  if (!ground.wat[i]) {
    const east = ground.h[y * W + (x + 1) % W] - ground.h[y * W + (x + W - 1) % W];
    const south = ground.h[Math.min(H - 1, y + 1) * W + x] - ground.h[Math.max(0, y - 1) * W + x];
    light = 1.02 + 0.32 * Math.tanh(0.6 * (east + south));
  }
  for (let c = 0; c < 3; c++) picture[3 * i + c] = Math.min(255, skin[3 * i + c] * light);
}
await sharp(picture, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 82 }).toFile(path.join(here, '../public/world/land.webp'));

// Who holds what: a picture numbering the provinces, and the list of every change of hands.
const grid = buildGrid(data.world, data.regions), w = W / 2, h = H / 2;
const changes = data.events.filter((event) => ['RegionClaimed', 'RegionCeded', 'RegionReleased'].includes(event.kind));
const held = [...new Set(changes.map((event) => /** @type {string} */ (event.subject)))];
if (held.length > 255) throw new Error(`${held.length} provinces do not fit in one byte`);
const half = draw({ W: w, x0: 0, y0: 0, w, h });
const { province } = bordersOf({ w, h, km: half.h, sea: half.sea }, ground.sea, squaresOf(data.world, grid, new Set(held), data.settlements), rivers);
const numbers = Buffer.alloc(W * H), votes = new Float64Array(256);
const provinceNumber = [0, ...grid.cells.map((region) => region ? held.indexOf(region.id) + 1 : 0)];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  if (ground.sea[y * W + x]) continue;
  // The provinces are drawn half as fine as the ground, so what most of the places around say rounds their corners.
  votes.fill(0);
  let best = 0;
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    const one = provinceNumber[province[(Math.max(0, Math.min(H - 1, y + dy)) >> 1) * w + ((x + dx + W) % W >> 1)]];
    votes[one] += 10 - Math.hypot(dx, dy);
    if (votes[one] > votes[best]) best = one;
  }
  numbers[y * W + x] = best;
}
await sharp(numbers, { raw: { width: W, height: H, channels: 1 } }).png({ compressionLevel: 9 }).toFile(path.join(here, '../public/world/provinces.png'));

// The planet as a still picture, for a page without WebGL and for links shared elsewhere. The same sums as src/lib/globe.ts.
const STILL = 300, side = 1200, still = Buffer.alloc(4 * side * side), realmsInOrder = data.civilizations.map((realm) => realm.id);
/** @type {(number[] | null)[]} */
const holders = Array(256).fill(null);
for (const event of changes) {
  if (event.year > STILL) break;
  const realm = event.kind === 'RegionReleased' ? undefined : event.object;
  holders[held.indexOf(/** @type {string} */ (event.subject)) + 1] = realm ? REALMS[realmsInOrder.indexOf(realm) % REALMS.length].match(/[0-9a-f]{2}/g)?.map((hex) => parseInt(hex, 16)) ?? null : null;
}
const ease = (/** @type {number} */ from, /** @type {number} */ to, /** @type {number} */ x) => { const t = Math.min(1, Math.max(0, (x - from) / (to - from))); return t * t * (3 - 2 * t); };
const norm = Math.hypot(0.55, 0.5, 0.75), sun = [-0.55 / norm, 0.5 / norm, 0.75 / norm], air = [115, 189, 255], { lon, lat } = VIEW;
for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
  const px = ((i + 0.5) / side * 2 - 1) * 1.08, py = (1 - (j + 0.5) / side * 2) * 1.08, r = Math.hypot(px, py), to = 4 * (j * side + i);
  if (r > 1) {
    still.set([...air, 255 * Math.exp(-(r - 1) * 34) * 0.6 * ease(-0.9, 0.7, (px * sun[0] + py * sun[1]) / r) * ease(1.08, 1.03, r)], to);
    continue;
  }
  const pz = Math.sqrt(1 - r * r), qy = Math.cos(lat) * py + Math.sin(lat) * pz, qz = Math.cos(lat) * pz - Math.sin(lat) * py;
  const x = Math.floor((((Math.atan2(px, qz) + lon) / (2 * Math.PI)) % 1 + 1) % 1 * W), y = Math.min(H - 1, Math.floor((0.5 - Math.asin(Math.max(-1, Math.min(1, qy))) / Math.PI) * H));
  const at = y * W + x, mine = holders[numbers[at]];
  const beside = [y * W + (x + 1) % W, y * W + (x + W - 1) % W, Math.max(0, y - 1) * W + x, Math.min(H - 1, y + 1) * W + x];
  const edge = beside.filter((one) => holders[numbers[one]] !== mine && String(holders[numbers[one]]) !== String(mine)).length;
  const light = px * sun[0] + py * sun[1] + pz * sun[2], share = mine ? 0.44 + 0.46 * Math.min(1, edge * 0.5) : 0, rim = (1 - pz) ** 3 * 0.62 * ease(-0.3, 0.6, light);
  for (let c = 0; c < 3; c++) {
    const lit = (picture[3 * at + c] * (1 - share) + (mine?.[c] ?? 0) * share) * (0.2 + 1.05 * ease(-0.25, 0.95, light));
    still[to + c] = Math.min(255, lit + (air[c] - lit) * rim);
  }
  still[to + 3] = 255;
}
const ball = sharp(still, { raw: { width: side, height: side, channels: 4 } });
await ball.clone().webp({ quality: 82 }).toFile(path.join(here, '../public/world/planet.webp'));
await sharp({ create: { width: 1200, height: 630, channels: 3, background: '#0a2344' } })
  .composite([{ input: await ball.clone().extract({ left: 0, top: 250, width: 1200, height: 630 }).png().toBuffer() }])
  .jpeg({ quality: 86 }).toFile(path.join(here, '../public/world/card.jpg'));

// One line of the chronicle at a time: the gravest thing that happened in each few years.
/** @type {Record<string, number>} */
const WEIGHT = {
  CivilizationFell: 100, RevoltPrevailed: 40, SettlementSacked: 30, WarDeclared: 26, ReligionFounded: 28, ReligionSchism: 24,
  PlagueBegan: 22, WarEnded: 18, AllianceFormed: 20, HouseOfLettersFounded: 21, DisasterStruck: 12, CapitalMoved: 23, RoadPaved: 9, SettlementAbandoned: 14,
};
/** @type {Map<number, { year: number, weight: number, text: string }>} */
const chosen = new Map();
/** @type {Record<string, number>} */
const told = {};
for (const event of data.events) {
  const weight = WEIGHT[event.kind];
  if (!weight || event.year < 2) continue;
  const slot = Math.floor(event.year / 8), now = chosen.get(slot), worth = weight / (1 + 0.12 * (told[event.kind] ?? 0));
  if (now && now.weight >= worth) continue;
  const text = say(event);
  if (!text || text.length > 120) continue;
  chosen.set(slot, { year: event.year, weight: worth, text });
  told[event.kind] = (told[event.kind] ?? 0) + 1;
}

const realmIds = data.civilizations.map((realm) => realm.id);
const town = values.town ? data.settlements.find((one) => one.name === values.town) : living[0];
if (!town) throw new Error(`no town is called ${values.town}`);
const layout = townLayout(world, town), last = layout.facts.lastYear;
/** @type {{ file: string, year: number, people: string }[]} */
const plans = [];
for (const share of [0.08, 0.35, 1]) {
  const year = share === 1 ? last : Math.round(layout.facts.founded + share * (last - layout.facts.founded));
  const state = stateAt(layout, year), houses = homesFor(state.population);
  const people = translateIn('en', 'townPlan', 'inhabitants', { count: state.population.toLocaleString('en'), houses: houses.toLocaleString('en') });
  const svg = planFile(layout, state, 'painted', `${town.name}, ${year}`,
    { title: '', below: '', name: (word) => translateIn('en', 'townPlan', word) }, 'en');
  const file = `town-${plans.length + 1}.webp`;
  await sharp(Buffer.from(svg), { limitInputPixels: false }).resize(1400, 1400).webp({ quality: 80 }).toFile(path.join(here, '../public/world', file));
  plans.push({ file, year, people });
}

const paper = values.letter ? papers[Number(values.letter)] : papers.find((one) => one.case === 'Letter.After') ?? letters[0];
const text = paper && paperText('en', names, paper);
const plain = (/** @type {any[]} */ parts) => plainParts(parts, names);

writeFileSync(path.join(here, '../src/data/world.json'), JSON.stringify({
  seed: data.meta.seed, engine: data.meta.engineVersion, name: data.world.name, kind: data.world.kind, end: data.meta.endYear,
  counts: {
    events: data.events.length, figures: data.figures.length, settlements: data.settlements.length, wars: data.wars.length,
    faiths: data.religions.length, artifacts: data.artifacts.length, plagues: data.events.filter((event) => event.kind === 'PlagueBegan').length,
  },
  realms: data.civilizations.map((realm) => ({ name: realm.name, ended: realm.endedYear ?? null })),
  // [year, province, realm], both counted from one, and realm 0 for nobody.
  changes: changes.map((event) => [event.year, held.indexOf(/** @type {string} */ (event.subject)) + 1,
    event.kind === 'RegionReleased' ? 0 : realmIds.indexOf(/** @type {string} */ (event.object)) + 1]),
  // [name, east, south, founded, abandoned or 0, most people], places as fractions of the map.
  towns: data.settlements.map((one) => [one.name, +((one.x - minX) / width).toFixed(4), +((one.z - minZ) / height).toFixed(4),
    one.foundedYear, one.abandonedYear ?? 0, one.peakPopulation]).sort((a, b) => Number(b[5]) - Number(a[5])),
  chronicle: [...chosen.values()].sort((a, b) => a.year - b.year).map(({ year, text }) => [year, text]),
  town: { name: town.name, founded: town.foundedYear, plans },
  letter: paper && text ? {
    title: paperTitle('en', names, paper), year: paper.year, dated: plain(text.dated), lines: text.lines.map((line) => plain(line.parts)),
    signed: text.signed.map((line) => plain(/** @type {any} */ (line))),
    says: paper.eventIds.map((id) => { const event = data.events.find((one) => one.id === id); return event ? { year: event.year, text: say(event) } : null; }).filter(Boolean),
    leaves: plain(bendLine('en', names, paper)), kept: plain(keptLine('en', names, paper)), state: plain(stateLine('en', names, paper)),
  } : null,
}, null, 1) + '\n');
console.log(`${data.world.name}: ${held.length} provinces, ${chosen.size} lines of chronicle, ${town.name}`);
