import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SchemaMismatchError, WorldLoadError, loadWorld } from './store.ts';

const dataUrl = (text: string) => `data:application/json;base64,${Buffer.from(text).toString('base64')}`;

test('a world past the byte budget fails as too large, not as a crash', async () => {
  const text = JSON.stringify({ schemaVersion: 66, events: Array.from({ length: 5000 }, (_, id) => ({ id })) });
  await assert.rejects(loadWorld(dataUrl(text), 4096), (error: unknown) => {
    assert.ok(error instanceof WorldLoadError);
    assert.equal(error.reason, 'too-large');
    assert.match(error.message, /too large|at least/);
    assert.match(error.message, /can hold about/);
    return true;
  });
});

test('a declared length past the budget is refused before the body is read', async () => {
  const original = globalThis.fetch;
  let pulled = 0;
  globalThis.fetch = async () =>
    new Response(
      new ReadableStream({
        pull(controller) {
          pulled++;
          controller.enqueue(new TextEncoder().encode('{'));
        },
      }),
      { headers: { 'content-length': String(10 * 1024 * 1024) } },
    );
  try {
    await assert.rejects(loadWorld('worlds/huge.json', 1024 * 1024), (error: unknown) => {
      assert.ok(error instanceof WorldLoadError);
      assert.equal(error.reason, 'too-large');
      assert.match(error.message, /worlds\/huge\.json is 10 MB/);
      return true;
    });
    // The stream may prefetch a chunk on construction, but the loader reads none of it.
    assert.ok(pulled <= 1);
  } finally {
    globalThis.fetch = original;
  }
});

test('a page that is not JSON fails as unreadable and says what it found', async () => {
  await assert.rejects(loadWorld(dataUrl('<!DOCTYPE html><html><body>Not found</body></html>')), (error: unknown) => {
    assert.ok(error instanceof WorldLoadError);
    assert.equal(error.reason, 'malformed');
    assert.match(error.message, /expected a JSON object at its first byte, found "<!DOCTYPE html>/);
    return true;
  });
});

test('a truncated world says it was cut short', async () => {
  const text = JSON.stringify({ schemaVersion: 66, events: [{ id: 1 }, { id: 2 }] });
  await assert.rejects(loadWorld(dataUrl(text.slice(0, -10))), (error: unknown) => {
    assert.ok(error instanceof WorldLoadError);
    assert.equal(error.reason, 'malformed');
    assert.match(error.message, /ends early/);
    return true;
  });
});

test('a schema outside the readable range is refused on its first bytes', async () => {
  // The body after the version is not even JSON: the refusal has to come before it is read.
  await assert.rejects(loadWorld(dataUrl(`{"schemaVersion":9999,"events":[${'@'.repeat(1000)}`)), SchemaMismatchError);
  await assert.rejects(loadWorld(dataUrl(`{"schemaVersion":3,"events":[${'@'.repeat(1000)}`)), SchemaMismatchError);
});

test('a file with no schema version is still refused as a schema mismatch', async () => {
  await assert.rejects(loadWorld(dataUrl('{"events":[]}')), SchemaMismatchError);
});
