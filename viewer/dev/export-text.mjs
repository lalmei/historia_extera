// Writes a world as Markdown files for a writer: a folder for each realm, one for the world itself, and a README that explains both.
// Usage: node dev/export-text.mjs --world <history.json[.gz]> --out <folder> [--lang en|fr] [--people <name or id>] [--force]
// --people keeps one realm, found by its name, that of its culture or of its written people, or by an id such as civ:3.
// A folder that already holds something is refused; --force writes into it all the same, and deletes nothing.
// Docs: docs/guide/viewer.md
// @ts-check
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { buildWorld } from '../src/app/store.ts';
import { findRealm, textExport } from '../src/app/textExport/index.ts';

/** @param {string} message @returns {never} */
const stop = (message) => { console.error(message); process.exit(1); };

const { values } = parseArgs({
  options: {
    world: { type: 'string' }, out: { type: 'string' }, lang: { type: 'string', default: 'en' }, people: { type: 'string' },
    force: { type: 'boolean', default: false },
  },
});
const { world: from, out, lang, people, force } = values;
if (!from || !out) stop('give a world and a folder: --world <history.json[.gz]> --out <folder>');
if (lang !== 'en' && lang !== 'fr') stop('--lang is en or fr');

const found = statSync(out, { throwIfNoEntry: false });
if (found && !found.isDirectory()) stop(`${out} is a file`);
if (found && !force && readdirSync(out).length) stop(`${out} is not empty: choose another folder, or add --force to write into it`);

const started = Date.now();
const bytes = readFileSync(from);
const world = buildWorld(JSON.parse((bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).toString('utf8')));
const realm = people === undefined ? undefined : findRealm(world, people);
if (people !== undefined && !realm) stop(`no realm answers to "${people}". There are: ${world.export.civilizations.map(({ id, name }) => `${name} (${id})`).join(', ')}`);

const files = textExport(world, { language: lang, realm: realm?.id });
/** @type {Map<string, { files: number, bytes: number }>} */
const folders = new Map();
for (const { path: name, text } of files) {
  const target = path.join(out, name), folder = path.dirname(name);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, text, 'utf8');
  const sum = folders.get(folder) ?? { files: 0, bytes: 0 };
  folders.set(folder, { files: sum.files + 1, bytes: sum.bytes + Buffer.byteLength(text) });
}
const size = (/** @type {number} */ n) => `${Math.ceil(n / 1024)} KB`;
for (const [folder, sum] of folders) console.log(`${folder === '.' ? 'README.md' : `${folder}/`} · ${sum.files} · ${size(sum.bytes)}`);
console.log(`${files.length} files, ${size([...folders.values()].reduce((sum, one) => sum + one.bytes, 0))} in ${path.resolve(out)} · ${((Date.now() - started) / 1000).toFixed(1)} s`);
