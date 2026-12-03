import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SaveStateManager } from '../dist/index.js';
import { createStorage, mockGlobal, silenceConsoleErrors } from './helpers.mjs';

const meta = { savedAt: '2026-01-20T12:00:00.000Z', version: '1.0' };
const withMeta = custom => JSON.stringify({ state: {}, meta: custom });
const withState = state => JSON.stringify({ state, meta });
const withDate = savedAt => withMeta({ ...meta, savedAt });

const invalid = [
  ['invalid JSON', '{'],
  ['empty text', ''],
  ['empty envelope', '{}'],
  ['null envelope', 'null'],
  ['array envelope', '[]'],
  ['number envelope', '42'],
  ['missing state', JSON.stringify({ meta })],
  ['missing meta', withMeta(undefined)],
  ['null meta', withMeta(null)],
  ['array meta', withMeta([])],
  ['empty meta', withMeta({})],
  ['missing savedAt', withMeta({ version: '1.0' })],
  ['non-string savedAt', withDate(123)],
  ['unparseable savedAt', withDate('invalid')],
  ['parseable non-ISO savedAt', withDate('January 20, 2026')],
  ['out-of-range savedAt', withDate('2026-13-45')],
  ['impossible ISO calendar date', withDate('2026-02-30T12:00:00.000Z')],
  ['missing version', withMeta({ savedAt: meta.savedAt })],
  ['non-string version', withMeta({ ...meta, version: 1 })],
  ['Set missing data', withState({ nested: [{ __type: 'Set' }] })],
  ['Set with non-array data', withState({ nested: [{ __type: 'Set', data: {} }] })],
  ['Map with non-array data', withState({ nested: [{ __type: 'Map', data: {} }] })],
  ['Map with null entry', withState({ nested: [{ __type: 'Map', data: [null] }] })],
  ['Map with string entry', withState({ nested: [{ __type: 'Map', data: ['ab'] }] })],
  ['Map with one-element entry', withState({ nested: [{ __type: 'Map', data: [['key']] }] })],
  ['Map with three-element entry', withState({ nested: [{ __type: 'Map', data: [['key', 1, 2]] }] })],
  ['malformed Map inside a nested Set', withState({
    nested: [{ __type: 'Set', data: [{ __type: 'Map', data: [1] }] }],
  })],
  ['malformed Set deep inside a Map key', withState({
    nested: [{ __type: 'Map', data: [[{ __type: 'Set', data: null }, 1]] }],
  })],
];

for (const [reason, json] of invalid) {
  test(`import rejects ${reason} and preserves the previous save`, t => {
    const storage = createStorage();
    mockGlobal(t, 'localStorage', storage);
    silenceConsoleErrors(t);
    const manager = new SaveStateManager('import-test', { showToasts: false });
    const state = { score: 42, items: new Set(['key']), stats: new Map([['lives', 3]]) };
    assert.equal(manager.save(state), true);
    const key = 'game_save_import-test';
    const previous = storage.getItem(key);
    const imported = manager.import(json);
    assert.deepEqual({ imported, stored: storage.getItem(key) }, {
      imported: false,
      stored: previous,
    }, JSON.stringify(json));
    assert.equal(manager.export(), previous, JSON.stringify(json));
    assert.deepEqual(manager.load().state, state, JSON.stringify(json));
  });
}

test('valid imports round-trip nested collections and JSON state values', t => {
  mockGlobal(t, 'localStorage', createStorage());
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

test('a valid import returns true and replaces the existing save', t => {
  mockGlobal(t, 'localStorage', createStorage());
  const manager = new SaveStateManager('quest', { showToasts: false });
  assert.equal(manager.save({ level: 1 }), true);

  const state = { level: 5 };
  assert.equal(manager.import(withState(state)), true);
  assert.deepEqual(manager.load(), { state, meta });
});

for (const savedAt of [
  '2026-01-20T12:00:00.000Z',
  '2026-01-20T12:00:00Z',
  '2026-01-20T12:00:00.5+02:00',
  '2028-02-29T23:59:59.999-08:00',
  '2026-12-31T00:00:00.000000Z',
  // Date.prototype.toISOString writes years outside 0000-9999 with a sign and six digits.
  '+010000-01-01T00:00:00.000Z',
  '-000001-12-31T23:59:59.999Z',
]) {
  test(`a valid import accepts the ISO timestamp ${savedAt}`, t => {
    mockGlobal(t, 'localStorage', createStorage());
    const manager = new SaveStateManager('timestamps', { showToasts: false });
    assert.equal(manager.import(withDate(savedAt)), true);
    assert.equal(manager.getMeta().savedAt, savedAt);
  });
}

for (const [reason, savedAt] of [
  ['a leap day in a non-leap year', '2026-02-29T00:00:00.000Z'],
  ['day 31 of a 30-day month', '2026-04-31T00:00:00.000Z'],
  ['hour 24', '2026-01-20T24:00:00.000Z'],
  ['minute 60', '2026-01-20T12:60:00.000Z'],
  ['a missing time zone', '2026-01-20T12:00:00.000'],
  ['a date without a time', '2026-01-20'],
  ['a numeric timestamp string', '1768910400000'],
]) {
  test(`import rejects ${reason} as savedAt and preserves the previous save`, t => {
    const storage = createStorage();
    mockGlobal(t, 'localStorage', storage);
    silenceConsoleErrors(t);
    const manager = new SaveStateManager('timestamps', { showToasts: false });
    assert.equal(manager.save({ level: 1 }), true);
    const previous = storage.getItem('game_save_timestamps');
    assert.equal(manager.import(withDate(savedAt)), false);
    assert.equal(storage.getItem('game_save_timestamps'), previous);
  });
}
