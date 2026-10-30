const mongoose = require('mongoose');
const { STEP_STATUS, STEP_TYPES, MAX_ATTEMPTS, STEP_TIMEOUT_MS } = require('../constants');

const stepSchema = new mongoose.Schema(
  {
    jobId: { type: mongoose.Schema.Types.ObjectId, ref: 'Job', required: true },
    index: { type: Number, required: true },
    type: { type: String, enum: STEP_TYPES, required: true },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      enum: Object.values(STEP_STATUS),
      default: STEP_STATUS.PENDING
    },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: MAX_ATTEMPTS },
    timeoutMs: { type: Number, default: STEP_TIMEOUT_MS },
    result: { type: mongoose.Schema.Types.Mixed, default: null },
    error: { type: String, default: null },
    key: { type: String, required: true, unique: true }
  },
  { timestamps: true, minimize: false }
);

stepSchema.index({ jobId: 1, index: 1 }, { unique: true });

module.exports = mongoose.model('Step', stepSchema);
