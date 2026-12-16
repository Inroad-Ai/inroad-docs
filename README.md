<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/inroad-logo-dark.png">
    <img alt="Inroad" src=".github/assets/inroad-logo-light.png" height="56">
  </picture>
</p>

<h3 align="center">Inroad</h3>

<p align="center">
  A job search platform that replaces the job board with a pipeline.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" /></a>
  <a href="https://www.devweekends.com/dwosi"><img src="https://img.shields.io/badge/part%20of-DWOSI-f2a91c" alt="Part of DWOSI" /></a>
</p>

<p align="center">
  <img alt="The Inroad landing page" src=".github/assets/inroad-preview.png" width="900">
</p>

---

Build your profile once. Inroad matches you to companies that actually fit,
researches each one in depth, and drafts outreach grounded in that
research, not a template with the company name swapped in.

Six repos, under the [Inroad-Ai](https://github.com/Inroad-Ai) org:

| Repo | What it is |
| --- | --- |
| [`inroad-api`](https://github.com/Inroad-Ai/inroad-api) | FastAPI backend + arq worker (port 8000): users, auth, profile and resume, personalized matching and ranking, saved companies, outreach and Gmail, Apollo/Hunter enrichment. The only API the web calls |
| [`inroad-web`](https://github.com/Inroad-Ai/inroad-web) | Next.js frontend, App Router (port 3000). Talks only to `inroad-api` |
| [`inroad-sourcing`](https://github.com/Inroad-Ai/inroad-sourcing) | FastAPI service + arq worker (port 8001) that reads the outside world: company discovery, crawling, Olostep, LLM extraction with evidence, ATS boards, public people, news and signals. Owns the `sourcing` Postgres schema; never holds user data |
| [`inroad-intelligence`](https://github.com/Inroad-Ai/inroad-intelligence) | FastAPI service + arq worker (port 8002): matching and recommendation, today the opportunity feed. Owns the `intel` schema |
| [`inroad-docs`](https://github.com/Inroad-Ai/inroad-docs) | This repo: rules, architecture docs, and the local full-stack scripts in `local/`. No application code |
| [`inroad-admin`](https://github.com/Inroad-Ai/inroad-admin) | Admin panel for maintainers. Early stage |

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
| Backend | FastAPI (Python, async) | `inroad-api` and `inroad-sourcing`, layered split (see `CLAUDE.md`) |
| Database | PostgreSQL + SQLAlchemy 2.0 async + asyncpg + Alembic | All persistence, migrations only, no `create_all`; sourcing in its own `sourcing` schema |
| Background jobs | arq + Redis | API worker (research, matching), sourcing worker (research runs, discovery, people, signals) |
| Service auth | Ed25519 service JWTs | `inroad-api` signs, `inroad-sourcing` and `inroad-intelligence` verify; `inroad-intelligence` signs its own calls to `inroad-sourcing` |
| Auth | JWT (HS256) + bcrypt | Native auth, alongside Google OAuth |
| LLM access | `inroad-api`: `BaseLLMProvider` (ModelScope, Groq, OpenAI, Gemini, Claude). `inroad-sourcing`: its own budgeted extraction providers (Gemini, Anthropic) | See [`docs/llm-providers-flow.md`](docs/llm-providers-flow.md) |
| Email | Gmail API (OAuth): `gmail.send` for auth mail; `gmail.compose` and `gmail.metadata` for a user's own mailbox | Verification, reset, outreach and reply detection, no SMTP |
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

## Quickstart

Clone the repos as siblings:

```bash
git clone git@github.com:Inroad-Ai/inroad-docs.git
git clone git@github.com:Inroad-Ai/inroad-api.git
git clone git@github.com:Inroad-Ai/inroad-sourcing.git
git clone git@github.com:Inroad-Ai/inroad-intelligence.git
git clone git@github.com:Inroad-Ai/inroad-web.git
```

### Full local stack (recommended)

From `inroad-docs`, `local/inroad-local.sh` runs all seven processes (sourcing API on 8001,
sourcing worker, `inroad-intelligence` API on 8002, intelligence worker,
`inroad-api` on 8000, API worker, web on 3000) against
loopback Postgres and Redis, with its own databases, Redis DBs and queues per
profile, and runs both services' migrations. It reuses `inroad-sourcing`'s
compose containers (`docker compose up -d` there once), each Python repo's
`.venv` (`uv sync`), `inroad-web`'s `node_modules`, and the repos' own `.env`
files.

```bash
local/inroad-local.sh up [dev|acceptance|validation] [--mock-olostep] [--gemini|--fixture-extraction]
local/inroad-local.sh status [dev|acceptance]
local/inroad-local.sh restart|stop|start <api|api-worker|web|sourcing-api|sourcing-worker|intel-api|intel-worker> [dev|acceptance]
local/inroad-local.sh down [dev|acceptance]
```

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

### `inroad-api` and `inroad-web` only

From `inroad-api` (research and matching default to the sourcing backend, so
without a running, configured `inroad-sourcing` they fail rather than fall
back):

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

Contributions are welcome. See [`CONTRIBUTING.md`](CONTRIBUTING.md) for dev
setup, branch and commit conventions, and the checklist to run before opening
a PR. Issues labelled `good first issue` are a good place to start.

## Security

Report vulnerabilities privately, never in a public issue. See
[`SECURITY.md`](SECURITY.md).

## License

[MIT](LICENSE).

---

<p align="center">
  <a href="https://www.devweekends.com/dwosi">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://www.devweekends.com/brand/dw-wordmark-white.png">
      <img alt="Dev Weekends" src="https://www.devweekends.com/brand/dw-wordmark-black.png" height="32">
    </picture>
  </a>
</p>

<p align="center">
  <strong>Inroad is part of <a href="https://www.devweekends.com/dwosi">DWOSI</a>, the Dev Weekends Open Source Initiative.</strong><br>
  DWOSI is an initiative of <a href="https://devweekends.com/">Dev Weekends</a>. Free and open to every contributor.
</p>

<p align="center">
  <a href="https://devweekends.com/">Website</a> ·
  <a href="https://www.devweekends.com/dwosi">DWOSI</a> ·
  <a href="https://www.linkedin.com/company/devweekends/">LinkedIn</a> ·
  <a href="https://www.instagram.com/devweekends">Instagram</a> ·
  <a href="https://www.youtube.com/@devweekends">YouTube</a> ·
  <a href="https://discord.gg/Cy7Rgkf4Up">Discord</a>
</p>

<p align="center">
  Maintained by <strong>Abdul Moiz</strong> ·
  <a href="https://github.com/Abdul-Moiz31">GitHub</a> ·
  <a href="https://www.linkedin.com/in/im-abdulmoiz/">LinkedIn</a> ·
  <a href="https://medium.com/@iam-abdulmoiz">Medium</a> ·
  <a href="https://iamabdul-moiz.vercel.app/">Portfolio</a><br>
  <a href="mailto:abdul.moiz@devweekends.com">abdul.moiz@devweekends.com</a> ·
  <a href="mailto:abdulmoiz3140@gmail.com">abdulmoiz3140@gmail.com</a>
</p>
