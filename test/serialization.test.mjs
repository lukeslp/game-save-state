import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inspect } from 'node:util';
import { SaveStateManager } from '../dist/index.js';
import { assertIsoTimestamp, createStorage, mockGlobal } from './helpers.mjs';

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), seed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

function randomInt(random, limit) {
  return Math.floor(random() * limit);
}

function randomState(random, depth) {
  const kind = randomInt(random, depth === 0 ? 4 : 8);
  const child = () => randomState(random, depth - 1);
  const children = build => Array.from({ length: randomInt(random, 4) }, build);

  switch (kind) {
    case 0: {
      const magnitude = randomInt(random, 5000) + 1;
      const numbers = [0, magnitude, -magnitude, magnitude + 0.25, -magnitude - 0.75];
      return numbers[randomInt(random, numbers.length)];
    }
    case 1: {
      const strings = ['', '旅の🐉', 'a "quote"\non another line', `item-${randomInt(random, 1000)}`];
      return strings[randomInt(random, strings.length)];
    }
    case 2:
      return randomInt(random, 2) === 1;
    case 3:
      return null;
    case 4:
      return children(child);
    case 5:
      return Object.fromEntries(children((_, index) => [`field-${randomInt(random, 10)}-${index}`, child()]));
    case 6:
      return new Set(children(child));
    case 7:
      return new Map(children(() => [child(), child()]));
  }
}

function runProperty(seed, check) {
  const random = mulberry32(seed);
  for (let index = 0; index < 300; index++) {
    let state = randomState(random, 5);
    // Guarantee deep collection combinations and empty collections in both runs.
    if (index % 10 === 0) {
      state = {
        party: [new Set([new Map([
          ['inventory', new Set(['last', 'first', state])],
          ['details', { data: randomState(random, 3) }],
        ])])],
        emptySet: new Set(),
        emptyMap: new Map(),
      };
    }
    const input = inspect(state, { depth: null, maxArrayLength: null, maxStringLength: null });
    check(state, `seed 0x${seed.toString(16)}, case ${index}\ninput ${input}`);
  }
}

function assertRestored(actual, expected, input, path = '$') {
  const message = `${input}\npath ${path}`;
  if (expected instanceof Set || expected instanceof Map) {
    const type = expected instanceof Set ? Set : Map;
    assert.ok(actual instanceof type, `expected a ${type.name}\n${message}`);
    assert.equal(actual.size, expected.size, message);
    // Deep equality treats Set members and Map entries as unordered.
    assertRestored([...actual], [...expected], input, path);
  } else if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual), message);
    assert.equal(actual.length, expected.length, message);
    expected.forEach((value, index) => assertRestored(actual[index], value, input, `${path}[${index}]`));
  } else if (expected !== null && typeof expected === 'object') {
    assert.ok(actual !== null && typeof actual === 'object', message);
    assert.equal(Object.getPrototypeOf(actual), Object.prototype, message);
    assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort(), message);
    for (const [key, value] of Object.entries(expected)) {
      assertRestored(actual[key], value, input, `${path}.${key}`);
    }
  } else {
    assert.deepEqual(actual, expected, message);
  }
}

function storageState(state) {
  if (state instanceof Set) {
    return { __type: 'Set', data: Array.from(state, storageState) };
  }
  if (state instanceof Map) {
    return { __type: 'Map', data: Array.from(state, ([key, value]) => [storageState(key), storageState(value)]) };
  }
  if (Array.isArray(state)) return state.map(storageState);
  if (state !== null && typeof state === 'object') {
    return Object.fromEntries(Object.entries(state).map(([key, value]) => [key, storageState(value)]));
  }
  return state;
}

test('seeded save/load restores nested state and collection insertion order', t => {
  mockGlobal(t, 'localStorage', createStorage());
  const manager = new SaveStateManager('quest', { showToasts: false });
  runProperty(0x5a4e5a7e, (state, message) => {
    assert.equal(manager.save(state), true, message);
    const loaded = manager.load();
    assert.ok(loaded, message);
    assertRestored(loaded.state, state, message);
  });
});

test('seeded export/import matches the storage format and restores state on fresh storage', t => {
  mockGlobal(t, 'localStorage', createStorage());
  runProperty(0x1a2b3c4d, (state, message) => {
    globalThis.localStorage = createStorage();
    const source = new SaveStateManager('quest', { showToasts: false, version: '2.0' });
    assert.equal(source.save(state), true, message);
    const json = source.export();
    assert.equal(typeof json, 'string', message);
    let payload;
    assert.doesNotThrow(() => { payload = JSON.parse(json); }, message);
    assert.ok(payload && typeof payload === 'object', message);
    assert.deepEqual(payload.state, storageState(state), message);
    assert.ok(payload.meta && typeof payload.meta === 'object', message);
    assertIsoTimestamp(payload.meta.savedAt, message);
    assert.equal(payload.meta.version, '2.0', message);

    globalThis.localStorage = createStorage();
    const target = new SaveStateManager('quest', { showToasts: false });
    assert.equal(target.hasSave(), false, message);
    assert.equal(target.import(json), true, message);
    const loaded = target.load();
    assert.ok(loaded, message);
    assertRestored(loaded.state, state, message);
    assert.deepEqual(loaded.meta, payload.meta, message);
  });
});
