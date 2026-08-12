# Inroad — project overview

One document that explains what this product is, what is built, how it runs
end to end, what it is built with, and why each of those choices was made.
Written so someone joining cold does not have to read the whole codebase to
understand it.

Last updated 2026-08-12. Derived from the code at commit `350e0bc`, not from
a plan. Where a claim below is aspiration rather than shipped code, it says so.

Companion docs:

- `CLAUDE.md` — the enforceable rules (layering, tokens, migrations, git).
- `docs/code-standards.md` — code-level standards (KISS/DRY/YAGNI, types, RLS).
- `docs/design-tokens.md` — the visual system and why the values are what they are.
- `docs/product-identity.md` — the canonical product copy.
- `ROADMAP-PROGRESS-TRACKER.md` — module-by-module build status.

---

## 1. The product

### What it is

Inroad is a job-search tool for people who have decided the job board is a
dead end. Instead of applying into an applicant tracking system and waiting,
you pick companies that actually fit what you want, research them properly,
and send outreach to a person who could actually hire you.

The tagline is the shortest version of the pitch:

> **Get an inroad, not a rejection email.**

### The problem it exists to solve

Applying through a job board puts you in a queue behind a thousand other
applicants, filtered by software before a human sees anything. The alternative
that works — a direct, specific message to a real person, backed by actual
knowledge of the company — is what everyone recommends and almost nobody does,
because doing it properly costs an hour per company. Most of that hour is
research, and most of that research is mechanical: what does this company do,
what has happened to them recently, are they hiring, for what.

Inroad takes the mechanical part down to about a second and keeps the part
that actually differentiates you — the judgment about what is worth mentioning
and how to say it.

### Who it is for

Someone actively job hunting who is willing to write to people directly, and
who wants their research organised rather than scattered across thirty browser
tabs and a spreadsheet.

### The three-step promise

From `docs/product-identity.md`, which is the source for this copy anywhere it
appears:

1. Find companies that actually fit what you want.
2. Research the details worth mentioning, fast.
3. Send outreach that sounds like you, not a template.

Steps 1 and 2 are built. Step 3 is not started (see §11).

### Voice

Direct, plain, engineer-to-engineer. No "leverage," "seamless," "AI-powered,"
"empower." This applies to UI copy, error messages, comments, and commit
messages equally. It is enforced in `CLAUDE.md`, not just suggested.

---

## 2. Where the build actually stands

| Module | What it covers | Status |
|---|---|---|
| 1.1 | Research Fetcher — homepage, news, hiring, in one dossier | Done |
| 1.2 | Dashboard — saved companies, pipeline, per-company profile | Code complete, not deployed |
| 1.3+ | Outreach drafting and sending | Not started |

Nothing is deployed yet. Both apps run locally, both build clean, the backend
test suite is 55 tests and passes without touching the network. The Dockerfile
is written but has never been built (no Docker daemon on the dev machine), so
treat it as unverified.

**Known documentation drift:** `inroad-api/README.md` and
`inroad-web/README.md` were written for an earlier structure and are stale in
places. The backend README still refers to `app/models/` and
`app/services/cache.py` (now `app/schemas/` and `app/db/cache.py`), and the web
README describes a two-route app with a dark palette (now eleven routes and a
warm cream palette). The code and this document are correct; those two READMEs
need a pass.

---

## 3. Repository layout

```
Inroad/
├── inroad-api/              FastAPI backend
│   ├── app/
│   │   ├── main.py          app wiring: routers, middleware, error handlers
│   │   ├── core/            config, auth, logging, error shape
│   │   ├── routers/         HTTP only
│   │   ├── services/        business logic
│   │   ├── schemas/         Pydantic request/response models
│   │   ├── db/              the only layer that touches Postgres
│   │   ├── utils/           pure helpers + the shared httpx client
│   │   └── static/          the original bundled single-page UI
│   └── tests/               55 tests, no network
├── inroad-web/              Next.js 14 frontend
│   ├── app/                 App Router, four route groups
│   ├── components/ui/       design-system primitives
│   ├── components/composed/ feature components, built from ui/
│   ├── lib/                 api client, Supabase clients, domain helpers
│   └── styles/tokens.css    single source of truth for colour/type/spacing
├── supabase/migrations/     every schema change, timestamped, in git
└── docs/                    this file and its companions
```

Two apps, one repo. They deploy separately and talk over HTTP; the monorepo is
for keeping the API schema and its generated TypeScript client in the same
commit, not for coupling the runtimes.

---

## 4. The end-to-end flow, as it works today

### 4.1 Landing → account

A visitor lands on `/`, a marketing page assembled from eleven sections (hero
with a live domain input that runs the real backend, sources, how it works, a
sample dossier rendered with the production card component, a speed
comparison, problem framing, founder credibility, differentiation, FAQ,
footer). The hero input is not a mockup — it calls `GET /api/research`, which
is unauthenticated by design, so a visitor can see the actual product work
before signing up.

Sign-up and sign-in live under the `(auth)` route group: email/password, or
Google OAuth. Both are Supabase Auth. There is also forgot-password and
reset-password.

After authentication, two server routes decide where you land:

- `/auth/callback` — the Google OAuth return. Exchanges `?code` for a session.
- `/auth/confirm` — the email-confirmation and password-recovery link target.
  A `recovery` link is routed to `/reset-password` rather than the dashboard,
  because dropping someone into the app is not what they clicked the link for.

Both then call `resolvePostAuthPath()`, which checks whether a `profiles` row
exists for the user and sends them to `/onboarding` if not, `/overview` if so.
One function, so the two entry points cannot disagree.

### 4.2 Onboarding

A nine-step, one-question-per-screen flow at `/onboarding`: welcome, name,
email (prefilled from the auth session), phone, resume upload, career-arc
document upload (optional), work preference (remote/hybrid/onsite/relocation,
multi-select), target roles (multiple tags), summary.

Uploads go straight from the browser to Supabase Storage, into private
buckets, at the path `{user_id}/{timestamp}-{filename}`. The storage RLS
policies check the first path segment against `auth.uid()`, so a user can only
read and write their own objects. Upload progress is real: the flow uses a raw
`XMLHttpRequest` against the Storage REST endpoint rather than `storage-js`,
because that is the only way to get progress events.

The summary screen writes one `profiles` row via upsert on `user_id`, so a
retry after a failed submit does not collide with a partial row.

Resume *parsing* is not built. The migration stores `resume_parsed_json` as a
null placeholder column for the module that will fill it.

### 4.3 Research — the core loop

The user goes to `/research` and types a domain. Anything reasonable is
accepted: `https://www.Stripe.com/pricing?x=1` normalises to `stripe.com`
before anything else happens.

The backend then runs three independent lookups **concurrently**, each under
its own deadline:

| Tool | What it does | Source |
|---|---|---|
| `fetch_homepage` | GET the homepage, parse title, meta description, first 8 h1/h2s, word count | The company's own site |
| `fetch_news` | Recent headlines | Google News RSS (keyless) |
| `check_hiring` | Is this company hiring, how many roles, sample titles | Greenhouse board API, Lever postings API, else a careers-page keyword probe |

All three are started inside one `asyncio.TaskGroup`, each wrapped in its own
`asyncio.timeout(SERVICE_TIMEOUT)` (default 5s), with a second
`asyncio.timeout(TOTAL_TIMEOUT)` (default 12s) wrapping the whole group as a
backstop. Total wall time is the slowest single call, not the sum. Measured
against `stripe.com`: 2843ms sequential versus 765ms concurrent.

The result is one `CompanyDossier`. **A partial dossier is a success, not an
error.** If the news feed times out, the response is still `200`, `news` is
`null`, `errors` contains `{"news": "timed out after 5s"}`, and `partial` is
`true`. Only malformed input is a 4xx (`422`).

The user sees three cards fill in, a summary line with elapsed time and a
cache badge, and a list of recent runs they can click to re-display without
re-fetching.

### 4.4 Saving to the pipeline

Research and saving are deliberately separate calls. `POST /api/companies`
takes the dossier the user is *looking at* and persists it — what they
reviewed is what gets saved, with no second fetch that could return something
different.

Saving does two writes in one service function, `save_research_result`:

1. Upsert a `companies` row on `(user_id, domain)`. Re-researching a company
   you already have updates that row rather than duplicating it.
2. Insert a `research_runs` row holding the entire dossier verbatim in
   `raw_response`, including `errors` and `news`.

The upsert payload deliberately excludes `stage`, `contacted_at`, and `notes`,
and PostgREST's `merge-duplicates` only overwrites keys that are present. So
re-researching a company you have already contacted cannot reset its pipeline
state.

### 4.5 Working the pipeline

Six pages under `(dashboard)`, all sharing one sidebar and `PageShell`:

| Route | Page | Reads |
|---|---|---|
| `/overview` | KPI cards and pipeline charts | `GET /api/companies/overview` |
| `/research` | Run research, preview, save | `GET /api/research` |
| `/companies` | Table: search, stage filter, sort, paging | `GET /api/companies` |
| `/companies/pipeline` | Six-column stage board | `GET /api/companies` per column |
| `/companies/[id]` | Company profile and research history | `GET /api/companies/{id}` |
| `/settings` | Profile fields and file uploads | Supabase directly |

A company moves through six stages: `researched → contacted → responded →
interviewing → closed`, with `rejected` as the other terminal state. Stage
changes happen from the pipeline board or the profile page; both call the same
`updateCompanyStage` function, so there is one stage-change path on the
frontend, not two.

The first move into `contacted` stamps `contacted_at`. Later re-entries never
overwrite it — the test is "was it already set," never "what was the previous
stage." The Overview page's time-boxed "reached out" number depends on that
being a first-touch timestamp.

The profile page is the record page for a company: identity header with the
stage as an editable control, hiring status, latest research, notes, and the
research history as an audit trail. Re-running research from there is three
calls (`POST /api/companies/research` → `POST /api/companies` → re-read
`GET /api/companies/{id}`), because the save returns only the company row and
the page also needs the run it just wrote. Notes save on an explicit button,
not on blur.

---

## 5. Data model

Two user-data tables plus `profiles`. All three carry a non-nullable `user_id`
from their first migration, all three have RLS enabled with policies scoped to
`auth.uid() = user_id`.

### `profiles`

One row per user, written by onboarding, edited from Settings. Name, email,
phone, storage paths for the resume and career-arc document,
`resume_parsed_json` (null placeholder), `work_preference` (enum array),
`target_roles` (text array). An `updated_at` trigger keeps that column honest
without relying on callers.

### `companies` — current state

One row per company per user, unique on `(user_id, domain)`. Holds the
flattened dossier fields (`homepage_url/title/description`, `is_hiring`,
`open_roles`, `hiring_source`, `careers_url`, `sample_roles`) plus the
pipeline fields (`stage`, `contacted_at`, `notes`).

Two things about this table that are easy to get wrong:

- **`open_roles = null` means "could not determine" and is distinct from
  `0` ("counted, none open").** Never coerce one into the other. The UI phrases
  them differently everywhere, via `describeHiring()` in `lib/companies.ts`.
- **`contacted_at` is first-touch only**, as described above.

`stage` and `hiring_source` are CHECK-constrained, and indexes exist on
`(user_id, stage)`, `(user_id, contacted_at)`, `(user_id, created_at)` — the
three access patterns the pipeline board, the Overview "reached out" card, and
the Overview trend chart actually use.

### `research_runs` — history

One row per research call, with `raw_response` as jsonb plus `partial`,
`from_cache`, `elapsed_ms`. `companies` is current state; this is the audit
trail. The two are written together in exactly one place, and a research run
never touches `stage`, `contacted_at`, or `notes`.

### The other history

`GET /api/research/history` is **in-process memory**, capped at
`HISTORY_LIMIT` (20), and empties on backend restart. It has nothing to do
with the `research_runs` table, which is the durable history. Do not confuse
the two.

---

## 6. The API surface

| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /health` | none | Liveness, plus the active timeout config |
| `GET /` | none | The original bundled single-page UI |
| `GET /docs`, `/openapi.json` | none | Interactive docs and the schema the TS client is generated from |
| `GET /api/research` | none | Run the three checks. Preview only, saves nothing |
| `GET /api/research/history` | none | Recent runs from in-process memory |
| `GET /api/companies` | bearer | Paged list, with search, stage filter, sort |
| `POST /api/companies` | bearer | Save a dossier: upsert company + insert research run |
| `POST /api/companies/research` | bearer | Authenticated research call, still saves nothing |
| `GET /api/companies/overview` | bearer | Aggregates for the Overview page |
| `GET /api/companies/{id}` | bearer | Company row, latest dossier, run count, recent runs |
| `PATCH /api/companies/{id}` | bearer | Notes |
| `PATCH /api/companies/{id}/stage` | bearer | Stage, with the `contacted_at` stamp |

Stage and notes are separate endpoints on purpose: a stage change has a side
effect on `contacted_at` that a general field update must not have.

Every error, from any source, comes back in one shape:

```json
{ "error": { "code": "company_not_found", "message": "Company not found", "details": {} } }
```

`main.py` registers four handlers (`AppError`, Starlette HTTP exceptions,
validation errors, unhandled exceptions) that all render into that shape, so
the frontend has one thing to parse.

---

## 7. Architecture rules

These are enforced in `CLAUDE.md`, not stylistic preferences.

### Backend: four layers

- **`routers/`** — HTTP only. Parse request, call a service, return a response.
  No business logic, no direct DB calls.
- **`services/`** — business logic. Should not know it is running behind FastAPI.
- **`schemas/`** — every request and response gets a Pydantic model. Nothing
  crosses a router boundary without one.
- **`db/`** — the only layer allowed to touch Postgres. Services call `db/`,
  never the reverse. Routers never touch `db/` directly.
- **`core/`** — config, logging, auth verification.

The disambiguator: does it know about HTTP? `routers/`. Does it know about
SQL? `db/`. Otherwise `services/`.

### Frontend: two tiers

- **`components/ui/`** — design-system primitives (Button, Input, Badge…). The
  only components allowed to touch raw design tokens.
- **`components/composed/`** — feature components, built entirely from `ui/`
  primitives. They own data fetching and hand plain props down. Never a
  hardcoded colour, spacing value, or font size.

A `ui/` component that imports the API client is a bug, not a shortcut.

### Design tokens

`inroad-web/styles/tokens.css` is the single source of truth for colour, type,
and spacing. No raw hex, no arbitrary pixel value, no inline font declaration
anywhere else. `tailwind.config.ts` maps token names onto those custom
properties, and every value in it is a `var(--*)`, never a literal. If a
needed token does not exist, it gets added to `tokens.css` first.

### Database

Every schema change is a timestamped migration file in `supabase/migrations/`,
committed to git. Never a change through the Supabase dashboard. Every table
holding user data gets `user_id` and RLS in the same migration that creates it,
not a follow-up. Service-layer queries also filter by `user_id` explicitly —
RLS is the backstop, not the only line of defence.

### API client

The frontend calls the backend exclusively through
`inroad-web/lib/api-client/`. No hand-written `fetch()` to the backend, ever.
`schema.d.ts` is generated from `/openapi.json` and committed; regenerate with
`npm run generate-api-client` whenever a route or model changes. `client.ts` is
the hand-written typed wrapper and is the only file in that folder meant to be
edited.

---

## 8. Backend tech stack, and why

| Choice | Version | Why this and not something else |
|---|---|---|
| **Python 3.11+** | 3.12 in the Dockerfile | Hard requirement, not a preference. `asyncio.TaskGroup` and `asyncio.timeout` — the two primitives the whole research orchestrator is built on — do not exist before 3.11. macOS system Python (3.9) will not run this. |
| **FastAPI** | ≥0.115 | Async-native, so the concurrent fan-out is the natural way to write it rather than something bolted on. It also generates OpenAPI from the Pydantic models automatically, which is what the frontend's typed client is generated from — that single fact removes a whole class of frontend/backend drift bugs. |
| **Pydantic v2** | ≥2.9 | Validation at the boundary and the response contract are the same object. v2 for speed and for `model_copy`, which the cache relies on. |
| **httpx** | ≥0.27 | The only mainstream async HTTP client with a real `MockTransport`. That is why the test suite can exercise the actual service code with a fake socket instead of monkeypatching the functions under test. |
| **BeautifulSoup4** | ≥4.12 | Homepage HTML is arbitrary and frequently malformed. A forgiving parser is the right tool; a strict one would fail on real sites. |
| **PyJWT[crypto]** | ≥2.9 | Verifies Supabase JWTs against the project's JWKS endpoint rather than a shared secret, so nothing has to hold a signing key. |
| **python-dotenv** | ≥1.0 | Loads `.env` resolved relative to the config file, not the working directory, so uvicorn starts identically from `inroad-api/` or the repo root. |
| **pytest + pytest-asyncio** | ≥8.3 / ≥0.24 | `asyncio_mode = auto`, so async tests need no decorator noise. |
| **Docker (`python:3.12-slim`)** | — | The deployment artifact. Non-root user, `$PORT` expanded in shell form because Render/Fly/Railway inject it. Written, not yet built. |

Deliberately **not** used: no ORM (PostgREST over HTTP is the whole DB layer —
see below), no Celery or queue, no Redis, no vector DB, no tracing stack, no
LLM calls anywhere yet. `CLAUDE.md` bans adding those ahead of the feature
that needs them.

### Why PostgREST instead of an ORM or a Postgres driver

`app/db/companies.py` talks to Supabase's PostgREST endpoint over HTTP,
forwarding the **caller's own bearer token**. That means Postgres evaluates
`auth.uid()` as the actual end user and RLS does the row scoping — the backend
never holds a service-role key that could read everyone's data. An ORM with a
pooled service-role connection would move that entire security boundary into
application code. Every query also filters `user_id` explicitly, so even a
misconfigured key would still be scoped.

The cost is honest: pagination is `Range` headers and `Prefer: count=exact`,
and a page past the end returns `416` rather than an empty `200` (handled, not
an error). That is a small amount of protocol knowledge in one file, traded
for not owning authorization logic.

### Three backend design decisions worth understanding

**The catch-all in `_run_tool` is load-bearing, not lazy.** `TaskGroup` cancels
every sibling the moment one child raises. Swallowing the exception per tool is
exactly what converts "one lookup broke" into a partial dossier instead of no
dossier. `asyncio.CancelledError` is deliberately re-raised so real teardown
still works.

**There are two timeout layers, and the second is not redundant.**
`asyncio.timeout` can only fire at an `await` point, so a tool that blocked the
event loop without yielding would sail past its own budget. `TOTAL_TIMEOUT`
wraps the entire group as a backstop.

**A cache hit returns a copy, not the stored object.** `from_cache` is set via
`model_copy`, because the cached dossier is shared with every future hit and
with the history log. Flipping the flag in place would corrupt both. Partial
dossiers are cached too — retrying a dead site on every request for an hour is
worse than briefly serving one with its `errors` map filled in. Cache hits are
not recorded as history entries, so three requests for one domain in an hour
show up as one run.

### Known limitations, stated rather than hidden

The cache and the in-process history live in process memory. Both reset on
restart (every file save under `--reload`). Neither is shared between workers,
so `--workers 4` gives four independent caches and four partial histories. The
cache is bounded by distinct domains within the TTL, not by memory. Fine for a
single-user tool; not fine for an open endpoint. `cache.py` and `history.py`
are separate modules precisely so swapping either for Redis is a contained
change.

Also absent on purpose: no rate limiting, no `robots.txt` handling, no
cache-invalidation endpoint (wait out the TTL or restart). Hiring detection is
a heuristic — reliable for Greenhouse and Lever, keyword-matching for
everything else, and it will miss companies on other ATS platforms.

---

## 9. Frontend tech stack, and why

| Choice | Version | Why this and not something else |
|---|---|---|
| **Next.js 14, App Router** | ^14.2 | Route groups (`(auth)`, `(marketing)`, `(dashboard)`, `(onboarding)`) let four completely different layouts coexist without a URL prefix. Middleware is what keeps the Supabase session cookie fresh, which Server Components cannot do alone. Server Components handle the auth gate before a page renders. |
| **React 18.3** | pinned | Whatever Next 14 is built against. No experimental features in use. |
| **TypeScript 5.5, strict** | pinned | Strict mode stays on. No `any` without a written reason. `lib/types.ts` mirrors the Pydantic models field for field, with `X \| null` rather than `X?` — Pydantic serialises the key and sets it null, so a *missing* key would be a bug and the type should say so. |
| **Tailwind 3.4** | pinned | Every colour, size, radius and shadow in `tailwind.config.ts` is a `var(--*)` pointing at `tokens.css`. The token rule is enforceable in review because a hex value in a component is visibly wrong. |
| **`@supabase/ssr` + `supabase-js`** | ^0.12 / ^2.112 | Auth, Storage, and direct table reads for profile data. Cookie-based sessions that work across middleware, Server Components, and the browser. |
| **`openapi-fetch` + `openapi-typescript`** | ^0.17 / ^7.13 | The typed client. `schema.d.ts` is generated from the backend's `/openapi.json`; `client.ts` is a thin hand-written wrapper on top. If a backend route changes shape, `client.ts` stops type-checking — that is the point. |
| **Recharts** | ^2.15 | The one dependency added purely for the Overview page's charts. Everything else on that page is components already in `ui/`. |
| **`next/font/google`** | built in | Plus Jakarta Sans (display) and Inter (body), self-hosted at build time. No CDN link tag, no layout shift. Plus Jakarta rather than Geist only because Geist is not in this Next version's bundled font data. |

Deliberately **not** used: no state library, no data-fetching library, no UI
kit, no form library. Page-level `useState` plus the typed client is the entire
data layer, and at this size a second one would be overhead, not leverage.
There is also no client-side cache — the backend already has a TTL cache and
reports `from_cache`, and a second cache here would make that badge lie.

### Auth is gated in three places, on purpose

1. **`middleware.ts`** runs on every request: refreshes the session cookie and
   redirects signed-out users away from gated prefixes before a page renders.
   This is the fast path.
2. **`app/(dashboard)/layout.tsx`** calls `supabase.auth.getUser()` — not
   `getSession()`, because `getUser()` re-validates against Supabase Auth
   instead of trusting whatever the cookie claims. No route below re-checks;
   they all rely on this layout.
3. **RLS in Postgres** is the backstop that does not depend on any frontend
   code being correct.

### Frontend decisions worth understanding

**A partial dossier renders as a result, not an error screen.** The client
only rejects on transport failure and 4xx/5xx. A source that came back empty is
one card in the failed state next to two that worked, and the profile page
names which sources failed and why, rather than letting missing fields read as
"nothing to report."

**The three cards land together, and the UI says so.** They genuinely run
concurrently on the server, but the endpoint replies once, after the slowest
finishes. Staggering them in the UI would mean inventing timings the API never
sent, so there is one line of copy under the cards explaining it instead. Real
per-source arrival needs streaming, which is a backend change first.

**Relative timestamps come from `localStorage`, because a dossier has no
timestamp.** `lib/api.ts` records when *this browser* last fetched a domain
live. A history row from another session says "earlier" rather than inventing
a number.

**Reduced motion is handled by landing on the finished state.** The global rule
in `globals.css` collapses every animation to a single 0.01ms pass, which
leaves each SVG path fully drawn — that is exactly the converged picture, so
nothing has to be re-specified for it.

**`ResultCard` is shared between the marketing page and the dashboard.** The
landing page's sample dossier and the live results are the same component with
different props, so the preview cannot drift away from the real thing.

---

## 10. Testing and quality gates

**Backend: 55 tests, no network touched.** `test_services.py` drives a real
`httpx.AsyncClient` over an `httpx.MockTransport`, so the service code runs
exactly as it does in production and only the socket is fake.

`test_research.py` is the file that makes the README's performance claims
falsifiable:

| Test | What breaks it |
|---|---|
| `test_all_three_tools_run_concurrently` | Three 0.30s tools must finish under 0.60s. Awaiting in sequence lands at ~0.90s and fails. |
| `test_one_failing_tool_does_not_take_down_the_others` | Deleting the `except Exception` in `_run_tool` makes `TaskGroup` cancel the siblings, and this fails. |
| `test_hanging_tool_is_cut_off_at_its_own_budget` | A tool that sleeps 30s must be abandoned at 0.2s while the other two return. |
| `test_overall_timeout_backstops_a_tool_that_ignores_its_budget` | Proves the second timeout layer independently of the first. |
| `test_second_call_within_ttl_skips_all_http` | Counts calls per tool. A cache that returns the right answer but still refetches fails here. |
| `test_all_three_failing_still_returns_a_dossier` | `run_research` must never raise, whatever the tools do. |

`test_companies_service.py` covers the two data rules that are easy to break:
`contacted_at` is stamped once and never on re-entry, and `open_roles: null` is
preserved rather than coerced to zero. `test_companies.py` covers auth
rejection and that one user cannot load another's company by guessed id.

**Frontend:** no test suite yet. `npm run build` (which type-checks) and
`npm run typecheck` are the gates. This is a real gap, not a decision.

**Before every commit,** per `CLAUDE.md`: run the relevant test or build check,
confirm no `.env` or credential is staged, confirm no debug `print()` or
`console.log()` was left behind. If the backend changed, confirm
`/openapi.json` still reflects reality — it is what the frontend's client is
generated from.

---

## 11. What is not built

Not started, and intentionally so until the feature that needs them exists:

- **Outreach (module 1.3+)** — drafting, sending, tracking replies. This is the
  third step of the product promise and the largest remaining piece.
- **Company discovery** — "find companies that fit" is currently the user
  typing a domain. Matching against the profile's target roles and work
  preference is not built.
- **Resume parsing** — the file is stored, `resume_parsed_json` is a null
  placeholder column waiting for it.
- **Streaming research results** — each card landing as its own source
  finishes, instead of all three at once.
- **Deployment** — nothing is live. Backend targets a container host (Render,
  Fly, Railway); frontend targets Vercel with root directory `inroad-web`.
  Note that `NEXT_PUBLIC_*` variables are inlined at build time, so changing
  the API URL means rebuilding, not restarting. The backend's `ALLOWED_ORIGIN`
  must be set to the deployed frontend origin or the browser blocks every call.

Explicitly banned from being added ahead of their feature, per `CLAUDE.md`:
message queues, background job runners, vector databases, a tracing stack
beyond structured logging, multi-mailbox email infrastructure, billing.

---

## 12. Running it locally

Backend (Python 3.11+, 3.12 recommended):

```bash
cd inroad-api
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # fill in SUPABASE_URL and SUPABASE_ANON_KEY
uvicorn app.main:app --reload --port 8000
pytest                        # 55 tests
```

Frontend (Node 18.17+):

```bash
cd inroad-web
npm install
cp .env.example .env          # NEXT_PUBLIC_API_URL + the same Supabase project
npm run dev
```

**Open `http://localhost:3000`, not `http://127.0.0.1:3000`.** Browsers treat
those as different origins and the backend allows only the first, so the
numeric spelling gets every call blocked while the page itself loads fine. A
blocked origin and a backend that is not running look identical from the
browser, which is why the client's error message names both possibilities
instead of guessing.

The backend and frontend must point at the **same** Supabase project: the
frontend authenticates the user, and the backend verifies that user's JWT
against the same project's JWKS before forwarding it to PostgREST.
