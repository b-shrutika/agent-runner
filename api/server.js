const express = require('express');
const mongoose = require('mongoose');
const config = require('../shared/config');
const redis = require('../shared/redis');
const { connectMongo } = require('../shared/db');
const Email = require('../shared/models/Email');
const jobsRouter = require('./routes/jobs');const cors = require('cors');


class Server {
  constructor() {
    this.app = express();
  }

  setup() {
    this.app.use(cors());
    this.app.use(express.json());

    this.app.get('/health', async (req, res) => {
      const redisReply = await redis.ping().catch(() => 'down');
      const mongoUp = mongoose.connection.readyState === 1;
      res.json({ ok: mongoUp && redisReply === 'PONG', mongo: mongoUp, redis: redisReply });
    });

    this.app.get('/emails/count', async (req, res) => {
      const prefix = String(req.query.prefix || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const filter = prefix ? { to: { $regex: `^${prefix}` } } : {};
      res.json({ count: await Email.countDocuments(filter) });
    });

    this.app.use('/jobs', jobsRouter);
  }

  async start() {
    await connectMongo();
    this.setup();
    this.app.listen(config.PORT, () => console.log(`api listening on ${config.PORT}`));
  }
}

new Server().start();
