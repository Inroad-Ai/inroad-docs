# Code standards

These are the rules IntroLee code follows. Some are enforced by tools (ruff, mypy, ESLint, Prettier, TypeScript strict mode, git hooks, CI). Others are enforced in review. This page says which is which, so you know what a green CI run proves and what a reviewer will still check. If a rule here conflicts with a task, raise it in the pull request rather than quietly breaking it.

## What is enforced by tools

| Area | Tool and config | What it enforces |
| --- | --- | --- |
| Python lint | ruff, `[tool.ruff]` in each `pyproject.toml` | Rule sets `E`, `F`, `I`, `UP`, `B`, `SIM`. Line length 100. `alembic/versions/` is excluded. Import order puts `app` as first-party |
| Python format | `ruff format --check .` | One formatter, no style debates |
| Python types | mypy, `[tool.mypy]`, run in sourcing (`mypy app`), intelligence (`mypy app tests scripts`) and agents (`mypy app tests`) | Type errors. `ignore_missing_imports` is on. It is not strict mode. `introlee-api` has no mypy step |
| Frontend lint | ESLint, `.eslintrc.json` extends `next/core-web-vitals` | React and Next.js correctness rules |
| Frontend format | Prettier, `.prettierrc.json` | Print width 100, trailing commas everywhere |
| Frontend types | `tsc --noEmit`, `tsconfig.json` has `"strict": true` | Strict TypeScript |
| Commit messages | `commit-msg` hook in `introlee-api` (pre-commit) and `introlee-web` (Husky) | No em dash, no `Co-Authored-By` line, no AI tool names |
| Malware and secrets | `scripts/detect-malware.py`, `scripts/malware-scan.sh`, gitleaks in CI | Obfuscated loader patterns and committed secrets |
| Branch flow | `branch-flow` CI job in `introlee-api`, `introlee-web`, `introlee-agents` | Pull requests into `main` must come from `staging` |

Run the same checks locally before you push. The exact commands per repo are in [Repositories](repositories.md). Ruff decides formatting. Do not argue with it in review.

## Principles

**KISS.** Build the simplest thing that solves the problem in front of you. Complexity has to earn its place.

**DRY, applied carefully.** Do not duplicate a business rule in two places where it can drift. Do not merge two pieces of code only because they look alike today. Extract a shared abstraction when the same concept has appeared three times, not two. A wrong abstraction costs more than duplication.

**YAGNI.** Do not add the option, parameter, generic version or extension hook for a case that does not exist yet.

## Layering

Keep each file to one job. If you cannot describe a file in one sentence without "and", split it. Treat 200 to 300 lines as a prompt to ask whether it is two files.

### introlee-api and introlee-sourcing (layer-first)

| Layer | Directory (API / sourcing) | Rule |
| --- | --- | --- |
| HTTP | `routers/` / `api/` | Parse the request, call a service, return a response. No business logic, no database calls, no long-running work. A route that starts research or outreach creates a job and returns |
| Logic | `services/` | Business logic. Does not know it runs behind FastAPI |
| Data access | `db/` | The only place that writes SQL or ORM queries |
| Shapes | `schemas/` | Every request and response is a Pydantic model. Nothing crosses a router boundary without one |
| Tables | `models/` | SQLAlchemy models |
| Jobs | `jobs/` | arq job functions. Thin: they call services and hold no business logic |
| Core | `core/` | Settings, logging, auth, database, Redis, errors. Only `core/` reads environment variables |

Extra rules for `introlee-api`:

- `pipelines/` holds LangGraph graphs and nodes. A node calls a service or the shared `BaseLLMProvider`, never Postgres or a scraping provider directly.
- A node is one file named for the verb it performs (`discover_candidates.py`, `save_matches.py`). The graph file (`company_match_graph.py`) only wires nodes together.
- Every node runs through the shared wrapper in `app/pipelines/step_logging.py`, so entry, exit and failure are written to `pipeline_steps` in one place.
- A user journey has its own folder, `pipelines/<journey>/`, with the same layers inside. Code only that journey uses stays there. One journey never imports from another.

Extra rules for `introlee-sourcing`:

- `domain/` holds pure types and policy objects with no SQLAlchemy, httpx or Pydantic.
- `net/` is the network boundary. `SafeFetcher` is the only thing that fetches public sites. Nothing outside `net/` imports `httpx` or `httpcore` for crawling.
- `discovery/`, `ats/`, `signals/`, `people/` hold pure parsers and policies. They fetch nothing. A `services/` orchestrator owns the fetcher and calls them.
- `utils/` holds small pure helpers only.

### introlee-intelligence and introlee-agents (feature-first)

Each feature or module is one package with fixed file names:

| File | Job |
| --- | --- |
| `router.py` | HTTP only |
| `service.py` | Logic |
| `repository.py` | The only code that touches Postgres for that feature's tables |
| `models.py` | SQLAlchemy models |
| `schemas.py` | Pydantic models for requests, responses and external payloads |

A feature uses another through its module by name, never by reaching into its tables. A feature owns its tables. `core/` imports no feature. In agents, one package per sub-agent (`agent.py`, `schemas.py`, `tools.py` as needed) and one package per connector (`client.py`, `tools.py`, `schemas.py`).

### introlee-web

- `components/ui/` holds design-system primitives. It is the only place allowed to reference raw design tokens. A `ui/` component never imports the API client or app state.
- `components/composed/` builds features out of `ui/` primitives. It never hardcodes a color, spacing value or font size.
- `styles/tokens.css` is the single source of color, type and spacing. If a token is missing, add it there first.
- `hooks/`: one hook per file, file name equals hook name, typed return value, one job per hook.
- `lib/`: pure functions grouped by domain (`lib/funding.ts`, `lib/fit.ts`). No catch-all `utils.ts`. A function with a single caller stays next to that caller.
- All backend calls go through the generated typed client in `lib/api-client/`. Never write a second hand-rolled `fetch` to the backend.

## Service boundaries

- The browser calls only `introlee-api`.
- A service reads and writes only its own schema. No cross-service foreign keys, and no service reads another's tables. Use the other service's API.
- `introlee-sourcing` tables hold public company data only. User data never goes there.
- Service-to-service calls use Ed25519 service tokens, verified against configured trusted issuers, with an audience, a scope and a caller allow-list. Never add a route that skips verification.

## Data and security

- Every table holding user data has `user_id UUID NOT NULL` from its first migration.
- Every query on a user-data table filters by `user_id` explicitly. There is no row-level security behind it, so a missing filter is a security bug, not a style issue. This applies inside arq jobs and pipeline nodes too: a job knows which user it runs for and filters on every call.
- In `introlee-intelligence`, a deliberate cross-user read (scoring, the match feed) says so in its docstring.
- Secrets are never committed, logged, put in an error message or echoed in a response. In `introlee-agents`, secrets are `SecretStr` and a user's own model key is held in memory for one call only.
- Validation errors never echo a request body when the body is user data.
- Validate everything at the boundary: request bodies, third-party responses, scraped pages, and LLM output. Parse LLM JSON into a Pydantic model before anything downstream trusts it.

## Errors

- Catch specific exceptions. No bare `except:` and no empty `catch`.
- If you catch an error and do not re-raise, add a one-line comment saying why that is correct.
- Never return `None`, an empty object or an empty list to hide a failure the caller must know about. Raise, or return a result that says it failed.
- Inside a pipeline node, a failure is written to `pipeline_steps` before it propagates or is routed around.
- Callers of paid or flaky providers handle timeouts and malformed output explicitly, and test that path.

## Types

- Python: annotate every function signature, including arq jobs and pipeline nodes. Every API input and output is a Pydantic model. Graph state is a typed model, not a bare dict. Treat `Any` and `dict` return types as a last resort. mypy checks this where it runs; elsewhere review does.
- TypeScript: strict mode stays on. No `any` without a comment explaining why it is unavoidable. Type props explicitly.

## Naming

- Name things for what they are, not for today's call site: `getUser`, not `getUserForProfilePage`.
- Booleans read as questions: `isHiring`, `hasError`, `canEdit`.
- Pipeline nodes and jobs are named for the verb they perform, not their position in a graph.
- A function does what its name says and nothing extra. A side effect is either in the name or the caller makes the second call explicitly.
- TypeScript: PascalCase components, camelCase functions and variables. Route folder names in `app/` are kebab-case.
- New environment variables follow the naming already used in that repo's `.env.example`. New `introlee-api` settings use the `INROAD_` prefix. Older settings such as `DATABASE_URL` and `JWT_SECRET` do not, and are not renamed.

## Magic values

A number or string with meaning gets a name: `MAX_RETRIES = 3`, not `if retries > 3`. This covers status strings, timeouts, queue names and model names. Model and provider identifiers live in configuration and resolve through the provider interface (`BaseLLMProvider` in `introlee-api`, `StructuredLLMProvider` in `introlee-sourcing`, per-role model choice in `introlee-agents`), never as a literal inside a node.

## One way to do each thing

Before you add a service function, component, node or helper, look for one that already does the job. Extend it. This matters most for:

- LLM calls: always through the provider interface, never a direct SDK call from a node or service.
- Outbound HTTP to public sites: always through `SafeFetcher` in sourcing.
- Backend calls from the web app: always the generated client.
- Styling: existing tokens and `ui/` components.
- Loading, error and empty states: match how the rest of the app does it.

## Performance

- No N+1. A loop that issues a database call, an API call or a model call per iteration must batch, or run with bounded concurrency and rate awareness.
- Every list endpoint is paginated from the start. The API uses `page` and `limit` query parameters; sourcing uses keyset cursors and a `limit` capped at 100.
- Long work runs in a worker, never inside a request. Streaming routes tail a Redis stream; they never run the work inside their own generator.

## Comments

The default is no comment. A good name and a small function come first. Write a comment only when not knowing the fact would cause a bug or invite someone to "fix" correct code. That means:

- A non-obvious constraint in a library or the runtime.
- Why a simpler-looking approach was rejected.
- Why a value that looks arbitrary has that value.
- Why an error is swallowed or treated as recoverable.

Keep it to one or two lines. Longer reasoning belongs in a design document. Do not write comments that restate the code, docstrings that describe the obvious, or migration and phase history.

Delete dead code. Do not commit commented-out blocks, unused imports, unused variables or leftover `print()` and `console.log()` calls. Git history is the archive.

## Writing style for text in the repo

Applies to comments, commit messages, docs and user-facing copy:

- Plain, direct English in short sentences.
- No em dashes, no emojis, no exclamation points.
- No hype words such as "seamless", "leverage" or "AI-powered".

## Tests and tooling expectations

- Add or update tests for every behavior you change, including the failure path (timeout, malformed response, empty result).
- Tests never reach the public network. See [Testing](testing.md).
- If you change a router or schema in `introlee-api`, confirm `/openapi.json` still reflects reality, then regenerate the web client.
- If you change a table, add a migration. See [Database migrations](database-migrations.md).

## Git and commits

- One logical change per commit. The repo should build and pass tests at every commit.
- Subject line in the imperative, about 60 characters or fewer, then a blank line and one to three sentences of context if the change is not obvious. Describe the change, not the process: "Add stage transition endpoint with first-touch timestamp", not "Update companies.py".
- No AI or tool attribution in a commit message. The hooks in `introlee-api` and `introlee-web` reject messages that mention an AI tool or carry a `Co-Authored-By` line.
- Sign off every commit (`git commit -s`). See [Contributing workflow](contributing-workflow.md).
- Branch names start with `feat/`, `fix/`, `refactor/`, `chore/` or `docs/`.
- Never skip hooks with `--no-verify`.

## Checklist before you open a pull request

1. Does the change follow a pattern already in the repo, or did I invent one without a reason?
2. If I added user data, does every query filter by `user_id`?
3. If I touched a pipeline node, does it log through the step wrapper on success and failure?
4. Did I paginate every list?
5. Any commented-out code, unused imports or debug output left?
6. Are backend calls through the typed client and model calls through the provider interface?
7. Does every new function and component have real types?
8. Did I test a failure path, not only the happy path?
9. Did lint, format, type check and tests pass locally?
10. Would a teammate understand this file in thirty seconds?
