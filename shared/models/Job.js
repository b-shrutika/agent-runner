const mongoose = require('mongoose');
const { JOB_STATUS } = require('../constants');

const jobSchema = new mongoose.Schema(
  {
    name: { type: String, default: 'untitled' },
    status: {
      type: String,
      enum: Object.values(JOB_STATUS),
      default: JOB_STATUS.QUEUED,
      index: true
    },
    error: { type: String, default: null },
    queuedAt: { type: Date, default: null },
    leaseOwner: { type: String, default: null },
    leaseExpiresAt: { type: Date, default: null },
    pauseRequested: { type: Boolean, default: false }

  },
  { timestamps: true }
);

module.exports = mongoose.model('Job', jobSchema);
