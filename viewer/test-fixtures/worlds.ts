import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { WorldExport } from '../src/app/types.ts';
import { isWorldFileName } from '../src/app/worldBody.ts';

interface TestWorld {
  name: string;
  read: () => WorldExport;
}

const retained = new URL('./compat/', import.meta.url);
const library = new URL('../public/worlds/', import.meta.url);

export function retainedWorlds(...versions: number[]): TestWorld[] {
  const manifest = JSON.parse(readFileSync(new URL('manifest.json', retained), 'utf8')) as {
    file: string;
    schemaVersion: number;
    sha256: string;
  }[];

  return versions.map((version) => {
    const entry = manifest.find((item) => item.schemaVersion === version);
    assert.ok(entry, `Expected a retained schema v${version} export`);
    return {
      name: `retained ${entry.file}`,
      read() {
        const bytes = gunzipSync(readFileSync(new URL(entry.file, retained)));
        assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.sha256, entry.file);
        return JSON.parse(bytes.toString('utf8')) as WorldExport;
      },
    };
  });
}

export function savedWorlds(): TestWorld[] {
  if (process.env.HISTORIA_TEST_SAVED_WORLDS !== '1') return [];

  let names: string[];
  try {
    names = readdirSync(library, { withFileTypes: true })
      .filter((entry) => entry.isFile() && isWorldFileName(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return [];
  }

  return names.map((name) => ({
    name: `local ${name}`,
    read() {
      const raw = readFileSync(new URL(encodeURIComponent(name), library));
      const bytes = raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw;
      return JSON.parse(bytes.toString('utf8')) as WorldExport;
    },
  }));
}
