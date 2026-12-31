// @ts-check
import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync, renameSync, rmSync } from 'node:fs';
import { copyFile, link, lstat, mkdir, mkdtemp, open, readdir, rename, rm, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { createGunzip } from 'node:zlib';
import { MAX_UPLOAD_BYTES, planetName, publishTerrain, stageTerrain } from './orogen-terrain.mjs';
import { fromThisPage, listFolders, ownArguments, readOwnData, readPath, settle } from './own-data.mjs';
import { isCompactWorld, readCompactWorld } from '../src/app/compactWorld.mjs';
import { featureTag, growthOf, growthTag, harshOf, harshTag, readFeatures, rerunSettings, MISSING_RECIPE } from '../src/app/rerun.mjs';

/**
 * Runs the generator CLI on request, for the dev server only.
 *
 * The viewer is a static bundle and stays one. This is an Astro integration that does
 * nothing unless the command is `dev`, and then does two things: it injects `/new` (the
 * page in this directory, which the file router never sees) and it installs the endpoint
 * below as Vite middleware rather than as an Astro route — an on-demand route would make
 * `astro build` demand an adapter, which is exactly the coupling the static shell exists
 * to avoid.
 *
 * So a built viewer has no generator page, no endpoint, and none of the island's code:
 * it is still a folder of files that opens from disk, with the export as its whole
 * contract with the engine. What this buys during development is the loop that was
 * otherwise two terminals — pick a seed, run it, look at it.
 *
 * Editing this file needs the dev server restarted by hand. Astro restarts itself when
 * the config changes, but Node has already imported this module and keeps the copy it
 * has, so a reload silently runs the old code.
 */

const RUNS = '/api/worlds/runs';

/** Lists finished exports without making the browser download each entire world. */
const WORLD_CATALOG = '/api/worlds';

/** Exact world files that can be moved out of the catalog. */
const WORLD_FILES = `${WORLD_CATALOG}/files/`;
const PLANETS = `${WORLD_CATALOG}/planet/`;

/** The world a seed will make and how it formed, for telling while its plates are simulated. */
const BIRTH = `${WORLD_CATALOG}/birth`;

/** What lies in a folder of the reader's own data, and the folders to choose one from. */
const OWN_DATA = `${WORLD_CATALOG}/data`;
const FOLDERS = `${WORLD_CATALOG}/folders`;

/** Where the viewer asks for a world file, and what `?world=` points at. */
const WORLDS = '/worlds/';

/**
 * What a world file may be called: the plain export, or the gzipped form the generator writes.
 * The engine picks gzip from the `.gz` suffix; see `WorldFile` in the engine.
 */
const WORLD_EXTENSIONS = ['.hxw', '.json.gz', '.json'];

/** Where the CLI lives during repository development. */
const CLI_PROJECT = 'src/HistoryEngine.Cli';

/** Default generated-world folder during repository development. */
const WORLD_DIR = ['viewer', 'public', 'worlds'];

/**
 * Where a trashed export goes, relative to the repository root.
 *
 * Outside `public/` deliberately. Astro copies `public/` into `dist/` wholesale, including
 * dotfolders, so a recovery folder kept beside the worlds would put every world the user
 * thought they had deleted back into the built site — the one place a deleted world must not
 * be. `build/` is already the repository's home for regenerable scratch output, and ignored.
 */
const TRASH_DIR = ['build', 'world-trash'];

/** What the engine keeps beside a world so its history can be continued; see `WorldStateFile`. */
const STATE_EXTENSION = '.state.gz';

/** Tells the page how much JSON a gzipped world holds. Read by `loadWorld`. */
const INFLATED_LENGTH = 'x-historia-inflated-length';

/** Native release builds override these with writable Application Support paths. */
const NATIVE_CLI = process.env.HISTORIA_CLI?.trim();
const NATIVE_WORLD_DIR = process.env.HISTORIA_WORLD_DIR?.trim();
const NATIVE_TRASH_DIR = process.env.HISTORIA_TRASH_DIR?.trim();

/**
 * What the form may set, and the bounds each value is held to.
 *
 * Bounds are not a security control — the arguments never reach a shell — but a typo of
 * 500000 years would wedge the machine for the rest of the afternoon. World size is aligned
 * to the engine's 256-unit terrain lattice so a periodic seam can close exactly. `--raster`
 * remains at the CLI's default.
 *
 * The size floor is the smallest world that can seat a single civilization at all; the
 * regions-per-civilization check in `readParams` is what holds a given civ count to a size.
 *
 * The seed ceiling is JavaScript's, not the engine's: seeds are `ulong` in C#, but a
 * number past 2^53 would arrive here already rounded, and silently simulating a
 * different seed than the one typed is worse than refusing it.
 */
const PARAMS = {
  seed: { fallback: 42, min: 0, max: Number.MAX_SAFE_INTEGER },
  years: { fallback: 300, min: 1, max: 5000 },
  civs: { fallback: 8, min: 1, max: 64 },
  size: { fallback: 4096, min: 512, max: 8192 },
};

/**
 * The engine's own siting floor, mirrored: `WorldConfig.RegionsPerCivilization` and the
 * `RegionSize` the CLI is left at. Below this a world reports success and contains nothing.
 */
const REGION_SIZE = 128;
const REGIONS_PER_CIV = 16;

/** A birth is instant once the CLI is built. The planet does not wait longer than this for one. */
const BIRTH_TIMEOUT_MS = 60_000;

/** Lines of CLI output kept per run. Enough for the summary, bounded against a runaway build log. */
const LOG_LINES = 200;

/** Points of the population curve kept per run. Older ones thin out as a history grows. */
const SAMPLES = 160;

/** Headlines kept per run. */
const HEADLINES = 6;

/** How far back the pace of a run is measured, so an estimate follows a history that slows. */
const PACE_MS = 6000;

/** Finished runs kept for inspection before the oldest are dropped. */
const RUN_HISTORY = 20;

/**
 * @typedef {{
 *   seed: number,
 *   years: number,
 *   civs: number,
 *   size: number,
 *   eastWestPeriodic: boolean,
 *   realWays?: boolean,
 *   features?: string[],
 *   harshness?: number,
 *   growth?: number,
 *   orogen?: boolean,
 *   prehistoryYear?: number,
 *   ownData?: { digest: string, peoples: boolean, terrain: boolean },
 * }} RunParams
 * @typedef {'running' | 'done' | 'failed' | 'cancelled'} RunStatus
 * @typedef {{
 *   id: string,
 *   params: RunParams,
 *   status: RunStatus,
 *   log: string[],
 *   world?: string,
 *   bytes?: number,
 *   error?: string,
 *   startedAt: number,
 *   finishedAt?: number,
 *   year?: number,
 *   endYear?: number,
 *   fromYear?: number,
 *   continues?: Continuation,
 *   phase: 'starting' | 'terrain' | 'restoring' | 'history' | 'saving' | 'saved',
 *   land?: { resolution: number, minHeight: number, maxHeight: number, height: string, biome: string },
 *   towns?: number[][],
 *   census?: { realms: number, settlements: number, population: number | null, wars: number, events: number },
 *   samples: [year: number, population: number][],
 *   headlines: object[],
 *   pace: { at: number, year: number }[],
 *   savingBytes?: number,
 *   savedYears?: number,
 *   resumed?: boolean,
 *   stopping?: boolean,
 *   seed?: number,
 *   attempt?: { at: number, of: number },
 *   child?: import('node:child_process').ChildProcess,
 * }} Run
 * @typedef {{ name: string, years: number, until: number, keep: boolean }} Continuation
 */

/**
 * @returns {import('astro').AstroIntegration}
 */
export function worldGenerator() {
  return {
    name: 'historia:world-generator',
    hooks: {
      'astro:config:setup': ({ command, injectRoute, updateConfig }) => {
        // The Windows app answers these addresses itself, so its build gets the page but not
        // the endpoint. See tools/build_windows_release.ps1.
        const app = command === 'build' && process.env.HISTORIA_APP === '1';
        updateConfig({ vite: { define: {
          'import.meta.env.HISTORIA_APP': JSON.stringify(app),
          // A published site shows one world and links to the source it was built from. See docs/dev/viewer.md.
          'import.meta.env.HISTORIA_SITE_WORLD': JSON.stringify(process.env.HISTORIA_SITE_WORLD ?? ''),
          'import.meta.env.HISTORIA_SITE_SOURCE': JSON.stringify(process.env.HISTORIA_SITE_SOURCE ?? ''),
        } } });
        if (app) injectRoute({ pattern: '/new', entrypoint: './dev/new.astro' });

        // Any other `build`, and `preview`, get nothing at all — not the route, not the endpoint.
        if (command !== 'dev') return;

        injectRoute({ pattern: '/new', entrypoint: './dev/new.astro' });
        updateConfig({ vite: { plugins: [generatorEndpoint()] } });
      },
      'astro:build:done': async ({ dir }) => {
        // Worlds are the reader's own, and the app opens them where they are.
        if (process.env.HISTORIA_APP === '1') await rm(new URL('worlds/', dir), { recursive: true, force: true });
      },
    },
  };
}

/**
 * @returns {import('vite').Plugin}
 */
function generatorEndpoint() {
  /** @type {Map<string, Run>} */
  const runs = new Map();

  /** At most one at a time: repository `dotnet run` invocations contend over the same obj/bin. */
  /** @type {Run | null} */
  let active = null;
  let starting = false;
  let closing = false;
  /** The last birth asked for. A run waits for it, since both may build the CLI. */
  /** @type {Promise<unknown>} */
  let births = Promise.resolve();

  return {
    name: 'historia:world-generator-endpoint',

    // Ordered ahead of Astro's own dev middleware, which would otherwise answer these
    // paths with its 404 page.
    enforce: 'pre',

    config() {
      return {
        server: {
          // A finished world is megabytes of JSON appearing inside `public/`, which the
          // watcher would answer with a full page reload — throwing away the very page
          // that asked for it, mid-poll. Nothing in `worlds/` is ever imported, so
          // there is nothing to reload for.
          watch: {
            ignored: [
              `**/${WORLD_DIR.join('/')}/**`,
              ...(NATIVE_WORLD_DIR ? [`${path.resolve(NATIVE_WORLD_DIR)}/**`] : []),
            ],
          },
        },
      };
    },

    configureServer(server) {
      const root = path.resolve(server.config.root, '..');
      const worldDir = configuredDirectory(NATIVE_WORLD_DIR, root, WORLD_DIR);
      const trashDir = configuredDirectory(NATIVE_TRASH_DIR, root, TRASH_DIR);

      // The repository path normally exists already. A first native-app launch has an
      // empty Application Support directory, so create it before listing or generating.
      void mkdir(worldDir, { recursive: true }).then(() => clearStaging(worldDir)).catch(() => {});

      server.middlewares.use((req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost');

        if (url.pathname.startsWith(WORLDS)) return serveWorld(url.pathname, req, res, next);

        if (url.pathname.startsWith(PLANETS) && (req.method === 'GET' || req.method === 'HEAD')) {
          let name;
          try {
            name = worldName(url.pathname.slice(PLANETS.length));
          } catch (cause) {
            return send(res, 400, { error: message(cause) });
          }
          servePlanet(worldDir, name, req, res).catch((cause) =>
            send(res, isNodeError(cause) && cause.code === 'ENOENT' ? 404 : 500, { error: message(cause) }));
          return;
        }

        if (req.method === 'GET' && url.pathname === WORLD_CATALOG) {
          listWorlds(worldDir)
            .then((worlds) => send(res, 200, { worlds }))
            .catch((cause) => send(res, 500, { error: message(cause) }));
          return;
        }

        if (req.method === 'DELETE' && url.pathname.startsWith(WORLD_FILES)) {
          let name;
          let permanent;
          try {
            name = worldName(url.pathname.slice(WORLD_FILES.length));
            permanent = permanentDeletion(url.searchParams.get('permanent'));
          } catch (cause) {
            send(res, 400, { error: message(cause) });
            return;
          }

          removeWorld(worldDir, trashDir, name, permanent)
            .then((deleted) => send(res, 200, deleted))
            .catch((cause) =>
              send(res, isNodeError(cause) && cause.code === 'ENOENT' ? 404 : 500, {
                error: message(cause),
              }),
            );
          return;
        }

        if (req.method === 'GET' && url.pathname === BIRTH) {
          let seed;
          try {
            seed = readNumber('seed', url.searchParams.get('seed') ?? undefined);
          } catch (cause) {
            return send(res, 400, { error: message(cause) });
          }
          if (starting || active?.status === 'running') {
            return send(res, 409, { error: 'a world is already being generated' });
          }
          const reading = births.then(() => readBirth(root, seed));
          births = reading.catch(() => {});
          reading
            .then((birth) => send(res, 200, birth))
            .catch((cause) => send(res, 500, { error: message(cause) }));
          return;
        }

        if (url.pathname === OWN_DATA || url.pathname === FOLDERS) {
          if (req.method !== 'GET') return send(res, 405, { error: `${req.method} ${url.pathname} is not a thing` });
          if (!fromThisPage(req)) return send(res, 403, { error: 'folders are shown on this computer only' });
          const asked = url.searchParams.get('path');
          if (url.pathname === OWN_DATA && (starting || active?.status === 'running')) {
            return send(res, 409, { error: 'a world is already being generated' });
          }
          const looking = url.pathname === FOLDERS ? listFolders(asked) : Promise.resolve().then(() => inspectQueued(readPath(asked)));
          looking
            .then((found) => send(res, 200, found))
            .catch((cause) => send(res, isNodeError(cause) && cause.code === 'ENOENT' ? 404 : 400,
              { error: isNodeError(cause) ? 'that folder cannot be opened' : message(cause) }));
          return;
        }

        if (!url.pathname.startsWith(RUNS)) return next();

        const id = url.pathname.slice(RUNS.length).replace(/^\//, '');

        if (req.method === 'POST' && id.endsWith('/finish')) {
          const run = runs.get(id.slice(0, -'/finish'.length));
          if (!run) return send(res, 404, { error: 'no such run' });
          if (run.status === 'running') finishEarly(run);
          return send(res, 200, report(run));
        }

        if (req.method === 'POST' && (id === '' || id === 'orogen')) {
          if (starting || active?.status === 'running') {
            return send(res, 409, {
              error: 'a world is already being generated',
              running: active ? report(active) : undefined,
            });
          }
          // Reserve the generator before awaiting either request body.
          starting = true;
          start(req, res, id === 'orogen' ? url.searchParams : null)
            .catch((cause) => send(res, 500, { error: message(cause) }))
            .finally(() => { starting = false; });
          return;
        }

        // For a page that was not there when the run began, or was left while it went on.
        if (req.method === 'GET' && id === '') {
          return send(res, 200, { running: active?.status === 'running' ? report(active) : null });
        }

        if (req.method === 'GET' && id.endsWith('/land')) {
          const land = runs.get(id.slice(0, -'/land'.length))?.land;
          return land ? send(res, 200, land) : send(res, 404, { error: 'no land yet' });
        }

        if (req.method === 'GET' && id !== '') {
          const run = runs.get(id);
          if (!run) return send(res, 404, { error: `no run ${id}` });
          return send(res, 200, report(run));
        }

        if (req.method === 'DELETE' && id !== '') {
          const run = runs.get(id);
          if (!run) return send(res, 404, { error: `no run ${id}` });
          if (run.status === 'running') stop(run);
          return send(res, 200, report(run));
        }

        send(res, 405, { error: `${req.method} ${url.pathname} is not a thing` });
      });

      // A dev server that goes away should not leave a detached simulation behind.
      server.httpServer?.on('close', () => {
        closing = true;
        if (active) stop(active);
      });

      /** One at a time with births: two `dotnet run` would build over each other. @param {string} target */
      function inspectQueued(target) {
        const reading = births.then(() => inspectData(root, target));
        births = reading.catch(() => {});
        return reading;
      }

      /**
       * @param {import('node:http').IncomingMessage} req
       * @param {import('node:http').ServerResponse} res
       * @param {URLSearchParams | null} query
       */
      async function start(req, res, query) {
        if (query && req.headers['content-type'] !== 'application/octet-stream') {
          return send(res, 415, { error: 'expected an Orogen binary upload' });
        }
        if (query && Number(req.headers['content-length']) > MAX_UPLOAD_BYTES) {
          return send(res, 413, { error: 'planet exceeds 512 MiB' });
        }

        /** @type {RunParams} */
        let params;
        let handoff;
        /** @type {Continuation | undefined} */
        let continues;
        /** @type {import('./own-data.mjs').OwnData | undefined} */
        let own;
        try {
          if (query) {
            const periodic = query.get('eastWestPeriodic');
            if (periodic !== 'false' && periodic !== 'true') throw new Error('eastWestPeriodic must be true or false');
            for (const key of Object.keys(PARAMS)) {
              if (!query.get(key)) throw new Error(`missing ${key}`);
            }
            const inherited = query.has('prehistoryYear') || query.has('prehistoryBytes');
            const given = { ...Object.fromEntries(query), eastWestPeriodic: periodic === 'true', realWays: query.get('realWays') === 'true' };
            params = readParams(given, inherited);
            if (inherited) {
              const year = Number(query.get('prehistoryYear'));
              const bytes = Number(query.get('prehistoryBytes'));
              if (!query.has('prehistoryYear') || !Number.isSafeInteger(year) || year < 0 ||
                  year > 100000 || year % 1000 || !Number.isSafeInteger(bytes) || bytes <= 0)
                throw new Error('invalid Stone Age handoff');
              handoff = { ...params, year, bytes };
            }
            params.orogen = true;
            params.prehistoryYear = handoff?.year;
          } else {
            const body = await readJson(req);
            if (body?.orogen) throw new Error('Orogen generation requires a planet upload');
            if (body?.continue !== undefined) {
              ({ params, continues } = await readContinuation(body, worldDir));
              if (!readBoolean('replace', body.replace, false) && occupied(worldDir, continues, params.years)) {
                return send(res, 409, { code: 'exists', error: 'a world of that length already exists' });
              }
              if (!readBoolean('dropForms', body.dropForms, false) && losesForms(worldDir, continues, params.years)) {
                return send(res, 409, { code: 'forms', error: 'this world is also saved in another form, which would be deleted' });
              }
            } else {
              own = readOwnData(body?.data);
              if (own && !fromThisPage(req)) throw new Error('folders are read on this computer only');
              // A terrain says how large its world is, and a pack how many peoples it has.
              params = readParams(own ? { ...body, ...(own.peoples ? { civs: 1 } : {}), ...(own.terrain ? { size: PARAMS.size.max } : {}) } : body);
              if (own) {
                params = await settle(params, own, inspectQueued);
                if (!own.terrain) checkRoom(params.size, params.civs);
              }
            }
          }
        } catch (cause) {
          const missing = isNodeError(cause) && cause.code === 'ENOENT';
          return send(res, missing ? 404 : 400, { error: missing ? 'that world is no longer here' : message(cause) });
        }

        const replace = query?.get('replace') === 'true';
        if (query && !replace) {
          const name = worldNameFor(params, params.years);
          if (taken(worldDir, name) || existsSync(path.join(worldDir, /** @type {string} */ (planetName(name))))) {
            return send(res, 409, { code: 'exists', error: 'this world already exists' });
          }
        }

        // Every run writes into a directory of its own, which the catalog does not look in. A
        // world takes its real name only once it is whole, so nothing that goes wrong before
        // then can be opened, or can cost the reader the world it would have replaced.
        await mkdir(worldDir, { recursive: true });
        /** @type {{ terrain?: string, prehistory?: string, output: string, cleanup: () => Promise<void> }} */
        let staged;
        /** @type {Awaited<ReturnType<typeof stageTerrain>> | undefined} */
        let upload;
        if (query) {
          try {
            staged = upload = await stageTerrain(req, worldDir, params.size, {
              ore: query.get('ore') === 'true',
              rivers: Number(query.get('rivers') ?? 0),
            }, handoff);
          } catch (cause) {
            req.resume();
            return send(res, cause instanceof RangeError ? 413 : 400, { error: message(cause) });
          }
        } else {
          const dir = await mkdtemp(path.join(worldDir, '.run-'));
          staged = {
            output: path.join(dir, 'history' + extensionOf(continues?.name ?? '.hxw')),
            cleanup: () => rm(dir, { recursive: true, force: true }),
          };
        }
        if (res.destroyed || closing) return staged.cleanup();

        const generatorArgs = [
          ...(continues
            ? ['--continue', path.join(worldDir, continues.name), '--years', String(params.years)]
            : [
                '--seed',
                String(params.seed),
                '--years',
                String(params.years),
                ...(staged.prehistory ? ['--prehistory', staged.prehistory] : ['--civs', String(params.civs)]),
                '--size',
                String(params.size),
                ...(params.eastWestPeriodic ? ['--east-west-periodic'] : []),
                ...(params.realWays ? ['--real-ways'] : []),
                ...(params.features ? ['--with', params.features.join(',')] : []),
                ...(params.harshness === undefined ? [] : ['--harshness', String(params.harshness)]),
                ...(params.growth === undefined ? [] : ['--growth', String(params.growth)]),
                ...(staged.terrain ? ['--terrain', staged.terrain] : []),
                ...(own ? ownArguments(own) : []),
              ]),
          '--out',
          staged.output,
          '--sample',
          '0',
          '--controlled',
        ];
        const [command, commandArgs] = generatorCommand(generatorArgs);
        await births;

        /** @type {Run} */
        const run = {
          id: randomUUID(),
          params,
          status: 'running',
          log: [],
          startedAt: Date.now(),
          continues,
          phase: 'starting',
          samples: [],
          headlines: [],
          pace: [],
        };

        // No shell. The server chooses every filename and path, including the
        // manifest's own layer names. The client supplies numerical settings.
        let child;
        try {
          child = spawn(command, commandArgs, {
            cwd: root,
            // Its input is how a run is asked to finish early; see `finishEarly`.
            stdio: ['pipe', 'pipe', 'pipe'],
            // Its own process group, so cancelling reaches the simulation `dotnet run`
            // starts as a child rather than only the launcher.
            detached: process.platform !== 'win32',
          });
        } catch (cause) {
          await staged.cleanup();
          throw cause;
        }

        // A run that has already ended closes its end first, and that is not this server's error.
        child.stdin.on('error', () => {});

        run.child = child;
        runs.set(run.id, run);
        active = run;
        prune(runs);

        collect(child.stdout, run);
        collect(child.stderr, run);

        child.on('error', (cause) => {
          finish(run, 'failed', `could not run the generator: ${message(cause)}`);
        });

        child.on('close', async (code) => {
          try {
            await complete(code);
          } finally {
            await staged.cleanup().catch((cause) => console.error('Run cleanup failed', cause));
          }
        });

        /** @param {number | null} code */
        async function complete(code) {
          if (run.status !== 'running') return; // Already cancelled.

          if (code !== 0) {
            // The CLI writes what went wrong as `error: …` on stderr — a drowned seed (#350), a
            // world too small. That sentence is what the form should show, not the exit code.
            const reason = generatorError(run.log) ?? `the generator exited with code ${code}`;
            return finish(run, 'failed', reason);
          }

          try {
            run.bytes = (await stat(staged.output)).size;
          } catch {
            return finish(run, 'failed', 'the generator reported success but wrote no world');
          }
          if (run.status !== 'running') return;

          // A run that was asked to finish early is named for the years it has.
          const years = run.savedYears ?? params.years;
          let name;
          try {
            // Only a pack can turn seeds down, and the world is named for the one it took.
            if (run.seed !== undefined) params.seed = run.seed;
            // Copied first and beside the world, so a planet is never half there under its name.
            if (own?.planet) await copyFile(own.planet, path.join(path.dirname(staged.output), 'planet.orogen'));
            name = continues
              ? await publishContinuation(worldDir, staged.output, continues, years, run.resumed === true)
              : publishNew(worldDir, staged.output, params, years, upload, replace);
          } catch (cause) {
            return finish(run, 'failed', `could not save the world: ${message(cause)}`);
          }

          const planet = own?.planet && planetName(name);
          if (planet) renameSync(path.join(path.dirname(staged.output), 'planet.orogen'), path.join(worldDir, planet));

          // Viewer-relative, the same form `?world=` takes, so it resolves against the
          // page however the viewer is based.
          run.world = `worlds/${name}`;
          finish(run, 'done');
        }

        res.on('close', () => {
          if (!res.writableFinished && run.status === 'running') stop(run);
        });
        send(res, 201, report(run));
      }

      /**
       * Asks the simulation to end at the year it is on and save that, instead of throwing it away.
       *
       * @param {Run} run
       */
      function finishEarly(run) {
        run.stopping = true;
        run.child?.stdin?.write('stop\n');
      }

      /**
       * Serves `public/worlds/` on every request rather than from the listing Vite took
       * at startup.
       *
       * Vite's own static handler never sees a world written after the dev server came
       * up — which is not only this feature's problem: `make generate OUT=…` into an
       * open dev server has always needed a restart before the file could be opened. A
       * few lines here make both work, and anything this does not resolve falls through
       * to Vite untouched.
       *
       * @param {string} pathname
       * @param {import('node:http').IncomingMessage} req
       * @param {import('node:http').ServerResponse} res
       * @param {() => void} next
       */
      async function serveWorld(pathname, req, res, next) {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next();

        // basename, so nothing addresses its way out of the directory.
        const name = path.basename(decodeURIComponent(pathname.slice(WORLDS.length)));
        if (!isWorldFileName(name)) return next();

        const file = path.join(worldDir, name);

        let size;
        try {
          const found = await stat(file);
          if (!found.isFile()) return next();
          size = found.size;
        } catch {
          return next();
        }

        res.statusCode = 200;
        res.setHeader('content-type', name.endsWith('.hxw') ? 'application/octet-stream' : 'application/json; charset=utf-8');
        // The bytes go out as they sit on disk and the browser inflates them, so the viewer
        // reads a gzipped world exactly as it reads a plain one. A compact one is the page's to
        // unpack, and says how long it is.
        if (name.endsWith('.gz')) {
          res.setHeader('content-encoding', 'gzip');
          // The declared length counts bytes the page never sees. This is how many it will.
          const inflated = await inflatedSize(file, size).catch(() => null);
          if (inflated) res.setHeader(INFLATED_LENGTH, String(inflated));
        }
        res.setHeader('content-length', String(size));
        // Regenerating a seed rewrites the same name in place, and a cached copy of the
        // previous run is the one thing that would make this feature look broken.
        res.setHeader('cache-control', 'no-store');

        if (req.method === 'HEAD') return res.end();

        // A page closed halfway must let go of the file, or the world cannot be made again.
        const stream = createReadStream(file);
        res.on('close', () => stream.destroy());
        stream.on('error', (cause) => res.destroy(cause)).pipe(res);
      }

      /** @param {Run} run */
      function stop(run) {
        const child = run.child;
        if (!child?.pid) return;

        try {
          // Negative pid is the group, so the simulation goes with the launcher.
          if (process.platform !== 'win32') process.kill(-child.pid, 'SIGTERM');
          else child.kill();
        } catch {
          child.kill();
        }

        finish(run, 'cancelled', 'cancelled');
      }

      /**
       * @param {Run} run
       * @param {RunStatus} status
       * @param {string} [error]
       */
      function finish(run, status, error) {
        run.status = status;
        run.finishedAt = Date.now();
        if (error) run.error = error;
        run.child = undefined;
        if (active === run) active = null;
      }
    },
  };
}

/**
 * @param {string[]} args
 * @returns {[string, string[]]}
 */
function generatorCommand(args) {
  return NATIVE_CLI ? [NATIVE_CLI, args] : ['dotnet', ['run', '-c', 'Release', '--project', CLI_PROJECT, '--', ...args]];
}

/**
 * @param {string} root
 * @param {number} seed
 * @returns {Promise<unknown>}
 */
async function readBirth(root, seed) {
  const [command, args] = generatorCommand(['--seed', String(seed), '--birth']);
  const { stdout } = await promisify(execFile)(command, args, { cwd: root, timeout: BIRTH_TIMEOUT_MS });
  // Building the CLI may print ahead of it.
  return JSON.parse(stdout.trim().split('\n').at(-1) ?? '');
}

/**
 * What lies in a folder of someone's own data. Reads, never writes.
 *
 * @param {string} root
 * @param {string} target
 * @returns {Promise<import('./own-data.mjs').Inspection>}
 */
async function inspectData(root, target) {
  const [command, args] = generatorCommand(['--inspect', target]);
  try {
    const { stdout } = await promisify(execFile)(command, args, { cwd: root, timeout: BIRTH_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 });
    return JSON.parse(stdout.trim().split('\n').at(-1) ?? '');
  } catch (cause) {
    const said = generatorError(String(/** @type {any} */ (cause)?.stderr ?? '').split(/\r?\n/));
    throw said ? new Error(said) : cause;
  }
}

/**
 * Lists every JSON export without parsing the chronicle. Identity (seed, years,
 * size, engine) is read from the file header; civilization count comes from the
 * generator filename when the name carries it.
 *
 * @param {string} worldDir
 */
async function listWorlds(worldDir) {
  let entries;
  try {
    entries = await readdir(worldDir, { withFileTypes: true });
  } catch (cause) {
    if (isNodeError(cause) && cause.code === 'ENOENT') return [];
    throw cause;
  }

  const files = new Set(entries.filter((entry) => entry.isFile()).map((entry) => entry.name));
  const worlds = await Promise.all([...files].filter(isWorldFileName).map(async (name) => {
    const world = await inspectWorld(path.join(worldDir, name), name);
    const planet = planetName(name);
    return {
      ...world,
      ...(planet && files.has(planet) ? { orogen: true } : {}),
      ...(files.has(stateName(name)) ? { resumable: true } : {}),
    };
  }));

  return worlds.sort((a, b) => (b.modifiedAt ?? '').localeCompare(a.modifiedAt ?? ''));
}

/**
 * @param {string} file
 * @param {string} name
 */
async function inspectWorld(file, name) {
  let info;
  try {
    info = await stat(file);
  } catch (cause) {
    return {
      name,
      world: `worlds/${name}`,
      bytes: 0,
      schemaVersion: null,
      params: null,
      engineVersion: null,
      error: message(cause),
    };
  }

  try {
    const header = await readWorldHeader(file);
    return {
      name,
      world: `worlds/${name}`,
      bytes: info.size,
      modifiedAt: info.mtime.toISOString(),
      schemaVersion: header.schemaVersion,
      engineVersion: header.engineVersion,
      designation: header.designation,
      worldName: header.worldName,
      kind: header.kind,
      seed: header.seed,
      years: header.years,
      initialCivilizations: header.initialCivilizations,
      params: header.rerun.params,
      rerunReason: header.rerun.reason,
    };
  } catch (cause) {
    return {
      name,
      world: `worlds/${name}`,
      bytes: info.size,
      modifiedAt: info.mtime.toISOString(),
      schemaVersion: null,
      params: null,
      rerunReason: MISSING_RECIPE,
      engineVersion: null,
      error: message(cause),
    };
  }
}

/**
 * Reads only the beginning of each export. Schema, seed, years and size all sit
 * before the raster payload, so cataloguing several multi-megabyte worlds does
 * not mean parsing or retaining their chronicles.
 *
 * @param {string} file
 */
export async function readWorldHeader(file) {
  const header = await readLeadingText(file, 32 * 1024);

  // Cut before the raster so a number inside the base64 cannot be mistaken for
  // width or years. The fields we want are all declared before it.
  const rasterAt = header.search(/"raster"\s*:/);
  const prefix = rasterAt === -1 ? header : header.slice(0, rasterAt);

  const schemaVersion = readIntField(prefix, 'schemaVersion');
  if (schemaVersion === null) throw new Error('schemaVersion is missing from the file header');

  // Meta precedes world in the export contract. Parse the complete object, including
  // nested recipe fields, instead of matching similarly named keys inside strings.
  const worldAt = prefix.search(/,\s*"world"\s*:/);
  const meta = worldAt < 0 ? null : JSON.parse(prefix.slice(0, worldAt) + '}').meta;
  const rerun = rerunSettings(meta, {
    width: readIntField(prefix, 'width'),
    height: readIntField(prefix, 'height'),
    eastWestPeriodic: readBoolField(prefix, 'eastWestPeriodic'),
  });
  return {
    rerun,
    schemaVersion,
    seed: Number.isSafeInteger(meta?.seed) ? meta.seed : null,
    initialCivilizations: Number.isSafeInteger(meta?.generation?.initialCivilizations)
      ? meta.generation.initialCivilizations : null,
    years: readIntField(prefix, 'yearsSimulated'),
    size: readIntField(prefix, 'width'),
    eastWestPeriodic: readBoolField(prefix, 'eastWestPeriodic'),
    engineVersion: readStringField(prefix, 'engineVersion'),
    designation: readStringField(prefix, 'designation'),
    worldName: readWorldName(prefix),
    kind: readWorldKind(prefix),
  };
}

/**
 * The first `limit` bytes of a world's JSON, inflating as far as needed when it is gzipped.
 *
 * Inflate is sequential, so a gzipped header costs only the compressed bytes in front of it —
 * the stream is destroyed as soon as enough text is in hand, and the chronicle is never touched.
 *
 * @param {string} file
 * @param {number} limit
 */
async function readLeadingText(file, limit) {
  const handle = await open(file, 'r');
  /** @type {Buffer} */
  let leading;
  try {
    const buffer = Buffer.alloc(limit);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    leading = buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }

  if (!(leading[0] === 0x1f && leading[1] === 0x8b)) return leading.toString('utf8');

  /** @type {Buffer[]} */
  const chunks = [];
  let length = 0;
  const source = createReadStream(file);
  const stream = source.pipe(createGunzip());
  const inflated = stream[Symbol.asyncIterator]();
  try {
    while (length < limit) {
      const { done, value: chunk } = await inflated.next();
      if (done) break;
      if (length === 0 && isCompactWorld(chunk)) return await leadingOfCompact(chunk, inflated, limit);
      chunks.push(chunk);
      length += chunk.length;
    }
  } finally {
    stream.destroy();
    // Unpiping does not close the file, and Windows will not replace a file that is still open.
    source.destroy();
  }
  return Buffer.concat(chunks).subarray(0, limit).toString('utf8');
}

/**
 * The same of a compact world: its first sections, put back into JSON.
 *
 * @param {Buffer} first
 * @param {AsyncIterator<Buffer>} rest
 * @param {number} limit
 */
async function leadingOfCompact(first, rest, limit) {
  /** @type {Buffer | undefined} */
  let head = first;
  let length = 0;
  const sections = await readCompactWorld(async () => {
    const chunk = head ?? (await rest.next()).value;
    head = undefined;
    return chunk;
  }, {
    onSection: (key, value) => (length += key.length + JSON.stringify(value).length) < limit,
  });
  return JSON.stringify(sections).slice(0, limit);
}

/**
 * Drops what runs left behind when the server was killed under them. Old ones only: another
 * server may be generating into this directory right now.
 *
 * @param {string} worldDir
 */
async function clearStaging(worldDir) {
  for (const entry of await readdir(worldDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^\.run-[A-Za-z0-9]{6}$/.test(entry.name)) continue;
    const dir = path.join(worldDir, entry.name);
    if (Date.now() - (await stat(dir)).mtimeMs > 24 * 60 * 60 * 1000) await rm(dir, { recursive: true, force: true });
  }
}

/** @param {string} name */
function extensionOf(name) {
  return WORLD_EXTENSIONS.find((extension) => name.endsWith(extension)) ?? path.extname(name);
}

/**
 * A world's name in every form a world is kept in.
 *
 * @param {string} name
 */
function formsOf(name) {
  const stem = name.slice(0, name.length - extensionOf(name).length);
  return WORLD_EXTENSIONS.map((extension) => stem + extension);
}

/**
 * Whether some world has this name already, in any form. The state and the planet beside a world
 * are named without its extension, so one name is one world.
 *
 * @param {string} worldDir
 * @param {string} name
 */
function taken(worldDir, name) {
  return formsOf(name).some((form) => existsSync(path.join(worldDir, form)));
}

/**
 * Whether a world is saved in another form than this one. They share its state and its planet.
 *
 * @param {string} worldDir
 * @param {string} name
 */
function hasOtherForm(worldDir, name) {
  return formsOf(name).some((form) => form !== name && existsSync(path.join(worldDir, form)));
}

/**
 * Deletes what the world just saved under this name replaces: itself in another form.
 *
 * @param {string} worldDir
 * @param {string} name
 */
function dropOtherForms(worldDir, name) {
  for (const form of formsOf(name)) if (form !== name) rmSync(path.join(worldDir, form), { force: true });
}

/** @param {string} name */
function stateName(name) {
  return name.slice(0, name.length - extensionOf(name).length) + STATE_EXTENSION;
}

/**
 * What a new world is called. `worldFileName` in the page says the same.
 *
 * @param {RunParams} params
 * @param {number} years
 */
function worldNameFor(params, years) {
  const boundary = params.eastWestPeriodic ? '-ewp' : '';
  const ways = (params.realWays ? '-ways' : '') + featureTag(params.features) + harshTag(params.harshness) + growthTag(params.growth);
  const own = params.ownData ? `-d${params.ownData.digest}` : '';
  const inherited = params.prehistoryYear === undefined ? '' : `-p${params.prehistoryYear}`;
  const planet = params.orogen ? '-orogen' : '';
  return `world-s${params.seed}-y${years}-c${params.civs}-z${params.size}${boundary}${ways}${own}${inherited}${planet}.hxw`;
}

/**
 * What a continued world is called: its own name with the new length in it, or simply its own
 * name if that never mentioned a length.
 *
 * @param {string} name
 * @param {number} years
 * @param {boolean} apart Whether it must not be the name it already has.
 */
export function continuedName(name, years, apart) {
  const renamed = name.replace(/-y\d+(?=[-.])/, `-y${years}`);
  if (renamed !== name || !apart) return renamed;
  const extension = extensionOf(name);
  return `${name.slice(0, -extension.length)}-y${years}${extension}`;
}

/**
 * Moves a finished world, and the state that lets it be continued, to its real name.
 *
 * @param {string} output
 * @param {string} worldDir
 * @param {string} name
 */
function publishWorld(output, worldDir, name) {
  renameSync(output, path.join(worldDir, name));
  dropOtherForms(worldDir, name);
  publishState(output, worldDir, name);
}

/**
 * A state that is missing or left over would only be refused by the engine, but it would also
 * promise the reader something, so the old one goes either way.
 *
 * @param {string} output
 * @param {string} worldDir
 * @param {string} name
 */
function publishState(output, worldDir, name) {
  const from = path.join(path.dirname(output), stateName(path.basename(output)));
  const to = path.join(worldDir, stateName(name));
  if (existsSync(from)) renameSync(from, to);
  else rmSync(to, { force: true });
}

/**
 * @param {string} worldDir
 * @param {string} output
 * @param {RunParams} params
 * @param {number} years How long the history turned out.
 * @param {Awaited<ReturnType<typeof stageTerrain>> | undefined} upload
 * @param {boolean} replace
 */
function publishNew(worldDir, output, params, years, upload, replace) {
  let name = worldNameFor(params, years);
  // The reader was asked about the length they ordered, not the one they stopped at. A planet
  // already saved at this one is not theirs to lose, so the world keeps the name it was given.
  if (upload && years !== params.years && taken(worldDir, name)) {
    name = worldNameFor(params, params.years);
  }
  const planet = upload && planetName(name);
  if (upload && planet) {
    publishTerrain(upload, path.join(worldDir, name), path.join(worldDir, planet), replace);
    dropOtherForms(worldDir, name);
    publishState(output, worldDir, name);
  } else {
    publishWorld(output, worldDir, name);
  }
  return name;
}

/**
 * Puts a longer history where the shorter one was.
 *
 * The longer file holds everything the shorter one did, so keeping both would store the same
 * centuries twice. The shorter goes only after the longer is in place, and only when the engine
 * really carried it on: a history told again from the first year by a newer engine may not be
 * the one the reader knows, and then both are kept.
 *
 * @param {string} worldDir
 * @param {string} output
 * @param {Continuation} source
 * @param {number} years
 * @param {boolean} resumed
 */
export async function publishContinuation(worldDir, output, source, years, resumed) {
  const apart = source.keep || !resumed;
  const file = (/** @type {string} */ part) => path.join(worldDir, part);
  let name = continuedName(source.name, years, apart);
  // Stopped early, at a length some other world already has. The name asked for is free, or was
  // given up when the run began; see `occupied`.
  if (years !== source.until && name !== source.name && taken(worldDir, name)) {
    name = continuedName(source.name, source.until, apart);
  }

  // The planet did not change. One that is wanted twice is one file under two names.
  const oldPlanet = planetName(source.name);
  const planet = planetName(name);
  const carries = oldPlanet && planet && planet !== oldPlanet && existsSync(file(oldPlanet));
  if (carries) {
    await rm(file(planet), { force: true });
    await link(file(oldPlanet), file(planet)).catch(() => copyFile(file(oldPlanet), file(planet)));
  }

  publishWorld(output, worldDir, name);

  if (!apart && name !== source.name) {
    await rm(file(source.name), { force: true });
    // As when a world is deleted: another form of the shorter one still needs both.
    if (!hasOtherForm(worldDir, source.name)) {
      await rm(file(stateName(source.name)), { force: true });
      if (carries) await rm(file(oldPlanet), { force: true });
    }
  }
  return name;
}

/**
 * Whether continuing a world to this length would overwrite some other world.
 *
 * Both names it might end up with are checked, because whether the engine can carry it on or has
 * to tell it again is not known until it tries.
 *
 * @param {string} worldDir
 * @param {Continuation} source
 * @param {number} years
 */
function occupied(worldDir, source, years) {
  return [source.keep, true]
    .map((apart) => continuedName(source.name, years, apart))
    .some((name) => name !== source.name && taken(worldDir, name));
}

/**
 * Whether continuing a world would delete it in another form: the longer one takes the very name
 * they share.
 *
 * @param {string} worldDir
 * @param {Continuation} source
 * @param {number} years
 */
function losesForms(worldDir, source, years) {
  return continuedName(source.name, years, source.keep) === source.name && hasOtherForm(worldDir, source.name);
}

/**
 * @param {any} body
 * @param {string} worldDir
 * @returns {Promise<{ params: RunParams, continues: Continuation }>}
 */
async function readContinuation(body, worldDir) {
  if (typeof body.continue !== 'string') throw new Error('continue must name a world file');
  const name = worldName(encodeURIComponent(body.continue));
  const years = readNumber('years', body.years);
  const keep = readBoolean('keep', body.keep, false);
  const header = await readWorldHeader(await worldFile(worldDir, name));
  if (!header.years) throw new Error('this world does not say how long it is');
  if (years <= header.years) {
    throw new Error(`this history already runs ${header.years} years — ask for more than that`);
  }
  return {
    // For the reader's benefit. The engine takes the settings from the world itself.
    params: {
      seed: header.seed ?? 0,
      years,
      civs: header.initialCivilizations ?? 0,
      size: header.size ?? 0,
      eastWestPeriodic: header.eastWestPeriodic ?? false,
    },
    continues: { name, years: header.years, until: years, keep },
  };
}

/**
 * How large a gzipped file is once inflated, from the length gzip writes at its end.
 *
 * That field wraps at 4 GiB, far past any world a browser could open.
 *
 * @param {string} file
 * @param {number} size
 */
async function inflatedSize(file, size) {
  const handle = await open(file, 'r');
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(4), 0, 4, size - 4);
    return bytesRead === 4 ? buffer.readUInt32LE() : null;
  } finally {
    await handle.close();
  }
}

/** @param {string} name */
function isWorldFileName(name) {
  return WORLD_EXTENSIONS.some((extension) => name.endsWith(extension));
}

/**
 * @param {string} text
 * @param {string} name
 */
function readIntField(text, name) {
  const match = new RegExp(`"${name}"\\s*:\\s*(-?\\d+)`).exec(text);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isSafeInteger(value) ? value : null;
}

/**
 * @param {string} text
 * @param {string} name
 */
function readBoolField(text, name) {
  const match = new RegExp(`"${name}"\\s*:\\s*(true|false)`).exec(text);
  if (!match) return null;
  return match[1] === 'true';
}

/**
 * @param {string} text
 * @param {string} name
 */
function readStringField(text, name) {
  const match = new RegExp(`"${name}"\\s*:\\s*"([^"]*)"`).exec(text);
  return match ? match[1] : null;
}

/**
 * The world's proper name, from the `world` object — not the first `"name"` in the file.
 *
 * @param {string} text
 */
function readWorldName(text) {
  const worldAt = text.search(/"world"\s*:\s*\{/);
  if (worldAt === -1) return null;
  const match = /"name"\s*:\s*"([^"]*)"/.exec(text.slice(worldAt));
  return match ? match[1] : null;
}

/**
 * @param {string} text
 * @returns {'Planet' | 'Moon' | null}
 */
function readWorldKind(text) {
  const match = /"kind"\s*:\s*"(Planet|Moon)"/.exec(text);
  if (match === null) return null;

  // The alternation already limits the capture to these two, but only the comparison
  // says so in a way the declared return type can be checked against.
  return match[1] === 'Moon' ? 'Moon' : 'Planet';
}

/**
 * Accepts one encoded basename only. Rejecting path components before joining it to
 * `worldDir` keeps a crafted request from moving anything outside the generated-world folder.
 *
 * @param {string} encoded
 */
function worldName(encoded) {
  let name;
  try {
    name = decodeURIComponent(encoded);
  } catch {
    throw new Error('world name is not valid URL text');
  }

  if (name.length === 0 || name !== path.basename(name) || !isWorldFileName(name)) {
    throw new Error('world name must be one JSON filename');
  }

  return name;
}

/** @param {string | null} value */
function permanentDeletion(value) {
  if (value === null || value === 'false') return false;
  if (value === 'true') return true;
  throw new Error('permanent must be true or false');
}

/**
 * @param {string} worldDir
 * @param {string} name
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 */
async function servePlanet(worldDir, name, req, res) {
  const sidecar = planetName(name);
  if (!sidecar) return send(res, 404, { error: 'world has no Orogen planet' });
  const file = path.join(worldDir, sidecar);
  const [history, info] = await Promise.all([lstat(path.join(worldDir, name)), lstat(file)]);
  if (!history.isFile() || !info.isFile()) return send(res, 404, { error: 'planet is unavailable' });
  res.writeHead(200, {
    'content-type': 'application/octet-stream',
    'content-disposition': `attachment; filename="${sidecar}"`,
    'content-length': info.size,
    'cache-control': 'no-store',
  });
  if (req.method === 'HEAD') return res.end();
  const stream = createReadStream(file);
  res.on('close', () => stream.destroy());
  stream.on('error', (err) => res.destroy(err)).pipe(res);
}

/**
 * @param {string} worldDir
 * @param {string} trashDir
 * @param {string} name
 * @param {boolean} permanent
 */
async function removeWorld(worldDir, trashDir, name, permanent) {
  const source = await worldFile(worldDir, name);
  // The planet and the state belong to every form of the world, and go with the last of them.
  const shared = hasOtherForm(worldDir, name);
  const sidecar = shared ? null : planetName(name);
  const planet = sidecar ? path.join(worldDir, sidecar) : null;
  const paired = planet && existsSync(planet) ? planet : null;
  if (paired && !(await lstat(paired)).isFile()) throw new Error('invalid companion planet file');

  const state = path.join(worldDir, stateName(name));

  if (permanent) {
    await unlink(source);
    if (paired) await unlink(paired);
    if (!shared) await rm(state, { force: true });
    return { name, permanent: true };
  }

  return trashWorld(trashDir, name, source, paired, !shared && existsSync(state) ? state : null);
}

/**
 * @param {string} worldDir
 * @param {string} name
 */
async function worldFile(worldDir, name) {
  const source = path.join(worldDir, name);
  const info = await stat(source);
  if (!info.isFile()) throw new Error(`${name} is not a generated world file`);
  return source;
}

/**
 * Moves a generated export into a recovery folder outside `public/` instead of unlinking it.
 * The UUID keeps repeated deletions of the same regenerated filename from overwriting
 * an earlier recovery copy.
 *
 * @param {string} trashDir
 * @param {string} name
 * @param {string} source
 * @param {string | null} planet
 * @param {string | null} state
 */
async function trashWorld(trashDir, name, source, planet, state) {
  await mkdir(trashDir, { recursive: true });

  // `.json.gz` as one extension, so a trashed world keeps a name that still says what it is.
  const extension = extensionOf(name);
  const stem = name.slice(0, -extension.length);
  const recoveryStem = `${stem}-${Date.now()}-${randomUUID().slice(0, 8)}`;
  const trashedName = recoveryStem + extension;
  const recoveryPath = path.join(trashDir, trashedName);
  await moveFile(source, recoveryPath);
  if (planet) {
    try {
      await moveFile(planet, path.join(trashDir, recoveryStem + '.orogen'));
    } catch (cause) {
      await moveFile(recoveryPath, source);
      throw cause;
    }
  }
  // Last, and allowed to fail: a world without its state still opens and still regenerates.
  if (state) await moveFile(state, path.join(trashDir, recoveryStem + STATE_EXTENSION)).catch(() => {});
  return { name, permanent: false, recoveryPath };
}

/**
 * @param {string} source
 * @param {string} target
 */
async function moveFile(source, target) {
  // Across directories, so `rename` can fail with EXDEV where the repository straddles two
  // filesystems. Copying and unlinking is the fallback that keeps the move atomic enough.
  try {
    await rename(source, target);
  } catch (cause) {
    if (!isNodeError(cause) || cause.code !== 'EXDEV') throw cause;
    await copyFile(source, target);
    await unlink(source);
  }
}

/**
 * Resolve an optional absolute native-app path, otherwise keep the repository layout.
 *
 * @param {string | undefined} configured
 * @param {string} root
 * @param {string[]} fallback
 */
function configuredDirectory(configured, root, fallback) {
  return configured ? path.resolve(configured) : path.join(root, ...fallback);
}

/** @param {unknown} cause */
function isNodeError(cause) {
  return cause instanceof Error && 'code' in cause;
}

/**
 * The run as the client sees it: no child process handle, and elapsed time resolved
 * here so a page that reconnects to a run in flight shows the right clock.
 *
 * @param {Run} run
 */
function report(run) {
  return {
    id: run.id,
    continues: run.continues && { name: run.continues.name, years: run.continues.years },
    resumed: run.resumed,
    params: run.params,
    status: run.status,
    log: run.log,
    world: run.world,
    bytes: run.bytes,
    error: run.error,
    year: run.year ?? 0,
    endYear: run.endYear ?? run.params.years,
    // Where the simulating began: the years a continued world brought with it are not progress.
    fromYear: run.fromYear ?? 0,
    phase: run.phase,
    census: run.census,
    towns: run.towns,
    hasLand: Boolean(run.land),
    samples: run.samples,
    headlines: run.headlines,
    savingBytes: run.savingBytes,
    stopping: run.stopping,
    attempt: run.attempt,
    remainingMs: remaining(run),
    elapsedMs: (run.finishedAt ?? Date.now()) - run.startedAt,
  };
}

/**
 * @param {unknown} body
 * @returns {RunParams}
 */
function readParams(body, inherited = false) {
  if (typeof body !== 'object' || body === null) throw new Error('expected a JSON object');

  const given = /** @type {Record<string, unknown>} */ (body);

  const civs = inherited ? Number(given.civs) : readNumber('civs', given.civs);
  if (!Number.isSafeInteger(civs) || civs < 1 || civs > 8192) throw new Error('invalid civilization count');
  const size = readWorldSize(given.size);

  if (!inherited) checkRoom(size, civs);

  return {
    seed: readNumber('seed', given.seed),
    years: readNumber('years', given.years),
    civs,
    size,
    eastWestPeriodic: readBoolean('eastWestPeriodic', given.eastWestPeriodic, false),
    ...(readBoolean('realWays', given.realWays, false) ? { realWays: true } : {}),
    ...(readFeatures(given.features).length ? { features: readFeatures(given.features) } : {}),
    ...harshOf(given.harshness, readFeatures(given.features)),
    ...growthOf(given.growth, readFeatures(given.features)),
  };
}

/**
 * The engine rejects this too. Checking here as well means the form says so straight away
 * instead of spawning a CLI that exits with the same complaint half a second later.
 *
 * @param {number} size @param {number} civs
 */
function checkRoom(size, civs) {
  const regions = Math.floor(size / REGION_SIZE) ** 2;
  if (regions >= REGIONS_PER_CIV * civs) return;
  throw new Error(
    `a ${size}-unit world holds ${regions} regions, too few to seat ${civs} ` +
      `civilizations — raise the world size to at least ${minimumSize(civs)} or ask for fewer`,
  );
}

/** @param {unknown} value */
function readWorldSize(value) {
  const size = readNumber('size', value);
  if (size % 256 !== 0) throw new Error('size must be a multiple of 256');
  return size;
}

/**
 * Smallest world size that clears the engine's regions-per-civilization floor, rounded up to
 * the 256-unit step the form uses.
 *
 * @param {number} civs
 */
function minimumSize(civs) {
  const step = 256;
  let size = PARAMS.size.min;
  while (Math.floor(size / REGION_SIZE) ** 2 < REGIONS_PER_CIV * civs) size += step;
  return size;
}

/**
 * @param {string} name
 * @param {unknown} value
 * @param {boolean} fallback
 */
function readBoolean(name, value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'boolean') throw new Error(`${name} must be true or false`);
  return value;
}

/**
 * @param {keyof typeof PARAMS} name
 * @param {unknown} value
 */
function readNumber(name, value) {
  const { fallback, min, max } = PARAMS[name];
  if (value === undefined || value === null || value === '') return fallback;

  const parsed = typeof value === 'number' ? value : Number(value);

  if (!Number.isSafeInteger(parsed)) throw new Error(`${name} must be a whole number`);
  if (parsed < min || parsed > max) {
    throw new Error(`${name} must be between ${min} and ${max.toLocaleString('en-US')}`);
  }

  return parsed;
}

/**
 * The last `error: …` line the CLI wrote, without its prefix, if it wrote one.
 *
 * @param {string[]} log
 * @returns {string | null}
 */
export function generatorError(log) {
  for (let i = log.length - 1; i >= 0; i--) {
    const match = /^error: (.+)$/.exec(log[i]);
    if (match) return match[1];
  }
  return null;
}

/**
 * Takes one of the CLI's `progress {…}` lines into the run. Answers whether it was one.
 *
 * What is kept is bounded however long the history: the latest census, a few headlines, and a
 * population curve that halves its detail each time it fills up.
 *
 * @param {Run} run
 * @param {string} line
 * @param {number} [now]
 */
export function readProgress(run, line, now = Date.now()) {
  if (!line.startsWith('progress {')) return false;

  let said;
  try {
    said = JSON.parse(line.slice('progress '.length));
  } catch {
    return false;
  }

  // Fetched by itself, once: it is too large to repeat in every report, and never changes.
  if (said.phase === 'land') {
    const { resolution, minHeight, maxHeight, height, biome } = said;
    run.land = { resolution, minHeight, maxHeight, height, biome };
    return true;
  }

  run.phase = said.phase;
  if (said.phase === 'saving') run.savingBytes = said.bytes;
  if (said.phase === 'saved') {
    run.savedYears = said.years;
    run.resumed = said.resumed;
  }
  if (said.phase !== 'history') return true;

  const { year, end, headline, realms, settlements, population = null, wars, events, towns = [] } = said;
  // The first line comes before any year is simulated, and names the one already standing.
  run.fromYear ??= year;
  run.year = year;
  run.endYear = end;
  run.census = { realms, settlements, population, wars, events };
  run.towns = towns;

  if (population !== null && run.samples.at(-1)?.[0] !== year) {
    run.samples.push([year, population]);
    // Thinned from the old end's odd places, so the newest point is always the true one.
    if (run.samples.length > SAMPLES) {
      run.samples = run.samples.filter((_, i, all) => i === 0 || (all.length - 1 - i) % 2 === 0);
    }
  }

  if (headline) run.headlines = [...run.headlines, headline].slice(-HEADLINES);

  run.pace.push({ at: now, year });
  while (run.pace.length > 2 && now - run.pace[1].at >= PACE_MS) run.pace.shift();
  return true;
}

/**
 * How long the simulating should still take, or undefined while that would be a guess.
 *
 * @param {Pick<Run, 'pace' | 'endYear' | 'phase'>} run
 * @returns {number | undefined}
 */
export function remaining(run) {
  if (run.phase !== 'history') return undefined;
  const first = run.pace[0];
  const last = run.pace.at(-1);
  if (!first || !last || last.at - first.at < 1500 || last.year <= first.year) return undefined;
  return Math.round((((run.endYear ?? last.year) - last.year) * (last.at - first.at)) / (last.year - first.year));
}

/**
 * Keeps the tail of the CLI's output. Partial lines are held until their newline
 * arrives, so a summary table never renders half-written.
 *
 * @param {import('node:stream').Readable | null} stream
 * @param {Run} run
 */
function collect(stream, run) {
  if (!stream) return;

  let pending = '';

  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    pending += chunk;
    const lines = pending.split('\n');
    pending = lines.pop() ?? '';

    for (const line of lines) {
      const text = line.trimEnd();
      if (text.length === 0) continue;

      if (!readProgress(run, text) && !readAttempt(run, text)) run.log.push(text);
    }

    if (run.log.length > LOG_LINES) run.log.splice(0, run.log.length - LOG_LINES);
  });

  stream.on('end', () => {
    const text = pending.trimEnd();
    if (text.length === 0) return;

    if (!readProgress(run, text)) run.log.push(text);
  });
}

/**
 * The engine turned a seed down and tells the history again under the next. What the page shows
 * begins again with it.
 *
 * @param {Run} run
 * @param {string} line
 */
export function readAttempt(run, line) {
  const said = /^Trying seed (\d+) \((\d+) of (\d+)\)$/.exec(line);
  if (!said) return false;
  run.seed = Number(said[1]);
  run.attempt = { at: Number(said[2]), of: Number(said[3]) };
  run.samples = [];
  run.headlines = [];
  run.pace = [];
  run.census = run.towns = run.year = run.fromYear = run.land = undefined;
  run.phase = 'starting';
  return true;
}

/** @param {Map<string, Run>} runs */
function prune(runs) {
  const finished = [...runs.values()].filter((run) => run.status !== 'running');
  for (const run of finished.slice(0, Math.max(0, finished.length - RUN_HISTORY))) {
    runs.delete(run.id);
  }
}

/** @param {import('node:http').IncomingMessage} req */
async function readJson(req) {
  /** @type {Buffer[]} */
  const chunks = [];
  let size = 0;

  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64 * 1024) throw new Error('request body too large');
    chunks.push(chunk);
  }

  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (text.length === 0) return {};

  try {
    return JSON.parse(text);
  } catch {
    throw new Error('request body was not JSON');
  }
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {unknown} body
 */
function send(res, status, body) {
  const json = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(json);
}

/** @param {unknown} cause */
function message(cause) {
  return cause instanceof Error ? cause.message : String(cause);
}
