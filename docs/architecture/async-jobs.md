# Asynchronous jobs

Every service that does long or scheduled work runs its own arq worker. A worker is a separate process from the HTTP server, with its own queue on a shared Redis. Long work never runs inside a request. This page explains the common pattern and lists the jobs and schedules per service.

## The pattern

```mermaid
flowchart LR
    req["HTTP request"] --> row["Create run row<br/>(status: pending)"]
    row --> enq["Enqueue arq job<br/>(run id as argument)"]
    enq --> q[("Redis queue")]
    q --> w["Worker claims the run<br/>(attempt counter, lease)"]
    w --> work["Do the work"]
    work --> done["Write result and status"]
    cron["Recovery cron"] --> row2["Re-offer expired runs<br/>or fail lost ones"]
    row2 --> q
    client["Client polls or streams"] --> row
```

Shared rules:

- **Separate processes.** The API server never starts its worker. In each repo the worker entry point is `arq app.jobs.worker.WorkerSettings`.
- **Separate queues.** Each service has its own queue name, so one worker never takes another service's jobs. Sourcing, intelligence and agents refuse to start with arq's shared default queue name.
- **Runs are rows.** A run has a status in Postgres. The job argument is the run id, and the job claims the run before it starts. A retry of the same job finds the run claimed and does nothing.
- **Fencing.** In sourcing, each run has an attempt counter and a lease measured on the database clock. A worker that lost its lease writes nothing.
- **Recovery crons only re-offer.** They re-enqueue runs whose lease expired, up to a bounded number of claims, and fail runs that are lost. They never create new work.
- **No retry for sends.** The per-user send job is declared with a single try, because an email that may already have gone out must never be sent twice.
- **Fixed job ids.** Cron jobs and per-user fan-out jobs use fixed ids and `unique=True` where overlap would be harmful. A job id is only reused if its result is not kept, which is why some jobs set `keep_result=0`.
- **Queue-free schedules.** Scheduled sends are stored as timestamps in Postgres and found by a once-a-minute cron. A restart or a lost Redis loses nothing.
- **Progress through Redis.** Research progress is a per-user Redis list with an expiry. A stream replays it from the start, so reconnecting after a dropped connection works.

## inroad-api

Queue `arq:queue` (the arq default, kept so queued jobs survive upgrades; overridable with `INROAD_ARQ_QUEUE_NAME`). The worker starts a shared arq pool so jobs and crons can queue more jobs.

On-demand jobs:

| Job | What it does |
|---|---|
| `complete_company_research` | Waits on sourcing, applies the user's enrichment, saves, and appends progress events |
| Journey jobs (from each `JourneySpec`) | `match_companies`, `find_customers_job`, `read_product_job`, `find_people_job`, `draft_outreach_job` |
| `draft_outreach_job` | Writes outreach drafts with a time limit sized to the model's retries |
| `onboarding_lookup_job` | Looks up public facts for a verified signup |
| `parse_career_arc_job` | Parses a career document in sections, with a long limit |
| `research_agent_matches` | Researches matches saved by agents |
| `copy_industries` | Copies newer Explore industries from sourcing. Also queued when a person waits on a build that just published |
| `sync_opportunities`, `sync_ratings` | Exchange data with intelligence |
| `send_user_due_job` | Sends one user's due scheduled emails. Single try |
| `check_user_replies_job` | Checks one user's sent threads for replies and bounces |

Every job that works on a goal run is wrapped by the shared `pipeline_job` lifecycle: claim, do the work, record how it ended. Job time limits are derived from the settings of the calls they wait on, so a limit changes when a timeout setting changes.

Cron jobs:

| Cron | Cadence | Purpose |
|---|---|---|
| Sync opportunities | Every 10 minutes | Pull matches from intelligence. A no-op when intelligence is unconfigured |
| Expire stale runs | Every 5 minutes, and at startup | Fail runs left pending or running past their limit |
| Dispatch pending runs | Twice a minute, and at startup | Start runs that were waiting for a free per-user slot |
| Daily agents review | Once a day at a configured UTC hour | Hand opted-in users with active goals to agents. Off by default and spread over a window |
| Send scheduled | Every minute | Find users with due scheduled emails and queue one job each |
| Check replies | Every 30 minutes | Queue one reply check per user with sent threads to watch |
| Run routines | Every 15 minutes | Start each opted-in user's nightly drafting at their local hour |
| Founder scheduled searches | At minutes 5, 20, 35 and 50 | Start founder searches whose daily or weekly time has come. Skips users with no session issued in 14 days |
| Copy industries | 06:20, 12:20 and 18:20 UTC | Copy Explore industries sourcing published. Off unless `INROAD_EXPLORE_COPY_ENABLED` |

## inroad-sourcing

Queue `arq:sourcing`. On-demand jobs: `research_company`, `discover_companies`, `find_customers`, `read_product`, `find_people`, `collect_company_people`, `collect_company_signals`. Research, discovery and the searches each re-check their own enable flag when they start, so turning a flag off stops new work even for already-queued runs.

Recovery crons, one per run type, run every few minutes and offset from each other: research, discovery, customer searches, product reads, people searches, people runs and signal runs.

The rest of the schedule is intake and index maintenance. Each of these cron jobs is registered always but does nothing unless its own flag is on, and each uses a fixed job id so only one runs at a time across workers.

| Group | Examples |
|---|---|
| Hiring and job data | Hacker News hiring posts, job index refresh, ATS board refresh, job description retention, funding index refresh, investor portfolio pages |
| Company registers | Public company registers for several countries, a government grants dataset, an accelerator directory, an open-source organisation scan |
| Open-data intakes | A family of keyless public datasets, each behind its own flag |
| Enrichment | Lead enrichment from public founder and hiring-post data |
| Projection | Building the opportunity index that matching reads |

Industry Explore adds `seed_industry` and `refresh_industry` on demand, a daily start at 03:15 UTC that queues one refresh per open industry 2 minutes apart (all within 90 minutes, so other work is not stuck behind them), and a recovery sweep every 10 minutes. All re-check `INDUSTRY_EXPLORE_ENABLED`. See [Industry Explore](industry-explore.md).

The exact list and flag names are in `app/jobs/worker.py` and `app/core/settings.py` in `inroad-sourcing`. See [services/sourcing.md](services/sourcing.md).

## inroad-intelligence

Queue `arq:intelligence`. One job, `ingest_and_match`, runs every 10 minutes. It reads the signal feed from sourcing, stores new opportunities, matches them against opted-in profile snapshots, and backfills profiles that lack matches. It does nothing unless `OPPORTUNITY_MATCHING_ENABLED` is true. A fixed job id keeps it to one run at a time, and everything it writes is safe to repeat. See [services/intelligence.md](services/intelligence.md).

## inroad-agents

Queue `arq:agents`. The worker's job timeout matches a plan's 15-minute lease.

| Job | Kind | Purpose |
|---|---|---|
| `run_plan_job` | on demand | Plan and run a goal's missions |
| `daily_review_job` | on demand | Review one user: new matches and the day's drafts |
| `run_project_job` | on demand | Work through a longer project |
| `tailor_job`, `founder_brief_job`, `industry_job` | on demand | Background jobs relayed from the API |
| `recover_plans` | cron, every 5 minutes and at startup | Re-offer plans whose lease expired |
| Requeue projects | cron, every 10 minutes and at startup | Pick up running projects that lost their job |
| Delete old conversations | cron, daily | Erase conversations past their retention |

See [services/agents.md](services/agents.md).

## Timeouts and sizing

- A job's time limit is set explicitly. arq's default is shorter than a single research wait, and a job killed by the default would leave a user's stream waiting with no terminal event.
- Stale-run limits are the job's own limit plus room for a queue backlog.
- Per-user concurrency is capped in the API so one person cannot occupy every worker slot. Extra runs stay pending until the dispatcher finds a free slot.
- Fan-out crons (sends, reply checks, the daily review) queue many small jobs rather than one long loop, so work runs in parallel and a failure affects one user.

## Operating notes

- Run one worker per service at minimum. Scale workers horizontally; crons use fixed job ids so duplicates do not run twice.
- Recovery crons act on every run in their own database. Do not run a service's worker against a database whose runs are not meant to be retried.
- If you change a queue name on a running deployment, drain the old queue first: jobs queued under the old name are stranded.
