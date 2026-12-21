const fs = require('node:fs');
const os = require('node:os');
const gracefulFs = require('graceful-fs');
const { getDefaultConfig } = require('expo/metro-config');

// Patch callback/sync fs methods to queue instead of failing with EMFILE on Windows.
gracefulFs.gracefulify(fs);

// Throttle fs.promises file-descriptor bursts (used by Expo's BinaryFileStore & Metro Transformer)
// when FallbackWatcher holds thousands of directory handles on Windows without Watchman.
if (os.platform() === 'win32') {
  const MAX_CONCURRENT_IO = 128;
  const MAX_RETRIES = 20;
  let active = 0;
  const queue = [];

  const acquire = () =>
    active < MAX_CONCURRENT_IO
      ? (active++, Promise.resolve())
      : new Promise((resolve) => queue.push(resolve));

  const release = () => {
    const next = queue.shift();
    if (next) {
      next();
    } else {
      active--;
    }
  };

  const wrapPromiseFn = (fn) =>
    async function (...args) {
      await acquire();
      try {
        for (let attempt = 0; ; attempt++) {
          try {
            return await fn.apply(this, args);
          } catch (err) {
            if (
              err &&
              (err.code === 'EMFILE' || err.code === 'ENFILE') &&
              attempt < MAX_RETRIES
            ) {
              await new Promise((r) => setTimeout(r, 15 * (attempt + 1)));
              continue;
            }
            throw err;
          }
        }
      } finally {
        release();
      }
    };

  for (const method of ['readFile', 'writeFile', 'open', 'stat', 'lstat', 'readdir']) {
    if (typeof fs.promises[method] === 'function') {
      fs.promises[method] = wrapPromiseFn(fs.promises[method]);
    }
  }
}

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

if (os.platform() === 'win32') {
  config.maxWorkers = 2;
}

module.exports = config;
