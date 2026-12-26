import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import * as types from './types.ts';

const engine = new URL('../../../src/HistoryEngine/', import.meta.url);

/** Declared by the engine for later. Nothing writes them, so nothing can show them. */
const RESERVED = ['SITE_LABELS.Fortress', 'SITE_LABELS.TradeRoute', 'SITE_LABELS.HolySite', 'SITE_LABELS.Quarry', 'OFFICE_LABELS.Merchant', 'OFFICE_LABELS.Noble'];

/** The members of every enum of the engine that has one meaning in all its files. */
function enums(): Map<string, string[]> {
  const found = new Map<string, string[]>();
  const twice = new Set<string>();
  for (const file of readdirSync(engine, { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.cs') || /^(bin|obj)[\\/]/.test(file)) continue;
    const source = readFileSync(new URL(file.replaceAll('\\', '/'), engine), 'utf8').replace(/\/\/.*$/gm, '');
    for (const [, name, body] of source.matchAll(/\benum (\w+)[^{]*\{([^}]*)\}/g)) {
      if (found.has(name)) twice.add(name);
      found.set(name, [...body.matchAll(/^\s*([A-Z]\w*)\s*(?:=[^,\n]*)?(?:,|$)/gm)].map(([, member]) => member));
    }
  }
  for (const name of twice) found.delete(name);
  return found;
}

test('every value the engine can write has its label', () => {
  const known = enums();
  const source = readFileSync(new URL('./types.ts', import.meta.url), 'utf8');
  const missing: string[] = [];
  let compared = 0;
  for (const [, table, kind] of source.matchAll(/export const (\w+_LABELS): (?:Readonly<)?Record<(\w+), string>/g)) {
    const members = known.get(kind);
    if (!members) continue;
    compared++;
    const labels = (types as unknown as Record<string, Record<string, string>>)[table];
    for (const member of members) if (member !== 'None' && labels[member] === undefined) missing.push(`${table}.${member}`);
  }
  assert.ok(compared > 20, `only ${compared} tables were compared`);
  assert.deepEqual(missing.filter((one) => !RESERVED.includes(one)), []);
});
