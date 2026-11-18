const { execSync } = require('child_process');

const BASE = 'http://127.0.0.1:3000';

class Chaos {
  static async api(path, method = 'GET', body) {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
    return res.json();
  }

  static sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  static workerContainers() {
    const out = execSync('docker compose ps -q worker', { encoding: 'utf8' });
    return out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  }

  static killRandomWorker() {
    const ids = Chaos.workerContainers();
    if (ids.length < 2) throw new Error('need at least 2 running workers (use --scale worker=3)');
    const victim = ids[Math.floor(Math.random() * ids.length)];
    execSync(`docker kill ${victim}`);
    console.log(`KILLED worker container ${victim.slice(0, 12)} (${ids.length - 1} workers left)`);
  }

  static async waitForAll(ids, timeoutMs) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const jobs = await Promise.all(ids.map((id) => Chaos.api(`/jobs/${id}`)));
      const done = jobs.filter((j) => j.job.status === 'done').length;
      const failed = jobs.filter((j) => j.job.status === 'failed').length;
      console.log(`  done ${done}/${ids.length}, failed ${failed}`);
      if (done + failed === ids.length) return { done, failed };
      await Chaos.sleep(3000);
    }
    return null;
  }

  static async run(count, crashWindow) {
    const runId = Date.now();
    const ids = [];

    for (let i = 0; i < count; i++) {
      const email = { to: `chaos-${runId}-${i}@test.com`, subject: 'chaos', body: 'hi' };
      if (crashWindow && i === 0) email.crashAfterSend = true;

      const res = await Chaos.api('/jobs', 'POST', {
        name: `chaos-${runId}-${i}`,
        steps: [
          { type: 'wait', payload: { ms: 2000 } },
          { type: 'send_email', payload: email },
          { type: 'wait', payload: { ms: 2000 } }
        ]
      });
      ids.push(res.id);
    }
    console.log(`submitted ${count} jobs`);

    await Chaos.sleep(5000);
    Chaos.killRandomWorker();
    const killedAt = Date.now();

    const result = await Chaos.waitForAll(ids, 180000);
    if (!result) {
      console.log('FAIL: timed out waiting for jobs');
      return;
    }

    const { count: emails } = await Chaos.api(`/emails/count?prefix=chaos-${runId}`);
    const seconds = ((Date.now() - killedAt) / 1000).toFixed(1);

    console.log('\n===== RESULT =====');
    console.log(`jobs done:   ${result.done}/${count}`);
    console.log(`jobs failed: ${result.failed}`);
    console.log(`emails sent: ${emails} (expected ${count})`);
    console.log(`time from kill to all finished: ${seconds}s`);
    console.log(result.done === count && emails === count ? 'PASS' : 'FAIL');
  }
}

const count = Number(process.argv[2]) || 20;
Chaos.run(count, process.argv.includes('--crash-window'));
