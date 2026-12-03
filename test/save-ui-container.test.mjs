import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SaveStateManager, createSaveUI } from '../dist/index.js';
import { createDocument, createStorage, element, mockGlobal } from './helpers.mjs';

test('Quick UI finds the container by ID and enables Load for an existing save', t => {
  mockGlobal(t, 'localStorage', createStorage());
  const document = createDocument();
  mockGlobal(t, 'document', document);
  const controls = element();
  controls.id = 'controls';
  document.body.appendChild(controls);
  const manager = new SaveStateManager('quest', { showToasts: false });
  const state = { score: 42 };
  assert.equal(manager.save(state), true);

  const restored = [];
  const buttons = createSaveUI(manager, () => assert.fail('Load called getState'),
    saved => restored.push(saved), 'controls');
  assert.ok(controls.contains(buttons.saveBtn));
  assert.ok(controls.contains(buttons.loadBtn));
  assert.equal(buttons.loadBtn.disabled, false);
  buttons.loadBtn.onclick();
  assert.deepEqual(restored, [state]);
});

test('Quick UI returns null when the container ID does not exist', t => {
  mockGlobal(t, 'document', createDocument());
  const manager = new SaveStateManager('quest', { showToasts: false });
  assert.equal(createSaveUI(manager, () => ({}), () => {}, 'missing'), null);
});
