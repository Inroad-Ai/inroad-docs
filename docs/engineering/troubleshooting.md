# Troubleshooting

This page lists failures that contributors hit when running or testing Introlee, with the cause and the fix. Each entry is tied to behavior in the code or scripts, and the exact message is quoted where one exists. If you solve a new problem, add it here.

## How to look at what is happening

| Where | Command |
| --- | --- |
| Stack status (script) | `introlee-docs/local/introlee-local.sh status [profile]` |
| Service logs (script) | `~/.inroad-local/<profile>/*.log` (`api.log`, `api-worker.log`, `sourcing-api.log`, `sourcing-worker.log`, `intel-api.log`, `intel-worker.log`, `web.log`, `migrate-*.log`) |
| Health | `curl http://127.0.0.1:8000/health` (8001 sourcing, 8002 intelligence, 8003 agents) |
| What holds a port | `lsof -nP -iTCP:8000 -sTCP:LISTEN` |
| Containers | `docker ps`, `docker logs inroad-sourcing-postgres` |
| Redis keys for one profile | `docker exec inroad-sourcing-redis redis-cli -n 2 dbsize` |
| Migration state | `uv run alembic current` and `uv run alembic heads` in the service repo |

## Ports

### `port 8000 is already in use; run '.../introlee-local.sh down' or stop it first`

The script checks ports 3000, 8000, 8001 and 8002 before it starts. Something already listens there: a previous stack, another dev server, or a container.

Fix: run `introlee-docs/local/introlee-local.sh down`, then `up`. If it still fails, find the process with `lsof -nP -iTCP:<port> -sTCP:LISTEN` and stop it. The `validation` profile uses 3100 and 8100 to 8102 so it can run beside `dev`.

### Postgres or Redis will not start: port 5432 or 6379 taken

`introlee-api/docker-compose.yml` and `introlee-sourcing/docker-compose.yml` both publish 5432 and 6379. Run one at a time. A Postgres installed on the host (for example from Homebrew) also holds 5432.

Fix: stop the other compose stack (`docker compose down` in that repo) or the host service. Use the sourcing compose file for the local script, because the script starts containers named `inroad-sourcing-postgres` and `inroad-sourcing-redis`.

## Docker and containers

### `Docker is not running`

The script runs `docker info` first. Start Docker Desktop (or the Docker daemon) and retry.

### `Error response from daemon: No such container: inroad-sourcing-postgres`

The script uses `docker start`, which only starts existing containers. They are created by `docker compose up -d` in `introlee-sourcing`. Run that once.

## Environment and settings

### API will not import, or crashes with an empty `DATABASE_URL`

`DATABASE_URL` is required in `introlee-api`. Copy `.env.example` to `.env` and set it. In `introlee-sourcing`, `introlee-intelligence` and `introlee-agents`, an empty `DATABASE_URL` is allowed only while `ENV=development`. Otherwise startup fails with `DATABASE_URL is required when ENV is not 'development'`.

### `ARQ_QUEUE_NAME must be set, and not to arq's shared default`

Sourcing, intelligence and agents refuse an empty queue name and arq's default `arq:queue`, so workers on a shared Redis never take each other's jobs. Use the value from `.env.example` (`arq:sourcing`, `arq:intelligence`, `arq:agents`). The API uses `INROAD_ARQ_QUEUE_NAME` (default `arq:queue`) and must differ from the others.

### `FERNET_KEY is not configured`, or a decrypt or invalid key error

`introlee-api` encrypts stored provider keys with a Fernet key. Generate one and set `FERNET_KEY`:

```bash
uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Do not reuse `JWT_SECRET`. If you change the key, anything already encrypted with the old key cannot be read.

### `unexpected DATABASE_URL in .env` from the local script

The script derives each profile's database URL from the repo's `.env` and asserts the database name at the end of it: `inroad` for sourcing, `inroad_api` for the API, `inroad_intel_dev` for intelligence. Edit the `DATABASE_URL` in that repo's `.env` so it ends in the expected name. The script then swaps in the profile's database.

### `introlee-web/.env.local is missing` or `run: (cd introlee-web && pnpm install ...)`

`up` needs `introlee-web/.env.local` (copy `.env.example`) and `introlee-web/node_modules`. Install with `pnpm install --frozen-lockfile`.

### Login works but pages redirect to login, or tokens are rejected

`JWT_SECRET` in `introlee-web/.env.local` must equal `JWT_SECRET` in `introlee-api/.env`. The web app verifies the access token's signature locally.

## Browser and CORS

### Every API call fails in the browser with a CORS error

The API allows one browser origin, `ALLOWED_ORIGIN`, which defaults to `http://localhost:3000`. You opened `http://127.0.0.1:3000`. Use `http://localhost:3000`. To serve the web app from another origin, set `ALLOWED_ORIGIN` (and `APP_URL`) on the API to match.

### `NEXT_PUBLIC_API_URL` change has no effect

It is inlined at build time. Restart `pnpm dev` or rebuild.

### The typed client does not match the API

Regenerate it with the API running: `pnpm generate-api-client`. It reads `${NEXT_PUBLIC_API_URL:-http://127.0.0.1:8000}/openapi.json`.

## Redis and workers

### API fails at startup, or enqueue calls fail, with a Redis connection error

The API opens an arq pool on startup, so Redis must be reachable at `REDIS_URL` (default `redis://localhost:6379`) even for routes that do not enqueue. Start the container and check with `docker exec inroad-sourcing-redis redis-cli ping`.

### Research or matching never finishes

Background work runs only in workers. Check that the API worker (`arq app.jobs.worker.WorkerSettings` in `introlee-api`) and the sourcing worker are running. With the script, `status` prints `api-worker`, `sourcing-worker` and `intel-worker` as `up` or `DOWN`. A worker and its API must use the same `REDIS_URL` and queue name.

### Jobs sit in the queue after you change a queue name

Jobs queued under the old name are stranded. Drain the old queue before you rename it on a running instance, or flush that Redis DB in local development.

### The sourcing worker refuses to start

`scripts/run_dev_worker.py` checks that `DATABASE_URL`, `REDIS_URL` and `ARQ_QUEUE_NAME` match the chosen profile, that the database is on localhost, and that no flag outside its allowed set is on. It prints the problems it found. Fix the env, or use the script's `--profile` that matches your `.env`. Collector flags are off in `.env` by design. The local script turns on only the ones it needs for its processes.

### Requests get 429

The API rate-limits auth and paid routes with counters in Redis (`INROAD_RATE_LIMIT_ENABLED`). In the `dev` profile the limits stay on so you can see them. The `acceptance` and `validation` profiles switch them off. Behind a proxy, set `INROAD_TRUSTED_PROXY_HOPS` to the number of proxies, or every client looks like one address.

## Service authentication

### Sourcing or intelligence answers 503 on every `/v1` route

No trusted issuers are configured, so service authentication is unavailable and the route answers `503` before it looks at the request. Set `SERVICE_AUTH_TRUSTED_ISSUERS` with the caller's public key entry and put the caller in the service's allow-list (`INTELLIGENCE_CALLERS` in intelligence, the `*_CALLERS` lists in sourcing).

Generate keys with `uv run python scripts/generate_service_keypair.py` in the calling repo. It prints the private key lines for that repo and the public entry for the callee. For intelligence calling sourcing, `introlee-docs/local/link-intelligence.py` does both sides for the local stack.

### 401 or 403 from a service call

Sourcing's error codes say which check failed:

| Status and code | Meaning |
| --- | --- |
| 503 `service_auth_unavailable` | No trusted issuers configured |
| 401 `missing_service_token` | No bearer token was sent |
| 401 `invalid_service_token` | Bad signature, wrong audience, wrong issuer or key id, or expired. Token lifetimes are short, so a large clock skew also fails |
| 403 `caller_not_authorized` | The caller is not in the route's allow-list |
| 403 `insufficient_scope` | The token lacks the scope the route needs |

Sourcing's allow-lists are JSON lists of service names and are empty by default, which refuses everyone: `RESEARCH_COLLECT_CALLERS`, `RESEARCH_READ_CALLERS`, `PEOPLE_COLLECT_CALLERS`, `PEOPLE_READ_CALLERS`, `SIGNAL_COLLECT_CALLERS` and `SIGNAL_READ_CALLERS`. Add `"inroad-api"` (and `"inroad-intelligence"` to `SIGNAL_READ_CALLERS`) for the routes you use.

### Research and matching are unavailable but login works

`INROAD_SOURCING_BASE_URL` or the API's signing key (`INROAD_SERVICE_TOKEN_KEY_ID`, `INROAD_SERVICE_TOKEN_PRIVATE_KEY`) is empty. Auth, profile and saved companies still work without them. Set both and restart the API and its worker.

## Migrations

### `Multiple head revisions are present`

Two migrations share a parent. Run `uv run alembic heads`, then re-point your migration's `down_revision` at the other head, or create a merge revision with `uv run alembic merge -m "merge heads" <rev1> <rev2>`. See [Database migrations](database-migrations.md#parallel-branches-and-multiple-heads).

### `Can't locate revision identified by '...'`

The database's version table names a revision your checkout does not have. You switched to an older branch after migrating on a newer one. Check out the branch that has it, or use a fresh database. In local profiles the script's `--fresh` option (acceptance and validation only) recreates the databases.

### Autogenerate wants to drop tables that are not yours

You ran it in a repo whose `env.py` lacks the schema filter, or against the wrong database. Sourcing, intelligence and agents filter to their own schema. Confirm the revision you generated touches only `schema=SCHEMA` objects and delete everything else.

### `relation "..." does not exist` after pulling

New migrations arrived. Run `uv run alembic upgrade head` in that repo. With the script, run `up` again; it migrates on every start.

### `permission denied to create database` in tests

The test conftest creates `inroad_test`, `inroad_sourcing_test`, `inroad_intel_test` or `inroad_agents_test` on the server in `DATABASE_URL`. The role needs `CREATEDB`. The compose Postgres role (`inroad`) is a superuser and works. For another server, run `ALTER ROLE <role> CREATEDB;`.

## Tests

### `tests may not resolve 'x.example.com': mock the provider` or `tests may not connect to ...`

A test tried to reach the network. The autouse fixture in `tests/conftest.py` blocks every non-loopback lookup and connection on purpose. Mock the call with `httpx.MockTransport`, or use the fake the suite already provides. Do not weaken the guard.

### A test passes alone and fails in the full run (or the reverse)

Process-wide singletons (the API's cache and history, the rate-limit store, in-process caches) leak between tests unless reset. The API's `reset_state` fixture clears them. If you add a new singleton, reset it in the conftest. Run the whole suite before you push.

### Redis errors in tests

The API suite needs a reachable Redis because the app opens an arq pool. The agents suite uses `AGENTS_TEST_REDIS_URL` (default `redis://localhost:6379/14`). Intelligence tests need no Redis. If another stack is using DB 14 or the default DB, set the variable to a spare database number:

```bash
API_TEST_DB_NAME=inroad_test_mine REDIS_URL=redis://localhost:6379/7 uv run pytest
```

### Four sourcing tests drop databases

`test_people_migration.py`, `test_people_roles.py`, `test_research_run_migrations.py` and `test_signal_migration.py` create and drop fixed-name scratch databases (and roles) on the server in `DATABASE_URL`. Run them only on a disposable Postgres. Skip them on a shared server with `--ignore=tests/<file>`.

### Tests behave differently on your machine than in CI

CI has no `.env`. The fixtures blank provider keys and base URLs, but anything else you export in your shell can still change behavior. Run with a clean environment: `env -i PATH="$PATH" HOME="$HOME" DATABASE_URL=... REDIS_URL=... uv run pytest`.

### `uv sync --frozen` fails in CI

`pyproject.toml` and `uv.lock` disagree. Run `uv lock`, commit `uv.lock`, push.

### `pnpm build` fails but `pnpm dev` works

The build also type-checks and lints. Run `pnpm typecheck` and `pnpm lint`. CI additionally runs `pnpm format:check`, so run `pnpm format` if that fails.

## The acceptance script

### `Cannot find module 'playwright'`

`local/acceptance.mjs` loads Playwright from `PLAYWRIGHT_MODULE`, and falls back to a path inside the author's npx cache. Install Playwright anywhere and point the variable at the package directory, for example `PLAYWRIGHT_MODULE=/path/to/node_modules/playwright`. Install a Chromium build with `npx playwright install chromium`.

### Signup step cannot find the verification link

The script reads the link from the API log. That works only when `GMAIL_REFRESH_TOKEN` is empty, so the API logs the link instead of sending mail, and when the API runs under the script (log at `~/.inroad-local/acceptance/api.log`).

## Git hooks and commits

### Commit rejected: "Commit message contains an em dash" or "mentions an AI tool"

The commit-msg hooks in `introlee-api` and `introlee-web` reject em dashes, `Co-Authored-By` lines, and the words `generated with`, `claude` and `anthropic` (case-insensitive). Rewrite the message. A `Signed-off-by` line is allowed.

### Hook says `MALWARE-SCAN FAIL`

The scanner found a pattern it treats as a malicious loader. Read the file and rule it names. Do not bypass it with `--no-verify`, because CI runs the same scan. If you believe it is a false positive, ask a maintainer.

### `pre-commit: command not found`

Install it with `uv tool install pre-commit`, then `pre-commit install` in `introlee-api`. In `introlee-web` the hooks are Husky hooks installed by `pnpm install` (the `prepare` script). If you installed with `--ignore-scripts`, run `pnpm exec husky`.

## Docker image builds

### Migrations fail inside the API image

The API Dockerfile copies only `app/`, so `alembic` and `alembic.ini` are not in the image. Run the API's migrations from a source checkout. The sourcing, intelligence and agents images do include Alembic.

## Still stuck

Open an issue in the repo that owns the failing service. Include the command you ran, the exact message, your OS, and the relevant log from `~/.inroad-local/<profile>/`. Remove secrets before you paste anything.
