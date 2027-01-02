# CI and releases

Every pull request and every push to an integration branch runs GitHub Actions. This page lists the workflows in each repository, what each check does and how to reproduce it locally, how secret and malware scanning work, how dependencies are updated, how branches and releases flow, and how deployments are triggered in general terms.

## Workflows per repository

| Repo | `ci.yml` jobs | `malware-scan.yml` | `dependabot.yml` |
| --- | --- | --- | --- |
| `introlee-api` | `branch-flow`, `malware-scan`, `gitleaks`, `backend` | yes | uv and GitHub Actions, weekly, target `staging` |
| `introlee-web` | `branch-flow`, `malware-scan`, `gitleaks`, `frontend` | yes | npm and GitHub Actions, weekly |
| `introlee-agents` | `branch-flow`, `malware-scan`, `gitleaks`, `agents` | yes | uv and GitHub Actions, weekly, target `staging` |
| `introlee-sourcing` | `malware-scan`, `gitleaks`, `sourcing` | yes | uv and GitHub Actions, weekly, target `main` |
| `introlee-intelligence` | `gitleaks`, `intelligence` | yes | uv and GitHub Actions, weekly, target `main` |
| `introlee-docs` | none (separate `secrets-scan.yml`) | yes | GitHub Actions, weekly, target `main` |
| `introlee-admin` | none (separate `secrets-scan.yml`) | none | GitHub Actions, weekly, target `main` |

Triggers:

- `ci.yml`: every pull request, and pushes to `main` and `staging` (API, web, agents) or `main` only (sourcing, intelligence).
- `malware-scan.yml`: every pull request, every push, a daily schedule at 03:17 UTC, and manual dispatch.

## The checks

### Branch flow

In `introlee-api`, `introlee-web` and `introlee-agents`, a `branch-flow` job fails any pull request into `main` whose head branch is not `staging`. The message tells you to retarget the pull request to `staging`.

### Lint, format, types and tests

| Repo | What runs |
| --- | --- |
| `introlee-api` | `ruff check .`, `ruff format --check .`, `pytest` against Postgres 15 and Redis 7 |
| `introlee-sourcing` | The same, plus `mypy app` |
| `introlee-intelligence` | `ruff check .`, `ruff format --check .`, `mypy app tests scripts`, `pytest` against Postgres 15 |
| `introlee-agents` | `ruff check .`, `ruff format --check .`, `mypy app tests`, `pytest` against Postgres 15 and Redis 7 |
| `introlee-web` | `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm build` on Node 22 |

Python jobs run on Python 3.12 and install with `uv sync --frozen`, so a stale `uv.lock` fails the job. The web job installs with `pnpm install --frozen-lockfile`. Test jobs use throwaway credentials (`inroad` user and password for the service containers) and, for the API, a test `JWT_SECRET` and `FERNET_KEY` that protect nothing. See [Testing](testing.md) for what the suites cover.

Reproduce a job locally by running the same commands from the repo root.

### Secret scan

The `gitleaks` job checks out full history (`fetch-depth: 0`) and runs a pinned gitleaks container over the whole repository with redaction on. It fails the pull request if it finds a committed secret.

- Never commit `.env` files, keys, tokens or passwords.
- `introlee-api` and `introlee-sourcing` carry a `.gitleaksignore` of fingerprints for known-fake test values (fixture secrets and the CI test key). The file's header says: if gitleaks flags a real secret, fix the leak, do not add it here.
- If you committed a real secret, treat it as exposed. Rotate it, then remove it from history with a maintainer's help. Deleting it in a later commit is not enough.

### Malware scan

A supply-chain attack that spreads through repositories is the reason for this scan, so it is deliberately strict.

- `scripts/detect-malware.py` scans tracked files for obfuscated-loader patterns: very long lines, long hidden whitespace runs followed by code, and large counts of hex-style identifiers. It reads files and never runs them.
- `scripts/malware-scan.sh` is the second engine. It looks for known loader markers, tampered install and start scripts, and fake font files. It supports `--staged` (pre-commit), `--all` (CI), `--rev`, `--range <base> <head>` (every commit in a pull request or push) and `--pre-push`.
- The `malware-scan.yml` workflow runs the scanner copy from the trusted side of the change: the pull request base commit, or the previous commit on a push. A malicious change therefore cannot weaken the scanner that checks it. It scans the checked-out files and every new commit.
- The workflow permissions are `contents: read`, and checkout uses `persist-credentials: false`.
- Both scripts are protected by `CODEOWNERS`. Changes to `.github/`, the scanner scripts and some config need the owner's review.

Install the hooks once per clone so you find problems before CI does:

| Repo | How |
| --- | --- |
| `introlee-api` | `pre-commit install` (installs the pre-commit, commit-msg and pre-push hooks from `.pre-commit-config.yaml`) |
| `introlee-web` | `pnpm install` runs the `prepare` script, which installs Husky hooks |
| `introlee-docs`, `introlee-sourcing`, `introlee-intelligence` | `bash scripts/install-malware-hooks.sh` |

Hooks are local conveniences. CI is the check that must pass, because a hook only protects a clone that installed it. Never use `--no-verify`.

## Dependency updates

Dependabot opens weekly pull requests in `introlee-api`, `introlee-web` and `introlee-agents`.

- Routine minor and patch updates are grouped into one pull request per ecosystem.
- Security updates are never grouped, so each stays its own pull request.
- Major updates are never grouped. In the Python repos, FastAPI, Pydantic, SQLAlchemy, Alembic, LangGraph and arq are excluded from the grouped pull request and always arrive on their own for a human look.
- Python updates target `staging`.

The workflows pin third-party actions to a version or a commit hash. When you add an action, pin it the same way.

## Branch model

Two models are in use today.

| Model | Repos | Integration branch | Production branch |
| --- | --- | --- | --- |
| Staging then main | `introlee-api`, `introlee-web` | `staging` (default) | `main` |
| Main only | `introlee-sourcing`, `introlee-intelligence`, `introlee-docs`, `introlee-admin` | `main` (default) | `main` |

`introlee-agents` has a `staging` branch and a CI `branch-flow` check like the API, but its contributing guide tells you to branch from and target `main`. Ask a maintainer which branch to target before you open a pull request there.

Rules that hold everywhere:

1. Branch from the integration branch of that repo.
2. Open your pull request into the same branch.
3. Nobody pushes directly to `main` or `staging`.
4. A pull request needs one approval and a green CI run.
5. Use a short prefixed branch name: `feat/`, `fix/`, `refactor/`, `chore/`, `docs/`.

In the staging-then-main repos, `main` is production and only receives a release pull request from `staging`. Only a maintainer opens and merges it. The pull request template has a checkbox for "release pull request from staging into main (maintainers only)".

## Versioning

- The Python and web manifests carry a version (`1.0.0` in the API and web, `0.1.0` in sourcing, intelligence and agents). These numbers are placeholders. They are not bumped per release.
- The repositories do not use git tags or changelog files.
- A release is identified by the commit on `main` (or the merge commit of a release pull request) and by the container image built from it.
- The shared contract that must stay in step across repos is the dossier fixture, `tests/contract/research_dossier_v2.json`, present in both `introlee-api` and `introlee-sourcing`. Change both copies together.

If you need to mark a release, ask a maintainer. Do not invent a tagging scheme in a pull request.

## Deployment, in general terms

Deployment is performed by maintainers and is not defined in these repositories. No workflow here deploys anything. What the repositories give a deployer:

| Piece | Artifact |
| --- | --- |
| Backends | A `Dockerfile` in each of the four backends. Python 3.12 slim base, non-root user, port from `$PORT`, a `/health` check. The API and the worker are the same image with different commands |
| Workers | `arq app.jobs.worker.WorkerSettings` from the same image |
| Web | `pnpm build` then `pnpm start`, or a static and server platform build. `netlify.toml` and `vercel.json` are committed and both run `pnpm build` |
| Migrations | `alembic upgrade head` for each service, run before the new version takes traffic |
| Health | `GET /health` on each backend |

A typical release, written generally:

1. Merge pull requests into the integration branch. CI runs on each push.
2. For `introlee-api` and `introlee-web`, a maintainer opens a release pull request from `staging` into `main`, waits for CI and merges it.
3. The new `main` (or integration) commit is built into an image or a web build by the maintainers' platform.
4. Migrations run, then the API and worker processes restart on the new image. Sourcing, intelligence and agents follow the same steps.
5. Maintainers check `/health` and the logs.

Things a deployer must set that the code does not default safely:

- `ENV` other than `development` makes `DATABASE_URL` required in sourcing, intelligence and agents.
- `INROAD_TRUSTED_PROXY_HOPS` must equal the number of reverse proxies in front of the API, or rate limits see the wrong client address.
- Each service's arq queue name must differ on a shared Redis (`arq:queue`, `arq:sourcing`, `arq:intelligence`, `arq:agents`). Sourcing, intelligence and agents refuse the default `arq:queue`. Changing a queue name on a running instance strands queued jobs, so drain the queue first.
- Service-token trust: every callee needs its caller's public key in `SERVICE_AUTH_TRUSTED_ISSUERS` and the caller in its allow-list.

The API image contains only `app/`. It does not include `alembic/` or `alembic.ini`, so run the API's migrations from a source checkout or a build step that has them. The other three backend images do include Alembic.

## Releases and secrets

Credentials for deployment, provider keys and signing keys are held by the maintainers' platform and are never in the repositories. Contributors never need them. If a change needs a new secret, document the variable name in `.env.example` and the README, and tell the reviewer what it is for.

## When CI fails

| Failure | What to do |
| --- | --- |
| `branch-flow` | Retarget the pull request to `staging` |
| `ruff format --check` | Run `uv run ruff format .` and commit |
| `uv sync --frozen` fails | Your `pyproject.toml` and `uv.lock` disagree. Run `uv lock` and commit the lock file |
| `mypy` | Fix the type. Do not add blanket ignores |
| Tests pass locally, fail in CI | CI uses a clean database and no `.env`. Check that your test does not depend on a key or a service from your machine |
| `gitleaks` | Find the finding in the log. Remove and rotate a real secret. Never allow-list a real one |
| `malware-scan` | Read the reported file and rule. A false positive needs a maintainer to adjust the scanner. Do not edit the scanner in your own pull request |
| `pnpm build` | Run `pnpm build` locally. It type-checks and lints too |
