# inroad-api

`inroad-api` is the FastAPI backend and its arq worker. It owns every user's data, authenticates users, runs matching and outreach, and is the only service the web app calls. It delegates public company data to sourcing, opportunity alerts to intelligence, and planning and chat to agents, and it signs every one of those calls with a service token.

## Responsibilities

- Accounts, sessions, Google sign-in, email verification and password reset.
- Profile, resume parsing and the career-arc document.
- Goals (one per journey) and the pipeline runs that work on them.
- Saved companies, people, notes, ratings and the daily "today" queue.
- Outreach: evidence, drafting, scheduling, sending through the user's Gmail, reply tracking. See [../outreach.md](../outreach.md).
- Connections: Gmail and Apollo over OAuth, and API keys for Hunter, Prospeo, OpenAI, Groq, ModelScope and Gemini, encrypted at rest.
- The internal tool surface that agents calls (`/internal/v1`).

It does not crawl the web. Reading the outside world is sourcing's job: [sourcing.md](sourcing.md). One narrow exception is the founder's [website check](#founder-website-check), which fetches the founder's own site.

## Tech stack

Python 3.11 or newer (the Dockerfile and CI use 3.12), FastAPI, Pydantic 2, SQLAlchemy 2 (async) with asyncpg, Alembic migrations, PostgreSQL, Redis with arq, LangGraph for the company-match graph, httpx for outbound calls, PyJWT and bcrypt for auth, and `cryptography` (Fernet) for stored keys. LLM clients sit behind one `BaseLLMProvider` interface with OpenAI, Groq, Gemini, Anthropic and ModelScope implementations. See [LLM providers](../llm-providers.md).

## Module layout

```
app/
  main.py            app wiring: middleware, routers, error handlers, lifespan
  routers/           HTTP only, one file per area
  services/          business logic; connectors/ holds Gmail, Apollo, Hunter, Prospeo, LLM key handling
  db/                the only SQL; every user-data query filters by user_id
  models/            SQLAlchemy models
  schemas/           Pydantic request and response models
  core/              settings, config, auth, crypto, rate limits, service tokens, LLM providers
  goals/             goal CRUD, run dispatch and run lifecycle
  journeys/          one package per journey (job_seeker, founder, explore, meet_people)
  pipelines/         LangGraph match graph and the per-journey pipelines
  jobs/              arq job functions and cron jobs, plus worker.py
  outreach_evidence/ outreach_writer/ outreach_governor/ outreach_auto/ outreach_learning/ routines/
  utils/             shared HTTP client and small helpers
alembic/             migrations
evals/               matching evaluation harness
```

The dependency direction is routers, then services, then db. Routers contain no business logic. Errors use one shape everywhere:

```json
{ "error": { "code": "machine_readable_code", "message": "Human text", "details": {} } }
```

## Goals and journeys

A goal is what a person is trying to do. Each goal belongs to one journey. A journey is a package that declares a `JourneySpec`: its key, intent model, run kinds, the arq job for each run kind, its routers, and the purpose of its first outreach message. Adding a journey means writing the package and adding one line to `journeys/registry.py`.

| Journey key | Purpose | Run kinds |
|---|---|---|
| `job_seeker` | Find companies that fit a job search and contact people there | `company_match`, `outreach_draft` |
| `founder` | Find likely customers for a product and the buyer at each. A new search sends what earlier searches found as `already_found`, and reading a run returns every finished search of the product together (newest first, `found_in` per item, a `searches` summary), so searching again adds to the lists instead of replacing them | `founder_customers`, `founder_product_read` |
| `explore` | Learn about an industry or area | none of its own. Its router serves `/api/explore` from a copy of what sourcing publishes. See [Industry Explore](../industry-explore.md) |
| `meet_people` | Find people worth meeting | `meet_people_find` |

A person can have a limited number of goals active at once and a limited number of runs working at once. Extra runs wait as `pending` pipeline runs until a dispatcher cron finds a free slot.

Goal-scoped routes are mounted twice: once under `/api/...` and once under `/api/goals/{goal_id}/job-seeker/...`. The web app also sends an `X-Inroad-Goal` header. The API honours it only when the id is one of the caller's own goals.

## Routers by area

All routes require a user access token unless noted. Prefixes are shown as mounted.

| Area | Prefix | What it covers |
|---|---|---|
| Health | `/health` | Liveness (no auth) |
| Auth | `/api/auth` | Signup, verify email, resend, login, Google start and callback, current user, change password, forgot and reset password, refresh, logout |
| Onboarding | `/api/onboarding` | Draft of facts found about a new user, the intake conversation turn, free-text understanding, lookup retry and link, completion |
| Profile and resume | `/api/profile`, `/api/resume`, `/api/career-arc` | Profile read and write, resume parse, career-arc parse run and document |
| Goals | `/api/goals` | Create, list, order, update, pause, resume, finish, delete, start a run, read the latest or a specific run |
| Companies | `/api/companies` | List, overview, insights, recently funded, detail, stage, primary contact, ratings, research stream and status, contact search |
| Matching | `/api/companies/match`, `/api/goals/{id}/job-seeker/match` | Start a match run, list runs, latest, by id |
| People | `/api/people` | List, detail, stage, outcomes, enrichment (`/{id}/enrich`, `/{id}/outcome`) |
| Outreach | `/api/people/{id}/outreach`, `/api/outreach` | Drafts, draft runs, save edits, Gmail draft, send, schedule, cancel schedule, batch approve, auto-send log, evidence pack, sender domain check |
| Today, review, messages, notifications | `/api/today`, `/api/review`, `/api/messages`, `/api/notifications` | Daily queue and its actions, items waiting for review, message threads, opportunity notifications |
| Connections and settings | `/api/connections`, `/api/settings` | Provider connections and OAuth, user settings, per-purpose LLM assignment, learned preferences |
| Do not contact | `/api/do-not-contact` | Address and domain block list |
| Founder and explore | `/api/goals/{id}/founder/...` (see [Founder replies, calls and decisions](#founder-replies-calls-and-decisions) and the sections after it), `/api/founder/product-file`, `/api/founder-brief`, `/api/industries`, `/api/discover` | Founder products and customer runs, briefs, industry maps, discover queries |
| Explore and saved | `/api/explore`, `/api/saved` | Industry pages, asking for an industry, search history, the news feed, saved and followed items. See [Industry Explore](../industry-explore.md) |
| Journey-specific | `/api/goals/{id}/meet-people/...` | Meet-people search runs and people |
| Agents relay | `/api/ask`, `/api/projects`, `/api/tailor`, `/api/journey-recommendation` | Thin relays to inroad-agents. The user's token is checked here, then the call is forwarded with a service token. |
| Internal | `/internal/v1` | Tools for inroad-agents. Hidden from the OpenAPI schema. Service token and user capability required. |

A founder can say a company is not a fit (`PUT /api/goals/{id}/founder/products/{product_id}/not-a-fit`, with a reason) and put it back (`DELETE` with `?name=`). The list is kept on the product. The company leaves the results, later searches are told to leave it out, emails waiting to go to it are cancelled, and automatic sending skips it. The reason can also leave out its whole kind, such as agencies.

### Founder replies, calls and decisions

These routes are under `/api/goals/{goal_id}/founder`. The goal must be the caller's founder goal. A customer is a person the founder started a message to. In the `/customers/{person_id}` routes, the id of a saved company the founder wrote to also works.

| Route | What it does |
|---|---|
| `POST /outreach/{person_id}/reply` | Drafts a reply to a message the customer sent. Takes `their_message`, and optionally `wish` and `current_reply`. Saves and sends nothing |
| `GET /calls` | Customers with a call or a decision: `person_id`, `starts_at`, `meeting_status`, `result` |
| `GET /customers/{person_id}/call` | One customer: proof, meeting, decision and timeline, plus days to yes, customer number and similar companies not yet written to when the answer was yes |
| `PUT /customers/{person_id}/meeting` | Books or moves the call. Booking again after a finished call clears the preparation |
| `DELETE /customers/{person_id}/meeting` | Removes a planned call. A finished one answers 409 |
| `POST /customers/{person_id}/meeting/prep` | Writes the preparation from the saved proof and the product. Answers 409 when nothing with a source is known |
| `PUT /customers/{person_id}/meeting/prep` | Changes the aim or the checklist while the call is planned |
| `POST /customers/{person_id}/meeting/summary` | Turns notes into promises, a next step, a quote and things to remember. Saves nothing |
| `PUT /customers/{person_id}/meeting/outcome` | Saves the notes and what was agreed, and marks the call done. Stages do not change |
| `PUT /customers/{person_id}/result` | Records `won`, `not_yet` or `no`, with an optional `agreed` text. With `no`, an optional `reason` (up to 200 characters) is kept. Leaving it out keeps the saved one and an empty string clears it |
| `DELETE /customers/{person_id}/result` | Removes the decision. Undoing `won` puts the earlier stages back |

`GET /calls` also returns `lost_reason`. For a `won` customer, the call page carries `learnt`: why the company was chosen, what the founder noted from the call, and how each kind of customer has answered, all counted from saved rows with no model call.

`won` moves the person, and the saved company of the same website, to closed, and cancels scheduled emails to that person that are not already sending. Changing `won` to another result puts the earlier stages back.

The reply, the preparation and the summary use the user's drafting model (`services/model_call.py`) and are checked in code. A reply that claims a relation no fact states, adds a number or weekday that nothing given holds, or tells the reader not to write is asked for once more, then refused with 422 (`services/reply_writer.py`, `services/claims.py`). Preparation lines with no saved fact behind them are dropped. A quote is kept only when it is in the notes word for word. These three `POST` routes share one per-user hourly limit (`FOUNDER_WRITE_PER_USER`).

The meeting logic (`services/meetings/`) and the `meetings` table are shared with meet people.

### Founder search controls

| Route | What it does |
|---|---|
| `POST /products/{product_id}/customers/{run_id}/stop` | Ends a pending or running search and keeps what it has found. Sourcing has no cancel call, so its search finishes there, and the API reads nothing more. Stopping an ended search changes nothing |
| `POST /products/{product_id}/customers/like` | Starts a search for companies like the one named (`company`, a name or website, not an email address). Answers 409 `search_running` when a search is already working |
| `GET`, `PUT /products/{product_id}/search-settings` | `frequency` (`off`, `daily`, `weekly`), `watching` and `next_run_at`. Turning on `watching` while the frequency is off sets it to weekly |
| `GET /search-alerts` | The in-app notices for watched products: a later search found companies that no earlier search had and that the founder has not left out. Up to 50, newest first |

The `founder_scheduled_searches` cron starts the searches that are due. They use the same hourly limit and one-search-per-product rule as the button. A founder with no session issued in the last 14 days gets none.

### Founder reminders and notifications

| Route | What it does |
|---|---|
| `GET`, `POST /reminders` | Open reminders and those done in the last two weeks, soonest first. A reminder has a note and a date, and may name a customer or company. At most 300 can be open |
| `PATCH`, `DELETE /reminders/{reminder_id}` | Marks done or not done, changes the date or note, or removes it |
| `GET /notifications` | `items` (up to 50 from the last 60 days), `upcoming` (up to 10), `unread_count` and `muted` |
| `POST /notifications/read` | Marks everything read |
| `PUT /notifications/settings` | Sets which groups are muted: `answers`, `companies`, `everything` |

Notifications are not stored. They are built on each read from answers, finished searches, booked calls, due reminders and scheduled sends. Only the read time and the muted groups are saved. These are in-app only and separate from the opportunity `/api/notifications`.

### Founder history, reports and checks

| Route | What it does |
|---|---|
| `GET /history` | What happened in the pipeline, newest first |
| `GET /report` | Totals and six weeks of found, written, sent, answered, calls and won, plus answers by customer kind, answer times and why companies were left out. All counted from saved rows |
| `GET /products/{product_id}/site-check` | The [website check](#founder-website-check) |
| `GET`, `PUT /products/{product_id}/checks` | The founder's own checks for a product, at most 5. Before any are saved, starting checks are returned with `saved: false` |

Reading a search result adds to each customer a `fit` (`strong`, `good` or `partial`, a score and reasons) and the answer to each check (`pass`, `fail` or `unknown`). Rules in `services/fit.py` work these out on each read, with no model call. A check answers `unknown` when the pages read do not say.

### Founder writing, answers and files

| Route | What it does |
|---|---|
| `GET`, `PUT /writing` | The goal's rules (up to 10), tone (`like_me`, `friendly`, `direct`, `formal`) and the never-on-Friday switch, plus what the founder's edits changed. A goal with nothing saved follows the user's writing settings |
| `POST /writing/sample` | Writes one email with the given rules to try them. Saves and sends nothing |
| `POST /outreach/{person_id}/sound` | Rewrites the middle of an email (`shorter`, `warmer` or an instruction). The greeting and sign-off stay, and a rewrite that adds a fact, name, number, day or link is refused. Saves nothing |
| `POST /outreach/{person_id}/reply/send` | Sends the founder's answer from their Gmail, in the same thread when there is one, after the outreach send guard. The same text cannot go to the same person twice. Stops follow-ups still waiting |
| `POST /api/founder/product-file` | Reads a PDF, DOCX or text file (up to 5 MB) and suggests product fields, each checked against a quote from the file. No goal is needed and the file is not stored |

The never-on-Friday rule refuses a schedule on a Friday in the user's time zone (`schedule_on_quiet_day`), and the send worker moves a due send that falls on a Friday by one day. The sample, sound, send and file routes share the `FOUNDER_WRITE_PER_USER` hourly limit with the reply and call drafting routes, as does saving checks. Reminder and notification writes have their own limit.

### Founder website check

`services/site_check.py` fetches the founder's own website, taken from the product or the last site read, and measures three things: how long the home page takes to arrive, six safety checks (https and response headers), and which of up to 8 pages AI assistants can read (`robots.txt` for GPTBot, ClaudeBot and PerplexityBot, `noindex`, and text that shows only after scripts run). No model is used.

It uses the public-only HTTP client, which refuses private addresses on every redirect hop, with a time limit per request and for the whole check and a cap on page size. A finished result is kept in process memory for one hour, and reading the site again makes a new check. Only real fetches count against the per-user hourly limit (`FOUNDER_SITE_CHECK_PER_USER`).

The interactive schema is served at `/docs` and `/openapi.json`. The web app's typed client is generated from it.

## Authentication

- **Access token.** An HS256 JWT signed with `JWT_SECRET`, valid for 15 minutes. `core/auth.require_user_id` verifies it on every authenticated route and rejects tokens whose `type` is not `access`.
- **Refresh token.** An opaque random value valid for 7 days. Only its hash is stored. `POST /api/auth/refresh` exchanges it for a new access token. Logout, password change and password reset revoke refresh tokens.
- **Passwords.** Hashed with bcrypt.
- **Google sign-in.** The backend runs the authorisation-code exchange, because the client secret never goes to a browser. The callback hands the session back to the web app's `/auth/callback` page.
- **Verification and reset email.** Sent from a dedicated sender account configured for the deployment. With no refresh token configured, the link is written to the log in development instead of being sent.
- **Service callers.** Routes under `/internal/v1` are the only routes reached by another service. They are verified by `core/inbound_auth`. See [../service-auth.md](../service-auth.md).

Request limits are counted in Redis and keyed by client IP, by email in the request body, or by user. Auth routes and every route that spends paid provider quota (research, match, Ask, drafting, resume parsing, key saving, enrichment) have a policy in `core/rate_limit_policies.py`. A setting controls how many reverse proxies are trusted when reading the client address.

## Background jobs

The worker is a separate process: `arq app.jobs.worker.WorkerSettings`. It is not started by the web process. Job functions and crons are summarised below. The full picture, including other services, is in [../async-jobs.md](../async-jobs.md).

| Job | Kind | Purpose |
|---|---|---|
| `complete_company_research` | on demand | Research one company through sourcing, apply enrichment, save |
| `match_companies` and per-journey jobs | on demand | Run a goal's pipeline. Registered from each journey spec |
| `draft_outreach_job` | on demand | Write outreach drafts for a person |
| `parse_career_arc_job`, `onboarding_lookup_job` | on demand | Parse a career document; look up public facts for a new signup |
| `research_agent_matches` | on demand | Research matches that agents saved |
| `founder_scheduled_searches` | cron | Start founder searches whose daily or weekly time has come. Runs at minutes 5, 20, 35 and 50 |
| `copy_industries` | cron and on demand | Copy newer Explore industries from sourcing. Off unless `INROAD_EXPLORE_COPY_ENABLED` |
| `sync_ratings`, `sync_opportunities` | on demand and cron | Exchange ratings and opportunity matches with intelligence |
| `send_user_due_job`, `check_user_replies_job` | fan-out | Per-user send and reply-check work |
| crons | scheduled | Sync opportunities, expire stale runs, dispatch pending runs, daily agents review, scheduled sends, reply checks, nightly routines, founder scheduled searches |

Every goal run is a row in `pipeline_runs` with a status. A shared job wrapper claims the run before doing work, so an arq retry of the same job finds it claimed and does nothing. A sweep fails runs left pending or running past their time limit.

## Integrations

| Integration | Used for | Notes |
|---|---|---|
| inroad-sourcing | Research, discovery, people and signal runs | `SourcingClient` signs each call, retries rate-limit and server errors with backoff, never follows redirects, and never logs tokens |
| inroad-intelligence | Opt-in profile snapshots, ratings, opportunity matches | Sync is a no-op when unconfigured |
| inroad-agents | Hand-off of runs, Ask Inroad relay | Off by default. Disabled means fixed pipelines run and Ask answers 503 |
| Gmail | Create drafts, send, and read message headers for reply and bounce detection | The user's own account over OAuth. Scopes are compose and metadata, never message bodies |
| Apollo, Hunter, Prospeo | Contact lookup and email checks | The user's own credentials. Lookups are capped per user per month |
| LLM providers | Resume parsing, outreach drafts, legacy research paths | See [LLM providers](../llm-providers.md) |
| Search and render provider | Only on the legacy research and discovery paths | Default paths use sourcing instead |
| Gravatar and GitHub | Optional signup lookup of public facts for a verified address | Can be switched off per deployment |

## Configuration surface

Settings are read from environment variables by two modules: `core/settings.py` (pydantic-settings, most application settings) and `core/config.py` (research pipeline limits and provider endpoints). Names only are listed here. Defaults and comments are in `.env.example`. See [../configuration.md](../configuration.md) for how flags behave across services.

| Group | Variables |
|---|---|
| Core | `DATABASE_URL`, `REDIS_URL`, `INROAD_ARQ_QUEUE_NAME`, `ENV`, `LOG_LEVEL`, `ALLOWED_ORIGIN`, `APP_URL` |
| Secrets | `JWT_SECRET`, `FERNET_KEY` (independent of each other) |
| Service tokens (outbound) | `INROAD_SERVICE_TOKEN_ISSUER`, `INROAD_SERVICE_TOKEN_KEY_ID`, `INROAD_SERVICE_TOKEN_PRIVATE_KEY`, `INROAD_SERVICE_TOKEN_LIFETIME_SECONDS` |
| Sourcing | `INROAD_SOURCING_BASE_URL`, `INROAD_SOURCING_CONNECT_TIMEOUT_SECONDS`, `INROAD_SOURCING_READ_TIMEOUT_SECONDS`, `INROAD_SOURCING_MAX_ATTEMPTS`, `INROAD_SOURCING_RESEARCH_TIMEOUT_SECONDS`, `INROAD_SOURCING_DISCOVERY_TIMEOUT_SECONDS`, `INROAD_SOURCING_PEOPLE_SEARCH_TIMEOUT_SECONDS`, `INROAD_SOURCING_CUSTOMER_SEARCH_TIMEOUT_SECONDS` |
| Backend selection | `INROAD_RESEARCH_BACKEND`, `INROAD_MATCH_DISCOVERY_BACKEND`, `INROAD_RESEARCH_ORCHESTRATION`, `INROAD_RESEARCH_MAX_AGE_SECONDS` |
| Matching | `INROAD_MATCH_RESEARCH_CONCURRENCY`, `INROAD_MATCH_WIDEN_BELOW`, `INROAD_MATCH_START_ON_PROFILE_SAVE`, `INROAD_MATCH_READY_EMAIL_ENABLED`, `MATCH_MAX_TARGET_ROLES`, `MATCH_DEFAULT_COMPANY_COUNT`, `MATCH_MAX_SEARCH_HITS` |
| Goals and runs | `INROAD_GOALS_MAX_ACTIVE`, `INROAD_MAX_CONCURRENT_RUNS_PER_USER`, `INROAD_CONTACT_WINDOW_DAYS` |
| Sending safety | `INROAD_SEND_DAILY_CAP`, `INROAD_SEND_TRUST_GATE_ENABLED`, `INROAD_SEND_MIN_GAP_SECONDS`, `INROAD_SEND_RAMP_DAYS`, `INROAD_SEND_RAMP_CAPS`, `INROAD_SEND_BOUNCE_WINDOW`, `INROAD_SEND_BOUNCE_LIMIT`, `INROAD_SEND_BOUNCE_DAYS`, `INROAD_FOLLOWUPS_MAX` |
| Intelligence | `INROAD_INTELLIGENCE_BASE_URL`, `INROAD_INTELLIGENCE_TIMEOUT_SECONDS` |
| Agents | `INROAD_AGENTS_ENABLED`, `INROAD_AGENTS_BASE_URL`, `INROAD_AGENTS_TIMEOUT_SECONDS`, `INROAD_AGENTS_TRUSTED_ISSUERS`, `INROAD_AGENTS_CALLERS`, `INROAD_AGENTS_DAILY_REVIEW_ENABLED`, `INROAD_AGENTS_DAILY_REVIEW_HOUR_UTC`, `INROAD_AGENTS_DAILY_REVIEW_MAX_USERS`, `INROAD_AGENTS_DAILY_REVIEW_SPREAD_SECONDS` |
| Journey features | `INROAD_JOB_SEEKER_READINESS_ENABLED`, `INROAD_JOB_SEEKER_EVIDENCE_ENABLED`, `INROAD_JOB_SEEKER_EVIDENCE_TIMEOUT_SECONDS`, `INROAD_MEET_PEOPLE_RUNS_PER_DAY` |
| Onboarding lookup | `INROAD_ONBOARDING_LOOKUP_ENABLED`, `INROAD_ONBOARDING_PERSON_LOOKUP_ENABLED`, `INROAD_ONBOARDING_LOOKUP_TIMEOUT_SECONDS`, `INROAD_ONBOARDING_DRAFT_TTL_HOURS` |
| Request limits | `INROAD_RATE_LIMIT_ENABLED`, `INROAD_TRUSTED_PROXY_HOPS`, `INROAD_ENRICHMENT_MONTHLY_CAP` |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `GMAIL_REDIRECT_URI`, `GMAIL_SENDER_EMAIL`, `GMAIL_REFRESH_TOKEN` |
| Apollo | `APOLLO_CLIENT_ID`, `APOLLO_CLIENT_SECRET`, `APOLLO_REDIRECT_URI`, `APOLLO_BASE_URL` |
| LLM | `LLM_PROVIDER`, `RESUME_PARSE_LLM_PROVIDER`, `LLM_MAX_OUTPUT_TOKENS`, `LLM_TIMEOUT_SECONDS`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `CLAUDE_API_KEY`, `CLAUDE_MODEL`, `GROQ_API_KEY`, `GROQ_MODEL`, `MODELSCOPE_API_KEY`, `MODELSCOPE_BASE_URL`, `MODELSCOPE_MODEL`, `MODELSCOPE_DISABLE_THINKING` |
| Legacy research | `OLOSTEP_API_KEY`, `OLOSTEP_BASE_URL`, `OLOSTEP_TIMEOUT_SECONDS`, `CAREERS_ROLES_TIMEOUT_SECONDS`, `SERVICE_TIMEOUT`, `TOTAL_TIMEOUT`, `CONNECT_TIMEOUT`, `USER_AGENT`, `MAX_NEWS_ITEMS`, `MAX_HOMEPAGE_BYTES`, `CACHE_TTL_SECONDS`, `HISTORY_LIMIT` |

## Running and testing

```bash
uv sync
docker compose up -d          # local Postgres 15 and Redis 7
uv run alembic upgrade head
uv run uvicorn app.main:app --port 8000
uv run arq app.jobs.worker.WorkerSettings
```

CI runs Ruff (lint and format check) and pytest, plus a malware scan. A script generates the Ed25519 key pair used for service tokens: `scripts/generate_service_keypair.py`.

## Design notes

- **Two research backends.** The default routes research and match discovery through sourcing. A `legacy` value selects the older in-API path. There is no automatic fallback between them.
- **Resume files are not stored.** A resume is read in process, parsed into structured fields, and the file and raw text are discarded. Parsing always uses a platform key, never a user's own.
- **Credentials are write-only.** Stored keys can be replaced or deleted but are never returned.
