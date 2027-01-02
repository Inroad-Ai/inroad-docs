# Testing

Introlee has four Python test suites, one Vitest suite for the web app, a browser acceptance script that drives the whole stack, and evals that measure matching and agent quality. This page explains what each one covers, the fixtures and databases they use, how to run them, and how CI runs them. The core rule is simple: no test may reach the public network or spend a paid provider key.

## Summary

| Repo | Framework | Needs | Command | Approx. size |
| --- | --- | --- | --- | --- |
| `introlee-api` | pytest, pytest-asyncio (`asyncio_mode = auto`) | Postgres, Redis | `uv run pytest` | about 140 test modules plus subpackages |
| `introlee-sourcing` | pytest, pytest-asyncio | Postgres, Redis | `uv run pytest` | about 180 test modules plus subpackages |
| `introlee-intelligence` | pytest, pytest-asyncio | Postgres only | `uv run pytest` | tests mirror `app/` |
| `introlee-agents` | pytest, pytest-asyncio | Postgres, Redis | `uv run pytest` | `tests/` by module |
| `introlee-web` | Vitest, Node environment | none | `pnpm test` | `*.test.ts` files beside `lib/` and `components/` code |
| Whole stack | Playwright script | the full local stack | `node local/acceptance.mjs` (from `introlee-docs`) | 18 browser checks |

## Rules that apply everywhere

1. **No public network.** Each backend's `tests/conftest.py` has an autouse fixture that rejects any DNS lookup or socket connect to a non-loopback address. A test that forgets a mock fails with `tests may not resolve ...` or `tests may not connect to ...` instead of calling a real service.
2. **No provider keys.** The same fixtures blank LLM, scraping, Google, Apollo and Hunter keys and the sibling-service base URLs, whatever your `.env` holds. A forgotten mock cannot bill a provider.
3. **Outbound HTTP is mocked.** Use `httpx.MockTransport`. In sourcing, `tests/mock_transport.py` adds a streaming variant used by the fetcher tests.
4. **Real Postgres for data tests.** Database tests run against a real database that Alembic builds. Each test runs inside a transaction that is rolled back, so nothing a test writes survives it.
5. **Test the failure path.** Cover timeouts, malformed responses and empty results, not only the happy path.
6. **A test that only works with a live key is not part of the suite.** Put it under `evals/` or `scripts/` and run it by hand.

## Test databases

Each backend creates its own test database on first use, runs `alembic upgrade head` against it once per session, and then isolates each test with a rolled-back transaction. The Postgres user needs permission to create databases.

| Repo | Default test database | Override variable | Redis |
| --- | --- | --- | --- |
| `introlee-api` | `inroad_test` | `API_TEST_DB_NAME` | `REDIS_URL` must be reachable (the app opens an arq pool at startup) |
| `introlee-sourcing` | `inroad_sourcing_test` | `SOURCING_TEST_DB_NAME` | `REDIS_URL` |
| `introlee-intelligence` | `inroad_intel_test` | `INTEL_TEST_DB_NAME` | not needed |
| `introlee-agents` | `inroad_agents_test` | `AGENTS_TEST_DB_NAME` | `AGENTS_TEST_REDIS_URL`, default `redis://localhost:6379/14` |

The test database name is derived from the server in `DATABASE_URL`, so point `DATABASE_URL` at a local Postgres first.

If another stack shares your Postgres or Redis, give your run its own database and a spare Redis DB:

```bash
API_TEST_DB_NAME=inroad_test_mine REDIS_URL=redis://localhost:6379/7 uv run pytest
SOURCING_TEST_DB_NAME=inroad_sourcing_mytest REDIS_URL=redis://localhost:6379/14 uv run pytest
```

Migration tests need extra care. In `introlee-sourcing`, four tests create and drop fixed-name scratch databases on the server in `DATABASE_URL`, and `test_people_roles.py` also creates database roles, which needs a superuser connection:

- `tests/test_people_migration.py`
- `tests/test_people_roles.py`
- `tests/test_research_run_migrations.py`
- `tests/test_signal_migration.py`

Run them only against a disposable Postgres such as the compose one. On a shared server, skip them with `--ignore=tests/<file>` for each. `test_people_roles.py` skips itself when the connection is not a superuser.

## introlee-api

Layout of `tests/`:

| Path | What it covers |
| --- | --- |
| `tests/test_*.py` | One module per feature: auth, companies, contacts, enrichment, goals, outreach, OAuth flows, crypto, rate limits, the match graph and more |
| `tests/contract/` | `research_dossier_v2.json`, the dossier contract shared with sourcing |
| `tests/founder_customers/`, `tests/job_seeker/`, `tests/meet_people/` | Journey pipelines |
| `tests/outreach_*/` | The outreach writer, governor and evidence packages |
| `tests/helpers.py`, `tests/goal_helpers.py`, `tests/fake_intelligence.py` | Builders and fakes |

Autouse fixtures in `tests/conftest.py` that every test gets:

| Fixture | What it does |
| --- | --- |
| `reset_state` | Clears the in-process cache and history before and after each test |
| `rate_limit_store` | Replaces Redis counters with an in-memory store |
| `sent_emails` | Captures email instead of calling Gmail |
| `no_paid_providers` | Blanks provider keys, blanks sourcing and intelligence URLs, turns agents off, and guards DNS and sockets |
| `no_live_people_lookup`, `no_ai_chips` | Stop two background lookups from reaching the network or Redis |

Database fixtures:

| Fixture | Scope | Use |
| --- | --- | --- |
| `test_database_url` | session | Creates and migrates the test database once |
| `db_session` | function | An `AsyncSession` in a transaction that is rolled back. Pass it straight to the service layer under test |

The API tests call services directly with `db_session` rather than going through the ASGI transport, because sharing an asyncpg connection across tasks causes problems. HTTP-level tests use `httpx.ASGITransport` with dependency overrides.

## introlee-sourcing

| Path | What it covers |
| --- | --- |
| `tests/test_*.py` | Parsers, planners, ATS adapters, intakes, extraction, quotas, research lifecycle, migrations |
| `tests/contract/` | The shared dossier contract fixture |
| `tests/fixtures/` | Recorded HTML and JSON bodies, such as `betalist_home.html` |
| `tests/founder_customers/`, `tests/job_seeker/`, `tests/people_search/` | Journey pipelines |
| `tests/mock_transport.py` | Mock transports that stream bodies like a real response |
| `tests/fake_llm_provider.py` | A deterministic stand-in for the structured model provider |
| `tests/service_auth_helpers.py`, `tests/a03_helpers.py` | Build signed service tokens for route tests |

`conftest.py` pins `LLM_PROVIDER=anthropic` for the run, turns the scraping provider and discovery off, and guards the network. The pattern for a new intake test is in `tests/test_betalist_intake.py`: build a small HTML or JSON page in the test, feed it to the pure parser, then run the service against a mock transport and an in-memory store.

## introlee-intelligence

`tests/` mirrors `app/`: `core/`, `profiles/`, `opportunities/`, `matching/`, `ratings/`, `queries/`, `jobs/`. Shared builders live in `tests/support/` (`factories.py`, `fake_sourcing.py`, `service_tokens.py`). Sourcing is always faked. `tests/test_migrations.py` checks that the migration lands only in the `intel` schema and that models and migrations agree.

## introlee-agents

| Path | What it covers |
| --- | --- |
| `tests/agents/` | One module per sub-agent, using a fake sourcing client |
| `tests/connectors/` | Connector retry rules, signing, path checks, the tool registry |
| `tests/runtime/` | Concierge turns, plans, approvals, daily review, projects. Fakes in `tests/runtime/fakes.py` |
| `tests/evals/test_playbooks.py` | Eval set in `evals/people.json`: default plans validate and use the person's own words. Runs in CI with no model |
| `tests/test_alembic_drift.py` | `alembic check` is clean even with LangGraph's checkpoint tables present |
| `tests/test_migrations.py` | Migration checks |

The conftest also clears signing keys, provider keys and trusted issuers so a test sets only what it needs. Outbound HTTP goes through `httpx.MockTransport`.

## introlee-web

Vitest runs in a Node environment and picks up `lib/**/*.test.ts`, `components/**/*.test.ts` and `scripts/**/*.test.ts` (see `vitest.config.ts`). The `@` alias maps to the repo root. The existing tests cover pure logic: fit and funding helpers, state machines, parsers, query builders. There is no component or browser test in this repo. UI behavior is covered by the acceptance script below.

Put a test file next to the module it tests, named `<module>.test.ts`. Keep logic in `lib/` as pure functions so it can be tested without React.

CI also runs `pnpm typecheck`, `pnpm lint`, `pnpm format:check` and `pnpm build`. A change can pass tests and still fail the build, so run all of them. See [Repositories](repositories.md).

## Acceptance script

`introlee-docs/local/acceptance.mjs` drives the real web app, API, API worker and sourcing in Chromium. It uses disposable users with `example.com` addresses and generated passwords stored only in a mode-600 file under `~/.inroad-local/acceptance/report/`. It spends no paid provider calls: extraction is a fixture provider and the scraping provider is mocked by the acceptance worker.

Run it:

```bash
introlee-docs/local/introlee-local.sh up acceptance --fresh --mock-olostep --fixture-extraction
node introlee-docs/local/acceptance.mjs
introlee-docs/local/introlee-local.sh down acceptance
```

It needs Playwright and a Chromium build. Set `PLAYWRIGHT_MODULE` to the path of the `playwright` package; without it the script falls back to a path inside the author's npx cache that will not exist on your machine. It prints `PASS` or `FAIL` per check and writes screenshots and a report to `~/.inroad-local/acceptance/report/`.

The 18 checks cover login, signup and email verification (the link is read from the API log), onboarding, navigation, research reports with sources and provenance, refresh and resubmit behavior, a failed run and its retry, an API restart in the middle of research, a second user seeing none of the first user's data, display of products, leadership and open jobs, unknown data never shown as negative, job matching through mocked discovery, mobile layout, and no unexpected console errors.

This script is not run in CI. Run it before a change that touches the research flow, auth or the web shell.

## Evals

Evals measure quality. They are not pass or fail tests, and none of them run in CI except the offline parts noted below.

| Eval | Where | What it does | Needs |
| --- | --- | --- | --- |
| Matching eval | `introlee-api/evals/matching/` | Runs saved profiles (`profiles/*.json`) through the real match path on the `validation` stack, then scores results against human labels (`labels.json`). Real profiles and marks live in `evals/matching/private/`, which is gitignored | Uses the local stack |
| Planner eval | `introlee-agents/evals/run_planner.py` | Checks how often the model-written plan passes validation for the people in `evals/people.json`, and how it differs from the default plan | Calls the platform model in `.env` |
| Live scenarios | `introlee-agents/evals/live/scenarios.py` | Runs seeded people through the whole stack with a real model and writes a report to `evals/reports/` (not committed). Runs from `introlee-api` because it uses that repo's code | Calls a real model |
| Playbook eval | `introlee-agents/tests/evals/test_playbooks.py` | The offline part of the planner eval. Runs in CI | none |
| Eval set unit tests | `introlee-api/tests/test_eval_set.py`, `tests/test_eval_report.py` | Check the eval set loader and report code. Run in CI | none |

Run the matching eval:

```bash
introlee-docs/local/introlee-local.sh up validation --fresh --headless --cassette record   # first time
introlee-docs/local/introlee-local.sh eval run --profiles lahore-onsite-backend
introlee-docs/local/introlee-local.sh eval report <run dir>
```

The `--cassette record|replay|extend` option records scraping responses to a cassette file under `~/.inroad-local/validation/`, so later runs replay them without live calls. The validation stack has its own ports so it can run next to your dev stack. New companies found by a run are added to the labels with blank marks. Mark them, then run `eval report` to rescore without running again.

When you change agent behavior or prompts, add or update an eval under `evals/`.

## How CI runs the tests

| Repo | CI job | Services | Steps after install (`uv sync --frozen`) |
| --- | --- | --- | --- |
| `introlee-api` | `backend` | Postgres 15, Redis 7 | `ruff check`, `ruff format --check`, `pytest` |
| `introlee-sourcing` | `sourcing` | Postgres 15, Redis 7 | `ruff check`, `ruff format --check`, `mypy app`, `pytest` |
| `introlee-intelligence` | `intelligence` | Postgres 15 | `ruff check`, `ruff format --check`, `mypy app tests scripts`, `pytest` |
| `introlee-agents` | `agents` | Postgres 15, Redis 7 | `ruff check`, `ruff format --check`, `mypy app tests`, `pytest` |
| `introlee-web` | `frontend` | none | `pnpm install --frozen-lockfile`, `format:check`, `typecheck`, `test`, `lint`, `build` |

CI sets `DATABASE_URL`, `REDIS_URL` and `ENV=development` with throwaway credentials, and for the API a test `JWT_SECRET` and `FERNET_KEY` that are not real keys. Details are in [CI and releases](ci-and-releases.md).

## Adding tests: a short guide

1. Put the test where the code lives: `tests/test_<module>.py`, or a subfolder that mirrors `app/`.
2. Prefer the pure unit first. Parsers, planners and scoring rules have no I/O and need no fixtures.
3. For database code, take `db_session` and call the service or repository directly.
4. For HTTP clients, use `httpx.MockTransport` and assert on the request as well as the response.
5. For a route that needs a service token, use the helpers in `tests/support/` or `tests/service_auth_helpers.py` to sign a token for the test issuer.
6. Include the failure path.
7. Run the whole suite, not only your file. Autouse fixtures and shared state can hide ordering problems.

## Troubleshooting tests

See [Troubleshooting](troubleshooting.md) for permission errors on `CREATE DATABASE`, Redis connection errors, and tests that fail with `tests may not resolve`.
