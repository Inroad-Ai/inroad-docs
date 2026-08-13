# Inroad — project overview

This document is the source of truth for what Inroad is, how it is built, and
why each technical decision was made. It replaces the earlier version of this
document. That version described a working prototype (concurrent company
lookup, Next.js plus FastAPI plus Supabase). This version describes the
product being built from scratch to replace it: a platform version of an
existing manual workflow, not a bigger version of the prototype.

Status: partly built, mid-migration. Sections 1 through 7 describe the
decided target architecture. Section 8 is the build log: what actually
exists, in what order it was built, and where the running code does not yet
match the target. Read section 8 before assuming anything in sections 1
through 7 is live.

### How this gets built

Step by step, not in one pass. Each session picks up one piece (schema, one
graph node, one router), finishes it properly, and this document gets updated
before that session ends if anything decided in it changes or adds to what's
written here. This file is the memory. If a future session's plan conflicts
with something written here, that's a signal to stop and reconcile it, not to
silently build around it. Nothing gets marked done in here until it's real,
working code, not a plan for code.

---

## 1. The product

### What it is

Inroad is a job-search platform for people who have decided the job board is
a dead end. Instead of applying into an applicant tracking system and
waiting, a user builds a profile once, and the platform finds companies that
fit that profile, researches each one properly, and drafts outreach to a
person who could actually hire them.

> **Get an inroad, not a rejection email.**

### The problem it exists to solve

A direct, specific message to a real person, backed by real knowledge of the
company, works better than an application into a queue. Almost nobody does it
because doing it properly costs real time per company: finding companies that
fit, researching what is actually happening at each one, writing something
that is not a template. That work is currently mechanical, repetitive, and
manual.

### Where this comes from

This is not a new idea being built on spec. It is the productization of a
workflow already running by hand: a research routine with a resume parsed
into it, instructions describing target companies (recently funded startups
in the GCC, for example), Olostep handling search and scraping, results
logged into Notion, and a second pass that builds a full company dossier and
drafts outreach across email, LinkedIn, and Twitter. That routine already
works. The platform's job is to take it out of one person's Claude Desktop
setup and make it something a user signs up for, where their own resume
drives their own search, automatically or on demand.

### Who it is for

Someone actively job hunting who is willing to write to people directly, and
who wants a system doing the mechanical research and matching instead of
doing it by hand across a dozen browser tabs.

### The flow, end to end

1. Sign up or sign in.
2. Onboarding: answer a short set of questions, upload a resume.
3. The resume is parsed into a structured profile. The file itself is not
   kept (see §4).
4. The platform searches for companies matching that profile, using web
   search and Olostep, on demand or on a schedule.
5. Each matched company gets a full dossier: what the company does, what has
   happened to them recently, whether they are hiring, who to talk to.
6. The user reviews the dossier and moves the company through a pipeline.
7. The platform drafts outreach, email, LinkedIn DM, Twitter DM, specific to
   that company and that user's profile.

Steps 4 through 7 are what the manual routine already does. The platform's
job is to make each user's own data drive their own version of it.

### Voice

Direct, plain, engineer to engineer. No "leverage," "seamless," "AI-powered,"
"empower." Applies to UI copy, error messages, comments, and commit messages
equally. This is a rule, not a suggestion, and it is enforced the same way it
was in the earlier build: in code review, not just in this document.

---

## 2. Stack, decided

| Layer | Choice | Rejected alternative | Why |
|---|---|---|---|
| Frontend | Next.js, TypeScript | — | Never in question. Carried forward unchanged. |
| Backend | FastAPI, Python 3.12 | NestJS | Workload is I/O bound end to end: LLM calls, scraping, email. `asyncio.TaskGroup` and structured concurrency are the correct primitive for concurrent fan-out with graceful partial failure, which is the core of the research pipeline. Pydantic v2 does request validation and OpenAPI schema generation as one artifact, not three separate files the way Nest needs DTOs, decorators, and swagger annotations. |
| Database | PostgreSQL 15, DigitalOcean Managed Database | Supabase, Neon | **Decided, and being migrated to now — not yet finished. Supabase is still live alongside it; see §8 for exactly what has moved and what has not.** A plain connection string, nothing bundled. Supabase's real value was PostgREST plus RLS letting Postgres itself enforce row-level authorization. Once the backend mediates every query through its own service layer, that mechanism is bypassed, so paying for Supabase's bundled auth and storage buys nothing. Neon's branching and pooling are real, but not worth vendor coupling at this stage against a managed option with none of the platform opinions. |
| ORM / migrations | SQLAlchemy 2.0 async + asyncpg, Alembic | Tortoise ORM, raw asyncpg | SQLAlchemy's async support is first-class, not bolted on, and handles the joins this product will actually need (companies against research runs against match scores) without hand-rolling a query layer. Alembic is the **only** way schema changes. No `Base.metadata.create_all` running alongside it — that was a real bug in the reference implementation this stack was checked against: two systems that can create schema, one versioned in git, one implicit at startup, guaranteed to drift. |
| Validation / config | Pydantic v2 + pydantic-settings | — | Schemas in `schemas/`, env loading in `config/settings.py`, `alias=` so env var names stay conventional. |
| Auth | JWT (HS256) + bcrypt, with a refresh token | Long-lived single access token | Stateless bearer tokens, but with a refresh flow so a session can actually be revoked before its natural expiry, rather than living for 24 hours no matter what. |
| Secret storage | Fernet, independent key | Deriving the Fernet key from the JWT signing secret | One secret doing two unrelated cryptographic jobs (signing tokens and encrypting stored credentials) means a single leak breaks both at once. Two secrets, generated independently, cost nothing extra and remove that failure mode. |
| LLM orchestration | LangGraph | Vercel AI SDK / a hand-rolled loop | The research pipeline is not a linear chain. It is a stateful graph with loops (per-company, per-contact iteration) and a conditional quality-retry edge, exactly what `StateGraph` is for over a plain function chain. `.astream()` also powers live progress in the UI while a run is happening. |
| LLM access | Single `BaseLLMProvider` interface, OpenAI and Anthropic both behind it | Two parallel client implementations | One interface any graph node calls, provider swappable from config. Not two generations of client code sitting next to each other. |
| Retries | tenacity | — | Exponential backoff on LLM HTTP errors and timeouts. |
| Background jobs / scheduling | arq + Redis | Celery | The whole app is asyncio-native. Celery's execution model is sync/thread based with async bolted on, which means bridging the async Olostep and Anthropic clients into it is a real source of deadlocks and event-loop bugs. arq is asyncio-native by design, a task is just an async function, and it handles cron-style scheduling natively — which is what "runs automatically" actually needs. `.astream()` covers a user watching a run happen live; arq covers a scheduled run firing with nobody watching. |
| Web data | Olostep | Building and maintaining scrapers directly | Single vendor for search, generic scraping, and LinkedIn profile and company parsing. Avoids maintaining scrapers and LinkedIn anti-bot handling in-house. |
| Resume parsing | pdfplumber + python-docx, in process | Apache Tika | PDF and DOCX cover the overwhelming majority of resumes. Tika is a full JVM-based container, its own memory footprint and its own thing to keep alive in Compose, for format diversity this product does not need yet. Revisit only if real diversity (old `.doc`, RTF, scanned images) actually shows up. |
| Email sending | Gmail API via OAuth, `gmail.send` scope | SMTP with Gmail app passwords | App passwords are a credential with full mailbox access that Google has been steadily restricting, and Workspace admins frequently disable them outright — meaning some fraction of users simply cannot connect this way, and it fails silently when it breaks. OAuth with a scoped, revocable permission is the supported path. Costs one OAuth app verification once past 100 users; worth paying once instead of carrying the fragility indefinitely. |
| Payments | Stripe | — | Checkout, webhooks, billing portal. A mock mode active when no real key is set, so local dev never depends on a live Stripe account. |
| Logging | structlog, everywhere | Mixed structlog / stdlib | One logging discipline across the whole app, not two generations of it. Structured key-value events for tracing a multi-step run end to end. |
| Packaging | Docker Compose | — | postgres, redis, backend, frontend. One command locally. |
| Tests | pytest + pytest-asyncio, `httpx.MockTransport` | Manual live-API scripts | Real service code exercised against a fake socket, not the real network, and not scripts that only get run by hand. This is a hard requirement, not an aspiration — it is how the original prototype's 55-test suite worked and it is the bar this build is held to. |

### Deliberately not used, and not to be added ahead of the feature that needs it

LangChain, LangSmith, or any dependency not actually imported by working code.
A second LLM client pattern next to `BaseLLMProvider`. Celery. A vector
database separate from pgvector. A tracing stack beyond structured logging.
Multi-mailbox email infrastructure beyond what Gmail OAuth already covers.

---

## 3. The pipeline, conceptually

The core of the product is not a page, it is a background process. Two
distinct jobs run on arq, both defined as LangGraph state graphs:

**Company research.** Given a user's profile, search for companies that
match, then for each candidate: pull the homepage, recent news, hiring
status, and enough context to write a real dossier. Loops per company.
Partial failure on one source does not fail the whole run — the graph's
conditional edges route around a failed node instead of aborting.

**Outreach drafting.** Given a saved company and the user's profile, draft
email, LinkedIn DM, and Twitter DM copy specific to that company, with a
quality-retry edge: if a draft comes back generic or wrong, the graph loops
back rather than shipping it.

Both jobs can be triggered on demand from the API (a user clicks "find
companies now") or on a schedule via arq's cron support (the daily automatic
scan). Both stream progress over SSE while a client is connected, and both
write a durable, queryable trail regardless of whether anyone is watching.

### Observability is not optional

Every run gets a run ID at creation. Every step inside it (search, scrape a
given URL, synthesize, write) logs a structured entry against that run ID:
step name, input, duration, outcome, and the raw error if it failed. This
lives in two tables, `pipeline_runs` and `pipeline_steps`, queryable directly
with SQL — "show every run where the scrape step failed this week" is one
query, not a log grep. This is built from the first commit, not added after
something breaks in production, because it is also the data that tells us,
with evidence instead of a guess, whether a heavier durability layer
(step-level retry, eventually something like Inngest or Temporal) is ever
actually needed.

---

## 4. Data handling

### Resume: parsed, not persisted

The resume file is never written to storage. It is extracted in process
(pdfplumber or python-docx depending on type), the raw text is handed to the
LLM behind a forced structured-output schema, the result is validated against
a Pydantic model, and only that validated structured object is stored. The
original file and the raw extracted text exist only for the duration of the
request. If re-parsing without a re-upload is ever wanted, that is a
retention decision to make deliberately later, not a default to fall into.

**This is the target, and the running code contradicts it today.** The
Supabase-era onboarding uploaded the resume and career-arc document to
Supabase Storage buckets and stored the paths on the profile. Those columns
(`resume_storage_path`, `career_arc_storage_path`) were carried over
unchanged in the phase 4 migration, because that phase was a move, not a
redesign. Uploads are currently switched off (see §8, phase 4), so no new
files are being written anywhere, but the columns still exist and old rows
still point at Supabase buckets. Reconciling the two is the storage phase's
job: either implement parse-in-process as written above and drop the path
columns, or amend this section. Do not treat the columns' existence as
evidence that this rule was reversed.

### Companies and pipeline

One row per company per user, holding the flattened dossier and the pipeline
stage (`researched → contacted → responded → interviewing → closed`, with
`rejected` as the other terminal state), same stage model as the prototype.
`contacted_at` is stamped once, on first entry into `contacted`, never
overwritten on re-entry — that rule carries forward unchanged, and the
Overview page's "reached out" metrics depend on it staying true.

### Matching

Resume-to-company matching is a semantic search problem, not a keyword
filter. pgvector, in the same Postgres instance, no separate vector store.
Embed the profile once at onboarding, embed each researched company, match on
similarity.

### Authorization

There is no RLS backstop in this architecture — that was Supabase's model,
and it does not apply once the backend mediates every query itself. Every
service-layer query filters by `user_id` explicitly, with no exceptions, and
this is the actual security boundary, not a defense-in-depth layer on top of
something else. Any code that queries `companies`, `research_runs`, or
`profiles` without an explicit `user_id` filter is a bug, full stop.

---

## 5. API surface

REST, FastAPI, OpenAPI generated automatically at `/docs` and
`/openapi.json`, same as the prototype. Same layering discipline as before:
routers parse the request and call a service, services hold logic and do not
know they are running behind FastAPI, only the db layer touches Postgres.
Every error response comes back in one shape, handled by a small number of
exception handlers registered once in `main.py`.

Long-running work (research runs, outreach drafting) is never handled
synchronously inside a request. A route creates a job and returns
immediately; the client polls or holds an SSE connection for progress.

---

## 6. What is explicitly deferred

Not started, and not to be added until the feature that needs it exists:

- **Company discovery UI beyond "run it."** The matching and ranking logic
  needs to exist before there is a UI question worth answering.
- **Outreach sending itself**, as opposed to drafting. Drafting via
  LangGraph comes first; actually sending through Gmail OAuth is a distinct,
  later piece.
- **Multi-agent branching beyond what is already decided.** LangGraph is in
  because the per-company loop and the quality-retry edge are real, proven
  requirements, not because more complexity is assumed to be coming.
- **Step-level workflow durability** (Inngest, Temporal, or hand-rolled
  per-step retry). arq's job-level retry is the starting point; a move to
  step-level durability is a decision made from `pipeline_steps` data, not in
  advance of it.
- **Self-hosted infrastructure of any kind** (database, Redis, object
  storage). Managed services for all of it until a specific, evidenced
  reason says otherwise.

---

## 7. Open questions for the next session

- Exact schema for `pipeline_runs` and `pipeline_steps` — column-level
  detail, indexes. (`profiles` is settled, see §8 phase 4; `companies`
  phase 5; `research_runs` phase 6.)
- Exact LangGraph node breakdown for both the research graph and the
  outreach graph.
- The onboarding question set itself, and what becomes profile fields versus
  what only feeds the resume parse.
- Whether resume re-parsing without re-upload is wanted, and if so, what
  retention window that implies.
- Deployment target specifics: which DigitalOcean tier for the managed
  database and Redis, whether the FastAPI app and the arq worker deploy as
  one image with two entrypoints or two separate images.

---

## 8. Build log

What exists, in the order it was built. Sections 1 through 7 are the target;
this section is the ground truth. An entry here means working, committed
code, not a plan.

### The situation this log is tracking

The prototype ran on Supabase for three things at once: auth (GoTrue),
database access (PostgREST plus RLS), and file storage. Section 2 decided to
drop all three in favour of the app's own Postgres, with the service and db
layers doing the authorization Supabase's RLS used to do. That is a
migration, not a rewrite, and it is being done in phases with both stacks
live at the same time. The phases below are how far it has got.

While the migration is in flight, two config modules and two auth modules
exist side by side on purpose:

- `core/config.py` and `core/auth.py` back the Supabase-era path (Supabase
  JWT verified against Supabase's JWKS, db access over PostgREST).
- `core/settings.py`, `core/security.py`, and `core/auth_native.py` back the
  new path (our own HS256 JWT verified against `JWT_SECRET`, db access over
  SQLAlchemy).

The pairs get merged and the Supabase-era half deleted when the last table
has moved. Neither is dead code today, and neither should be "cleaned up" by
consolidating them early.

### Phase 1 — Postgres and SQLAlchemy scaffolding

Async engine, session factory, declarative `Base`, Alembic wired to that
base's metadata, `pydantic-settings` reading `DATABASE_URL`. Nothing used it
yet; it was built so phase 2 had somewhere to land.

Alembic's `env.py` takes an override via `config.attributes["configure_url"]`
so the test suite can migrate its own database without touching `.env`.

### Phase 2 — native auth, alongside Supabase

`users` and `refresh_tokens` tables, and `POST /api/v2/auth/{signup, login,
refresh, logout}`. Built next to the Supabase auth flow, not replacing it
yet. Decisions worth keeping:

- **`/api/v2` prefix.** The Supabase-era routes stay live and unchanged
  during the migration; a new prefix means the two never collide and the old
  ones can be deleted wholesale at the end.
- **Refresh tokens are opaque random strings, not JWTs.** The
  `refresh_tokens` table is already the source of truth for validity, which
  is what makes logout able to revoke one. A signature adds nothing on top of
  that, and an opaque token cannot be introspected or replayed once its row
  is revoked.
- **Refresh tokens are hashed with SHA-256, not bcrypt.** They are already
  high-entropy random strings, not human-chosen passwords, so a slow salted
  KDF buys nothing. Passwords stay on bcrypt, truncated to 72 bytes up front
  so hash and verify agree on what was actually checked.
- **Auth tests run against a real Postgres test database**, not
  `httpx.MockTransport`. The rule in §2 is about not hitting the real
  network; this stack talks to Postgres directly through SQLAlchemy, so
  there is no HTTP boundary to fake. Each test runs in a transaction that is
  rolled back afterwards.

### Phase 3 — frontend cut over to native auth

Login, signup, and logout call the phase 2 backend. `middleware.ts` and
`(dashboard)/layout.tsx` verify the native access token against `JWT_SECRET`
using `jose` (not `jsonwebtoken`, which needs Node's crypto and does not run
in the Edge runtime middleware uses). Tokens live in cookies rather than
localStorage so middleware and server components can read them without a
round trip.

Google OAuth and password reset stay Supabase-backed deliberately. Phase 2
did not build OAuth, so there is nothing native to point them at.

**Known regression, accepted at the time:** because the route guards now
require a native token, a Google OAuth sign-in succeeds but lands on a
session with no native token, and gets bounced to `/login` like a signed-out
visitor. OAuth is unusable until it migrates. This is recorded here so the
next session does not rediscover it as a mystery bug.

### Phase 4 — profiles, and `GET /me`

Narrower than originally scoped. Phase 4 was going to be profiles plus
companies plus research_runs together; it was split, and this phase is
profiles only. `companies` and `research_runs` are still on Supabase and
PostgREST, untouched.

What phase 3 left broken and this phase fixed: a native-auth user could
reach onboarding but not submit it, because profile data still lived behind
PostgREST, which a native JWT cannot authenticate against; and the dashboard
header showed a blank email, because nothing exposed the signed-in account.

Built:

- `profiles` table on the app's own Postgres, same column shape as the
  Supabase table it replaces, including the `work_preference_option` enum.
  Foreign key to `users.id`, not to any Supabase auth table. No RLS
  policies: per §4, the db layer's explicit `user_id` filter is the
  authorization boundary here.
- `GET /api/v2/auth/me` returning the signed-in user's id and email.
- `GET` and `PUT /api/v2/profile`. 404 when no profile exists yet, which is
  a real state the frontend routes on. `PUT` is an upsert on `user_id`, so
  onboarding's one-time create and settings' repeated edits are the same
  call, and a retried onboarding submit is safe.
- `core/auth_native.py`, the FastAPI dependency that turns a native access
  token into a user id. Phase 2 built token issuance and phase 3 built
  frontend-side verification, but nothing on the backend consumed a token on
  a protected route until now.

Decisions worth keeping:

- **No profile-by-id route, and no user id in any request body.** The token
  decides whose profile a call touches. There is nothing for a caller to
  tamper with, which is a stronger position than validating an id against
  the token on every route.
- **`PUT` replaces the whole row rather than patching fields.** Simpler
  contract, and it matches how both callers actually behave (they hold the
  full form in state). The cost is that a partial edit has to send back the
  fields it is not changing, which is what `toUpsert()` in
  `inroad-web/lib/profile.ts` exists for. If that becomes a footgun, `PATCH`
  is the fix, not client-side workarounds.
- **File uploads are switched off, not migrated.** Uploads went to Supabase
  Storage authenticated with a Supabase session, which a native-auth account
  does not have, so they had already stopped working for every account
  created since phase 3. Rather than leave a broken required step, the
  resume and career-arc steps now explain that uploads are unavailable and
  no longer block completion, and the storage-path columns are written null.
  The Supabase Storage upload helper was deleted rather than left as
  unreachable code; the storage phase will write a new one against whatever
  storage it picks. See §4 for the unresolved contradiction this leaves.
- **`CurrentUser` is a separate schema from anything profile-shaped.**
  Account identity (`users`) and profile data (`profiles`) are different
  tables with different lifetimes; a user exists before a profile does.

Two things this phase found in passing, both fixed: CORS allowed only GET,
POST, and PATCH, so every `PUT` would have failed preflight from the
browser; and `RETURNING` on an upsert's `DO UPDATE` arm hands back the
session's stale identity-map instance unless `populate_existing` is set,
which made settings saves appear to no-op. `updated_at` also has to be set
explicitly in the upsert, because SQLAlchemy's `onupdate` never fires on
that arm.

**Still Supabase-backed after this phase**, and each one a reason the two
stacks are still both alive: `companies` and `research_runs` (PostgREST),
Google OAuth and password reset (GoTrue), file storage (Storage buckets).
`lib/auth.ts`'s `resolvePostAuthPath` still reads the Supabase `profiles`
table and is still used by the OAuth callback, the email confirm route, and
the password reset form, which means profile data now exists in two diverging
places. That resolves when OAuth migrates; until then, do not treat the
Supabase `profiles` table as dead.

### Phase 5 — companies, reads and updates only

Split the same way phase 4 was: companies without `research_runs`.
`research_runs` is tied into the currently-synchronous research service and
gets its own pass, so this phase moved the parts of `companies` that do not
touch it.

Built:

- `companies` table on the app's own Postgres, same column shape as the
  Supabase table it replaces, including the stage CHECK constraint
  (`researched`, `contacted`, `responded`, `interviewing`, `closed`,
  `rejected`), the `hiring_source` CHECK, the `(user_id, domain)` unique
  constraint, and all three `user_id`-leading indexes. Foreign key to
  `users.id`. No RLS policies, same reasoning as profiles.
- `/api/v2/companies`: `GET ""` (search, stage filter, sort, paging),
  `GET /overview`, `GET /{id}`, `PATCH /{id}` (notes), `PATCH /{id}/stage`.
  These match the Supabase-era surface one for one, minus the two write
  routes below.
- `db/company.py`, `services/company.py`, `routers/company.py`, singular
  names because the plural ones are the Supabase versions, which stay until
  `research_runs` moves.
- Companies list, detail, pipeline, and overview in the frontend now read
  and update through these.

Decisions worth keeping:

- **No create path in the new stack, on purpose.** Companies are still
  created by `POST /api/companies`, which upserts the company *and* appends
  a `research_runs` row in one service call. Splitting that write in half
  across two databases would be worse than leaving it whole. So a company
  can be read and updated natively but is still born on the Supabase side.
  This is expected until `research_runs` migrates, not a bug. The practical
  effect is that a native-auth account cannot create companies at all,
  because that route needs a Supabase token — the same shape of gap phase 4
  left on file uploads.
- **`GET /api/v2/companies/{id}` returns the company row only.** The
  Supabase-era detail endpoint also returned `latest_research`,
  `research_run_count`, and `recent_research_runs`, all of which come from
  `research_runs`. The company profile page shows an explicit "research
  history is unavailable while it migrates" notice rather than an empty run
  list, which would read as "never researched". `CompanyDetail` and
  `ResearchRunSummary` in `schemas/company.py` are still used by the old
  endpoint and come back into the v2 surface when `research_runs` lands.
- **"Run research again" was left pointed at the old path** for the same
  reason. It fails for native-auth accounts today, exactly as it did before
  this phase.
- **The stage CHECK constraint is the same string list in three places**:
  the migration, `models/company.py`, and `PIPELINE_STAGES` in
  `components/ui/StatusBadge.tsx`. The first two share one Python constant;
  the frontend one is a separate list and has to be changed alongside them.
- **`contacted_at` is stamped by the service, not the database.** The rule
  is "set on the first transition into `contacted`, never overwritten on
  re-entry", and it lived in `services/companies.py` on the Supabase side —
  there was never a trigger or constraint enforcing it. The new service
  keeps it in the same place, with the same test: "was it already set",
  never "what was the previous stage".
- **Overview aggregation is duplicated** between `services/companies.py` and
  `services/company.py` for now. Two implementations of the same 40 lines is
  the cost of not editing the Supabase path mid-migration; the old one dies
  with PostgREST.

### Phase 6 — research_runs and the save path

Closes the gap phase 5 left open. Running research as a native-auth user now
ends with a real `companies` row and a real `research_runs` row.

Built:

- `research_runs` table on the app's own Postgres, same column shape as the
  Supabase table it replaces, including the `(company_id, created_at desc)`
  index. Foreign keys to `companies.id` and `users.id`, both
  `ON DELETE CASCADE`. No RLS policies, same reasoning as profiles and
  companies. Migration `5b7e0d94c1a2`.
- `POST /api/v2/companies/research?domain=` (preview, auth required, writes
  nothing) and `POST /api/v2/companies` (save: upsert the company on
  `(user_id, domain)`, append a `research_runs` row).
- `GET /api/v2/companies/{id}` now returns `CompanyDetail` again —
  `latest_research`, `research_run_count`, `recent_research_runs`.
- `db/research_run.py`, `company_db.upsert_company`,
  `services/company.save_research_result` and `get_company_detail`.
- Frontend: a "Save to companies" action on the Research page after a
  preview, "Run research again" on the company detail page pointed at the v2
  pair, and the Latest research / Research history sections restored in place
  of phase 5's "unavailable while it migrates" notice.

Decisions worth keeping:

- **Preview and save stayed two endpoints**, mirroring the Supabase-era
  surface one for one rather than collapsing into a single research-and-save
  call. Saving sends the dossier the caller already has, so what the user
  reviewed on screen is exactly what lands in the table, and a preview the
  user does not want costs nothing. It also keeps "run research again" on the
  detail page a straight port instead of a redesign.
- **The company upsert and the run insert share one transaction.** Both
  `upsert_company` and `insert_research_run` deliberately do not commit;
  `save_research_result` commits once at the end, so a company can never be
  saved without the run that produced it. This differs from the rest of
  `db/`, where each function commits itself.
- **`research_runs.created_at` orders the history, and it defaults to
  `now()`, which is transaction start time.** Two runs in one transaction tie
  and "newest first" has nothing to sort on. That never happens in
  production — each save is its own request — but it does in the test suite,
  which runs everything inside one transaction, so the ordering test
  backdates the earlier row explicitly rather than pretending the tie away.
- **The research call is still synchronous inside the request.** Same as
  before this phase. It becomes an arq job when background jobs are actually
  built, not bundled in here.
- **`GET /api/research` was left alone**: still unauthenticated, still the
  Supabase-era preview endpoint, still what the Research page's search box
  calls. Saving from that page goes through the authenticated v2 save, so the
  flow works end to end, but the preview fetch itself is an open pre-existing
  gap, not something this phase fixed. (Closed afterwards, see "Research
  history, scoped per user" below.)

### Research history, scoped per user

`GET /api/research/history` returned `db/history.py`'s single process-global
list to any caller, so every signed-in user could read every other user's
research runs. Fixed in one session, deliberately narrow.

- `RunHistory` holds `dict[UUID | None, list[CompanyDossier]]`, one bucket per
  user, capped per user rather than globally. `add(user_id, dossier)` and
  `recent(user_id)` both name the owner, so there is no unscoped read path to
  fall back into. The `None` bucket exists for runs with no authenticated
  caller and no reader can name it.
- `run_research(..., user_id=None)` attributes the run it records;
  `get_recent_history(user_id)` requires a user.
- `GET /api/research/history` and then `GET /api/research` both took
  `require_user_id`. The preview endpoint needed auth for attribution: with an
  anonymous caller there is no user to file its run under, and the Research
  page's history list would have stayed permanently empty.
- Frontend: `fetchResearch` and `fetchHistory` take an access token, and the
  Research page gets one from `ensureValidAccessToken()` first, matching every
  other native-auth call.
- `Nav.tsx` decided "Dashboard" vs "Get started" from `supabase.auth.getUser()`,
  which no native-auth user has been visible to since phase 3. Now
  `ensureValidAccessToken()`, the same question `middleware.ts` asks before it
  admits anyone to `/research`.

Decisions worth keeping:

- **In-memory, per-user, still not a table.** Scoping the existing structure
  was the fix; moving research history onto Postgres is a separate piece of
  work with its own migration, and a live cross-user leak is not the moment to
  start one. It still empties on restart, and it is still per-process, so it
  is wrong under more than one worker. That is the reason to move it to a
  table, not a reason to have done it here.
- **`GET /api/research` is still preview-only.** It gained auth and nothing
  else: same normalize/422 path, same always-200 partial dossier, still
  persists nothing. Saving is still the separate v2 call.

### What the next phase should pick up

In rough dependency order, not a commitment:

- Remove the Supabase-era company and research routes now that nothing calls
  them: `routers/companies.py`, `services/companies.py`, `db/companies.py`,
  the `*Native`-less client functions in `lib/api-client/client.ts`, and
  `GET /api/research` alongside them. That is what retires PostgREST and
  `core/config.py`.
- Google OAuth against the native auth stack, which is what un-breaks the
  phase 3 regression and lets `resolvePostAuthPath` and the Supabase
  `profiles` table go.
- Research history onto a table. Per-user buckets in process memory are
  correct but only within one worker, and they empty on restart.
- File storage, together with the §4 decision about whether resumes are
  stored at all.
