# Inroad — project overview

This document is the source of truth for what Inroad is, how it is built, and
why each technical decision was made. It replaces the earlier version of this
document. That version described a working prototype (concurrent company
lookup, Next.js plus FastAPI plus Supabase). This version describes the
product being built from scratch to replace it: a platform version of an
existing manual workflow, not a bigger version of the prototype.

Status: partly built. The move off Supabase is finished as of phase 7;
what remains is unbuilt product surface, not a half-migrated stack.
Sections 1 through 7 describe the decided target architecture. Section 8 is
the build log: what actually exists, in what order it was built, and where
the running code does not yet match the target. Entries there are dated by
phase and are not rewritten as things change, so read it forward — a later
phase supersedes an earlier one. Read section 8 before assuming anything in
sections 1 through 7 is live.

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
| Database | PostgreSQL 15, DigitalOcean Managed Database | Supabase, Neon | **Done. Supabase is fully removed; nothing in either app depends on it.** A plain connection string, nothing bundled. Supabase's real value was PostgREST plus RLS letting Postgres itself enforce row-level authorization. Once the backend mediates every query through its own service layer, that mechanism is bypassed, so paying for Supabase's bundled auth and storage buys nothing. Neon's branching and pooling are real, but not worth vendor coupling at this stage against a managed option with none of the platform opinions. |
| ORM / migrations | SQLAlchemy 2.0 async + asyncpg, Alembic | Tortoise ORM, raw asyncpg | SQLAlchemy's async support is first-class, not bolted on, and handles the joins this product will actually need (companies against research runs against match scores) without hand-rolling a query layer. Alembic is the **only** way schema changes. No `Base.metadata.create_all` running alongside it — that was a real bug in the reference implementation this stack was checked against: two systems that can create schema, one versioned in git, one implicit at startup, guaranteed to drift. |
| Validation / config | Pydantic v2 + pydantic-settings | — | Schemas in `schemas/`, env loading in `config/settings.py`, `alias=` so env var names stay conventional. |
| Auth | JWT (HS256) + bcrypt, with a refresh token | Long-lived single access token | Stateless bearer tokens, but with a refresh flow so a session can actually be revoked before its natural expiry, rather than living for 24 hours no matter what. |
| Secret storage | Fernet, independent key | Deriving the Fernet key from the JWT signing secret | One secret doing two unrelated cryptographic jobs (signing tokens and encrypting stored credentials) means a single leak breaks both at once. Two secrets, generated independently, cost nothing extra and remove that failure mode. |
| LLM orchestration | LangGraph | Vercel AI SDK / a hand-rolled loop | The research pipeline is not a linear chain. It is a stateful graph with loops (per-company, per-contact iteration) and a conditional quality-retry edge, exactly what `StateGraph` is for over a plain function chain. `.astream()` also powers live progress in the UI while a run is happening. |
| LLM access | Single `BaseLLMProvider` interface, every provider behind it. Groq is the first one implemented (§8 phase 8), chosen for structured extraction | Two parallel client implementations | One interface any graph node calls, provider swappable from config. Not two generations of client code sitting next to each other. Groq being first is a decision about extraction work specifically — resume and career-arc parsing, where speed and cost matter more than reasoning depth — and it is real code in the repo, not a plan. **Which provider handles the reasoning-heavy nodes (research synthesis, outreach drafting) is still open and has not been evaluated.** OpenAI and Anthropic remain the obvious candidates there. That call gets made when those nodes are built, against those nodes' actual quality requirements; the extraction choice does not answer it. ModelScope (Qwen3.7-Plus) joined it in phase 13 and `LLM_PROVIDER` selects between the two. |
| Retries | tenacity, on classified errors only | Retry everything | Exponential backoff on connection failures, timeouts, 429s and 5xx. Authentication failures, malformed requests and truncated responses are not retried: the same request produces the same result. See §8 phase 13. |
| Background jobs / scheduling | arq + Redis | Celery | The whole app is asyncio-native. Celery's execution model is sync/thread based with async bolted on, which means bridging the async Olostep and Anthropic clients into it is a real source of deadlocks and event-loop bugs. arq is asyncio-native by design, a task is just an async function, and it handles cron-style scheduling natively — which is what "runs automatically" actually needs. `.astream()` covers a user watching a run happen live; arq covers a scheduled run firing with nobody watching. |
| Web data | Olostep | Building and maintaining scrapers directly | Single vendor for search, generic scraping, and LinkedIn profile and company parsing. Avoids maintaining scrapers and LinkedIn anti-bot handling in-house. |
| Resume parsing | pdfplumber + python-docx, in process | Apache Tika | PDF and DOCX cover the overwhelming majority of resumes. Tika is a full JVM-based container, its own memory footprint and its own thing to keep alive in Compose, for format diversity this product does not need yet. Revisit only if real diversity (old `.doc`, RTF, scanned images) actually shows up. |
| Email sending | Gmail API via OAuth, `gmail.send` scope | SMTP with Gmail app passwords | App passwords are a credential with full mailbox access that Google has been steadily restricting, and Workspace admins frequently disable them outright — meaning some fraction of users simply cannot connect this way, and it fails silently when it breaks. OAuth with a scoped, revocable permission is the supported path. Costs one OAuth app verification once past 100 users; worth paying once instead of carrying the fragility indefinitely. |
| Transactional auth email | Gmail API, dedicated sender account | Nodemailer/SMTP with an app password, a third-party provider (Resend, Postmark) | Confirmation and reset mail has no signed-in user to send as, so it goes out from a dedicated account authorized once offline for `gmail.send` against the same Google OAuth client. Keeps the SMTP ban intact and adds no fourth-party vendor. A send failure is logged and swallowed: signup and forgot-password must not fail, or reveal anything, because mail is down. |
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

**The schema now matches this rule.** The Supabase-era
`resume_storage_path` and `career_arc_storage_path` columns are dropped, and
`profiles` carries `resume_parsed_json` and `career_arc_parsed_json` instead.
Nothing writes them yet: the parse flow above (upload endpoint, pdfplumber /
python-docx extraction, `BaseLLMProvider` structured output) is unbuilt, and
none of those pieces exist in the codebase. That is the next phase. Until it
lands, onboarding and settings show "nothing parsed yet" and a profile saves
fine without either document.

### Companies and pipeline

One row per company per user, holding the flattened dossier and the pipeline
stage (`researched → contacted → responded → interviewing → closed`, with
`rejected` as the other terminal state), same stage model as the prototype.
`contacted_at` is stamped once, on first entry into `contacted`, never
overwritten on re-entry — that rule carries forward unchanged, and the
Overview page's "reached out" metrics depend on it staying true.

### Open roles: on the company dossier, not a separate board

A shared `jobs` table and job board page existed briefly (§8 phase 16
through 21) and were reverted: the product isn't a job board, and pooling
every user's research into one browsable listing worked against that,
not for it. Roles a research run finds now live only on the company they
belong to, in `companies.sample_roles`, the same table and the same
per-`user_id` authorization every other row in it gets. There is no table
in this schema exempt from the `user_id` filter rule below anymore.

Discovery is unchanged. Every platform lives in `services/sources/`, one
module each, behind a common shape. `services/hiring.py` orchestrates them
and knows no platform by name. Adding a source is a module plus a line in
`sources/registry.py`; there is deliberately no platform list in the
schema, which is why the `source` CHECK constraint on `companies` was
dropped. A source declares where its per-role link comes from
(`PerRoleUrl`: `canonical`, `templated`, `none`). That flag exists because a
url from a source is a claim, not a fact — see "Apply-url verification"
below, which still runs on every research call: it is a dossier-quality
step, not something the board needed to exist for.

### Matching

Resume-to-company matching is a semantic search problem, not a keyword
filter. pgvector, in the same Postgres instance, no separate vector store.
Embed the profile once at onboarding, embed each researched company, match on
similarity.

### Authorization

There is no RLS backstop in this architecture. Every query is mediated by
the backend's own db layer, and nothing else enforces row ownership. Every
service-layer query filters by `user_id` explicitly, with no exceptions, and
this is the actual security boundary, not a defense-in-depth layer on top of
something else. Any code that queries `companies`, `research_runs`, or
`profiles` without an explicit `user_id` filter is a bug, full stop. No table
is exempt.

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
  phase 5; `research_runs` phase 6; `users`, `refresh_tokens` and
  `auth_tokens` phase 7.)
- Exact LangGraph node breakdown for both the research graph and the
  outreach graph.
- **Which LLM provider runs the reasoning-heavy nodes** (research synthesis,
  outreach drafting). Phase 8 picked Groq for structured extraction only, on
  speed and cost; nothing has been evaluated for output quality on the
  synthesis and drafting work. OpenAI and Anthropic are the obvious
  candidates. Both go behind the same `BaseLLMProvider`, so this is a
  provider-implementation question, not an architectural one.
- The onboarding question set itself, and what becomes profile fields versus
  what only feeds the resume parse.
- Whether resume re-parsing without re-upload is wanted, and if so, what
  retention window that implies. Note this is now a live constraint, not a
  hypothetical: §4's rule is enforced in the schema as of phase 7, so
  re-parsing means re-uploading.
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
layers doing the authorization Supabase's RLS used to do. That migration ran
in phases with both stacks live at the same time, and **it is finished**: no
Supabase dependency, credential, or code path remains in either app.

The duplicated modules that existed to keep the two stacks apart are gone
with it. There is one config pair left, and it is a split by subject, not by
era: `core/config.py` holds the research pipeline's timeouts and endpoints,
`core/settings.py` holds the database, auth, and Google integration settings.
`core/auth.py` is the request-time token verifier, `core/security.py` mints
and hashes.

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

### Phase 7 — Supabase removed, auth completed

The cutover phase. Three things at once, because they were the same removal.

**Supabase deleted outright, with no data export.** Confirmed with the user:
nothing in the Supabase project was worth keeping. `routers/companies.py`,
`services/companies.py`, `db/companies.py` (the PostgREST layer) and
`core/auth.py`'s GoTrue JWKS verifier are gone, along with their tests. The
`company`/`companies` module pairs merged back to the plural names, and the
`/api/v2` prefix was dropped, since it only ever existed to keep two stacks
from colliding. The frontend lost `@supabase/ssr` and `@supabase/supabase-js`
as dependencies.

**Email confirmation on signup.** `POST /api/auth/signup` no longer returns a
session; it creates an unverified account and emails a link. Login refuses an
unconfirmed address with `email_not_verified` (403), which the login form
reads to offer a resend. Confirming signs the user in, because they just
proved they own the inbox and a second password prompt buys nothing.

**Password reset**, on the same single-use token table (`auth_tokens`, one
table with a `purpose` column: the two flows are both "hash it, check it
once, burn it"). Verification links last 24 hours, reset links 1 hour.
Issuing a new link burns the outstanding ones. A reset revokes every existing
refresh token before issuing the new pair, so a session the attacker already
holds dies with the password change. `forgot-password` and
`resend-verification` answer identically for registered and unknown
addresses; the response is the enumeration surface, not the email.

**Google sign-in**, authorization code flow, entirely on the backend: the
code-for-token exchange needs the client secret, which cannot go to a
browser. Decisions worth keeping:

- **Accounts link by email, they don't duplicate.** Someone who signed up
  with a password and later clicks "continue with Google" is the same person,
  and Google has already verified the address. Linking does not cost them
  their password login.
- **An unverified Google email is rejected.** Google can return one on some
  Workspace setups; trusting it would let a Google account claim an Inroad
  account it doesn't own, since linking keys off email.
- **`users.hashed_password` is now nullable.** A Google-only account has no
  password to check. A placeholder hash would be a login path nobody can use
  but everybody has to reason about.
- **State is a short signed JWT**, not a server-side session. It only has to
  prove the callback answers a request this backend started.
- **The session comes back in the URL fragment**, not the query string. A
  fragment is never sent to a server, so the tokens stay out of access logs
  and Referer headers. That is also why `/auth/callback` is a client page
  rather than a route handler, and why it clears the fragment on arrival.

**Resume and career-arc storage resolved in §4's favour.** The storage-path
columns are dropped and replaced by `resume_parsed_json` and
`career_arc_parsed_json`. The user confirmed the intent directly: parse the
documents fully, build the profile from the parsed result, never keep the
file.

**Known gaps, deliberate:**

- **Nothing writes the parsed columns yet.** The parse flow needs an upload
  endpoint, pdfplumber/python-docx, and `BaseLLMProvider` — none of which
  exist in the codebase. It is the next phase, not a regression. (Phase 8
  built `BaseLLMProvider`; the rest is still open.)
- **Auth email is unconfigured until `GMAIL_REFRESH_TOKEN` is set.** With it
  empty, `send_email` logs the link at WARNING and returns, so local signup
  works without a Google Cloud project. Nothing is silently dropped in
  production terms: the log is the operator's signal.
- **Config env vars are unprefixed** (`APP_URL`, `JWT_SECRET`,
  `DATABASE_URL`), while CLAUDE.md asks for `INROAD_` on anything custom. The
  whole file already diverged; worth one deliberate pass rather than a
  half-prefixed config.

### Phase 8 — `BaseLLMProvider` and its first provider

The shared LLM interface §2 has referenced since the beginning now exists, in
`app/core/llm/`. `base.py` holds the abstract `BaseLLMProvider` and the typed
`LLMError`; `groq_provider.py` holds `GroqProvider`, the first concrete
implementation. Nothing calls it yet — it was built so the resume parse phase
has something to call, the same way phase 1 was built for phase 2.

**The interface is one method.** `generate_structured(prompt, schema) ->
schema instance`, generic over a Pydantic model type so the return type is the
caller's own schema, not `BaseModel`. No streaming, no multi-turn, no tool
calls: there is no caller for any of those yet, and guessing at their
signatures now is how an interface ends up wrong in three places at once.
They get added when a real node needs them.

**Groq is the first provider implemented, for structured extraction.** That
is the whole of what this phase decided, and §2's row has been reworded to say
exactly that rather than left to drift. The scope matters: extraction work
(resume and career-arc parsing) wants speed and cost over reasoning depth,
which is what Groq is good at. **It does not settle which provider runs the
reasoning-heavy nodes** — research synthesis and outreach drafting have not
been evaluated against any provider yet, and that question stays open in §7
until those nodes exist. What §2 was always protecting — one interface, no
second generation of client code — is intact either way: the interface is the
decision, the SDK behind it is not, and a second provider slots in behind the
same interface when a node needs one.

The default model is `openai/gpt-oss-20b`, overridable via `GROQ_MODEL`. It is
served through the same Groq account and API key as anything else here, not a
separate provider or credential — the `openai/` prefix is Groq's naming for an
open-weights model it hosts, not a second vendor. It replaced
`llama-3.1-8b-instant`, which Groq retires on August 16, 2026, and is Groq's
own stated migration target for it.

**`json_object` mode, not strict `json_schema` mode.** Groq supports both.
Strict mode is rejected here for two reasons. First, coverage: strict
`json_schema` is only supported on a subset of Groq-hosted models, so
choosing it silently constrains which model this provider can run on, and the
model is a config value meant to be changed. Second, and more concrete to
this product: strict mode requires the model to emit every property in the
schema, and this project's extraction schemas are genuinely optional-field
heavy — a resume that lists no publications should produce an absent field,
not a fabricated one. `json_object` mode plus the schema in the system prompt
gets the same structure without either constraint, and the Pydantic
validation below is what actually enforces the shape.

**Validation is the real contract, not the response mode.** Per code-standards
§11 an LLM response is external input: `model_validate_json` runs on every
response before anything is returned, so JSON mode is a hint to the model and
Pydantic is the enforcement. Per §4 there is no partial-object or `None`
fallback — a response that will not validate after retries raises `LLMError`
and the caller deals with it.

**Retries go through tenacity**, matching §2, three attempts with exponential
backoff, retrying on `groq.APIError`, `ValidationError`, and an empty
completion alike. A schema mismatch is treated as retryable because it
usually is — the same prompt often validates on the second pass. Exhausting
the attempts raises `LLMError` with the attempt count in `details`.

`GroqProvider.__init__` takes an optional client so tests can inject a fake.
Tests mock the Groq client itself rather than a socket: the SDK is the
boundary here, there is no HTTP layer for `httpx.MockTransport` to sit under,
which is the same reasoning the auth tests use for talking to Postgres
directly. Seven tests cover the happy path, retry-then-succeed on a schema
failure, an API error, an empty completion, and both exhaustion paths raising
`LLMError`.

New dependencies: `groq`, `tenacity`. New settings: `GROQ_API_KEY`,
`GROQ_MODEL`, both unprefixed, matching the rest of the file and the same
known divergence phase 7 flagged.

### Phase 9 — resume parse schema and extraction service

File bytes in, a validated `ResumeParseResult` out. Deliberately stops there:
no database columns, no endpoint, no onboarding UI. Those come next, once this
piece is proven on its own.

**`schemas/resume.py`** holds `ResumeParseResult` plus `WorkHistoryEntry` and
`EducationEntry`. Everything is optional except `skills`, `work_history` and
`education`, which default to empty lists. A resume that omits a phone number
or a portfolio link is a normal resume, not a failed parse, and a schema that
insists otherwise turns an ordinary document into an error the user cannot
act on. This is exactly the case `BaseLLMProvider`'s `json_object` path exists
for (phase 8).

Two field-level calls worth recording. **Dates are strings, not `date`.**
Resumes write "Mar 2021", "2021", "Summer 2021", "present"; parsing that into
a date type loses information and fails on formatting rather than on
substance. Normalizing is a later problem if anything actually needs to sort
on it. **`email` is `str`, not `EmailStr`,** so a typo in the source document
does not fail the whole parse and burn all three provider retries on
something no retry can fix.

**`utils/resume_text.py`** is the mechanical half: bytes plus content type in,
text out, no LLM and no network, which is why it is a util and not a service.
pdfplumber for PDF, python-docx for DOCX, and anything else raises
`UnsupportedResumeType` rather than being guessed at. It never returns an
empty string — per code-standards §4, a caller cannot tell "scanned image, no
text layer" apart from "the resume said nothing", so that raises
`EmptyResumeText` and whatever is calling decides what the user sees. Two more
typed errors round it out: `UnreadableResume` for a corrupt or misnamed file
(the extraction libraries' own exceptions wrapped, not left to escape as a
500) and `ResumeTooLarge`.

Assumptions taken rather than asked about, per CLAUDE.md's ambiguity rule:
the size limit is **10MB**, generous for a document that is realistically one
to three pages, and DOCX extraction reads **table cells as well as
paragraphs**, because a good number of resume templates lay the entire
document out in a table and paragraphs alone come back empty for those.

**`services/resume_parse.py`** is the orchestration and nothing else: extract
the text, hand it to `generate_structured` with the schema, return the
validated result. The provider is passed in rather than constructed, so the
service does not need an API key to exist and tests do not need one to run.
The file and its text are dropped when the call returns, per §4's rule that
the file is never persisted.

**Tests** build real files rather than fake bytes. python-docx writes the
DOCX. The PDFs are assembled in the test module from the PDF spec's own
object structure — a thirty-line builder, chosen over adding reportlab as a
test-only dependency, and it is also the only way to produce the case that
matters most: a structurally valid PDF whose page carries no text operators,
which is what a scanned resume looks like to an extractor. The provider is
mocked at the `BaseLLMProvider` interface, the same boundary-not-socket
reasoning as phase 8. Thirteen tests: extraction for both formats, content
types carrying parameters, and each typed error, then the service end to end,
rejection before the model is called at all, provider failure propagating,
and an all-optional-empty result still parsing.

### Phase 10 — resume upload endpoint, and profile columns for the parse

The first piece of this feature that touches the database and the API
surface. The shape of it is one decision, made deliberately and worth stating
plainly:

**The upload endpoint does not write anything.** `POST /api/resume/parse`
takes a file, runs it through phase 9's `parse_resume`, and returns the
`ResumeParseResult`. That is all. The user reviews and edits the parse, and
whatever they confirm is saved through `PUT /api/profile`, the same path
Settings already uses for every other profile change. The alternative —
upload writes straight to the database, and the review step edits what is
already saved — would mean two write paths for profile data, which is exactly
the drift code-standards §9 exists to prevent. It also matches what the
review step actually needs, which is unsaved data to edit.

**Migration `b8e1d3f5c204`** adds `location`, `linkedin_url`, `github_url`
and `portfolio_url` to `profiles`, all nullable text. `skills`,
`work_history` and `education` deliberately get no columns and go into the
existing `resume_parsed_json`, which has been sitting unused since phase 7
for exactly this. They are structured but nothing queries them individually,
and normalizing into separate tables now would solve a filtering problem that
does not exist. The split is on query-ability, not on structure: the four
scalar fields are the ones a future search could plausibly filter on.

**`ProfileUpsert` and `ProfileOut` both carry the resume lists flat**, so
what a caller PUTs is the same shape it GETs, and the same shape the parse
route returned. The service packs them into `resume_parsed_json` on the way
in and `ProfileOut.from_profile` unpacks them on the way out.
`resume_parsed_json` stays on the response as well rather than being replaced
by the flat fields: it is the existing contract and the settings page reads
it to answer "is there a parse at all."

**`None` and `[]` mean different things on those three fields, and the
difference is load-bearing.** `None` — the field was not sent — leaves
`resume_parsed_json` untouched, so saving the Settings form, which does not
carry resume data, cannot blank out a parse the user confirmed earlier. `[]`
is a caller deliberately clearing it. Getting this wrong would be a silent
data-loss bug on an ordinary save, so there is a test for each direction.

**`get_llm_provider`** (`core/llm/provider.py`) is a FastAPI dependency
returning a cached `GroqProvider`, built on first use rather than at import so
a missing `GROQ_API_KEY` fails the call that needed a model instead of
stopping the app from starting. Tests override it through
`app.dependency_overrides`, so nothing in the suite reaches Groq.

Assumptions taken rather than asked about: the upload is a standard multipart
`file` field, and the route is `POST /api/resume/parse`, matching
`/api/companies/research` in shape — a verb under the noun it acts on. Auth
is a route-level dependency rather than a bound `user_id` parameter, because
the route genuinely has no use for the id; nothing it does is per-user.

`python-multipart` is a new dependency, required by FastAPI to accept a
multipart body at all.

Tests cover the route over HTTP rather than through a service call, since
what is under test is the route: auth, the multipart shape, and each typed
extraction error arriving as its own status code (415, 413, 422, 502) rather
than a 500. The profile tests cover persistence, the untouched-versus-cleared
distinction above, and `user_id` scoping on the new fields.
`lib/api-client/schema.d.ts` is regenerated; `next build` and `tsc` are clean.

### Phase 11 — onboarding drives the resume parse

The frontend half of phases 9 and 10. The resume step moves to first, right
after welcome, and everything after it is answered by correcting a parsed
value rather than typing from nothing. `POST /api/resume/parse` is called on
file select through the generated typed client.

**Order changed, screens did not.** The one-question-per-screen pattern is
untouched; the resume step just moved and two screens were added for fields
that had nowhere to be asked before: `location`, and the three links on one
screen since they are one question ("where can people find you"). Career arc
is deliberately untouched and still shows the parsing-unavailable notice —
it gets the same treatment once resume is proven end to end.
`work_preference` and `target_roles` are unchanged; a resume does not state
either.

**A failed parse never traps the user.** `UploadScreen`'s Continue is
released by `state === "error"` as well as `"done"`, and the skip link is
offered only once a parse has actually failed, so skipping is a recovery
path rather than a way to breeze past the step. A field the parse omitted
comes back as `""`, which is what an unanswered onboarding field already
looks like, so it is simply asked for normally. That is why there is no
"was this parsed?" flag anywhere: the empty string already carries it.

**The in-flight state reuses `StatusDot`'s pending dot**, the pattern already
used elsewhere for work with no measurable progress, rather than a new
spinner or a progress bar with an invented percentage. `FileUpload.progress`
became `number | null`, with `null` meaning indeterminate. No new token, no
new keyframe.

**The signed-in email beats the parsed one.** The account address is
confirmed; a resume is a document that may be years old. Name splitting takes
the last word as the surname, which is wrong for some naming conventions —
which is why the name screen still shows both fields filled and editable
rather than treating the split as settled.

Two things worth knowing beyond the brief. First, **the final save now sends
the new fields.** It is still the same single `saveProfile` call at the end
of onboarding, not a new write path, but collecting a location and three
links and then dropping them on submit would make the whole step pointless.
Second, **`toUpsert` in `lib/profile.ts` had to carry the new fields too.**
`PUT /api/profile` replaces the whole row, so once `location` and the links
became columns, a Settings save that omitted them would have nulled them out.
That was a live bug introduced by phase 10 and only reachable from the
Settings page; it is fixed here.

Assumptions: the review step is the existing screens pre-filled, not a new
combined review page, per the instruction to follow the existing step pattern.
`skills`, `work_history` and `education` are parsed and saved but have no
screen of their own — nothing in the product reads them yet, and inventing an
editor for them ahead of a consumer is the kind of thing YAGNI is for. They
show on the summary only as a count.

### Phase 12 — the Profile page, and Settings cut back to the account

Frontend only. `ProfileOut` and `ProfileUpsert` already carried everything
this needed since phase 10.

**Two pages with two different jobs, no overlap.** Profile is the person:
name, phone, location, links, target roles, work preference, and now skills,
work history and education, none of which had any UI despite being parsed and
saved since phase 11. Settings is the account. Every field that was on
Settings and belongs to the person moved, and nothing is rendered in both
places. `/profile` sits directly after Overview in the sidebar, since it is
what the whole search runs on. (Superseded in phase 14: the nav item is gone
and the page is reached from the account row in the sidebar footer.)

**Email is view-only, deliberately.** It is the account's login identifier,
tied to verification and password reset. Making it freely editable from a
profile form would let someone change the address they sign in with, with no
re-verification anywhere in the loop. Editable email with a proper
re-verification flow is an account-security task for Settings once that page
has an account section worth the name; it was not improvised here.

**Settings lost its email edit too, which was not strictly asked for.**
Leaving one page saying "this needs re-verification we don't have" while
another still offered a free edit of the same field would have been the gap
described rather than fixed. Settings now shows the address read-only with a
line saying why. Restoring the old behaviour is a small diff if that call is
wrong.

**`hooks/useProfile.ts` is the first thing in `hooks/`**, which
code-standards already describes but which had not existed until there were
two callers for the same fetch. Profile and Settings both load through it
rather than each running their own `fetchProfile` effect. Saving still goes
through `saveProfile` and `toUpsert`: one write path, unchanged.

New `ui/` primitives, both presentational and API-unaware: `Field` (a label
over a control, previously duplicated as a local helper inside Settings) and
`RepeatableList`, generic add/remove rows where the caller renders the row
contents. `WorkHistoryEditor` and `EducationEditor` in `composed/` wire them
to the real fields. Dates in both are free-text inputs, not date pickers, for
the same reason the schema stores them as strings (phase 9).

Two fixes that fell out of the work. **`/profile` had to be added to the
middleware's gated prefixes** — that list is explicit, so a new dashboard
route is public until named there, and this one would have rendered to a
signed-out visitor. **`FILE_PARSING_UNAVAILABLE` is now
`CAREER_ARC_PARSING_UNAVAILABLE`**, since its text still claimed resume
parsing was not wired up, which stopped being true in phase 11.

Assumption: the page follows the existing Settings form pattern, a bordered
card per section with a single save at the bottom, rather than tabs or
per-section saves. Blank rows are dropped on save, so an added-then-abandoned
work history row does not persist as an empty entry.

### Phase 13 — truncation as a failure, and a second provider behind the interface

A resume came back incomplete in production. The model hit its completion
limit, stopped mid-object, and the text it had emitted was still syntactically
valid JSON. `ResumeParseResult` makes every field optional on purpose, so
Pydantic validated it happily and half a resume was returned as a successful
parse. Nothing in the stack could tell the difference, because nothing looked
at `finish_reason`.

**Valid JSON and a complete extraction are separate claims.** The parse path
now checks them separately and in order: `finish_reason` first, then JSON
parsing, then schema validation, then a completeness check, and only then does
the result reach the caller. A response that stopped at the output limit is
rejected before it is parsed at all.

**Every completion sets `max_tokens` explicitly**, from
`LLM_MAX_OUTPUT_TOKENS` (default 8192), on both providers. The original bug
was a provider default nobody had chosen.

**Truncation is never retried.** The output limit is already explicit, so
re-sending the identical request spends the same tokens to hit the same
ceiling. `LLMIncompleteResponseError` bypasses tenacity entirely. That is the
line the retry policy is drawn on generally: connection failures, timeouts,
429s and 5xx are retried; authentication failures, malformed requests and
truncations are not. A bad *sample* (unparseable output, or output that misses
a required field) is still retried, because the next sample may be fine and
that is not a defect in the request.

`core/llm/base.py` grew an error taxonomy — `LLMAuthenticationError`,
`LLMRateLimitError`, `LLMTimeoutError`, `LLMIncompleteResponseError`,
`LLMInvalidResponseError` — all subclasses of `LLMError`, so anything already
catching `LLMError` is unaffected and the router's existing handler renders
them without a change.

**The completeness check is deliberately one rule.** A resume with more than
200 characters of text that extracts to a completely empty object is a
failure. Nothing beyond that. Requiring education, or work history, or any
other section would fail resumes that legitimately omit them, which is worse
than the bug being guarded against.

**ModelScope is the second provider, and `LLM_PROVIDER` selects between
them.** `modelscope_provider.py` holds `ModelScopeProvider`, talking to
ModelScope's OpenAI-compatible API-Inference endpoint through the `openai`
client — the client library, not OpenAI the service. Groq stays behind
`LLM_PROVIDER=groq` and keeps all the same guarantees.

**Qwen3.7-Flash was the intended model and is not available here.** Querying
`GET https://api-inference.modelscope.ai/v1/models` returns 42 models, of
which the only Qwen3.7 entries are `Qwen-Ambassador/Qwen3.7-Max` and
`Qwen-Ambassador/Qwen3.7-Plus`. Flash exists, but through Alibaba Model Studio
and aggregators, not ModelScope. `Qwen-Ambassador/Qwen3.7-Plus` is the default
in its place.

**Thinking is off, and it is not a marginal saving.** ModelScope accepts
`extra_body={"enable_thinking": false}`, verified against the live endpoint.
The same resume, same prompt, same code path, measured either way:

| | thinking on | thinking off |
|---|---|---|
| output tokens | 1,985 | 349 |
| total tokens | 2,955 | 1,321 |
| latency | 35.2s | 8.1s |
| extraction | identical | identical |

Extraction is copy and normalize; there is nothing in a resume to reason
about, and the identical output confirms it. Two consequences matter more than
the cost. 35 seconds on a four-line test resume already breaches the 20 to 30
second trigger below for moving parsing off the request path, so with thinking
on this architecture does not hold. And reasoning shares the `max_tokens`
budget with the JSON: 1,985 output tokens for a tiny resume means a long one
can spend the budget thinking and truncate mid-object, which is the original
bug. Turning it off removes the main way that returns.

`MODELSCOPE_DISABLE_THINKING` controls it, default true. When thinking is left
on the parameter is omitted from the request entirely rather than sent as
true, so a gateway that rejects unknown fields never sees one. ModelScope does
not report `reasoning_tokens` separately; it folds them into
`completion_tokens`. The provider logs the field when a provider does report
it.

**`json_object`, not `json_schema`.** ModelScope accepts both for this model,
so this was decided by measurement, on a real two-page resume:

| | no `response_format` | `json_object` | `json_schema` strict |
|---|---|---|---|
| output tokens | 1,550 | 1,550 | 292 |
| latency | 28.8s | 28.8s | 6.1s |
| skills | 48 | 48 | **0** |
| jobs | 5 | 5 | 6 |
| education | 1 | 1 | **0** |
| projects | 1 | 1 | **0** |

Strict mode does not fail, it quietly returns much less. It is the same
failure class as the truncation bug — a well-formed response that is not a
complete extraction — which is why it was worth measuring rather than
assuming the stricter option is the safer one. `json_object` matches the
unconstrained result exactly while still getting a provider-side guarantee
that the body is JSON, so it is what the provider sends. Same choice as Groq,
for a different reason.

**The free tier is a real constraint on this choice.** ModelScope
API-Inference publishes 2,000 requests/day per account and ≤500/day per model,
with no published RPM or TPM and no per-token pricing. That is a hard ceiling
on resume parsing volume, and it is the thing most likely to force a revisit.

**Usage is logged per call** on `app.llm.usage`: provider, model, schema,
`finish_reason`, latency, input/output/total tokens, and `reasoning_tokens`
where the provider reports them. No key, no prompt, no resume text.

`alembic/env.py` now passes `disable_existing_loggers=False` to `fileConfig`.
Alembic's template default is true, which silenced every app logger already
created whenever migrations ran in process — including the new usage logger,
under the test suite.

**Architecture: parse stays synchronous.** Upload, extract, one model call,
validate, save. One request, one provider, no fallback chain and no second
model verifying the first. Moving it onto arq becomes worth doing when any of
these is true, and not before:

1. p95 parse latency consistently exceeds roughly 20 to 30 seconds.
2. Re-parsing a resume from the Profile page is introduced.
3. arq and Redis are already running for research runs.

**`summary` and `projects` added to the parse.** `ResumeParseResult` gained
`summary: str | None` and `projects: list[ProjectEntry]` (name, description,
url), and both ride through `resume_parsed_json` alongside skills, work
history and education — no migration, since that column is JSONB. `ProfileOut`
reads them back flat, `ProfileUpsert` takes them, and the Profile page has a
Summary field and a Projects editor. Onboarding has no screen for either; they
carry through from the parse to the save so a confirmed parse is not dropped.
`summary` follows the same omit-versus-empty rule as the lists, with `""` as
the empty.

The summary is meant to be the resume's own summary section copied, not one
written from the rest of the resume. In practice the model paraphrases it —
see the open items below.

**Still missing: `achievements` and `volunteering`.** A real test resume has
both under their own headings and both are dropped, with no field to hold
them. Still a product decision about what a profile holds, not a parsing bug.

New dependency: `openai`. New settings: `LLM_PROVIDER`,
`LLM_MAX_OUTPUT_TOKENS`, `LLM_TIMEOUT_SECONDS`, `MODELSCOPE_API_KEY`,
`MODELSCOPE_BASE_URL`, `MODELSCOPE_MODEL`.

### Phase 14 — dashboard chrome moved into the sidebar

Frontend only, no API change.

**The account lives in the sidebar footer now, not the header.** Avatar,
name, and sign out were in the top-right of `DashboardHeader`; they are in
`SidebarAccount` at the bottom of the sidebar, where the collapse toggle used
to be. The collapse toggle moved up next to the logo. The header is now the
page title and nothing else.

**This reverses phase 12's "`/profile` sits directly after Overview in the
sidebar."** The profile nav item is gone; the account row in the footer links
to `/profile` instead. One entry point to the page, not two, and it is the
one people already look for. The route, its middleware gating, and the page
itself are untouched.

**The footer shows the profile's name, not the sign-in email.** It reads
through `useProfile`, the same hook Profile and Settings use, rather than a
third `fetchProfile` effect. Before onboarding finishes there is no profile,
so the row renders nothing and only sign out shows. That is also what a load
error looks like here, deliberately: the sidebar is not the place to report
it, the profile page is.

**The logo links to `/`, the landing page**, not `/overview`.

Nav icons were redrawn where they did not read at 16px — the settings gear's
spokes rendered as a sun, the companies mark was unreadable, and the pipeline
bars read as blobs rather than a board.

**`ui/Icons.tsx` is where they live now**, with a private `Icon` wrapper
holding the one `viewBox`, stroke width, and size the set shares, so an icon
is its paths and nothing else. Seven copies of the same `<svg>` boilerplate
inside `Sidebar.tsx` was the thing that made that file worth splitting; it
went from 269 lines to 175. They are named for what they draw, not where they
are used — `GridIcon`, `BuildingIcon`, `BoardIcon`, `SlidersIcon` — so a
second caller does not inherit the sidebar's vocabulary. The one-off SVGs
elsewhere (`Logo`, the animation, the password eye) stay where they are;
they are not a set and moving them would be an abstraction with one caller.

**`.sidebar-row` in `globals.css`** carries the pill that nav links and sign
out both sit on, now that those live in two different components. Same
reasoning as `.utility-label` above it: one definition rather than a string
of Tailwind classes copied into two files that can drift. Colour stays on the
element, since only sign out goes rose on hover.

### Phase 15 — Olostep, a real company dossier, and research auto-saves

Research stopped being three mechanical facts (homepage title, RSS headlines,
an ATS check) and a manual save step. It's now an eight-heading dossier —
what the company does, the problem they solve, an introduction, tech stack,
hiring, recent news, company size, funding — and entering a domain saves it
immediately. No more preview.

**Two-stage pipeline, not one flat fan-out anymore.** Stage 1 is still the
same `asyncio.TaskGroup` pattern (`services/research.py`), just with more
tools: homepage (extended to capture body text and any linked LinkedIn URL),
news, hiring (now also probing Indeed/Glassdoor/LinkedIn Jobs via Olostep),
and LinkedIn itself. LinkedIn can't join the group — it needs the URL
homepage finds — so it runs as a second step right after, under its own
timeout, skipped entirely (not an error) when homepage found no LinkedIn
link. Stage 2 is one `BaseLLMProvider.generate_structured()` call
(`services/synthesis.py`) synthesizing the narrative fields from whatever
Stage 1 produced. This is forced sequential — synthesis needs Stage 1's
output as input — which is the one real architectural change from the old
fully-parallel shape.

**Olostep is live**, confirmed against the real API rather than built from
guessed docs (`services/olostep_client.py`, two operations: `scrape` returns
`result.markdown_content`, `search` returns a JSON-*string* in
`result.json_content` that has to be parsed again). It's the only path to
LinkedIn — plain HTTP is flatly blocked there — and to Indeed/Glassdoor/
LinkedIn Jobs, which get a presence-signal-only check (a matching search
result on the platform's own domain), not scraped role titles. Role titles
still come exclusively from Greenhouse/Lever's clean structured JSON, which
is what they're actually good for; the new platforms widen `HiringResult`
with `additional_sources` rather than replacing anything.

**Research auto-saves now — the preview/save split from phase 6 is gone.**
`POST /api/companies/research` runs the dossier and saves it in the same
request, returning the saved `CompanyOut`. The unauthenticated `GET
/api/research` preview and the standalone `POST /api/companies` save route
are both removed as redundant with this. `GET /api/research/history` is
untouched, but the Research page no longer calls it — see "what the next
phase should pick up" below.

**`companies.profile_json`**, one JSONB column, same reasoning as
`profiles.resume_parsed_json`: the six synthesized fields don't need
per-field querying yet, so one column beats six.

**Timeouts got a second tier.** `OLOSTEP_TIMEOUT_SECONDS` (15s default) is
separate from `SERVICE_TIMEOUT` (5s) because Olostep is a remote rendering
service, not a raw socket, and runs noticeably slower than the plain-HTTP
tools. `TOTAL_TIMEOUT` moved from 12s to 20s to stay above it — hiring alone
can now cost up to the Olostep budget, not the plain-HTTP one.

**Decisions worth keeping:**

- **The LLM provider for synthesis is whatever `LLM_PROVIDER` already is** —
  no new evaluation, no provider forked per feature. Both Groq and ModelScope
  already sit behind `BaseLLMProvider`, so this was a one-line non-decision.
  If the narrative fields come out weak specifically on the current provider,
  that's the trigger to flip the flag or evaluate something else, not a
  reason to have blocked this phase on it.
- **A synthesis failure returns a partial dossier, not a failed request.**
  Same shape as every other tool failure here: recorded in
  `errors["profile"]`, `profile` stays null, the mechanical fields are
  untouched. `synthesize_profile` also carries the same emptiness guard
  resume parsing needed after phase 13's truncation bug — an empty profile
  from substantial scraped input raises `LLMInvalidResponseError` rather than
  silently passing through.
- **DB-writing routes still never go through TestClient.** The research
  endpoint touching Postgres broke `test_cache_history.py`'s HTTP-surface
  tests, which had been driving it through `TestClient` for the history
  checks. Fixed by populating history through a direct `run_research()` call
  instead — this codebase already had a firm, documented reason
  (`db_session`'s docstring) never to route a DB-writing endpoint through the
  ASGI test transport, and this phase found the one place that convention
  hadn't been applied yet, not an exception to make one.
- **Founder social-post hunting and a Reddit mention source were both
  discussed and explicitly deferred**, not silently dropped — see "what the
  next phase should pick up."

**Two real bugs, found by actually looking at the output.** `get_company_detail`
was silently returning `profile: null` on every company, correct data and
all — it rebuilt `CompanyDetail` from `CompanyOut(...).model_dump()`, and
that dict is keyed by field name (`"profile"`), but the field only reads via
`validation_alias="profile_json"`, so re-validating the dict through
`CompanyDetail(**...)` looked for a key that wasn't there and fell back to
the default. Fixed by validating `CompanyDetail` straight from the ORM row
instead of round-tripping through a dict; confirmed against a real saved
company that had been affected. And the "N of 3 sources" copy on the company
page had gone stale the moment LinkedIn became a fourth source.

**Tech stack quality turned out to depend on giving the model something real
to read.** The first version had nothing but marketing prose to draw from,
so it grabbed the only technology-shaped strings on the page — which on a
fintech site meant "Apple Pay" and "Google Pay," payment methods offered to
end users, not the company's own stack. Fixed with a short, explicitly
best-effort brand-fingerprint scan of the raw page source (script `src`,
known vendor markers — Next.js, Stripe.js, Segment, HubSpot, and a dozen
others) feeding a labeled "Detected technology signals" section into the
prompt, plus an explicit rule excluding consumer-facing payment brands. A
homepage can only ever reveal client-facing tooling this way, never backend
language or infra — that ceiling is real, not a bug to chase.

**`CompanyProfile` grew two fields**: `biggest_challenge` (only when hiring
pace, funding language, or a pivot actually supports one — not a guessed
generic like "competition") and `why_reach_out_now`, the outreach hook this
product's whole premise depends on. Both came out well-grounded in a real
test run (Lucidya's recent Series B and leadership hiring push produced a
specific, accurate answer for both, not filler).

**Heading extraction was quietly broken** in a way nobody noticed until
looking at real output: `parse_homepage` had no dedup, so a site repeating
the same heading across mobile/desktop markup filled the 8-heading cap with
2-3 copies of one heading instead of 8 distinct ones. Fixed.

### What the next phase should pick up

In rough dependency order, not a commitment:

- **Hyperlink targets are not extracted.** `pdfplumber` returns a PDF's
  visible text, so a resume that prints "LinkedIn" as anchor text over a URL
  yields the literal string `LinkedIn` in `linkedin_url`, and the same for
  `portfolio_url` and a project's `url`. The parse is doing the right thing
  with the wrong input. Reading the PDF's link annotations in
  `utils/resume_text.py` is the fix.
- **The model paraphrases the summary instead of copying it**, despite the
  prompt saying to copy. On a real resume, "I am a Full-Stack Engineer with 3
  years of experience..." came back as "Results-driven Full-Stack Engineer
  with experience...", losing the years figure. It also invented an education
  end date the resume does not state. Both are prompt or verification
  problems, not truncation.
- **p95 parse latency is the thing to watch.** A real two-page resume takes
  28.8s end to end, which is already inside the 20 to 30 second band that
  triggers moving this onto arq.
- **The Qwen3.7-Plus vs Groq benchmark** across the resume shapes that matter
  (many jobs, no education, unusual formatting) still has not been run.
- **Career-arc parsing**, which follows the same path resume just took
  (phases 9 to 11) and should reuse it rather than growing a parallel one.
  Its onboarding step still shows the parsing-unavailable notice.
- **Editable email, with re-verification.** Both Profile and Settings now
  show the sign-in address read-only, because changing it safely means
  confirming the new address before it becomes the login identifier, and
  revoking sessions if it changes. That flow does not exist.
- **Settings has nothing else in it.** Password change, sign-out-everywhere
  and billing are the account-level things that would fill it; none exist.
- **Research history onto a table.** Per-user buckets in process memory are
  correct but only within one worker, and they empty on restart. Nothing in
  the frontend calls `GET /api/research/history` anymore as of phase 15 (the
  Research page shows the current session's runs instead), so this is lower
  priority than it was — worth deciding whether the feature is worth keeping
  at all before spending a migration on it.
- **p95 latency on the new research-and-save flow: three real domains
  logged, more needed before trusting it.** `TOTAL_TIMEOUT` was raised from
  12s to 20s to cover the added Olostep calls (LinkedIn, three hiring-
  platform searches) plus one LLM synthesis call. Three manual runs against
  live sites: stripe.com in 8.0s, linear.app in 7.7s, lucidya.com in 20.2s -
  all three zero errors, all three completing every source. The spread
  itself is the finding: nearly 3x between runs with nothing failing, driven
  by how slow Olostep's LinkedIn render happens to be for that particular
  page, not by anything broken. Three data points still isn't a p95 — same
  trigger as resume parsing (phase 13): if real p95 lands in the 20-30s band
  once there's enough volume to measure it, that's the signal to move this
  onto arq. lucidya.com's 20.2s is already brushing that band on a single
  sample, which is worth watching closer than "wait for more volume" alone.
- **LinkedIn URL discovery only checks the homepage's own links.** A company
  that doesn't link its own LinkedIn page in its footer/nav gets no LinkedIn
  source for that run — there's no Olostep search fallback. Deliberate scope
  cut for phase 15, revisit if it turns out to miss often.
- **Founder social-post hunting and Reddit mention search are still not
  built.** Both were discussed for the company dossier and explicitly
  deferred — founder posts because identifying the person and searching their
  activity is a multi-step task closer to what LangGraph's loop/retry
  structure is for, not a single fetch; Reddit because it's a best-effort,
  no-new-vendor addition that didn't make the phase 15 cut.
- **Rate limiting on the auth endpoints.** `forgot-password`,
  `resend-verification`, and `login` are all unthrottled, which makes them a
  free email-sending and password-guessing surface.

### Phase 16 — Job board, a shared pool of open roles

New sidebar page: a feed of job cards (role, company, Apply, Outreach)
pooled across every user's research, not just the caller's own. Backed by a
new `jobs` table (`domain`, `company_name`, `title`, `url`, `source`,
`discovered_at`, `last_seen_at`), deduped on `(domain, title)` and
deliberately not `user_id`-scoped — see "Job board" in section 4. Populated
as a side effect of `POST /api/companies/research`: `save_research_result`
now upserts into `jobs` alongside its existing `companies` upsert, in the
same transaction.

**Greenhouse/Lever/Ashby's JSON responses already carried a per-posting URL
that the code was discarding** (`absolute_url`, `hostedUrl`, `jobUrl`
respectively) — `services/hiring.py`'s three ATS probes now capture it into
a new `HiringResult.role_postings: list[RolePosting]` field, kept separate
from the existing `sample_roles: list[str]` rather than changing that
field's shape, since `CompanyOut` and the frontend already depend on it
being titles-only. The `careers-page` source only ever extracts titles from
scraped markdown, so those postings carry `url: None`; Apply falls back to
the company's `careers_url` there, or the card is omitted if neither exists.

**Outreach is a disabled stub button for now** — the decision on what it
should actually trigger (existing outreach pipeline vs. something else) was
deferred to a later session, not designed around here.

New `GET /api/jobs` route (search, page, page_size — same shape as
`GET /api/companies`), gated by login like every other route but not
filtered by `user_id`, since the underlying data is a shared pool. Four new
tests in `tests/test_jobs.py`: upsert dedup on `(domain, title)`, distinct
titles staying distinct, a saved research result's jobs showing up on the
board, and two different users researching the same company producing one
job card, not two.

**One thing caught by hand, not by the type checker**: the frontend's
`middleware.ts` gates routes through a hardcoded `GATED_PREFIXES` list
rather than deriving it from the sidebar's nav array, so `/jobs` initially
fell through unauthenticated (redirected to `/` from the dashboard layout's
own client-side check, not `/login` from the middleware) until added to that
list by hand. Worth deriving this list from one source if a third page ships
without noticing the same gap.

**A second, real bug surfaced testing this against `hala.com`**: the raw
scraped homepage (title, description, headings) came back in Arabic, and
the job board's `company_name` had been pulled straight from
`dossier.homepage.title` — so a job card showed the site's Arabic tagline
where a company name belongs. Two fixes:

1. `company_name` in `save_research_result` no longer reads
   `homepage.title` at all — it uses `utils.domain.company_name(domain)`
   (e.g. `hala.com` → `Hala`), the one thing here guaranteed to actually be
   a name rather than whatever marketing copy happens to be in the page
   `<title>`.
2. `services/homepage.py` gained `needs_translation()` (a script-range regex
   check — Arabic, Hebrew, Devanagari, CJK, Hangul, Cyrillic — against
   title/description, no LLM call) and `translate_homepage_to_english()` (one
   `generate_structured` call, only reached when the check trips). Wired into
   `run_research` as a sequential step right after Stage 1, before LinkedIn
   extraction, replacing `results["homepage"]` in place. The common
   English-site case pays zero extra latency or cost — this only fires for a
   site that actually needed it. `synthesize_profile`'s prompt also now says
   "always write every field in English, translate, don't transliterate,"
   since that call already happens on every run regardless of source
   language. Same instruction added to `enrich_careers_page_roles`'s
   extraction prompt, since careers-page-sourced job titles land on the
   board too.

**Deliberate scope cut, not fixed**: the script-regex check only catches
non-Latin scripts. A homepage in French or Spanish reads as "English enough"
and passes through untranslated — telling those apart needs real language
ID, not a script check, and nothing has asked for that yet. Also not fixed:
Greenhouse/Lever/Ashby-sourced job titles (as opposed to careers-page
LLM-extracted ones) come straight from the ATS's own JSON with no
translation pass at all — same reasoning as the sample-roles fields
generally, an ATS-posted title is usually already in English even for a
non-English-market company, but a company posting natively could still slip
a non-English title onto the board. Revisit if that turns out to matter in
practice.

---

### Phase 17 — a partial research run stopped meaning "try again"

Researching `mozn.ai` surfaced two separate bugs, both from the same manual
test: the homepage tool failed with "could not connect" (no logo, no
homepage section), and clicking "Run research again" did nothing — same
failure came back instantly.

**The connectivity failure was real but transient**, not a block: curling
`mozn.ai` by hand with the app's own user agent immediately after succeeded
in half a second. `fetch_homepage` and `fetch_news` made exactly one attempt
each with no retry, so any one-off dropped connection or slow DNS resolve
became a hard failure for the whole run. Both now carry
`utils.http_client.retry_on_transient_connection_error`, a small tenacity
decorator (2 attempts, 0.5s fixed wait, `reraise=True` so the original
`httpx` exception type still reaches `_describe()` in `research.py`)
scoped to `ConnectError` / `ConnectTimeout` / `ReadTimeout` /
`RemoteProtocolError` only — deliberately not `HTTPStatusError`, since a
real 4xx/5xx from the site isn't going to change on a retry a half-second
later, and retrying it just burns budget for nothing.

**The bigger bug was the cache treating "Run research again" as a no-op.**
`run_research` cached a partial dossier exactly like a complete one, for the
full TTL (an hour by default), and unconditionally served whatever was
cached on the next call — so a genuinely fixed or now-reachable site still
came back with last hour's failure until the cache entry expired on its own.
The comment that justified this ("retrying a dead site on every request for
an hour is worse than serving one with its errors map filled in") stopped
holding the moment "Run research again" became a button a user can actually
press.

Fixed with source-level cache reuse rather than the simpler "just don't
cache partial dossiers" option: a cached dossier's `errors` map is checked
per source (`homepage`, `news`, `hiring`) before the tool fan-out even
builds. Whatever already succeeded gets seeded straight into `results` and
is not re-attempted; only what's missing from a clean cache miss or actually
errored last time goes into `tools` for a live fetch. If everything that
failed was outside those three (`profile` synthesis, `linkedin`,
`careers-roles` — all already unconditionally re-attempted every non-cache-hit
call, unchanged by this) then `tools` ends up empty and the fetch stage is
skipped entirely: a dossier where only synthesis flaked now retries with
zero HTTP calls. The full-success fast path (`cached is not None and not
cached.partial`) is untouched byte-for-byte — a completely clean cache hit
still does no work at all, same as before this phase.

New tests in `tests/test_cache_history.py` (only-the-failed-source
refetched, only-a-profile-failure skips all HTTP, a retry that fails again
stays partial) and `tests/test_http_client.py` (the retry decorator itself,
plus `fetch_homepage`/`fetch_news` each recovering from one dropped
connection). 278 tests total, all passing.

---

### Phase 18 — a research run outliving the page that started it

Reported as "switching sidebar tabs stops the search." Traced it by
reproducing the exact steps against the real dev servers in a headless
browser rather than guessing: submit a domain on the Research page, navigate
to Companies ~700ms later. The backend log settled it immediately - every
tool ran to completion and `POST /api/companies/research` returned 201 at
**35.4 seconds**, long after the browser had moved on. Nothing was ever
cancelled. `researchCompanyDomain` was never called with an `AbortSignal` in
either the Research page or the Company page's "Run research again," so
there was nothing in the code that could have cancelled it - client-side
navigation doesn't touch an in-flight `fetch()` on its own.

The actual bug: the `runs` list lived in the Research page's own
`useState`, and `rerunResearch`'s state lived in `CompanyProfile`'s. Both
unmount on navigation, so the only trace of an in-flight or just-finished
run vanished the moment you left the page - even though the backend kept
working and saved successfully 30+ seconds later. Given research already
brushes 35s on a real run (this one hit a 15s timeout on the careers-page
extraction sub-step alone), navigating away is a completely reasonable
thing for a user to do, and there was no way to tell "is this still
running" from anywhere else in the app.

Fixed at the visibility layer, not the transport layer - the backend
request/response shape is untouched, deliberately not the arq/Redis
rewrite the architecture doc calls for eventually (research being
synchronous inside a request is still a real gap once real p95 data
justifies it, tracked in "What the next phase should pick up" above, but
this bug wasn't actually caused by that gap). New `lib/research-runs.tsx`:
a `ResearchRunsProvider` mounted once in `DashboardShell`, above the router,
so it survives every navigation within the dashboard. `startResearch(domain)`
fires the request and tracks its outcome in that shared state instead of a
page-local one; it returns the run's id so a caller like `CompanyProfile`
can find its own run in the shared list without picking up an unrelated run
for the same domain. Research page and `CompanyProfile`'s rerun button both
moved onto this. `DashboardHeader` now shows a small "Researching N
company/companies..." pill, linking to `/research`, whenever anything is
pending - visible from every page, not just the one that started it.

Also fixed in passing: `DashboardHeader`'s `TITLES` map was missing `/jobs`,
so the header showed a blank title on the Job Board page since phase 16.

**Follow-up, same investigation**: researching `deel.com` after this fix
still showed a "run came back incomplete" banner every time, `careers-roles:
timed out after 15s`. Checked whether the phase 17 selective-retry logic was
actually doing its job here before assuming a new bug - it was: a live
28.7s first run and a 34.82s retry are consistent with only
`careers-roles` (≤15s) + `linkedin` (~8s) + `profile` synthesis (~9s)
re-running, not homepage/news/hiring on top of that. What's actually true
about `careers-roles` is narrower than "sometimes slow": it's a scrape
*and then* an LLM extraction call, sharing `olostep_timeout` (15s) with
LinkedIn and hiring's single-hop probes, so it's structurally the one most
likely to brush that budget - and even a run that finishes at 9.8s, well
under 15s, still came back with zero role titles. Deel's careers page is
almost certainly a JS-rendered listing widget that Olostep's scrape mostly
sees as nav/marketing text, not the actual postings - a real extraction
miss, not purely a timing problem, so a longer budget won't fix every case
of this, only the ones that were genuinely about to succeed.

Gave it its own `CAREERS_ROLES_TIMEOUT_SECONDS` (25.0 default), separate
from `olostep_timeout`, rather than raising the shared value and affecting
LinkedIn/hiring too. Also softened `CompanyProfile`'s incomplete banner:
when `careers-roles` is the *only* failed source, homepage/news/hiring/profile
are all still good, so it now shows a small neutral note near the research
section instead of the red "this run came back incomplete" treatment, which
implied the whole dossier might be stale.

### Phase 19 — the company report split into files

A code-standards pass over the report feature (the dossier and the page that
renders it), not a behaviour change. The backend side came out clean: the
dossier schema, synthesis, research orchestration and the companies service
all sit in the right layer, are typed end to end, validate LLM output against
Pydantic before trusting it, and scope every query by `user_id`. The one
standing deviation is unchanged and still deferred: `POST
/api/companies/research` awaits `run_research` inline for 20-35s instead of
creating a job and returning, which is the arq/Redis work already tracked in
"What the next phase should pick up."

The frontend was the part actually out of line. `CompanyProfile.tsx` had
grown to 680 lines holding eleven components, well past the 200-300 line
point where code-standards §1 says to stop and split. Two of those eleven
were not feature components at all: `Section` (a titled card) and `Field` (a
`dt`/`dd` pair) are design-system primitives, and a third near-identical
`Field` had already appeared inside `ResultCard`, which is exactly the "two
slightly different functions doing one job" case §9 exists to prevent.

`Section` and `DataField` now live in `components/ui/`. `DataField` is named
apart from the existing `ui/Field` deliberately - `Field` labels a form
control, `DataField` renders a read-only label/value pair inside a `<dl>`,
and collapsing them would mean one component with a mode flag. `ResultCard`
uses `DataField` too, so the landing page's sample dossier and the real
report share one primitive.

The page itself moved to `components/composed/dashboard/company-report/`,
one file per section, largest now 138 lines. Renamed `CompanyProfile` to
`CompanyReport` on the way: `CompanyProfile` is already the name of the
LLM-synthesized narrative type in `lib/types.ts`, and the old component was
working around the collision by typing its props as `Company["profile"]`
rather than importing the type it renders. `LatestResearchSection` broke down
further into `PartialRunNotice`, `HomepageSummary` and `NewsSummary`, since
the partial-run banner logic is the thing most likely to be edited on its own.

`lib/api.ts` held one display helper and no API code, sitting next to
`lib/api-client/` where the real client lives. Renamed to `lib/format.ts`,
and `formatTimestamp` moved into it now that both `IdentityHeader` and
`RunRow` need it. The other date formatters stay local to their one caller.

### Phase 20 — the careers_url fallback Phase 16 described but never built

Phase 16 above states that a `careers-page` posting, which carries no
per-role link, falls back to the company's `careers_url` on Apply. Only the
other half of that sentence was ever implemented: `JobBoard.tsx` filters out
any job with no `url`, and nothing ever supplied one. The result was a board
that silently showed ATS-sourced roles only — Greenhouse, Lever and Ashby
hand back a per-posting URL, so those rendered, while every careers-page
role was fetched, counted in the pager's `total`, and then dropped before
render. Two of the five domains in the dev database were invisible this way,
13 roles of 28.

The fallback now happens at save time, in `services/companies.py`'s
`_postings_with_apply_url`, not at render time. Reasons for that placement:
the `jobs` table never stored `careers_url`, so the frontend had nothing to
fall back *to* without a schema change; and the board is a shared pool read
by anyone, so a row that can't be applied to is better fixed once on write
than re-derived per viewer. A posting that already has its own URL keeps it,
so ATS behaviour is unchanged.

Every careers-page role from one company therefore shares one Apply target,
the careers page itself. That is the honest destination for a source that
only ever saw titles in scraped markdown — the alternative, a card with a
dead Apply button, is worse than one that lands on the right page but not
the right posting.

The `Boolean(job.url)` filter in `JobBoard.tsx` stays as a guard rather than
being deleted. Note it can still desync from the pager, which counts rows
server-side before the filter runs; nothing triggers that now that every row
has a URL, but a future source with neither a role URL nor a careers URL
would bring it back.

### Phase 21 — sources as a layer, and apply links that get checked

A user reported a job card on the board landing on Ashby's "Page not found".
The role turned out to be live: Ashby's posting API had it listed and
current, and the url was the one Ashby itself returned. PostHog uses Ashby
as their ATS with the hosted board switched off, and the posting API builds
`jobs.ashbyhq.com/{slug}/{id}` for every org regardless, so the data is real
and the link points nowhere. Two of twelve live Ashby feeds sampled were in
that state — posthog and cursor, 127 roles between them.

**Sources moved out of `hiring.py` into `services/sources/`.** That file
held three ATS probes, careers-page scanning, ATS link discovery, LLM role
extraction and the orchestration over all of it, which does not survive a
fourth platform. Each source is now a module implementing a common shape,
`hiring.py` orchestrates, and `registry.py` is the only list.

Sources are tiered (`SourceTier`), and the tier is what makes cost
predictable rather than accidental. `ats` is free public JSON and a listing
there is a requisition someone is paying to keep open. `careers_page` needs
a render and an LLM call. `aggregator` is billed per call and is where fake
listings collect. Adding ATS platforms stays cheap indefinitely; adding
aggregators is where money goes, so they are for corroboration only.

**Apply-url verification.** The check fetches the url and looks for the
role's title in the served html. It asks one question of every platform, so
a new source inherits it. Two constraints shaped it:

- Status codes cannot be trusted. Ashby's not-found page returns 200 and
  renders the error client side, so any check built on status would pass it.
- One posting is sampled per board and the verdict covers the rest, because
  a board either renders postings or it does not. That holds a 116-role
  board to one request, which is what makes verification affordable.

Verdicts are tri-state and fail toward "not sure": a transport failure or a
bot block is `unverified`, never `fallback`. Marking a live board dead would
take working links away from every card on it.

**Verification currently records and does not act.** `apply_url_state` is
written; no url is rewritten. Acting on the verdict is the next step, and it
is gated on seeing the state distribution across real boards first, not on
the code being finished.

**Winner-take-all is gone.** `check_hiring` took every field from whichever
source answered first, so a careers page found on the company's own domain
was dropped the moment any ATS answered. Those are not competing answers to
one question: the ATS is authoritative for the role list, the company's own
page is the apply target that has actually been fetched and answered.
PostHog needs both — Ashby has the roles, `posthog.com/careers` has the only
working link. Fields resolve individually now, and `company_careers_url`
survives alongside `careers_url`.

Postings are not merged across sources. Greenhouse and Ashby ids for the
same role are different strings, so it would mean matching on title and
location, and location strings do not normalise (`Remote (EMEA)` against
`Remote - Europe`). One ATS supplies the postings; the rest corroborate.

**The role payload the APIs always returned is now kept**: location,
department, employment type, publish date, posting id. The old `[:5]` cap
was not just small, it was arbitrary — Greenhouse returns its feed sorted by
title, so it took the first five alphabetically. Sorting is by publish date
now, bounded at 500 per company, with `sample_roles` holding 15 for the
company card and the synthesis prompt.

Dates come from `first_published` / `createdAt` / `publishedAt`, never
`updated_at`. Across GitLab's 200 open roles `updated_at` reports a median
age of 9 days against `first_published`'s 30, because it bumps on any edit.
Building freshness on it would have produced a feature that always says
"new".

The dedup key moved from `(domain, title)` to `(domain, external_id)`.
`(domain, title)` collapses one Greenhouse title listed in six countries
into a single row. Sources publishing no id (careers-page) hash domain and
title, which is the key they already had — meaning the title is the
identity there, and an edited title reads as a new posting. Those rows need
a TTL, since a careers page has no feed to diff against and nothing else can
close them.

Glassdoor's probe was deleted. It searched Glassdoor for reviews, which
cannot indicate whether a company is hiring, and cost an Olostep call per
research to produce a value nothing read.

Not done, in order: acting on the verdict once its distribution is known;
board filters and honest apply labels on the frontend; a careers-page TTL;
the refresh cron that diffs feeds to set `closed_at` and count reposts, which
is what keeps verification true rather than decaying; then new ATS sources
(SmartRecruiters, Workable, Recruitee, Personio), one module each.

One thing measured and not yet addressed: no metric watches the conclusive
verification rate. If boards start sitting behind bot protection, everything
degrades to `unverified` and the feature stops working quietly.

### Phase 22 — the job board reverted

Product call, not a bug fix: Inroad's pitch is the opposite of a job board —
"get an inroad, not a rejection email" — and a page pooling every user's
open roles into one browsable, searchable listing was building the thing
the product exists to replace. The decision: a role a research run finds is
useful only in the context of the company it came from, so it belongs on
that company's own dossier, nothing separate.

**Removed outright, backend:** `routers/jobs.py`, `services/jobs.py`,
`schemas/job.py`, `db/jobs.py`, `models/job.py`, `utils/ids.py`
(`synthetic_external_id`, which had no other caller once `db/jobs.py`'s
upsert was gone), `tests/test_jobs.py`, and the `jobs` router registration
in `main.py`. `services/companies.py`'s `_postings_with_apply_url` helper
and the `upsert_jobs` call inside `save_research_result` are gone with it —
that function now only upserts the company and inserts the research run.
Migration `89d547097161` drops the `jobs` table itself, forward from
`f1b7c30d9a24`, rather than editing the two migrations that built it: they
already merged to main, so the honest history is "built it, then a later
migration dropped it," not a rewrite pretending it never happened.

**Removed outright, frontend:** `app/(dashboard)/jobs/`,
`components/composed/dashboard/JobBoard.tsx`, the `/jobs` sidebar entry and
`DashboardHeader` title, `fetchJobs`/`FetchJobsParams` in
`lib/api-client/client.ts`, the `Job`/`JobListResponse` types in
`lib/types.ts`, and `/jobs` out of `middleware.ts`'s gated prefixes.
`lib/api-client/schema.d.ts` regenerated clean against the trimmed backend.

**What did not move.** `services/hiring.py` and everything in
`services/sources/` are untouched — Greenhouse/Lever/Ashby/careers-page
discovery, tiering, and apply-url verification (phase 21) all exist for the
dossier's `hiring` section, not for the board, and the board was only ever
a second reader of their output. `companies.sample_roles`, already rendered
on the company report page's `HiringSection` since before the board existed,
is exactly the "roles as a list on the dossier" surface this reverts to —
no new frontend work was needed to land the replacement, only to remove the
board sitting next to it.

**Left open, and now moot rather than deferred.** Phase 21's "not done"
list included "board filters and honest apply labels on the frontend" and a
careers-page TTL for board rows — both were about a board that no longer
exists and are dropped from the list rather than carried forward. The
per-posting `role_postings` (with `url`, `location`, `apply_url_state`,
etc.) that verification populates is still computed on every research run
and still lands in `research_runs.raw_response`; it just has no dedicated
column or UI beyond what `sample_roles`' plain titles already show. Whether
the company report page should show that richer per-role detail (a link,
not just a title) is a real follow-up, not answered here.
