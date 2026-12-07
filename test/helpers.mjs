import assert from 'node:assert/strict';

// Each test can install browser globals and restore their original descriptors.
export function mockGlobal(t, name, value) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, name, original);
    else delete globalThis[name];
  });
}

export function createStorage() {
  const stored = new Map();
  return {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
    removeItem: key => stored.delete(key),
  };
}

export function silenceConsoleErrors(t) {
  const original = console.error;
  console.error = () => {};
  t.after(() => { console.error = original; });
}

export function assertIsoTimestamp(value, message) {
  assert.equal(typeof value, 'string', message);
  const date = new Date(value);
  assert.ok(Number.isFinite(date.getTime()), message);
  // Use the UTC ISO format shown in the README's Storage Format.
  assert.equal(date.toISOString(), value, message);
}

// A minimal DOM keeps the UI and toast tests runnable without browser dependencies.
export function element() {
  return {
    children: [],
    style: {},
    setAttribute() {},
    contains(node) {
      return this === node || this.children.some(child => child.contains(node));
    },
    appendChild(child) {
      this.children.push(child);
      child.parentNode = this;
    },
    remove() {
      const parent = this.parentNode;
      if (parent) {
        parent.children.splice(parent.children.indexOf(this), 1);
        this.parentNode = null;
      }
    },
  };
}

export function createDocument() {
  const head = element();
  const body = element();

  function findById(node, id) {
    if (node.id === id) return node;
    for (const child of node.children) {
      const match = findById(child, id);
      if (match) return match;
    }
    return null;
  }

  return {
    head,
    body,
    createElement: element,
    getElementById: id => findById(head, id) ?? findById(body, id),
  };
}
