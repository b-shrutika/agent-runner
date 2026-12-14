const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert');
const TestDb = require('./setup');
const Step = require('../shared/models/Step');
const Email = require('../shared/models/Email');
const StepExecutor = require('../worker/stepExecutor');

before(() => TestDb.connect());
beforeEach(() => TestDb.clear());
after(() => TestDb.close());

test('running the same email step twice sends only one email', async () => {
  const job = await TestDb.makeJob([
    { type: 'send_email', payload: { to: 'a@b.com', subject: 's', body: 'b' } }
  ]);
  const step = await Step.findOne({ jobId: job._id });

  const first = await StepExecutor.execute(step);
  const second = await StepExecutor.execute(step);

  assert.strictEqual(await Email.countDocuments(), 1);
  assert.strictEqual(first.alreadySent, undefined);
  assert.strictEqual(second.alreadySent, true);
});

test('{{prev}} and {{step:N}} are replaced with earlier results', async () => {
  const job = await TestDb.makeJob([
    { type: 'wait' },
    { type: 'send_email', payload: { to: 'a@b.com', subject: 's', body: 'got: {{step:0}}' } }
  ]);
  const first = await Step.findOne({ jobId: job._id, index: 0 });
  first.result = { answer: 'hello' };
  await first.save();

  const second = await Step.findOne({ jobId: job._id, index: 1 });
  await StepExecutor.execute(second);

  const email = await Email.findOne();
  assert.strictEqual(email.body, 'got: hello');
});
