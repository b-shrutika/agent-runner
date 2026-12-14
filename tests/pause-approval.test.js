const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert');
const TestDb = require('./setup');
const Job = require('../shared/models/Job');
const Step = require('../shared/models/Step');
const Email = require('../shared/models/Email');
const JobRunner = require('../worker/jobRunner');

before(() => TestDb.connect());
beforeEach(() => TestDb.clear());
after(() => TestDb.close());

test('a job parks at an approval step and does not run the steps after it', async () => {
  const job = await TestDb.makeJob([
    { type: 'wait', payload: { ms: 10 } },
    { type: 'approval' },
    { type: 'send_email', payload: { to: 'a@b.com', subject: 's', body: 'b' } }
  ]);

  await new JobRunner('w').run(job._id.toString());

  const saved = await Job.findById(job._id);
  const steps = await Step.find({ jobId: job._id }).sort({ index: 1 });
  assert.strictEqual(saved.status, 'waiting_approval');
  assert.strictEqual(saved.leaseOwner, null);
  assert.deepStrictEqual(steps.map((s) => s.status), ['done', 'pending', 'pending']);
  assert.strictEqual(await Email.countDocuments(), 0);
});

test('a pause request stops the job before the next step', async () => {
  const job = await TestDb.makeJob([{ type: 'wait', payload: { ms: 10 } }], {
    pauseRequested: true
  });

  await new JobRunner('w').run(job._id.toString());

  const saved = await Job.findById(job._id);
  const step = await Step.findOne({ jobId: job._id });
  assert.strictEqual(saved.status, 'paused');
  assert.strictEqual(saved.pauseRequested, false);
  assert.strictEqual(step.status, 'pending');
});
