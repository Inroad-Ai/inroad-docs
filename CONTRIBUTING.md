# Contributing

This repo is private, invite-only. This doc is the human-readable version
of how a change gets made here; [`CLAUDE.md`](CLAUDE.md) and
[`docs/code-standards.md`](docs/code-standards.md) are the enforceable
rules and go into more depth on architecture and code-level standards.
Read those before your first PR, not just this file.

## Setup

See the [Quickstart in the README](README.md#quickstart). You need Python
3.11+, Node 18.17+, and a running Postgres (the repo's
`docker-compose.yml` gives you one). The backend test suite also creates
its own `inroad_test` database alongside whatever `DATABASE_URL` points
at, migrated with the same Alembic revisions as dev — you don't need to
create it by hand.

Then, once per clone:

```bash
pip install pre-commit   # any Python is fine, doesn't need to be inroad-api's venv
pre-commit install --hook-type pre-commit --hook-type pre-push
```

This wires up git hooks that run `ruff` on `inroad-api/` and `eslint` on
`inroad-web/` before every commit, auto-fixing what it can and blocking
the commit (leaving the fix staged for you to review) when it can't. It
also runs `scripts/detect-malware.py` before every commit and every push,
scanning every tracked, non-excluded file for the obfuscated-loader pattern documented in
`docs/incident-2026-08-27-postcss-malware.md` — see that file for why
this exists. CI runs all of the same checks again on every PR. A local
hook only protects a clone that's actually run the `pre-commit install`
command above with both `--hook-type` flags, which is why the CI job is
the one that's actually required to pass before merge, not the local
hook.

## Branching

One branch per piece of work, off `main`:

- `feat/<short-description>` for new functionality
- `fix/<short-description>` for bug fixes

Don't start a second piece of work on a branch that already has an open
PR for something else.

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

1. **Backend:** `cd inroad-api && ruff check . && ruff format --check . && pytest`
   — must all pass. If you changed a router or schema, confirm
   `/openapi.json` still reflects it (the frontend's typed client is
   generated from it).
2. **Frontend:** `cd inroad-web && npm run typecheck && npm run lint && npm run build`
   — must all pass with zero broken imports.
3. **Schema changes:** every change to a table is a new file in
   `inroad-api/alembic/versions/`, committed. Never a manual change
   against the database.
4. **Secrets:** confirm `.env` isn't staged (`git status`) and nothing in
   the diff is a real key or token.
5. **No debug output:** no leftover `print()` / `console.log()`.
6. **Docs:** if the change is an architectural decision (new table, new
   API shape, a library that wasn't already listed in
   `docs/project-overview.md`), update `project-overview.md` in the same
   PR. An undocumented decision didn't happen as far as the next person
   working in this repo is concerned.

CI runs the backend suite and the frontend build/lint/typecheck on every
PR and has to be green before merge.

## Ambiguity

If a requirement is genuinely unclear, or your change would lock in
something structural (a new top-level folder, a new dependency, a new
external service, reversing a decision already recorded in
`project-overview.md`), raise it before you build it rather than deciding
alone. Small implementation details don't need a check-in, pick the
reasonable default and note the assumption in the PR description.

## What not to build without discussing first

`CLAUDE.md`'s "What not to build without being asked" section is the
current list of infrastructure that's explicitly out of scope
(step-level workflow durability tools, a second resume-parsing path, a
second LLM client, self-hosted infra, multi-mailbox email, a tracing
stack beyond structured logging). Check it before reaching for new
infrastructure.
