import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SaveStateManager, createSaveUI } from '../dist/index.js';

// A minimal DOM keeps this regression runnable without browser dependencies.
function element() {
  return { children: [], style: {}, setAttribute() {}, appendChild(child) { this.children.push(child); } };
}

test('a successful first save enables Load and restores the saved state', () => {
  const stored = new Map();
  globalThis.localStorage = {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
    removeItem: key => stored.delete(key),
  };
  globalThis.document = { createElement: element };
  const manager = new SaveStateManager('test', { showToasts: false });
  let current = { score: 42, items: new Set(['key']), stats: new Map([['lives', 3]]) };
  const buttons = createSaveUI(manager, () => current, saved => { current = saved; }, element());
  assert.equal(buttons.loadBtn.disabled, true);
  buttons.saveBtn.onclick();
  assert.equal(buttons.loadBtn.disabled, false);
  current = { score: 0 };
  buttons.loadBtn.onclick();
  assert.equal(current.score, 42);
  assert.deepEqual(current.items, new Set(['key']));
  assert.deepEqual(current.stats, new Map([['lives', 3]]));
});

test('a failed save keeps Load disabled', () => {
  globalThis.document = { createElement: element };
  const manager = { hasSave: () => false, save: () => false };
  const buttons = createSaveUI(manager, () => ({}), () => {}, element());
  buttons.saveBtn.onclick();
  assert.equal(buttons.loadBtn.disabled, true);
});

test('invalid imports preserve the previous save', () => {
  const stored = new Map();
  globalThis.localStorage = {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
  };
  const manager = new SaveStateManager('import-test', { showToasts: false });
  const state = { score: 42, items: new Set(['key']), stats: new Map([['lives', 3]]) };
  assert.equal(manager.save(state), true);
  const previous = manager.export();
  const meta = manager.getMeta();
  const invalid = [
    '{', '{}', 'null', '[]', '42',
    JSON.stringify({ meta }),
    ...[undefined, null, [], {}, { savedAt: meta.savedAt },
      { savedAt: 123, version: '1.0' },
      { savedAt: 'invalid', version: '1.0' },
      { savedAt: meta.savedAt, version: 1 }]
      .map(meta => JSON.stringify({ state: {}, meta })),
    ...[
      { __type: 'Set' },
      { __type: 'Set', data: {} },
      { __type: 'Map', data: {} },
      { __type: 'Map', data: [null] },
      { __type: 'Map', data: ['ab'] },
      { __type: 'Map', data: [['key']] },
      { __type: 'Map', data: [['key', 1, 2]] },
      { __type: 'Set', data: [{ __type: 'Map', data: [1] }] },
      { __type: 'Map', data: [[{ __type: 'Set', data: null }, 1]] },
    ].map(value => JSON.stringify({ state: { nested: [value] }, meta })),
  ];

  const originalError = console.error;
  console.error = () => {};
  try {
    for (const json of invalid) {
      assert.equal(manager.import(json), false, json);
      assert.equal(manager.export(), previous, json);
      assert.deepEqual(manager.load().state, state, json);
    }
  } finally {
    console.error = originalError;
  }
});

test('valid imports round-trip nested collections and JSON state values', () => {
  const stored = new Map();
  globalThis.localStorage = {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
  };
  const source = new SaveStateManager('source', { showToasts: false });
  const target = new SaveStateManager('target', { showToasts: false });
  const states = [
    { items: new Set([new Map([['key', new Set([1, 2])]])]),
      stats: new Map([[new Set(['key']), new Map([['lives', 3]])]]) },
    new Set(), new Map(), [1, null, 'text'], null, false, 0, 'text',
  ];

  for (const state of states) {
    assert.equal(source.save(state, { checkpoint: 'start' }), true);
    const json = source.export();
    assert.equal(target.import(json), true);
    assert.equal(target.export(), json);
    assert.deepEqual(target.load(), source.load());
  }
});
