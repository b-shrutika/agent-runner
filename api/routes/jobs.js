const express = require('express');
const mongoose = require('mongoose');
const Job = require('../../shared/models/Job');
const Step = require('../../shared/models/Step');
const redis = require('../../shared/redis');
const { STEP_TYPES, JOB_STATUS, STEP_STATUS, QUEUE_KEY } = require('../../shared/constants');

const router = express.Router();

class JobsController {
  static wrap(fn) {
    return (req, res) =>
      fn(req, res).catch((err) => {
        console.error(err);
        res.status(500).json({ error: err.message });
      });
  }

  static idOr400(req, res) {
    if (!mongoose.isValidObjectId(req.params.id)) {
      res.status(400).json({ error: 'bad id' });
      return null;
    }
    return req.params.id;
  }

  static validate(body) {
    if (!body || !Array.isArray(body.steps) || body.steps.length === 0) {
      return 'steps must be a non-empty array';
    }
    for (const s of body.steps) {
      if (!STEP_TYPES.includes(s.type)) return `invalid step type: ${s.type}`;
    }
    return null;
  }

  static async create(req, res) {
    const error = JobsController.validate(req.body);
    if (error) return res.status(400).json({ error });

    const job = await Job.create({
      name: req.body.name || 'untitled',
      status: JOB_STATUS.QUEUED,
      queuedAt: new Date()
    });

    const steps = req.body.steps.map((s, i) => {
      const step = {
        jobId: job._id,
        index: i,
        type: s.type,
        payload: s.payload || {},
        key: `${job._id}-${i}`
      };
      if (s.maxAttempts) step.maxAttempts = s.maxAttempts;
      if (s.timeoutMs) step.timeoutMs = s.timeoutMs;
      return step;
    });
    await Step.insertMany(steps);
    await redis.lpush(QUEUE_KEY, job._id.toString());

    res.status(201).json({ id: job._id, status: job.status });
  }

  static async list(req, res) {
    const limit = Math.min(Number(req.query.limit) || 50, 2000);
    const jobs = await Job.find().sort({ createdAt: -1 }).limit(limit);
    res.json(jobs);
  }

  static async stats(req, res) {
    const rows = await Job.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]);
    res.json(rows);
  }

  static async get(req, res) {
    const id = JobsController.idOr400(req, res);
    if (!id) return;
    const job = await Job.findById(id);
    if (!job) return res.status(404).json({ error: 'not found' });
    const steps = await Step.find({ jobId: job._id }).sort({ index: 1 });
    res.json({ job, steps });
  }

  static async pause(req, res) {
    const id = JobsController.idOr400(req, res);
    if (!id) return;

    const queued = await Job.updateOne(
      { _id: id, status: JOB_STATUS.QUEUED },
      { status: JOB_STATUS.PAUSED }
    );
    if (queued.matchedCount === 1) return res.json({ id, status: 'paused' });

    const running = await Job.updateOne(
      { _id: id, status: JOB_STATUS.RUNNING },
      { pauseRequested: true }
    );
    if (running.matchedCount === 1) return res.json({ id, status: 'pause_requested' });

    res.status(409).json({ error: 'job cannot be paused in its current state' });
  }

  static async resume(req, res) {
    const id = JobsController.idOr400(req, res);
    if (!id) return;

    const paused = await Job.updateOne(
      { _id: id, status: JOB_STATUS.PAUSED },
      { status: JOB_STATUS.QUEUED, queuedAt: new Date() }
    );
    if (paused.matchedCount === 1) {
      await redis.lpush(QUEUE_KEY, id);
      return res.json({ id, status: 'queued' });
    }

    const cancelled = await Job.updateOne(
      { _id: id, status: JOB_STATUS.RUNNING, pauseRequested: true },
      { pauseRequested: false }
    );
    if (cancelled.matchedCount === 1) return res.json({ id, status: 'running' });

    res.status(409).json({ error: 'job is not paused' });
  }

  static async approve(req, res) {
    const id = JobsController.idOr400(req, res);
    if (!id) return;

    const job = await Job.findOne({ _id: id, status: JOB_STATUS.WAITING_APPROVAL });
    if (!job) return res.status(409).json({ error: 'job is not waiting for approval' });

    await Step.findOneAndUpdate(
      { jobId: id, type: 'approval', status: { $ne: STEP_STATUS.DONE } },
      { status: STEP_STATUS.DONE, error: null, result: { decision: 'approved', at: new Date() } },
      { sort: { index: 1 } }
    );

    const moved = await Job.updateOne(
      { _id: id, status: JOB_STATUS.WAITING_APPROVAL },
      { status: JOB_STATUS.QUEUED, queuedAt: new Date() }
    );
    if (moved.matchedCount === 1) await redis.lpush(QUEUE_KEY, id);

    res.json({ id, status: 'queued' });
  }

  static async reject(req, res) {
    const id = JobsController.idOr400(req, res);
    if (!id) return;

    const job = await Job.findOne({ _id: id, status: JOB_STATUS.WAITING_APPROVAL });
    if (!job) return res.status(409).json({ error: 'job is not waiting for approval' });

    await Step.findOneAndUpdate(
      { jobId: id, type: 'approval', status: { $ne: STEP_STATUS.DONE } },
      { status: STEP_STATUS.FAILED, error: 'rejected by human' },
      { sort: { index: 1 } }
    );
    await Job.updateOne(
      { _id: id, status: JOB_STATUS.WAITING_APPROVAL },
      { status: JOB_STATUS.FAILED, error: 'rejected at approval step' }
    );

    res.json({ id, status: 'failed' });
  }
}

router.post('/', JobsController.wrap(JobsController.create));
router.get('/stats', JobsController.wrap(JobsController.stats));
router.get('/', JobsController.wrap(JobsController.list));
router.get('/:id', JobsController.wrap(JobsController.get));
router.post('/:id/pause', JobsController.wrap(JobsController.pause));
router.post('/:id/resume', JobsController.wrap(JobsController.resume));
router.post('/:id/approve', JobsController.wrap(JobsController.approve));
router.post('/:id/reject', JobsController.wrap(JobsController.reject));

module.exports = router;
