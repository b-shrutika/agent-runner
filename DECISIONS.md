# Decisions

## Why MongoDB for state and Redis for the queue
MongoDB holds the durable truth: jobs, steps, results, and the unique index for
idempotency. Redis is fast and simple for handing out work, but it is not where
I want the only copy of job state. If Redis loses data, jobs can be rebuilt from Mongo.

## Why lease + heartbeat instead of a plain lock
A plain lock never expires, so a crashed worker would hold a job forever.
A lease expires on its own, and the heartbeat renews it while the worker is
alive. If the heartbeat stops, the lease runs out and another worker can take over.

## Why one atomic findOneAndUpdate for claiming
Checking "is it free?" and then setting the owner as two steps lets two workers
both pass the check. One atomic findOneAndUpdate with the condition in the filter
lets the database decide a single winner, with no race.

## Why the reaper also re-pushes stale queued jobs
The API saves the job and pushes its id to Redis as two separate actions. If a
crash or Redis hiccup happens between them, a job can sit as `queued` in Mongo
with nothing in the queue. The reaper re-pushes those so no job is lost.

## Why a unique index instead of check-then-insert
Check-then-insert has the same race as a plain lock: two workers can both see
"not done" and both send the email. A unique index on the step key makes the
database reject the second insert, so the guarantee holds even when workers race.

## Why approval releases the worker
A job waiting for a human could take minutes or days. Holding a worker (and its
lease) the whole time would waste capacity. The job moves to `waiting_approval`,
the worker is freed, and the approve API puts it back in the queue.

## Why pause is a flag checked between steps
Stopping a step halfway could leave a side effect half done. A `pauseRequested`
flag is checked between steps, so the job always stops at a clean boundary and
can resume from the first step that isn't done.

## What I'd improve next
- Dead-letter queue for jobs that always fail, so they stop retrying and can be inspected.
- Fencing tokens, so a slow "zombie" worker whose lease expired can't overwrite
  the new owner's work.
- Metrics (throughput, retries, recovery time) instead of only logs.
- WebSockets for the dashboard instead of polling every 2 seconds.
- Running several jobs per worker for better throughput.