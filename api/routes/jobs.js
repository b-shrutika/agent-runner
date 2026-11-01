const express = require('express');
const mongoose = require('mongoose');
const Job = require('../../shared/models/Job');
const Step = require('../../shared/models/Step');
const redis = require('../../shared/redis');
const { QUEUE_KEY } = require('../../shared/constants');
const { STEP_TYPES, JOB_STATUS } = require('../../shared/constants');

const router = express.Router();

class JobsController {
  static wrap(fn) {
    return (req, res) =>
      fn(req, res).catch((err) => {
        console.error(err);
        res.status(500).json({ error: err.message });
      });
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
    const jobs = await Job.find().sort({ createdAt: -1 }).limit(50);
    res.json(jobs);
  }

  static async stats(req, res) {
    const rows = await Job.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]);
    res.json(rows);
  }

  static async get(req, res) {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'bad id' });
    }
    const job = await Job.findById(req.params.id);
    if (!job) return res.status(404).json({ error: 'not found' });
    const steps = await Step.find({ jobId: job._id }).sort({ index: 1 });
    res.json({ job, steps });
  }
}

router.post('/', JobsController.wrap(JobsController.create));
router.get('/stats', JobsController.wrap(JobsController.stats));
router.get('/', JobsController.wrap(JobsController.list));
router.get('/:id', JobsController.wrap(JobsController.get));

module.exports = router;
