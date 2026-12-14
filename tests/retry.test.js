const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert');
const TestDb = require('./setup');
const Job = require('../shared/models/Job');
const Step = require('../shared/models/Step');
const JobRunner = require('../worker/jobRunner');

before(() => TestDb.connect());
beforeEach(() => TestDb.clear());
after(() => TestDb.close());

test('a step is retried and the job fails after max attempts', async () => {
  const job = await TestDb.makeJob([
    { type: 'flaky', payload: { failRate: 1 }, maxAttempts: 2 }
  ]);

  await new JobRunner('test-worker').run(job._id.toString());

  const savedJob = await Job.findById(job._id);
  const step = await Step.findOne({ jobId: job._id });
  assert.strictEqual(savedJob.status, 'failed');
  assert.strictEqual(step.attempts, 2);
  assert.strictEqual(step.status, 'failed');
});

test('a normal job finishes and every step is done', async () => {
  const job = await TestDb.makeJob([
    { type: 'wait', payload: { ms: 10 } },
    { type: 'wait', payload: { ms: 10 } }
  ]);

  await new JobRunner('test-worker').run(job._id.toString());

  const savedJob = await Job.findById(job._id);
  const steps = await Step.find({ jobId: job._id });
  assert.strictEqual(savedJob.status, 'done');
  assert.ok(steps.every((s) => s.status === 'done'));
});
