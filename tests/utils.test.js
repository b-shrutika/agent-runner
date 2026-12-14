const { test } = require('node:test');
const assert = require('node:assert');
const Utils = require('../worker/utils');

test('withTimeout rejects when the promise is too slow', async () => {
  await assert.rejects(Utils.withTimeout(Utils.sleep(500), 50), /timed out/);
});

test('withTimeout resolves when the promise is fast', async () => {
  const value = await Utils.withTimeout(Promise.resolve('ok'), 500);
  assert.strictEqual(value, 'ok');
});
