const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/hooks/use-partner-location.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const position = { coords: { latitude: 10.87, longitude: 106.8 } };

function harness(overrides = {}, enabled = true) {
  const timers = new Map();
  const calls = [];
  const location = {
    Accuracy: { Balanced: 3 },
    getForegroundPermissionsAsync: async () => ({ status: 'granted' }),
    requestForegroundPermissionsAsync: () => { throw Error('Accept must never ask for permission'); },
    getLastKnownPositionAsync: async (options) => { calls.push(['cached', options]); return null; },
    getCurrentPositionAsync: async (options) => { calls.push(['fresh', options]); return position; },
    ...overrides,
  };
  const exports = {};
  vm.runInNewContext(compiled, {
    exports, process: { env: { EXPO_PUBLIC_PARTNER_GPS: enabled ? 'on' : 'off' } },
    require: (id) => ({ react: {}, 'react-native': {}, 'expo-location': location, '../api/partner': {} })[id],
    setTimeout: (fn, ms) => { const timer = { ms }; timers.set(timer, fn); return timer; },
    clearTimeout: (timer) => timers.delete(timer),
  });
  return { read: exports.currentPartnerPositionForAccept, timers, calls };
}

test('uses a sufficiently fresh cached fix without requesting another GPS fix', async () => {
  let options;
  const h = harness({ getLastKnownPositionAsync: async (value) => { options = value; return position; } });
  const result = await h.read();
  assert.equal(result.lat, 10.87);
  assert.equal(options.maxAge, 15000);
  assert.equal(options.requiredAccuracy, 100);
  assert.equal(h.calls.length, 0);
  assert.equal(h.timers.size, 0);
});

test('fetches a fresh fix if there is no usable cached position', async () => {
  const h = harness();
  assert.equal((await h.read()).lng, 106.8);
  assert.equal(h.calls[1][0], 'fresh');
  assert.equal(h.calls[1][1].mayShowUserSettingsDialog, false);
});

test('a stuck GPS request cannot delay acceptance beyond its 1500ms budget', async () => {
  const h = harness({ getCurrentPositionAsync: () => new Promise(() => {}) });
  const request = h.read();
  const [timer, fire] = [...h.timers][0];
  assert.equal(timer.ms, 1500);
  fire();
  assert.equal(await request, null);
  assert.equal(h.timers.size, 0);
});

test('denied permission falls back to the saved server position without opening a prompt', async () => {
  const h = harness({ getForegroundPermissionsAsync: async () => ({ status: 'denied' }) });
  assert.equal(await h.read(), null);
  assert.equal(h.calls.length, 0);
});

test('location errors and disabled GPS both permit the server fallback', async () => {
  const h = harness({ getCurrentPositionAsync: async () => { throw Error('GPS unavailable'); } });
  assert.equal(await h.read(), null);
  const disabled = harness({}, false);
  assert.equal(await disabled.read(), null);
  assert.equal(disabled.timers.size, 0);
});
