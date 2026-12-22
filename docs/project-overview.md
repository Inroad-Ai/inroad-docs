# Inroad — project overview

This document describes what Inroad is, how it is built, and why each
non-obvious technical decision is the way it is. It is a living reference,
not a planning doc and not a diary: everything below describes the system
as it exists right now, in plain present tense. When a session makes a real
architectural decision, adds a table, changes an API shape, or picks a
library, that gets folded directly into the relevant section below before
the session ends — edit the section that describes the thing, don't append
a dated entry. An undocumented decision did not happen as far as the next
session is concerned.

Status: partly built. Everything described below is real, working code,
not a plan. §4 lists what's explicitly not built yet; anything not
mentioned there, and not flagged inline as "decided, not built," is either
built or isn't a concept in this product.

Current-state reference with diagrams (services, data stores, request flows,
security boundaries): `docs/architecture/system-architecture.md`. Migration
detail, flags, budgets and open gaps for the move to `inroad-sourcing`:
`docs/architecture/sourcing-migration.md`. Dated cross-repo decisions are
summarized in §7, Build log; the sections above it describe the system as
it is now.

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
   kept (see §3).
4. The platform searches for companies matching that profile, on demand or
   on a schedule. Public discovery runs in `inroad-sourcing`; ranking against
   the user's profile runs in `inroad-api` (§3, Company matching).
5. Each matched company gets a full dossier: what the company does, what has
   happened to them recently, whether they are hiring, who to talk to.
6. The user reviews the dossier and moves the company through a pipeline.
7. The platform drafts outreach, email, LinkedIn DM, Twitter DM, specific to
   that company and that user's profile.

Steps 4 through 7 are the target end state (§4 has the honest gap list).
Today, a user either researches one domain at a time by hand or presses Job
Run, which runs one on-demand match (§3, Company matching); there is no
scheduled scan. Step 6 happens. Step 7 half happens: email and LinkedIn
drafts are written per contact (§3, Outreach drafting), an email draft can be
written into or sent from the user's own Gmail (§3, Gmail connection), and
there is no Twitter DM.

### Voice

Direct, plain, engineer to engineer. No "leverage," "seamless," "AI-powered,"
"empower." Applies to UI copy, error messages, comments, and commit messages
equally. This is a rule, not a suggestion, and it is enforced in code review,
not just in this document.

---

## 2. Stack

### Services and repo split

| Service | Repo | Owns |
|---|---|---|
| Web | `inroad-web` (Next.js, :3000) | Screens only. Talks to `inroad-api` and nothing else, no sourcing call, no provider call |
| API | `inroad-api` (FastAPI + arq worker, :8000) | Users, auth, profile and parsed resume, matching Stage B (ranking), saved companies and the pipeline stage, people and notes, Apollo/Hunter enrichment, outreach drafts and Gmail, the research progress log, the only public API |
| Sourcing | `inroad-sourcing` (FastAPI + arq worker, :8001) | Everything that reads the outside world: company research (crawl, Olostep gap-fill, LLM extraction with evidence), company discovery (matching Stage A), ATS boards and openings, public people from company pages, news and signals, freshness and reuse |
| Intelligence | `inroad-intelligence` (FastAPI + arq worker, :8002) | Matching and recommendation: the opportunity feed (BC-13, BC-14). Profile snapshots of opted-in users only, matches with reasons, feedback. Called only by the API; calls only sourcing |

Two rules hold the split together. **Sourcing never holds user data**: no
`user_id`, no resume, no profile text, no saved companies; it is called by
`inroad-api` with a service token, never by a person. **The web never calls
sourcing or a provider**: every browser request goes to the API, which decides
what to ask sourcing and what to keep per user. Each service has its own
database (sourcing's tables are in the `sourcing` schema) and its own worker
process; neither reads the other's tables. Diagrams:
`docs/architecture/system-architecture.md`.

The rest of this section is the stack inside `inroad-api` and `inroad-web`;
`inroad-sourcing` uses the same base (FastAPI, SQLAlchemy async, Alembic,
arq + Redis) with its own LLM layer for extraction (Gemini or Anthropic).

| Layer | Choice | Rejected alternative | Why |
|---|---|---|---|
| Frontend | Next.js, TypeScript | — | I/O-light, server-rendered where it matters, one language across the whole frontend. |
| Backend | FastAPI, Python 3.12 | NestJS | Workload is I/O bound end to end: LLM calls, scraping, email. `asyncio.TaskGroup` and structured concurrency are the correct primitive for concurrent fan-out with graceful partial failure, which is the core of the research pipeline. Pydantic v2 does request validation and OpenAPI schema generation as one artifact, not three separate files the way Nest needs DTOs, decorators, and swagger annotations. |
| Database | PostgreSQL 15, DigitalOcean Managed Database | Supabase, Neon | A plain connection string, nothing bundled. Supabase's real value was PostgREST plus RLS letting Postgres itself enforce row-level authorization; once the backend mediates every query through its own service layer, that mechanism is bypassed, so paying for Supabase's bundled auth and storage buys nothing. No Supabase dependency, credential, or code path remains anywhere in either app. |
| ORM / migrations | SQLAlchemy 2.0 async + asyncpg, Alembic | Tortoise ORM, raw asyncpg | SQLAlchemy's async support is first-class, not bolted on. Alembic is the **only** way schema changes; `Base.metadata.create_all` is never called anywhere, because two systems that can create schema — one versioned in git, one implicit at startup — are guaranteed to drift apart. |
| Validation / config | Pydantic v2 + pydantic-settings | — | Schemas in `schemas/`, env loading in `core/config.py` (research pipeline settings) and `core/settings.py` (database, auth, Google integration) — split by subject, not by era. |
| Auth | JWT (HS256) + bcrypt, with a refresh token | Long-lived single access token | Stateless bearer tokens, but with a refresh flow so a session can actually be revoked before its natural expiry. |
| Secret storage | Fernet, independent key | Deriving the Fernet key from the JWT signing secret | One secret doing two unrelated cryptographic jobs (signing tokens and encrypting stored credentials) means a single leak breaks both at once. **Built.** `app/core/crypto.py` encrypts/decrypts with `FERNET_KEY`, independent of `JWT_SECRET`; `connections.encrypted_api_key`/`encrypted_access_token`/`encrypted_refresh_token` are its first real callers (§3, Enrichment connectors). |
| LLM orchestration | LangGraph | Vercel AI SDK / a hand-rolled loop | The research pipeline is not a linear chain — it needs loops (per-company, per-contact iteration) and a conditional quality-retry edge, which is what `StateGraph` is for over a plain function chain. **Built, for company matching only** (§3, Company matching): `app/pipelines/` holds the `StateGraph` and its four nodes, and every node logs to `pipeline_steps`. Company research by domain is not a graph: on the default path it is one arq job in the API worker that waits on a sourcing run (§3, Company research), and on the legacy path a plain `asyncio.TaskGroup` fan-out with no loops and no conditional retry edge. Outreach drafting is one plain call in a service — assembling context and making a single LLM call has no branch, loop, or retry edge for a `StateGraph` to model. |
| LLM access | Single `BaseLLMProvider` interface, every provider behind it | Two parallel client implementations | One interface any caller uses, provider swappable from config, never two generations of client code sitting next to each other. **Built and in use** (§3): Groq, ModelScope, OpenAI, Gemini, and Claude are all real providers behind it, used for resume parsing, outreach drafting and, on the legacy research path only, company-dossier synthesis. Extraction for sourcing-backed research runs in `inroad-sourcing`'s own LLM layer, not here. Which provider should run the reasoning-heavy nodes (research synthesis, outreach drafting) has not been evaluated on output quality; all five go behind the same interface either way, so this is a provider-implementation question, not an architectural one. |
| Retries | tenacity, on classified errors only | Retry everything | Exponential backoff on connection failures, timeouts, 429s and 5xx. Authentication failures, malformed requests, and truncated responses are not retried — the same request produces the same result. **Built.** |
| Background jobs / scheduling | arq + Redis | Celery | The whole app is asyncio-native; Celery's sync/thread execution model with async bolted on is a real source of deadlocks bridging async Olostep/LLM clients into it. arq is asyncio-native by design and handles cron-style scheduling natively. **Built, and carrying both the company-match and company-research work** (§3, Company matching; Company research): `arq` and Redis, with `app/jobs/worker.py` registering `match_companies` and `complete_company_research`. The worker's `job_timeout` is computed to cover the discovery wait, the sourcing research wait, people/signals collection and the save, since arq's 300 s default is shorter than one research wait and a killed job would leave the stream with no terminal event. `POST /api/companies/research/stream` enqueues `complete_company_research` and streams its progress log; the older `POST /api/companies/research` still exists and runs inline (§3). `inroad-sourcing` has its own arq worker (research, discovery, people, signals, plus recovery crons). Outreach drafting still runs inline in a service call (§3, Outreach drafting) and remains a knowingly taken exception. There is still no scheduled/automatic scan: a match run is triggered by the user pressing Job Run, not by cron. The worker itself is not containerized or deployed anywhere yet — it runs manually (`arq app.jobs.worker.WorkerSettings`) alongside the API in local dev; see §5, Deployment target specifics. |
| Web data | Olostep | Building and maintaining scrapers directly | Single vendor for search, generic scraping, and LinkedIn profile and company parsing, avoiding in-house LinkedIn anti-bot handling. **Built and live**, confirmed against the real API, not built from guessed docs. **Now called from `inroad-sourcing`**: site-restricted gap-fill during research (at most 4 calls a run, `OLOSTEP_COLLECTION_ENABLED`) and discovery search (at most 8 calls a run, `COMPANY_DISCOVERY_ENABLED`), both off by default and cached in Redis. The API's own Olostep calls (hiring probes, LinkedIn, people search, match search) run only on the legacy paths. |
| Resume parsing | pdfplumber + python-docx, in process | Apache Tika | PDF and DOCX cover the overwhelming majority of resumes; Tika is a full JVM container for format diversity this product doesn't need yet. **Built.** |
| Email sending | Gmail API via OAuth, `gmail.send` scope | SMTP with Gmail app passwords | App passwords are a credential Google has been steadily restricting and Workspace admins frequently disable outright, failing silently when it breaks. OAuth with a scoped, revocable permission is the supported path. **Both Gmail paths below are built.** The dedicated sender handles auth email; a user's own connection handles outreach, writing a draft into their Drafts folder or sending it outright from their own mailbox (§3, Gmail connection, drafts, and sending). The scope is `gmail.compose`, which covers both — `gmail.send` cannot create a draft at all, so the narrower-sounding scope would have ruled out the drafting half. `gmail.metadata` is asked for too, to notice replies from headers only. |
| Transactional auth email | Gmail API, dedicated sender account | Nodemailer/SMTP with an app password, a third-party provider (Resend, Postmark) | Confirmation and reset mail has no signed-in user to send as, so it goes out from a dedicated account authorized once offline for `gmail.send` against the same Google OAuth client. **Built.** |
| Payments | Stripe | — | **Decided, not built.** No Stripe dependency, route, or webhook exists. There is no billing surface of any kind yet — nothing to gate, since there's no paid tier defined. |
| Logging | Structured JSON, everywhere | structlog | One logging discipline across the whole app. **Built**, but not with the library this row once named: `structlog` is not a dependency; `app/core/logging.py` is a small hand-rolled `JsonFormatter` over stdlib `logging` plus a request-logging middleware, satisfying the same goal (one JSON object per log line) without the extra dependency. |
| Packaging | Docker Compose | — | **Postgres and Redis today.** `docker-compose.yml` defines `postgres` and `redis`; Redis landed with the arq worker that needs it. There is still no `backend` or `frontend` service — both are run directly (`uvicorn`, `npm run dev`) for local dev, and the arq worker alongside them. Add the other services as the features that need them land, not ahead of them. |
| Tests | pytest + pytest-asyncio, `httpx.MockTransport` | Manual live-API scripts | Real service code exercised against a fake socket, not the real network, and not scripts run only by hand. **Built** — 434 tests as of this writing, `ruff` and `eslint` enforced alongside them in pre-commit and CI (see `CONTRIBUTING.md`). |

### Deliberately not used, and not to be added ahead of the feature that needs it

LangChain, LangSmith, or any dependency not actually imported by working code.
A second LLM client pattern next to `BaseLLMProvider`. Celery. A vector
database separate from pgvector. A tracing stack beyond structured logging.
Multi-mailbox email infrastructure beyond what Gmail OAuth already covers.

---

## 3. Architecture, by feature

### Auth

Native JWT (HS256) access tokens plus opaque refresh tokens, backed by
`users`, `refresh_tokens`, and `auth_tokens` (one table with a `purpose`
column, shared by email verification and password reset — both flows are
"hash it, check it once, burn it").

- **Refresh tokens are opaque random strings, not JWTs.** The
  `refresh_tokens` table is already the source of truth for validity, which
  is what makes logout able to revoke one; a signature adds nothing on top
  of that, and an opaque token can't be introspected or replayed once its
  row is revoked. They're hashed with SHA-256, not bcrypt — they're already
  high-entropy random strings, not human-chosen passwords, so a slow salted
  KDF buys nothing. Passwords stay on bcrypt.
- **Signup creates an unverified account and emails a confirmation link**
  rather than returning a session immediately. Login refuses an unconfirmed
  address with `email_not_verified` (403); confirming signs the user in
  directly, since they just proved they own the inbox.
- **Password reset** uses the same `auth_tokens` table, purpose
  `password_reset`. Verification links last 24 hours, reset links 1 hour.
  Issuing a new link burns the outstanding ones. A reset revokes every
  existing refresh token, so a session an attacker already holds dies with
  the password change. `forgot-password` and `resend-verification` answer
  identically for registered and unknown addresses — the response is not
  the enumeration surface, the email is.
- **Google sign-in** is authorization-code flow, entirely on the backend,
  since the code-for-token exchange needs the client secret, which can't go
  to a browser. Accounts link by email rather than duplicating — someone who
  signed up with a password and later uses Google is the same person, and
  Google has already verified the address. An *unverified* Google email is
  rejected outright, since trusting it would let a Google account claim an
  Inroad account it doesn't own. `users.hashed_password` is nullable for
  Google-only accounts, rather than carrying a placeholder hash nobody can
  use. OAuth state is a short signed JWT, not a server-side session — it
  only has to prove the callback answers a request this backend started.
  The session comes back to the frontend in the URL fragment, not the query
  string, since a fragment is never sent to a server and stays out of access
  logs and `Referer` headers; `/auth/callback` is a client page for exactly
  this reason, and clears the fragment on arrival.
- Routes are unversioned: `/api/auth/{signup, login, refresh, logout,
  verify-email, resend-verification, forgot-password, reset-password,
  google/start, google/callback, me}`. The `/api/v2` prefix used while
  Supabase and native auth ran side by side has been dropped — Supabase is
  fully removed from both apps.
- **Auth tests run against a real Postgres test database**, not
  `httpx.MockTransport`. This stack talks to Postgres directly through
  SQLAlchemy rather than through an HTTP boundary, so there's nothing for a
  fake socket to sit under. Each test runs inside a transaction that's
  rolled back afterward. Routes that write to Postgres in general are tested
  over HTTP directly rather than through `TestClient`, for the same reason.

### Profile and resume parsing

`profiles` holds the person: name, phone, location, links
(`linkedin_url`/`github_url`/`portfolio_url`/`x_url`), `work_preference_option`
(enum), target roles, and the parsed resume as `resume_parsed_json` (JSONB —
skills, work history, education, summary, projects, certificates, languages). `GET`/`PUT
/api/profile`; `PUT` replaces the required top-level profile values. Resume
fields are merged selectively into `resume_parsed_json`: omitted fields are
preserved and explicitly supplied fields replace their matching sections.
`toUpsert()` in `lib/profile.ts` carries the current complete profile snapshot
for forms that edit all sections together.

- **The resume file is never written to storage.** `POST /api/resume/parse`
  extracts text in process (`pdfplumber` for PDF, `python-docx` for DOCX,
  reading table cells as well as paragraphs, since many resume templates lay
  the whole document out in a table), hands the text to
  `BaseLLMProvider.generate_structured` against `ResumeParseResult`, and
  returns the validated result. **It does not save anything.** The user
  reviews and edits the parse in onboarding, and whatever they confirm is
  saved through the same `PUT /api/profile` every other profile edit uses —
  one write path for profile data, not two.
- **Parsing always runs on the platform key, on Gemini**
  (`RESUME_PARSE_LLM_PROVIDER`, default `gemini`, independent of
  `LLM_PROVIDER`), because it gave the best parses. It is never routed to a
  user's own key (see "User-supplied keys" below): the parse is the first
  thing a new user sees, so its quality stays ours to control. `GEMINI_API_KEY`
  must be set wherever the API runs; without it every upload fails and
  onboarding falls back to its skip path. There is no automatic fallback to
  another provider (§5).
- The profile page can parse a replacement resume into the editable form or
  clear the imported summary, skills, work history, education, projects,
  certificates, and languages. Both actions remain unsaved until the same
  profile `PUT`, so replacing or clearing a resume does not create a second
  persistence path.
- **Omitted and empty list fields mean different things** for `skills`,
  `work_history`, `education`, `projects`, `certificates`, and `languages`.
  An omitted field leaves the saved data untouched, so saving a form that does
  not carry that section cannot erase it. An explicitly supplied `[]` clears
  that list. `summary` follows its string contract separately: omit it to
  preserve the saved summary and send `null` or `""` to clear it.
- **Dates are strings, not a `date` type**, since resumes write "Mar 2021,"
  "2021," "present" — parsing that into a real date loses information for no
  current benefit. **`email` is `str`, not `EmailStr`**, so a typo in the
  source document doesn't fail the whole extraction and burn every provider
  retry on something no retry can fix.
- Education entries carry start and end dates. Project entries distinguish a
  repository/source URL from a live product URL and optionally name the
  company the project was built for; an absent company means a personal
  project.
- **A failed parse never blocks onboarding.** The upload screen's Continue
  releases on either a successful or a failed parse, and a skip link only
  appears once a parse has actually failed — skipping is a recovery path,
  not a way to breeze past the step. A field the parse omitted just comes
  back as an empty string, which is what an unanswered field already looks
  like.
- The signed-in account email is authoritative over anything a resume states
  (a resume may be years old); name-splitting a full name into first/last
  takes the last word as the surname, which is wrong for some naming
  conventions, so the name screen keeps both fields editable rather than
  treating the split as settled.
- **Career-arc parsing does not exist yet** — only resume parsing is built.
  Its onboarding step still shows a parsing-unavailable notice.
- Two pages, two jobs, no overlap: Profile is the person (everything above);
  Settings is the account and its preferences. Email is shown read-only on
  both — it's the sign-in identifier, and making it freely editable without
  a re-verification flow (not built) would let someone change their login
  address with no confirmation step anywhere in the loop. `hooks/useProfile`
  is the one fetch both pages (and the sidebar's account row) load through.
  Settings' first actual preference is the outreach follow-up cadence (§3,
  Outreach drafting), backed by its own `user_settings` table and
  `hooks/useSettings` rather than anything on `profiles`.

### The LLM provider layer

`app/core/llm/` holds one interface, `BaseLLMProvider`, with a single
method: `generate_structured(prompt, schema) -> schema instance`. It is
generic over a Pydantic model, so the return type is whatever schema the
caller passes in. There is no streaming, no multi-turn conversation, and no
tool calls. Nothing in this codebase needs them yet, and they get added
when a real caller actually needs them, not guessed at in advance. Five
concrete providers exist today, `GroqProvider`, `ModelScopeProvider`,
`OpenAIProvider`, `GeminiProvider`, and `ClaudeProvider`, selected by
`LLM_PROVIDER`.

Groq, ModelScope, and OpenAI share one file, `ChatCompletionProvider`
(`app/core/llm/chat_completion_provider.py`): the retry loop, the
truncation guard, the retry-after-aware wait, schema validation, and error
mapping are all written once there instead of copied three times, since
all three speak the same shape underneath, an answer with a finish reason
and a message, and the same family of exception classes (`RateLimitError`,
`AuthenticationError`, `APITimeoutError`, and so on) under a different
module name each time. Each of the three provider files only holds what's
actually unique to it: how to build its client, and its own SDK's
exception classes. `GeminiProvider` and `ClaudeProvider` are both
deliberately self-contained instead, not built on `ChatCompletionProvider`,
for two different reasons. Gemini's answers come back as `candidates`, not
`choices`, its finish reason is a fixed set of named values instead of
plain text (the truncation one is `MAX_TOKENS`, not `"length"`), and every
one of its failures raises the same one exception class with an HTTP
status code attached, rather than a distinct class per kind of failure, so
neither its response handling nor its error handling matches. Claude's SDK
is built by the same generator OpenAI's and Groq's are (Stainless), so its
errors are the exact same shape and it retries on its own by default too,
same as those three, only its response handling is different: no
`choices`, an answer is a list of content blocks, the stop reason lives on
the message directly, and the system prompt is its own top-level parameter
rather than a message in the list. Sharing the error handling but not the
response handling isn't a shape `ChatCompletionProvider` was built to
express, and only one provider needs that particular split so far, not the
three repeats this codebase's own standards ask for before generalizing
something, so both stay their own files rather than growing that class's
hooks for one or two users. Both still follow the same ideas either way,
retry-after-aware waiting, refusing a truncated answer, mapping onto the
same five error types, just written in each SDK's own real terms.

- **`json_object`-equivalent mode, not a stricter schema-enforced mode, on
  the four providers that have that choice to make.** Strict mode requires
  every schema property to be emitted, and this project's extraction
  schemas are deliberately optional-field heavy (a resume that lists no
  publications should produce an absent field, not a fabricated one).
  Measured on a real two-page resume against ModelScope, strict mode didn't
  fail outright, it silently returned far less: skills dropped from 48 to
  0, education and projects from 1 to 0, using a third of the output
  tokens. `json_object` plus the schema described in the prompt gets the
  full extraction; Pydantic validation is what actually enforces the
  shape, not the response mode. `OpenAIProvider` and `GeminiProvider` both
  follow the same choice for consistency, even though each has its own
  separate, first-party structured-output mode that has not been measured
  against these schemas yet (OpenAI's strict `json_schema` mode, Gemini's
  `response_schema`). `ClaudeProvider` isn't part of that choice at all,
  Claude's API has no loose JSON-mode flag to set in the first place, only
  its own strict `output_config` schema mode or plain prompting, so it
  relies on the prompt asking for JSON and Pydantic validation catching it
  if the model doesn't comply, the same safety net every provider already
  has, just without a mode flag backing it up. Whether OpenAI's, Gemini's,
  or Claude's own structured-output mode is actually safe to switch to is a
  real open question (§5), not an assumption that any of them would fail
  the same way ModelScope's did.
- **Not every provider retries on its own, and that matters.** The
  OpenAI-family SDKs (used by ModelScope, OpenAI, and Claude, and Groq's
  own SDK follows the same pattern) retry a failed call internally by
  default, invisibly to the tenacity retry each provider already wraps
  calls in, so a single retried call was silently becoming several real
  requests. Fixed by disabling the SDK's own retries (`max_retries=0`) on
  all four, so tenacity is the only retry layer. Gemini's SDK does the
  opposite, it never retries unless explicitly configured to, so there was
  nothing to turn off there, `GeminiProvider` simply never sets
  `retry_options`.
- **Gemini's automatic function calling had to be turned off explicitly.**
  This provider never passes tools, so there's nothing to auto-call, but
  the SDK enables automatic function calling by default regardless and
  logs about it on every single request. Off, explicitly
  (`automatic_function_calling=AutomaticFunctionCallingConfig(disable=True)`),
  rather than relying on the accident that it has nothing to do.
- **Truncation is treated as a distinct failure, not a successful parse of a
  short document.** Every optional-field schema will validate happily
  against a response that stopped mid-object, so `finish_reason` is checked
  before the JSON is even parsed, and a response that hit its output limit
  is rejected outright rather than returned as a partial success.
  `max_tokens` is set explicitly on every completion (`LLM_MAX_OUTPUT_TOKENS`,
  default 8192) rather than left to a provider default. Truncation is never
  retried. The limit is already explicit, so resending the identical
  request just spends the same tokens to hit the same ceiling.
- **The retry line is drawn on error class, not on whether the call
  worked.** Connection failures, timeouts, 429s, and 5xx are retried;
  authentication failures, malformed requests, and truncation are not. A
  bad *sample* (unparseable output, a response missing a required field) is
  still retried, since the next sample may simply be fine. The wait between
  retries prefers the real number over a guess: a 429 usually says exactly
  how long to wait (the Retry-After header), and that's used directly
  instead of tenacity's fixed doubling pattern, capped at 8 seconds either
  way since this call is blocking a live request. Every other kind of
  failure falls back to the doubling pattern, since there's no such number
  to read for those.
- An error taxonomy (`LLMAuthenticationError`, `LLMRateLimitError`,
  `LLMTimeoutError`, `LLMIncompleteResponseError`, `LLMInvalidResponseError`,
  all subclasses of `LLMError`) means callers that already handle `LLMError`
  are unaffected by a new, more specific error being added. Every new
  provider maps its own SDK's exceptions onto this same taxonomy instead of
  letting a provider-specific exception reach a caller.
- **ModelScope runs with reasoning off** (`enable_thinking: false`).
  Extraction is copy-and-normalize; there is nothing to reason about, and a
  measured comparison on the same resume showed identical output either
  way: 349 output tokens and 8.1s with thinking off, versus 1,985 tokens
  and 35.2s with it on. The bigger issue than cost is that reasoning shares
  the `max_tokens` budget with the actual JSON, so a long resume with
  thinking on can spend the whole budget "thinking" and truncate
  mid-object, which is exactly the truncation failure mode above. This
  setting is ModelScope/Qwen-specific; `OpenAIProvider` has no equivalent
  toggle, since its default model is not a reasoning model. Gemini's default
  model (`gemini-2.5-flash`) does have a thinking toggle of its own
  (`thinking_config.thinking_budget`), same risk in principle, but it is
  left untouched for now rather than assumed safe to disable: not every
  Gemini model supports turning it off (Pro doesn't), so this needs
  checking per model before copying ModelScope's answer, not guessed at.
- **ModelScope's free tier is a real, hard ceiling.** 2,000 requests per
  day per account, 500 or fewer per day per model, no published RPM/TPM, no
  per-token pricing. This is the thing most likely to force a provider
  re-evaluation before anything else does.
- Every call logs provider, model, schema, `finish_reason`, latency, and
  token counts to `app.llm.usage`, never prompt content or resume text.
- **User-supplied keys (bring your own key), for outreach drafts only.**
  A user can store their own OpenAI, Gemini, Groq or ModelScope key and
  point a feature at it. Claude isn't offered (no per-user path yet).
  - Storage reuses `connections` (one row per user and provider,
    Fernet-encrypted, write-only; see Enrichment connectors).
    `llm_assignments` holds one row per `(user_id, purpose)` naming the
    provider and model. `purpose` is CHECK-constrained to `outreach_draft`
    today; adding one is a code change plus a migration.
  - `services/llm_resolver.require_llm_provider(purpose)` is the FastAPI
    dependency the outreach route uses. No assignment, or an assignment
    whose key was deleted: the platform default. An assigned, connected key:
    a provider built for that request only (`build_llm_provider`), never
    cached, closed when the request ends, so a user secret never outlives
    the request it came in on.
  - **Fails closed, never onto our key.** A 401/403 from the provider marks
    the connection `invalid` and raises `llm_user_key_rejected` (400); every
    later call keeps failing that way until the user updates the key or
    switches the feature back to the platform default. A user-key 429 is
    `llm_user_key_rate_limited` (429, key left connected); a refused request
    (usually a model that key can't reach) is `llm_user_request_rejected`
    (400, names the model). The user opted into their own bill and quota,
    so quietly charging ours would be the wrong surprise.
  - The model is free text, not an allowlist, and optional: omitted means
    the model the platform runs on that provider (`default_model_for`), so
    a user doesn't have to know model ids.
- **Parsing runs synchronously inside the request, deliberately, for now.**
  Moving it onto arq becomes worth doing once any of: p95 latency
  consistently exceeds about 20 to 30 seconds, re-parsing from the Profile
  page is introduced, or arq/Redis are already running for research anyway
  (§2).

### Company research and the dossier

Research is triggered by a user submitting a domain on the Research page, or
by a match run researching its top candidates (§3, Company matching). By
default (`INROAD_RESEARCH_BACKEND=sourcing`, `INROAD_RESEARCH_ORCHESTRATION=job`)
the public research happens in `inroad-sourcing` and the API only submits,
waits, maps and saves. Sequence diagram:
`docs/architecture/system-architecture.md` §8.

- **The request.** The browser opens
  `POST /api/companies/research/stream?domain=…[&refresh=true]`. The router
  enqueues the arq job `complete_company_research`
  (`services/research_jobs.py`) with job id
  `research:{user}:{domain}:{request_id}`, then streams a replay of that job's
  progress log. The response carries `X-Inroad-Research-Resumable: 1`. No
  research runs inside the request.
- **Resumable progress.** The job appends every progress event to a per-user
  Redis list (`inroad:research:events:{user}:{domain}:{request_id}`, 2 h TTL)
  and keeps the latest state in `inroad:research:state:{user}:{domain}`
  (queued, running, complete, failed, the sourcing run id, the company id).
  The stream replays the list from the start, so a dropped connection or an
  API restart only means re-opening the stream; it re-attaches to the same
  job instead of starting another. `GET /api/companies/research/status?domain=`
  reads the state hash from any API process. A stream whose job has gone
  (result expired, nothing logged) gives up after 30 s with an error event.
- **The sourcing run.** The worker calls `POST /v1/company-research` with
  `request_id=company-research:{domain}:{YYYYMMDDHH}` and
  `max_age_seconds=INROAD_RESEARCH_MAX_AGE_SECONDS` (86400). Sourcing answers
  with a recent completed or in-flight run for the domain (`reused: true`)
  or creates one, so the same domain asked by many users in the window costs
  one run. A forced refresh uses a 10-minute request id and
  `max_age_seconds=0` (an in-flight run is still reused). The sourcing worker
  does website discovery, a controlled crawl of the official host, a
  budgeted Olostep gap-fill, LLM extraction where every fact must carry a
  quote verified against the page, and (when `JOB_INGESTION_ENABLED`) ATS
  board ingestion, then completes in one fenced transaction.
- **Dossier v2 mapping.** The worker polls the run, reads
  `GET /v1/company-research/{id}/dossier` (schema version 2; only on a 404
  does it fall back to the facts-only `/results`), and maps it onto the
  `CompanyDossier` the product already stores
  (`services/sourcing_research.py::dossier_from_v2`). Narrative fields only
  restate an evidenced fact (`company_description` becomes `what_it_does`,
  and so on); nothing is synthesized and a category with nothing found
  stays empty, with its per-category `coverage` saying why. `why_reach_out_now`
  stays empty on this path, except for a current Hacker News hiring post
  (build log, 2026-10-26). Hiring openings keep each posting's
  `availability`; when openings are truncated, the board's `open_postings`
  count is used as `open_roles`. `is_hiring` is unknown (null), never
  false, when there is no current listing and no hiring statement.
- **People and news.** After the research run, the worker starts sourcing
  people and signals runs in parallel. Either one failing, or being turned
  off, never fails the dossier; it is recorded and the research stands.
- **The user's overlay and the save.** The worker resolves the caller's own
  Apollo/Hunter credentials, applies the enrichment overlay to the people
  (`apply_caller_enrichment`, never sent to or cached in sourcing), and saves
  through `companies.save_research_result`, the same transaction as before
  (§3, Companies and the pipeline stage). Then it appends `complete` with
  the company id.
- **Progress events.** Phases (`verified`, `gathering`, `creating_brief`,
  `saving`), then one `source` event per source (`homepage`, `hiring`,
  `news`, `people`) with status `done`, `failed` or `not_collected`.
  `not_collected` is not a failure: nothing was there to read, or the
  collector is off. A sourcing 503 whose code says a collector is turned off
  maps to `not_collected` and is not retried.
- **Service auth.** `SourcingClient` (`services/sourcing_client.py`) signs
  every call with a short-lived Ed25519 service token
  (`core/service_tokens.py`, audience `inroad-sourcing`, one scope per call,
  2 minutes, `jti`), retries 429/5xx with backoff, never follows redirects,
  and never logs tokens. Sourcing trusts only keys listed in
  `SERVICE_AUTH_TRUSTED_ISSUERS`; with none configured every authenticated
  route answers 503. Runs belong to the calling service; another caller's
  run is a 404.
- **`POST /api/companies/research`** (no stream) still exists and runs the
  same sourcing research inline in the request, then saves. The web uses the
  stream; this route is not on the main path.
- **No fallback.** There is no automatic fallback between backends. With
  `INROAD_RESEARCH_BACKEND=legacy`, the old in-API path below runs instead,
  and its stream is never resumable (re-opening it would start a second,
  possibly billable, run). Legacy code stays until a separately approved
  cutover.

#### Legacy in-API research (behind `INROAD_RESEARCH_BACKEND=legacy`)

Everything from here to the end of this section describes the old path. It
is still in the code and still tested, but it is not the default. It runs in
two stages inside `services/research.py`, using a plain `asyncio.TaskGroup`,
not a graph:

- **Stage 1, concurrent.** Homepage (extended to also capture body text and
  any linked LinkedIn URL), recent news, and hiring status (ATS APIs plus
  Olostep-backed presence checks against Indeed and LinkedIn Jobs) all fetch
  together, each under its own timeout. News itself fans out to four sources
  internally: Google News RSS (query scoped with `when:1y` and quoted
  domain/name to cut homonym and stale-article noise), a second Google query
  restricted to a curated regional outlet allowlist via `site:` (Zawya/
  Wamda/Magnitt for GCC ccTLDs, TechCrunch/VentureBeat otherwise — Google
  News' `en-US` edition under-covers non-US markets, and this forces in
  outlets that actually cover them rather than hoping a generic search ranks
  them), GDELT's free global news index (no key, broad international
  coverage), and Hacker News via Algolia's free search API, since a small or
  recently-launched company is far more likely to show up in HN discussion
  than in press coverage. Every source but the primary Google query is
  best-effort — a failure there just means zero items from that source,
  never a failed news fetch — and results from all four are deduplicated by
  title and sorted newest-first before the display cap is applied, so a
  story picked up by more than one source doesn't crowd out other real
  coverage. LinkedIn's own company page can't
  join this group — it needs the URL the homepage step discovers — so it
  runs as a second step immediately after, skipped entirely (not an error)
  when no LinkedIn link was found. A non-English homepage is detected by a
  script-range check (Arabic, Hebrew, Devanagari, CJK, Hangul, Cyrillic
  against title/description, no LLM call) and translated with one
  `generate_structured` call before synthesis — the common English-site case
  pays zero extra latency. One source failing doesn't fail the run: each
  tool's exception is caught individually and recorded in an `errors` map,
  so a partial dossier still saves with `partial: true`.
- **Stage 2, sequential**, since it needs Stage 1's output as input: one
  `BaseLLMProvider.generate_structured()` call in `services/synthesis.py`
  writes the narrative dossier — what the company does, the problem it
  solves, an introduction, tech stack, hiring, recent news, company size,
  funding, `biggest_challenge` (only stated when hiring pace, funding
  language, or a pivot actually supports one, never a generic guess), and
  `why_reach_out_now` (the concrete outreach hook the whole product depends
  on). Tech stack is read from job posting requirements — the ATS sources
  (Greenhouse, Lever, Ashby) capture each sampled posting's description
  text alongside its title, HTML-stripped and capped, and the prompt is
  told to combine what's named across every posting given, since one
  posting only covers one team's stack. This replaced an earlier
  brand-fingerprint scan of the homepage's raw page source (script `src`,
  known vendor markers): that approach could only ever see client-facing
  marketing/analytics tooling (HubSpot, Segment, Intercom), never the
  product's actual backend stack, and conflated the two. Job postings are
  the company stating its real stack in its own words, aggregated across
  functions rather than one team's slice of it. Homepage/LinkedIn text is
  still used as a fallback when no job postings are available. A synthesis
  failure is a partial dossier too, not a failed request — recorded in
  `errors["profile"]`, everything else untouched.
- **Timeouts are two-tiered.** `SERVICE_TIMEOUT` (5s) covers plain-HTTP
  tools; `OLOSTEP_TIMEOUT_SECONDS` (15s) covers Olostep-backed calls, since
  it's a remote rendering service, not a raw socket; `CAREERS_ROLES_TIMEOUT_SECONDS`
  (25s) is its own budget for careers-page role extraction specifically,
  since that's a scrape *and then* an LLM extraction call sharing the same
  window as LinkedIn/hiring's single-hop probes; `TOTAL_TIMEOUT` (20s)
  backstops the **Stage 1 fan-out** (homepage, news, hiring), not the whole
  request. Translation, LinkedIn, people-finding and synthesis all run after
  that block under their own budgets, which is why an observed end-to-end
  run exceeds 20 seconds without anything having timed out.
- **On the legacy backend the research runs in the API process.** The
  stream route starts it as a background task in the API process (it keeps
  running and saving if the browser disconnects, but dies with the process),
  and `POST /api/companies/research` runs it inline in the request. A
  2026-09-26 change that moved it to an arq job (`app/jobs/research_company.py`,
  polled through `GET /api/companies/research/{run_id}`) is not in the
  current code; durable research is now the sourcing-backed
  `complete_company_research` job described above.
- **A cached dossier is reused at the source level, not all-or-nothing.**
  Re-running research on the same domain checks the cached `errors` map per
  source (`homepage`, `news`, `hiring`) before the fetch stage even builds:
  whatever already succeeded is seeded straight into the result and not
  re-attempted, only what's missing or previously failed goes out for a live
  fetch. `homepage`/`news` fetches carry a small tenacity retry (2 attempts)
  scoped to transient connection errors only (`ConnectError`,
  `ConnectTimeout`, `ReadTimeout`, `RemoteProtocolError`) — never on HTTP
  status errors, since a real 4xx/5xx from the site won't change half a
  second later.
- **On the frontend, an in-flight research run is tracked above the
  router** (both backends), not in page-local state — `lib/research-runs.tsx`'s
  `ResearchRunsProvider` is mounted once in `DashboardShell`, so navigating
  away from the Research page mid-run doesn't lose track of a request that's
  still working (and still saving) 30+ seconds later. `DashboardHeader`
  shows a small "Researching…" pill from any page while something is
  pending. It shows per-source progress (`done`, `failed`, `not_collected`)
  and re-opens the stream after a dropped connection only when the API sent
  `X-Inroad-Research-Resumable: 1`.
- **`CompanyDetail` is read straight from the ORM row, not round-tripped
  through a dict rebuild** — validating a model from `some_model.model_dump()`
  loses any field that only reads via a `validation_alias`, which is exactly
  the shape `profile_json`/`profile` takes here.

### Hiring sources and apply-link verification

**Current path (sourcing).** Hiring comes from the sourcing dossier: hiring
statements extracted from the company's own pages, careers pages, and the
ATS boards (Greenhouse, Lever, Ashby) the company's own home or careers page
links to. When `JOB_INGESTION_ENABLED` is on (off by default), sourcing reads
those boards' public APIs into `job_postings`; the dossier returns their
openings, each with an `availability` of `listed_in_latest_complete_scan`,
`listed_in_latest_scan` or `not_seen_in_latest_scan`. Closed postings are
history and are never returned. The API keeps `availability` on each
`RolePosting`, and the report marks stale ones. Known gaps (talent-pool
postings counted as open roles, boards on a redirected host or loaded from
JS not found): `docs/architecture/sourcing-migration.md` §13.

**Legacy path (`INROAD_RESEARCH_BACKEND=legacy`).** The rest of this section.
`services/sources/` holds one module per platform (Greenhouse, Lever, Ashby,
plus a careers-page scraper that uses an LLM to extract role titles from
scraped markdown), each implementing a common shape.
`services/hiring.py` orchestrates them without knowing any platform by name;
`sources/registry.py` is the single list — adding a platform is a module
plus one line there, never a platform check inline in the orchestrator.

- **Sources are tiered** (`SourceTier`: `ats`, `careers_page`, `aggregator`)
  because the tier is what makes cost predictable rather than accidental.
  `ats` is free public JSON and a listing there is a requisition someone is
  paying to keep open; `careers_page` needs a render and an LLM call;
  `aggregator` is billed per call and is where fake listings tend to
  collect, so it's for corroboration only, not a primary source. Glassdoor's
  probe was removed entirely — it could confirm reviews existed, not
  whether a company is hiring, and cost an Olostep call per research for a
  value nothing downstream read.
- **Apply-link verification** fetches a sampled URL and checks whether the
  role's own title appears in the served HTML — never the status code,
  since some platforms (Ashby, notably) serve a "not found" page as an HTTP
  200 that only renders the error client-side. One posting is sampled per
  board and the verdict covers the rest, which is what keeps verifying a
  116-role board down to one request. Verdicts are tri-state
  (`ApplyUrlState`: `board`, `verified`, `fallback`, `unverified`) and fail
  toward "not sure" — a transport failure or a bot block reads as
  `unverified`, never as a dead link, since marking a genuinely live board
  dead would take a working link away from every posting on it.
- **Fields resolve individually across sources, winner-take-all is gone.**
  An ATS is authoritative for the role list; the company's own careers page
  — when it's actually been fetched and returned 200 — is kept as the apply
  target even when an ATS also answered, since those are two different
  claims, not competing answers to one question. `careers_url` and
  `company_careers_url` are both preserved for this reason.
  Postings are not merged across sources: two ATS ids for the same role are
  different strings, and location strings don't normalize cleanly enough to
  match on (`Remote (EMEA)` vs. `Remote - Europe`). One source supplies the
  role list; the others corroborate that hiring is real.
  A `careers-page` posting carries no per-role URL — the extraction only
  ever sees a line of scraped text — so it falls back to the company's own
  `careers_url` as its apply target, computed once at save time rather than
  re-derived per viewer.
- **Freshness is read from `first_published`/`createdAt`/`publishedAt`,
  never a platform's `updated_at`.** `updated_at` bumps on any edit, which
  makes an old, frequently-tweaked listing look freshly posted regardless of
  actual age.
- The full role payload each API already returns (location, department,
  employment type, publish date, the platform's own posting id) is kept,
  not truncated to a handful of fields — `sample_roles` holds a bounded
  subset for display, the full set is what verification and any future
  per-role UI reads from.
- Roles a research run finds live only on the company they belong to, in
  `companies.sample_roles` and the richer `role_postings` payload — the same
  table, the same per-`user_id` authorization every other row gets. There is
  no separate, shared listing of roles anywhere in this product.

### People at a company

Every research run also looks for named people at the company — founders,
co-founders, executives, HR, recruiters, employees — with a title and a
public email or LinkedIn profile where a source actually published one next
to their name.

**Current path (sourcing).** Leaders named on the company's own team or
leadership pages come back in the dossier's `leadership` with evidence, and
the API worker runs a sourcing people run (`/v1/company-people`) next to the
research run. Sourcing reads people from the company's own pages only; no
private contact data enters shared research. The API maps them onto
`Person` rows and saves them into the same `people` table described below,
then applies the user's own Apollo/Hunter overlay. A company that asked not
to have its people listed, or a collector that is off, shows as not
collected rather than as "no people". LinkedIn people search is not
migrated; it exists only on the legacy path.

**Legacy path (`INROAD_RESEARCH_BACKEND=legacy`).** `services/people.py` runs
after the LinkedIn step, gated on a provider being given, in two tiers:

- **Tier 1, the company's own team/about/leadership page.** A plain-HTTP
  probe over a `TEAM_PATHS` list finds a candidate URL, then one Olostep
  `scrape()` plus one `generate_structured()` call extracts every named
  person on it — same scrape-then-LLM-extract shape as the careers-page
  role extraction. This is the only tier that can ever surface an email,
  since a team page is the only source here that plausibly prints one.
- **Tier 2, a LinkedIn-search fallback, only when Tier 1 comes up thin**
  (no team page found, or fewer than two people extracted). Reuses
  `olostep_client.search()` exactly as `hiring.py` already does for
  presence checks — two fixed queries built from `company_name(domain)`,
  results deduped and capped to four profile URLs, each scraped
  concurrently, then one combined `generate_structured()` call over all of
  them together rather than one call per profile. LinkedIn's own profile
  pages don't expose an email, so this tier only ever contributes
  name/title/role/LinkedIn URL. On a name collision the Tier 1 entry always
  wins, since it's the one that can carry an email.

  `company_name()` reduces a domain to a single word (`recall.it` →
  `"Recall"`), and a name-only LinkedIn search on a short/generic word can
  return someone at a completely different, same-named company — found in
  production (`recall.it`, an AI knowledge base, returned a person from an
  unrelated "Recall Labs"). The fix isn't a stricter query — LinkedIn's own
  index breadth means no query string reliably disambiguates a one-word
  name — it's giving the extraction LLM independent signal to check against:
  the already-scraped homepage's own title/description gets passed into the
  extraction prompt (`people.py`'s `_company_context()`), and the prompt
  explicitly instructs it to skip a profile whose employer doesn't match
  that description, even when the name/role look like a good match. Same
  reasoning as `news.py`'s domain-anchored query (§ Company research), just
  applied via LLM verification instead of query construction, since a
  search-engine query has no way to check semantic identity the way an LLM
  reading both descriptions can.

Found people persist in their own `people` table, not a JSON column on
`companies` — unlike `sample_roles`, a person has an independent lifecycle:
a pipeline stage (`found → contacted → replied → closed`) that changes over
its own action, not just on re-research. Re-running research upserts on
`(company_id, dedup_key)` — `dedup_key` is `sha1(company_id:name.lower())`
— so the same person found again updates their row instead of duplicating
it, and the upsert explicitly excludes `stage`/`contacted_at`, the same
"re-research must not reset pipeline state" rule `companies` already
follows. `companies.primary_contact_id` is a separate, explicit pointer to
who the user has picked as the outreach target for that company — a
person's own stage only tracks that individual's progress, it isn't what
makes them "the" contact. `PATCH /api/people/{id}/stage` and `PATCH
/api/companies/{id}/primary-contact` are the two write paths.

**The Contacts board (`/contacts`) is deliberately separate from the
Companies Pipeline board (`/companies/pipeline`)**, not a tab or a section
on it — a sidebar with "Pipeline" appearing twice, once for company stage
and once for person stage, tested as confusing even though the two routes
don't collide technically. `GET /api/people` (paginated, filterable by
`stage`) and `GET /api/people/{id}` back it: the list joins `people` against
`companies` for the domain each card shows, since people were previously
only reachable through a specific company's detail response, not on their
own. Clicking a card opens that person's own profile page
(`components/composed/dashboard/contact-profile/`), not the company report
— the company page is still where full dossier context lives, the person
page is where their own info and pipeline progress lives. The profile
page's **"Outreach" button is wired now** — it drafts, it does not send.
See Outreach drafting below for what that open decision came out to.

### Enrichment connectors (Apollo, Hunter)

`app/services/connectors/` holds every third-party connector. `connections`
is one table, one row per `(user_id, provider)`, deliberately
provider-generic: `provider` has no CHECK constraint, unlike `status`,
since the provider list is expected to grow and shipping a new one
shouldn't need a migration — validated at the Pydantic/router layer
instead (`ConnectionProvider`, a `Literal`). A row holds either a pasted
API key (`encrypted_api_key`) or OAuth tokens (`encrypted_access_token` /
`encrypted_refresh_token` / `token_expires_at`), never both — decided per
provider, in code, not enforced by a CHECK constraint (a real gap, not a
hypothetical one; noted for whoever picks this up next).

- **Apollo connects via real OAuth 2.0** (authorization code + refresh).
  Apollo turned out to support self-serve OAuth app registration in their
  own product (Settings → Integrations → API Keys → OAuth registration),
  not the partner-application-required model assumed going in.
  Its signed-JWT connect state now lives in `connectors/oauth.py`, shared
  with Gmail: the state carries which Inroad user started the connect,
  since a provider's callback is a plain browser GET with no Authorization
  header to read the caller from, and its `type` claim is checked against
  the provider so a state minted for one connector can't be spent on
  another's callback. One pair of routes
  (`/api/connections/{provider}/oauth/start` and `/callback`) serves every
  OAuth provider rather than a pair each; Apollo's own URLs are unchanged
  by that, since they already matched the generic shape. **Only useful if the
  connected account's Apollo plan includes API access to People
  Enrichment** — confirmed by testing against a real connected account:
  Apollo gates raw programmatic API calls (OAuth included) above its lower
  plan tiers, separate from its no-code Zapier/CRM integrations, and
  returns the identical generic `403 API_INACCESSIBLE` for both a missing
  OAuth scope and a plan gate, so the two causes can't be told apart from
  the response alone.
- **Hunter.io connects via a pasted API key**, no OAuth. Picked specifically
  because its free plan includes real API access (50 lookups/month, no
  card) — checked against Snov.io, Skrapp.io, RocketReach, Anymail Finder,
  and Clearbit first, all of which gate API access behind a paid plan the
  same way Apollo does, or have no viable free tier at all.
- **The waterfall** (`enrichment.py`) decides which connected provider
  actually gets used, for both the automatic pass every research run makes
  over people missing an email and the person profile's on-demand "Find
  contact info" button: try connected providers in a fixed priority order
  (Apollo first for richer data, Hunter as fallback), stop at the first
  real match. A provider erroring doesn't stop the waterfall — the next
  connected one still gets tried — but if every provider that was actually
  tried errors, that failure surfaces, with every provider's own failure
  reason kept rather than just the last one, since "Apollo needs a scope
  fix" and "Hunter was briefly unreachable" call for different next steps.
  Credential resolution degrades the same way per-provider — one
  connector's broken OAuth refresh must not block another connector's
  credential, or fail the caller. Credentials are resolved once by the
  caller (the `complete_company_research` job, or `routers/companies.py` on
  the inline and legacy routes) and passed down as a plain dict; research
  itself takes no db session. On the sourcing path the waterfall runs in the
  API as an overlay on sourcing's public people (`apply_caller_enrichment`):
  its results are per user and are never sent to or cached in sourcing.
- **The same table holds a user's own LLM keys** (`openai`, `gemini`,
  `groq`, `modelscope`), validated on save with each provider's free
  list-models call against a fixed URL, never a user-supplied one (SSRF).
  A 429 there is reported as "try again", not as a rejected key.
- **How stored keys are protected.** They can't be hashed: the plaintext has
  to be sent to the provider on every call. Instead: Fernet encryption at
  rest under `FERNET_KEY`, a secret independent of `JWT_SECRET`; no response
  model carries a key or token; a key is decrypted only for the request
  that uses it; the Gemini key goes in the `x-goog-api-key` header, never
  the `?key=` query string, because URLs end up in proxy and access logs;
  httpx/httpcore logging sits at WARNING so request URLs aren't logged; a
  422 response never echoes the submitted value (`input` is stripped
  globally, which also covers passwords); pasted keys are whitespace-
  stripped before validation.
- **An OAuth connect can return to onboarding.** `oauth/start` takes
  `return_to` (`integrations`, the default, or `onboarding`), a fixed
  literal carried inside the signed connect state, never a URL from the
  request. The callback maps it to `/integrations` or `/onboarding/connect`;
  a missing, forged or expired state lands on Integrations.
- **A matched email/LinkedIn URL is a deliberate, tagged exception** to the
  "never guessed or constructed" rule on `Person.email`/`linkedin_url` —
  `source` gets a `+<provider>` suffix (`linkedin-search+hunter`) so an
  enrichment-sourced value stays visibly distinct from one a source
  actually published next to the person's name.

### Outreach drafting

The contact profile page's "Outreach" button drafts an email and a
LinkedIn DM for that one person, and renders them as two editable sections
under the person card. What the button had been waiting on was the product
decision, not the code: it came out as **drafting, not sending, and both
channels at once** rather than a channel picker or a compose view.

**One LLM call produces both channels**, not one call each. They open on
the same hook and differ only in length and format, so drafting them
separately pays for the same assembled context twice and lets the two
versions drift into contradicting each other. `DraftedOutreach`
(`schemas/outreach.py`) is the single structured output: `email_subject`,
`email_body`, `linkedin_message`.

Personalization is entirely a function of what the prompt assembles, in
three sections:

- **The company**, from `companies.profile_json`. `why_reach_out_now` is
  the intended opening hook — it was synthesized for exactly this — with
  `biggest_challenge`, `tech_stack`, `funding` and the sampled open roles
  behind it.
- **The person**: name, title, role category, with the prompt told to
  pitch to who they are. A founder cares about the problem being solved, a
  recruiter about the role and the fit, an engineer about the work itself.
- **The sender**, from `profiles` plus `resume_parsed_json` — target roles,
  work preference, skills, and a capped slice of work history and
  projects. Capped deliberately: the model picks a worse connection when
  handed twenty details than when handed three, and a longer prompt buys
  nothing here.

A company with nothing researched beyond its domain is refused
(`company_context_missing`, 409), and so is an account with no profile yet
(`profile_not_found`, 404). A draft written from no company facts is
exactly the generic outreach this product exists to replace, so producing
one is the wrong failure to have. Same reasoning as synthesis's emptiness
guard: structured output that parsed is not the same as output worth
showing, so a blank field from the model raises rather than persisting.

`outreach_drafts` holds one row per `(person_id, channel)`, unique
constrained. Re-drafting upserts onto that pair and overwrites a saved
edit — asking for a new draft is asking for the old one to go. There is no
version history, because nothing yet asks to read a superseded draft.
Editing is a `PATCH` per channel. `subject` is null on every LinkedIn row,
since a DM has no subject line.

**This runs inline in the request, which contradicts CLAUDE.md's rule that
outreach drafting never runs inline in an HTTP request.** It is a knowing
exception, taken so the button could ship before arq and Redis exist, and
recorded here rather than left to be discovered. It is one LLM call, not
the research fan-out, so the cost is a single provider round trip. The
follow-up is the same arq move company research needs (§4), and
`services/outreach.py::draft_outreach` is already the shape a job would
call.

**Follow-up cadence.** `outreach_drafts` holds one row per `(person_id,
channel, sequence_index)`: `sequence_index` 0 is the initial message drafted
above, 1..N are follow-ups. A new `user_settings` table (one row per user,
created lazily on first write, `standard` is the default read back before a
row exists) holds `follow_up_cadence`, one of three tiers:

| Tier | Follow-ups | Total messages per channel |
|---|---|---|
| `light` | 3 | 4 |
| `standard` | 5 | 6 |
| `aggressive` | 6 | 7 |

`FOLLOW_UP_COUNTS` in `schemas/settings.py` is the single source for these
counts; the contact page never hardcodes them; it reads
`max_sequence_index` off `GET /api/settings` and builds its tabs from that.

Follow-ups are **drafted on demand, one at a time, per tab** — opening
"Follow-up 2" is what triggers that LLM call, not drafting the initial
message. This is a deliberate choice to ship without the cost of eagerly
generating up to six extra messages on every "Outreach" click; batch/eager
generation is a plausible later change if on-demand latency turns out to
bother users, not a decision made now.

Each follow-up is **sequence-aware**: `draft_outreach(..., sequence_index=N)`
requires both channel rows at `N - 1` to already exist
(`previous_follow_up_missing`, 409, otherwise — follow-ups draft in order,
no gaps) and caps at the caller's cadence (`follow_up_limit_reached`, 400).
The prompt for `N > 0` includes every prior message in the sequence, so the
model can escalate tone and avoid repeating the pitch rather than treating
each follow-up as a fresh cold email. This stays **one plain LLM call per
generation**, same as the initial draft — there is no branch or loop inside
generating a single message, so it is not a LangGraph node for the same
reason the initial draft isn't.

The contact page renders sequence positions as tabs (`components/ui/Tabs.tsx`,
a bare tab-strip primitive with no business logic), labeled "Initial" /
"Follow-up N". A tab is reachable once the position before it has a draft;
downgrading cadence after already drafting further follow-ups never hides
them, since the tab list is `max(settings.max_sequence_index, highest
already-drafted position)`, not the setting alone.

### Company matching (arq + LangGraph)

The Research page's **Job Run** button answers "find companies that fit me"
rather than "research this domain I typed". It is the first thing in the app
that runs off the request path, and the reason `arq`, Redis, and
`app/pipelines/` exist at all.

`POST /api/companies/match` creates a `pipeline_runs` row and enqueues an arq
job, returning the run id immediately; the page polls
`GET /api/companies/match/{run_id}` every 3s. The router never runs the work,
per CLAUDE.md. Polling gives up after ~2 minutes and says so — a dead worker
is the likely cause, and silently spinning forever hides that.

Matching is split in two. **Stage A, discovery, is public and runs in
`inroad-sourcing`.** **Stage B, ranking, is personal and runs only in the
API.** Sequence diagram: `docs/architecture/system-architecture.md` §9.

The graph (`pipelines/company_match_graph.py`) is four nodes:

- **build_search_queries** — on the default backend
  (`INROAD_MATCH_DISCOVERY_BACKEND=sourcing`) a no-op: sourcing builds its own
  queries from a structured request. On the legacy backend, an LLM turns the
  user's profile into search queries.
- **discover_candidates** — on the default backend,
  `services/match_discovery.py` builds a minimized `SourcingDiscoveryRequest`
  from the profile: at most 4 target roles, 6 generic skill terms, the city
  part of the location and a remote flag. Anything email-, URL-,
  profile-link- or phone-shaped is dropped before it leaves (sourcing refuses
  it again); resume text, work history, summary, name and the user's saved
  companies never leave the API. Sourcing's `discover_companies` job runs
  ATS-restricted Olostep searches per role (budgeted, cached), parses hits,
  resolves domains, dedupes and returns candidates with evidence and
  confidence. The API then drops the user's already-saved companies itself
  and ranks the rest (`match_discovery.rank`: role-title overlap, skill
  mentions in the listing, resolution confidence; deterministic, no LLM
  call), keeping the top `MATCH_DEFAULT_COMPANY_COUNT`. Then a conditional
  fan-out edge to one `research_candidate` per candidate. This is the loop
  `StateGraph` was chosen for over a plain chain (§2); with no candidates it
  routes straight to `save_matches` rather than dead-ending. Sourcing
  discovery is off by default (`COMPANY_DISCOVERY_ENABLED`); when it is off
  the match run fails (sourcing answers a "discovery disabled" 503) and
  never falls back to the API's Olostep path. On the legacy backend: API Olostep search, LLM posting
  extraction, API Olostep name resolution.
- **research_candidate** — the same sourcing research research-by-domain
  uses (shared, fresh-reusing), so a matched company and a hand-researched
  one are the same shape. One candidate whose research fails is dropped and
  the match continues; a systemic failure (sourcing not configured, auth
  refused) fails the run. Legacy: `run_research`.
- **save_matches** — upserts companies and records which role matched.

`matched_role_title`, `matched_role_url` and `matched_posted_text` on
`companies` are set only by this path and are null on anything researched by
URL. That is the only thing distinguishing "the platform found this" from
"you found this", so it is a column, not an inference from stage.

`pipeline_runs` and `pipeline_steps` are written as the graph executes, not
at completion. Step logging is one shared wrapper (`pipelines/step_logging.py`)
rather than copied into each node, so a node that raises still closes its step
row with the failure.

### Companies and the pipeline stage

`companies` holds one row per company per user: the flattened dossier
(`profile_json`, JSONB — the six synthesized narrative fields don't need
per-field querying, so one column beats six), the hiring snapshot, and the
pipeline stage (`researched → contacted → responded → interviewing →
closed`, with `rejected` as the other terminal state).

- **`contacted_at` is stamped once, by the service layer, on first entry
  into `contacted`, and never overwritten on re-entry.** The check is "was
  it already set," never "what was the previous stage" — the Overview page's
  "reached out" metrics depend on this staying true.
- **The stage list is the same string set in three places**: the migration's
  `CHECK` constraint, `models/company.py`, and `PIPELINE_STAGES` in
  `components/ui/StatusBadge.tsx`. The first two share one Python constant;
  the frontend one is separate and has to be changed alongside them if the
  stage list ever changes.
- Saving a company and recording the research run that produced it happen in
  one transaction (`upsert_company` plus `insert_research_run`, committed
  once) — a company can never exist in this schema without the run that
  created it.
- **Research history is per-user, in-process memory, not a table.** It's
  correctly scoped per user (an earlier version of this leaked across users
  and was fixed), but it's still wrong under more than one worker and still
  empties on restart. Only the legacy research path fills it; on the
  sourcing path `GET /api/research/history` stays empty, and per-company run
  history comes from `research_runs` instead. The Research page no longer reads from it — it shows
  the current session's runs directly — which is why moving it onto Postgres
  isn't a priority independent of arq (§4, §5).

### Frontend structure

Two-tier components: `ui/` primitives know nothing about the API or app
state and only render props; `composed/` owns data fetching and hands plain
props down. The typed API client, generated from `/openapi.json`, is the
only way the frontend calls the backend — no hand-written `fetch()` calls.

- **Account chrome lives in the sidebar footer**, not a page header — avatar,
  name (read through `useProfile`, not a separate fetch), and sign out. The
  Profile page has exactly one entry point, the account row, rather than
  both a nav item and the account row pointing at the same place.
- **Shared icons live in `ui/Icons.tsx`**, one wrapper holding the shared
  `viewBox`/stroke width/size, named for what they draw
  (`GridIcon`, `BuildingIcon`) rather than where they're used, so a second
  caller doesn't inherit a naming scheme built for the sidebar specifically.
  One-off illustrations (the logo, the landing-page animation) stay local —
  they aren't a set, and moving them would be an abstraction with one
  caller.
- The company report page is split one file per section under
  `components/composed/dashboard/company-report/`, rather than one large
  component — `Section` (a titled card) and `DataField` (a read-only
  label/value pair) are the two design-system primitives that fell out of
  that split and now live in `ui/`, used by both the real report and the
  landing page's sample dossier so the two can't visually drift apart.
- Design tokens are declared once in `inroad-web/styles/tokens.css` and
  nowhere else — no component hardcodes a hex value, a pixel value, or a
  font declaration (`CLAUDE.md`, "Design tokens").
- **The design system is Cinema** (`docs/design-tokens.md`): night-first
  with a full daylight theme, soft-elevated cards (solid fill, no border,
  layered shadow, 14px cards and 10px nested), DM Sans and DM Mono via
  `next/font`. The theme applies on every route group: an inline script in
  the root layout sets `data-theme` before first paint and
  `composed/ThemeSync` keeps it current; the default for a user who never
  chose is Dark. `ui/Card`, `ui/Eyebrow`, `ui/ThemeToggle` and
  `ui/NodeField` (the canvas behind the story, auth and onboarding launch)
  are the primitives Cinema added.
- **The sidebar (`components/composed/dashboard/Sidebar.tsx`) is an icon
  rail with a hover/click flyout**, not an inline-nested list. A `NavGroup`
  entry (currently just "Pipeline", holding links to the Companies and
  Contacts pipeline boards) opens `SidebarFlyout.tsx` — a real second,
  full-height sidebar column docked flush against the rail with a
  backdrop-blurred page behind it, not a floating dropdown — reused by any
  future multi-page section rather than special-cased per section.
  `SidebarFlyout` stays open once shown (hover or click on the trigger)
  until its backdrop or a link inside it is clicked, so moving the pointer
  across the gap between the rail and the flyout doesn't dismiss it.
  Below the `lg` breakpoint the rail forces icon-only regardless of the
  user's stored collapse preference — both the label and the accessible
  `title` fallback have to handle that CSS-driven state, not just the JS
  `collapsed` boolean, since the two can now disagree (expanded
  preference, narrow viewport).
- **`/companies/pipeline` and `/contacts` are still real, standalone
  pages** — the flyout links to them, it does not embed their content in
  an overlay. Only the *reachability* changed (rail flyout instead of an
  inline nested list plus a separate top-level "Contacts" item); the
  boards, their data fetching, and their URLs are unchanged from when they
  were first built.
- **Onboarding ends with three optional connect steps** on their own route,
  `/onboarding/connect`, after the profile is saved and before the first
  match scan: Gmail, your own AI key, then Apollo or Hunter. A separate
  route because Gmail and Apollo connect by OAuth redirect and must land
  back on the step that started it, and `/onboarding` sends anyone with a
  profile to `/overview`. Each step says what the connection is for, what
  happens without it, and that it can be done later from Integrations; each
  is skippable ("Skip for now" becomes "Continue" once something is
  connected). The steps are data (`connect-steps.ts`) rendered by one
  `ConnectStep` that reuses Integrations' `ConnectorCard`, so the two pages
  can't drift. An AI key added here is assigned to outreach drafts
  immediately. The progress bar gained a fifth phase, Connect.
- **Integrations' "AI models" section** holds the four key cards plus a
  per-feature picker (Platform default or a connected provider, model
  optional).

### Email

Gmail API via OAuth, `gmail.send` scope, no SMTP anywhere. The only path
built today is a **dedicated sender account**, authorized once offline
against the app's Google OAuth client, used exclusively for verification and
password-reset mail — auth email has no signed-in user to send as, so it
can't go through a user's own connection. A send failure here is logged and
swallowed: signup and forgot-password must not fail, or reveal anything,
because mail delivery is down. In local dev, an empty `GMAIL_REFRESH_TOKEN`
logs the link at `WARNING` instead of sending it.

### Gmail connection, drafts, and sending

Separate from the dedicated sender above, and separate again from "continue
with Google": a user connects **their own** mailbox from the Integrations
page, and Inroad either writes an outreach draft into it or sends it from
there. `gmail_oauth.py` handles the connect flow, `gmail_api.py` the two
mailbox calls.

**The scope is `gmail.compose`, not `gmail.send`.** That looks like the
wider of the two and reads oddly against a rule naming `gmail.send`, but
`gmail.send` can only send — it cannot create a draft — so it is the wrong
scope for a flow whose entire point is that Inroad never sends. Neither
scope can read existing mail. This is a deliberate deviation from
CLAUDE.md's "Gmail API via OAuth, `gmail.send` scope" line, taken because
the product decision (draft, don't send) came after that line was written.
Google treats `gmail.compose` as restricted: unverified, it works for
accounts added as test users on the OAuth consent screen, and needs app
verification before anyone else can connect.

**Replies add `gmail.metadata` (December 2026).** Follow-ups must stop when
the person answers, so the connect flow also asks for `gmail.metadata`:
headers only, never bodies. A sent message keeps its Gmail thread id,
follow-ups go into the same thread, and a job reads the thread's `From`
headers (fresh threads every 30 minutes, older ones less often); a message
from anyone else marks the person replied. A mailbox connected before this
must reconnect, and until then it is simply not checked. It is a restricted
scope too, so it is part of the same app verification. Sending still happens
only after the person approves it, now or at a time they schedule.

Two details Google's flow forces, both of which fail silently if missed:

- `access_type=offline` **and** `prompt=consent` on the authorize URL. Google
  returns a refresh token only for a consent that asked for offline access,
  and only on the first such consent unless consent is forced — so
  reconnecting a previously-connected account otherwise yields an access
  token that dies in an hour with nothing to renew it.
- A refresh response carries **no** `refresh_token`. Persisting what the
  response literally contains blanks the stored one and breaks every later
  refresh, so the existing token is carried forward explicitly.

The message itself is a base64url-encoded RFC 2822 message (standard
base64 is rejected — `+` and `/` aren't accepted in that field), with no
`From` header: Gmail stamps the connected mailbox and rejects a message
claiming anyone else. The same bytes go either to `users/me/drafts` or to
`users/me/messages/send`.

It goes out as **`multipart/alternative`, plain text plus HTML**, because
the greeting and sign-off are bold and plain text cannot express that at
all. The alternatives were worse: Unicode bold characters render
inconsistently and read as garbage to a screen reader, and markdown
asterisks are an editor convention, not a wire format — they arrive as
literal asterisks. The HTML half is `<p>` and `<strong>` only; no CSS, no
images, no tracking pixel, which is roughly what Gmail itself puts on the
wire for a human typing in its web client, so this doesn't read as bulk
mail. Drafts stay **plain text in the database** and in the textarea — the
contact page gives the user a textarea, and storing markup would mean
editing markup, so `utils/email_html.py` converts at send time. It
recognises the greeting and sign-off by what they say, not by line
position, so an edited draft missing either just renders without bold
rather than emphasising an arbitrary line. The body is escaped on the way
in: it is user-editable text about to be rendered as HTML in someone
else's mail client.

**Sending is guarded twice, because it cannot be undone.** Gmail's "Undo
Send" is a delay in its own web client, not a server feature, so once the
API accepts a send there is nothing to call to take it back. The UI
confirms the recipient before calling, and `outreach_drafts.sent_at` makes
the refusal server-side: a second send of the same draft is a 409, since
the client's disabled button dies with a page reload and a reload must not
re-arm an irreversible action. Any edit or redraft clears `sent_at` — that
is a different email from the one that went out, so it is sendable
again. Both paths run through one resolver in
`services/outreach_gmail.py` specifically so a send can never become
reachable under looser preconditions than a draft: both refuse when the
person has no email address, when no email draft has been written yet, or
when Gmail isn't connected.

**Neither path moves the person's stage.** For a draft that's obvious — a
draft sitting in Gmail is not contact. For a send it was a deliberate call:
the user moves the pipeline on the board, and a send that moved it for them
was considered and rejected. The consequence is that nothing in the schema
records that a send happened at all (§4).

### Database and authorization

There is no Row Level Security backstop anywhere in this schema. Postgres
will happily return any row to any query that asks for it; the only thing
enforcing who can read what is the `db/` layer's explicit `user_id` filter,
applied on every query against a user-data table, with no exceptions. This
is the actual authorization boundary, not a defense-in-depth layer on top of
something else — a query missing that filter is a security bug, full stop,
including inside a background job with no live user session to inherit
scoping from.

---

### Data ownership between inroad-api and inroad-sourcing

Status: local only. Nothing here is deployed or enabled in staging or
production. Decided 2026-10-24 (§7).

Company research, company discovery for matching (Stage A), Olostep
collection, LLM extraction with evidence, ATS openings, public people,
news/signals and research freshness belong to `inroad-sourcing`.
`inroad-api` keeps users, auth, profile and resume, ranking (matching
Stage B), saved companies and the pipeline, people stage and notes,
Apollo/Hunter, outreach and Gmail, the research progress log, and the
frontend contract.

- **What crosses to sourcing is deliberately small**: a domain and a request
  id for research and people/signals runs; for discovery, at most 4 target
  roles, 6 generic skill terms, a city and a remote flag. The user's saved
  companies are not sent (discovery requests carry no `exclude_domains`); the
  API filters them out of the result itself, because which companies
  someone is pursuing is their data.
- **What comes back is public data any user may share**: dossier v2,
  discovery candidates, people from the company's own pages, signals. The
  API copies what it needs into its own per-user tables (`companies`,
  `people`, `research_runs`) with `user_id`, so all existing authorization
  rules still apply on the API side.
- **One public cache**: sourcing's completed runs, reused through
  `max_age_seconds` under a per-(caller, domain) lock. Category freshness:
  overview, products, leadership 7 days; engineering 14 days; hiring 1 day.
  The API's in-memory `db/cache.py` is used only by the legacy path.
- **Separate databases**: sourcing's tables live in the `sourcing` schema
  with its own Alembic migrations and no foreign key into any API table. No
  API migration was added for this work.
- **Feature flags** (api defaults shown): `INROAD_RESEARCH_BACKEND=sourcing`,
  `INROAD_MATCH_DISCOVERY_BACKEND=sourcing`,
  `INROAD_RESEARCH_ORCHESTRATION=job`, `INROAD_RESEARCH_MAX_AGE_SECONDS=86400`.
  Sourcing collectors default off: `COMPANY_DISCOVERY_ENABLED`,
  `OLOSTEP_COLLECTION_ENABLED`, `JOB_INGESTION_ENABLED`, `PEOPLE_*`,
  `SIGNAL_*`. Legacy paths stay behind explicit flags until a separately
  approved cutover; no backend falls back to another.

Full design, budgets and remaining gaps:
`docs/architecture/sourcing-migration.md`.

## 4. What's not built yet

Not started, and not to be added until the feature that needs it exists:

- **Hardening for user-supplied LLM keys.** The model name isn't checked
  against the key's model list on save, so a typo surfaces on the first
  draft; no masked last-4 display of a stored key; no Fernet key rotation
  (`MultiFernet`) to re-encrypt stored credentials after a secret leak.
  (Saving a key is rate limited since 2026-11-07, see the build log.)
- **A nudge for users who onboarded before the connect steps existed.**
  They never saw them; nothing on Overview prompts a Gmail or contact-data
  connection.

- **Scheduled matching and pgvector.** On-demand matching exists (Job Run,
  sourcing discovery plus API ranking, §3, Company matching), but nothing
  runs it on a schedule, and ranking is a deterministic score, not
  pgvector-based matching (§2), which is decided but not implemented — no
  extension enabled, no embedding column on any table. Sourcing discovery
  has not had a live Olostep validation and is off by default.
- **A full record of what was sent.** `outreach_drafts.sent_at` records
  *that* a send happened, which is what stops a duplicate, but not the
  message id, the thread, or the body as it went out — so there is no
  history to show, and an edit overwrites the text that was actually sent.
  `people.contacted_at` is still moved by hand through the stage menu, by
  the decision above.
- **Outreach on the other two channels.** No Twitter DM variant (§1's flow
  names three channels, two are drafted), and no LinkedIn delivery at all —
  that draft is copy-paste by design, since LinkedIn has no DM API for
  this.
- **Moving outreach drafting off the request path.** arq carries both
  company matching and sourcing-backed research
  (`complete_company_research`, §3, Company research and the dossier), but
  outreach drafting still runs inline in the request. So do the legacy
  research path and the non-stream `POST /api/companies/research`. It is one round trip
  rather than a fan-out, so it is the cheapest of the three to leave inline,
  but it is inline against the rule either way.
- **Lusha and ContactOut as further enrichment connectors.** Apollo and
  Hunter are built (§3, Enrichment connectors); a third/fourth provider
  slots into the same `connections` table and `enrichment.py` waterfall
  with no schema change, but neither has been evaluated against the
  "does its free tier actually include API access" bar Hunter was picked
  on.
- **Run records for research-by-domain in the API.** `pipeline_runs` and
  `pipeline_steps` exist and the company-match graph writes to them (§3,
  Company matching), but the research job writes only `research_runs`, a
  short-lived Redis state hash and progress log, and structured JSON logs.
  Step-level detail for a research run lives in sourcing (its run row,
  `partial_failures`, coverage and usage). A failed API research job also
  stays the answer for its request-id bucket (1 h, 10 min on refresh) until
  arq's result expires.
- **Live provider validation of the sourcing paths.** A Gemini-backed
  research run with the new usage accounting and a live Olostep discovery
  run both need spending approval; ATS ingestion is not yet enabled. Full
  gap list: `docs/architecture/sourcing-migration.md` §13.
- **Step-level workflow durability** (Inngest, Temporal, or a hand-rolled
  per-step retry) beyond arq's job-level retry. A move here is a decision
  made from `pipeline_steps` data once it exists, not made in advance of it.
- **Career-arc parsing**, following the same path resume parsing already
  took and reusing it rather than growing a parallel one.
- **Editable account email, with re-verification.** Changing the sign-in
  address safely means confirming the new address before it becomes the
  login identifier and revoking sessions if it changes; neither exists.
- **A shared circuit breaker for LLM calls** (§3, The LLM provider layer).
  Considered while fixing a real bug where OpenAI's SDK was quietly retrying
  on its own underneath tenacity's retry. A circuit breaker solves a
  different problem than that fix did, though: many separate requests
  hitting an already down or rate-limited provider at the same time, each
  paying the full retry cost alone instead of the app noticing and failing
  the rest of them fast. At today's traffic, that situation basically
  doesn't happen, one person's own retry already covers it, so there is no
  real problem yet for a breaker to solve. Worth building once resume
  uploads or another LLM call actually see meaningful concurrent traffic
  during a provider outage or rate-limit ceiling, not before.
- **Stripe/billing, self-hosted infrastructure of any kind** (database,
  Redis, object storage) — all decided against or deferred, see §2.

---

## 5. Open questions for the next session

- Exact schema for `pipeline_runs` and `pipeline_steps` — column-level
  detail, indexes.
- Exact LangGraph node breakdown for both the research graph and the
  outreach graph.
- **Which LLM provider runs the reasoning-heavy nodes** (research synthesis,
  outreach drafting). Extraction picked Groq for speed and cost; nothing has
  been evaluated for output quality on synthesis or drafting work
  specifically. OpenAI, Gemini, and Claude all now exist behind
  `BaseLLMProvider` (added for issue #33) and are real candidates to
  evaluate. Whichever provider ends up running these nodes, it goes behind
  the same interface either way, so this stays a provider-implementation
  question, not an architectural one.
- **Whether OpenAI's strict `json_schema` mode, Gemini's `response_schema`
  mode, or Claude's `output_config` json_schema mode is safe to use for
  extraction.** OpenAI and Gemini currently use the same
  `json_object`-equivalent mode as Groq and ModelScope, since ModelScope's
  own strict mode measurably dropped fields (§3, The LLM provider layer);
  Claude has no such loose mode to begin with, it relies on plain prompting
  either way. That specific regression has not been reproduced or ruled out
  on any of the other providers' models, since each is a separate,
  first-party implementation. Worth a real side-by-side test on each before
  switching any of them.
- **Whether Gemini's thinking budget should be disabled for extraction**,
  the same way ModelScope's reasoning already is (§3). Not done yet since
  not every Gemini model allows turning it off, needs checking against
  whichever model is actually configured, not assumed safe across all of
  them.
- **Whether resume parsing should fall back to `LLM_PROVIDER` when Gemini
  is down or unconfigured.** It fails today, consistent with "no silent
  fallback" elsewhere, but the parse is a new user's first impression.
- Whether each onboarding connect step earns its place: no skip-rate
  numbers exist yet. If almost everyone skips the AI key step, it belongs
  only on Integrations.
- The onboarding question set itself, and what becomes a profile field
  versus what only ever feeds the resume parse.
- Whether resume re-parsing without re-upload is wanted, and if so, what
  retention window that implies — resume files are never persisted today, so
  re-parsing currently means re-uploading, full stop.
- Deployment target specifics. Decided 2026-09-26: workers deploy on
  Cloudflare, not DigitalOcean as this section previously said. Not being
  built now, no Docker/deployment work for the worker until an actual
  deployment task picks this up, so containerizing it (one image with two
  entrypoints vs. two separate images) is a decision for that task, not
  before. There are now five local processes (web, api, api-worker,
  sourcing-api, sourcing-worker), started together by
  `inroad-docs/local/inroad-local.sh`; none is deployed.

---

## 6. Research-flow improvement plan (agreed 2026-09-01)

A full review of `POST /api/companies/research`'s pipeline end to end — every
HTTP/Olostep/LLM call it makes, in what order, and why. Captured here so the
next session has the whole plan, not just whichever pieces got built first.

**1. Caching layer.** Move `db/cache.py` off its in-process dict onto Redis
(already a dependency via arq — no new infra). Domain-only key, unchanged
from today (a scraped fact is the same regardless of which user asked).
Dossiers serialize as JSON; native Redis TTL replaces the hand-rolled
`time.monotonic()` check; TTL splits by result type (full duration for a
complete dossier, shorter for a partial one). Falls through to "just fetch"
if Redis is unreachable — a cache is a performance optimization, not a
correctness dependency. No background job involved on its own. A
singleflight lock against duplicate concurrent requests for the same
uncached domain was considered and deferred — see item 9 below, which
replaces it with a better mechanism.

**2. Homepage fetch (`services/homepage.py`).** Add an Olostep fallback when
plain-HTTP content comes back suspiciously thin (a JS-rendered SPA shell
produces near-zero `word_count` today, with nothing flagging it). Clean
`body_text` extraction to prefer `<main>`/`<article>` and drop
`<nav>`/`<footer>`/`<header>` noise before it reaches synthesis. Minor:
case/whitespace-insensitive heading dedup, broaden the LinkedIn regex to
catch `/showcase/` pages. Add a `low_content` flag to `HomepageResult`.

**3. News fetch (`services/news.py`).** Confirmed non-decorative — it's the
direct input to `why_reach_out_now`/`biggest_challenge` in synthesis, i.e.
the outreach-personalization hook. Gap: it filters for "mentions the
company," not "is good outreach material" — a lawsuit or layoff story
passes the same filter as a funding round. Plan: keyword-based topic
tagging (funding, hiring/growth, product, M&A vs. generic) to prioritize
good-hook categories; deprioritize/exclude negative-signal stories from
outreach material; tighten recency weighting for outreach relevance.
Keyword-based chosen over an LLM classification pass — synthesis already
makes this judgment once, and headlines are short/formulaic enough that
keywords cover the common cases without adding a new provider dependency
to a tool that doesn't need one today.

**4. Hiring (`services/hiring.py`, `services/sources/`).** Parallelize
`CareersPage.scan()`'s path loop (currently sequential across up to 5
paths). Skip the two Olostep Indeed/LinkedIn-Jobs presence searches once an
ATS board has already answered definitively — same cost-discipline
precedent as the earlier Glassdoor-probe removal. Add SmartRecruiters,
Workable, and Recruitee to the ATS registry, in that order — each has a
public JSON API with a guessable slug and canonical per-role URLs, the same
shape Greenhouse/Lever/Ashby already use, so they slot into the existing
`ats` tier cleanly. Workday and BambooHR deliberately not added — neither
has a uniform public API/canonical-URL contract to fit that tier; they'll
keep falling to the careers-page fallback. A per-domain circuit breaker
(stop trying further paths once one probe against a domain has already
failed) was considered and deferred pending evidence it's worth the
complexity.

**5. Pipeline sequencing (`services/research.py`).** Confirmed only Stage 1
(`homepage`/`news`/`hiring`) is genuinely concurrent — every conditional
step after it runs in a strict sequential chain even where the real data
dependency doesn't require it. LinkedIn fetch only needs
`homepage_result.linkedin_url`; people lookup only needs the domain plus an
optional hint. Plan: let both start as soon as their own real dependency is
ready instead of waiting for the whole Stage 1 group to close. Resolution
for the conflict with item 6: use a cheap early proxy (e.g. `hiring
.open_roles` count) for a size signal rather than reordering people lookup
to run after synthesis — `PEOPLE_TIMEOUT` is 35s, the single largest budget
in the pipeline, so keeping its early start intact matters more than the
extra precision synthesis's LLM-derived `company_size` would add.

**6. People lookup (`services/people.py`).** Gaps found: `PersonRole` has
no category between "executive" (CEO/CTO/VP/Head-of-X) and generic
"employee," so an Engineering Manager or Team Lead — the right contact at a
larger company where a founder is unreachable — is indistinguishable from a
random IC; there's no signal for "genuinely reachable" (has an email or a
resolvable LinkedIn URL) separate from "was named on a page"; and no
company-size signal exists at the point people are selected (resolved by
item 5's proxy). Plan: expand the role taxonomy to capture
manager/lead-level titles, add a reachability field, and use the size proxy
to weight which categories matter for a given company. A targeted
per-person search (`"{company} {title} {name} LinkedIn"`) once a name is
known but unlinked was raised as a later enhancement, additive to the
above, not a blocker — its cost scales with team size (one search per
unlinked person) rather than the fixed two searches per company Tier 2
uses today.

Also: **widen the automatic contact-enrichment pass**
(`connectors/enrichment.enrich_missing_contacts`). It exists today and
already does a proper Apollo→Hunter waterfall (`_PRIORITY = ("apollo",
"hunter")`, tries only connected providers, degrades cleanly on a
revoked/unreachable one) — but it only fills a missing **email**. Filling a
missing **LinkedIn URL** automatically too, the way the on-demand
"Find contact info" button (`people_records.enrich_person`) already does
per person, closes the gap where reachability is only complete if a user
remembers to click a button. Stays parallel across people (`asyncio
.gather`), stays sequential within one person's own Apollo→Hunter fallback
(deliberate — avoids spending a Hunter credit once Apollo already
answered). The manual button stays as a retry path, not replaced.

**7. LLM behavior (`core/llm/`).** Set an explicit low temperature (e.g.
0.1-0.2) on every `generate_structured` call — every use in this pipeline
is literal extraction or classification, never open-ended generation, so
low variance is the right default; today it runs on each provider's
unexamined default. `json_object` mode (not strict `json_schema`) stays
as-is — already a measured, documented trade-off: strict mode dropped
skills/education/projects entirely on a real resume against Qwen
(`modelscope_provider.py`'s own comment, 292 output tokens vs. 1550).

**8. Prompts — done.** All 10 prompts rewritten and applied: the shared
system prompt (kept identical across both provider files), homepage
translation, careers-page role extraction, team-page people extraction,
LinkedIn-profile people extraction, company synthesis, resume parsing,
outreach (initial + follow-up — email body shortened from 100-150 to 60-90
words initial, 40-90 to 25-50 words follow-up, with an explicit
opening-line priority order: `why_reach_out_now` → `biggest_challenge` →
a tech_stack/role detail → any single concrete fact as a last resort), and
both match-pipeline prompts (search-query generation, candidate-posting
extraction). Every prompt in the set carries an explicit no-invention rule.

Status 2026-10-24: this plan targeted the in-API research path, which is now
legacy (behind `INROAD_RESEARCH_BACKEND=legacy`). Items 9 and 10 describe a
`research_company` arq job, `GET /api/companies/research/{run_id}` polling,
the `shared_research_sources` table and the `research-lock:{domain}` Redis
lock; none of these is in the current `inroad-api` code or migrations. Their
goals (research off the request path, one shared public research per domain,
per-source freshness, per-user enrichment kept out of the shared store) are
met by `complete_company_research` plus `inroad-sourcing` (§3, Company
research; Data ownership). The items are kept as written, as history.

**9. Background jobs / queues for research — done for research, not yet for
outreach.** `POST /api/companies/research` moved off the request path
2026-09-26: it creates the company and a `pipeline_runs` row
(`kind="company_research"`), enqueues `research_company`, and returns
immediately; `GET /api/companies/research/{run_id}` is polled for status.
The job wraps the existing `run_research()`/`save_research_result()`
unchanged, and writes to `pipeline_runs`/`pipeline_steps` the way the match
pipeline already does, closing the step-level-failure-visibility gap this
item used to name. `lib/research-runs.tsx`'s `startResearch` now enqueues
and polls instead of holding one long request open; the `ResearchRun`
interface and `DashboardHeader`'s pending-count pill were unaffected, as
predicted. arq's per-worker concurrency cap is the actual lever on
"everyone researching at once" now that it applies here — it decouples how
many users click "research" from how many pipelines actually run
concurrently, protecting the shared httpx connection pool
(`max_connections=20`) and the LLM/Olostep rate limits from a burst.

Still open: outreach drafting still runs inline in the request (§4).
`start_research_run` dedupes per (user_id, domain): a second submission of
the same domain by the same caller while their own run is still
pending/running reuses that run
(`db/pipeline_step.py::find_active_run_for_company`, joined through the
run's own `research` step rather than `pipeline_run.find_active_run`,
since a plain (user_id, kind) match would collide two different domains'
runs together for the same user — caught and fixed 2026-09-26, before it
shipped to anyone). Dedup *across* users is handled one level down, at the
work rather than the run, see item 10.

**10. Shared research store across users — built 2026-09-26.** The public
facts about a domain are the same no matter who asks, so re-scraping and
re-synthesizing them per user was pure duplicated cost.
`shared_research_sources` is keyed by domain alone (no `user_id` — a
deliberate exception to the every-table-has-user_id rule, since it holds
only public, non-user-derived data) and holds one current row per
`(domain, source_type)` for `homepage`, `linkedin`, `hiring`, `news`, and
the synthesized `profile`. It is a permanent, growing company knowledge
base, not a cache that clears: rows are never deleted, only overwritten
when refreshed.

- **Freshness is per source, not per dossier.** `homepage`, `linkedin`, and
  `profile` are reusable for `SHARED_SOURCE_SLOW_TTL_SECONDS` (7 days
  default); `hiring` and `news` for `SHARED_SOURCE_FAST_TTL_SECONDS` (24
  hours), since those are what make outreach timely. A stale row is simply
  re-fetched and overwritten; the others are still reused.
- **`profile` is only reused if none of its four inputs were re-fetched this
  run** — `synthesize_profile` is a pure function of homepage/linkedin/
  hiring/news, so a fresh hiring result makes the stored profile stale. In
  practice the profile regenerates at the fast (24h) cadence for any domain
  researched daily, which is at most one synthesis call per domain per day
  shared across every user, rather than one per user per run.
- **`people` is deliberately not shared**: the contact-enrichment step uses
  the user's own connected Apollo/Hunter credentials, and sharing its output
  would leak enrichment-derived contact data to users who never connected
  that provider. Measured live on a repeat domain, it is now the entire cost
  of a second user's run (~24s, Olostep + LLM), everything else served from
  the store. The base discovery (team page, LinkedIn search, extraction)
  does not use user credentials — splitting it from enrichment so only
  enrichment stays per-user is the obvious next saving, not yet done.
- **Mechanics.** `run_research` stays DB-free: the job
  (`jobs/research_company.py`) reads fresh rows via
  `services/shared_research.py::load_fresh_seed` and passes them as
  `run_research(seed=...)`, which skips fetching seeded sources and skips
  careers-page role extraction and apply-url verification on a seeded
  hiring result (both re-scrape unconditionally otherwise). Afterwards
  `store_fresh_results` writes back only what this run actually produced —
  never a seeded value (that would reset its age) and never a failed source
  (so the next run retries it). The job path runs with `use_cache=False`;
  the in-process `db/cache.py` still serves the company-match pipeline's
  `research_candidate` node, which does not use the shared store yet.
- **Concurrency.** A Redis lock per domain (`research-lock:{domain}`, via
  the worker's own arq Redis connection, no new infrastructure) means only
  one job at a time fetches for a domain. A second user's job waits on it,
  then finds everything fresh and fetches nothing shared. Every user still
  gets their own `pipeline_runs` row that only they can poll — runs are not
  shared across users, because run reads are authorized by `user_id`. The
  lock expires after `RESEARCH_LOCK_TTL_SECONDS` (180s); a job still
  waiting at that point proceeds on its own rather than failing, so a
  crashed worker can't wedge a domain. Release is compare-and-delete on a
  per-holder token, so an expired holder can't delete a newer holder's lock.
- **Not surfaced in the UI.** Whether a result came from the shared store or
  a fresh fetch is an implementation detail; the "Served from cache" /
  "Fetched live" badges on the company report were removed along with this.
- Whether the company report page should surface the richer per-role detail
  (`role_postings` — a link, location, department, not just a title) that
  hiring-source verification already computes on every run but nothing in
  the UI shows yet beyond plain titles.

---

## 7. Build log

Dated cross-repo decisions, newest first. Each entry is history: what was
decided and why, as of that date. The sections above describe the current
state and win if an entry and a section disagree. Earlier dated notes live
inline (§6 and the dated bullets in §3).

### 2026-12-21: Outreach engine

`architecture/outreach.md` is the current state, `proposals/outreach-engine-2026-12-21.md` the plan and `proposals/outreach-engine-report-2026-12-21.md` the report. First messages are written from an evidence pack by one shared writer and checker, follow-ups are decided by a governor, and the user chooses a sending mode (manual by default, automatic under strict rules) and an optional daily drafting routine, all stored in the database and none behind an env flag. The Email rule in `CLAUDE.md` now reads that nothing is sent unless the person chose a sending mode that allows it. This reverses the earlier rule that every message needs approval, and the user approved the change.

### 2026-11-14: Investor portfolios

`proposals/investor-portfolios-2026-11-14.md`.

**What it does.** Sourcing reads eight investors' own portfolio pages
weekly:
- Precursor and Afore (US);
- Seedcamp, Point Nine and Kima (Europe);
- Antler (global);
- Sarmayacar (Pakistan);
- VentureSouq (MENA).

It keeps each company's website. Before reading a company's home and
careers pages for job boards, it follows the homepage's own redirect;
the boards it finds are scanned into the job index the match scan
reads. A company new to a portfolio after the first (baseline) read
starts a funding round. "Backed by" is a label on the company page and
on funded companies, never a score change (owner's decision).

**Not used.** Aggregators (Crunchbase, CB Insights, Dealroom, Seedtable)
and YC's directory: no published API, terms unchecked. Excluded because
their robots.txt disallows us: Pear, Entrepreneur First, Lightspeed,
Blume. BECO, Shorooq and 500 Global link each company to a page on their
own site; a second-level reader is left for later.

### 2026-11-14: Hiring intent (phases 1-3) and the match scan's empty results

**Hiring intent** (`proposals/hiring-intent-2026-11-07.md`):
- **HN job stories:** sourcing reads HN job stories (`/v0/jobstories`) into
  hiring signals through the thread's recorder and matcher. 31 read live,
  10 resolved, all checked by hand.
- **Hiring intent:** intelligence scores a company's hiring intent from its
  signals (hiring post 0.7, funding 0.6 fading over 18 months, expansion
  0.35, launch 0.2, layoff subtracts). It ranks alerts by
  `0.7 * fit + 0.3 * intent` and keeps the evidence on each match. The API
  copies `intent` and `evidence` onto notifications; the web shows "Also
  from this company".
- **Funding index:** sourcing merges funding signals into rounds
  (`funding_rounds`, a read model; `GET /v1/funding-rounds` with each
  company's open roles). The API lists "Recently funded, fits you" on
  Overview, also for a user with no companies yet.

**Match scan.** A teammate reported "No new matches" on every profile.
Four test profiles (Lahore full stack, Berlin data, New York design, Dubai
DevOps) matched 0, 1, 0, 0. Causes and fixes:
1. **Location text.** The API's fit rules could not read a country inside a
   longer location ("USA Remote", "Remote - US", "San Mateo, CA United
   States") or a field listing several places ("Germany - Berlin; London;
   Spain - Madrid"). `country_code` now falls back to the last country a
   text names, in all three copies (api, sourcing, intelligence).
   `match_fit` splits a location field on `;`, `|`, `•`.
2. **Searches.** Sourcing wrote one search per role, with only that role's
   first work mode, so a one-role profile got one search of 10 results.
   It now searches each (role, work mode), up to the existing 4.
3. **Job index.** The index only ranked by place. It now keeps only
   postings the person could take: home or a named place, remote and not
   tied to another country, or a relocation destination (with "Europe" and
   "Middle East" read as countries).
4. **Explanation.** A scan with nothing new now says what it checked and
   why it left openings out ("Checked 25 openings: 14 not open where you
   can work, 11 could not be verified").

After the fixes, the same profiles: New York 5 (then 2 more), Berlin 1
more, Lahore and Dubai 0. Those two are a real shortage in the sources,
not a rule error: remote roles on Greenhouse, Lever and Ashby are mostly
US- or EU-only, and Gulf employers mostly use other systems.
Open-web discovery (Gemini, onsite only) ran for Dubai and found UAE
employers it could not prove.

### 2026-11-07: Hiring alerts check role, level and country

The user's Opportunities feed (Lahore, full-stack, 3.6 years) held six
Hacker News posts that did not fit: an Android role, a Staff/Principal
role, a product manager role matched on "not a Full-stack role", and
three remote roles open only in the US or India. Intelligence matched on
shared words anywhere in the post (half of "Backend Engineer" is
"engineer"; "Full Time" counted towards "Full Stack Engineer") and the
word "remote". Role words now come from the post's first line, and words
every role shares do not count alone. Its scoring also applies the API's
`match_fit` rules to the post's first line (role family and stack, level
for the years worked, where the remote work is open; see
`architecture/opportunity-feed.md` section 4). The rules sit in
intelligence, not as an API filter on pulled matches, because the daily
cap of 3 is spent there: a wrong match takes a right one's place.

The snapshot gains one field, `years_experience`, a number the API works
out from the work history (the history itself still never crosses;
`intel.profiles.years_experience`, migration d7a3f1c9e2b4). The new field
changes every snapshot's hash, so each user is pushed again and rescored
against the last 45 days of posts. Notifications already made are not
removed.

**Places to leave out.** Asked the same day ("no Indian roles, onsite,
remote or relocation"): `profiles.excluded_places` (api migration
a4d9e2c7f1b3) holds ISO country codes and six regions (europe,
middle_east, africa, asia_pacific, latin_america, north_america), edited
under Work preference on the profile page. Omitted from a PUT it is left
as is, so the onboarding form cannot wipe it. `match_fit.location_fit`
rejects a posting whose countries are all left out, before any other
location rule, so fitting roles, next steps and the match scan all drop
it; a posting also open elsewhere ("India or Pakistan") still fits. The
snapshot sends the expanded country codes (`excluded_countries`) and
intelligence applies the same rule to a hiring post's first line.

### 2026-11-07: Request limits on auth and paid routes

- **What**: inroad-api counts requests in Redis (fixed windows, `SET NX EX`
  then `INCR` in one transaction) and answers `429 rate_limited` with
  `Retry-After` and a readable wait in the error message, which the web
  already shows. Mechanism `app/core/rate_limit.py`; every limit in
  `app/core/rate_limit_policies.py`.
- **Keys**: per client IP on signup, login, verify, reset, forgot and
  resend; per email on login, forgot and resend (so many machines can't
  target one account or flood one inbox); per user on research, matching,
  outreach drafting, resume parsing, Hunter contact search, saving a
  provider key (closes the key-checking oracle) and changing a password.
  Keys are hashed, so Redis never holds an email or IP in plain text.
- **Fails open** when Redis is unreachable, logged as a warning: an outage
  must not lock everyone out of login, and queued work needs Redis anyway.
- **Behind a proxy** the client address comes from `X-Forwarded-For`, read
  `INROAD_TRUSTED_PROXY_HOPS` entries from the right; 0 (default) uses the
  socket address. Must be set when deployed or every user shares the
  proxy's address and its limits. `INROAD_RATE_LIMIT_ENABLED` turns it off.
- **Not done**: counting only failed logins (every attempt counts today),
  and limits on Google sign-in and token refresh.

### 2026-11-05: Match ratings, a visible match score, fresh roles only

Proposal: `docs/proposals/match-ratings-2026-11-05.md`.

- **Ratings**: "Good fit" / "Not for me" with a reason on roles and
  companies (inroad-api `match_ratings`). Rating is consent to learning,
  said in the UI and in Settings, where one Reset forgets everything.
  A passed role or company disappears at once; a liked role goes first.
- **Learning moved to inroad-intelligence** (`app/ratings/`,
  `intel.ratings`): it gets only the rated job's facts, never the profile,
  and learns deterministic patterns from 2 or more agreeing ratings. The
  API keeps what it learned in `rating_syncs`, synced per rating by the
  `sync_ratings` job and by the opportunity cron. Fit and ranking stay in
  the API because they read the resume.
- **Match score** (inroad-api `services/match_score.py`): 0 to 100 per role
  and company, every part shown. Skills weigh most and are read from jobs,
  projects and the summary, not only the skills list. Unknown parts count
  as neutral. Overview next steps, fitting roles and the match scan sort by
  it.
- **Years of experience** are months actually worked (overlaps once, gaps
  out, internships at half), with every common date form read; the summary
  only when no job is dated.
- **Fresh roles**: postings over 90 days old are left out everywhere they
  are recommended, unless liked; freshness is 15 of the score's points.
- **Research quality** (live runs of infisical.com and linear.app): company
  names in "experience from companies like..." are no longer skills; the
  crawl reads core pages and funding announcements before docs; a category
  whose extraction the provider failed is retried next run; "Solutions
  Engineer" is pre-sales, not software engineering. Open: Gemini 503s
  (fallback model proposed) and evergreen roles hidden by the 90-day rule.

### 2026-11-02: Research that remembers, live steps, and an Overview with insights

- **Research refreshes only what is stale** (inroad-sourcing
  `services/research_memory.py`): a new run skips extractors whose category
  an earlier run of the domain answered within `CATEGORY_FRESHNESS`, and the
  dossier takes any category a run did not produce (skipped, or failed as
  on a Gemini 429) from the newest earlier run, with coverage reason "from
  research on <date>". A weaker re-run can no longer wipe good data.
- **Jobs from a careers page**: when a site links no job board, research
  reads its careers page for openings (the open-web reader, from the
  openings heading on, capped to fit the model) and stores them on the run
  (`research_runs.careers_openings`, migration `a3c5e7f9b1d2`), shown as
  `listed_on_careers_page` openings. Pages that load jobs with JavaScript
  (Deel, Mintlify) stay out of reach.
- **Live steps**: the worker writes `research_runs.progress` (site, jobs,
  facts with counts, same migration); inroad-api relays changes as `step`
  stream events, plus news and people as they finish. News and people
  collection now start alongside the research run instead of after it.
- **Fit uses skills**: a posting naming 3 or more technologies, none the
  person's, does not fit (`match_fit.skills_fit`); skill names are shared
  through `app/utils/skills.py`. Postings carry `skills` from sourcing
  (`app/discovery/posting_skills.py`).
- **Company size**: `company_size` is a new profile fact (stated headcount
  only); unstated, many executives or open roles rule out a small company.
- **Company page**: logo from the homepage's own icon, "You and this
  company" (skills, team, things to mention), fitting jobs ranked, other
  roles folded, hiring momentum, cleaned names and labels.
- **Research page**: two tabs (a company, or companies for me), live step
  timeline, recently researched companies from the server.
- **Overview**: `GET /api/companies/insights` (one pass over the latest
  research): headline tiles, next steps, pipeline, research activity,
  hiring momentum and skills in demand charts.
- **Settings**: set or change a password (`POST /api/auth/password`); a
  Google-only account sets its first one without a current password.
- **Local fixes**: intelligence trusted only the API's old service key
  (opportunity sync 401); its trusted issuers now include the current one.
- **Left open**: the browser acceptance suite still checks for "Sourced
  facts", "Research coverage" and "Run job match scan", which the new pages
  no longer show; match scan not re-tested this round.

### 2026-10-31: Who to contact, jobs that fit, and a plainer company page

Proposal: `docs/proposals/contacts-and-fit-2026-10-31.md`.

- **Who to contact** is chosen in inroad-api (`services/contact_picker.py`,
  pure rules; `services/contacts.py` runs it inside
  `save_research_result`), for matched companies and pasted links alike.
  Picking depends on the user's role, so it lives with the user data here,
  not in inroad-intelligence as the people design's D2 had it. Order: a
  person the posting names, then the person the posting says the role
  reports to, then by company size (founder at a small company, head of
  the function at a mid-size one, recruiter at a large one; an unstated
  size falls back on the open-role count). Up to 3 picks, each with the
  reason shown; never padded. `people.contact_rank` / `contact_reason`
  (migration `d4f2a7b9c813`); the first pick becomes the primary contact
  unless the user set one.
- **The user's own Hunter or Apollo key** now looks up only the first
  pick's email after research (it used to look up everyone). A Hunter
  domain search (`POST /api/companies/{id}/contacts/search`) runs only on
  a click.
- **Postings name people** (inroad-sourcing
  `app/discovery/posting_contacts.py`, pure): "reports to the VP of
  Engineering", "Hiring manager: Jane Doe". Computed at read time into the
  dossier openings (`contacts`, plus `country`); no storage. About 9% of
  2,093 real postings name who the role reports to, almost always as a
  title; named people are rare.
- **Jobs here that fit you** (`services/role_fit.py`): matching's
  `match_fit` over the company's openings, on read, on the company page.
- **Board finding is shared**: research reads boards with discovery's
  `site_board_refs` (links, embeds, board API URLs, and board URLs inside
  page script data, which is how linear.app lists its Ashby roles).
  Locations split on `&` and `;` ("Remote - Islamabad & Lahore" is PK).
- **Match runs list at most 5 companies**: `MATCH_DEFAULT_COMPANY_COUNT`
  is capped at 5.
- **Company page** shows what helps the user act: about, jobs that fit,
  hiring, highlights, products and leadership, news, who to contact and
  notes; the full people list is collapsed. Research coverage, pages
  fetched, request counts, run history and cache badges are gone from the
  UI (they stay in the API). Dashboard pages are centred up to 100rem
  (`--size-page`).
- **Left open**: Apollo people search (plan coverage unchecked); HN post
  contact lines not used; company size is unstated when extraction runs on
  the stub; PostHog and cal.com render jobs without a standard board link.

### 2026-10-31: Matching v2 phase 0 and phase 1 (proven candidates, job index)

- **Measured first.** Stage timings in both services, an eval set with a
  runner and Olostep record/replay, and a live baseline: 3 of 6 profiles got
  nothing, location fit 1 of 8, first company at 61 s
  (`docs/proposals/matching-v2-2026-10-31.md`).
- **Discovery now proves every candidate** before returning it: posting read
  from its own ATS board, domain shown to own the board. This reverses the
  earlier "discovery never fetches a result page" rule: discovery reads ATS
  boards and board pages, and the checked domain's home and careers pages
  (robots.txt first), never a hit's URL. A name search alone is no longer
  proof (it matched Skyways and Coda to namesakes).
- **Job index as a source.** Every proven board's scan is stored
  (`job_postings`, `domain_job_boards` with new sources `board_site_link`,
  `posting_link`; `job_postings.country`), discovery reads it first, and a
  cron refreshes it. This is the long-term latency and location fix.
- **Stage B checks fit**, never pads: location by work preference, seniority,
  role family.
- **No tracing stack**: OpenTelemetry/Jaeger was considered and rejected for
  deployment cost; `StageTimings` writes into `pipeline_steps`.
- **Matches show before research (phase 2).** A matched company is saved
  as soon as it is proven and fits, then researched in the background
  (`save_matched_company` is now a second place a company is created). The
  match run endpoints report saved and researched companies while running;
  onboarding moves on at the first match and the Companies page shows
  research progress. First company 61 s -> 18 s. The interactive/batch queue
  split is deferred: measured queue wait was under 1 s.
- **Proof per candidate and relocation regions.** Each discovery candidate
  is proven independently under a 12 s budget (first company 18 s -> 6 s).
  Profiles carry click-only relocation `regions`; relocation fits only inside
  them, and relocation searches name them.
- **Visa evidence.** For relocation requests, discovery reads what the
  company says beyond one posting (its other postings, HN hiring headers,
  careers page) and labels UK postings from the gov.uk register of licensed
  sponsors (new external source, OGL v3.0, daily cron off by default). An
  explicit "no visa sponsorship" outweighs relocation help.
- **Open-web discovery (phase 4).** For onsite requests, discovery can search
  without the ATS filter and have Gemini read the results for employers and
  their careers pages for openings (flag-gated, per-run model budget, quotes
  verified). A careers page on the name-matched domain listing the opening
  is a new proof (`careers_page_posting`). Per-role skills are chosen in
  inroad-api from the person's role family and recent work.

### 2026-10-28: User-supplied LLM keys, and connect steps in onboarding

- **Bring your own key, merged from M-Talha-Atif's `feat/byok-llm-keys`**
  (inroad-api and inroad-web), merged with staging after the
  opportunity-feed merge. Its
  migration `b4f1a2c7d9e0` was re-chained after `8c2f6d4b1e57` (both had
  revised `6a9c3d7e2f10`, which left two Alembic heads) and edited in
  place before release: `purpose` allows only `outreach_draft`, and the
  value list is inlined rather than imported from the model, so the
  migration keeps meaning what it meant when it ran.
- **Resume parsing taken out of bring-your-own-key** and pinned to the
  platform Gemini key (`RESUME_PARSE_LLM_PROVIDER`). Product call: parsing
  quality is ours to control, and Gemini's parses were the best. Outreach
  drafting is the only purpose a user key can take.
- **Rejected user keys fail closed.** The branch as written fell back to
  the platform key once a key was marked `invalid`, contradicting its own
  rule; now every later call fails with `llm_user_key_rejected`. Rate
  limits and refused requests on a user key got their own codes. The
  model became optional, defaulting to the platform's model for that
  provider.
- **Onboarding gained three optional connect steps** (Gmail, AI key,
  Apollo or Hunter) on `/onboarding/connect`, and OAuth gained an
  allowlisted `return_to` so a connect started there lands back there.
- **Key handling hardened:** Gemini key in a header not the URL, 422s
  never echo submitted values, pasted keys stripped. Keys stay
  Fernet-encrypted and write-only; hashing isn't possible because the
  plaintext is needed to call the provider.
- **Verified:** inroad-api 776 tests; inroad-web `tsc`, lint, prettier and
  `next build`; a Playwright run of the connect steps on the acceptance
  stack (15 checks). Not exercised live: a real Google or Apollo OAuth
  round trip, saving a real provider key.
- **Left open:** the §4 key-hardening items (rate limit first), a nudge for
  existing users, the resume-parse fallback question (§5).

### 2026-10-26: Opportunity feed in inroad-intelligence

- **New service built.** `inroad-intelligence` (FastAPI + arq worker, port
  8002, schema `intel`) is no longer reserved: it holds the opportunity feed
  (BC-13 matching and explanations, BC-14 caps). Matching lives there, not in
  the API, because it is cross-user scoring that a learned ranker will later
  replace; the API stays the owner of users and delivery. Design and
  contracts: `docs/architecture/opportunity-feed.md`.
- **Data flow is pull with a cursor, no bus.** Sourcing gained
  `GET /v1/company-signals/feed` (public fields, cursor or `since`);
  intelligence re-reads a 15-minute lookback because rows commit out of
  `created_at` order. The API pushes snapshots and pulls matches, so
  intelligence never calls the API.
- **Privacy line.** Opt-in (`user_settings.opportunity_alerts_enabled`,
  default off). Only target roles, skills, location, work preference and
  saved company domains cross; opting out (or a deleted account, through the
  FK-less `opportunity_snapshots` ledger) deletes intelligence's copy,
  matches and feedback.
- **Rules, not a model.** Saved company: any signal. Hiring fit: role-word
  share >= 0.5 and `0.6 role + 0.25 skills + 0.15 work mode >= 0.5`;
  remote-only users never see a post that does not say remote; dismissed
  companies never again; at most 3 a day and one per company per 30 days;
  a new profile is scored against the last 45 days. Every match keeps its
  reasons, shown in the UI.
- **Delivery is in-app only.** `/api/notifications` (cursor pages, unread
  count, seen, opened/researched/dismissed) and a bell plus
  `/notifications` page in the web. Feedback is forwarded by a version
  counter, not a timestamp: `now()` is the transaction start, so times can
  commit out of order.
- **Feature-first layout in intelligence.** Unlike `inroad-api` and
  `inroad-sourcing` (layer-first: every model in `models/`, every query in
  `db/`, which has grown to 30-40 files a folder in sourcing), intelligence
  keeps one package per feature (`profiles/`, `opportunities/`,
  `matching/`), each with `router.py`, `service.py`, `repository.py`,
  `models.py`, `schemas.py`, and tests mirroring it. The same rules hold
  inside a feature (routers no SQL, only `repository.py` touches Postgres,
  `user_id` on every user query). Chosen because layer-first folders stop
  scaling once a service has several features; moving the other two
  services is a separate decision.
- **Each calling service has its own Ed25519 key.** Intelligence signs its
  own tokens to sourcing (`signals:read`, listed in `SIGNAL_READ_CALLERS`)
  and trusts the API's public key. `local/link-intelligence.py` wires the
  keys into the local `.env` files.
- **Left open:** remote posts limited to a region ("Remote (US)") still
  match users elsewhere; email or push delivery; withdrawing a notification
  whose signal is later invalidated; learning from feedback.

### 2026-10-26: Hacker News hiring signals reach the report

- **Decision reversed, deliberately:** `why_reach_out_now` was always empty
  on the sourcing path ("a news item never becomes a why-now claim"). A
  current HN hiring post matched to the company's domain now fills it,
  phrased as where it was posted, not as a fact (`inroad-api`
  `sourcing_research._apply_why_now`). Any other signal still never does,
  and a hook research already gave is never replaced.
- The API always reads stored signals, even when the company's own news
  collection is off or failed (HN signals do not depend on it); the run's
  outcome is still reported under `news`.
- `CompanySignal` gains `provider`, `is_current` and `date_precision`. The
  web shows a "Hacker News" badge, month dates ("October 2026"), a
  "not current" marker and an unverified-claim note, and shows the list
  whenever there are signals. `inroad-web`'s `schema.d.ts` was regenerated.

### 2026-10-26: Hacker News hiring posts, the first free third-party source

In progress in `inroad-sourcing`, built in slices; nothing scheduled or
enabled. The contract is `inroad-sourcing/docs/signals/DESIGN.md` §19.

- **No paid data sources for now.** Free sources were checked for terms:
  HN (official API), SEC EDGAR Form D and GDELT are in; Reddit (free tier is
  non-commercial), LinkedIn and X (no free legitimate access) and Google
  News RSS are out; press-wire feeds and Bluesky wait on a terms check.
  Order: HN, then Form D, then turning GDELT on.
- **HN "Who is hiring?"** is read once a month for every company, from the
  official API only (never Algolia in sourcing), and stored once in the
  `sourcing` schema. A post is the poster's claim
  (`self_posted_third_party_site`), never "verified".
- **No signal without a domain match with proof.** Two new history tables:
  `signal_mentions` (what a post revision names) and
  `signal_identity_resolutions` (append-only decisions about which domain
  that is, with the proof). A name alone never becomes a domain.
- `signal_history_guard()` now handles tables with no allowed changes
  (it raised 22004 instead of its own 55000; updates were refused either
  way).

### 2026-10-24: research and matching moved to inroad-sourcing

Local only; nothing deployed or enabled in staging or production. Uncommitted
in the working trees at the time of writing.

- **Split.** Public company intelligence (research, discovery, Olostep, LLM
  extraction with evidence, ATS boards, public people, news/signals,
  freshness) moved to `inroad-sourcing`. `inroad-api` keeps users, auth,
  profile/resume, ranking (matching Stage B), saved companies, Apollo/Hunter,
  outreach and Gmail. `inroad-web` talks only to the API. `inroad-intelligence`
  stays reserved. Sourcing never holds user data.
- **Defaults flipped** in `inroad-api`: `INROAD_RESEARCH_BACKEND=sourcing`,
  `INROAD_MATCH_DISCOVERY_BACKEND=sourcing`,
  `INROAD_RESEARCH_ORCHESTRATION=job`. The old in-API paths stay behind
  `legacy` until a separately approved cutover. No backend falls back to
  another, so a misconfigured sourcing fails loudly instead of silently
  spending on the old Olostep/LLM path.
- **Dossier v2.** New `GET /v1/company-research/{id}/dossier` (schema version
  2): overview, products, leadership, engineering, hiring with openings and
  boards, documents without page text, per-category coverage
  (`not_researched`, `not_found`, `found_verified`, `found_uncertain`,
  `collection_failed`), generic `partial_failures`, usage. `/results` is
  unchanged for existing clients and is read only when the dossier route
  answers 404. A shared contract fixture lives in both repos' `tests/contract/`.
  Missing data is reported as unknown, never as a negative fact.
- **Discovery.** New `/v1/company-discovery` with the
  `company_discovery_runs` table, off by default. The API sends a minimized
  request (≤4 roles, ≤6 generic skills, city, remote flag) and ranks the
  candidates itself, with no LLM call on this path.
- **Durable research jobs.** Research moved off the API process into the API
  worker (`complete_company_research`), with a per-user Redis progress log the
  stream replays, so an API restart or a dropped connection means
  reconnecting, not losing the run. `GET /api/companies/research/status`
  added. Shared reuse through `max_age_seconds` (86400) and an hourly
  request id, so many users asking for one domain cost one sourcing run.
- **Service tokens.** Every API to sourcing call carries a short-lived Ed25519
  service JWT (audience `inroad-sourcing`, one scope per call, 2 minutes,
  `jti`). Sourcing trusts only `SERVICE_AUTH_TRUSTED_ISSUERS`; no key
  configured means 503, never open. Runs belong to the calling service.
- **LLM accounting in sourcing.** Usage now comes from the per-run budget
  (billable requests, retries, every reply's tokens) instead of being rebuilt
  from each task's final reply, which had dropped retries and truncated
  replies.
- **Review fixes before handoff.**
  - Hiring openings keep `availability` on each `RolePosting`, so the report
    can mark postings not seen in the latest scan instead of showing them as
    current; the board's `open_postings` is used as `open_roles` when
    openings are truncated.
  - Progress events gained a `not_collected` source status next to `done`
    and `failed`, so "nothing to read or collector off" is not shown as a
    failure.
  - A sourcing 503 whose code says a collector is turned off
    (`discovery_disabled`, `people_collection_disabled`,
    `signal_collection_disabled`, ...) is treated as not collected and is not
    retried.
  - The user's saved companies are no longer sent to sourcing as
    `exclude_domains`; the API filters them out of the discovery result.
  - The API worker's `job_timeout` is computed from the discovery wait, the
    research wait, people/signals collection and the save, since arq's
    300 s default could kill a job mid-wait and leave the stream with no
    terminal event. A cancelled job still writes a failed state and a
    terminal error event.
- **Left open** (see `docs/architecture/sourcing-migration.md` §13): budgets
  are per claim attempt, not per run; talent-pool ATS postings count as open
  roles; board discovery misses redirected hosts and JS-loaded boards;
  live Gemini and Olostep validation and ATS ingestion enablement need
  approval; the web's generated `schema.d.ts` does not yet include the new
  optional fields or `/research/status`; `/api/research/history` is filled
  only by the legacy path.

### First scan: three fitting companies, guaranteed to be researched (2026-12-03)

- **Default of three.** A scan returns up to `MATCH_DEFAULT_COMPANY_COUNT = 3`
  companies (cap 5). The Launch screen after onboarding waits for the first
  researched company, not for the whole scan; the other two finish in the
  background and show up on the dashboard.
- **Fit is a floor, never relaxed.** Every shown company passes Stage B
  (`match_fit`: location, seniority, role family, skills) and
  `MIN_MATCH_SCORE = 40` (untuned). A weak fit is rejected as `fit.weak fit`.
  Recent graduates (education `end_date` within two years) count as entry
  level when no work history exists.
- **Widening.** A scan that finds fewer than `INROAD_MATCH_WIDEN_BELOW` (1)
  fitting companies searches a second time with the adjacent roles
  (`services/role_widening.py`). Only the search request widens; the fit
  checks keep reading the profile's own roles. A scan that still finds
  nothing returns up to three suggestions (`services/match_suggestions.py`)
  in words about the profile, never a lowered bar.
- **Replacement.** Up to three spare candidates are kept. A company whose
  research fails is dropped (never left half-saved,
  `companies.delete_if_unresearched`) and the next spare takes its place
  (`pipelines/research_pool.py`, `research_candidate.py`).
  `INROAD_MATCH_RESEARCH_CONCURRENCY` (2) bounds parallel research; a people
  run that finds sourcing at capacity waits up to 5 s.
- **Limits and failover (sourcing).** `LLM_FALLBACK_PROVIDER` makes research
  fall back to a second provider while the first is rate-limited or down
  (`llm/failover_provider.py`, 60 s cooldown, shared call budget).
  Olostep calls pass a Redis gate (`core/olostep_gate.py`): a circuit breaker
  (3 failures, 5 min) and `OLOSTEP_MAX_CALLS_PER_DAY` (0 = no cap).
  Per-user API limits were lowered (research 10/h, scan 5/h) so one person
  cannot use sourcing's shared hourly quota.
- **Server-side first scan.** The first `PUT /api/profile` starts the scan
  (`INROAD_MATCH_START_ON_PROFILE_SAVE`); the browser's own start reuses it.
  One email, "Your first companies are ready", goes out when the first scan
  researched at least one company (`INROAD_MATCH_READY_EMAIL_ENABLED`).
- **Regions.** All chosen relocation regions are searched (they share one
  search, up to eight places). "Anywhere" stands alone: choosing it clears
  the rest, choosing a region clears it, and the API stores it alone.
- **Resume upload** accepts PDF and DOCX only; the picker no longer offers
  legacy `.doc`.
- **Left open.** No Olostep-wide fair share between users beyond the lower
  per-user limits; no in-app notification for "ready"; no "keep looking"
  rescan; Lahore and Dubai markets can still be empty (source shortage).

## Agent-run journeys (2026-12-22)

Decisions, with the detail in `docs/architecture/agentic-journeys.md` and `outreach.md`:

- **Every journey is worked by agents.** The journey's tested search is a required mission the
  planner model can never drop; the model only proposes research sessions beside it. A planner
  failure runs the playbook alone.
- **Live web research is bounded and grounded in code.** One allowance per run (3 rounds, 12
  sessions, 20 searches, 40 page reads, 25 minutes). A finding is kept only when its quote is on a
  page the session read. Search goes through a provider pool in sourcing, Olostep first; other
  providers are one client each, added later.
- **A shared public pool.** Pages we read and the facts and companies in them are kept in
  sourcing (`web_pages`, `web_findings`, `register_discoveries`). Provider result lists are not
  stored. Nothing about a user enters the pool; people a session finds stay with that user's goal.
- **Journeys are decided at runtime.** A fifth journey, `general`, holds goals that fit none of
  the four; the recommender names it. Explore and general goals start an agents plan when made.
- **Agents write outreach.** The Outreach Writer agent writes through the api's brief and submit
  routes; the api's evidence, checker, governor and sending rules are the limits. A message shown
  with a Send card always waits. Automatic follow-ups are a separate switch, off by default.
- **Meet people is cold outreach for now.** Introductions between users come later.
- **Merge order:** sourcing, agents, api, web, docs.

- **A goal change re-plans.** Editing what an explore or general goal is about cancels its unfinished
  plans and starts a new one; a running plan stops before its next round and stores nothing about
  the old goal. A job search or meet people edit while a search runs keeps that search.
- **A new job search goal searches once its profile has the required facts** (roles, how and where
  to work), spending the find-matches allowance. Without them the readiness banner asks first.
- **Next steps on every journey.** Each run stores its suggested next steps; every goal's home shows
  them, and pressing one starts a run on that angle. A list that changed since the page loaded is
  refused.
- **Ask Inroad reads the live web.** A few searches and page reads per turn, reading only addresses
  its own search returned. Once outside text reaches the model in a turn, no more searches after a
  page read, and company research and people lookups are limited to companies from the person's own
  data. Ask can also add a goal on a new path and pause, resume or finish goals, each with a card.
- **The api worker's cron hours are UTC**, so `INROAD_AGENTS_DAILY_REVIEW_HOUR_UTC` means UTC on any
  machine.
