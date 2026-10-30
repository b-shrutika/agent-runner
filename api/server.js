const express = require('express');
const mongoose = require('mongoose');
const config = require('../shared/config');
const redis = require('../shared/redis');
const jobsRouter = require('./routes/jobs');
const { connectMongo } = require('../shared/db');

class Server {
  constructor() {
    this.app = express();
  }

  setup() {
    this.app.use(express.json());
    this.app.use('/jobs', jobsRouter);


    this.app.get('/health', async (req, res) => {
      const redisReply = await redis.ping().catch(() => 'down');
      const mongoUp = mongoose.connection.readyState === 1;
      res.json({ ok: mongoUp && redisReply === 'PONG', mongo: mongoUp, redis: redisReply });
    });
  }

  async start() {
    await connectMongo();
    this.setup();
    this.app.listen(config.PORT, () => console.log(`api listening on ${config.PORT}`));
  }
}

new Server().start();
