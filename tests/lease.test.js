const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert');
const TestDb = require('./setup');
const Job = require('../shared/models/Job');
const redis = require('../shared/redis');
const { QUEUE_KEY } = require('../shared/constants');
const JobRunner = require('../worker/jobRunner');
const Reaper = require('../worker/reaper');

before(() => TestDb.connect());
beforeEach(() => TestDb.clear());
after(async () => {
  await TestDb.close();
  await redis.quit();
});

const wait = [{ type: 'wait', payload: { ms: 10 } }];

test('only one worker can claim a queued job', async () => {
  const job = await TestDb.makeJob(wait);
  const results = await Promise.all([
    new JobRunner('a').claim(job._id),
    new JobRunner('b').claim(job._id)
  ]);
  assert.strictEqual(results.filter(Boolean).length, 1);
});

test('a job with a live lease cannot be claimed', async () => {
  const job = await TestDb.makeJob(wait, {
    status: 'running',
    leaseOwner: 'a',
    leaseExpiresAt: new Date(Date.now() + 60000)
  });
  assert.strictEqual(await new JobRunner('b').claim(job._id), null);
});

test('a job with an expired lease can be claimed by another worker', async () => {
  const job = await TestDb.makeJob(wait, {
    status: 'running',
    leaseOwner: 'a',
    leaseExpiresAt: new Date(Date.now() - 1000)
  });
  const claimed = await new JobRunner('b').claim(job._id);
  assert.ok(claimed);
  assert.strictEqual(claimed.leaseOwner, 'b');
});

test('the reaper requeues a job whose lease expired', async () => {
  const job = await TestDb.makeJob(wait, {
    status: 'running',
    leaseOwner: 'dead-worker',
    leaseExpiresAt: new Date(Date.now() - 1000)
  });

  await new Reaper('test').sweep();

  const saved = await Job.findById(job._id);
  assert.strictEqual(saved.status, 'queued');
  assert.strictEqual(saved.leaseOwner, null);
  await redis.lrem(QUEUE_KEY, 0, job._id.toString());
});
