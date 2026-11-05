const Job = require('../shared/models/Job');
const redis = require('../shared/redis');
const { JOB_STATUS, QUEUE_KEY, REAPER_MS, REQUEUE_AFTER_MS } = require('../shared/constants');

class Reaper {
  constructor(workerId) {
    this.workerId = workerId;
    this.timer = null;
  }

  start() {
    this.timer = setInterval(() => {
      this.sweep().catch((err) => console.error(`[${this.workerId}] reaper error:`, err.message));
    }, REAPER_MS);
  }

  async sweep() {
    const now = new Date();

    const expired = await Job.find({
      status: JOB_STATUS.RUNNING,
      leaseExpiresAt: { $lt: now }
    });
    for (const job of expired) {
      const res = await Job.updateOne(
        { _id: job._id, status: JOB_STATUS.RUNNING, leaseExpiresAt: { $lt: now } },
        { status: JOB_STATUS.QUEUED, leaseOwner: null, leaseExpiresAt: null, queuedAt: now }
      );
      if (res.modifiedCount === 1) {
        await redis.lpush(QUEUE_KEY, job._id.toString());
        console.log(`[${this.workerId}] reaper requeued dead job ${job._id}`);
      }
    }

    const staleBefore = new Date(now.getTime() - REQUEUE_AFTER_MS);
    const stale = await Job.find({ status: JOB_STATUS.QUEUED, queuedAt: { $lt: staleBefore } });
    for (const job of stale) {
      const res = await Job.updateOne(
        { _id: job._id, status: JOB_STATUS.QUEUED, queuedAt: job.queuedAt },
        { queuedAt: now }
      );
      if (res.modifiedCount === 1) {
        await redis.lpush(QUEUE_KEY, job._id.toString());
        console.log(`[${this.workerId}] reaper re-pushed stale job ${job._id}`);
      }
    }
  }
}

module.exports = Reaper;
