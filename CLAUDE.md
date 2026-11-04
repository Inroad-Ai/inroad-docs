# CLAUDE.md

This file defines how you work in this repository. Read it before making any
change. If something you're about to do conflicts with this file, stop and
follow this file, or ask if the conflict seems like it should override these
rules.

## What this project is

Inroad. A platform for people job hunting who have decided the job board is a
dead end: build a profile once, and the platform finds companies that fit,
researches each one properly, and drafts outreach that sounds like a real
person did the homework. Six repos, under the `Inroad-Ai` GitHub org:

- `inroad-api` — FastAPI backend plus its arq worker: users, auth, profile
  and resume, personalized workflows (matching and ranking, saved companies,
  outreach, Gmail, Apollo/Hunter enrichment). The only API the web calls.
- `inroad-web` — Next.js frontend (App Router). Talks only to `inroad-api`.
- `inroad-admin` — private Next.js operations console. Talks only to the
  separately deployed, feature-flagged admin instance of `inroad-api`; its
  session is HttpOnly and all API calls happen on the server.
- `inroad-sourcing` — FastAPI service plus its arq worker that reads the
  outside world: company discovery, crawling, Olostep, LLM extraction with
  evidence, ATS job boards, public people, news and signals. Owns the
  `sourcing` Postgres schema with its own Alembic migrations. Never holds
  user data. Called by `inroad-api`, and by `inroad-intelligence` for the
  signal feed only, each with an Ed25519 service token.
- `inroad-intelligence` — FastAPI service plus its arq worker, port 8002:
  matching and recommendation. Today the opportunity feed: reads sourcing's
  public signal feed, scores it against opted-in users' profile snapshots,
  keeps matches with their reasons. Owns the `intel` schema. Called only by
  `inroad-api`; calls only `inroad-sourcing`.
- `inroad-docs` — this repo: rules, architecture docs, local full-stack setup

This repo holds no application code. Its job is to be the shared source of
truth the other repos' own `CLAUDE.md` copies point back to: architecture
rationale, code standards, and process that applies across all of them.
Anything specific to one repo (CI, pre-commit hooks, `docker-compose.yml`,
the malware scanner, PR templates) lives in that repo instead, not here.

`docs/architecture/system-architecture.md` is the current-state reference
for how the services fit together: who owns what, how a request moves
through them, where data lives, and the service-token boundary.
`docs/architecture/sourcing-migration.md` has the migration detail, flags
and open gaps.

Reference `docs/project-overview.md` for the full architecture rationale,
including why each piece of the stack was chosen over its alternatives. This
file is the enforceable rules version of that doc. If the two ever disagree,
`project-overview.md` is wrong or stale, flag it, don't just follow whichever
one is more convenient.

`docs/code-standards.md` holds the code-level standards: KISS/DRY/YAGNI, one
file one job, the six-layer backend split, pipeline node and arq job
conventions, hooks and utils organization, naming, error handling, types,
pagination, and the checklist to run before calling anything done. Read it
before writing any code, not just at the start of the project, before every
task.

## How we work

Step by step. One piece finished properly beats several pieces half-built.
Don't start a second piece of work before the current one is committed and
passing its tests.

`project-overview.md` is the project's memory across sessions, not a
one-time planning doc. If a session in `inroad-api`, `inroad-web` or
`inroad-sourcing` makes a real architectural decision, adds a table,
changes an API shape, picks a library that wasn't already listed, that gets
written back into this repo's `project-overview.md` before the session ends. An undocumented decision did
not happen as far as the next session is concerned. Don't let the document
drift stale while the code moves on.

If a plan for the current session would contradict something already
decided in `project-overview.md`, stop and say so explicitly instead of
quietly building the new thing. Reversing a prior decision is fine, doing it
silently is not.

## Repo reference

| Repo | Purpose | Notes |
|---|---|---|
| `inroad-api` | FastAPI backend + arq worker, users and personalized workflows | Six-layer structure applies, see Architecture rules below. The only API the web calls |
| `inroad-web` | Public Next.js frontend | Two-tier component structure applies. Talks only to `inroad-api` |
| `inroad-admin` | Private Next.js operations frontend | Same two-tier UI rules; server-side calls only to admin `inroad-api` deployment |
| `inroad-sourcing` | FastAPI service + arq worker for public company data | Same layer split (`api/` in place of `routers/`), see its own `CLAUDE.md`. Owns the `sourcing` schema, holds no user data, called by `inroad-api` (and `inroad-intelligence` for the signal feed) with a service token |
| `inroad-intelligence` | FastAPI service + arq worker for matching (the opportunity feed) | Same layer split as sourcing, see its own `CLAUDE.md`. Owns the `intel` schema; holds a minimal profile snapshot only for opted-in users. Design: `docs/architecture/opportunity-feed.md` |
| `inroad-docs` (this repo) | Rules, docs, local full-stack setup (`local/`) | No application code lives here |
| `inroad-api`'s `alembic/versions/` | All `inroad-api` schema changes, as files | Never edit schema directly against the database, and `Base.metadata.create_all` is never called anywhere, migrations are the only path |
| `inroad-sourcing`'s `alembic/versions/` | All `sourcing` schema changes, as files | Same rule. Its migrations touch only the `sourcing` schema, never another service's |
| `inroad-intelligence`'s `alembic/versions/` | All `intel` schema changes, as files | Same rule, `intel` schema only |
| `docs/architecture/` (this repo) | `system-architecture.md` (current state), `sourcing-migration.md` (migration detail, flags, gaps), `opportunity-feed.md` (signals matched to users, intelligence) | Read before changing anything that crosses a service boundary |
| `docs/` (this repo) | Project overview, code standards, design tokens, any other reference material | Read before writing code that touches architecture or design |
| `CLAUDE.md` | This file | Canonical copy lives here; every application repo, including `inroad-admin`, carries a repo-scoped copy that must stay consistent with this one |

## Architecture rules, non-negotiable

**Backend, six-layer split (`inroad-api`'s `app/`):**
- `routers/` — HTTP only. Parse request, call a service, return response. No
  business logic. No direct DB calls. No long-running work happens inside a
  request, a route that kicks off a research or outreach run creates a job
  and returns immediately.
- `services/` — business logic. Should not know it's running behind FastAPI.
- `pipelines/` — LangGraph graph definitions and nodes for the research and
  outreach agents. A node calls a service or the shared LLM provider
  interface, never Postgres or Olostep directly.
- `schemas/` — every request/response gets a Pydantic model here. Nothing
  crosses a router boundary without one.
- `db/` — the only layer allowed to touch Postgres directly. Services call
  db/, never the reverse. Routers never touch db/ directly. Every query here
  against a user-data table filters by `user_id` explicitly, no exceptions,
  this is the actual authorization boundary (see Database rules).
- `core/` — config, logging, auth verification, the shared `BaseLLMProvider`
  interface.

If you're unsure which layer something belongs in: does it know about HTTP?
routers/. Does it know about SQL? db/. Does it define a graph or a node?
pipelines/. Otherwise, services/.

**Frontend, two-tier components (`inroad-web`'s `components/`):**
- `ui/` — design-system primitives only (Button, Input, Card, etc). The only
  components allowed to reference raw design tokens directly.
- `composed/` — feature components, built entirely out of ui/ primitives.
  Never hardcode a color, spacing value, or font size here, use ui/
  primitives and their existing props.

## Design tokens

`styles/tokens.css` in `inroad-web` is the single source of truth for color,
type, and spacing. Never write a raw hex value, arbitrary pixel value, or
inline font declaration anywhere else in the codebase. If a needed token
doesn't exist yet, add it to tokens.css first, then use it, don't work
around it with a one-off value.

## Database rules

- PostgreSQL only, accessed through SQLAlchemy 2.0 async plus asyncpg.
- Every schema change is a migration file in the owning repo's
  `alembic/versions/` (`inroad-api` for its tables, `inroad-sourcing` for
  the `sourcing` schema), committed to git. Never a manual change against
  the database, and `Base.metadata.create_all` is never called anywhere,
  migrations are the only path from empty schema to current schema.
- Each service reads and writes only its own tables. No cross-service
  foreign keys, and no service reads another's tables for convenience;
  data crosses a service boundary only through that service's API.
- Every `inroad-api` table holding user data has a non-nullable `user_id`
  column from its first migration, not added later. `sourcing` tables hold
  public company data only and have no `user_id`: no resume, profile text,
  saved companies or per-user enrichment ever goes there.
- There is no Row Level Security backstop in this architecture. The
  database itself does not enforce who can read what, the service and db
  layers do. That means every query in `inroad-api`'s `db/` against a
  user-data table filters by `user_id` explicitly, with no exceptions. A query missing that
  filter is a security bug, not a style issue, treat it as one in review.
- `research_runs`, `pipeline_runs`, and `pipeline_steps` exist from the
  first migration that needs a background job, not added after the fact.
  Every LangGraph run writes to these as it executes, not just at
  completion.

## Secrets

- The JWT signing secret and the Fernet encryption key are two independent
  secrets, generated separately. Never derive one from the other. A leak of
  one must not compromise the other.
- The Ed25519 service-token signing keys are further independent secrets,
  one per calling service: `inroad-api`'s (verified by `inroad-sourcing`
  and `inroad-intelligence`) and `inroad-intelligence`'s own (verified by
  `inroad-sourcing`). Each private key stays in its own service; a callee
  holds only public keys (`SERVICE_AUTH_TRUSTED_ISSUERS`).
- Real secrets live in `.env` only, never committed. See "What's tracked vs
  local only" below.

## LLM and pipeline rules

- Within `inroad-api`, one interface, `BaseLLMProvider`, for all model
  calls (resume parsing, outreach drafts, and the legacy research and
  match-discovery paths). Any LangGraph node that needs a model call goes
  through it. Never call the OpenAI or Anthropic SDKs directly from a node
  or a service, that's how a codebase ends up with two generations of
  client code doing the same job.
- Research extraction LLM calls live in `inroad-sourcing`, behind its own
  provider interface (`StructuredLLMProvider`, Gemini or Anthropic via
  `LLM_PROVIDER`). Every billable request there, retries included, is
  reserved against the run's `LLMCallBudget` before it is sent, with
  per-request token caps. The sourcing-backed research path makes no model
  call in `inroad-api`. See `docs/llm-providers-flow.md`.
- Resume parsing always runs on the platform key, on
  `RESUME_PARSE_LLM_PROVIDER` (default `gemini`, so `GEMINI_API_KEY` must be
  set). It is never routed to a user's key.
- Outreach drafting may run on a user's own provider key (OpenAI, Gemini,
  Groq or ModelScope), resolved per request by
  `services/llm_resolver.require_llm_provider(purpose)` in `inroad-api`.
  The key is stored Fernet-encrypted in `connections` and is write-only;
  `llm_assignments` maps it to a purpose. A deleted key falls back to the
  platform default. A rejected key is marked `invalid` and every later call
  fails with `llm_user_key_rejected` until the user fixes it; rate limits
  and refused requests on a user key get their own codes. None of these ever
  retry on the platform key. Shared sourcing research never holds a user
  key.
- Retries on LLM calls go through tenacity with exponential backoff, not a
  hand-rolled retry loop.
- Long-running pipeline work (research, outreach drafting) runs as an arq
  job, triggered either on demand from a router or on a schedule via arq's
  cron support. It never runs inline inside an HTTP request.
- Resume files are never written to storage. Extract text in process
  (pdfplumber or python-docx), parse into structured fields with the LLM,
  validate against a Pydantic model, discard the file and the raw text.
  Only the validated structured object gets persisted.

## Email

- Gmail API via OAuth with the `gmail.send` scope. Never SMTP with app
  passwords, that path is explicitly rejected, see `project-overview.md`
  for why.

## API client

The frontend calls the backend exclusively through the generated typed
client in `inroad-web`'s `lib/api-client/`. Never hand-write a `fetch()`
call to the backend. If the client is out of date after a backend change,
regenerate it (`pnpm generate-api-client` or equivalent) against the
`inroad-api` repo's `/openapi.json`, don't work around a stale client with
a manual fetch call.

## Naming conventions

- Python: snake_case, files and variables.
- TypeScript/React: PascalCase for components, camelCase for functions and
  variables, kebab-case for file names inside `app/` routes.
- Database: snake_case, plural table names (`profiles`, `research_runs`,
  `pipeline_steps`).
- Env vars: `INROAD_` prefix for anything custom.

## What not to build without being asked

The following are already decided and in scope, they are not exceptions to
ask about: arq and Redis for background jobs, LangGraph for pipeline
orchestration, pgvector for matching. Build these as part of the feature
that needs them.

Still out of scope until a specific, evidenced reason says otherwise:
step-level workflow durability tools (Inngest, Temporal, or a hand-rolled
per-step retry system beyond what arq's job-level retry gives you), Apache
Tika or any second resume-parsing path, a second LLM client implementation
alongside `BaseLLMProvider` in `inroad-api` (sourcing's extraction
providers are its own, see LLM and pipeline rules), self-hosted
infrastructure of any kind (database, Redis, object storage), multi-mailbox or shared email-sending
infrastructure beyond a single user's own Gmail OAuth connection, a tracing
stack beyond structured logging plus the `pipeline_runs` / `pipeline_steps`
tables, splitting `inroad-web`'s marketing route group into its own repo.
Don't add infrastructure ahead of the feature that needs it.

## Ambiguity

If a requirement is genuinely unclear, or a decision would lock in something
structural (a new top-level folder, a new repo, a new dependency, a new
external service), ask before proceeding rather than guessing. Small
implementation details don't need to be asked about, pick the reasonable
default and note the assumption.

## Testing

Run the existing test suite before committing. Tests exercise real service
and pipeline code against a fake socket, `httpx.MockTransport`, never the
real network and never a manual live-API script run by hand. A test file
that only works when run manually against a live API key is not part of the
suite.

If you changed backend code (in `inroad-api`), confirm `/openapi.json` still
reflects reality, it's what the frontend's typed client is generated from.
If you changed the sourcing research result (dossier v2), update the shared
contract fixture in both `inroad-sourcing/tests/contract/` and
`inroad-api/tests/contract/` together.
If you changed frontend code (in `inroad-web`), confirm `next build`
succeeds with zero broken imports before committing.

## What's tracked vs local only

Tracked in git, every one of these must exist in the right repo:
- All source code in `inroad-api`'s and `inroad-sourcing`'s `app/`, and
  `inroad-web`'s `app/`, `components/`, `lib/`, `styles/`
- `inroad-api`'s and `inroad-sourcing`'s `alembic/versions/` (every
  migration file, always)
- This repo's `docs/` and `local/`
- `.env.example` in `inroad-api`, `inroad-sourcing` and `inroad-web` (the
  template, with placeholder values, never real secrets)
- `Dockerfile` and `docker-compose.yml` (in `inroad-api` and
  `inroad-sourcing`), their `pyproject.toml` and `uv.lock`, `package.json`, `pnpm-lock.yaml`, config
  files (`tailwind.config.ts`, `next.config.js`, `pytest.ini`,
  `alembic.ini`, etc) in their respective repos
- `CLAUDE.md`, `README.md` in every repo

Never tracked, local only, confirm these are in `.gitignore` in
`inroad-api`, `inroad-sourcing` and `inroad-web` before the first commit:
- `.env` (the real one, with real values, actual secrets)
- `.venv/`, `__pycache__/`, `.pytest_cache/` (inroad-api, inroad-sourcing)
- `node_modules/`, `.next/` (inroad-web)
- Any generated file that gets rebuilt from source, `lib/api-client/`
  generated output can go either way, decide once and be consistent, but if
  it's committed, it must be regenerated and re-committed whenever the
  backend schema changes, don't let a stale generated client sit in git
  while the source of truth has moved on

Before the first commit in any repo, run `git status` and
confirm nothing in the "never tracked" list above shows up as staged. If
`.env` ever gets accidentally committed, that's not something to fix with a
follow-up commit, the secret is already in git history at that point, flag
it immediately rather than quietly patching forward.

## Git workflow

Commit after every completed fix or change, not in one large batch at the
end of a session. Each commit should represent one logical, working change;
the repo should be in a working state at every commit, not just at the end.
A change that spans `inroad-api` and `inroad-web` (a new endpoint plus the
UI that calls it) is a commit in each repo, not one commit pretending to
span both.

Before every commit:
1. Run the relevant test/build check (see Testing above).
2. Confirm no `.env` file, secret, or credential is staged.
3. Confirm no debug `print()` / `console.log()` statements were left in.

Commit message rules:
- Plain, direct, written like an engineer describing what changed and why,
  not like generated documentation.
- Format: short imperative summary line (under ~60 chars), blank line, then
  1-3 sentences of context if the change isn't self-explanatory. No summary
  line needed to restate the obvious.
- No em-dashes. No emojis. No exclamation points.
- Never include any reference to Claude, Anthropic, AI, "generated," or any
  tool attribution anywhere in the commit message. No "Co-Authored-By"
  trailer referencing an AI. Commit messages read exactly as if a human
  engineer wrote them, because they should.
- Bad example: "feat: add routers layer 🤖 Generated with Claude Code"
- Good example: "restructure backend into routers/services/schemas/db layers"

Push after each commit unless told otherwise, don't let work sit unpushed
across a session.

## Code comments

`docs/code-standards.md` §8 covers what a comment should say (why, not
what). This covers how many and how long, which is the part that actually
goes wrong.

**The default is no comment.** Clear names and small functions are the
first tool; a comment is what's left when those genuinely can't carry the
meaning. Adding a comment to every block is not thoroughness, it's noise,
and it ages badly because nobody updates it.

Write one only when not knowing the fact would cause a bug, or would lead
someone to "fix" correct code into broken code. Concretely, that's:

- A non-obvious constraint in a library or the runtime (an ORM flag that
  has to be set, a function that signals by throwing, a type the migration
  tool won't generate).
- Why a simpler-looking approach was rejected here.
- Why a value that looks arbitrary is that value.
- Why an error is swallowed or treated as recoverable.

**Keep it to one or two lines.** If the explanation needs a paragraph, it
is design rationale, not a comment. It goes in `project-overview.md`, and
the code gets a one-line pointer at most.

Do not write:

- Comments that restate the code, the function name, or the type
  signature.
- Module or function docstrings that describe the obvious ("business
  logic for X", "HTTP layer for Y", "routers stay thin and call these").
  A module with a self-evident name needs no docstring.
- Migration or phase history in code ("Phase 4: this moved off Supabase").
  That is what `project-overview.md`'s build log is for. Code describes
  how things are now, not how they got here.
- Apologetic, tentative, or chatty asides. A comment is a technical
  statement, written in the same register as the Voice section below.

If a comment is doing real work, keep it even in a diff that's otherwise
comment-free. Trimming is about removing noise, not hitting a quota.

## Voice, when writing user-facing copy or code comments

Direct, plain, not corporate. No "leverage," "seamless," "revolutionize,"
"AI-powered," "empower." Write like an engineer explaining something to
another engineer. This applies to UI copy, error messages, comments, and
commit messages alike.
