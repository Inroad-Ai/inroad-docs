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

Three repos, under the [Inroad-Ai](https://github.com/Inroad-Ai) org:

| Repo | What it is |
| --- | --- |
| [`inroad-api`](https://github.com/Inroad-Ai/inroad-api) | FastAPI backend: auth, profiles, company research, the outreach pipeline |
| [`inroad-web`](https://github.com/Inroad-Ai/inroad-web) | Next.js frontend (App Router) |
| [`inroad-docs`](https://github.com/Inroad-Ai/inroad-docs) | This repo: rules, architecture docs, and local full-stack setup |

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
| Backend | FastAPI (Python, async) | HTTP API, four-layer split (see `CLAUDE.md`) |
| Database | PostgreSQL + SQLAlchemy 2.0 async + asyncpg + Alembic | All persistence, migrations only, no `create_all` |
| Auth | JWT (HS256) + bcrypt | Native auth, alongside Google OAuth |
| LLM access | `BaseLLMProvider` interface (ModelScope, Groq) | One call path for every model provider |
| Email | Gmail API (OAuth, `gmail.send`) | Verification, reset, and outreach email, no SMTP |
| Frontend | Next.js 14 (App Router) + TypeScript | UI, typed API client generated from `/openapi.json` |
| Styling | Tailwind CSS + a token file | `styles/tokens.css` in `inroad-web` is the only source of raw values |
| Local infra | Docker Compose (Postgres) | No self-hosted infra beyond local dev |

Decided and in scope, not yet built: arq + Redis for background jobs,
LangGraph for pipeline orchestration, pgvector for matching, Fernet field
encryption. See [`docs/project-overview.md`](docs/project-overview.md) for
the current phase and why each piece was chosen over its alternatives.

## Start here

Before touching code, read these in order:

1. [`CLAUDE.md`](CLAUDE.md) — the enforceable rules: architecture layers,
   database rules, migrations, secrets, git workflow.
2. [`docs/code-standards.md`](docs/code-standards.md) — code-level
   standards (KISS/DRY/YAGNI, layer boundaries, naming, error handling,
   the pre-done checklist).
3. [`docs/project-overview.md`](docs/project-overview.md) — the running
   history of every architectural decision, phase by phase. This is the
   project's memory across sessions, not a one-time planning doc.
4. [`CONTRIBUTING.md`](CONTRIBUTING.md) — how to set up all three repos
   locally and how a change gets from a branch to `main`.

> The per-repo `README.md` files in `inroad-api` and `inroad-web` predate
> the database, auth, and pipeline work described in `project-overview.md`
> and are known to be stale. Trust `project-overview.md` over them until
> they're rewritten.

## Quickstart

Clone all three repos as siblings:

```bash
git clone git@github.com:Inroad-Ai/inroad-docs.git
git clone git@github.com:Inroad-Ai/inroad-api.git
git clone git@github.com:Inroad-Ai/inroad-web.git
```

Then, from `inroad-docs`:

```bash
# 1. Database + Redis
docker compose up -d

# 2. Backend
cd ../inroad-api
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env        # fill in DATABASE_URL, JWT_SECRET, FERNET_KEY at minimum
alembic upgrade head
uvicorn app.main:app --reload --port 8000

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
