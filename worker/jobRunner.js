const Job = require('../shared/models/Job');
const Step = require('../shared/models/Step');
const { JOB_STATUS, STEP_STATUS } = require('../shared/constants');
const StepExecutor = require('./stepExecutor');
const Utils = require('./utils');

class JobRunner {
  constructor(workerId) {
    this.workerId = workerId;
  }

  async run(jobId) {
    const job = await Job.findById(jobId);
    if (!job) return;

    console.log(`[${this.workerId}] started job ${jobId}`);
    await Job.updateOne({ _id: jobId }, { status: JOB_STATUS.RUNNING });

    const steps = await Step.find({ jobId, status: { $ne: STEP_STATUS.DONE } }).sort({ index: 1 });

    for (const step of steps) {
      const outcome = await this.runStep(step);
      if (outcome === 'failed') {
        await this.finish(jobId, JOB_STATUS.FAILED, `step ${step.index} failed: ${step.error}`);
        console.log(`[${this.workerId}] job ${jobId} FAILED`);
        return;
      }
    }

    await this.finish(jobId, JOB_STATUS.DONE);
    console.log(`[${this.workerId}] job ${jobId} done`);
  }

  async finish(jobId, status, error = null) {
    await Job.updateOne({ _id: jobId }, { status, error });
  }

    async runStep(step) {
    while (step.attempts < step.maxAttempts) {
      step.status = STEP_STATUS.RUNNING;
      step.attempts += 1;
      await step.save();

      try {
        step.result = await Utils.withTimeout(StepExecutor.execute(step), step.timeoutMs);
        step.status = STEP_STATUS.DONE;
        step.error = null;
        await step.save();
        return 'done';
      } catch (err) {
        step.error = err.message;
        step.status = STEP_STATUS.PENDING;
        await step.save();
        console.log(`[${this.workerId}] step ${step.index} attempt ${step.attempts} failed: ${err.message}`);
        if (step.attempts >= step.maxAttempts) break;
        await Utils.sleep(1000 * 2 ** (step.attempts - 1));
      }
    }

    step.status = STEP_STATUS.FAILED;
    await step.save();
    return 'failed';
  }

}

module.exports = JobRunner;
