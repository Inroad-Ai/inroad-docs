# Inroad system architecture

How Inroad is put together today: the customer services and the separate admin
deployment, what each one
owns, how a request moves through them, and where data lives. This is the
current-state reference; `sourcing-migration.md` (same folder) has the
migration detail, flags and open gaps, and `project-overview.md` the history
and rationale.

Status: 2026-10-24. The sourcing-backed paths described here are the code
defaults and pass the full test suites and the local browser acceptance run.
Live provider validation (Gemini extraction, Olostep discovery) and ATS
ingestion are still pending; see `sourcing-migration.md` section 13.

## 1. The services

| Service | Repo | What it is | Owns |
|---|---|---|---|
| Web | `inroad-web` | Next.js 15 (App Router), port 3000 | Screens only. Talks to the API, nothing else |
| API | `inroad-api` | FastAPI + arq worker, port 8000 | Users, auth, profile and resume, personalized matching and ranking, saved companies, people, notes, outreach and Gmail, Apollo/Hunter enrichment, the only public API |
| Sourcing | `inroad-sourcing` | FastAPI + arq worker, port 8001 | Everything that reads the outside world: company discovery, crawling, Olostep, LLM extraction with evidence, ATS job boards, public people, news and signals, freshness |
| Intelligence | `inroad-intelligence` | FastAPI + arq worker, port 8002 | Matching and recommendation: the opportunity feed (profile snapshots of opted-in users, opportunities copied from sourcing's signal feed, matches with reasons, feedback). See `opportunity-feed.md` |
| Admin UI | `inroad-admin` | Next.js 15, port 3001 | Private operations UI. Makes server-side calls only to the admin API deployment |
| Admin API | `inroad-api` (second deployment) | FastAPI + arq worker, port 8003 | Same image as the public API, with `INROAD_ADMIN_ENABLED=true`; owns admin sessions, audit records, and the isolated `arq:admin` queue |

Two rules hold the split together:

- **Sourcing never holds user data.** No `user_id`, no resume, no profile text,
  no saved companies. It is called by a service (`inroad-api`), never by a
  person, and its results are public company data that any user may share.
- **The web never calls sourcing or a provider.** Every browser request goes to
  the API, which decides what to ask sourcing and what to keep per user.
- **Admin access is separate from customer access.** The public API keeps
  `INROAD_ADMIN_ENABLED=false`, so `/admin/*` is not registered or exposed in
  OpenAPI. The admin deployment enables it on a private hostname; its Google
  callback, JWT secret, session cookie, database identities, and worker queue
  are separate from user authentication. The browser never receives the admin
  session token as JSON or browser storage.
- **Admin peer access is scoped and private.** The admin API signs short-lived
  Ed25519 service tokens as `inroad-admin`. Sourcing and intelligence allow
  that issuer only on `/internal/admin/*`, with `admin:read` or `admin:write`
  scopes. Write calls carry the validated administrator ID and reason as
  trusted service headers; the peers never receive a browser session token.

## Admin health and cross-service operations

The dedicated admin worker polls each service's `/ready` endpoint once a
minute. It stores six append-only samples: API, sourcing, intelligence, and
their three workers. A sample contains only status, latency, dependency state,
and queue depth; it never stores a peer error body. Samples older than 30 days
are pruned daily. Status transitions are sent to the configured Slack webhook
best-effort, so a Slack outage never blocks health collection.

For local development, run `local/link-admin.py` once after each fresh local
checkout. It generates the distinct admin service identity in `inroad-api/.env`
and adds only its public key and caller allow-lists to sourcing and intelligence
`.env` files. Those files are ignored by Git.

## 2. Architecture diagram

```mermaid
flowchart LR
    user(["Job seeker<br/>(browser)"])

    subgraph web["inroad-web (Next.js)"]
        ui["Pages and report sections<br/>lib/api-client"]
    end

    subgraph api["inroad-api (FastAPI)"]
        routers["routers /api/*"]
        services["services + pipelines<br/>matching Stage B, enrichment overlay"]
        apiworker["API worker (arq)<br/>complete_company_research<br/>match_companies"]
        sclient["SourcingClient<br/>Ed25519 service token"]
    end

    subgraph src["inroad-sourcing (FastAPI)"]
        v1["/v1/company-research<br/>/v1/company-discovery<br/>/v1/company-people<br/>/v1/company-signals"]
        srcworker["Sourcing worker (arq)<br/>research_company, discover_companies<br/>collect_company_people, collect_company_signals"]
    end

    subgraph data["Data stores"]
        pgapi[("Postgres<br/>API tables<br/>(user data)")]
        pgsrc[("Postgres<br/>schema sourcing<br/>(public data)")]
        redis[("Redis<br/>arq queues, progress logs,<br/>quotas, provider caches")]
    end

    subgraph ext["External"]
        sites["Company websites<br/>robots.txt, sitemaps"]
        ats["Greenhouse / Lever / Ashby<br/>public board APIs"]
        olostep["Olostep<br/>search + render"]
        gemini["Configured extraction LLM<br/>Anthropic, Gemini, Groq, ModelScope"]
        enrich["Apollo / Hunter<br/>user's own keys"]
        gmail["Gmail API<br/>user's OAuth"]
        apillm["LLM providers<br/>resume parsing, drafts"]
    end

    user --> ui
    ui -->|"HTTPS + user JWT"| routers
    routers --> services
    routers -->|enqueue| apiworker
    services --> pgapi
    apiworker --> pgapi
    apiworker --> sclient
    services --> sclient
    sclient -->|"HTTP + service JWT"| v1
    v1 -->|enqueue| srcworker
    v1 --> pgsrc
    srcworker --> pgsrc
    apiworker <--> redis
    srcworker <--> redis
    srcworker --> sites
    srcworker --> ats
    srcworker --> olostep
    srcworker --> gemini
    services --> enrich
    services --> gmail
    services --> apillm
```

## 3. System design: processes, stores and queues

```mermaid
flowchart TB
    subgraph host["One deployment (local: inroad-docs/local/inroad-local.sh)"]
        direction TB
        webp["web<br/>next dev / next start<br/>:3000"]
        apip["api<br/>uvicorn app.main:app<br/>:8000"]
        apiw["api-worker<br/>arq app.jobs.worker.WorkerSettings"]
        srcp["sourcing-api<br/>uvicorn app.main:app<br/>:8001"]
        srcw["sourcing-worker<br/>arq app.jobs.worker.WorkerSettings<br/>+ recovery crons every 5 min"]
    end

    subgraph pg["PostgreSQL 15"]
        apidb[("API database<br/>users, profiles, refresh_tokens,<br/>companies, people, connections,<br/>outreach_drafts, pipeline_runs,<br/>pipeline_steps, research_runs")]
        srcdb[("Sourcing database, schema sourcing<br/>research_runs, source_documents,<br/>structured_facts, evidence_excerpts,<br/>company_discovery_runs, job_boards,<br/>domain_job_boards, job_postings,<br/>job_board_scans, people_*, persons,<br/>contact_channels, signal_*, company_signals")]
    end

    subgraph rd["Redis"]
        q1["API arq queue<br/>research:user:domain:request_id<br/>match_companies"]
        ev["inroad:research:events:* (2 h)<br/>inroad:research:state:*"]
        q2["Sourcing arq queue<br/>research:run_id:attempt, discovery, people, signals"]
        quota["sourcing:*:quota (per caller)"]
        cache["sourcing:olostep:v1:* (24 h)<br/>sourcing:discovery:* (6 h / 7 d)"]
    end

    webp --> apip
    apip --> apidb
    apiw --> apidb
    apip --> q1
    apiw --> q1
    apip --> ev
    apiw --> ev
    apiw --> srcp
    apip --> srcp
    srcp --> srcdb
    srcw --> srcdb
    srcp --> q2
    srcw --> q2
    srcp --> quota
    srcw --> cache
```

- **Separate processes.** Neither worker is started by its API; each is its own
  process. Long work (research, matching, crawling) never runs inside a request.
- **Separate data.** The API and sourcing never read each other's tables.
  Sourcing's tables live in the `sourcing` schema and have no foreign key into
  any other service. Locally they are two databases in one Postgres container
  (`inroad_api_*`, `inroad_sourcing_*`); in a shared cluster the schema
  boundary is what separates them.
- **Durable runs.** Every sourcing run is a Postgres row with a status, an
  attempt counter (the fencing token) and a database-clock lease. A worker that
  lost its lease writes nothing. Recovery crons re-offer expired runs (at most
  3 claims) and fail lost ones; they never create work.
- **Resumable progress.** The API worker writes research progress to a per-user
  Redis list; the browser's stream replays it from the start, so an API restart
  or dropped connection only means reconnecting.

## 4. Who owns what

```mermaid
flowchart LR
    subgraph private["Private: inroad-api only"]
        p1["Account, auth tokens"]
        p2["Profile, parsed resume"]
        p3["Saved companies, pipeline, notes"]
        p4["Matching Stage B (ranking)"]
        p5["Apollo / Hunter overlay"]
        p6["Outreach drafts, Gmail"]
        p7["Research progress log"]
    end
    subgraph public["Public: inroad-sourcing"]
        s1["Company discovery (Stage A)"]
        s2["Crawled pages + evidence"]
        s3["Facts, products, leaders, engineering"]
        s4["ATS boards and openings"]
        s5["Public people from company pages"]
        s6["News and signals"]
        s7["Freshness and reuse"]
    end
    private -- "only: domain, request id,<br/>generic roles/skills, city, remote flag" --> public
    public -- "dossier v2, candidates,<br/>people, signals" --> private
```

What crosses from the API to sourcing is deliberately small: a company domain
and a request id for research; for discovery, at most 4 target roles, 6 generic
skill terms, a city and a remote flag. Anything email-, URL-, profile-link- or
phone-shaped is dropped before it leaves, and sourcing refuses it again. The
user's saved companies are filtered out by the API after discovery, never sent.

## 5. How the web works

- App Router pages under `app/(dashboard)/`: overview, research, companies and
  company detail, contacts, profile, integrations, settings; auth pages
  (signup, login, verify-email, password reset) and onboarding, which ends
  on `/onboarding/connect` (optional Gmail, AI key and Apollo/Hunter steps)
  before the first match scan.
- `lib/api-client/` is the only way to reach the backend (`NEXT_PUBLIC_API_URL`).
  The user's access token is sent as a bearer token; refresh tokens rotate
  through `/api/auth`.
- Research progress: `lib/research-runs.tsx` opens
  `POST /api/companies/research/stream`, shows per-source progress (`done`,
  `failed`, `not_collected`), and re-opens the stream when the API answered
  `X-Inroad-Research-Resumable: 1` and the connection dropped.
- Company report (`components/composed/dashboard/company-report/`): identity,
  hiring and job-board openings (stale ones marked by `availability`), products
  and leadership, sourced facts with their evidence quotes, people, news, and
  research coverage per category. Missing data is shown as unknown ("Not
  researched", "Could not tell"), never as a negative fact. Every scraped link
  goes through `lib/safe-href.ts` (http and https only).

## 6. How the API works

Layers: `routers/` (HTTP) -> `services/` (logic) -> `db/` (the only SQL, every
user-data query filtered by `user_id`); `pipelines/` holds the LangGraph match
graph; `core/` config, auth and the `BaseLLMProvider` interface.

| Route group | Purpose |
|---|---|
| `/api/auth` | Signup, email verification, login, refresh, logout, password reset (native JWT) |
| `/api/profile`, `/api/resume` | Profile; resume parsed in process by an LLM (always the platform Gemini key), file and raw text discarded |
| `/api/companies` | `research/stream`, `research/status`, `research`, list, overview, `{id}`, `match`, `match/{id}` |
| `/api/research` | `/history`: in-memory research history, filled only by the legacy path |
| `/api/people`, `/api/people/{id}/outreach` | Contacts and outreach drafts, sent through the user's Gmail |
| `/api/connections`, `/api/settings` | Apollo, Hunter, Gmail and user LLM key connections (credentials Fernet-encrypted, write-only; OAuth `return_to` is `integrations` or `onboarding`), settings, and `/api/settings/llm` (which provider and model a user's outreach drafts use) |

Backend switches (defaults shown): `INROAD_RESEARCH_BACKEND=sourcing`,
`INROAD_MATCH_DISCOVERY_BACKEND=sourcing`, `INROAD_RESEARCH_ORCHESTRATION=job`.
`legacy` selects the old in-API Olostep/LLM research; there is no automatic
fallback between the two.

The API worker runs `complete_company_research` (research through sourcing,
the user's enrichment overlay, the save) and `match_companies` (the match
graph). Its `job_timeout` covers the discovery wait, the research wait,
people/signals collection and the save.

`SourcingClient` (`services/sourcing_client.py`) signs every call with a
short-lived Ed25519 service token (`core/service_tokens.py`), retries 429/5xx
with backoff, treats "collector turned off" 503s as not collected, and never
follows redirects or logs tokens.

## 7. How sourcing works

Layers: `api/` (HTTP) -> `services/` (orchestration) -> `discovery/`,
`crawl/`, `extraction/`, `ats/`, `signals/` (pure components) -> `net/`
(`SafeFetcher`, the only outbound HTTP for site traffic, with SSRF checks on
every hop) and `db/` (the only SQL).

| Route | Scope | What it does |
|---|---|---|
| `POST /v1/company-research`, `GET /{id}`, `/{id}/results`, `/{id}/dossier`, `POST /{id}/retry` | `research:collect` / `research:read` | Research one domain; dossier v2 is the structured result |
| `POST /v1/company-discovery`, `GET /{id}` | `research:collect` / `research:read` | Find companies hiring for roles (off by default) |
| `POST /v1/company-people/runs`, `GET /runs/{id}`, `GET /v1/company-people` | `people:*` | People named on the company's own pages |
| `POST /v1/company-signals/runs`, `GET /runs/{id}`, `GET /v1/company-signals` | `signals:*` | Dated, evidence-backed events from first-party news/press/blog |

### Research pipeline (one run)

```mermaid
flowchart TB
    start(["claim run<br/>attempt+1, 2-min lease, heartbeat 30 s"]) --> disc
    disc["Website discovery<br/>homepage, robots.txt, sitemaps<br/>classify and prioritize URLs"] --> crawl
    crawl["Controlled crawl<br/>official host only, robots on every hop,<br/>clean text, dedupe by hash"] --> gaps
    gaps{"Gap planner<br/>thin page? missing about,<br/>products, careers, leadership?"}
    gaps -- "no gap" --> extract
    gaps -- "gap, budget left" --> olo["Olostep<br/>site-restricted search, or render a thin page;<br/>hits fetched first-party; cached 24 h"]
    olo --> extract
    crawl --> atsref["Board links on home/careers pages"]
    atsref --> ingest["ATS ingestion (JOB_INGESTION_ENABLED)<br/>Greenhouse / Lever / Ashby public APIs<br/>one fenced transaction per board"]
    extract["LLM extraction (Gemini or Anthropic)<br/>company profile, products, leadership,<br/>engineering, hiring; every fact needs a quote<br/>that is verified against the page"] --> done
    done(["one fenced transaction:<br/>documents, facts, evidence, summaries<br/>-> completed"])
    ingest -. "jobs_summary" .-> done
```

Budgets per run: crawl pages and requests from policy, Olostep at most 4 calls,
LLM `max_calls` with per-request input and output token caps; every HTTP
attempt, retries included, is counted before it is sent. Failures become
generic `partial_failures` and per-category coverage, never invented facts.

### Run lifecycle

```mermaid
stateDiagram-v2
    [*] --> pending: POST (idempotent per caller + request_id)
    pending --> running: worker claims (attempt+1, lease)
    running --> running: lease expired, re-claimed (max 3 attempts)
    running --> completed: fenced completion
    running --> failed: error, deadline, abandoned
    pending --> failed: dispatch_failed / dispatch_lost (30 min)
    failed --> pending: POST /retry (retryable codes only)
    completed --> [*]
```

## 8. Research, end to end

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser (web)
    participant A as inroad-api
    participant W as API worker
    participant R as Redis
    participant S as inroad-sourcing
    participant SW as Sourcing worker
    participant X as Company site / ATS / Olostep / Gemini

    B->>A: POST /api/companies/research/stream?domain=acme.com (user JWT)
    A->>R: enqueue complete_company_research (job id per user, domain, hour)
    A-->>B: stream opens, X-Inroad-Research-Resumable: 1
    W->>S: POST /v1/company-research {domain, request_id, max_age_seconds} (service JWT)
    alt fresh run for this domain exists
        S-->>W: 200 reused: true
    else
        S->>SW: enqueue research_company(run_id)
        S-->>W: 202 pending
        SW->>X: discovery, crawl, gap-fill, extraction, ATS
        SW->>S: completed (fenced)
    end
    loop until terminal
        W->>S: GET /v1/company-research/{id}
    end
    W->>S: GET /{id}/dossier (v2)
    W->>S: people and signals runs (optional collectors)
    W->>W: map dossier, apply the user's Apollo/Hunter overlay
    W->>A: save company for this user (Postgres)
    W->>R: append progress events, then complete
    R-->>B: events replayed on the stream (also after a reconnect)
```

The same domain asked by many users within the reuse window costs one sourcing
run: the request id is per domain and hour, and `max_age_seconds` reuses a
recent completed run. A forced refresh uses a 10-minute request id and
`max_age_seconds=0`.

## 9. Job matching, end to end

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant A as inroad-api
    participant W as API worker (match graph)
    participant S as inroad-sourcing
    participant O as Olostep

    B->>A: POST /api/companies/match
    A->>W: enqueue match_companies (pipeline_runs row)
    W->>W: build minimized request from profile<br/>(roles, generic skills, city, remote)
    W->>S: POST /v1/company-discovery (service JWT)
    S->>O: ATS-restricted searches per role (budgeted, cached)
    S->>S: parse hits, resolve domains, dedupe
    S-->>W: candidates with evidence and confidence
    W->>W: drop the user's saved companies<br/>Stage B: rank against the full profile
    par top N candidates
        W->>S: research (shared, fresh-reusing)
    end
    W->>A: save matches with matched_role_* (pipeline_steps logged)
    B->>A: GET /api/companies/match/{run_id}
```

Ranking is deterministic and explainable (role-title overlap, skill mentions,
resolution confidence) and happens only in the API. One candidate whose
research fails is dropped; the match continues.

## 10. Security boundaries

```mermaid
flowchart LR
    B["Browser"] -- "user access JWT (HS256),<br/>refresh token rotation" --> A["inroad-api"]
    A -- "service JWT: EdDSA, aud inroad-sourcing,<br/>kid, scope per call, 2 min, jti" --> S["inroad-sourcing"]
    S -- "SafeFetcher: DNS/IP checks every hop,<br/>host containment, robots.txt, size/time caps" --> X["Public web"]
    S -- "HostContainedTransport,<br/>no redirects, budgets" --> P["Olostep / Gemini"]
    A -- "PublicOnlyTransport for company URLs;<br/>user's own Apollo/Hunter/Gmail credentials" --> E["Per-user providers"]
```

- The API authorizes users: every user-data query filters by `user_id`.
- Sourcing authorizes services: keys come only from
  `SERVICE_AUTH_TRUSTED_ISSUERS`; no key configured means 503, never open.
  Runs belong to the verified caller; another caller's run is a 404.
- Tests in both backends blank every provider key, refuse public DNS lookups
  and refuse non-loopback connections, so a missing mock fails instead of
  calling a provider.

## 11. Configuration that changes behaviour

| Setting | Service | Default | Effect |
|---|---|---|---|
| `INROAD_RESEARCH_BACKEND` | api | `sourcing` | `legacy` = old in-API research |
| `INROAD_MATCH_DISCOVERY_BACKEND` | api | `sourcing` | `legacy` = old in-API Olostep + LLM discovery |
| `INROAD_RESEARCH_ORCHESTRATION` | api | `job` | Research runs in the API worker |
| `INROAD_RESEARCH_MAX_AGE_SECONDS` | api | 86400 | Reuse window for shared research |
| `INROAD_SOURCING_BASE_URL`, service key settings | api | empty | Empty = sourcing not configured |
| `LLM_PROVIDER` and selected provider key/model | sourcing | `anthropic` | Extraction provider (Anthropic, Gemini, Groq, or ModelScope) |
| `LLM_PROVIDER` | api | `modelscope` | Platform default for outreach drafts and the legacy paths |
| `RESUME_PARSE_LLM_PROVIDER` | api | `gemini` | Resume parsing, platform key only; needs that provider's key (`GEMINI_API_KEY`) |
| `OLOSTEP_COLLECTION_ENABLED` | sourcing | false | Gap-fill during research |
| `COMPANY_DISCOVERY_ENABLED` | sourcing | false | `/v1/company-discovery` |
| `JOB_INGESTION_ENABLED` | sourcing | false | ATS openings |
| `PEOPLE_*`, `SIGNAL_*` | sourcing | false | People and news collectors |
| `SERVICE_AUTH_TRUSTED_ISSUERS` | sourcing | empty | Empty = every authenticated route 503 |

## 12. Running and testing it

- Local stack: `inroad-docs/local/inroad-local.sh up [dev|acceptance|validation]`
  starts ten processes (web, API and worker, sourcing and worker,
  intelligence and worker, admin API and worker, and admin web) against
  loopback Postgres and Redis.
  `--mock-olostep` and `--fixture-extraction` keep it free of paid calls.
- Browser acceptance: `node inroad-docs/local/acceptance.mjs` (19 checks:
  signup to report, restart recovery, user isolation, matching, mobile layout).
- Backend suites: see `sourcing-migration.md` section 12. Each runs against its
  own disposable database and Redis DB.
- Single controlled live runs: `inroad-sourcing/scripts/run_one_research_job.py`
  (isolated database and queue, hard provider budgets, one attempt).
