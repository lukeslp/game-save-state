import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SaveStateManager } from '../dist/index.js';
import { createDocument, createStorage, mockGlobal } from './helpers.mjs';

function setup(t) {
  const document = createDocument();
  mockGlobal(t, 'document', document);
  mockGlobal(t, 'localStorage', createStorage());
  let now = 0;
  const scheduled = [];
  mockGlobal(t, 'setTimeout', (callback, delay) => {
    scheduled.push({ callback, due: now + delay });
  });

  return {
    body: document.body,
    tick(milliseconds) {
      now += milliseconds;
      for (const timer of scheduled.filter(timer => timer.due <= now)) {
        scheduled.splice(scheduled.indexOf(timer), 1);
        timer.callback();
      }
    },
  };
}

test('showToasts defaults to true', t => {
  const { body } = setup(t);
  const manager = new SaveStateManager('quest');
  assert.equal(manager.save({ level: 5 }), true);
  assert.equal(body.children.length, 1);
});

test('showToasts false suppresses notifications', t => {
  const { body } = setup(t);
  const manager = new SaveStateManager('quest', { showToasts: false });
  assert.equal(manager.save({ level: 5 }), true);
  assert.equal(body.children.length, 0);
});

test('a toast is removed after the default 2000 ms', t => {
  const { body, tick } = setup(t);
  const manager = new SaveStateManager('quest');
  assert.equal(manager.save({ level: 5 }), true);
  tick(1999);
  assert.equal(body.children.length, 1);
  tick(1);
  assert.equal(body.children.length, 0);
});

test('a toast is removed after the configured duration', t => {
  const { body, tick } = setup(t);
  const manager = new SaveStateManager('quest', { showToasts: true, toastDuration: 125 });
  assert.equal(manager.save({ level: 5 }), true);
  tick(124);
  assert.equal(body.children.length, 1);
  tick(1);
  assert.equal(body.children.length, 0);
});
