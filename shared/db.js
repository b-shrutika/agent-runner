const mongoose = require('mongoose');
const config = require('./config');

async function connectMongo() {
  await mongoose.connect(config.MONGO_URL);
  console.log('mongo connected');
}

module.exports = { connectMongo };
