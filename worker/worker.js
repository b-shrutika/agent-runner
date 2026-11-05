const crypto = require('crypto');
const redis = require('../shared/redis');
const { connectMongo } = require('../shared/db');
const { QUEUE_KEY } = require('../shared/constants');
const JobRunner = require('./jobRunner');
const Reaper = require('./reaper');


class Worker {
  constructor() {
    this.id = `worker-${process.pid}-${crypto.randomBytes(2).toString('hex')}`;
    this.blockingRedis = redis.duplicate();
    this.runner = new JobRunner(this.id);
    this.reaper = new Reaper(this.id);
  }

  async start() {
    await connectMongo();
    console.log(`${this.id} started, waiting for jobs`);
    this.reaper.start();


    while (true) {
      const popped = await this.blockingRedis.brpop(QUEUE_KEY, 5);
      if (!popped) continue;

      const jobId = popped[1];
      try {
        await this.runner.run(jobId);
      } catch (err) {
        console.error(`[${this.id}] error on job ${jobId}:`, err.message);
      }
    }
  }
}

new Worker().start();
