const crypto = require('crypto');
const config = require('../shared/config');
const Email = require('../shared/models/Email');
const Step = require('../shared/models/Step');
const LlmClient = require('./llmClient');

class StepExecutor {
  static async execute(step) {
    const payload = step.payload || {};
    switch (step.type) {
      case 'wait':
        return StepExecutor.wait(payload);
      case 'fetch_url':
        return StepExecutor.fetchUrl(payload);
      case 'send_email':
        return StepExecutor.sendEmail(step, payload);
      case 'flaky':
        return StepExecutor.flaky(payload);
      case 'ask_llm':
        return StepExecutor.askLlm(step, payload);
      default:
        throw new Error(`unknown step type: ${step.type}`);
    }
  }

  static async fill(text, step) {
    if (typeof text !== 'string' || !text.includes('{{')) return text;

    const steps = await Step.find({ jobId: step.jobId });
    const byIndex = {};
    steps.forEach((s) => {
      byIndex[s.index] = s;
    });

    const asText = (s) => {
      if (!s || !s.result) return '';
      return s.result.answer || s.result.snippet || JSON.stringify(s.result);
    };

    return text
      .replace(/\{\{prev\}\}/g, () => asText(byIndex[step.index - 1]))
      .replace(/\{\{step:(\d+)\}\}/g, (_, n) => asText(byIndex[Number(n)]));
  }

  static async wait(payload) {
    const ms = payload.ms || 1000;
    await new Promise((resolve) => setTimeout(resolve, ms));
    return { waitedMs: ms };
  }

  static async fetchUrl(payload) {
    const res = await fetch(payload.url);
    const text = await res.text();
    return { status: res.status, length: text.length, snippet: text.slice(0, 2000) };
  }

  static async sendEmail(step, payload) {
    const key = config.DISABLE_IDEMPOTENCY ? crypto.randomUUID() : step.key;
    const body = await StepExecutor.fill(payload.body, step);

    try {
      await Email.create({ key, to: payload.to, subject: payload.subject, body });
    } catch (err) {
      if (err.code === 11000) return { sent: true, alreadySent: true };
      throw err;
    }

    if (payload.crashAfterSend && step.attempts === 1) {
      console.log('SIMULATED CRASH: email sent, dying before step is marked done');
      process.exit(1);
    }

    return { sent: true };
  }

  static async flaky(payload) {
    const failRate = payload.failRate !== undefined ? payload.failRate : 0.5;
    if (Math.random() < failRate) throw new Error('flaky step failed');
    return { ok: true };
  }

  static async askLlm(step, payload) {
    const prompt = await StepExecutor.fill(payload.prompt || '', step);
    const answer = await LlmClient.ask(prompt, { expectJson: !!payload.expectJson });

    if (payload.expectJson) {
      try {
        JSON.parse(answer);
      } catch (err) {
        throw new Error('llm did not return valid JSON');
      }
    }
    return { answer };
  }
}

module.exports = StepExecutor;
