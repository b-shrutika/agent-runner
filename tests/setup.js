process.env.MONGO_URL = 'mongodb://127.0.0.1:27017/agentrunner_test';
process.env.DISABLE_IDEMPOTENCY = 'false';

const mongoose = require('mongoose');
const { connectMongo } = require('../shared/db');
const Job = require('../shared/models/Job');
const Step = require('../shared/models/Step');
const Email = require('../shared/models/Email');

class TestDb {
  static async connect() {
    await connectMongo();
    await Promise.all([Job.init(), Step.init(), Email.init()]);
    await TestDb.clear();
  }

  static async clear() {
    await Promise.all([Job.deleteMany({}), Step.deleteMany({}), Email.deleteMany({})]);
  }

  static async close() {
    await mongoose.disconnect();
  }

  static async makeJob(stepDefs, jobFields = {}) {
    const job = await Job.create({ name: 'test', queuedAt: new Date(), ...jobFields });
    await Step.insertMany(
      stepDefs.map((s, i) => ({
        jobId: job._id,
        index: i,
        type: s.type,
        payload: s.payload || {},
        maxAttempts: s.maxAttempts || 3,
        key: `${job._id}-${i}`
      }))
    );
    return job;
  }
}

module.exports = TestDb;
