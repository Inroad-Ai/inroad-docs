# Contributing

IntroLee is open under the MIT license (docs and web) or source-available under FSL-1.1-Apache-2.0 (api, sourcing, intelligence, agents) and part of DWOSI, the Dev
Weekends Open Source Initiative. Anyone can contribute. The repos:
[`introlee-api`](https://github.com/IntroLee-Ai/introlee-api),
[`introlee-web`](https://github.com/IntroLee-Ai/introlee-web),
[`introlee-sourcing`](https://github.com/IntroLee-Ai/introlee-sourcing),
[`introlee-intelligence`](https://github.com/IntroLee-Ai/introlee-intelligence),
[`introlee-agents`](https://github.com/IntroLee-Ai/introlee-agents),
[`introlee-admin`](https://github.com/IntroLee-Ai/introlee-admin), and this one,
[`introlee-docs`](https://github.com/IntroLee-Ai/introlee-docs). How they fit together is in
[`docs/architecture/overview.md`](docs/architecture/overview.md).
This doc is the human-readable version of how a change gets made across
them;
[`CLAUDE.md`](CLAUDE.md) and [`docs/engineering/code-standards.md`](docs/engineering/code-standards.md)
are the enforceable rules and go into more depth on architecture and
code-level standards. Read those before your first PR, not just this file.

## Setup

See the [Quickstart in the README](README.md#quickstart). Clone the repos
as siblings. You need Python 3.11+, Node 18.17+, and a running Postgres
and Redis (`introlee-sourcing`'s `docker-compose.yml`, which the full local
stack in `local/` uses, or `introlee-api`'s, gives you both). Each backend's
test suite creates its own database (`inroad_test` for `introlee-api`,
`inroad_sourcing_test` for `introlee-sourcing`) alongside whatever
`DATABASE_URL` points at, migrated with that repo's Alembic revisions, you
don't need to create it by hand (see
`docs/engineering/testing.md` for the commands).

Then, once per clone of `introlee-api` and `introlee-web` (each has its own
copy of the hook config and its own copy of the malware scanner, since
each repo is linted and scanned independently):

```bash
pip install pre-commit   # any Python is fine, doesn't need to be introlee-api's venv
pre-commit install --hook-type pre-commit --hook-type pre-push
```

In `introlee-api` this runs `ruff`; in `introlee-web` it runs `eslint`; both
also run their own `scripts/detect-malware.py` before every commit and
every push, scanning every tracked, non-excluded file for the
obfuscated-loader pattern that caused a real incident (see each repo's own
history for background). Each repo's CI runs all of the same checks again
on every PR, plus a gitleaks scan for committed secrets. A local hook only
protects a clone that's actually run the `pre-commit install` command
above with both `--hook-type` flags, which is why the CI job is the one
that's actually required to pass before merge, not the local hook.

`introlee-docs` has no application code, it holds the architecture docs,
rules, this file, the local full-stack scripts in `local/`, and its own
malware scan (CI job plus `scripts/install-malware-hooks.sh`).

## Branching

One branch per piece of work, off the repo's default branch (`staging` in
`introlee-api` and `introlee-web`, `main` in the others), in whichever repo the
work belongs to. Open the PR back into that same branch:

- `feat/<short-description>` for new functionality
- `fix/<short-description>` for bug fixes

Don't start a second piece of work on a branch that already has an open
PR for something else. A change that spans `introlee-api` and `introlee-web`
(a new endpoint plus the UI that calls it) is two PRs, one per repo; land
the API side first so the generated client has something to point at. The
same goes for `introlee-sourcing` and `introlee-api`: land the sourcing side
first, and change the shared dossier contract fixture (`tests/contract/` in
both repos) together.

Where a change goes: anything that reads the outside world (crawling,
Olostep, extraction, ATS, public people, signals) belongs in
`introlee-sourcing`; anything per user (profile, ranking, saved companies,
enrichment, outreach) belongs in `introlee-api`; the web only calls
`introlee-api`.

## Commits

The same rules `CLAUDE.md` sets for AI-assisted changes apply to every
commit here, regardless of who or what wrote it:

- Imperative summary line, under ~60 characters, blank line, then 1-3
  sentences of context if the change isn't self-explanatory.
- No em-dashes, no emojis, no exclamation points.
- No tool or AI attribution of any kind in the message.
- One logical, working change per commit. The repo should build and pass
  tests at every commit, not just at the tip of the branch.

## Before opening a PR

1. **Backend (in `introlee-api`):** `ruff check . && ruff format --check . && pytest`
  , must all pass. If you changed a router or schema, confirm
   `/openapi.json` still reflects it (the frontend's typed client is
   generated from it).
2. **Sourcing (in `introlee-sourcing`):** `ruff check . && ruff format --check . && mypy app && pytest`
  , must all pass (its CI runs the same).
3. **Frontend (in `introlee-web`):** `pnpm typecheck && pnpm lint && pnpm build`
  , must all pass with zero broken imports. If the backend's
   `/openapi.json` changed, regenerate the typed client
   (`pnpm generate-api-client` or equivalent) and commit the result before
   opening the PR.
4. **Schema changes:** every change to a table is a new file in the
   owning repo's `alembic/versions/` (`introlee-api`, or `introlee-sourcing`
   for the `sourcing` schema), committed. Never a manual change against
   the database, and never a foreign key into another service's tables.
5. **Secrets:** confirm `.env` isn't staged (`git status`) and nothing in
   the diff is a real key or token.
6. **No debug output:** no leftover `print()` / `console.log()`.
7. **Docs:** if the change is an architectural decision (new table, new
   API shape, a library that wasn't already in use), update the matching architecture doc in this repo and add a
   decision record under `docs/decisions/` in the same change. An
   undocumented decision didn't happen as far as the next person working on
   any of the repos is concerned.

Each repo's own CI runs its own suite (backend lint and tests, or frontend
build/lint/typecheck) on every PR and has to be green before merge.

## Ambiguity

If a requirement is genuinely unclear, or your change would lock in
something structural (a new top-level folder, a new dependency, a new
external service, reversing a decision already recorded in
`docs/decisions/`), raise it before you build it rather than deciding
alone. Small implementation details don't need a check-in, pick the
reasonable default and note the assumption in the PR description.

## What not to build without discussing first

`CLAUDE.md`'s "What not to build without being asked" section is the
current list of infrastructure that's explicitly out of scope
(step-level workflow durability tools, a second resume-parsing path, a
second LLM client, self-hosted infra, multi-mailbox email, a tracing
stack beyond structured logging). Check it before reaching for new
infrastructure.
