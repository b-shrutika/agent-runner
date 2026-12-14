const BASE = 'http://127.0.0.1:3000';

class LoadTest {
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

  static async submit(count) {
    for (let i = 0; i < count; i += 25) {
      const batch = [];
      for (let j = i; j < Math.min(i + 25, count); j++) {
        batch.push(
          LoadTest.api('/jobs', 'POST', {
            name: `load-${j}`,
            steps: [
              { type: 'wait', payload: { ms: 100 } },
              { type: 'send_email', payload: { to: `load-${j}@test.com`, subject: 'load', body: 'x' } },
              { type: 'wait', payload: { ms: 100 } }
            ]
          })
        );
      }
      await Promise.all(batch);
    }
  }

  static async waitUntilFinished(count) {
    while (true) {
      const rows = await LoadTest.api('/jobs/stats');
      const finished = rows
        .filter((r) => r._id === 'done' || r._id === 'failed')
        .reduce((sum, r) => sum + r.count, 0);
      process.stdout.write(`\rfinished ${finished}/${count}   `);
      if (finished >= count) break;
      await LoadTest.sleep(1000);
    }
    console.log();
  }

  static percentile(sorted, p) {
    return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
  }

  static async run(count) {
    const start = Date.now();
    await LoadTest.submit(count);
    await LoadTest.waitUntilFinished(count);
    const seconds = (Date.now() - start) / 1000;

    const jobs = await LoadTest.api(`/jobs?limit=${count}`);
    const done = jobs.filter((j) => j.status === 'done');
    const latencies = done
      .map((j) => new Date(j.updatedAt) - new Date(j.createdAt))
      .sort((a, b) => a - b);
    const { count: emails } = await LoadTest.api('/emails/count?prefix=load-');

    console.log('\n===== LOAD TEST RESULT =====');
    console.log(`jobs submitted:    ${count}`);
    console.log(`jobs done:         ${done.length}`);
    console.log(`total time:        ${seconds.toFixed(1)}s`);
    console.log(`throughput:        ${(count / seconds).toFixed(1)} jobs/sec`);
    console.log(`latency p50:       ${LoadTest.percentile(latencies, 50)} ms`);
    console.log(`latency p95:       ${LoadTest.percentile(latencies, 95)} ms`);
    console.log(`emails sent:       ${emails} (expected ${count})`);
  }
}

LoadTest.run(Number(process.argv[2]) || 500);
