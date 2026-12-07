import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { JsonSectionError, JsonSectionReader, readJsonSections } from './jsonSections.ts';

const encoder = new TextEncoder();

/** Feeds `bytes` to a fresh reader in pieces cut at `cuts`, and returns what it built. */
function readIn(bytes: Uint8Array, cuts: number[], options = {}): Record<string, unknown> {
  const reader = new JsonSectionReader(options);
  let from = 0;
  for (const cut of [...cuts, bytes.length]) {
    reader.push(bytes.subarray(from, cut));
    from = cut;
  }
  return reader.finish();
}

/** Every way of reading `bytes` in pieces of a fixed size, from one byte up to `max`. */
function everyChunkSize(bytes: Uint8Array, max: number, options = {}): Record<string, unknown>[] {
  const results: Record<string, unknown>[] = [];
  for (let size = 1; size <= max; size++) {
    const cuts: number[] = [];
    for (let at = size; at < bytes.length; at += size) cuts.push(at);
    results.push(readIn(bytes, cuts, options));
  }
  return results;
}

/** A stream that hands `bytes` over `size` at a time, and says whether it was cancelled. */
function chunkedStream(bytes: Uint8Array, size: number) {
  let offset = 0;
  const state = { cancelled: false };
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.length) return controller.close();
      controller.enqueue(bytes.slice(offset, offset + size));
      offset += size;
    },
    cancel() {
      state.cancelled = true;
    },
  });
  return { stream, state };
}

// Everything the boundary finder has to get right: brackets and commas inside strings, escaped
// quotes and backslashes (including a backslash just before a closing quote), raw multi-byte
// UTF-8 of two, three and four bytes, \u escapes and surrogate pairs, nested arrays and empty
// containers, every kind of scalar, and an escaped key.
const tricky = {
  schemaVersion: 66,
  meta: { seed: 42, note: 'a "quoted" }{ ][ , : word', path: 'C:\\worlds\\', empty: '' },
  names: ['Élodie', '漢字', '🜂 fire', 'naïve\u00e9', '\ud83d\ude00', '\\', '"', '}', ']', ',', ''],
  numbers: [0, -1, 1.5, -2.5e-7, 1e21, 12345678901234],
  literals: [true, false, null],
  nested: [[[]], [[1, [2, [3]]]], [], [{}], [{ a: [{ b: [] }] }]],
  figures: [
    { id: 'fig:1', name: 'Ada "the Bold"', titles: [{ kind: 'King', from: 1 }], tags: [] },
    { id: 'fig:2', name: 'Bérénice\\', bonds: [[1, 2], [3, 4]], extra: { '}': ']' } },
  ],
  emptyList: [],
  emptyObject: {},
  'key with \\"escape\\" and é': 'value',
  text: 'a string root value with \\u escapes: \u0001 \u2028',
  zero: 0,
  negative: -17,
  yes: true,
  no: false,
  nothing: null,
};

test('every chunk size reads the same document JSON.parse does', () => {
  const bytes = encoder.encode(JSON.stringify(tricky));
  for (const result of everyChunkSize(bytes, 97)) assert.deepEqual(result, tricky);
});

test('pretty-printed documents read the same', () => {
  const bytes = encoder.encode(JSON.stringify(tricky, null, 2).replace(/\n/g, '\r\n'));
  for (const result of everyChunkSize(bytes, 41)) assert.deepEqual(result, tricky);
});

test('a cut inside every multi-byte character and every escape still reads', () => {
  const bytes = encoder.encode(JSON.stringify({ s: ['é漢🜂', 'x\\"y', '\\\\', '\ud83d\ude00'] }));
  // Two cuts at every pair of positions: every split of every character and escape sequence.
  for (let a = 1; a < bytes.length; a++) {
    for (let b = a; b < bytes.length; b++) {
      assert.deepEqual(readIn(bytes, [a, b]), { s: ['é漢🜂', 'x\\"y', '\\\\', '\ud83d\ude00'] });
    }
  }
});

test('a byte-order mark before the document is ignored', () => {
  const body = encoder.encode('{"a":[1]}');
  const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...body]);
  for (const result of everyChunkSize(bytes, 4)) assert.deepEqual(result, { a: [1] });
});

test('skipped sections are never kept, whatever they contain', () => {
  const document = { schemaVersion: 56, indices: { a: [1, '}]"'], b: { c: [[[]]] } }, events: [{ id: 1 }], tail: 'x' };
  const bytes = encoder.encode(JSON.stringify(document));
  for (const result of everyChunkSize(bytes, 13, { skip: ['indices'] })) {
    assert.deepEqual(result, { schemaVersion: 56, events: [{ id: 1 }], tail: 'x' });
  }
});

test('a skipped section is not parsed, so its contents are not validated', () => {
  // Brackets balance, so the reader can find its end; what is inside is never decoded.
  const bytes = encoder.encode('{"indices":[{nonsense}],"events":[1]}');
  assert.deepEqual(readIn(bytes, [], { skip: ['indices'] }), { events: [1] });
  assert.throws(() => readIn(bytes, []), JsonSectionError);
});

test('each section is announced as it completes, in file order', () => {
  const seen: string[] = [];
  const bytes = encoder.encode(JSON.stringify({ schemaVersion: 66, meta: { a: 1 }, events: [1, 2] }));
  readIn(bytes, [3, 20], { onSection: (key: string) => seen.push(key) });
  assert.deepEqual(seen, ['schemaVersion', 'meta', 'events']);
});

test('a throw from onSection stops the read where it is', async () => {
  // Everything after the version is garbage: a refusal must come before the reader reaches it.
  const bytes = encoder.encode('{"schemaVersion":999,' + 'x'.repeat(10_000));
  const { stream, state } = chunkedStream(bytes, 64);
  await assert.rejects(
    readJsonSections(stream, {
      onSection: (key, value) => {
        if (key === 'schemaVersion' && value === 999) throw new Error('refused');
      },
    }),
    /refused/,
  );
  assert.ok(state.cancelled, 'the rest of the body is not downloaded');
});

test('a document past maxBytes is abandoned with the caller’s error', async () => {
  const bytes = encoder.encode(JSON.stringify({ events: Array.from({ length: 1000 }, (_, i) => ({ i })) }));
  const { stream, state } = chunkedStream(bytes, 256);
  await assert.rejects(
    readJsonSections(stream, { maxBytes: 1024, onTooLarge: (read) => new Error(`too big at ${read}`) }),
    /too big at 1280/,
  );
  assert.ok(state.cancelled);
});

test('a document that is not a JSON object is refused at its first byte', () => {
  for (const text of ['<!DOCTYPE html><html>', '[1,2,3]', '"world"', '42']) {
    assert.throws(() => readIn(encoder.encode(text), []), (error: unknown) => {
      assert.ok(error instanceof JsonSectionError);
      assert.equal(error.offset, 0);
      assert.match(error.message, /expected a JSON object at its first byte/);
      return true;
    });
  }
});

test('a truncated document says it ended early', () => {
  const bytes = encoder.encode(JSON.stringify(tricky));
  for (const length of [0, 1, 20, bytes.length >> 1, bytes.length - 1]) {
    assert.throws(() => readIn(bytes.subarray(0, length), []), (error: unknown) => {
      assert.ok(error instanceof JsonSectionError);
      assert.match(error.message, length === 0 ? /empty/ : /ends early/);
      return true;
    });
  }
});

test('a broken record names its section and where it is', () => {
  const bytes = encoder.encode('{"meta":{"a":1},"events":[{"id":1},{"id":},{"id":3}]}');
  for (const size of [1, 5, 100]) {
    const cuts: number[] = [];
    for (let at = size; at < bytes.length; at += size) cuts.push(at);
    assert.throws(() => readIn(bytes, cuts), (error: unknown) => {
      assert.ok(error instanceof JsonSectionError);
      assert.match(error.message, /"events" section is not valid JSON/);
      return true;
    });
  }
});

test('structural mistakes at the top level are refused', () => {
  for (const text of ['{"a":1 "b":2}', '{"a" 1}', '{a:1}', '{"a":[1 2]}', '{"a":[1,]}', '{"a":1}x', '{"a":[,1]}']) {
    assert.throws(() => readIn(encoder.encode(text), []), JsonSectionError, text);
  }
});

test('a "__proto__" key is data, as it is to JSON.parse', () => {
  const result = readIn(encoder.encode('{"__proto__":{"polluted":true},"a":1}'), []);
  assert.equal(Object.getPrototypeOf(result), Object.prototype);
  assert.deepEqual(Object.keys(result), ['__proto__', 'a']);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

test('every retained historical export reads the same as JSON.parse, in awkward chunks', () => {
  const fixtures = fileURLToPath(new URL('../../test-fixtures/compat/', import.meta.url));
  const files = readdirSync(fixtures).filter((name) => name.endsWith('.json.gz'));
  assert.ok(files.length > 0);
  for (const name of files) {
    const bytes = new Uint8Array(gunzipSync(readFileSync(path.join(fixtures, name))));
    const cuts: number[] = [];
    // Uneven, prime-sized pieces, so boundaries fall everywhere in the records.
    for (let at = 1, step = 1; at < bytes.length; step = (step * 31 + 7) % 4093 + 1, at += step) cuts.push(at);
    assert.deepEqual(readIn(bytes, cuts), JSON.parse(new TextDecoder().decode(bytes)), name);
  }
});
