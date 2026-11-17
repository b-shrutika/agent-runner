const Job = require('../shared/models/Job');
const Step = require('../shared/models/Step');
const {
  JOB_STATUS,
  STEP_STATUS,
  LEASE_MS,
  HEARTBEAT_MS
} = require('../shared/constants');
const StepExecutor = require('./stepExecutor');
const Utils = require('./utils');

class JobRunner {
  constructor(workerId) {
    this.workerId = workerId;
    this.leaseLost = false;
    this.heartbeat = null;
  }

  async claim(jobId) {
    const now = new Date();
    return Job.findOneAndUpdate(
      {
        _id: jobId,
        $or: [
          { status: JOB_STATUS.QUEUED },
          { status: JOB_STATUS.RUNNING, leaseExpiresAt: { $lt: now } }
        ]
      },
      {
        status: JOB_STATUS.RUNNING,
        leaseOwner: this.workerId,
        leaseExpiresAt: new Date(now.getTime() + LEASE_MS)
      },
      { new: true }
    );
  }

  startHeartbeat(jobId) {
    this.leaseLost = false;
    this.heartbeat = setInterval(async () => {
      try {
        const res = await Job.updateOne(
          { _id: jobId, leaseOwner: this.workerId, status: JOB_STATUS.RUNNING },
          { leaseExpiresAt: new Date(Date.now() + LEASE_MS) }
        );
        if (res.matchedCount === 0) {
          this.leaseLost = true;
          console.log(`[${this.workerId}] lost lease on ${jobId}`);
        }
      } catch (err) {
        console.error(`[${this.workerId}] heartbeat error:`, err.message);
      }
    }, HEARTBEAT_MS);
  }

  stopHeartbeat() {
    clearInterval(this.heartbeat);
    this.heartbeat = null;
  }

  async isPauseRequested(jobId) {
    const job = await Job.findById(jobId).select('pauseRequested').lean();
    return !!(job && job.pauseRequested);
  }

  async park(jobId, status, extra = {}) {
    this.stopHeartbeat();
    await Job.updateOne(
      { _id: jobId, leaseOwner: this.workerId },
      { status, leaseOwner: null, leaseExpiresAt: null, ...extra }
    );
  }

  async run(jobId) {
    const job = await this.claim(jobId);
    if (!job) {
      console.log(`[${this.workerId}] skipped ${jobId} (not claimable)`);
      return;
    }

    console.log(`[${this.workerId}] claimed job ${jobId}`);
    this.startHeartbeat(jobId);

    try {
      const steps = await Step.find({ jobId, status: { $ne: STEP_STATUS.DONE } }).sort({ index: 1 });

      for (const step of steps) {
        if (this.leaseLost) return;

        if (await this.isPauseRequested(jobId)) {
          await this.park(jobId, JOB_STATUS.PAUSED, { pauseRequested: false });
          console.log(`[${this.workerId}] job ${jobId} PAUSED before step ${step.index}`);
          return;
        }

        if (step.type === 'approval') {
          await this.park(jobId, JOB_STATUS.WAITING_APPROVAL);
          console.log(`[${this.workerId}] job ${jobId} waiting for approval at step ${step.index}`);
          return;
        }

        const outcome = await this.runStep(step);
        if (outcome === 'aborted') return;
        if (outcome === 'failed') {
          await this.finish(jobId, JOB_STATUS.FAILED, `step ${step.index} failed: ${step.error}`);
          console.log(`[${this.workerId}] job ${jobId} FAILED`);
          return;
        }
      }

      if (this.leaseLost) return;
      await this.finish(jobId, JOB_STATUS.DONE);
      console.log(`[${this.workerId}] job ${jobId} done`);
    } finally {
      this.stopHeartbeat();
    }
  }

  async finish(jobId, status, error = null) {
    await Job.updateOne(
      { _id: jobId, leaseOwner: this.workerId },
      { status, error, leaseOwner: null, leaseExpiresAt: null }
    );
  }

  async runStep(step) {
    while (step.attempts < step.maxAttempts) {
      if (this.leaseLost) return 'aborted';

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
