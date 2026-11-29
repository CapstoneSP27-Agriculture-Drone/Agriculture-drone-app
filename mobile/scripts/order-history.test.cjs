const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../src/hooks/use-order-history.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;

function harness() {
  const slots = [], requests = [];
  let index = 0, activeFocus, cleanup, pendingFocus;
  const react = {
    useRef: (initial) => { const i = index++; return slots[i] ??= { current: initial }; },
    useState: (initial) => {
      const i = index++;
      slots[i] ??= { value: initial };
      return [slots[i].value, (next) => { slots[i].value = typeof next === 'function' ? next(slots[i].value) : next; }];
    },
    useCallback: (fn, deps) => {
      const i = index++, previous = slots[i];
      if (!previous || deps.some((value, j) => value !== previous.deps[j])) slots[i] = { fn, deps };
      return slots[i].fn;
    },
  };
  const exports = {};
  vm.runInNewContext(compiled, { exports, require: (id) => ({
    react,
    'expo-router': { useFocusEffect: (fn) => { if (fn !== activeFocus) pendingFocus = fn; } },
    '../api/orders': { listOrderHistory: (page, status) => new Promise((resolve, reject) => requests.push({ page, status, resolve, reject })) },
  })[id] });
  return {
    requests,
    render(status) {
      index = 0;
      const result = exports.useOrderHistory(status);
      if (pendingFocus) { cleanup?.(); activeFocus = pendingFocus; pendingFocus = null; cleanup = activeFocus(); }
      return result;
    },
    blur() { cleanup?.(); },
  };
}
const settle = async () => { await Promise.resolve(); await Promise.resolve(); };
const item = (id) => ({ id, orderCode: id });

test('loads one page at a time and deduplicates rows shifted by newly inserted orders', async () => {
  const h = harness(); h.render();
  h.requests[0].resolve({ items: [item('a')], page: 0, hasNext: true }); await settle();
  let state = h.render();
  state.loadMore(); state.loadMore();
  assert.equal(h.requests.length, 2);
  assert.equal(h.requests[1].page, 1);
  h.requests[1].resolve({ items: [item('a'), item('b')], page: 1, hasNext: false }); await settle();
  state = h.render();
  assert.equal(state.items.map((row) => row.id).join(','), 'a,b');
  state.loadMore(); assert.equal(h.requests.length, 2);
});

test('late responses from an old filter cannot replace the current filter', async () => {
  const h = harness(); h.render();
  assert.equal(h.render('COMPLETED').items, null);
  h.requests[1].resolve({ items: [item('completed')], page: 0, hasNext: false }); await settle();
  h.requests[0].resolve({ items: [item('old-filter')], page: 0, hasNext: true }); await settle();
  const state = h.render('COMPLETED');
  assert.equal(state.items[0].id, 'completed');
  assert.equal(state.hasNext, false);
});

test('leaving the screen ignores late results; failed first pages can be retried', async () => {
  const h = harness(); h.render();
  h.requests[0].reject(new Error('network')); await settle();
  let state = h.render(); assert.ok(state.error);
  state.refresh(); h.blur();
  h.requests[1].resolve({ items: [item('late')], page: 0, hasNext: false }); await settle();
  state = h.render(); assert.equal(state.items, null);
});
