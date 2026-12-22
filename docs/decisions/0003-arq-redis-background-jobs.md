# ADR 0003: arq and Redis for background jobs, in separate worker processes

Status: Accepted

## Context

Research, matching, crawling, drafting, and scheduled sending can take from
seconds to minutes, call slow external services, and must survive restarts.
Running them inside a web request ties up request workers and loses the work
if the process restarts. The codebase is async Python throughout.

## Decision

Long-running work runs as arq jobs on Redis queues, in worker processes that
are separate from the HTTP processes.

- Each Python service that needs background work (API, sourcing,
  intelligence, agents) defines `WorkerSettings` in `app/jobs/worker.py` and
  is started with `arq app.jobs.worker.WorkerSettings`. The web process never
  starts its own worker.
- Request handlers enqueue and return. Progress is written to Redis (for
  example a per-user event list that the browser stream replays) or to a
  database row, and the client reads it.
- Per-job timeouts are explicit. Jobs that must not run twice, such as
  sending an email, are registered with `max_tries=1` and `keep_result=0` so
  a retry never double-sends and the next job id is free.
- Scheduled work uses arq cron entries (daily review, reply checks, scheduled
  sends, opportunity sync, recovery sweeps). A cron only offers or advances
  work that already exists, it does not invent new work.
- Redis also holds short-lived state that does not need durability: progress
  logs, provider response caches, and per-caller quotas. Durable facts live
  in Postgres (see ADR 0004).
- Pending approvals in the agents service are kept in Redis with a TTL and
  are taken with an atomic delete so an approved action runs exactly once.

## Consequences

- Positive: requests stay fast, and workers scale independently of the HTTP
  tier.
- Positive: arq is small, async-native, and needs only Redis, which the
  services already use for caching.
- Positive: a worker restart does not lose queued work.
- Negative: Redis is a hard dependency of every worker. Anything that must
  survive a Redis flush has to be reconstructible from Postgres.
- Negative: at-least-once delivery means every job must be idempotent or
  fenced. ADR 0004 describes how sourcing does this.
- Negative: arq has fewer features than larger task systems (no built-in
  workflow graph), so multi-step orchestration is written in application code.

## Alternatives considered

- **Celery.** Mature and feature rich, but sync-first, heavier to configure,
  and a poorer fit for an all-async codebase.
- **In-process background tasks (FastAPI `BackgroundTasks`).** No isolation
  and no recovery if the process dies.
- **A database-only queue.** Avoids Redis, but polling load and lock
  contention grow with job volume. Redis was already needed for caching.
- **A managed workflow engine.** More power than needed, and a larger
  operational footprint for self-hosters.
