<p align="center">
  <img src="docs/assets/inroad-logo.svg" alt="Inroad" width="280" />
</p>

<h3 align="center">Inroad</h3>

<p align="center">
  A job search platform that replaces the job board with a pipeline.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/status-private-lightgrey" alt="Private repository" />
</p>

---

Build your profile once. Inroad matches you to companies that actually fit,
researches each one in depth, and drafts outreach grounded in that
research, not a template with the company name swapped in.

The active product is split across six service/documentation repositories under the
[Inroad-Ai](https://github.com/Inroad-Ai) org:

| Repo | What it is |
| --- | --- |
| [`inroad-api`](https://github.com/Inroad-Ai/inroad-api) | FastAPI backend + arq worker (port 8000): users, auth, profile and resume, personalized matching and ranking, saved companies, outreach and Gmail, Apollo/Hunter enrichment. The only API the web calls |
| [`inroad-web`](https://github.com/Inroad-Ai/inroad-web) | Next.js frontend, App Router (port 3000). Talks only to `inroad-api` |
| [`inroad-sourcing`](https://github.com/Inroad-Ai/inroad-sourcing) | FastAPI service + arq worker (port 8001) that reads the outside world: company discovery, crawling, Olostep, LLM extraction with evidence, ATS boards, public people, news and signals. Owns the `sourcing` Postgres schema; never holds user data |
| `inroad-intelligence` | FastAPI service + arq worker (port 8002): matching and recommendation, today the opportunity feed. Owns the `intel` schema |
| [`inroad-docs`](https://github.com/Inroad-Ai/inroad-docs) | This repo: rules, architecture docs, and the local full-stack scripts in `local/`. No application code |
| `inroad-admin` | Private Next.js admin UI (:3001). It talks only to the separate, feature-gated admin API deployment (:8003), never directly to service databases. |

How they fit: the browser talks only to `inroad-api`. When a user researches a
company or runs matching, the API worker calls `inroad-sourcing` with a
short-lived Ed25519 service token, sending only a domain or a minimized
discovery request (roles, generic skills, city, remote flag). Sourcing returns
public company data with evidence (dossier v2, discovery candidates, people,
signals); the API ranks it, adds the user's own enrichment, and saves it per
user. Each service has its own tables and migrations, with no cross-service
foreign keys. Full picture, with diagrams:
[`docs/architecture/system-architecture.md`](docs/architecture/system-architecture.md).
Migration detail, feature flags and open gaps:
[`docs/architecture/sourcing-migration.md`](docs/architecture/sourcing-migration.md).

## Tech stack

<p align="center">
  <img src="https://img.shields.io/badge/Python-3776AB?logo=python&logoColor=white" alt="Python" />
  <img src="https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/SQLAlchemy-async-D71F00" alt="SQLAlchemy" />
  <br />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Next.js-000000?logo=next.js&logoColor=white" alt="Next.js" />
  <img src="https://img.shields.io/badge/React-61DAFB?logo=react&logoColor=black" alt="React" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white" alt="Docker" />
</p>

| Layer | Choice | Role |
| --- | --- | --- |
| Backend | FastAPI (Python, async) | `inroad-api`, `inroad-sourcing`, and `inroad-intelligence`, each with a layered split (see its `CLAUDE.md`) |
| Database | PostgreSQL + SQLAlchemy 2.0 async + asyncpg + Alembic | All persistence, migrations only, no `create_all`; sourcing in its own `sourcing` schema |
| Background jobs | arq + Redis | API worker (research, matching, outreach), sourcing worker (research, discovery, people, signals), intelligence worker (opportunity ingestion and scoring) |
| Service auth | Ed25519 service JWTs | `inroad-api` signs for sourcing and intelligence; intelligence has its own key for sourcing's signal feed |
| Auth | JWT (HS256) + bcrypt | Native auth, alongside Google OAuth |
| LLM access | `inroad-api`: `BaseLLMProvider` (ModelScope, Groq, OpenAI, Gemini, Claude). `inroad-sourcing`: its own budgeted extraction providers (Anthropic, Gemini, Groq, ModelScope) | See [`docs/llm-providers-flow.md`](docs/llm-providers-flow.md) |
| Email | Gmail API (OAuth, `gmail.send`) | Verification, reset, and outreach email, no SMTP |
| Frontend | Next.js 15 (App Router) + TypeScript | UI, typed API client generated from `/openapi.json` |
| Styling | Tailwind CSS + a token file | `styles/tokens.css` in `inroad-web` is the only source of raw values |
| Local infra | Docker Compose (Postgres, Redis) | No self-hosted infra beyond local dev |

Built: arq + Redis background jobs, the LangGraph match graph, Fernet
encryption of connection credentials. Decided, not yet built: pgvector for
matching. See [`docs/project-overview.md`](docs/project-overview.md) for
the history and why each piece was chosen over its alternatives.

## Start here

Before touching code, read these in order:

1. [`CLAUDE.md`](CLAUDE.md) — the enforceable rules: architecture layers,
   database rules, migrations, secrets, git workflow.
2. [`docs/architecture/system-architecture.md`](docs/architecture/system-architecture.md)
   — how the services fit together today.
3. [`docs/code-standards.md`](docs/code-standards.md) — code-level
   standards (KISS/DRY/YAGNI, layer boundaries, naming, error handling,
   the pre-done checklist).
4. [`docs/project-overview.md`](docs/project-overview.md) — the running
   history of every architectural decision, phase by phase. This is the
   project's memory across sessions, not a one-time planning doc.
5. [`CONTRIBUTING.md`](CONTRIBUTING.md) — how to set up the repos
   locally and how a change gets from a branch to `main`.

> `inroad-docs` is the cross-service source of truth. A service README explains
> that service; this README and `docs/architecture/system-architecture.md`
> explain the complete local stack.

## Quickstart

Clone the active repositories as siblings. `inroad-admin` is required when
running the admin profile because it provides the private admin frontend:

```bash
git clone git@github.com:Inroad-Ai/inroad-docs.git
git clone git@github.com:Inroad-Ai/inroad-api.git
git clone git@github.com:Inroad-Ai/inroad-sourcing.git
git clone git@github.com:Inroad-Ai/inroad-intelligence.git
git clone git@github.com:Inroad-Ai/inroad-web.git
git clone git@github.com:Inroad-Ai/inroad-admin.git
```

### Full local stack (recommended)

`local/inroad-local.sh` is the supported local entry point. It runs **ten
processes**: web (3000), API (8000), API worker, sourcing API (8001), sourcing
worker, intelligence API (8002), intelligence worker, admin API (8003), admin
worker, and admin web (3001). It uses one
loopback-only Postgres/Redis pair, but gives each profile separate databases,
Redis DBs, and arq queues. It also creates the profile databases and runs all
three Alembic migration chains.

#### Prerequisites

- Docker Engine with the Compose plugin
- Python 3.11 or newer and [uv](https://docs.astral.sh/uv/)
- Node.js 18.17 or newer and pnpm 11.9.0 (the version pinned by
  `inroad-web/package.json`)

Confirm the tools are available:

```bash
docker compose version
uv --version
node --version
pnpm --version
```

#### First-time setup

Run these commands from the directory that contains the sibling repositories:

```bash
cd /path/to/Inroad-AI

# Create one isolated Python environment per backend and install locked dependencies.
for repo in inroad-api inroad-sourcing inroad-intelligence; do
  (cd "$repo" && uv sync)
done

# Install the locked frontend dependencies.
(cd inroad-web && pnpm install --frozen-lockfile --ignore-scripts)
(cd inroad-admin && pnpm install --frozen-lockfile --ignore-scripts)

# Create local configuration files without overwriting an existing .env.
for repo in inroad-api inroad-sourcing inroad-intelligence; do
  test -f "$repo/.env" || cp "$repo/.env.example" "$repo/.env"
done
test -f inroad-web/.env.local || cp inroad-web/.env.example inroad-web/.env.local
test -f inroad-admin/.env.local || cp inroad-admin/.env.example inroad-admin/.env.local
```

Configure the files as described in **Required local configuration** below,
then create the local infrastructure and start the stack:

```bash
cd /path/to/Inroad-AI/inroad-sourcing
docker compose up -d

cd ../inroad-docs
./local/inroad-local.sh up dev --mock-olostep --fixture-extraction
./local/inroad-local.sh status dev
```

`--mock-olostep` and `--fixture-extraction` make the initial stack safe to
run without paid discovery or extraction calls. They do not affect native
signup, profiles, pipeline screens, or the service boundaries. Open
<http://localhost:3000> after the status command reports all processes up.

If you are working only on the Phase 0 admin panel, the sourcing,
intelligence, public API, and customer frontend are not required. Start the
complete admin backend from one terminal, then the admin frontend from a
second terminal:

```bash
(cd inroad-api && ./scripts/admin-dev.sh)
(cd inroad-admin && pnpm dev)
```

The first command owns both the feature-gated admin API on port 8003 and its
dedicated arq worker. Keeping those as separate processes preserves queue and
deployment isolation; the helper removes the need to start them manually.

#### Required local configuration

Do not commit any `.env` file. The values below are configuration guidance,
not real credentials.

1. In `inroad-api/.env`, use this base database URL because the launcher
   derives its per-profile API database names from it:

   ```env
   DATABASE_URL=postgresql+asyncpg://inroad:inroad@localhost:5432/inroad_api
   INROAD_SOURCING_BASE_URL=http://127.0.0.1:8001
   INROAD_INTELLIGENCE_BASE_URL=http://127.0.0.1:8002
   ```

   Generate independent application secrets, then paste the output into
   `JWT_SECRET` and `FERNET_KEY` respectively:

   ```bash
   cd /path/to/Inroad-AI/inroad-api
   uv run python -c "import secrets; print(secrets.token_urlsafe(64))"
   uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
   ```

2. In `inroad-web/.env.local`, set `JWT_SECRET` to the **exact same value**
   as `inroad-api/.env`. Keep `NEXT_PUBLIC_API_URL=http://127.0.0.1:8000`.
   The frontend middleware verifies the API's access-token signature, so a
   different secret sends a successfully signed-in user back to `/login`.

   In `inroad-admin/.env.local`, set an independent `INROAD_ADMIN_JWT_SECRET`
   to the exact same value configured for the admin API deployment. Also set
   `INROAD_ADMIN_API_URL=http://127.0.0.1:8003`,
   `INROAD_ADMIN_APP_URL=http://127.0.0.1:3001`, and
   `INROAD_ADMIN_ENV_LABEL=local`. Do not use the customer `JWT_SECRET` here.

   In `inroad-api/.env`, leave `INROAD_ADMIN_ENABLED=false`. The local
   launcher creates a second API process with that flag enabled. Set one new,
   independent `INROAD_ADMIN_JWT_SECRET`, then register this additional Google
   callback URI exactly: `http://127.0.0.1:8003/admin/auth/google/callback`.

3. In `inroad-sourcing/.env`, retain the template's local database URL
   (`.../inroad`). In `inroad-intelligence/.env`, use:

   ```env
   DATABASE_URL=postgresql+asyncpg://inroad:inroad@localhost:5432/inroad_intel_dev
   ```

4. Create the API's service identity. It is separate from `JWT_SECRET` and
   authenticates API-to-service traffic. Paste the two API lines printed by
   this command into `inroad-api/.env`, then paste the printed
   `SERVICE_AUTH_TRUSTED_ISSUERS` line into `inroad-sourcing/.env`:

   ```bash
   cd /path/to/Inroad-AI/inroad-api
   uv run python scripts/generate_service_keypair.py
   ```

   In the sourcing file, also set:

   ```env
   RESEARCH_COLLECT_CALLERS=["inroad-api"]
   RESEARCH_READ_CALLERS=["inroad-api"]
   ```

5. Link the intelligence service after all three backend `.env` files exist.
   This creates intelligence's own service key and safely adds the necessary
   public-key trust entries. It never prints private keys:

   ```bash
   cd /path/to/Inroad-AI
   inroad-intelligence/.venv/bin/python inroad-docs/local/link-intelligence.py
   ```

#### Which external keys are required?

| Feature | Required for the local stack to start? | What is needed |
| --- | --- | --- |
| Native email/password account, profile, local services | No provider key | `JWT_SECRET`, `FERNET_KEY`, and the internal service keys/trust entries above are required configuration, but they are generated locally. |
| Resume upload and AI parsing | Yes, for that feature | API `GEMINI_API_KEY`; resume parsing always uses the platform Gemini key selected by `RESUME_PARSE_LLM_PROVIDER`. |
| Real sourcing extraction | Yes, for that feature | In sourcing, configure only the selected `LLM_PROVIDER` key: Anthropic, Gemini, Groq, or ModelScope. `--fixture-extraction` needs none. |
| Real company discovery and optional rendered gap filling | Yes, for that feature | Sourcing's `OLOSTEP_API_KEY`, plus the relevant feature flags. `--mock-olostep` needs none. |
| Google sign-in | Yes, for that feature | API `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and registered callback `http://127.0.0.1:8000/api/auth/google/callback`. |
| Admin Google sign-in | Yes, for the admin panel | The Google client above plus `INROAD_ADMIN_JWT_SECRET`, an approved owner provisioned by `create_admin_owner.py`, and registered callback `http://127.0.0.1:8003/admin/auth/google/callback`. |
| Gmail verification/reset email and outreach | Yes, for those features | Google client above; sender refresh token for auth email, and each user connects Gmail for outreach. Without the sender token, local auth links are logged instead of sent. |
| Apollo enrichment | Yes, only when a user connects Apollo | API Apollo OAuth client settings; the user authorizes their own Apollo account. |
| Hunter enrichment | No platform key | Each user supplies their own Hunter API key on Integrations; it is Fernet-encrypted at rest. |
| Default AI outreach drafts | Yes, for that feature | The API key for the selected platform `LLM_PROVIDER`, unless the user assigns their own supported LLM key. |

### Daily commands

After the first-time setup, do not repeat `uv sync`, `pnpm install`, key
generation, or `cp .env.example`. Start and stop the stack with:

```bash
cd /path/to/Inroad-AI/inroad-docs
./local/inroad-local.sh up dev --mock-olostep --fixture-extraction
./local/inroad-local.sh status dev
./local/inroad-local.sh restart api dev
./local/inroad-local.sh down dev
```

`restart`, `stop`, and `start` accept `api`, `api-worker`, `web`, `admin-api`,
`admin-worker`, `admin-web`, `sourcing-api`, `sourcing-worker`, `intel-api`,
or `intel-worker`.

Browser acceptance (19 checks, no paid providers):

```bash
local/inroad-local.sh up acceptance --fresh --mock-olostep --fixture-extraction
node local/acceptance.mjs
local/inroad-local.sh down acceptance
```

`--fresh` recreates only the acceptance profile's own databases and Redis
DBs. `--fixture-extraction` is a no-model extraction that tags every value
`[fixture]`. See
[`sourcing-migration.md`](docs/architecture/sourcing-migration.md) section 12
for the backend test commands.

### Manual services (advanced)

Avoid this for first-time setup. Research and matching default to sourcing, so
starting only the API and web is useful only for focused work that does not
exercise those flows. The launcher above is the supported full-stack path.

```bash
# 1. Database + Redis
docker compose up -d

# 2. Backend
uv sync                     # creates .venv and installs from uv.lock
cp .env.example .env        # fill in DATABASE_URL, JWT_SECRET, FERNET_KEY at minimum
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --port 8000
uv run arq app.jobs.worker.WorkerSettings   # API worker (separate shell): research and matching jobs

# 3. Frontend (separate shell)
cd ../inroad-web
pnpm install
cp .env.example .env.local
pnpm dev
```

Backend: <http://127.0.0.1:8000> (docs at `/docs`). Frontend: 
<http://localhost:3000>.

## Contributing

These repos are private and invite-only. See [`CONTRIBUTING.md`](CONTRIBUTING.md)
for dev setup, branch and commit conventions, and the checklist to run
before opening a PR.
