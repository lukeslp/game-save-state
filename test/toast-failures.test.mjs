import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SaveStateManager } from '../dist/index.js';
import { createDocument, createStorage, mockGlobal } from './helpers.mjs';

// A script that runs in <head> sees document.body === null. Notifications are
// best-effort, so they must not change what save() and import() return.
function setup(t) {
  const storage = createStorage();
  mockGlobal(t, 'localStorage', storage);
  const document = createDocument();
  document.body = null;
  mockGlobal(t, 'document', document);
  const originalWarn = console.warn;
  const originalError = console.error;
  console.warn = () => {};
  console.error = () => {};
  t.after(() => {
    console.warn = originalWarn;
    console.error = originalError;
  });
  return { storage, manager: new SaveStateManager('toast-failure') };
}

const meta = { savedAt: '2026-01-20T12:00:00.000Z', version: '1.0' };

test('save returns true and stores the state when the toast cannot be shown', t => {
  const { storage, manager } = setup(t);
  assert.equal(manager.save({ level: 8 }), true);
  assert.deepEqual(manager.load().state, { level: 8 });
  assert.ok(storage.getItem('game_save_toast-failure'));
});

test('a valid import returns true when the toast cannot be shown', t => {
  const { manager } = setup(t);
  assert.equal(manager.import(JSON.stringify({ state: { level: 9 }, meta })), true);
  assert.deepEqual(manager.load().state, { level: 9 });
});

test('an invalid import returns false, not an exception, when the toast cannot be shown', t => {
  const { manager } = setup(t);
  assert.equal(manager.save(1), true);
  assert.equal(manager.import('{'), false);
  assert.equal(manager.load().state, 1);
});

test('clear still removes the save when the toast cannot be shown', t => {
  const { manager } = setup(t);
  assert.equal(manager.save(1), true);
  assert.doesNotThrow(() => manager.clear());
  assert.equal(manager.hasSave(), false);
});
