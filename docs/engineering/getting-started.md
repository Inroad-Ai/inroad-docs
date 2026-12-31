# Getting started

This page takes you from nothing to a running IntroLee stack on one machine: the web app, the API and its worker, sourcing and its worker, and intelligence and its worker. It covers the tools you need, how to clone the repos, how to set up Postgres and Redis, the env files, migrations, the local stack script, the ports, and how to check that it works. Agents is optional and is described at the end.

## What you will run

| Process | Repo | Port | Needs |
| --- | --- | --- | --- |
| Web app | `introlee-web` | 3000 | Node, pnpm, the API |
| API | `introlee-api` | 8000 | Postgres, Redis |
| API worker (arq) | `introlee-api` | none | Postgres, Redis |
| Sourcing API | `introlee-sourcing` | 8001 | Postgres, Redis |
| Sourcing worker (arq) | `introlee-sourcing` | none | Postgres, Redis |
| Intelligence API | `introlee-intelligence` | 8002 | Postgres |
| Intelligence worker (arq) | `introlee-intelligence` | none | Postgres, Redis |
| Agents API and worker (optional) | `introlee-agents` | 8003 | Postgres, Redis |

Background work (research, matching, discovery) only runs in the workers. If a worker is not running, jobs wait in Redis and never start.

## Prerequisites

| Tool | Version | Why |
| --- | --- | --- |
| Python | 3.11 or newer (3.12 for `introlee-agents`) | The four backends. CI uses 3.12 |
| [uv](https://docs.astral.sh/uv/) | current | Installs dependencies from each repo's `uv.lock` |
| Node.js | 22 | The web app. CI builds with 22 |
| pnpm | 11 (`packageManager` pins `pnpm@11.9.0`) | Web dependencies. Corepack will pick it up |
| Docker | current | Local Postgres 15 and Redis 7 |
| Git | current | Cloning and the commit hooks |

Optional: [pre-commit](https://pre-commit.com) for `introlee-api` (`uv tool install pre-commit`).

## 1. Clone the repos side by side

The local stack script finds the repos by relative path, so they must be siblings in one folder.

```bash
mkdir introlee && cd introlee
for r in introlee-api introlee-web introlee-sourcing introlee-intelligence introlee-docs; do
  git clone https://github.com/IntroLee-Ai/$r.git
done
git -C introlee-api checkout staging
git -C introlee-web checkout staging
```

`introlee-api` and `introlee-web` use `staging` as their default branch. The other repos use `main`. See [Repositories](repositories.md). Add `introlee-agents` and `introlee-admin` only if you work on them.

Your folder should look like this:

```text
introlee/
  introlee-api/
  introlee-web/
  introlee-sourcing/
  introlee-intelligence/
  introlee-docs/        <- holds local/introlee-local.sh
```

## 2. Install dependencies

```bash
for r in introlee-api introlee-sourcing introlee-intelligence; do (cd $r && uv sync); done
(cd introlee-web && pnpm install --frozen-lockfile)
```

`uv sync` creates `.venv/` in each repo. The local script runs `.venv/bin/uvicorn`, `.venv/bin/arq` and `.venv/bin/alembic`, so this step is required for it.

`pnpm install` also installs the Husky git hooks through the `prepare` script. If you do not want hooks while only reading code, add `--ignore-scripts`.

## 3. Start Postgres and Redis

`introlee-sourcing/docker-compose.yml` is the compose file the local script expects. It runs Postgres 15 and Redis 7, bound to loopback only.

```bash
cd introlee-sourcing
docker compose up -d
```

| Item | Value |
| --- | --- |
| Postgres | `127.0.0.1:5432`, user, password and database all `inroad` (local only) |
| Redis | `127.0.0.1:6379` |
| Containers | `inroad-sourcing-postgres`, `inroad-sourcing-redis` |

`introlee-api` has its own `docker-compose.yml` with the same images and ports but different container names. Both publish 5432 and 6379, so run only one of them at a time. The local script uses the container names from the sourcing file.

## 4. Create the env files

Copy the template in each repo. Fill in values yourself. Never commit a `.env` file.

```bash
for r in introlee-api introlee-sourcing introlee-intelligence; do cp $r/.env.example $r/.env; done
cp introlee-web/.env.example introlee-web/.env.local
```

The minimum names to set:

| Repo | Variables you must set | Notes |
| --- | --- | --- |
| `introlee-api` | `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `FERNET_KEY` | The app does not import without `DATABASE_URL`. `FERNET_KEY` must be a valid Fernet key, generated separately from `JWT_SECRET` |
| `introlee-api` | `INROAD_SOURCING_BASE_URL`, `INROAD_SERVICE_TOKEN_KEY_ID`, `INROAD_SERVICE_TOKEN_PRIVATE_KEY` | Without them research and matching are unavailable. Auth, profile and saved companies still work |
| `inroad-sourcing` | `DATABASE_URL`, `REDIS_URL`, `ARQ_QUEUE_NAME`, `SERVICE_AUTH_TRUSTED_ISSUERS` | Without trusted issuers every `/v1` route answers 503 |
| `inroad-intelligence` | `DATABASE_URL`, `REDIS_URL`, `ARQ_QUEUE_NAME`, `SERVICE_AUTH_TRUSTED_ISSUERS`, `INTELLIGENCE_CALLERS`, `SOURCING_BASE_URL` | Empty trusted issuers means every `/v1` route answers 503 |
| `introlee-web` | `NEXT_PUBLIC_API_URL`, `JWT_SECRET` | `JWT_SECRET` must equal the API's value |

Generate a Fernet key:

```bash
cd introlee-api
uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

### Service keys

Services call each other with short-lived Ed25519 tokens. Create the API's key pair once:

```bash
cd introlee-api
uv run python scripts/generate_service_keypair.py
```

It prints the private key lines for the API's `.env` and the public key entry for `SERVICE_AUTH_TRUSTED_ISSUERS` in sourcing and intelligence. Sourcing also needs its caller allow-lists. They are JSON lists of service names, empty by default (which refuses everyone): `RESEARCH_COLLECT_CALLERS` and `RESEARCH_READ_CALLERS` for research, `PEOPLE_*_CALLERS` for people, and `SIGNAL_COLLECT_CALLERS` and `SIGNAL_READ_CALLERS` for signals. Add `["inroad-api"]` to the ones you use, and `"inroad-intelligence"` to `SIGNAL_READ_CALLERS`.

For intelligence calling sourcing, run the helper that wires both sides in one step:

```bash
introlee-intelligence/.venv/bin/python introlee-docs/local/link-intelligence.py
```

It generates intelligence's own signing key, trusts the API's public key in intelligence, and trusts intelligence's public key in sourcing. It is idempotent, edits only the gitignored `.env` files, and never prints a key.

### Provider keys

LLM, Olostep, Google, Apollo and Hunter keys are optional for local work. Each feature that needs one fails on its own; the rest of the app keeps working. For development without paid keys, use the stub and mock modes of the local script (below). Leave `GMAIL_REFRESH_TOKEN` empty and the API logs email links (verification, password reset) instead of sending them.

## 5. Run migrations

Each service owns its schema and its own Alembic history. Run them in any order, since there are no cross-service foreign keys.

```bash
(cd introlee-sourcing && uv run alembic upgrade head)
(cd introlee-intelligence && uv run alembic upgrade head)
(cd introlee-api && uv run alembic upgrade head)
```

Sourcing, intelligence and agents create and use their own schema (`sourcing`, `intel`, `agents`) and keep their `alembic_version` table inside it. `introlee-api` uses the default schema. That is why several services can share one database in a simple setup. See [Database migrations](database-migrations.md).

## 6. Run the stack

You have two options.

### Option A: the local stack script (recommended)

`introlee-docs/local/introlee-local.sh` starts every process, creates disposable databases, runs migrations and waits for health checks.

```bash
introlee-docs/local/introlee-local.sh up
introlee-docs/local/introlee-local.sh status
introlee-docs/local/introlee-local.sh down
```

What `up` does, in order:

1. Refuses to start if ports 3000, 8000, 8001 or 8002 are already in use.
2. Checks Docker is running and starts the `inroad-sourcing-postgres` and `inroad-sourcing-redis` containers (so step 3 must have created them).
3. Creates the profile's databases if missing and migrates the sourcing, intelligence and API databases.
4. Starts the sourcing API and worker, the API worker, the intelligence API and worker, the API, and the web app.
5. Waits for each `/health` (and `/login` for the web app) and prints the status.

State, logs and pid files live in `~/.inroad-local/<profile>/`.

Profiles keep runs apart. Each has its own databases, Redis DBs, queues and, for `validation`, its own ports.

| Profile | Databases (api / sourcing / intelligence) | Redis DBs | Ports | Use |
| --- | --- | --- | --- | --- |
| `dev` (default) | `inroad_api_dev`, `inroad_sourcing_dev`, `inroad_intel_dev` | 2, 3, 4 | 3000, 8000, 8001, 8002 | Daily work |
| `acceptance` | `inroad_api_acceptance`, `inroad_sourcing_acceptance`, `inroad_intel_acceptance` | 12, 13, 14 | same as dev | Browser acceptance run |
| `validation` | `inroad_api_validation`, `inroad_sourcing_validation`, `inroad_intel_validation` | 10, 11, 15 | 3100, 8100, 8101, 8102 | Matching evals; runs next to dev |

Useful options:

| Command | Effect |
| --- | --- |
| `up dev --mock-olostep` | Replaces the web-scraping provider with a network-free mock |
| `up dev --fixture-extraction` | Writes one quoted fixture fact per page, no model call |
| `up dev --gemini` | Uses real model calls, capped by `INROAD_MAX_LLM_CALLS` (default 40) |
| `up acceptance --fresh` | Drops and recreates only that profile's databases and Redis DBs |
| `restart api` / `stop web` / `start intel-worker` | Control one service. Names: `api`, `api-worker`, `web`, `sourcing-api`, `sourcing-worker`, `intel-api`, `intel-worker` |

Extraction is stubbed (no model calls) unless you pass `--gemini` or `--fixture-extraction`. The script never prints secrets: database URLs are derived from the repos' `.env` files and exported to each process.

Two things in your env files must match the script:

- The script reads each repo's `DATABASE_URL` and asserts the database name at the end of it. Expected names: `inroad` for sourcing, `inroad_api` for the API, `inroad_intel_dev` for intelligence. It then swaps in the profile's database name. If your `.env` ends in something else it stops with `unexpected DATABASE_URL in .env`.
- `introlee-web/.env.local` must exist and `introlee-web/node_modules` must be installed, or `up` stops with a message.

### Option B: start each process yourself

Use this when you only work on one service. Run each command in its own terminal.

```bash
# introlee-sourcing
uv run uvicorn app.main:app --reload --port 8001
uv run arq app.jobs.worker.WorkerSettings

# introlee-intelligence
uv run uvicorn app.main:app --port 8002
uv run arq app.jobs.worker.WorkerSettings

# introlee-api
uv run uvicorn app.main:app --reload --port 8000
uv run arq app.jobs.worker.WorkerSettings

# introlee-web
pnpm dev
```

`introlee-api/scripts/dev.sh` starts the API and its worker together, but it calls `docker compose -f ../docker-compose.yml`, a path that does not exist in the documented layout. Start the containers yourself and run the two commands above instead.

For sourcing without paid keys, use the bounded dev worker instead of the plain arq command:

```bash
uv run python scripts/run_dev_worker.py --profile dev --extraction stub --mock-olostep
```

It refuses to start if `DATABASE_URL`, `REDIS_URL` or `ARQ_QUEUE_NAME` do not match the profile, if the database is not on localhost, or if a flag outside its allowed set is on.

## 7. Verify it works

| Check | Command | Expected |
| --- | --- | --- |
| API | `curl http://127.0.0.1:8000/health` | JSON with `"status":"ok"` |
| Sourcing | `curl http://127.0.0.1:8001/health` | a 200 response |
| Intelligence | `curl http://127.0.0.1:8002/health` | a 200 response |
| API docs | open `http://127.0.0.1:8000/docs` | Swagger UI |
| Web | open `http://localhost:3000` | the landing page, and `/login` loads |
| All of it | `introlee-docs/local/introlee-local.sh status` | every line says `up` |

Open the app at `http://localhost:3000`, not `http://127.0.0.1:3000`. The API allows one browser origin (`ALLOWED_ORIGIN`, default `http://localhost:3000`) and the browser blocks calls from any other.

Then sign up in the browser. With no mail credentials the verification link is written to the API log (`~/.inroad-local/dev/api.log` when you use the script). Open it to verify the account, finish onboarding, and start a company research from the Companies page.

For a full scripted check, see the acceptance run in [Testing](testing.md).

## Seeding data

There is no seed command for a local database. Sign up through the UI, or use the sourcing worker's intakes and research runs to fill the `sourcing` schema. `introlee-api/scripts/seed_test_users.py` exists, but it is written for a shared staging environment and says so in its header. Do not run it against a laptop database you care about, and never against production.

## Optional: introlee-agents

Agents is off by default in the API (`INROAD_AGENTS_ENABLED` is false) and the local script does not start it. To run it:

```bash
cd introlee-agents
uv sync
cp .env.example .env
uv run alembic upgrade head
uv run uvicorn app.main:app --port 8003
uv run arq app.jobs.worker.WorkerSettings
```

Then set the agents variables in `introlee-api/.env` (names are in its `.env.example`, all prefixed `INROAD_AGENTS_`) and generate a key pair with `uv run python scripts/generate_service_keypair.py`. Agents needs `INROAD_API_BASE_URL`, `SOURCING_BASE_URL`, `INTELLIGENCE_BASE_URL`, a model key and its trusted issuers. Its README mentions a workspace-level `run-local.sh`; no such script exists in the repositories.

## Common problems

The short list is below. The full list, with causes, is in [Troubleshooting](troubleshooting.md).

| Symptom | Likely cause |
| --- | --- |
| `port 8000 is already in use` from the script | A previous stack or another app holds the port. Run `introlee-local.sh down` or stop it |
| `Docker is not running` | Start Docker Desktop, then `docker compose up -d` in `introlee-sourcing` |
| `unexpected DATABASE_URL in .env` | The database name in `.env` is not the one the script expects (see above) |
| Browser shows CORS errors | You opened `127.0.0.1` instead of `localhost` |
| Research never finishes | The API worker or the sourcing worker is not running |
| Sourcing answers 503 on `/v1` routes | `SERVICE_AUTH_TRUSTED_ISSUERS` or the caller allow-list is empty |

## Next steps

- Read [Repositories](repositories.md) to see where code lives.
- Read [Testing](testing.md) and run the suites before your first change.
- Follow [Contributing workflow](contributing-workflow.md) for the pull request flow.
