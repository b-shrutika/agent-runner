class Submitter {
  static async run(count) {
    for (let i = 0; i < count; i++) {
      const res = await fetch('http://127.0.0.1:3000/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: `flaky-${i}`,
          steps: [{ type: 'flaky', payload: { failRate: 0.5 }, maxAttempts: 5 }]
        })
      });
      const data = await res.json();
      console.log(i, data.id);
    }
  }
}

Submitter.run(Number(process.argv[2]) || 10);
