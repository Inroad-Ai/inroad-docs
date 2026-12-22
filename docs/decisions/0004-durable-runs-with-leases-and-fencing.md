# ADR 0004: Durable runs with leases and fencing tokens

Status: Accepted

## Context

Sourcing jobs (research, discovery, people collection, signal collection)
are queued on Redis (ADR 0003), but a queue message can be lost, duplicated,
or picked up by two workers after a slow one stalls. A company research run
that is written twice, or finished by a worker that has already lost the run,
would corrupt shared public data.

## Decision

Every sourcing run is a row in Postgres, and the row, not the queue message,
is the source of truth.

- **Per-caller idempotency.** A run is unique on `(caller_service,
  request_id)`. Asking again with the same request id returns the same run.
- **Atomic claiming.** A worker claims a run in one statement. Each claim
  increments an `attempt` counter, which acts as a fencing token, and sets a
  lease expiry using the database clock, not the worker's clock.
- **Fenced writes.** Everything a worker writes for a run (progress, renewal,
  completion, failure, and the facts and documents themselves) is
  conditional on the claim still being held: same attempt, run still
  running, lease not expired. A worker that lost its lease can neither
  finish nor add to the run.
- **Lease renewal.** A healthy worker renews its lease while it works.
- **Recovery sweeps.** Cron jobs re-offer runs whose lease expired, up to a
  small maximum number of claims, and mark runs that are unrecoverable as
  failed. The sweeps never create new work.
- The same claim model is used for people runs and signal runs
  (`app/db/people_run.py`, `app/db/research_run.py`, `app/db/signal_lease.py`).
- The authorization boundary on these tables is the verified caller service
  (ADR 0002), and every caller-facing read and write filters on it.

## Consequences

- Positive: duplicate delivery and slow workers are safe. At most one
  worker's writes land for a given attempt.
- Positive: using the database clock removes clock-skew bugs between workers.
- Positive: a crash leaves a visible, recoverable row instead of a silent gap.
- Negative: every write path must carry the fence condition. This is
  deliberate repetition, enforced through shared helpers and tests.
- Negative: leases need tuning. Too short causes needless takeover, too long
  delays recovery.
- Negative: more write traffic (lease renewals) on the runs table.

## Alternatives considered

- **Trust the queue.** Simple, but arq is at-least-once and a stalled worker
  can finish after a retry has begun.
- **Advisory locks held for the length of a run.** Ties up a connection for
  minutes and does not survive a worker crash cleanly without extra
  bookkeeping.
- **Exactly-once delivery from the broker.** Not offered by Redis-based
  queues, and would still not protect against a worker that stalls and
  resumes.
- **Optimistic version columns only.** Protects single-row updates but does
  not give a single token to fence a multi-table write such as a run's facts
  plus its completion.
