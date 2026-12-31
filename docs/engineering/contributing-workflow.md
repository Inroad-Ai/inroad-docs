# Contributing workflow

This page describes how a change travels from an idea to a merged pull request across the IntroLee repositories: picking or filing an issue, branching, committing with sign-off, opening a pull request, review, and merge. Each repository also has its own `CONTRIBUTING.md` with the small differences. Read the repo's file before your first pull request, and use this page for the end-to-end view.

## The repo guides

| Repo | Guide |
| --- | --- |
| `introlee-api` | [CONTRIBUTING.md](https://github.com/IntroLee-Ai/introlee-api/blob/staging/CONTRIBUTING.md). The shared rules for every repo live here: branch flow, hooks, commit messages |
| `introlee-web` | [CONTRIBUTING.md](https://github.com/IntroLee-Ai/introlee-web/blob/staging/CONTRIBUTING.md) |
| `introlee-sourcing` | [CONTRIBUTING.md](https://github.com/IntroLee-Ai/introlee-sourcing/blob/main/CONTRIBUTING.md) |
| `introlee-intelligence` | [CONTRIBUTING.md](https://github.com/IntroLee-Ai/introlee-intelligence/blob/main/CONTRIBUTING.md) |
| `introlee-agents` | [CONTRIBUTING.md](https://github.com/IntroLee-Ai/introlee-agents/blob/main/CONTRIBUTING.md) |
| `introlee-admin` | [CONTRIBUTING.md](https://github.com/IntroLee-Ai/introlee-admin/blob/main/CONTRIBUTING.md) |
| `introlee-docs` | [CONTRIBUTING.md](https://github.com/IntroLee-Ai/introlee-docs/blob/main/CONTRIBUTING.md) |

Also read the `CODE_OF_CONDUCT.md` in each repo and [`SECURITY.md`](https://github.com/IntroLee-Ai/introlee-api/blob/staging/SECURITY.md). Report vulnerabilities privately through the repository's Security tab. Never open a public issue for one.

## The flow at a glance

```text
issue -> discuss scope -> branch from the integration branch -> change + tests
      -> local checks -> signed commits -> pull request -> review -> green CI -> merge
```

## 1. Start with an issue

- Search existing issues and open pull requests first.
- Use the issue templates under the repo's Issues tab. Blank issues are disabled in the repos that have templates (`introlee-api`, `introlee-web`, `introlee-agents`).
- A bug report needs: what happened, steps to reproduce, what you expected, where it happens, relevant logs, and the branch or commit.
- For a feature, describe the problem first, then the change you propose.
- For anything structural, discuss before you build: a new top-level folder, a new dependency, a new external service, a new table that crosses a service boundary, or reversing a documented decision. Small implementation details do not need a check-in. Pick the reasonable default and note the assumption in the pull request.

Decide which repo the work belongs to using the table in [Repositories](repositories.md#where-does-my-change-go).

## 2. Set up and branch

Follow [Getting started](getting-started.md), then:

```bash
git checkout staging        # introlee-api, introlee-web
git checkout main           # the other repos
git pull origin <that branch>
git checkout -b feat/short-description
```

Use one of the prefixes `feat/`, `fix/`, `refactor/`, `chore/`, `docs/`. Do one piece of work per branch.

Install the hooks once per clone (see [CI and releases](ci-and-releases.md#malware-scan)).

## 3. Make the change

- Follow [Code standards](code-standards.md). Keep the diff focused and small enough to review in one sitting. Split large work into several pull requests.
- Add or update tests, including the failure path. See [Testing](testing.md).
- Schema change: add a new Alembic migration in the owning repo. Never change the database by hand. See [Database migrations](database-migrations.md).
- API change in `introlee-api`: confirm `/openapi.json` still reflects reality. The web client is generated from it.
- Web change that depends on an API change: regenerate the client (`pnpm generate-api-client`) and commit `lib/api-client/schema.d.ts`.
- Cross-repo change: one pull request per repo. Land the callee first (sourcing before the API, the API before the web). Mention the linked pull requests in each description. If the change touches the shared dossier contract, update `tests/contract/research_dossier_v2.json` in both the API and sourcing.
- New environment variable: add it to `.env.example` with a comment, name it in the README table, and never give it a real value.
- Docs: if the change alters behavior a document describes, update that document in the same pull request. For architecture-level changes, update the matching page under [`docs/architecture`](../architecture/overview.md).

## 4. Check locally

Run the repo's full set, the same as CI. Examples:

```bash
# Python repos
uv run ruff check . && uv run ruff format --check . && uv run pytest
uv run mypy app              # sourcing; intelligence uses: mypy app tests scripts; agents: mypy app tests

# Web
pnpm format:check && pnpm typecheck && pnpm test && pnpm lint && pnpm build
```

Confirm that no `.env` file or secret is staged (`git status`) and that no `print()` or `console.log()` is left behind.

## 5. Commit

Commit style:

- Imperative subject line, about 60 characters or fewer: `Add retry for failed research jobs`.
- A blank line, then one to three sentences of context if the change is not obvious. Say what changed and why. Do not describe your process.
- No em dashes, no emojis, no exclamation points.
- No tool or AI attribution of any kind, and no `Co-Authored-By` line. The commit-msg hooks in `introlee-api` and `introlee-web` reject them.
- One logical change per commit. The repo should build and pass tests at every commit.

### Sign off every commit (DCO)

The contributing guides for `introlee-sourcing`, `introlee-intelligence` and `introlee-agents` require a `Signed-off-by` line on every commit. It states that you wrote the change or have the right to submit it under the repo's license ([developercertificate.org](https://developercertificate.org)). Add it with `-s`:

```bash
git commit -s -m "Add retry for failed jobs"
```

Sign off in every IntroLee repo. Three guides require it, the `introlee-api` and `introlee-web` guides do not mention it yet, and nothing forbids it. The commit-msg hooks allow `Signed-off-by` lines. If you forgot, amend the last commit with `git commit --amend -s --no-edit`, or for several commits use `git rebase --signoff <base>`.

Sign-off is a statement about authorship. It is not a signature. GPG or SSH commit signing is optional and separate.

## 6. Open the pull request

```bash
git push -u origin feat/short-description
```

Open the pull request against the repo's integration branch: `staging` for `introlee-api` and `introlee-web`, `main` for the others. A pull request into `main` of the API, web or agents repos from any branch other than `staging` fails the `branch-flow` check.

Fill in the template. In the API and web it has these parts:

| Section | What to write |
| --- | --- |
| Target branch | Tick "targets `staging`". The release box is for maintainers |
| What and why | The problem and the change, in plain language |
| Related issue | `Closes #123` if one exists |
| Changes | The important edits as a short list |
| How was this implemented | Key technical decisions, new components, routes or flows |
| Checklist | Lint, format, tests, migration, no secrets, no debug output, `/openapi.json` or generated client, docs |
| Notes | Anything a reviewer should know |

Tips:

- Link related pull requests in other repos.
- Include screenshots for UI changes.
- State what you tested and how, including the failure path.
- Do not mix a refactor with a behavior change.

## 7. Review

Every pull request needs one approval and a green CI run. Reviewers look for these things:

| Area | Questions |
| --- | --- |
| Scope | Does it do one thing? Is it small enough to review properly? |
| Layering | Is code in the right layer or feature file? Does a router touch the database? Does a `ui/` component import the API client? |
| Data scoping | Does every query on user data filter by `user_id`? Is a cross-user read deliberate and documented? |
| Boundaries | Does it avoid reading another service's tables? Is every external input validated, including model output? |
| Errors | Specific exceptions, no silent failures, failure paths tested |
| Security | No secrets, no body echoed in validation errors, service-token checks kept, SSRF-safe fetching in sourcing |
| Tests | Real assertions, no network, no dependence on a local key |
| Migrations | A new file, reversible, schema-scoped, one head. See [Database migrations](database-migrations.md) |
| Contracts | `/openapi.json` and the generated client agree. Shared fixtures updated in both repos |
| Cost and abuse | Loops batch, lists are paginated, paid provider calls are bounded and gated by a flag or quota |
| Naming and comments | Names say what things are. Comments explain why, and only where needed |
| Docs | The right document is updated |

Respond to review comments by pushing fixes to the same branch. Do not open a new pull request. Mark conversations resolved when you have addressed them. If you disagree, say why. Reviewers can be wrong, and so can you.

## 8. Merge

Once you have one approval and CI is green, the change can be merged. Do not merge your own pull request without the approval the repo requires. Maintainers decide when a release pull request from `staging` into `main` is opened. After merge, delete the branch.

## Adding to the guides

If something here is wrong or missing, fix this page. Keep each repo's `CONTRIBUTING.md` short and put cross-repo process here.

## Quick reference

| Question | Answer |
| --- | --- |
| Where do I branch from? | `staging` in API and web, `main` elsewhere |
| Where do I open the pull request? | Into the same branch |
| Do commits need sign-off? | Yes, use `git commit -s` |
| Can I mention an AI tool in a commit message? | No |
| What if a hook fails? | Fix the problem and commit again. Do not use `--no-verify` |
| One pull request or several for a cross-repo change? | One per repo, callee first |
| Where do I report a vulnerability? | Privately, through the repo's Security tab |
