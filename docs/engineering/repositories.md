# Repositories

Inroad is seven repositories under one GitHub organization. Five run code (web, API, sourcing, intelligence, agents), one is an admin panel that is still being built, and one holds documentation and the local stack scripts. This page lists what each one is for, how to run and test it, which port and branch it uses, how it is released, and who calls whom.

## Map

| Repo | Purpose | Language and framework | Port | Default branch | License model |
| --- | --- | --- | --- | --- | --- |
| `inroad-web` | The browser app | TypeScript, Next.js 15 (App Router), React 19, Tailwind | 3000 | `staging` | MIT |
| `inroad-api` | Users, auth, profile and resume, matching and ranking, saved companies, outreach, Gmail, enrichment. The only API the browser calls | Python 3.11+, FastAPI, SQLAlchemy async, arq, LangGraph | 8000 | `staging` | FSL-1.1-Apache-2.0 |
| `inroad-sourcing` | Reads the public outside world: discovery, crawling, extraction with evidence, ATS job boards, public people, signals. Holds no user data | Python 3.11+, FastAPI, SQLAlchemy async, arq | 8001 | `main` | FSL-1.1-Apache-2.0 |
| `inroad-intelligence` | Matching and recommendation: the opportunity feed, rating-based learning, domain queries | Python 3.11+, FastAPI, SQLAlchemy async, arq | 8002 | `main` | FSL-1.1-Apache-2.0 |
| `inroad-agents` | A planner over a fixed catalogue of sub-agents, plus the Ask Inroad chat (the Concierge) | Python 3.12+, FastAPI, SQLAlchemy async, arq, LangGraph | 8003 | `main` | FSL-1.1-Apache-2.0 |
| `inroad-admin` | Admin panel for maintainers (user lookup, service health, usage, audit log). Early stage | none yet | none | `main` | MIT |
| `inroad-docs` | Architecture and engineering docs, shared rules, local stack scripts | Markdown, Bash, Python, Node | none | `main` | MIT |

Each repo has a `LICENSE` file at its root. The four backends are source-available under the Functional Source License (FSL-1.1-Apache-2.0), which allows reading, running, modifying and contributing but not a competing commercial use. Web, admin and docs are MIT. Read the file before you reuse code.

## Dependency diagram

Arrows point from caller to callee. Every service-to-service call carries a short-lived Ed25519 service token.

```mermaid
flowchart LR
    Browser --> Web[inroad-web]
    Web -->|HTTP, user JWT| API[inroad-api]
    Admin[inroad-admin] -.->|admin routes| API
    API -->|service token| Sourcing[inroad-sourcing]
    API -->|service token| Intel[inroad-intelligence]
    API -->|service token| Agents[inroad-agents]
    Agents -->|service token, internal routes| API
    Agents -->|service token| Sourcing
    Agents -->|service token| Intel
    Intel -->|service token| Sourcing
    API --- PG[(Postgres)]
    Sourcing --- PG
    Intel --- PG
    Agents --- PG
    API --- R[(Redis)]
    Sourcing --- R
    Intel --- R
    Agents --- R
```

Rules the diagram encodes:

- The browser talks only to `inroad-api`. Sourcing, intelligence and agents are never reachable from a browser.
- Sourcing never calls another Inroad service.
- Intelligence calls only sourcing. It never calls the API; the API pushes profile snapshots to it and pulls matches.
- Agents calls the API for fast, user-scoped tools and for approvals, and calls sourcing and intelligence for public data and matches.
- Each service owns one Postgres schema and its own Alembic history. There are no cross-service foreign keys.

For the full picture, see the [architecture overview](../architecture/overview.md) and the [data model](../architecture/data-model.md).

## Run and test commands

Run these from the repo root after `uv sync` (backends) or `pnpm install` (web). The test suites need Postgres and Redis unless noted. See [Testing](testing.md).

| Repo | Run | Worker | Test | Lint and types |
| --- | --- | --- | --- | --- |
| `inroad-api` | `uv run uvicorn app.main:app --reload --port 8000` | `uv run arq app.jobs.worker.WorkerSettings` | `uv run pytest` | `uv run ruff check .` and `uv run ruff format --check .` |
| `inroad-sourcing` | `uv run uvicorn app.main:app --reload --port 8001` | `uv run arq app.jobs.worker.WorkerSettings`, or `scripts/run_dev_worker.py` for local work | `uv run pytest` | ruff check, ruff format check, `uv run mypy app` |
| `inroad-intelligence` | `uv run uvicorn app.main:app --port 8002` | `uv run arq app.jobs.worker.WorkerSettings` | `uv run pytest` (Postgres only) | ruff check, ruff format check, `uv run mypy app tests scripts` |
| `inroad-agents` | `uv run uvicorn app.main:app --port 8003` | `uv run arq app.jobs.worker.WorkerSettings` | `uv run pytest` | ruff check, ruff format check, `uv run mypy app tests` |
| `inroad-web` | `pnpm dev` | none | `pnpm test` (Vitest) | `pnpm format:check`, `pnpm typecheck`, `pnpm lint`, `pnpm build` |
| `inroad-admin` | nothing to run yet | none | none | none |
| `inroad-docs` | `local/inroad-local.sh up` starts the full stack | none | `node local/acceptance.mjs` | none |

Docker images exist for the four backends (`Dockerfile` in each). They expose the port above, honor `$PORT`, include a health check against `/health`, and start the API with uvicorn. The worker runs from the same image with a different command, for example `arq app.jobs.worker.WorkerSettings`.

## Per-repo notes

### inroad-web

- Talks only to `inroad-api`. The typed client is generated from the API's `/openapi.json` into `lib/api-client/schema.d.ts` with `pnpm generate-api-client`. Do not hand-write `fetch` calls to the backend.
- Components are two-tier. `components/ui/` holds primitives and is the only place that may use raw design tokens from `styles/tokens.css`. `components/composed/` builds features from those primitives.
- Hooks live in `hooks/`, shared logic in `lib/`, routes in `app/`.
- Environment: `NEXT_PUBLIC_API_URL` and `JWT_SECRET` (server-side only, equal to the API's).
- Deploy config for two static or Node hosts is committed (`netlify.toml`, `vercel.json`). Both build with `pnpm build`.

### inroad-api

- Layers under `app/`: `routers/` (HTTP), `services/` (logic), `db/` (SQL), `schemas/` (Pydantic), `models/` (ORM), `core/` (settings, auth, LLM provider interface, rate limits), `pipelines/` (LangGraph graphs and journey packages), `jobs/` (arq jobs). `journeys/`, `goals/` and the outreach packages hold feature code.
- The API process and the worker are separate. Research and matching run only in the worker.
- Evals live in `evals/matching/`. The contract fixture `tests/contract/research_dossier_v2.json` is shared with sourcing.

### inroad-sourcing

- Layers under `app/`: `api/`, `services/`, `jobs/`, `db/`, `models/`, `schemas/`, `core/`, `domain/` (pure types), `net/` (the only network boundary, `SafeFetcher`), and pure parsing packages (`discovery/`, `ats/`, `signals/`, `people/`, `crawl/`, `extraction/`).
- Journey pipelines live in `app/pipelines/<journey>/` (`founder_customers`, `people_search`, `job_seeker`).
- Every data intake is an arq cron job gated by a settings flag that is off by default. See [Adding a data source](adding-a-data-source.md).
- `scripts/` holds the bounded dev worker, one-off runners and provider probes.

### inroad-intelligence

- Organized by feature, not by layer. Each package under `app/` (`profiles/`, `opportunities/`, `matching/`, `ratings/`, `queries/`, `jobs/`) owns its router, service, repository, models and schemas.
- Holds only a minimal profile snapshot for opted-in users. Never resume text, work history or contact details.

### inroad-agents

- One package per module under `app/`. Sub-agents live in `app/agents/<name>/`, connectors in `app/connectors/<name>/`, the fixed sub-agent list and plan validator in `app/catalog/`, prompts in `app/prompts/`.
- Sends, goal changes and facts about the user wait for the user's approval, through approval cards in the chat.
- See [Adding an agent tool](adding-an-agent-tool.md).

### inroad-admin

- The default branch holds only project files (license, security policy, code of conduct, contributing). The app is being built in open pull requests. It will call only `inroad-api`, through admin routes.

### inroad-docs

- `docs/` holds these pages. `local/` holds `inroad-local.sh` (stack control), `acceptance.mjs` (browser acceptance) and `link-intelligence.py` (service-token trust). `scripts/` holds the malware scan used by its own CI.

## How each repo is released

| Repo | Integration branch | Release | Version in manifest |
| --- | --- | --- | --- |
| `inroad-web` | `staging` | A release pull request from `staging` into `main` | `1.0.0` in `package.json` |
| `inroad-api` | `staging` | A release pull request from `staging` into `main` | `1.0.0` in `pyproject.toml` |
| `inroad-sourcing` | `main` | Pull requests merge to `main` | `0.1.0` |
| `inroad-intelligence` | `main` | Pull requests merge to `main` | `0.1.0` |
| `inroad-agents` | `main` | Pull requests merge to `main` | `0.1.0` |
| `inroad-admin`, `inroad-docs` | `main` | Pull requests merge to `main` | none |

The repos carry no git tags and no changelog files. The manifest versions are placeholders and do not track releases. See [CI and releases](ci-and-releases.md) for the branch rules and how deployments are triggered.

## Where does my change go?

| Your change | Repo |
| --- | --- |
| Reads the outside world (crawl, scrape, register, ATS, public people, signals) | `inroad-sourcing` |
| Is per user (profile, ranking, saved companies, outreach, enrichment, auth) | `inroad-api` |
| Scores or recommends from public signals and rated roles | `inroad-intelligence` |
| Plans, chats or runs a multi-step goal with approvals | `inroad-agents` |
| Is a screen or interaction | `inroad-web` |
| Is a rule, a guide or a local script | `inroad-docs` |

A change that spans repos is one pull request per repo. Land the callee first. For example, merge the sourcing change before the API change that calls it, and merge the API route before the web code that uses its generated client. When two repos share a contract fixture (`tests/contract/research_dossier_v2.json` in both the API and sourcing), change both copies in the same piece of work.
