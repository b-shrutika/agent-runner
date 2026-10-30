const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

module.exports = {
  MONGO_URL: process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/agentrunner',
  REDIS_URL: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
  PORT: process.env.PORT || 3000,
  DISABLE_IDEMPOTENCY: process.env.DISABLE_IDEMPOTENCY === 'true'
};
