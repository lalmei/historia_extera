// Usage: node tools/measure_historiography.mjs path/to/world.json [...]
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildWorld } from '../viewer/src/app/store.ts';
import { comparedBooks, countKinds } from '../viewer/src/app/annalsCompared.ts';
import { readHistoriography } from '../viewer/src/app/historiography.ts';

if (process.argv.length < 3) throw new Error('Provide one or more exported world paths.');
for (const file of process.argv.slice(2)) {
  const world = buildWorld(JSON.parse(readWorldText(file)));
  const all = readHistoriography(world);
  const surviving = all.filter((account) => account.survives);
  const incomplete = surviving.filter((account) => {
    const latest = account.versions.at(-1);
    return latest.omitted.length > 0 || latest.later.length > 0 || latest.laterEnding !== undefined;
  });
  console.log(JSON.stringify({
    file, seed: world.export.meta.seed, years: world.export.meta.yearsSimulated,
    campaigns: all.length, surviving: surviving.length, materiallyIncomplete: incomplete.length,
    withLaterRival: surviving.filter((account) => account.laterRivals.length > 0).length,
    examples: incomplete.slice(0, 3).map((account) => ({
      id: account.artifact.id, name: account.artifact.name, written: account.artifact.createdYear,
      latest: account.versions.at(-1).year, omitted: account.versions.at(-1).omitted.length,
      summarized: account.versions.at(-1).summarized.length,
      laterEvents: account.versions.at(-1).later.length, warEnd: account.war.endYear,
    })),
    annalsAndChronicles: measureAnnals(comparedBooks(world)),
  }));
}

/** Annals and realm chronicles (#209). Counts only what survives. */
function measureAnnals(books) {
  const kept = books.filter((book) => book.survives);
  const some = (test) => kept.filter(test).length;
  return {
    books: books.length, surviving: kept.length,
    continued: some((book) => book.passages.some((passage) => passage.continuation)),
    leaveSomethingOut: some((book) => book.left.length > 0), stopEarlier: some((book) => book.after.length > 0),
    withFullerBook: some((book) => book.fuller.length > 0), withOtherSide: some((book) => book.otherSide.length > 0),
    told: kept.reduce((sum, book) => sum + book.told, 0), leftOut: kept.reduce((sum, book) => sum + book.left.length, 0),
    leftOutByKind: Object.fromEntries(countKinds(kept.flatMap((book) => book.left))),
  };
}

/** A world file as JSON text; the generator's library writes `*.json.gz`. */
function readWorldText(file) {
  const bytes = readFileSync(file);
  return (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).toString('utf8');
}
