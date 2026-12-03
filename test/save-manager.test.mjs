import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SaveStateManager } from '../dist/index.js';
import { assertIsoTimestamp, createStorage, mockGlobal, silenceConsoleErrors } from './helpers.mjs';

function setup(t, options) {
  const storage = createStorage();
  mockGlobal(t, 'localStorage', storage);
  const manager = new SaveStateManager('quest', { showToasts: false, ...options });
  return { manager, storage };
}

test('the default storage key is game_save_ followed by the game ID', t => {
  const { manager, storage } = setup(t);
  manager.save({ level: 5 });
  assert.deepEqual(JSON.parse(storage.getItem('game_save_quest')).state, { level: 5 });
});

test('a custom key prefix is concatenated with the game ID', t => {
  const { manager, storage } = setup(t, { keyPrefix: 'myapp:' });
  manager.save({ level: 5 });
  assert.deepEqual(JSON.parse(storage.getItem('myapp:quest')).state, { level: 5 });
  assert.equal(storage.getItem('game_save_quest'), null);
});

test('the default save version is 1.0', t => {
  const { manager } = setup(t);
  manager.save({ level: 5 });
  assert.equal(manager.getMeta().version, '1.0');
});

test('a custom save version is recorded in metadata', t => {
  const { manager } = setup(t, { version: '2.0' });
  manager.save({ level: 5 });
  assert.equal(manager.getMeta().version, '2.0');
});

test('managers for different game IDs keep independent saves', t => {
  const { manager: first } = setup(t);
  const second = new SaveStateManager('another-quest', { showToasts: false });
  first.save({ level: 5 });
  assert.equal(second.load(), null);
  second.save({ level: 2 });
  assert.deepEqual(first.load().state, { level: 5 });
  assert.deepEqual(second.load().state, { level: 2 });
});

test('save returns true on success', t => {
  const { manager } = setup(t);
  assert.equal(manager.save({ level: 5 }), true);
});

test('save returns false when storage throws a quota error', t => {
  const { manager, storage } = setup(t);
  silenceConsoleErrors(t);
  storage.setItem = () => {
    const error = new Error('Storage quota exceeded');
    error.name = 'QuotaExceededError';
    throw error;
  };
  assert.equal(manager.save({ level: 5 }), false);
});

test('load returns null when there is no save', t => {
  const { manager } = setup(t);
  assert.equal(manager.load(), null);
});

test('load returns null when the stored text is corrupt JSON', t => {
  const { manager, storage } = setup(t);
  silenceConsoleErrors(t);
  storage.setItem('game_save_quest', '{');
  assert.equal(manager.load(), null);
});

test('hasSave reports whether a save exists', t => {
  const { manager } = setup(t);
  assert.equal(manager.hasSave(), false);
  manager.save({ level: 5 });
  assert.equal(manager.hasSave(), true);
});

test('getMeta returns null when there is no save', t => {
  const { manager } = setup(t);
  assert.equal(manager.getMeta(), null);
});

test('getMeta returns the custom metadata supplied to save', t => {
  const { manager } = setup(t);
  const custom = { checkpoint: 'boss-battle', playtime: 3600 };
  manager.save({ level: 5 }, custom);
  const { checkpoint, playtime } = manager.getMeta();
  assert.deepEqual({ checkpoint, playtime }, custom);
});

test('savedAt is a valid ISO timestamp', t => {
  const { manager } = setup(t);
  manager.save({ level: 5 });
  assertIsoTimestamp(manager.getMeta().savedAt);
});

test('conflicting custom metadata preserves the required timestamp and configured version', t => {
  const { manager } = setup(t, { version: '2.0' });
  // The README does not define collision handling. The current policy keeps the generated fields.
  assert.equal(manager.save({ level: 5 }, { savedAt: 'invalid', version: 'custom' }), true);
  const meta = manager.getMeta();
  assertIsoTimestamp(meta.savedAt);
  assert.equal(meta.version, '2.0');
});

test('clear removes the game save and leaves other storage keys alone', t => {
  const { manager, storage } = setup(t);
  manager.save({ level: 5 });
  storage.setItem('game_save_other', 'another save');
  storage.setItem('settings', 'dark mode');
  manager.clear();
  assert.equal(manager.hasSave(), false);
  assert.equal(storage.getItem('game_save_quest'), null);
  assert.equal(storage.getItem('game_save_other'), 'another save');
  assert.equal(storage.getItem('settings'), 'dark mode');
});

test('export returns null when there is no save', t => {
  const { manager } = setup(t);
  assert.equal(manager.export(), null);
});
