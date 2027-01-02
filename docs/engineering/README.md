# Engineering guide

This section is for engineers who want to run, change or extend Introlee. It covers how to get a full stack running on a laptop, how the repositories fit together, the rules the code follows, how tests and CI work, and step-by-step guides for the two most common extensions: a new data source and a new agent tool. Every statement here is checked against the code, scripts and workflows in the repositories.

## Start here

| If you want to... | Read |
| --- | --- |
| Run everything on your machine | [Getting started](getting-started.md) |
| Know which repo does what, and how each is run, tested and released | [Repositories](repositories.md) |
| Make your first change | [Contributing workflow](contributing-workflow.md) |
| Understand how the services fit together | [Architecture overview](../architecture/overview.md) |
| Understand the tables and schemas | [Data model](../architecture/data-model.md) |

## All pages

| Page | What it covers |
| --- | --- |
| [Getting started](getting-started.md) | Prerequisites, cloning, Postgres and Redis, env files, migrations, the local stack script, ports, verification |
| [Repositories](repositories.md) | One entry per repo: purpose, language, run and test commands, port, default branch, release path, dependency diagram |
| [Code standards](code-standards.md) | The rules enforced by linters, type checkers and review |
| [Testing](testing.md) | Test layout per repo, test databases, frontend tests, the browser acceptance script, evals, and how CI runs them |
| [CI and releases](ci-and-releases.md) | Workflows, secret and malware scans, dependency updates, the branch model, versioning and deployment triggers |
| [Contributing workflow](contributing-workflow.md) | Issue to pull request to merge, commit style, sign-off, review expectations |
| [Adding a data source](adding-a-data-source.md) | How a sourcing collector is built, registered, switched on and tested |
| [Adding an agent tool](adding-an-agent-tool.md) | How a connector method, a sub-agent and a Concierge tool are built and tested |
| [Database migrations](database-migrations.md) | Alembic conventions per service, naming, rollbacks, rules for shared clusters |
| [Troubleshooting](troubleshooting.md) | Verified failures with causes and fixes |
| [Platform performance audit](platform-performance-audit.md) | January 2027: what was slow, what changed, before and after numbers, what is open |

## The repositories at a glance

| Repo | Role | Port |
| --- | --- | --- |
| `introlee-web` | Next.js frontend | 3000 |
| `introlee-api` | The only API the browser calls, plus its arq worker | 8000 |
| `introlee-sourcing` | Reads the public outside world, owns the `sourcing` schema | 8001 |
| `introlee-intelligence` | Matching and the opportunity feed, owns the `intel` schema | 8002 |
| `introlee-agents` | Planner, sub-agents and Ask Introlee chat, owns the `agents` schema | 8003 |
| `introlee-admin` | Maintainer admin panel (early stage, no app code on `main` yet) | none |
| `introlee-docs` | Documentation and the local full-stack scripts | none |

## Ground rules in one paragraph

Every schema change is an Alembic migration. Every query on user data filters by `user_id`. Services never read each other's tables. The browser only talks to `introlee-api`. No test may reach the public network. Nothing secret is ever committed. Pull requests are small, tested and signed off. The rest of this section explains how each of those rules is applied and checked.

## Suggested reading order

| You are | Read in this order |
| --- | --- |
| A first-time contributor | Getting started, Repositories, Contributing workflow, Code standards |
| Fixing a bug | Troubleshooting, Testing, then the repo's own README |
| Adding a feature that needs data | Repositories, Adding a data source, Database migrations, Testing |
| Working on agents or chat | Repositories, Adding an agent tool, Testing (evals) |
| A maintainer preparing a release | CI and releases, Database migrations |

## Where each rule is enforced

| Rule | Checked by |
| --- | --- |
| Lint, format, imports | ruff in each Python repo, ESLint and Prettier in the web repo |
| Types | mypy in sourcing, intelligence and agents; `tsc` strict in web |
| No network in tests | Autouse fixtures in each backend `tests/conftest.py` |
| Schema changes only by migration | Review, plus tests that build the test database from migrations and compare models to them |
| `user_id` on every user-data query | Review and per-feature tests |
| No committed secrets | gitleaks in CI, `.gitignore`, review |
| No malicious loaders in the tree or in new commits | `scripts/detect-malware.py` and `scripts/malware-scan.sh` in hooks and CI |
| Pull requests into `main` come from `staging` | `branch-flow` CI job in the API, web and agents repos |
| Commit message style | commit-msg hooks in the API and web repos, plus review |
| Sign-off on commits | The contributing guides, plus review |

## Glossary

| Term | Meaning |
| --- | --- |
| arq | The Redis-backed job queue library. Each service has an API process and an arq worker process |
| Service token | A short-lived Ed25519-signed JWT one Introlee service sends to another, with an audience and a scope |
| Dossier | The structured, evidence-backed company report that sourcing produces and the API stores per user |
| Intake | A scheduled sourcing job that pulls leads from one public source into `register_discoveries` |
| Profile (local stack) | A named set of databases, Redis DBs, queues and ports used by `introlee-local.sh`: `dev`, `acceptance`, `validation`, `signals` |
| Journey | A user path through the product, such as job seeker or founder. Backends keep journey code in `pipelines/<journey>/` |
| Concierge | The Ask Introlee chat agent in `introlee-agents` |
| Sub-agent | A catalogue entry in `introlee-agents` that the planner can schedule |
| Eval | A measurement of output quality against labeled or expected data. Not a pass or fail test |

## Quick commands

| Task | Command |
| --- | --- |
| Start the full local stack | `introlee-docs/local/introlee-local.sh up` |
| Check it | `introlee-docs/local/introlee-local.sh status` |
| Stop it | `introlee-docs/local/introlee-local.sh down` |
| Python checks | `uv run ruff check . && uv run ruff format --check . && uv run pytest` |
| Web checks | `pnpm format:check && pnpm typecheck && pnpm test && pnpm lint && pnpm build` |
| New migration | `uv run alembic revision --autogenerate -m "message"` |
| Browser acceptance | `node introlee-docs/local/acceptance.mjs` |
| Signed commit | `git commit -s -m "Imperative summary"` |

## Conventions used in these pages

- Commands are run from the repository named in the heading unless a path says otherwise.
- `uv run` means the repo's own virtual environment, created by `uv sync`.
- Environment variables are named but never given real values. Copy `.env.example` and fill in your own.
- Paths are relative to the repository root unless they start with another repo name.

If a page here disagrees with the code, the code wins. Please open an issue or a pull request against `introlee-docs` to fix the page.
