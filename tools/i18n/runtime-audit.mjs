// Runtime audit: narrates every event of an export in French and lists what stayed English.
// Usage: node tools/i18n/runtime-audit.mjs <world.json> [--json]
import { readFileSync } from 'node:fs';
import { translationsIn } from '../../viewer/src/app/i18n/translations.ts';
import { getNarrationCoverage, getNarrationTemplates } from '../../viewer/src/app/i18n/narration.ts';
import { narrateText } from '../../viewer/src/app/narrate.ts';
import { frenchName } from '../../viewer/src/app/i18n/french.ts';

const world = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const original = world.narration.templates ?? world.narration;
const reference = translationsIn('en', 'narration');
const coverage = getNarrationCoverage(original, 'fr');
const templates = getNarrationTemplates(original, 'fr');
const english = /\b(the|of|and|was|were|by|with|from|in the|at the|his|her|their|for|who|that|into|after|year|years|died|great|minor)\b/i;
const residue = new Map();
const values = new Map();
// Names that head an article are kept, so that "lors de la Bataille de X" can be checked too.
const names = new Map([...world.wars, ...world.battles, ...world.holySites, ...world.artifacts]
  .map(({ id, name }) => [id, frenchName(name)]));
const nameOf = (id) => names.get(id) ?? (id.startsWith('rte:') ? 'Route X–Y' : 'X');
for (const event of world.events) {
  const text = narrateText(event, templates, nameOf, undefined, () => 'Male');
  if (english.test(text)) {
    const list = residue.get(event.kind) ?? [];
    list.push(text);
    residue.set(event.kind, list);
  }
  for (const [key, value] of Object.entries(event.data ?? {})) {
    if (typeof value !== 'string' || !/[a-z]{3}/i.test(value)) continue;
    if (!text.includes(value)) continue;
    const slot = `${event.kind}.${key}`;
    if (!values.has(slot)) values.set(slot, new Map());
    values.get(slot).set(value, (values.get(slot).get(value) ?? 0) + 1);
  }
}
const eventLabels = translationsIn('fr', 'eventLabels');
const kinds = [...new Set(world.events.map((e) => e.kind))].sort();
console.log(JSON.stringify({
  events: world.events.length,
  templates: Object.keys(original).length,
  templatesNotInReference: Object.keys(original).filter((k) => reference[k] === undefined),
  templatesChanged: Object.keys(original).filter((k) => reference[k] !== undefined && reference[k] !== original[k]),
  originalKinds: coverage.originalKinds,
  kindsWithoutLabel: kinds.filter((k) => eventLabels[k] === undefined),
  residue: Object.fromEntries([...residue].map(([k, v]) => [k, { count: v.length, samples: [...new Set(v)].slice(0, 6) }])),
  rawValuesShown: Object.fromEntries([...values].map(([k, v]) => [k, { distinct: v.size, samples: [...v.keys()].slice(0, 8) }])),
}, null, 1));
