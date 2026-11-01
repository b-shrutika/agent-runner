const crypto = require('crypto');
const Email = require('../shared/models/Email');

class StepExecutor {
  static async execute(step) {
    const payload = step.payload || {};
    switch (step.type) {
      case 'wait':
        return StepExecutor.wait(payload);
      case 'fetch_url':
        return StepExecutor.fetchUrl(payload);
      case 'send_email':
        return StepExecutor.sendEmail(payload);
      case 'flaky':
        return StepExecutor.flaky(payload);
      default:
        throw new Error(`unknown step type: ${step.type}`);
    }
  }

  static async wait(payload) {
    const ms = payload.ms || 1000;
    await new Promise((resolve) => setTimeout(resolve, ms));
    return { waitedMs: ms };
  }

  static async fetchUrl(payload) {
    const res = await fetch(payload.url);
    const text = await res.text();
    return { status: res.status, length: text.length };
  }

  static async sendEmail(payload) {
    await Email.create({
      key: crypto.randomUUID(),
      to: payload.to,
      subject: payload.subject,
      body: payload.body
    });
    return { sent: true };
  }

  static async flaky(payload) {
    const failRate = payload.failRate !== undefined ? payload.failRate : 0.5;
    if (Math.random() < failRate) throw new Error('flaky step failed');
    return { ok: true };
  }
}

module.exports = StepExecutor;
