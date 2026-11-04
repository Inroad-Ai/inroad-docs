# Inroad — system walkthrough

What exists today, end to end, and how each piece actually works. This is a
description of the code as it stands, not a plan. `project-overview.md` is
the architectural memory and rationale; `code-standards.md` is the rules.
This file is the map. `architecture/system-architecture.md` is the
current-state reference with the diagrams (services, stores, sequence
diagrams for research and matching, security boundaries); this walkthrough
links to it rather than repeating them.

Research, matching and the service split (§1-§4, §7, §13, §14, §17, §18)
were updated 2026-10-24 to the local working trees after the move of public
company research to `inroad-sourcing`. Other sections (auth, onboarding,
companies, data model, LLM layer, testing) predate that and may lag the
code in detail; `project-overview.md` wins where they disagree.

---

## 1. What the product is

You are job hunting and have decided the job board is a dead end. You build a
profile once. The platform finds companies that fit, researches each one
properly (the company's own site, hiring boards, people, news), and drafts
outreach that reads like a person did the homework.

Built today: accounts, onboarding driven by a resume parse, company research
by domain (done by `inroad-sourcing`, saved per user by `inroad-api`),
on-demand matching (Job Run), a saved companies pipeline with stages,
contacts with their own stage, Apollo/Hunter enrichment on the user's own
keys, and outreach drafts that can be written into or sent from the user's
own Gmail.

Not built yet: scheduled matching, pgvector matching, Twitter DMs, a full
record of sent mail. See `project-overview.md` §4.

---

## 2. Repo layout

```
Inroad/
├── CLAUDE.md                 rules that govern all work in this repo
├── README.md                 project summary, quickstart
├── CONTRIBUTING.md           dev setup, branch/commit rules, PR checklist
├── .github/
│   ├── workflows/ci.yml      backend pytest + ruff, frontend lint/build, on every PR
│   └── pull_request_template.md
├── .pre-commit-config.yaml   ruff + eslint, blocks a bad commit before it lands
├── docker-compose.yml        local Postgres 15 (inroad/inroad@5432)
├── docs/
│   ├── project-overview.md   architecture, by feature, plus rationale
│   ├── code-standards.md     KISS/DRY, layering, naming, checklists
│   ├── design-tokens.md      rationale per token
│   ├── product-identity.md   voice/positioning
│   ├── assets/                logo used in README.md
│   └── system-walkthrough.md this file
```

`inroad-api/` (FastAPI backend plus its arq worker), `inroad-web/` (Next.js
15 App Router frontend), `inroad-sourcing/` (FastAPI service plus its arq
worker for public company data), and `inroad-intelligence/` (FastAPI service
plus its arq worker for the opportunity feed) are separate sibling repos under
the `Inroad-Ai` org, cloned next to this one for local development.
`inroad-admin/` is the private Next.js administration frontend. It runs on
port 3001 and communicates only with the separate feature-gated admin API
deployment on port 8003; it is part of the local admin and full-stack runtime.
Folder paths below are relative to the service repositories, not this one.

Who talks to whom: the browser calls only `inroad-api`; `inroad-api` (its
routers and its worker) calls `inroad-sourcing` and `inroad-intelligence` with
service tokens; `inroad-sourcing` is the only service that crawls company
sites and calls Olostep and the extraction LLM for research. Diagram:
`architecture/system-architecture.md` §2.

### Backend layers (`inroad-api/app/`)

| Layer | Rule | Contents |
|---|---|---|
| `routers/` | HTTP only. Parse, call a service, return. | auth, companies, connections, health, outreach, people, profile, research, resume, settings |
| `services/` | Business logic, doesn't know FastAPI exists | Sourcing path: `research_jobs` (the arq research job and progress log), `sourcing_research` (submit, wait, map dossier v2), `sourcing_client`, `match_discovery` (Stage A request, Stage B ranking). Per-user: companies, people_records, profile, resume_parse, outreach, outreach_gmail, auth, auth_email, email, google_oauth, settings, `connectors/` (Apollo, Hunter, Gmail, enrichment waterfall). Legacy research only: research, homepage, news, hiring, linkedin, people, synthesis, olostep_client, `sources/` |
| `pipelines/` | LangGraph match graph | company_match_graph, build_search_queries, discover_candidates, research_candidate, save_matches, step_logging |
| `jobs/` | arq | worker (`match_companies`, `complete_company_research`), match_companies |
| `schemas/` | Pydantic in/out models, one per boundary | auth, company, connection, dossier, health, match, outreach, people, pipeline, profile, resume, settings, sourcing |
| `db/` | The only layer that touches Postgres | users, auth_tokens, profiles, companies, people, connections, outreach, pipeline_run, pipeline_step, research_run, settings, session, plus in-memory cache/history (legacy research only) |
| `models/` | SQLAlchemy 2.0 ORM tables | user, refresh_token, auth_token, profile, company, person, connection, outreach_draft, pipeline_run, pipeline_step, research_run, user_settings |
| `core/` | config, settings, logging, auth verify, security, crypto, errors, arq_pool, service_tokens, `llm/` | |
| `utils/` | pure helpers | domain, email_html, http_client, resume_text, safe_transport |

### Sourcing layers (`inroad-sourcing/app/`)

`api/` (HTTP: company_research, company_discovery, company_people,
company_signals, health) → `services/` (orchestration: research_run,
website_discovery, website_crawl, source_augmentation, extraction,
research_dossier, job_ingestion, company_discovery, people and signal
services) → pure components (`discovery/`, `crawl/`, `extraction/`, `ats/`,
`signals/`, `people/`) → `net/` (`SafeFetcher`, the only outbound HTTP for
site traffic) and `db/` (the only SQL, schema `sourcing`). `jobs/` holds
the worker: `research_company`, `discover_companies`,
`collect_company_people`, `collect_company_signals`, plus recovery crons.
Details: `architecture/system-architecture.md` §7.

### Frontend tiers (`inroad-web/`)

- `app/` — route groups: `(marketing)`, `(auth)`, `(onboarding)`, `(dashboard)`
- `components/ui/` — design-system primitives, the only place tokens are touched
- `components/composed/` — feature components built out of `ui/` only
- `lib/` — api-client, auth-native, types, formatters, domain helpers
- `styles/tokens.css` — single source of truth for color/type/spacing
- `middleware.ts` — route gating and silent token refresh

---

## 3. Stack

**Backend:** FastAPI, Pydantic v2, SQLAlchemy 2.0 async + asyncpg, Alembic,
httpx (one shared `AsyncClient`), BeautifulSoup, pdfplumber / python-docx,
PyJWT + bcrypt, tenacity, openai SDK (pointed at ModelScope) and groq.

**Frontend:** Next.js 15 App Router, React 19, TypeScript, Tailwind driven by
CSS custom properties, `openapi-fetch` + `openapi-typescript`, `jose` for
Edge-runtime JWT verification, `recharts` for the Overview charts.

**Infra:** Postgres 15 (separate API, sourcing, and intelligence databases;
the sourcing service owns the `sourcing` schema). Redis for three arq queues,
the API's research progress logs, sourcing's per-caller quotas, and provider
caches. Three worker processes (api-worker, sourcing-worker, intel-worker).
Olostep (called from sourcing) provides optional gap-fill and discovery search.
Anthropic, Gemini, Groq, or ModelScope can perform sourcing extraction. Gmail
API supports transactional mail and a user's own drafts and sends. No object
storage. Process and store diagram:
`architecture/system-architecture.md` §3.

**Enforcement:** `ruff` (lint + format, `inroad-api/pyproject.toml`) and
`eslint` (`inroad-web/.eslintrc.json`), both run in a git pre-commit hook
(`.pre-commit-config.yaml`) and again in CI (`.github/workflows/ci.yml`) on
every PR alongside the full `pytest` suite and `next build`. Deliberately
only at those two points — commit and PR — not on every edit; there's no
per-file hook, since re-running a linter after every small change is
overhead a one-line fix doesn't need.

---

## 4. The end-to-end user flow

```mermaid
flowchart TD
    A[Landing page /] --> B[Sign up or Continue with Google]
    B --> C{Email + password?}
    C -->|yes| D[Confirmation email → /verify-email?token=…]
    C -->|Google| E[/api/auth/google/start → Google → callback → #fragment/]
    D --> F[Tokens stored in cookies]
    E --> F
    F --> G{Has a profile row?}
    G -->|no| H[/onboarding — 11-step flow, resume first/]
    G -->|yes| I[/overview/]
    H --> J[PUT /api/profile] --> I
    I --> K[/research — type a domain/]
    K --> L[POST /api/companies/research/stream]
    L --> W[API worker job complete_company_research]
    W --> S[inroad-sourcing research run, dossier v2, people, signals]
    S --> M[Mapped, enriched with the user's keys, company upserted, run logged]
    I --> J2[/research: Job Run/]
    J2 --> MR[POST /api/companies/match: sourcing discovery, API ranking, research top N]
    MR --> M
    M --> N[/companies, /companies/id, /companies/pipeline/]
```

Concretely:

1. **Landing** (`app/(marketing)/page.tsx`) — Hero, SourcesSection, HowItWorks,
   SampleDossier, SpeedComparison, ProblemSection, FounderCredibility,
   Differentiation, Faq, Footer.
2. **Sign up** — either email+password (with a confirmation link that must be
   clicked before login works) or "Continue with Google".
3. **Post-auth routing** — `lib/auth.ts::resolvePostAuthPath` calls
   `GET /api/profile`. A 404 means onboarding was never finished → `/onboarding`.
   Otherwise → `/overview`.
4. **Onboarding** — resume upload is step 2 of 11, deliberately before the
   identity questions, so every later screen is a correction rather than
   typing from nothing. One `PUT /api/profile` at the end.
5. **Research** — type a domain on `/research`. The browser opens a progress
   stream on the API; the API worker does the research through
   `inroad-sourcing` and saves the result (§7). The run is tracked in a React
   context so it survives navigating away, and the stream is re-opened if the
   connection drops.
6. **Matching**: Job Run on `/research` starts a match run: sourcing finds
   candidate companies from a minimized request, the API ranks them against
   the full profile and researches the top ones (§7, Matching).
7. **Companies** — table, per-company report page, and a Kanban pipeline board
   with six stages. Open roles the research run found are listed on the
   company's own report page.

---

## 5. Auth, in detail

Native auth (built in-house). Supabase was removed in phase 7 — see the build
log. Two independent secrets: `JWT_SECRET` (HS256 signing) and `FERNET_KEY`
(reserved for encrypting future third-party tokens). Never derived from each
other.

### Token model

| Token | Type | TTL | Storage |
|---|---|---|---|
| Access | JWT HS256, `{sub, type:"access", iat, exp}` | 15 min | Browser cookie `inroad_access_token` |
| Refresh | Opaque `secrets.token_urlsafe(48)` | 7 days | `refresh_tokens` row, **SHA-256 hash only** |
| Email verification | Opaque | 24 h | `auth_tokens` row, purpose `email_verification` |
| Password reset | Opaque | 1 h | `auth_tokens` row, purpose `password_reset` |

Opaque, not JWT, for the last three: the table is already the source of truth
for validity (that's what makes revocation possible), so a signature adds
nothing. SHA-256 rather than bcrypt for hashing them: they are already
high-entropy random strings, so a slow KDF buys nothing.

Passwords: bcrypt, input truncated to 72 bytes up front so hash and verify
agree on what was actually checked.

### Flows (`services/auth.py`)

- **signup** — normalizes email to lowercase, rejects a taken address (409),
  creates the user, issues a verification token, sends mail. Returns **no
  session**: the account isn't usable until the link is clicked.
- **verify-email** — consumes the token, marks `email_verified_at`, and signs
  the user in. They just proved they own the inbox; bouncing them to a login
  form would be friction with no security value.
- **login** — 401 `invalid_credentials` for unknown email, wrong password, or
  a Google-only account (no password hash). 403 `email_not_verified` if
  unconfirmed.
- **forgot-password / resend-verification** — always return the same "if that
  address has an account, a link is on its way" message. The response is the
  enumeration surface, not the email.
- **reset-password** — consumes the token, sets the new password, marks the
  email verified, revokes **all** outstanding refresh tokens, then issues a
  fresh pair (revoke first, so the new session isn't caught by its own sweep).
- **Google sign-in** — authorization-code flow on the backend (the exchange
  needs the client secret, which cannot go to a browser).
  `GET /api/auth/google/start` → Google → `GET /api/auth/google/callback`.
  The callback links to an existing account **by email** rather than creating a
  second one, then redirects to `{APP_URL}/auth/callback#access_token=…&refresh_token=…`.
  Fragment, not query string: a fragment is never sent to a server, so the
  tokens stay out of access logs and `Referer` headers.
- **refresh** — checks the hash against the row, rejects revoked/expired,
  returns a new access token only.
- **logout** — revokes the refresh token; a no-op on an already-invalid one.

Issuing a new email token invalidates the outstanding ones for that purpose,
so a forwarded older link stops working.

### Email transport (`services/email.py`)

Gmail API with `gmail.send`, using a dedicated sender account authorized once
offline (`GMAIL_SENDER_EMAIL` + `GMAIL_REFRESH_TOKEN`). Never SMTP. Access
tokens are cached in-process and refreshed 60s early. **A send failure is
logged and swallowed, never raised** — signup and forgot-password must not
fail (or leak) because the mail provider is having a bad day. With no refresh
token configured, the link is written to the log instead, which is how local
dev works.

### Request-time verification (backend)

`core/auth.py::require_user_id` is the dependency on every authenticated
route: parse `Authorization: Bearer …`, decode against `JWT_SECRET`, require
`type == "access"`, return the `UUID`. Anything else is a 401. It also stamps
`request.state.user_id` for the logging middleware.

### Frontend session handling

- `lib/auth-native/browser.ts` — cookies, not localStorage, so middleware and
  Server Components read the same value without a round trip. **Not httpOnly**:
  a browser cannot set an httpOnly cookie from `document.cookie`; getting that
  would mean routing every auth call through a Next route handler. Documented
  trade-off, not an oversight.
- `ensureValidAccessToken()` — checks the `exp` claim locally (unverified — it
  only decides whether it's worth trying), refreshes if within 30s of expiry,
  clears cookies and returns `null` if there's no way to get a valid token.
  Called right before every API call.
- `middleware.ts` — gates `/onboarding`, `/research`, `/settings`, `/profile`,
  `/companies`, `/overview`. Verifies the access token with `jose`
  (works in the Edge runtime; `jsonwebtoken` does not). If it's expired it
  tries the refresh token, and on success writes the new value onto **both**
  the request and the response cookies, so a Server Component further down the
  same request sees the fresh token.
- `app/(dashboard)/layout.tsx` — verifies again server-side and redirects to
  `/` if invalid. Middleware already refreshed; a Server Component can't
  persist a cookie back to the browser, so this is a plain verify.

`JWT_SECRET` is mirrored into the web app's server-only env. There is no
single source of truth across the two codebases — the TTL constants in
`lib/auth-native/constants.ts` mirror `core/security.py` by hand.

---

## 6. Onboarding and the resume parse

### The eleven screens

`welcome → resume → name → email → phone → location → links → careerArc →
workPreference → targetRole → summary`

`OnboardingFlow.tsx` holds one `FormState` and steps through it. It prefills
the email from `GET /api/auth/me`. The resume parse populates name, email,
phone, location, links, summary, skills, work history, education and projects,
so every later screen is pre-answered. The career-arc screen is present but
its parsing is disabled (`CAREER_ARC_PARSING_UNAVAILABLE`). One
`PUT /api/profile` writes everything at the end.

### Resume extraction (`POST /api/resume/parse`)

```
UploadFile bytes
  → utils/resume_text.extract_text()      mechanical, no LLM, no network
      · size cap 10MB              → 413 resume_too_large
      · PDF  → pdfplumber          → 422 unreadable_resume on PdfminerException
      · DOCX → python-docx         (paragraphs AND table cells — many resume
                                     templates lay the whole doc out in a table)
      · hyperlink URIs appended    (a link whose anchor text is "LinkedIn"
                                     has no URL in the visible text at all)
      · anything else              → 415 unsupported_resume_type
      · empty result               → 422 empty_resume_text
  → services/resume_parse.parse_resume()
      · one BaseLLMProvider.generate_structured() call → ResumeParseResult
      · _reject_empty_extraction(): if the text was ≥200 chars and the model
        extracted literally nothing, that's a model failure, not a sparse
        resume → LLMInvalidResponseError
  → returned to the browser
```

**The file is never written to storage.** Bytes in, text extracted in process,
used, dropped with the call. Only the validated structured object is ever
persisted, and only after the user reviews it and saves the profile.

`ResumeParseResult` fields are all optional except the list fields — a resume
can genuinely omit any of them. Dates are free text (`"Mar 2021"`,
`"Summer 2021"`), not date types: coercing loses information and fails parses
over formatting. Education stores start/end dates. Projects store a source
URL, a live URL, and an optional company name.

### Profile storage shape

`profiles` has flat columns for identity (name, email, phone, location, links,
work_preference, target_roles) and one `resume_parsed_json` JSONB blob holding
`summary / skills / work_history / education / projects / certificates / languages`. `ProfileOut` reads
that blob back **flat**, so what a caller `PUT`s is what it `GET`s.

One subtlety that matters: on `PUT`, the six list fields are optional. Omit a
list field → that stored section is left alone. Send `[]` → that list is
cleared. `summary` is handled separately: omit it to preserve the stored value,
or send `null` or `""` to clear it. That's why a form that does not carry resume
data must omit those fields rather than send empty values.

---

## 7. The research pipeline — the core of the system

There is no preview step; entering a domain is what puts a company in your
list. By default (`INROAD_RESEARCH_BACKEND=sourcing`,
`INROAD_RESEARCH_ORCHESTRATION=job`) a request moves through five
processes: web → api → api-worker → sourcing-api → sourcing-worker, and the
result comes back the same way. The sequence diagram is
`architecture/system-architecture.md` §8; the steps below follow it.

### 1. Web: start and follow the stream

`lib/research-runs.tsx::startResearch(domain)` calls
`streamResearchCompanyDomain` in `lib/api-client/client.ts`, which opens
`POST /api/companies/research/stream?domain=…[&refresh=true]` with the user's
access token and reads server-sent events. `phase` events set the run's
phase; `source` events set per-source status for `homepage`, `hiring`,
`news`, `people` (`done`, `failed`, `not_collected`); `complete` carries the
saved company id; `error` ends the run. If the response carried
`X-Inroad-Research-Resumable: 1` and the connection drops, the provider
waits 3 s and re-opens the same stream (up to 6 attempts in total). A stream
without that header is never re-opened.

### 2. API: enqueue and replay

```
normalize_domain("https://WWW.Stripe.com/pricing?x=1") → "stripe.com"
   ↓ 422 if not a usable domain
research_jobs.start(redis, user_id, domain, refresh)
   ↓ request_id = company-research:{domain}:{YYYYMMDDHH}   (refresh: …:refresh:{YYYYMMDDHH}{minute//10})
   ↓ enqueue complete_company_research, job id research:{user}:{domain}:{request_id}
research_jobs.follow(redis, ticket)
   ↓ replays inroad:research:events:{user}:{domain}:{request_id} from index 0
SSE to the browser, keep-alive every 10 s
```

The router does no research. arq's job id makes the enqueue idempotent: a
second stream for the same user, domain and request id attaches to the
existing job instead of starting one, and if a job for this domain is still
queued or running it is reused even across an hour boundary. Because the
log is replayed from the start, a reconnect, or a different API process
after a restart, shows the whole run again and then waits for new events.
`GET /api/companies/research/status?domain=` returns the user's latest state
(`queued`, `running`, `complete`, `failed`, sourcing run id, company id) from
`inroad:research:state:{user}:{domain}`. Both keys expire after 2 hours.

### 3. API worker: `complete_company_research`

`services/research_jobs.py`. One job per (user, domain, request id):

1. Emits `gathering`, then calls `research_via_sourcing` with the job's
   request id. The sourcing run id is written to the state hash as soon as
   sourcing returns it.
2. `SourcingClient.submit_research` → `POST /v1/company-research`
   `{domain, request_id, max_age_seconds}` with a service JWT (scope
   `research:collect`). `max_age_seconds` is 86400, or 0 on refresh.
3. If submit hands back a run that has already failed with a retryable
   code, it is re-offered once (`POST /{id}/retry`). The worker then polls
   `GET /{id}` until the run is terminal. A run that ends failed raises, and
   the job ends with `error`.
4. `GET /{id}/dossier` (v2), mapped by `dossier_from_v2` (step 5 below).
   `homepage` and `hiring` source events are emitted from the mapped
   dossier.
5. Signals (`/v1/company-signals/runs`) and people
   (`/v1/company-people/runs`) runs start in parallel, each waited on up to
   180 s. Either one failing marks only that source; a collector that is
   turned off (503 with a `*_disabled` code) or a company that opted out of
   people listing is `not_collected`. `news` and `people` source events
   follow.
6. Emits `creating_brief`, resolves the user's Apollo/Hunter credentials,
   applies the enrichment overlay to people missing contact details
   (`apply_caller_enrichment`), emits `saving`, and calls
   `companies.save_research_result` (Persistence, below).
7. Writes `complete` with the company id to the state hash and the log. Any
   exception writes `failed` and an `error` event; so does a cancellation
   (arq's `job_timeout`, or a worker shutdown), so the stream always ends.

`job_timeout` is the sum of the discovery wait, the research wait, the
collection wait and 300 s for the save, because arq's 300 s default is
shorter than one research wait.

### 4. Sourcing: the research run

`POST /v1/company-research` is idempotent per (caller, request id). Under a
per-(caller, domain) lock it returns a completed run newer than
`max_age_seconds`, or one already in flight, with `reused: true`; otherwise
it creates a `pending` run and enqueues `research_company(run_id)` on the
sourcing queue. The sourcing worker claims it (attempt + 1, 2-minute lease,
30 s heartbeat) and runs: website discovery (homepage, robots.txt, sitemaps)
→ controlled crawl of the official host → gap planner and Olostep gap-fill
(at most 4 calls, only when `OLOSTEP_COLLECTION_ENABLED`) → LLM extraction
(every fact needs a quote verified against the page) alongside ATS
ingestion for boards the site links to (only when `JOB_INGESTION_ENABLED`)
→ one fenced completion transaction. A worker that lost its lease writes
nothing; recovery crons re-offer expired runs (at most 3 claims). Pipeline
and run-lifecycle diagrams: `architecture/system-architecture.md` §7.

### 5. Dossier mapping (`services/sourcing_research.py::dossier_from_v2`)

Dossier v2 is mapped onto the `CompanyDossier` the product already stores,
so the report and the database did not change shape (new fields are
optional):

| Dossier v2 | `CompanyDossier` |
|---|---|
| `overview[]`, `engineering[]` facts | `profile.what_it_does` (`company_description`), `problem_solved` (`business_model`), `introduction` (`mission`), `tech_stack` (`technology`); every fact with its evidence in `facts[]` |
| `products[]`, `leadership[]` | `products[]`, `leadership[]` (first evidence quote and URL) |
| `hiring.openings[]` | `hiring.role_postings[]` with `availability`; `sample_roles` from current openings |
| `hiring.boards`, `open_postings`, `openings_truncated` | `hiring.source`, `careers_url`, `open_roles` (the board's count when truncated) |
| `documents[]` | `sources[]` (no page text); a missing home document is `errors["homepage"]` |
| `coverage{}` | `coverage{}` per category, with `fresh_until` |
| `partial_failures[]`, `usage[]` | `partial_failures[]`, `provider_usage[]` |

Nothing is synthesized: narrative fields only restate an evidenced fact,
and `why_reach_out_now`, `biggest_challenge`, `company_size` and `funding`
stay empty on this path. `is_hiring` is `true` with a current opening,
read from hiring statements when there are only statements, and `null`
(unknown, with a `not_collected["hiring"]` reason) when there is neither,
never `false` by default. `research_backend="sourcing"` and
`sourcing_run_id` are kept on the dossier.

### 6. What the report shows

`/companies/[id]` reads `GET /api/companies/{id}` (the saved row plus
`latest_research`, the newest stored dossier). Sections in order:
`IdentityHeader`, `ProfileSection`, `ProductsLeadershipSection`,
`HiringSection` (postings with `availability` of `not_seen_in_latest_scan`
are marked), `PeopleSection`, `ResearchCoverageSection` (per category:
"Not researched", not found, verified, uncertain, collection failed),
`SourcedFactsSection` (facts with their quotes, plus company news and
signals), `LatestResearchSection` (with `NotCollectedNotice` and
`PartialRunNotice`), `NotesSection`, `ResearchHistorySection`. Missing data
reads as unknown, never as a negative fact. Every scraped link goes through
`lib/safe-href.ts` (http and https only).

### Matching

`POST /api/companies/match` creates a `pipeline_runs` row and enqueues
`match_companies` on the API worker; the page polls
`GET /api/companies/match/{run_id}`. Diagram:
`architecture/system-architecture.md` §9.

- `build_search_queries` is a no-op on the sourcing backend.
- `discover_candidates` builds the minimized request
  (`match_discovery.discovery_request`: at most 4 roles, 6 generic skills,
  city, remote flag, `request_id=match:{pipeline_run_id}`), submits
  `POST /v1/company-discovery`, and waits. Sourcing's `discover_companies`
  job runs ATS-restricted Olostep searches per role, parses and resolves
  hits to domains, dedupes, and returns candidates with evidence and
  confidence. Stage A is off by default (`COMPANY_DISCOVERY_ENABLED`).
- Still in `discover_candidates`, the API drops companies the user has
  already saved (never sent to sourcing) and ranks the rest with
  `match_discovery.rank` (Stage B: role-title overlap, skill mentions,
  resolution confidence; no LLM call).
- `research_candidate` fans out one sourcing research per ranked candidate
  (the same shared, fresh-reusing run research-by-domain uses). One failing
  candidate is dropped; a systemic failure (sourcing not configured, auth
  refused) fails the run.
- `save_matches` upserts the companies with `matched_role_*`; every node
  logs to `pipeline_steps`.

With `INROAD_MATCH_DISCOVERY_BACKEND=legacy` the old path runs instead (LLM
query building, API Olostep search, LLM posting extraction, API name
resolution, `run_research` per candidate).

### Other entry points

- `POST /api/companies/research?domain=…` (no stream) still exists. On the
  sourcing backend it runs the same `research_via_sourcing` inline in the
  request, applies the overlay and saves; it returns `CompanyOut`. The web
  does not use it.
- With `INROAD_RESEARCH_ORCHESTRATION` not `job`, the stream runs the
  sourcing research as a background task inside the API process; it is not
  resumable.

### Legacy in-API research (`INROAD_RESEARCH_BACKEND=legacy`)

The rest of this section, up to Persistence, and all of §8 and §11, describe
the old path. It is still in the code and still tested, but it is not the
default and there is no automatic fallback to it. On this backend the
stream runs `run_research` as a background task in the API process (it
keeps saving if the browser disconnects, but dies with the process, and
the stream is never resumable), and the non-stream route runs it inline.

```
run_research(domain, user_id, provider)
   ↓
save_research_result(db, user_id, dossier)     one transaction
```

### `run_research`, step by step (legacy)

**0. Cache.** `db/cache.py` is a process-local TTL cache (`CACHE_TTL_SECONDS`,
default 3600, `time.monotonic` so a wall-clock jump can't break it). A
complete cached dossier returns immediately, copied rather than mutated so the
shared object isn't corrupted. A **partial** cached dossier does not short-
circuit — instead its successful sources are seeded into `results`, so only
what actually failed is retried. That stops a re-run burning Olostep calls on
sources that already answered.

**1. Stage 1 fan-out** — three independent lookups inside one
`asyncio.TaskGroup`, wrapped in `asyncio.timeout(TOTAL_TIMEOUT)`:

| Tool | What it does | Budget |
|---|---|---|
| `homepage` | `GET https://domain/`, BeautifulSoup parse | `SERVICE_TIMEOUT` 5s |
| `news` | Google News RSS, no API key | `SERVICE_TIMEOUT` 5s |
| `hiring` | ATS boards + careers page + Olostep probes | `OLOSTEP_TIMEOUT` 15s |

Wall time is the slowest call, not the sum. `_run_tool` **never raises** —
TaskGroup cancels every sibling the moment one child raises, so a failure is
recorded in `errors` and the dossier comes back `partial: true`. Every tool
logs its own latency.

`fetch_homepage` pulls: title, meta description (description → og → twitter),
up to 8 deduplicated h1/h2 headings, word count, a capped body-text excerpt
(`MAX_BODY_TEXT_CHARS`, synthesis input only), the LinkedIn company URL if
linked anywhere, a logo (apple-touch-icon → icon → shortcut icon → og:image),
and `detected_technologies` — a short list of brand fingerprints matched
against script srcs (Next.js, React, Shopify, Segment, Stripe, …). Explicitly
not a dependency scan: a homepage can only reveal client-facing tooling.

`fetch_news` queries `"{domain}" OR "{Name}" company`. The quoted domain
anchors on articles that actually name the company's site; the `company` suffix
filters homonym noise (searching "Stripe" alone returns college football
"stripe out" games).

**2. Homepage translation (conditional).** `needs_translation()` is a cheap
regex check for Arabic/Hebrew/Devanagari/CJK/Hangul/Cyrillic in the title and
description — no LLM call spent finding out an English site is English. If it
hits, one LLM call translates title/description/headings in place. Latin-script
non-English (French, Spanish) is a known gap: telling those apart from English
needs real language ID.

**3. LinkedIn (conditional, sequential).** Depends on the URL homepage found,
so it can't join the fan-out. Runs under `OLOSTEP_TIMEOUT`. Olostep is the only
way in — LinkedIn blocks plain HTTP. No search fallback: a company that doesn't
link its own LinkedIn just doesn't get that source this run.

**4. Careers-role enrichment (conditional).** If hiring's winning source was
`careers-page`, all we have is a keyword hit — the plain-HTTP probe can't see a
JS-rendered listing widget, which is what most careers pages actually are. So:
Olostep-scrape the page to markdown, then one LLM call extracts the role titles
literally present (with instructions to translate non-English titles, since
these render directly in the UI). Gets its own longer budget
(`CAREERS_ROLES_TIMEOUT`, 25s) because it is a scrape **and then** a model
call, not one network hop — it was the most common source of a false
"timed out" on an otherwise successful run.

**5. Apply-URL verification.** Runs last so it sees whatever hiring finally
settled on. Details in §11.

**6. Stage 2 — synthesis.** One LLM call over everything Stage 1 produced,
necessarily sequential since it needs that output as input. Builds a sectioned
prompt (Homepage, Detected technology signals, LinkedIn page, Hiring, Recent
news) and asks for a `CompanyProfile`:

`what_it_does`, `problem_solved`, `introduction`, `tech_stack`,
`company_size`, `funding`, `biggest_challenge`, `why_reach_out_now`.

The prompt is tight about invention: use only what's given, always answer in
English, omit any field with no basis, never estimate size or funding, never
call a payment method the company accepts part of its tech stack. Empty output
from ≥200 chars of input is treated as a model failure, not a quiet null. A
synthesis failure is caught and recorded in `errors` — a bad profile must not
fail the dossier.

**7. Assemble, cache, log.** The `CompanyDossier` carries every sub-result,
the `errors` map, `partial`, `from_cache`, and `elapsed_ms`. Partial dossiers
are cached too: retrying a dead site on every request for an hour is worse than
serving one with its errors filled in. `history.add(user_id, dossier)` appends
to a per-user in-memory ring (`HISTORY_LIMIT`, 20) that backs
`GET /api/research/history` and empties on restart.

### Persistence (`companies.save_research_result`)

Shared by both backends. One transaction, one commit:

1. `upsert_company` on `(user_id, domain)` — writes homepage/hiring/profile
   fields, including `sample_roles`, the list of open roles shown on the
   company's report page. **Deliberately excludes `stage`, `contacted_at`,
   `notes`**, so re-researching can't reset your pipeline state. `updated_at`
   is set by hand because `onupdate=now()` never fires on the `DO UPDATE` arm
   of an upsert, and `populate_existing` is required or `RETURNING` hands back
   the identity map's stale instance.
2. `upsert_people`: the dossier's people (on the sourcing path, sourcing's
   public people plus the user's own enrichment overlay), keyed so a person
   found again updates their row and keeps their stage.
3. `insert_research_run` — the whole dossier as JSONB, for audit.

---

## 8. Job sources subsystem (`services/sources/`)

Legacy research path only. On the default path, hiring comes from
sourcing's dossier (career pages, hiring statements and ATS boards the site
links to, with per-opening `availability`; §7.5).

The design question this answers: *what roles is this company advertising, and
where does each one apply?* Sources differ in what they can answer with, so
those differences are declared **as data** (`SourceTier`, `PerRoleUrl`,
`SourceCapabilities`) rather than encoded as branches in the orchestrator.

| Module | Tier | Per-role URL | Notes |
|---|---|---|---|
| `greenhouse.py` | `ats` | `canonical` | `first_published`, not `updated_at` (which moves on any edit — across GitLab's 200 roles it reports a 9-day median age against `first_published`'s 30) |
| `lever.py` | `ats` | `canonical` | dates are epoch millis; `workplaceType == "remote"` |
| `ashby.py` | `ats` | `templated` | drops `isListed: false` (confidential postings); builds `jobUrl` from a pattern whether or not the org serves a hosted board |
| `careers_page.py` | `careers_page` | `none` | keyword scan + ATS-link discovery, then optional LLM title extraction |

`registry.py` is the only place a source is named. Adding a platform is a
module plus a line there.

### `check_hiring` orchestration

```
                       ┌─ greenhouse.fetch(slug guess) ─┐
                       ├─ lever.fetch(slug guess)       │
asyncio.gather(...)  ──┼─ ashby.fetch(slug guess)       ├─→ first HiringResult wins
   return_exceptions   ├─ careers_page.scan()           │   (registry order)
                       ├─ olostep search: indeed        │
                       └─ olostep search: linkedin/jobs ┘
                                  ↓
             discovered ATS link on the careers page?
             → re-fetch that platform with the REAL slug, override
                                  ↓
             merge: additional_sources[], company_careers_url
```

Two things worth understanding here:

**The domain-guessed slug is often just wrong.** `maze.co` → `"maze"`, but
Maze's actual Ashby board is `mazedesign`. Every careers page we fetch is
scanned for a link the company itself published
(`boards.greenhouse.io/x`, `jobs.lever.co/x`, `jobs.ashbyhq.com/x`). That's
ground truth, and it beats every guess — worth one extra request.

**Fields are resolved one at a time, not "winner takes all".** A careers page
on the company's own domain is the only apply target we actually fetched and
got a 200 from, so `company_careers_url` is kept even when an ATS board
supplies the roles. Previously the whole careers-page result was dropped the
moment any ATS answered.

Indeed and LinkedIn Jobs are **presence signals only** (`additional_sources`)
— a matching result on the platform's own domain. No role titles from them:
scraping and parsing per platform is a separate problem.

Caps: `MAX_POSTINGS = 500` on `role_postings` in the dossier (a large org
genuinely runs hundreds). `SAMPLE_ROLES_LIMIT = 15` for what the company card,
`companies.sample_roles`, and the synthesis prompt see.

---

## 9. Companies, pipeline, overview

**Stages:** `researched → contacted → responded → interviewing → closed →
rejected`, enforced by a CHECK constraint on the column and mirrored in
`components/ui/StatusBadge.tsx` (update both together).

`contacted_at` is stamped on the **first** transition into `contacted` and
never overwritten, so re-entering the stage later keeps the original timestamp.
The test is "was it already set", never "what was the previous stage".

**Pages:**
- `/companies` — table, search on domain, stage filter, six sort orders,
  paginated.
- `/companies/[id]` — the report, split one file per section under
  `components/composed/dashboard/company-report/`; the section list and
  what each reads is in §7.6.
- `/companies/pipeline` — Kanban board, one column per stage, each column
  paging independently at 20 (some stages will hold hundreds).
- `/overview` — `GET /api/companies/overview` returns totals by stage, a
  contacted-in-window count with the immediately prior window for a delta, and
  12 weeks of zero-filled weekly counts so the chart has no gaps. The service
  pulls every row's `(stage, contacted_at, created_at)` in one round trip and
  aggregates in memory rather than running a count query per bucket.

`GET /api/companies/{id}` returns the saved row plus `latest_research` (the
full dossier from the newest run), `research_run_count`, and up to 5 run
summaries.

A 404 is returned identically for "doesn't exist" and "belongs to someone
else" — a guessed id must not confirm another user's data.

---

## 10. Data model

Migration chain (all in `alembic/versions/`, never a manual DB change,
`Base.metadata.create_all` is never called anywhere):

```
abdf62b0fd90  users, refresh_tokens
3c1f8a2b47d5  profiles
ab3c629a4828  companies
5b7e0d94c1a2  research_runs
7d2a1e6f3b04  auth_tokens + user google/verification columns
9f4c2b81a7de  profile storage paths → parsed json
b8e1d3f5c204  profile location + link columns
c1a9f4e7d316  companies.profile_json
d4a8e2f6b913  companies.logo_url, ashby hiring source
e28459b60721  jobs table (added, then dropped below — not part of the current schema)
f1b7c30d9a24  widen jobs table for role detail and apply-url verification
89d547097161  drop jobs table
b2e38ce24111  add people
1a6f9d34c8b2  add connections
7c92e4b1f5a3  add connection OAuth tokens
a7f42c8d10be  add outreach drafts
e5b3c71d92af  add outreach draft sent timestamp
d3f7b1a9c452  add pipeline runs and steps
f3a8c92d1b67  add user settings
04b6e91fa238  add outreach draft sequence index
6a9c3d7e2f10  add profile X URL  ← head
```

| Table | Key columns | Constraints / indexes |
|---|---|---|
| `users` | email (unique), hashed_password (nullable — Google-only accounts have none), google_sub (unique), email_verified_at | |
| `refresh_tokens` | user_id, token_hash (unique), expires_at, revoked_at | |
| `auth_tokens` | user_id, purpose enum, token_hash (unique), expires_at, used_at | one table with a purpose column, not two identically-shaped ones |
| `profiles` | user_id (unique), name/email/phone, location, 4 link columns, resume_parsed_json, career_arc_parsed_json, work_preference[], target_roles[] | |
| `companies` | user_id, domain, homepage_*, logo_url, is_hiring, open_roles, hiring_source, careers_url, sample_roles[], profile_json, stage, contacted_at, notes | unique `(user_id, domain)`; stage CHECK; indexes on `(user_id, stage)`, `(user_id, contacted_at)`, `(user_id, created_at)` |
| `research_runs` | company_id, user_id, raw_response JSONB, partial, from_cache, elapsed_ms | index `(company_id, created_at desc)`; **no** unique on company_id — one row per run is the point |

**`open_roles = NULL` means "could not determine", `0` means "counted, none
open".** Never coerce one into the other — that rule is repeated in the model,
the schema, and the frontend's `describeHiring`.

### Authorization

There is **no Row Level Security backstop**. The database does not enforce who
can read what — the `db/` layer does, and every query against a user-data table
filters by `user_id` explicitly. Writes put `user_id` in the `WHERE` clause
rather than checking it beforehand, so the write itself can't cross accounts.
A query missing that filter is a security bug, not a style issue. There is no
exception to this rule now that `jobs` is gone.

---

## 11. Apply-URL verification

Legacy research path only (see §8).

`services/sources/verify.py`, `tests/test_verify.py`, plus supporting edits to
`dossier.py`, `research.py`, `registry.py`.

**The problem.** A source hands back a URL as though it were a fact. It's a
claim. Ashby builds `jobs.ashbyhq.com/{slug}/{id}` for every org whether or not
that org serves a hosted board; for the ones that don't, every link 404s while
the feed keeps returning full role data.

**The check.** Same for every platform, and asks the only question that
matters: fetch the URL, see whether the page contains the role's title
(normalized, first 40 chars). It reads no vendor config and sniffs no meta tag.

Two rules it depends on:
- **Status codes can't be trusted.** Ashby's not-found page returns 200 —
  the board is an SPA that renders its own error client-side.
- **One sample per board covers the rest.** A board either renders postings or
  it doesn't. That keeps 116 roles at one request rather than 116.

**The verdict** lands on every posting as `apply_url_state`:

| State | Meaning |
|---|---|
| `board` | the posting's board was sampled and served a real posting |
| `verified` | this exact URL was fetched |
| `fallback` | no per-role link can be trusted; the careers page is the honest target |
| `unverified` | the check could not be made — **not** the same as one that failed |

A transport failure returns `None` → `unverified`, deliberately, because a bot
block or a timeout says nothing about whether the posting exists, and treating
it as dead would take a working link away.

**It rewrites no URLs yet.** Recording the verdict and acting on it are kept as
separate steps, so the verdict can be measured against real boards before it
starts changing where users get sent.

---

## 12. LLM layer

One interface, `core/llm/base.py::BaseLLMProvider`, with one method:
`generate_structured(prompt, schema) -> schema`. Every model call in the
codebase goes through it. No node or service ever touches a provider SDK
directly.

Error taxonomy, all `AppError` subclasses so they render into the standard
error envelope: `LLMError` (502) → `LLMAuthenticationError` (500),
`LLMRateLimitError` (429), `LLMTimeoutError` (504),
`LLMIncompleteResponseError` (502), `LLMInvalidResponseError` (502).

**Two implementations**, chosen by `LLM_PROVIDER`:

- `ModelScopeProvider` (default) — OpenAI-compatible endpoint, model
  `Qwen-Ambassador/Qwen3.7-Plus`. Sends `enable_thinking: false` (extraction
  has nothing to reason about, and reasoning tokens come out of the same budget
  as the JSON — that's what makes a long resume truncate).
- `GroqProvider` — `openai/gpt-oss-20b`, kept behind the flag.

Decisions baked in, each with a reason:

- **`response_format: json_object`, not `json_schema`.** ModelScope accepts
  both, but strict schema mode measurably degrades extraction on this model —
  on a real two-page resume it returned 292 output tokens against
  `json_object`'s 1550, dropping skills, education and projects entirely.
- **`max_tokens` is always set explicitly.** Relying on a provider default is
  how a resume comes back truncated but still valid JSON.
- **`finish_reason == "length"` is a failure**, checked *before* parsing. Every
  field on the extraction schemas is optional, so a truncated object still
  parses and still validates — silently wrong rather than obviously broken.
- **Retries via tenacity, never hand-rolled.** 3 attempts, exponential backoff.
  Retries transient transport errors and `LLMInvalidResponseError` (a bad
  sample; the next one may be fine). Does **not** retry
  `LLMIncompleteResponseError` — re-sending an identical request just spends
  the same tokens to hit the same ceiling.
- Usage is logged per call (`app.llm.usage`): model, schema, finish reason,
  latency, input/output/reasoning tokens.

The provider is built lazily via `@lru_cache` so a missing API key fails the
call that needed a model, not app startup.

---

## 13. API surface

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/health` | — | timeouts + status |
| GET | `/` | — | bundled static index |
| POST | `/api/auth/signup` | — | create account, send confirmation (201, no session) |
| POST | `/api/auth/verify-email` | — | confirm + sign in |
| POST | `/api/auth/resend-verification` | — | always the same response |
| POST | `/api/auth/login` | — | token pair |
| POST | `/api/auth/forgot-password` | — | always the same response |
| POST | `/api/auth/reset-password` | — | reset + revoke all + sign in |
| GET | `/api/auth/google/start` | — | redirect to Google |
| GET | `/api/auth/google/callback` | — | redirect to frontend with `#fragment` |
| GET | `/api/auth/me` | ✓ | current user |
| POST | `/api/auth/refresh` | — | new access token |
| POST | `/api/auth/logout` | — | revoke refresh token |
| GET | `/api/profile` | ✓ | 404 if not onboarded |
| PUT | `/api/profile` | ✓ | upsert (token decides whose) |
| POST | `/api/resume/parse` | ✓ | parse only, persists nothing |
| GET | `/api/companies` | ✓ | search / stage / sort / paginate |
| GET | `/api/companies/overview` | ✓ | dashboard aggregates |
| POST | `/api/companies/research/stream` | ✓ | enqueue the research job and stream its progress (SSE); resumable on the job path |
| GET | `/api/companies/research/status` | ✓ | caller's latest research state for a domain |
| POST | `/api/companies/research` | ✓ | research inline **and** save (not used by the web) |
| POST | `/api/companies/match` | ✓ | start a match run (201, run id) |
| GET | `/api/companies/match/{run_id}` | ✓ | match run status and results |
| GET | `/api/companies/{id}` | ✓ | row + dossier + run history |
| PATCH | `/api/companies/{id}` | ✓ | notes only |
| PATCH | `/api/companies/{id}/stage` | ✓ | stage (+ stamps `contacted_at`) |
| PATCH | `/api/companies/{id}/primary-contact` | ✓ | pick the outreach contact |
| GET | `/api/research/history` | ✓ | in-memory recent runs, per user; filled only by the legacy research path |

People, outreach, connections and settings routes (`/api/people`,
`/api/people/{id}/outreach`, `/api/connections`, `/api/settings`) are
summarized in `architecture/system-architecture.md` §6.

The API is the only public surface. `inroad-sourcing`'s `/v1/*` routes
(company-research, company-discovery, company-people, company-signals) take
only service tokens and are called only by `inroad-api`; table in
`architecture/system-architecture.md` §7.

There is **no profile-by-id route, on purpose**: the token decides whose
profile this is, never a path parameter.

Every error, from `AppError` and FastAPI's own alike, renders as
`{"error": {"code", "message", "details"}}`. The frontend branches on `code`,
never on message text.

CORS allows exactly one origin (`ALLOWED_ORIGIN`), methods
GET/POST/PATCH/PUT, credentials on.

---

## 14. Frontend architecture

### Routes

| Group | Routes |
|---|---|
| `(marketing)` | `/` |
| `(auth)` | `/login`, `/signup`, `/verify-email`, `/forgot-password`, `/reset-password`, `/auth/callback` |
| `(onboarding)` | `/onboarding` |
| `(dashboard)` | `/overview`, `/research`, `/companies`, `/companies/[id]`, `/companies/pipeline`, `/profile`, `/settings` |

Sidebar nav: Overview, Research, Companies (All companies /
Pipeline), Settings. The signed-in user's name shows at the bottom
(`SidebarAccount`); Profile is reached from there.

### API client

`lib/api-client/schema.d.ts` is generated by `openapi-typescript` from
`/openapi.json` (`npm run generate-api-client`) and is never hand-edited.
`client.ts` is the hand-written `openapi-fetch` wrapper: one function per
call, one shared `unwrap()` that sorts the three outcomes (error body,
response that never arrived, success), and one `ApiError` carrying `status`
and the backend's `code`.

**Never hand-write a `fetch()` to the backend.** If `client.ts` stops
type-checking after regenerating, that's the signal a route's shape changed —
fix the call site.

`lib/types/` mirrors the backend schemas field for field, using `X | null`
rather than `X?` because the backend always serialises the key; a missing one
is a bug. Split by domain (`company.ts`, `person.ts`, `pipeline.ts`,
`ui-state.ts`), re-exported from `index.ts` so existing code importing
`@/lib/types` is unaffected.

### Research runs survive navigation

`lib/research-runs.tsx` is a context provider mounted in the dashboard shell.
`startResearch(domain)` opens the progress stream and tracks it there rather
than in the calling component's state, so it keeps updating after that
component unmounts. The research itself runs in the API worker and sourcing,
so it completes regardless of navigation; a dropped stream on the job path
is re-opened and replays the progress log (§7.1, §7.2). Capped at 20 tracked
runs.

`lib/api-client/schema.d.ts` does not yet include the optional fields added
for the sourcing path or `/research/status`; regenerate it from
`/openapi.json`.

### Design tokens

`styles/tokens.css` holds ~69 custom properties and is the single source of
truth for color, type and spacing. Warm paper/ink palette, amber as the one
primary CTA color, teal for links and secondary accents, muted rose for
errors, forest green for success, ochre for warning (kept distinct from amber
precisely because amber is the CTA color).

`components/ui/` is the only tier allowed to reference tokens directly.
`components/composed/` must build out of `ui/` primitives and never hardcode a
color, spacing value, or font size. Fonts are loaded via `next/font`
(Plus Jakarta Sans display, Inter body), self-hosted at build time, no CDN tag.

---

## 15. Configuration

Two settings objects, deliberately:

- `core/settings.py` (pydantic-settings) — database, auth, Google, Gmail, LLM.
- `core/config.py` (dataclass over `os.environ`) — research pipeline timeouts,
  endpoints, caps, cache/history. Not frozen: every module holds a reference to
  the one instance, and mutating a field is how a test override reaches them.

Both resolve `.env` from the file's own location, not the working directory, so
it loads the same whether uvicorn starts from `inroad-api/` or the repo root.
Nothing else in the codebase reads `os.environ` directly.

Settings that pick the research and matching path (api defaults:
`INROAD_RESEARCH_BACKEND=sourcing`, `INROAD_MATCH_DISCOVERY_BACKEND=sourcing`,
`INROAD_RESEARCH_ORCHESTRATION=job`, `INROAD_RESEARCH_MAX_AGE_SECONDS=86400`,
plus `INROAD_SOURCING_BASE_URL` and the service key settings, empty meaning
sourcing is not configured) and the sourcing collector flags (all off by
default) are listed in `architecture/system-architecture.md` §11.

Timeout tiers for the legacy research path, and why there are four:

| Setting | Default | Why |
|---|---|---|
| `CONNECT_TIMEOUT` | 3s | an unroutable host should fail fast, not eat a slot |
| `SERVICE_TIMEOUT` | 5s | per plain-HTTP lookup; the three run concurrently |
| `OLOSTEP_TIMEOUT_SECONDS` | 15s | a remote rendering service is not a raw socket |
| `CAREERS_ROLES_TIMEOUT_SECONDS` | 25s | a scrape **and then** an LLM call |
| `TOTAL_TIMEOUT` | 20s | backstop on the Stage 1 fan-out |

`utils/http_client.py` holds one shared `AsyncClient` (one connection pool for
the process, 20 max connections) and a tenacity decorator that retries exactly
once, after 0.5s, on connection-level blips only —
`ConnectError / ConnectTimeout / ReadTimeout / RemoteProtocolError`. A real
4xx/5xx from the site is not retried: it isn't going to change. `reraise=True`
so callers see the original httpx type, which `_describe()` branches on.

---

## 16. Testing

266 tests, all passing. `pytest` with `asyncio_mode = auto`.

Two styles, by necessity:

- **Everything network-facing** runs against `httpx.MockTransport` — a fake
  socket, never the real network, never a manual live-API script. A test file
  that only works against a live API key is not part of the suite.
- **The auth/profile/companies stack** talks to Postgres directly through
  SQLAlchemy, so there's no HTTP boundary to fake. Those run against a real
  dedicated `inroad_test` database, built by the same Alembic revisions as dev,
  with each test inside a transaction that's rolled back afterward.

`conftest.py` has two autouse fixtures that matter: one clears the process-wide
cache and history before and after every test (without it, the second test to
research `acme.com` silently gets the first test's dossier), and one replaces
`email.send_email` so no test can reach the real Gmail API.

One file per unit under test, matching the module it exercises: `auth`,
`companies`, `research`, `research_runs`, `services` (the Stage 1 tools),
`sources`, `verify`, `synthesis`, `homepage`, `olostep_client`, `email`,
`google_oauth`, `profile`, `resume_parse`, `resume_upload`,
`llm`/`llm_modelscope`, `http_client`, `cache_history`. Exact counts per file
aren't tracked here on purpose — they drift every time a test is added and
this doc isn't the place to chase them; `pytest --collect-only` gives the
current number.

Before committing: run the suite, run `ruff check . && ruff format --check .`
(backend) and `npm run lint && npm run typecheck` (frontend) — or just
`pre-commit run --all-files`, which does all of it — confirm `/openapi.json`
still reflects reality (it's what the typed client is generated from),
confirm `next build` succeeds if frontend changed, confirm no `.env` or
secret is staged, and no stray `print()` / `console.log()`.

---

## 17. What is not built yet

Decided and in scope, not yet written:

- **Outreach drafting off the request path.** arq carries matching and the
  default research path; outreach drafting, the legacy research path and
  the non-stream `POST /api/companies/research` still run in the request.
- **Run records for research-by-domain.** Match runs write
  `pipeline_runs`/`pipeline_steps`; the research job writes only
  `research_runs` and its short-lived Redis state and log. Step detail for
  research lives in the sourcing run.
- **Scheduled and pgvector matching.** On-demand matching is built
  (§7, Matching); nothing schedules it and ranking is a deterministic score.
- **Live validation of the sourcing paths.** Gemini-backed extraction with
  the new usage accounting, live Olostep discovery and ATS ingestion are
  not yet run or enabled. Open gaps: `architecture/sourcing-migration.md`
  §13.
- **Twitter DMs and a full sent-mail record.**
- **Career-arc parsing.** The onboarding screen exists, the parsing is
  disabled.

Explicitly out of scope until something specific demands it: step-level
workflow durability (Inngest/Temporal/hand-rolled per-step retry), a second
resume-parsing path (Tika), a second LLM client alongside `BaseLLMProvider`,
self-hosted infrastructure of any kind, multi-mailbox sending, and any tracing
stack beyond structured logging plus the run tables.

---

## 18. Running it locally

The full stack (web, api, api-worker, sourcing-api, sourcing-worker against
loopback Postgres and Redis) starts with one script:

```bash
inroad-docs/local/inroad-local.sh up acceptance --fresh --mock-olostep --fixture-extraction
node inroad-docs/local/acceptance.mjs          # 19 browser checks
inroad-docs/local/inroad-local.sh down acceptance
```

`--mock-olostep` and `--fixture-extraction` keep it free of paid calls
(fixture values are tagged `[fixture]`). Profiles, ports and backend test
commands: `architecture/sourcing-migration.md` §12. Without the sourcing
processes running, research on the default backend fails; it does not fall
back to the legacy path.

The older per-repo steps below predate the sourcing service and both
workers, and start only the API and web. They are kept for reference:

```bash
# Postgres
docker compose up -d

# Backend
cd inroad-api
cp .env.example .env          # fill DATABASE_URL, JWT_SECRET, FERNET_KEY,
                              # MODELSCOPE_API_KEY, OLOSTEP_API_KEY
uv sync
uv run alembic upgrade head
uv run uvicorn app.main:app --reload

# Frontend
cd ../inroad-web
cp .env.example .env          # NEXT_PUBLIC_API_URL, JWT_SECRET (same value)
npm install
npm run dev
```

With `GMAIL_REFRESH_TOKEN` empty, confirmation and reset links are written to
the backend log instead of being emailed — that's the intended local path.

Tests: `cd inroad-api && .venv/bin/python -m pytest` (needs Postgres up; it
creates and migrates `inroad_test` itself).
