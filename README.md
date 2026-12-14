# Crash-Proof Agent Runner

A job runner for long-running AI agent tasks. If a worker crashes in the middle of a job, another worker finishes it from the last completed step, and side effects like sending an email never happen twice.


## Why this exists
AI agents run long chains of steps (fetch, think, call tools, send email). If the server dies at step 7, a basic setup either loses the job or restarts from step 1 and repeats side effects. This project solves that.

## Features
- Jobs made of ordered steps, saved after every step
- Retries with exponential backoff and per-step timeouts
- Crash recovery with leases, heartbeats, and a reaper
- Idempotent side effects (no duplicate emails, even in the crash window)
- Pause, resume, and human approval steps (workers are freed while waiting)
- AI steps with JSON checking and automatic retry on bad output
- React dashboard with live status and controls
- Docker Compose setup with scalable workers
- Automated tests and a chaos script that kills workers on purpose

## Architecture
```mermaid
flowchart LR
  Client[Client / Dashboard] --> API[Express API]
  API -->|save job and steps| Mongo[(MongoDB)]
  API -->|push job id| Redis[(Redis queue)]
  Redis --> W1[Worker 1]
  Redis --> W2[Worker 2]
  Redis --> W3[Worker 3]
  W1 & W2 & W3 -->|claim, heartbeat, save steps| Mongo
```

## How it survives crashes
1. **Claim:** a worker takes a job with one atomic MongoDB update that also sets a lease (`leaseOwner`, `leaseExpiresAt`). Only one worker can win.
2. **Heartbeat:** while running, the worker extends its lease every 5 seconds.
3. **Reaper:** every worker runs a loop that finds jobs whose lease expired and puts them back in the queue.
4. **Resume:** the next worker skips steps already marked `done` and continues from the first unfinished one.
5. **Idempotency:** every step has a unique key (`jobId-stepIndex`). Side effects are saved under that key with a unique index, so a repeated step cannot repeat its effect.

Steps run at least once and their effects happen effectively once.

## Quick start
```
git clone <https://github.com/b-shrutika/agent-runner.git>
cd agent-runner
docker compose up -d --build --scale worker=3
```
API: http://127.0.0.1:3000/health

Dashboard (from the `dashboard` folder): `npm install && npm run dev`

## Run the crash demo
```
node scripts/chaos.js 20
```
Submits 20 jobs, kills a random worker container, and checks that all 20 finish with exactly 20 emails.

## API
| Method | Route | What it does |
|---|---|---|
| POST | /jobs | Create a job with steps |
| GET | /jobs | List jobs (`?limit=`) |
| GET | /jobs/:id | Job and its steps |
| GET | /jobs/stats | Count by status |
| POST | /jobs/:id/pause | Pause after the current step |
| POST | /jobs/:id/resume | Resume a paused job |
| POST | /jobs/:id/approve | Approve a job waiting at an approval step |
| POST | /jobs/:id/reject | Reject it (job fails) |

Step types: `wait`, `fetch_url`, `send_email`, `flaky`, `approval`, `ask_llm`.

## Tests
```
npm test
```
Covers retries, lease claiming and expiry, the reaper, duplicate protection, pause, and approval.

## Benchmarks
Measured on a laptop (500 jobs, 3 steps each):

| Workers | Throughput | p50 latency | p95 latency |
|---|---|---|---|
| 1 | X jobs/sec | X ms | X ms |
| 3 | X jobs/sec | X ms | X ms |
| 5 | X jobs/sec | X ms | X ms |

Crash test: 20 jobs, 1 worker killed mid-run, recovery in about X seconds, 20/20 jobs done, 20 emails sent.

## Known limits
- Timeouts stop waiting for a step but cannot cancel it (that's why side effects are idempotent)
- A worker runs one job at a time
- Recovery takes about 15-20 seconds (lease time plus reaper interval)
- Dashboard uses polling, not WebSockets

## Tech stack
Node.js, Express, MongoDB, Redis, Docker Compose, React (Vite)

See `DECISIONS.md` for why things are built the way they are.
