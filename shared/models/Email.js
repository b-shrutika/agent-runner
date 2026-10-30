const mongoose = require('mongoose');

const emailSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    to: String,
    subject: String,
    body: String
  },
  { timestamps: true }
);

module.exports = mongoose.model('Email', emailSchema);
