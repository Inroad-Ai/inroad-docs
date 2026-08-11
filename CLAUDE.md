# CLAUDE.md

This file defines how you work in this repository. Read it before making any change. If something you're about to do conflicts with this file, stop and follow this file, or ask if the conflict seems like it should override these rules.

## What this project is

Inroad. A platform that helps people job hunting skip the job board: find companies that fit, research them properly, and send outreach that sounds like a real person did the homework. Two folders, one repo:

- `inroad-api/` — FastAPI backend
- `inroad-web/` — Next.js frontend (App Router)

Reference `docs/inroad-foundation.md` for the full architecture rationale. This file is the enforceable rules version of that doc.

`docs/code-standards.md` holds the code-level standards (KISS/DRY/YAGNI, one file one job, layering, naming, error handling, types, RLS, pagination). Read it before writing any code.

## Folder reference

| Folder | Purpose | Notes |
|---|---|---|
| `inroad-api/` | FastAPI backend | Four-layer structure applies here, see Architecture rules below |
| `inroad-web/` | Next.js frontend | Two-tier component structure applies here |
| `supabase/migrations/` | All schema changes, as files | Never edit schema through the Supabase dashboard directly |
| `docs/` | Foundation doc, design tokens doc, any other reference material | Read before writing code that touches architecture or design |
| `CLAUDE.md` | This file | Repo root only, applies to both apps |

## Architecture rules, non-negotiable

**Backend, four-layer split (`inroad-api/app/`):**
- `routers/` — HTTP only. Parse request, call a service, return response. No business logic. No direct DB calls.
- `services/` — business logic. Should not know it's running behind FastAPI.
- `schemas/` — every request/response gets a Pydantic model here. Nothing crosses a router boundary without one.
- `db/` — the only layer allowed to touch Postgres/Supabase directly. Services call db/, never the reverse. Routers never touch db/ directly.
- `core/` — config, logging, auth verification.

If you're unsure which layer something belongs in: does it know about HTTP? routers/. Does it know about SQL? db/. Otherwise, services/.

**Frontend, two-tier components (`inroad-web/components/`):**
- `ui/` — design-system primitives only (Button, Input, Card, etc). The only components allowed to reference raw design tokens directly.
- `composed/` — feature components, built entirely out of ui/ primitives. Never hardcode a color, spacing value, or font size here, use ui/ primitives and their existing props.

## Design tokens

`inroad-web/styles/tokens.css` is the single source of truth for color, type, and spacing. Never write a raw hex value, arbitrary pixel value, or inline font declaration anywhere else in the codebase. If a needed token doesn't exist yet, add it to tokens.css first, then use it, don't work around it with a one-off value.

## Database rules

- Every schema change is a migration file in `supabase/migrations/`, timestamped, committed to git. Never make a schema change through the Supabase dashboard directly.
- Every table holding user data has a non-nullable `user_id` column from its first migration, not added later.
- Every such table gets Row Level Security enabled with select/insert/update policies scoped to `auth.uid() = user_id`. No table holding user data ships without RLS.

## API client

The frontend calls the backend exclusively through the generated typed client in `inroad-web/lib/api-client/`. Never hand-write a `fetch()` call to the backend. If the client is out of date after a backend change, regenerate it (`npm run generate-api-client` or equivalent), don't work around a stale client with a manual fetch call.

## Naming conventions

- Python: snake_case, files and variables.
- TypeScript/React: PascalCase for components, camelCase for functions and variables, kebab-case for file names inside `app/` routes.
- Database: snake_case, plural table names (`profiles`, `research_runs`).
- Env vars: `INROAD_` prefix for anything custom.

## What not to build without being asked

Message queues, background job runners, vector databases, a tracing/observability stack beyond structured logging, multi-mailbox or shared email-sending infrastructure, billing logic. These belong to later, specific phases. Don't add infrastructure ahead of the feature that needs it.

## Ambiguity

If a requirement is genuinely unclear, or a decision would lock in something structural (a new top-level folder, a new dependency, a new external service), ask before proceeding rather than guessing. Small implementation details don't need to be asked about, pick the reasonable default and note the assumption.

## Testing

Run the existing test suite before committing. If you changed backend code, confirm `/openapi.json` still reflects reality, it's what the frontend's typed client is generated from. If you changed frontend code, confirm `next build` succeeds with zero broken imports before committing.

## What's tracked vs local only

Tracked in git, every one of these must exist in the repo:
- All source code in `inroad-api/app/` and `inroad-web/app/`, `components/`, `lib/`, `styles/`
- `supabase/migrations/` (every migration file, always)
- `docs/`
- `.env.example` in both apps (the template, with placeholder values, never real secrets)
- `Dockerfile`, `requirements.txt`, `package.json`, `package-lock.json`, config files (`tailwind.config.ts`, `next.config.js`, `pytest.ini`, etc)
- `CLAUDE.md`, `README.md`

Never tracked, local only, confirm these are in `.gitignore` in both apps before the first commit:
- `.env` (the real one, with real values, actual secrets)
- `.venv/`, `__pycache__/`, `.pytest_cache/` (inroad-api)
- `node_modules/`, `.next/` (inroad-web)
- Any generated file that gets rebuilt from source, `lib/api-client/` generated output can go either way, decide once and be consistent, but if it's committed, it must be regenerated and re-committed whenever the backend schema changes, don't let a stale generated client sit in git while the source of truth has moved on

Before the first commit in this repo, run `git status` and confirm nothing in the "never tracked" list above shows up as staged. If `.env` ever gets accidentally committed, that's not something to fix with a follow-up commit, the secret is already in git history at that point, flag it immediately rather than quietly patching forward.

## Git workflow

Commit after every completed fix or change, not in one large batch at the end of a session. Each commit should represent one logical, working change; the repo should be in a working state at every commit, not just at the end.

Before every commit:
1. Run the relevant test/build check (see Testing above).
2. Confirm no `.env` file, secret, or credential is staged.
3. Confirm no debug `print()` / `console.log()` statements were left in.

Commit message rules:
- Plain, direct, written like an engineer describing what changed and why, not like generated documentation.
- Format: short imperative summary line (under ~60 chars), blank line, then 1-3 sentences of context if the change isn't self-explanatory. No summary line needed to restate the obvious.
- No em-dashes. No emojis. No exclamation points.
- Never include any reference to Claude, Anthropic, AI, "generated," or any tool attribution anywhere in the commit message. No "Co-Authored-By" trailer referencing an AI. Commit messages read exactly as if a human engineer wrote them, because they should.
- Bad example: "feat: add routers layer 🤖 Generated with Claude Code"
- Good example: "restructure backend into routers/services/schemas/db layers"

Push after each commit unless told otherwise, don't let work sit unpushed across a session.

## Voice, when writing user-facing copy or code comments

Direct, plain, not corporate. No "leverage," "seamless," "revolutionize," "AI-powered," "empower." Write like an engineer explaining something to another engineer. This applies to UI copy, error messages, comments, and commit messages alike.