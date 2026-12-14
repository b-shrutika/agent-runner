module.exports = {
  JOB_STATUS: {
    QUEUED: 'queued',
    RUNNING: 'running',
    PAUSED: 'paused',
    WAITING_APPROVAL: 'waiting_approval',
    DONE: 'done',
    FAILED: 'failed'
  },
  STEP_STATUS: {
    PENDING: 'pending',
    RUNNING: 'running',
    DONE: 'done',
    FAILED: 'failed'
  },
  STEP_TYPES: ['wait', 'fetch_url', 'send_email', 'flaky', 'approval', 'ask_llm'],
  QUEUE_KEY: 'queue:jobs',
  LEASE_MS: 15000,
  HEARTBEAT_MS: 5000,
  REAPER_MS: 5000,
  REQUEUE_AFTER_MS: 30000,
  MAX_ATTEMPTS: 3,
  STEP_TIMEOUT_MS: 10000
};
