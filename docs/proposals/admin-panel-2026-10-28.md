# Admin panel: build plan

Status: **PROPOSED, not implemented.** Section 0 (CI and malware
protection) is the first thing built and blocks everything else. Section 3 lists the existing rules
this plan changes; each needs explicit approval before the phase that
depends on it starts. Section 15 lists the open decisions.

Written for: the Inroad engineer who will build the admin panel, and the
reviewer approving it. Assumes you have read `CLAUDE.md`,
`docs/code-standards.md` and `docs/architecture/system-architecture.md`.

---

## 0. First priority: CI and malware protection

**This is the first PR in `inroad-admin`, before any application code,
and nothing else merges until every item in 0.6 is checked.** The admin
repo can read every user's data, which makes it the most valuable target
in the org. Our repos have already been hit by self-spreading supply-chain
malware (hidden payloads in JS files, fake font files, `node api.js &&`
in package scripts, forged force-pushed commits). The admin repo starts
with every defense the other repos have, plus the gaps below closed.

The template is `inroad-web` (same stack). Copy from it, do not rewrite.

### 0.1 Local git hooks (husky)

Copied from `inroad-web/.husky/`, unchanged:

| Hook | Runs | Blocks on |
|---|---|---|
| `.husky/malware-scan.sh` (shared) | `python3 scripts/detect-malware.py`, then `bash scripts/malware-scan.sh --all` | any finding |
| `.husky/pre-commit` | `malware-scan.sh`, then `pnpm exec lint-staged` (eslint --fix, prettier) | malware, lint |
| `.husky/pre-push` | `malware-scan.sh`, then `pnpm typecheck` | malware, type errors |
| `.husky/commit-msg` | em dash check; `co-authored-by`, `generated with`, `claude`, `anthropic` check | either found |

`package.json` keeps `"prepare": "husky"` so hooks install on
`pnpm install`. Hooks are a convenience for honest mistakes. CI below is
the enforcement, because hooks can be skipped with `--no-verify`.

### 0.2 The two scanners

Both are read-only. They never execute anything from the repo.

| Script | Source | What it catches |
|---|---|---|
| `scripts/detect-malware.py` | copy `inroad-web/scripts/detect-malware.py` | long lines hiding code behind whitespace runs, the payload's global-scope markers (an `i` marker, `require` and `module` re-injected onto `global`), dense `_0x` obfuscated identifiers, wallet address + RPC keyword (blockchain dead-drop C2), decompress-then-`eval`, detached hidden `spawn`, `.bat` / attacker tooling in `.gitignore`, tracked symlinks, files over 5 MB |
| `scripts/malware-scan.sh` | copy `inroad-web/scripts/malware-scan.sh` (identical in inroad-api) | loader markers, the known loaders that decode an env key or a fetched proxy config and `eval` it, known C2 addresses, code hidden after blank runs, VS Code auto-run tasks (`folderOpen`, `allowAutomaticTasks`), attacker files (`config.bat`, `temp_auto_push.bat`, `branch_structure.json`), fake fonts (magic-byte check on every `.woff2/.woff/.ttf/.otf`), `.env` with `AUTH_API_KEY`, package.json scripts that run `node x.js &&`, reference fonts, or download/decode and run code; install-time scripts are flagged for review |

One required edit: in `detect-malware.py`, set
`EXCLUDE_PATH_PREFIXES = ("lib/api/schema.d.ts",)`. inroad-web excludes
`lib/api-client/` because that is where its generated client lives; the
admin client is generated to `lib/api/schema.d.ts` (7.1). Exclude only
the generated file, not the whole `lib/api/` folder, which is hand-written
code that must be scanned.

The scanner's docstring points at `docs/incident-2026-08-27-postcss-malware.md`.
That file is not in any repo in this workspace. Add it to `inroad-docs`
(or fix the reference in every copy: inroad-web, inroad-api,
inroad-sourcing) as part of this ticket.

Never quote the scanners' signature strings in docs, comments or PR
descriptions: `malware-scan.sh --all` scans every tracked file, and the
quote itself fails CI. Describe them in words, as this section does.

### 0.3 CI workflows

**`.github/workflows/malware-scan.yml`**, copied from inroad-web
unchanged. It is the most important file in the repo:

- runs on every pull request, every push, nightly (`17 3 * * *` UTC) and
  on manual dispatch;
- `permissions: contents: read`; checkout pinned to a commit SHA, full
  history, `persist-credentials: false`;
- runs the scanner **from the trusted side of the change** (the PR base
  or the previous commit), so a malicious PR cannot weaken the scanner
  that checks it;
- scans the whole tree, then **every commit** in the PR or push range, so
  a payload added and removed inside a PR is still caught.

**`.github/workflows/ci.yml`**, copied from inroad-web, then hardened:

| Job | From inroad-web | Change for inroad-admin |
|---|---|---|
| `branch-flow` | only `staging` may open a PR into `main` | none |
| `malware-scan` | `python3 scripts/detect-malware.py` | pin checkout to SHA, `persist-credentials: false` |
| `gitleaks` | full history, `--redact` | pin the image to a version tag and digest, not `:latest` |
| `frontend` | `pnpm install --frozen-lockfile`, format check, typecheck, lint, build | pin actions to SHA |
| `tokens-drift` | new | fail if `styles/tokens.css` differs from inroad-web `main` (7.6) |
| `audit` | new | `pnpm audit --prod --audit-level high`; a high or critical advisory fails the build |

Workflow rules for the admin repo: every `uses:` pinned to a full commit
SHA with the version in a comment (Dependabot keeps them current);
top-level `permissions: contents: read` in every workflow; no
`pull_request_target` trigger anywhere; no secrets in CI except the
read-only token `tokens-drift` needs.

### 0.4 Dependencies and installs

- `pnpm-workspace.yaml` copied from inroad-web: `onlyBuiltDependencies`
  allow-list, so no dependency's install script runs unless listed. Start
  with only what Next needs (`unrs-resolver`, `fsevents`). Adding a
  package to that list needs CODEOWNERS review.
- Copy inroad-web's `overrides` for patched transitive packages.
- `vercel.json`: `pnpm install --frozen-lockfile --ignore-scripts`, same
  as inroad-web.
- `.github/dependabot.yml` copied from inroad-web: weekly npm and
  github-actions updates; security updates never grouped; `next`,
  `react`, `react-dom`, `recharts` always their own PR.
- No dependency outside 7.4 without a reviewed reason in the PR.

### 0.5 Ownership and templates

- `.github/CODEOWNERS` copied from inroad-web (`.github/`,
  `scripts/malware-scan.sh`, `scripts/detect-malware.py`, `.vscode/`,
  `.husky/`, `package.json`, `pnpm-lock.yaml`), plus `pnpm-workspace.yaml`,
  `vercel.json`, `next.config.js`, `middleware.ts` and `lib/auth/`.
- `.github/pull_request_template.md` and `.github/ISSUE_TEMPLATE/` copied
  from inroad-web; the checklist gains "malware scan passes locally" and
  "no new dependency, or reason given".

### 0.6 GitHub settings (owner does these before the first feature PR)

- [ ] Ruleset on `main` and `staging`: pull request required, 1 approval
      from CODEOWNERS, dismiss stale approvals, no force push, no
      deletion, linear history.
- [ ] Required status checks: `malware-scan` (from `malware-scan.yml`),
      `malware-scan` and `gitleaks` and `frontend` and `branch-flow` and
      `tokens-drift` and `audit` (from `ci.yml`).
- [ ] Require signed commits on `main` and `staging`. The October 2026
      incident used forged, force-pushed commits; signatures make a forged
      author visible.
- [ ] Secret scanning and push protection on.
- [ ] Actions: "Allow select actions" limited to `actions/*`,
      `pnpm/action-setup`, and anything else in the workflows; default
      `GITHUB_TOKEN` permission read-only.
- [ ] Repo is private; only the core engineers have write access.

### 0.7 Backend changes in this plan

The admin work in inroad-api, inroad-sourcing and inroad-intelligence
goes through those repos' existing CI and malware workflows unchanged
(pre-commit config in inroad-api, `install-malware-hooks.sh` in sourcing
and intelligence). No PR in this plan may skip, weaken or relax them.
New files in `scripts/` (for example `create_admin_owner.py`) are
covered by the existing scans automatically.

---

## 1. What we are building

An internal admin panel for the Inroad team. One place to:

- see every user and everything about them (profile, resume, saved
  companies, people, outreach, connections, runs, settings, alerts);
- see every company Inroad knows about, public data and who saved it;
- see platform stats as graphs (signups, activation, research volume,
  run success, latency, outreach sent, LLM usage and cost);
- see system health (every service, Postgres, Redis, workers, queues) and
  every failure (failed runs, partial research, sourcing fetch errors);
- act: disable a user, force logout, export or delete a user's data,
  retry or cancel a run, re-run research, pause a signal source, rebuild a
  user's feed, manage admins;
- see who on the team did what, always (the audit log).

### Non-goals (for this plan)

- Editing a user's content (their profile, notes, drafts). Admins observe
  and run operations; they do not write as the user.
- Acting as a user ("impersonation" with write access). A read-only
  "view as" is Phase 7 and optional.
- A BI tool, ad-hoc SQL, or a CSV warehouse. Stats are fixed, defined
  queries (section 10).
- A second design system. The panel reuses inroad-web's tokens and `ui/`
  primitives.

---

## 2. Architecture

```
 Admin's browser
      │  httpOnly cookie (admin session), never readable by JS
      ▼
 inroad-admin (Next.js, new repo)            admin.<domain>
      │  server-side only: Server Components (reads), Server Actions (writes)
      │  Authorization: Bearer <admin session token>
      ▼
 inroad-api, ADMIN deployment                admin-api.<domain>, private
   same image as the public API, INROAD_ADMIN_ENABLED=true
   /admin/* router: admin auth, roles, audit log, stats, user/company/run reads,
   actions; health poller (arq cron on the admin worker)
      │  Ed25519 service token: iss=sub="inroad-admin", aud=<callee>,
      │  scope admin:read | admin:write
      │  headers Inroad-Admin-Actor, Inroad-Admin-Reason
      ├──────────────────────────────┐
      ▼                              ▼
 inroad-sourcing                 inroad-intelligence
   /internal/admin/*               /internal/admin/*

 inroad-api, PUBLIC deployment   api.<domain>
   INROAD_ADMIN_ENABLED=false: the /admin router is never registered
```

### 2.1 Why this shape

- **One new repo, UI only.** `inroad-admin` holds the Next.js app and
  nothing else: no database, no business rules. This matches the org
  layout (one deployable per repo) and the existing rule that a frontend
  talks to exactly one API.
- **No new backend service.** Admin endpoints live in `inroad-api` as a
  router that is only registered when `INROAD_ADMIN_ENABLED=true`. The
  same image runs twice: public (flag off, the routes do not exist) and
  admin (flag on, private hostname). A separate admin API would mostly
  forward calls to `inroad-api`'s own services and duplicate its models.
  "Disable user" must revoke refresh tokens exactly the way the rest of
  the API does, so it has to be the same code.
- **Data stays with its owner.** The admin deployment never reads the
  `sourcing` or `intel` schemas. Each of those services exposes
  `/internal/admin/*` and the admin deployment calls it with a service
  token, the same A-03 pattern `inroad-api` already uses. This keeps the
  "no service reads another's tables" rule intact, and a migration in
  sourcing cannot silently break the panel.
- **A separate signing identity.** The admin deployment signs service
  tokens as `inroad-admin` with its own Ed25519 key. Sourcing and
  intelligence allow `admin:*` scopes only for `inroad-admin`, and allow
  nothing else for it. A leak of the public API's key cannot reach admin
  scopes, and a leak of the admin key cannot run research or read the
  signal feed.
- **Server-side calls only.** inroad-web keeps tokens in JS-readable
  cookies (see `lib/auth-native/browser.ts` for why). For admin that
  trade-off is wrong: an XSS bug would hand over every user's data. So
  the admin token lives in an `httpOnly` cookie set by a Next route
  handler, and every API call happens on the Next server. This is a
  deliberate difference from inroad-web; `inroad-admin/CLAUDE.md` states
  it.

### 2.2 When to move to a separate admin API

Not now. Revisit if any of these becomes true: more than a handful of
admins outside the core team; a compliance audit requires admin
infrastructure fully separated; admin-only load (exports, heavy stats)
measurably slows the public API's database. Because admin code is its own
router, service and db modules (section 8.1), moving it is mostly a copy.

---

## 3. Existing rules this plan changes (needs approval)

`CLAUDE.md` says to stop and say so when a plan contradicts a prior
decision. These are those places.

| # | Current rule | Change | Needed by |
|---|---|---|---|
| R1 | "Ask before a new repo." | New repo `inroad-admin`. | Phase 0 |
| R2 | inroad-web is the only frontend; it "talks only to inroad-api". | A second frontend. It also talks only to `inroad-api` (the admin deployment). | Phase 0 |
| R3 | Every `inroad-api` user-data query filters by `user_id`. | Admin db functions read across users. They live only in `app/db/admin/`, are named for it (`list_users_page`, `user_detail`), and are only reachable from `routers/admin/`, which is only registered when the flag is on. A test asserts no non-admin module imports `app.db.admin`. | Phase 1 |
| R4 | Every user-data table has a non-nullable `user_id`. | `admin_audit_events.target_user_id` is nullable and has **no** foreign key: the audit record of a deletion must outlive the user. It stores ids only, never PII. | Phase 0 |
| R5 | Out of scope: "a tracing stack beyond structured logging plus pipeline_runs / pipeline_steps". | Sentry (errors only, no performance tracing) in all five apps, PostHog (product analytics) in inroad-web and inroad-api. No OpenTelemetry. Both are new external services and need approval and a `project-overview.md` entry. | Phase 6 |
| R6 | "Ask before a new external service." | Optional Cloudflare Access in front of `admin.` and `admin-api.` hosts (decision D2). | Phase 0 (deploy) |
| R7 | `styles/tokens.css` in inroad-web is the single source of truth. | inroad-admin carries a byte-identical copy. CI in inroad-admin fails if it differs from inroad-web's `main` (section 7.6). A shared package waits for a third consumer (code-standards §0). | Phase 0 |

---

## 4. Security model

### 4.1 Admin identity

- Admins are **not** rows in `users`. They live in `admin_users`
  (section 5). A user account can never become an admin by any API call.
- Sign-in is Google only, on a **separate** Google OAuth redirect URI
  (`INROAD_ADMIN_GOOGLE_REDIRECT_URI`, pointing at the admin deployment).
  The Google identity's verified email must match an `admin_users` row
  with `status = 'active'`. An unknown email gets `403 admin_not_allowed`
  and an audit event (`admin.login_refused`), never an account.
- No passwords, so no password reset, no credential stuffing surface.
  MFA is the Google account's (enforce it in Google Workspace if the
  admin emails are on Workspace, decision D3).

### 4.2 Admin sessions

| Item | Value |
|---|---|
| Token | HS256 JWT signed with `INROAD_ADMIN_JWT_SECRET`, a new secret, independent of `JWT_SECRET`, `FERNET_KEY` and every Ed25519 key. Settings refuse to start if it equals `JWT_SECRET`. |
| Claims | `sub` = admin_user id, `sid` = admin_sessions id, `aud` = `"inroad-admin"`, `type` = `"admin_session"`, `iat`, `exp`. |
| Lifetime | 8 hours, no refresh token. An expired session means sign in again. |
| Revocation | Every request loads `admin_sessions` by `sid` and refuses it if `revoked_at` is set or the admin is no longer active. Sign-out, role change and admin disable all revoke immediately. One indexed lookup per request; admin traffic is tiny. |
| Hand-off to the browser | The admin deployment's Google callback creates a one-time login code (random 32 bytes, stored hashed in `admin_login_codes`, 60 s TTL, single use) and redirects to `INROAD_ADMIN_APP_URL/auth/callback?code=...`. That Next **route handler** exchanges the code server-to-server (`POST /admin/auth/exchange`) and sets the cookie. The session token is never in a URL and never visible to JS. |
| Cookie | `inroad_admin_session`, `HttpOnly`, `Secure` (outside localhost), `SameSite=Strict`, `Path=/`, `Max-Age` = token lifetime. |
| CSRF | Writes are Next Server Actions, which only accept same-origin POSTs; plus `SameSite=Strict`. The admin API itself accepts only the bearer header, never the cookie. |
| CORS | The admin deployment allows no browser origin: the browser never calls it. Set `ALLOWED_ORIGIN` to the admin app only for completeness. |

### 4.3 Roles and permissions

Four roles, ordered. Each permission is granted to a minimum role. The
API enforces it; the UI only hides what `GET /admin/me` says is not
allowed (the UI never keeps its own copy of the matrix).

| Permission | viewer | support | operator | owner |
|---|---|---|---|---|
| `stats.read`, `health.read` | yes | yes | yes | yes |
| `users.read` (masked PII), `companies.read`, `runs.read`, `sourcing.read`, `intel.read` | yes | yes | yes | yes |
| `users.reveal_pii` (unmask email, phone, resume, drafts) | | yes | yes | yes |
| `users.force_logout`, `users.mark_verified` | | yes | yes | yes |
| `users.disable`, `users.enable` | | | yes | yes |
| `users.export` | | | yes | yes |
| `runs.retry`, `runs.cancel`, `companies.rerun_research`, `intel.rebuild_feed` | | | yes | yes |
| `sourcing.pause_source`, `sourcing.resume_source`, `sourcing.trigger_scan` | | | yes | yes |
| `users.delete` | | | | yes |
| `admins.manage`, `audit.read_all` | | | | yes |
| `audit.read_own` | yes | yes | yes | yes |

The matrix lives in one place: `inroad-api/app/core/admin_permissions.py`
(a `StrEnum` of permissions, a `StrEnum` of roles, and a
`MIN_ROLE: dict[AdminPermission, AdminRole]`).

### 4.4 Audit log

- Every admin request that reads user data or changes anything writes one
  `admin_audit_events` row **in the same transaction** as the change. If
  the audit write fails, the action fails.
- Reads that list or open a user record are audited too (`users.view`,
  `users.reveal_pii`). Stats and health reads are not.
- Every write requires a `reason` (enum, section 6.1) and an optional
  `note` (max 500 chars). The API rejects a write without one.
- Append-only: migration creates the table and, when
  `INROAD_ADMIN_DB_ROLE` is set, `REVOKE UPDATE, DELETE, TRUNCATE ON
  admin_audit_events FROM <role>`. No db function for update or delete
  exists.
- Writes that cross into sourcing or intelligence are audited in
  `inroad-api` first, then the callee logs `Inroad-Admin-Actor` and the
  token's `jti` in its own structured log line, so both sides can be
  joined.
- Every write also posts a one-line message to a Slack webhook
  (`INROAD_ADMIN_SLACK_WEBHOOK_URL`, optional). A failed post is logged
  and does not fail the action: the database row is the record, Slack is
  the deterrent.

### 4.5 PII handling

- Lists and detail pages show masked values (`a***@gmail.com`,
  `+1 *** *** 1234`). Resume JSON, outreach bodies and notes are hidden
  behind a Reveal button that calls a separate endpoint and writes
  `users.reveal_pii` with the field name.
- Never returned by any admin endpoint, for any role: password hashes,
  refresh tokens, auth tokens, encrypted API keys, OAuth access or
  refresh tokens, `google_sub`. Connections show provider, status,
  `last_validated_at`, and "key on file: yes/no".
- `users.export` produces the same JSON a user would get from a data
  export, generated by an arq job, downloadable once via a short-lived
  signed link; the file is not kept after download or after 1 hour.
- The privacy policy (`inroad-web/app/(marketing)/privacy`) must say that
  Inroad staff can access account data for support and operations, and
  that access is logged. This ships before the panel goes live.

### 4.6 Destructive actions

- `users.disable`, `users.delete`, `runs.cancel`, `sourcing.pause_source`
  require typed confirmation in the UI (type the user's email or the
  source's `source_key`). The API also requires `confirm` in the body to equal the
  same value.
- `users.delete` is an arq job: it calls intelligence's
  `DELETE /internal/admin/users/{id}` (profile snapshot and matches),
  then deletes the user in `inroad-api` (existing `ON DELETE CASCADE`
  handles owned rows). The audit row records the deletion with ids only.
- Rate limit on writes: 30 per admin per 10 minutes, Redis fixed window
  (same approach as sourcing's `CallerQuota`). Over the limit is `429`.

### 4.7 Network

- The admin deployment is not reachable on the public API hostname. Its
  hostname is private, or behind Cloudflare Access if D2 is approved.
- The public deployment's `/openapi.json` does not contain admin routes
  (the router is not registered), so the admin surface is not published.
- inroad-admin's `next.config.js` sets `X-Frame-Options: DENY`, a strict
  `Content-Security-Policy`, `Referrer-Policy: no-referrer`, and
  `X-Robots-Tag: noindex`.

### 4.8 Repo hygiene

Section 0 covers inroad-admin in full. In inroad-api, add CODEOWNERS
entries for `app/core/admin_*`, `app/routers/admin/`, `app/services/admin/`
and `app/db/admin/`.

---

## 5. Data model (inroad-api migrations)

All in `inroad-api`'s default schema, one migration per table group,
written by hand (no autogenerate surprises). Names follow existing style:
snake_case, plural.

### 5.1 `admin_users` (Phase 0)

| Column | Type | Notes |
|---|---|---|
| id | uuid pk | `gen_random_uuid()` |
| email | text, unique, not null | lowercased |
| name | text, not null | |
| role | text, not null | CHECK in (`viewer`, `support`, `operator`, `owner`) |
| status | text, not null, default `active` | CHECK in (`active`, `disabled`) |
| created_by | uuid null, FK admin_users | null for the bootstrap owner |
| created_at, updated_at | timestamptz | |
| last_login_at | timestamptz null | |

Bootstrap: `scripts/create_admin_owner.py --email ... --name ...`, run once
per environment against the admin deployment's database. No API creates
the first owner.

### 5.2 `admin_sessions` (Phase 0)

| Column | Type | Notes |
|---|---|---|
| id | uuid pk | becomes `sid` |
| admin_user_id | uuid, FK admin_users ON DELETE CASCADE | indexed |
| created_at | timestamptz | |
| expires_at | timestamptz | |
| revoked_at | timestamptz null | |
| ip_hash | text | sha256 of IP + `INROAD_ADMIN_JWT_SECRET`, for "your sessions" only |
| user_agent | text | truncated to 300 chars |

### 5.3 `admin_login_codes` (Phase 0)

| Column | Type | Notes |
|---|---|---|
| id | uuid pk | |
| admin_user_id | uuid, FK admin_users ON DELETE CASCADE | |
| code_hash | text, unique | sha256 of the code |
| expires_at | timestamptz | now + 60 s |
| used_at | timestamptz null | set atomically on exchange (`UPDATE ... WHERE used_at IS NULL RETURNING`) |

Same shape as `auth_tokens`; not merged with it because `auth_tokens` is
user-scoped with a non-null `user_id` FK.

### 5.4 `admin_audit_events` (Phase 0)

| Column | Type | Notes |
|---|---|---|
| id | uuid pk | |
| created_at | timestamptz, default now(), indexed desc | |
| admin_user_id | uuid, not null, FK admin_users | no cascade: an admin is disabled, never deleted |
| action | text, not null | an `AdminAction` value, e.g. `users.disable` |
| target_type | text null | `user`, `company`, `run`, `source`, `admin` |
| target_id | text null | uuid or domain or source key |
| target_user_id | uuid null, **no FK**, indexed | see R4 |
| reason | text null | required for writes, enforced in the service |
| note | text null | max 500 |
| outcome | text not null | CHECK in (`succeeded`, `failed`, `refused`) |
| details | jsonb, not null, default `{}` | before/after for state changes, field names for reveals. Never values of PII. |
| request_id | text | from `RequestLoggingMiddleware` |

Indexes: `(created_at desc, id desc)` for keyset pagination,
`(target_user_id, created_at desc)`, `(admin_user_id, created_at desc)`.

### 5.5 `users.disabled_at` (Phase 4)

New nullable column on `users`. `services/auth.py` refuses login,
refresh, Google sign-in and email verification for a disabled user
(`403 account_disabled`). Disabling also revokes every refresh token.
Access tokens are stateless and live up to 15 minutes
(`ACCESS_TOKEN_TTL`); that window is accepted and documented, not
patched with a per-request DB check on the public API.

### 5.6 `service_health_samples` (Phase 3)

| Column | Type | Notes |
|---|---|---|
| id | bigserial pk | |
| checked_at | timestamptz, indexed | |
| service | text | `inroad-api`, `inroad-api-worker`, `inroad-sourcing`, `inroad-sourcing-worker`, `inroad-intelligence`, `inroad-intelligence-worker` |
| status | text | CHECK in (`ok`, `degraded`, `down`) |
| latency_ms | integer null | |
| details | jsonb | dependency booleans, queue depth; never an error body from a callee |

Retention: an arq cron deletes rows older than 30 days, daily.

### 5.7 `llm_usage_events` (Phase 6)

| Column | Type | Notes |
|---|---|---|
| id | uuid pk | |
| created_at | timestamptz | |
| user_id | uuid, not null, FK users ON DELETE CASCADE | the user the call was for |
| purpose | text | `resume_parse`, `outreach_draft`, ... (existing purposes) |
| provider, model | text | |
| key_source | text | CHECK in (`platform`, `user`) |
| input_tokens, output_tokens | integer | |
| latency_ms | integer | |
| outcome | text | `succeeded` or the `LLMError.code` |

The numbers already exist at the two usage-log sites
(`app/core/llm/claude_provider.py` `_log_usage`,
`app/core/llm/chat_completion_provider.py`). `core/` must not write SQL,
so the provider returns a typed `LLMUsage` alongside the result and the
calling service records it through `app/db/llm_usage.py`. This touches
every provider; do it as its own PR, with tests per provider. Sourcing's
extraction calls are already budgeted by `LLMCallBudget`; their totals
come from sourcing's admin stats endpoint, not this table.

---

## 6. API contracts

All responses use the existing error shape
`{"error": {"code", "message", "details"}}`. Every list is keyset
paginated with an opaque cursor (`cursor`, `limit`, `next_cursor`),
`limit` 1 to 100, default 25, same encoding as
`services/notifications.py`.

### 6.1 Shared types

- `AdminReason` (`StrEnum`): `support_request`, `bug_investigation`,
  `abuse_or_fraud`, `data_request` (export/deletion asked by the user),
  `operations` (retries, source management), `security_incident`.
- Write body base (`AdminWriteIn`): `reason: AdminReason`,
  `note: str | None (max 500)`, plus action-specific fields.
- Masked string fields are returned as `{"masked": "a***@x.com"}`;
  `/reveal` endpoints return the real value.

### 6.2 inroad-api, `/admin/*` (only when `INROAD_ADMIN_ENABLED=true`)

| Method and path | Permission | Notes |
|---|---|---|
| GET `/admin/auth/google/start` | none | 302 to Google with admin state |
| GET `/admin/auth/google/callback` | none | 302 to admin app with one-time code |
| POST `/admin/auth/exchange` | none | `{code}` -> `{session_token, expires_at}`; called only by the Next server |
| POST `/admin/auth/logout` | session | revokes `sid` |
| GET `/admin/me` | session | admin, role, `permissions: list[AdminPermission]` |
| GET `/admin/stats/overview` | stats.read | KPI tiles (section 10) for `range=7d|30d|90d` |
| GET `/admin/stats/timeseries` | stats.read | `metric`, `range`, `bucket=day|week`; fixed metric enum |
| GET `/admin/stats/funnel` | stats.read | activation funnel |
| GET `/admin/users` | users.read | filters: `q` (email prefix), `status` (active/disabled/unverified), `created_from`, `created_to`; sort `created_at desc` |
| GET `/admin/users/{id}` | users.read | header: masked email, created, verified, disabled, last activity, counts |
| GET `/admin/users/{id}/profile` | users.read | profile with PII masked, target roles, preferences |
| GET `/admin/users/{id}/companies` | users.read | saved companies, stage, research status, paginated |
| GET `/admin/users/{id}/people` | users.read | paginated |
| GET `/admin/users/{id}/outreach` | users.read | drafts with subject only, sent_at, paginated |
| GET `/admin/users/{id}/runs` | users.read | pipeline and research runs, paginated |
| GET `/admin/users/{id}/connections` | users.read | provider, status, last validated, key on file |
| GET `/admin/users/{id}/llm` | users.read | assignments and, after Phase 6, usage |
| GET `/admin/users/{id}/notifications` | users.read | alerts and what the user did with them |
| GET `/admin/users/{id}/feed` | intel.read | proxied to intelligence |
| POST `/admin/users/{id}/reveal` | users.reveal_pii | `{field: email|phone|resume|outreach_body, item_id?}` + reason |
| POST `/admin/users/{id}/force-logout` | users.force_logout | revokes all refresh tokens |
| POST `/admin/users/{id}/mark-verified` | users.mark_verified | |
| POST `/admin/users/{id}/disable` | users.disable | `confirm` = user email |
| POST `/admin/users/{id}/enable` | users.enable | |
| POST `/admin/users/{id}/export` | users.export | 202, returns job id |
| GET `/admin/exports/{job_id}` | users.export | status and one-time download link |
| POST `/admin/users/{id}/delete` | users.delete | 202, `confirm` = user email |
| POST `/admin/users/{id}/rebuild-feed` | intel.rebuild_feed | proxied to intelligence |
| GET `/admin/companies` | companies.read | domains across users with save count, last research; `q` = domain prefix |
| GET `/admin/companies/{domain}` | companies.read | public dossier (from sourcing) + saved-by count + recent runs |
| POST `/admin/companies/{domain}/rerun-research` | companies.rerun_research | enqueues existing research job path |
| GET `/admin/runs` | runs.read | filters: `kind`, `status`, `from`, `to`, `user_id` |
| GET `/admin/runs/{id}` | runs.read | run + `pipeline_steps` with errors |
| POST `/admin/runs/{id}/retry` | runs.retry | new run, links `retried_from` in audit details |
| POST `/admin/runs/{id}/cancel` | runs.cancel | arq abort + status `failed`, error `cancelled_by_admin` |
| GET `/admin/queues` | health.read | arq queue depth, in-progress, last health-check age, per worker |
| GET `/admin/health` | health.read | latest sample per service |
| GET `/admin/health/history` | health.read | `service`, `range=24h|7d|30d` |
| GET `/admin/failures` | runs.read | merged feed: failed pipeline runs, partial research runs, sourcing run failures, intelligence sync failures; newest first |
| GET `/admin/sourcing/sources` | sourcing.read | proxied |
| POST `/admin/sourcing/sources/{id}/pause` and `/resume` | sourcing.pause_source / resume_source | proxied, `confirm` = the source's `source_key` on pause |
| POST `/admin/sourcing/sources/{id}/scan` | sourcing.trigger_scan | proxied |
| GET `/admin/sourcing/stats` | sourcing.read | proxied |
| GET `/admin/intelligence/stats` | intel.read | proxied |
| GET `/admin/llm/usage` | stats.read | Phase 6 |
| GET `/admin/audit` | audit.read_own or audit.read_all | own events only unless owner; filters `admin_user_id`, `action`, `target_user_id` |
| GET `/admin/admins` | admins.manage | |
| POST `/admin/admins` | admins.manage | invite by email, role |
| PATCH `/admin/admins/{id}` | admins.manage | role or status; revokes that admin's sessions; an owner cannot demote the last owner |

### 6.3 inroad-sourcing, `/internal/admin/*`

New scopes in `app/core/service_auth.py` `ServiceScope`:
`ADMIN_READ = "admin:read"`, `ADMIN_WRITE = "admin:write"`. New settings
`admin_read_callers` and `admin_write_callers` (default empty, so the
routes answer 403 until configured; configure to `["inroad-admin"]`).
`inroad-admin` is added as a trusted issuer through the existing
`SERVICE_AUTH_TRUSTED_ISSUERS` keyring. It is **not** added to any
existing `*_callers` list.

| Method and path | Scope | Returns |
|---|---|---|
| GET `/internal/admin/stats` | admin:read | runs by status per kind (research, discovery, people, signals) for a range; Olostep requests; extraction LLM calls and tokens from `LLMCallBudget` records; cache hit rate |
| GET `/internal/admin/failures` | admin:read | failed or partial runs, newest first, with error code and domain; paginated |
| GET `/internal/admin/sources` | admin:read | `signal_sources` rows (one per discovered source: `domain`, `provider`, `source_key`, `kind`, `last_fetched_at`, `last_fetch_outcome`, `consecutive_failures`) plus a per-provider rollup; filter by provider, failing only |
| POST `/internal/admin/sources/{id}/pause` and `/resume` | admin:write | sets or clears a new `paused_at` column; idempotent. The collector skips paused rows |
| POST `/internal/admin/sources/{id}/scan` | admin:write | enqueues the existing signal collect job for that source's domain |
| GET `/internal/admin/companies/{domain}` | admin:read | latest dossier v2, run history, people count, signals count |
| GET `/ready` | none | already exists; add worker heartbeat (section 9) |

Write routes require the `Inroad-Admin-Actor` (uuid) and
`Inroad-Admin-Reason` (`AdminReason` value) headers; missing or malformed
is `422`. Both are logged, never stored in sourcing tables (sourcing holds
no user or staff data).

### 6.4 inroad-intelligence, `/internal/admin/*`

Same scopes and header rules, defined in
`app/core/security/service_auth.py`, allow-list setting
`admin_callers` read through a new `admin_caller_for(scope)` in
`app/core/security/dependencies.py`.

| Method and path | Scope | Returns |
|---|---|---|
| GET `/internal/admin/stats` | admin:read | opted-in profiles, matches created per day, signals ingested per day, last ingest-and-match run and its outcome |
| GET `/internal/admin/users/{user_id}/feed` | admin:read | that user's current matches with scores and reasons |
| POST `/internal/admin/users/{user_id}/rebuild` | admin:write | recompute that user's matches |
| DELETE `/internal/admin/users/{user_id}` | admin:write | delete profile snapshot and matches (used by `users.delete`) |
| GET `/ready` | none | new: Postgres, Redis, worker heartbeat |

---

## 7. The `inroad-admin` repo

Mirrors inroad-web: Next.js 15 App Router, React 19, TypeScript strict,
Tailwind 3.4 on the same tokens, `openapi-fetch` + `openapi-typescript`
for the typed client, `jose` for JWT checks, `zod` for form input,
`recharts` for charts, pnpm, eslint + prettier + husky + lint-staged. No
new UI framework (no Refine, no shadcn, no MUI): code-standards §9, one
way to do each thing.

### 7.1 Full tree

```
inroad-admin/
├── CLAUDE.md                     repo-scoped copy of the root rules + the server-only rule (7.3)
├── README.md                     what it is, local setup, env vars, regenerate client
├── CONTRIBUTING.md               copied from inroad-web, admin specifics added
├── SECURITY.md                   copied from inroad-web
├── .env.example
├── .gitignore                    node_modules/, .next/, .env, .env.local, tsconfig.tsbuildinfo
├── .gitattributes
├── .eslintrc.json                same config as inroad-web + no-restricted-imports (7.3)
├── .prettierrc.json / .prettierignore
├── .husky/                       section 0.1, copied from inroad-web
│   ├── malware-scan.sh           both scanners
│   ├── pre-commit                malware scan, lint-staged
│   ├── pre-push                  malware scan, typecheck
│   └── commit-msg                no em dash, no AI attribution
├── .github/
│   ├── CODEOWNERS                section 0.5
│   ├── dependabot.yml            section 0.4
│   ├── pull_request_template.md
│   ├── ISSUE_TEMPLATE/           bug_report.yml, feature_request.yml, config.yml
│   └── workflows/
│       ├── ci.yml                branch-flow, malware-scan, gitleaks, frontend, tokens-drift, audit (section 0.3)
│       └── malware-scan.yml      copied from inroad-web unchanged (section 0.3)
├── scripts/
│   ├── detect-malware.py         copied from inroad-web, one exclude changed (section 0.2)
│   ├── malware-scan.sh           copied from inroad-web unchanged
│   └── check-tokens-drift.sh     diffs styles/tokens.css against inroad-web main
├── package.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml           onlyBuiltDependencies allow-list + overrides (section 0.4)
├── next.config.js                security headers (4.7), no images remote patterns
├── tailwind.config.ts            copied from inroad-web
├── postcss.config.js
├── tsconfig.json                 copied from inroad-web
├── vercel.json                   separate Vercel project from inroad-web
├── middleware.ts                 gate: no valid session cookie -> /login (verifies signature + exp only)
├── styles/
│   └── tokens.css                byte-identical copy of inroad-web/styles/tokens.css
├── public/
│   └── robots.txt                Disallow: /
├── app/
│   ├── layout.tsx                html shell, theme init script, fonts
│   ├── globals.css
│   ├── icon.svg
│   ├── not-found.tsx
│   ├── error.tsx                 generic error boundary, shows request id only
│   ├── (auth)/
│   │   ├── layout.tsx
│   │   ├── login/page.tsx        "Sign in with Google" -> admin API google/start
│   │   └── auth/callback/route.ts  GET: exchanges ?code server-side, sets httpOnly cookie, redirects /overview
│   ├── (auth)/auth/logout/route.ts  POST: revokes session, clears cookie
│   └── (admin)/
│       ├── layout.tsx            loads /admin/me (server), renders AdminShell, 401 -> /login
│       ├── page.tsx              redirect -> /overview
│       ├── overview/page.tsx
│       ├── users/page.tsx
│       ├── users/[id]/page.tsx   tabs via ?tab= (profile|companies|people|outreach|runs|connections|llm|alerts|feed|audit)
│       ├── companies/page.tsx
│       ├── companies/[domain]/page.tsx
│       ├── runs/page.tsx
│       ├── runs/[id]/page.tsx
│       ├── failures/page.tsx
│       ├── health/page.tsx
│       ├── sourcing/page.tsx
│       ├── intelligence/page.tsx
│       ├── llm/page.tsx          Phase 6
│       ├── audit/page.tsx
│       └── admins/page.tsx       owner only
├── components/
│   ├── ui/                       copied from inroad-web as needed, plus:
│   │   ├── (copied) Badge, Button, Card, Drawer, EmptyState, Field, IconButton, Icons,
│   │   │   icons/, Input, Menu, Modal, Notice, Select, Skeleton, StatusBadge, StatusDot,
│   │   │   Tabs, Textarea, ThemeToggle, control-styles.ts
│   │   ├── DataTable.tsx         columns + rows props, sticky header, empty and loading states
│   │   ├── CursorPager.tsx       Next / First links from next_cursor (URL-driven)
│   │   ├── KeyValueList.tsx      label/value rows for detail panels
│   │   ├── MaskedValue.tsx       renders a masked value with an optional reveal slot
│   │   ├── StatTile.tsx          number, label, delta vs previous period
│   │   ├── TimeSeriesChart.tsx   recharts line/area, token colors only
│   │   ├── BarChart.tsx
│   │   ├── FunnelChart.tsx
│   │   └── JsonBlock.tsx         collapsed, monospace, for step input/output
│   └── composed/
│       ├── shell/
│       │   ├── AdminShell.tsx
│       │   ├── AdminSidebar.tsx  nav filtered by permissions from /admin/me
│       │   ├── AdminHeader.tsx   env badge (LOCAL / STAGING / PRODUCTION), admin menu
│       │   └── nav.constants.ts  route, label, icon, required permission
│       ├── actions/
│       │   ├── ActionDialog.tsx  reason select + note + optional typed confirm; calls a server action
│       │   └── ActionButton.tsx  renders only if permitted; opens ActionDialog
│       ├── overview/
│       │   ├── OverviewKpis.tsx
│       │   ├── SignupsChart.tsx
│       │   ├── ActivationFunnel.tsx
│       │   ├── ResearchVolumeChart.tsx
│       │   └── RunOutcomesChart.tsx
│       ├── users/
│       │   ├── UsersTable.tsx
│       │   ├── UsersFilters.tsx  URL search params form
│       │   ├── UserHeader.tsx
│       │   ├── UserTabs.tsx
│       │   ├── UserActions.tsx
│       │   ├── RevealButton.tsx
│       │   └── tabs/             one file per tab: ProfileTab, CompaniesTab, PeopleTab, OutreachTab,
│       │                         RunsTab, ConnectionsTab, LlmTab, AlertsTab, FeedTab, AuditTab
│       ├── companies/            CompaniesTable, CompanyHeader, DossierPanel, SavedByPanel, CompanyRuns
│       ├── runs/                 RunsTable, RunsFilters, RunHeader, StepsTimeline, RunActions
│       ├── failures/             FailuresFeed, FailureRow
│       ├── health/               ServiceHealthGrid, ServiceHealthCard, HealthHistoryChart, QueuesTable, AutoRefresh
│       ├── sourcing/             SourcesTable, SourceActions, SourcingStats
│       ├── intelligence/         IntelligenceStats
│       ├── llm/                  LlmUsageCharts, LlmUsageTable
│       ├── audit/                AuditTable, AuditFilters
│       └── admins/               AdminsTable, InviteAdminDialog, AdminRoleMenu
├── hooks/
│   └── useAutoRefresh.ts         router.refresh() on an interval, paused when the tab is hidden
└── lib/
    ├── api/
    │   ├── schema.d.ts           generated from the admin deployment's /openapi.json
    │   ├── client.ts             "server-only"; openapi-fetch client; attaches bearer from cookie; maps errors to AdminApiError
    │   ├── errors.ts             AdminApiError (status, code), toActionResult()
    │   ├── stats.ts              getOverview, getTimeseries, getFunnel
    │   ├── users.ts              listUsers, getUser, getUserTab
    │   ├── companies.ts
    │   ├── runs.ts
    │   ├── failures.ts
    │   ├── health.ts
    │   ├── sourcing.ts
    │   ├── intelligence.ts
    │   ├── llm.ts
    │   ├── audit.ts
    │   └── admins.ts
    ├── actions/                  "use server"; zod-validate input, call lib/api, revalidatePath, return ActionResult
    │   ├── users.ts
    │   ├── runs.ts
    │   ├── companies.ts
    │   ├── sourcing.ts
    │   └── admins.ts
    ├── auth/
    │   ├── constants.ts          cookie name, lifetime (mirrors inroad-api, comment says so)
    │   └── session.ts            "server-only"; read cookie, verify with jose, getAdmin() cached per request
    ├── permissions.ts            AdminPermission type re-exported from schema.d.ts; can(me, permission)
    ├── reasons.ts                AdminReason labels for the select
    ├── format.ts                 dates, durations, numbers, percentages
    └── env.ts                    zod-parsed server env; throws at boot if missing
```

### 7.2 Environment

`.env.example`:

```
# The inroad-api ADMIN deployment. Server-side only, never NEXT_PUBLIC_.
INROAD_ADMIN_API_URL=http://127.0.0.1:8003
# Same value as inroad-api's INROAD_ADMIN_JWT_SECRET. Middleware uses it to
# check the session cookie's signature and expiry; the API checks revocation.
INROAD_ADMIN_JWT_SECRET=
# Shown in the header so nobody mistakes production for staging.
INROAD_ADMIN_ENV_LABEL=local
```

There are no `NEXT_PUBLIC_` variables in this app: nothing about the API
is sent to the browser.

### 7.3 Rules specific to this repo (go in its CLAUDE.md)

1. **Server-only data access.** `lib/api/*` and `lib/auth/session.ts`
   start with `import "server-only"`. Client components never import
   them; they receive props or call a Server Action. ESLint
   `no-restricted-imports` blocks `@/lib/api/*` from files with
   `"use client"` via an override on `components/**/` client files, and
   the `server-only` package fails the build if it slips through.
2. **Reads are Server Components, writes are Server Actions.** Filters,
   tabs and pagination are URL search params, so every view is
   linkable and the back button works. No client-side data cache.
3. **Every action goes through `ActionDialog`.** No write without a
   reason. A Server Action returns
   `{ ok: true } | { ok: false, code, message }`; it never throws to the
   client.
4. **Permissions come from `/admin/me`.** The UI hides what is not
   allowed; it does not decide what is allowed.
5. **Same two-tier components as inroad-web.** `ui/` renders props only.
   `composed/` composes `ui/` and may call `lib/api` (server components)
   or `lib/actions` (client components).
6. **Tokens are copied, never edited here.** Change `tokens.css` in
   inroad-web first, then copy.
7. **Generated client.** `pnpm generate-api-client` against the admin
   deployment (`INROAD_ADMIN_API_URL/openapi.json`). `schema.d.ts` is
   committed and regenerated with every admin API change, same choice as
   inroad-web.

### 7.4 `package.json` scripts

```
dev                  next dev -p 3001
build                next build
start                next start -p 3001
lint                 next lint
typecheck            tsc --noEmit
format / format:check
prepare              husky
generate-api-client  openapi-typescript "${INROAD_ADMIN_API_URL:-http://127.0.0.1:8003}/openapi.json" -o lib/api/schema.d.ts
check-tokens         scripts/check-tokens-drift.sh
```

Dependencies: `next`, `react`, `react-dom`, `openapi-fetch`, `jose`,
`zod`, `recharts`, `server-only`. Pin to the versions inroad-web uses
today, plus `server-only` (new, tiny, from the React team).

### 7.5 Page behavior that is easy to get wrong

- Every page has loading (`loading.tsx` with `Skeleton`), empty
  (`EmptyState`) and error (`error.tsx`) states. Same pattern as
  inroad-web.
- A 403 from the API renders "You don't have access to this" in place,
  not a redirect. A 401 redirects to `/login`.
- Health and failures pages use `useAutoRefresh(30_000)`. Nothing else
  polls.
- Timestamps render in the admin's local time with the UTC value in a
  `title` tooltip.
- The environment badge in the header is always visible, colored by
  `INROAD_ADMIN_ENV_LABEL`.

### 7.6 CI (`.github/workflows/ci.yml`)

Defined in section 0.3. `tokens-drift` fetches `styles/tokens.css` from
inroad-web's `main` (read-only fine-grained token in a repo secret, the
only secret CI holds) and fails on any difference.

---

## 8. Changes in existing repos

### 8.1 inroad-api

New files (all admin code is under an `admin` name so the boundary is
visible and testable):

```
app/core/admin_auth.py            require_admin(permission) dependency: bearer -> verify JWT -> load session + admin -> check permission; sets request.state.admin_user_id
app/core/admin_permissions.py     AdminRole, AdminPermission, MIN_ROLE, permissions_for(role)
app/core/admin_security.py        create/decode admin session JWT, hash login codes
app/routers/admin/__init__.py     build_admin_router(): includes the routers below under /admin
app/routers/admin/auth.py
app/routers/admin/me.py
app/routers/admin/stats.py
app/routers/admin/users.py
app/routers/admin/companies.py
app/routers/admin/runs.py
app/routers/admin/health.py       /admin/health, /admin/health/history, /admin/queues, /admin/failures
app/routers/admin/sourcing.py
app/routers/admin/intelligence.py
app/routers/admin/audit.py
app/routers/admin/admins.py
app/schemas/admin/                one module per router: auth.py, me.py, stats.py, users.py, companies.py,
                                  runs.py, health.py, sourcing.py, intelligence.py, audit.py, admins.py, common.py (AdminReason, AdminWriteIn, Masked)
app/services/admin/
  auth.py                         sign-in, code exchange, logout
  audit.py                        record(...): the one function every admin action calls
  masking.py                      mask_email, mask_phone (pure)
  stats.py
  users.py                        reads + reveal
  user_actions.py                 force_logout, mark_verified, disable, enable
  user_lifecycle.py               export and delete (enqueue + job bodies' service calls)
  companies.py
  runs.py                         reads, retry, cancel
  health.py                       poll_services(), latest, history, queues
  failures.py
  sourcing_admin_client.py        httpx client for sourcing /internal/admin, signs as inroad-admin
  intelligence_admin_client.py    same for intelligence
  admins.py
  slack_notify.py                 best-effort webhook post
app/db/admin/
  admin_users.py
  admin_sessions.py
  admin_login_codes.py
  audit_events.py                 insert + keyset list only; no update/delete function exists
  stats.py                        aggregate queries (section 10)
  users.py                        cross-user reads, named for admin
  runs.py
  health_samples.py
app/models/admin_user.py
app/models/admin_session.py
app/models/admin_login_code.py
app/models/admin_audit_event.py
app/models/service_health_sample.py
app/jobs/admin_export_user.py
app/jobs/admin_delete_user.py
app/jobs/poll_service_health.py   arq cron, every 60 s, admin worker only
app/jobs/prune_health_samples.py  arq cron, daily
app/jobs/admin_worker.py          WorkerSettings for the admin worker: its own queue (INROAD_ADMIN_ARQ_QUEUE_NAME), the jobs above
scripts/create_admin_owner.py
alembic/versions/<rev>_add_admin_tables.py              admin_users, admin_sessions, admin_login_codes, admin_audit_events
alembic/versions/<rev>_add_users_disabled_at.py         Phase 4
alembic/versions/<rev>_add_service_health_samples.py    Phase 3
alembic/versions/<rev>_add_llm_usage_events.py          Phase 6
tests/admin/                      see section 11
```

Changed files:

| File | Change |
|---|---|
| `app/main.py` | `if settings.admin_enabled: app.include_router(build_admin_router())`. CORS origin list uses `admin_app_url` on the admin deployment. |
| `app/core/settings.py` | `admin_enabled` (`INROAD_ADMIN_ENABLED`, default false), `admin_jwt_secret`, `admin_app_url`, `admin_google_redirect_uri`, `admin_arq_queue_name`, `admin_slack_webhook_url`, `admin_service_token_*` (issuer `inroad-admin`, key id, private key). Validation: admin enabled requires admin secret and admin key set; admin secret must differ from `jwt_secret`; admin key must differ from the API's service key. |
| `app/services/google_oauth.py` | `authorize_url` and `exchange_code` take `redirect_uri`; `create_state` / `verify_state` take the state `type` and secret, so admin state (`admin_oauth_state`, admin secret) cannot be replayed on the user callback and vice versa. User call sites pass today's values. |
| `app/core/service_tokens.py` | `ServiceTokenSigner.from_settings()` gets a sibling `from_admin_settings()` reading the admin key fields. No change to signing. |
| `app/routers/health.py` | add `GET /ready`: Postgres, Redis, API worker heartbeat (section 9), same response shape as sourcing's. |
| `app/services/auth.py`, `app/db/users.py` | Phase 4: refuse disabled users on login, refresh, Google sign-in, verify. |
| `app/core/llm/*`, callers | Phase 6: return `LLMUsage`, record it. |
| `.env.example`, `README.md`, `CLAUDE.md` | document admin settings and the two-deployment model. |

### 8.2 inroad-sourcing

```
app/api/internal_admin.py              routes in 6.3
app/schemas/internal_admin.py
app/services/internal_admin.py         stats, failures, sources, company summary
app/db/admin_reads.py                  aggregate and failure queries
app/core/admin_headers.py              require_admin_actor(): parses Inroad-Admin-Actor / -Reason
tests/test_internal_admin_auth.py      negative auth (11.2)
tests/test_internal_admin.py
```

Changed: `app/core/service_auth.py` (two scopes), `app/core/settings.py`
(`admin_read_callers`, `admin_write_callers`), `app/main.py` (include
router), `app/api/health.py` (`/ready` adds worker heartbeat),
`app/models/signal_source.py` + a migration (`paused_at timestamptz
null`), the signal collector's source selection (skip paused rows),
`.env.example`, `README.md`.

### 8.3 inroad-intelligence

New feature package, same file names as the others (its `CLAUDE.md`):

```
app/admin/__init__.py
app/admin/router.py        routes in 6.4
app/admin/schemas.py
app/admin/service.py       uses matching and profiles through their modules, never their tables
app/health/router.py       add /ready
tests/test_admin_auth.py
tests/test_admin.py
```

Changed: `app/core/security/service_auth.py` (scopes),
`app/core/security/dependencies.py` (`admin_caller_for`),
`app/core/settings.py` (`admin_callers`), `app/main.py`,
`app/matching/service.py` (new `rebuild_for_user`). Deletion reuses the
existing `app/profiles/service.py` `delete_profile`; confirm it also
removes that user's matches, and add that if not.

### 8.4 inroad-web

- Phase 0: privacy policy text (4.5).
- Phase 6: Sentry (errors), PostHog (events), only if R5 is approved.

### 8.5 inroad-docs

- `CLAUDE.md`: repo table gains `inroad-admin`; rules R1 to R7 as approved.
- `docs/architecture/system-architecture.md`: the admin deployment,
  `inroad-admin` issuer, `admin:*` scopes, data flow diagram.
- `docs/project-overview.md`: decision entries (admin in inroad-api
  behind a flag, server-only admin UI, telemetry vendors if approved).
- `local/inroad-local.sh`: services `admin-api` (port 8003),
  `admin-worker`, `admin-web` (port 3001); `wait_http` for each.
- `local/link-intelligence.py` or a new `local/link-admin.py`: generate
  the `inroad-admin` keypair locally and register its public key with
  sourcing and intelligence.
- `local/acceptance.mjs`: admin scenario (11.4).

---

## 9. Health and monitoring

### 9.1 Liveness and readiness, per service

| Service | `/health` (liveness) | `/ready` (readiness) |
|---|---|---|
| inroad-api | exists, unchanged | **new**: Postgres `SELECT 1`, Redis `PING`, API worker heartbeat age |
| inroad-sourcing | exists | exists (Postgres, Redis); **add** worker heartbeat age |
| inroad-intelligence | exists | **new**: Postgres, Redis, worker heartbeat age |

`/ready` returns 200 only when every dependency is healthy, otherwise 503,
same body shape as sourcing's `ReadyResponse`. Liveness never checks
dependencies (sourcing's existing reasoning).

**Worker heartbeat.** arq workers set a Redis key,
`<queue_name>:health-check` (`arq.constants.health_check_key_suffix`),
every `health_check_interval` seconds, with an expiry just past that
interval (arq default 3600; set it to 60 in every `WorkerSettings`).
`/ready` checks the key exists: missing means no worker has reported in
the last minute. Its value (arq's job counters) goes into `details`.
Each service checks only its own queue.

### 9.2 The poller

`app/jobs/poll_service_health.py`, an arq cron on the **admin** worker,
every 60 seconds:

1. GET each service's `/ready` with a 3 s timeout, concurrently.
2. Write one `service_health_samples` row per service (`ok` on 200,
   `degraded` on 503, `down` on timeout or connection error).
3. Read arq queue depth (`ZCARD <queue_name>`) for each queue it knows.
4. On a change from `ok` to anything else, or back, post to Slack.

The panel cannot alert when the admin deployment itself is down, so add
an external uptime check (decision D5) on every `/health`.

### 9.3 The failure feed

`GET /admin/failures` merges, newest first:

- `pipeline_runs` with `status = 'failed'` (error, kind, user),
- `research_runs` with `partial = true`,
- sourcing `/internal/admin/failures`,
- the last intelligence ingest-and-match run if it failed.

Each row links to the run page, the user, or the company.

---

## 10. Stat definitions

Fixed definitions, so a number means the same thing everywhere. `range`
is relative to now in UTC; a tile's delta compares to the previous
range of equal length.

| Metric key | Definition | Source |
|---|---|---|
| `signups` | `users` created in range | inroad-api |
| `verified_signups` | `users.email_verified_at` in range | inroad-api |
| `activated_users` | users with a `profiles` row whose `resume_parsed_json` is not null, created in range | inroad-api |
| `researching_users` | distinct `research_runs.user_id` in range | inroad-api |
| `active_users_7d` | distinct users with a research run, saved company, or outreach draft in the last 7 days | inroad-api |
| `research_runs` | `research_runs` created in range; split by `from_cache`, `partial` | inroad-api |
| `research_latency_p50/p95` | `percentile_cont` over `research_runs.elapsed_ms` where `from_cache = false` | inroad-api |
| `pipeline_success_rate` | `completed / (completed + failed)` over `pipeline_runs` finished in range | inroad-api |
| `outreach_drafts`, `outreach_sent` | `outreach_drafts.created_at`, `.sent_at` in range | inroad-api |
| `saved_companies` | `companies` created in range | inroad-api |
| `byok_users` | distinct users with a `connections` row for an LLM provider and status `connected` | inroad-api |
| `alerts_delivered`, `alerts_opened` | `notifications.created_at`, `.opened_at` in range | inroad-api |
| sourcing stats | runs by kind and status, Olostep requests, extraction calls and tokens | sourcing `/internal/admin/stats` |
| intelligence stats | opted-in profiles, matches per day, signals ingested | intelligence `/internal/admin/stats` |

Funnel: signups -> verified -> activated -> researched at least once ->
saved at least one company -> sent at least one outreach. Each step
counts users from the same signup cohort (signed up in range).

Every aggregate query is a single SQL statement with `date_trunc` bucketing
in `app/db/admin/stats.py`; no Python loops over rows. Indexes needed:
`users(created_at)`, `research_runs(created_at)`,
`pipeline_runs(finished_at)`, `outreach_drafts(sent_at)`. Check which
exist with `\d` before adding them in the admin tables migration.

---

## 11. Testing

Rules from `CLAUDE.md` apply: real service code against the test
Postgres, `httpx.MockTransport` for cross-service calls, no live network,
no paid providers.

### 11.1 inroad-api (`tests/admin/`)

| File | Covers |
|---|---|
| `test_admin_router_flag.py` | flag off: every `/admin/*` path is 404 and absent from `/openapi.json`; flag on: present |
| `test_admin_settings.py` | refuses to start with missing admin secret, admin secret equal to `jwt_secret`, admin key equal to API key |
| `test_admin_auth.py` | Google callback with unknown email -> refused + audit row; known -> code; code single use; code expired; code reuse; exchange returns token; token with user `JWT_SECRET` refused; user access token refused on `/admin/*`; admin token refused on user routes; revoked session refused; disabled admin refused; expired token refused; wrong `aud`/`type` refused |
| `test_admin_permissions.py` | table-driven: every route x every role, expected 200/403, generated from `MIN_ROLE` so a new route without a permission fails the test |
| `test_admin_audit.py` | every write creates exactly one event in the same transaction; failed audit insert rolls back the action; no update/delete path exists (import check); write without reason is 422 |
| `test_admin_masking.py` | pure functions |
| `test_admin_users.py` | list pagination and filters; detail never contains forbidden fields (assert on serialized JSON for `hashed_password`, `token`, `encrypted_`, `google_sub`); reveal writes an event |
| `test_admin_user_actions.py` | disable revokes refresh tokens and blocks login/refresh/Google; enable restores; force logout; last owner cannot be demoted |
| `test_admin_user_lifecycle.py` | export job output; delete job calls intelligence (mock transport) then deletes; intelligence failure leaves user intact and job failed |
| `test_admin_runs.py` | retry creates a new run; cancel marks failed with `cancelled_by_admin`; retry of a running run is 409 |
| `test_admin_stats.py` | seeded rows -> exact numbers per metric and bucket |
| `test_admin_health.py` | poller writes samples for 200/503/timeout; Slack post only on change; Slack failure does not fail the job |
| `test_admin_clients.py` | sourcing/intelligence admin clients send `inroad-admin` tokens with the right scope and the actor/reason headers |
| `test_admin_boundary.py` | no module outside `app/routers/admin`, `app/services/admin`, `app/jobs/admin_*` imports `app.db.admin` |
| `test_ready.py` | `/ready` 200 and 503 cases, worker heartbeat stale |

### 11.2 inroad-sourcing and inroad-intelligence

Negative auth, each must fail closed: no token 401; `inroad-api` token
with `admin:read` 403 (not in `admin_read_callers`); `inroad-admin` token
on `/v1/company-research` 403; `inroad-admin` token with `admin:read` on a
write route 403; write without actor header 422; keyring unset 503. Plus
happy-path tests per route and `/ready` worker heartbeat.

### 11.3 inroad-admin

CI: format, typecheck, lint, build, tokens drift. `next build` fails if
a client component imports a `server-only` module, which is the main
guard for rule 7.3.1.

### 11.4 End to end (`inroad-docs/local/acceptance.mjs`)

Add an admin scenario on the acceptance profile:

1. Seed an owner with `create_admin_owner.py` (acceptance DB) and stub
   Google with the existing test approach (a fixture identity behind
   `ENV=development` only, the same way the acceptance run fakes other
   providers; never in staging or production).
2. Sign in to the admin app, land on Overview, tiles render with numbers
   that match seeded data.
3. Open the acceptance user, check tabs render, reveal email, confirm an
   audit row.
4. Disable the user; in inroad-web the user's refresh fails and they
   land on login; enable again.
5. Retry a failed run; it completes on the fixture provider.
6. Health page shows every service `ok`; stop `intel-api`, within 2
   minutes it shows `down`; start it again.
7. Viewer role: action buttons absent, and a forced POST answers 403.

---

## 12. Local development

| Process | Port | Command |
|---|---|---|
| inroad-api public | 8000 | unchanged |
| inroad-api admin | 8003 | same app, env `INROAD_ADMIN_ENABLED=true`, admin secrets, `ALLOWED_ORIGIN=http://127.0.0.1:3001` |
| inroad-api admin worker | - | `arq app.jobs.admin_worker.WorkerSettings` |
| inroad-admin | 3001 | `pnpm dev` |

Both API processes share the same database and Redis (they are the same
service). The admin worker uses its own queue so admin jobs never wait
behind research jobs.

---

## 13. Deployment

| Piece | Where | Notes |
|---|---|---|
| inroad-admin | its own Vercel project | not the inroad-web project; production domain `admin.<domain>`; preview deployments protected (Vercel deployment protection) |
| inroad-api admin | same image and platform as inroad-api, second service | `INROAD_ADMIN_ENABLED=true`, private hostname or Cloudflare Access; not on the public hostname |
| inroad-api admin worker | same platform | own queue, runs health poller and admin jobs |
| Secrets | platform secret store | `INROAD_ADMIN_JWT_SECRET`, admin Ed25519 private key (admin deployment only); the admin public key in sourcing and intelligence keyrings |

The public deployment must never have `INROAD_ADMIN_ENABLED=true` or the
admin secrets. Add a startup log line `admin_router_enabled=<bool>` so it
is visible in every deploy log.

---

## 14. Phases and tickets

One engineer. Each phase ends merged to `staging` and demoed. Estimates
include tests and docs.

### Phase 0: Foundation (5 to 6 days)

P0-0 comes first and alone. No other ticket in any phase opens a PR in
`inroad-admin` until it is merged and 0.6 is checked off.

| Ticket | Repo | Done when |
|---|---|---|
| P0-0 Security baseline: hooks, both scanners, `malware-scan.yml`, `ci.yml`, dependabot, CODEOWNERS, pnpm allow-list, templates; missing incident doc added; GitHub settings in 0.6 | admin, docs | a throwaway test PR that adds one of the scanner's own signature strings to a `.ts` file (copy it from `malware-scan.sh`, do not write it into any doc) fails both `malware-scan` jobs and cannot merge; a clean PR passes every required check; a direct push to `main` is refused |
| P0-1 Admin settings + flag + router skeleton | api | `test_admin_router_flag.py`, `test_admin_settings.py` pass |
| P0-2 Admin tables migration + models + db | api | migration up/down on a fresh DB; `create_admin_owner.py` works |
| P0-3 Admin Google sign-in, code exchange, sessions, `/admin/me`, logout | api | `test_admin_auth.py` passes |
| P0-4 Permissions + `require_admin` + audit `record()` | api | `test_admin_permissions.py`, `test_admin_audit.py` pass |
| P0-5 `inroad-admin` scaffold: config, CI, tokens copy, ui primitives, shell, login, callback route, middleware, `/admin/me` in layout | admin | sign in locally, see an empty Overview, sign out; CI green |
| P0-6 Local stack: admin-api, admin-worker, admin-web in `inroad-local.sh` | docs | `inroad-local.sh up` starts all |
| P0-7 Privacy policy staff-access text | web | merged |

### Phase 1: Read views (6 to 7 days)

| Ticket | Repo | Done when |
|---|---|---|
| P1-1 Admin user reads + masking + reveal | api | `test_admin_users.py` passes |
| P1-2 Users list + detail with all tabs | admin | every tab has loading/empty/error states |
| P1-3 Runs reads + `/admin/failures` (inroad-api part) | api | tests pass |
| P1-4 Runs list, run detail with steps timeline, failures page | admin | |
| P1-5 Audit list + page | api, admin | own vs all enforced |

### Phase 2: Stats and graphs (4 to 5 days)

| Ticket | Repo | Done when |
|---|---|---|
| P2-1 Stats queries + endpoints (section 10) | api | `test_admin_stats.py` exact numbers |
| P2-2 Overview: tiles, signups, research volume, run outcomes, funnel | admin | numbers match seeded acceptance data |

### Phase 3: Cross-service and health (5 to 6 days)

| Ticket | Repo | Done when |
|---|---|---|
| P3-1 `inroad-admin` keypair, scopes, allow-lists, header check, `/internal/admin` stats/failures/sources/company | sourcing | 11.2 tests pass |
| P3-2 Same for intelligence: stats, user feed | intelligence | 11.2 tests pass |
| P3-3 Admin clients for both + proxied endpoints, companies views | api | `test_admin_clients.py` passes |
| P3-4 `/ready` in api and intelligence, heartbeat in all three, `health_check_interval=60` | api, sourcing, intelligence | `test_ready.py` per repo |
| P3-5 Health samples table, poller cron, prune cron, Slack on change, `/admin/health*`, `/admin/queues` | api | `test_admin_health.py` passes |
| P3-6 Companies, sourcing, intelligence, health pages | admin | |

### Phase 4: Actions (6 to 7 days)

| Ticket | Repo | Done when |
|---|---|---|
| P4-1 `users.disabled_at` + auth enforcement | api | disabled user cannot log in, refresh or use Google |
| P4-2 force logout, mark verified, disable, enable | api | `test_admin_user_actions.py` passes |
| P4-3 retry, cancel, rerun research | api | `test_admin_runs.py` passes |
| P4-4 source pause/resume/scan, rebuild feed (callee write routes) | sourcing, intelligence, api | tests pass |
| P4-5 `ActionDialog`, `ActionButton`, all action buttons, Server Actions | admin | every action shows reason + confirm where required |
| P4-6 Write rate limit + Slack notify | api | over limit is 429; Slack failure tolerated |

### Phase 5: Data requests and admin management (3 to 4 days)

| Ticket | Repo | Done when |
|---|---|---|
| P5-1 Export job + one-time download | api | `test_admin_user_lifecycle.py` export cases |
| P5-2 Delete job (intelligence first, then api) | api, intelligence | delete cases, failure leaves user intact |
| P5-3 Admins management (invite, role, disable, last-owner guard) | api, admin | tests pass |
| P5-4 End-to-end admin scenario in `acceptance.mjs` | docs | 11.4 passes on a fresh acceptance run |

### Phase 6: Telemetry and LLM usage (4 to 5 days, needs R5)

| Ticket | Repo | Done when |
|---|---|---|
| P6-1 `LLMUsage` returned by providers, recorded by callers, `llm_usage_events` | api | tests per provider |
| P6-2 LLM usage endpoints + page | api, admin | |
| P6-3 Sentry (errors only) in api, sourcing, intelligence, web, admin; PII scrubbing (`send_default_pii=False`, drop request bodies) | all | test error appears in Sentry staging project |
| P6-4 PostHog in inroad-web (pageviews, key events) and inroad-api (server events: signup, research started, outreach sent); no PII in properties, user id only | web, api | events visible in staging project |
| P6-5 Overview links into Sentry issues and PostHog dashboards | admin | |

### Phase 7: Optional, read-only "view as" (3 to 4 days, needs D4)

Admin opens a user's inroad-web pages read-only through a 30-minute
scoped token (`type = "admin_view"`, `act = admin id`), with a visible
banner in inroad-web, every write route refusing that token type, and a
Slack post on start. Only if the profile view from Phase 1 proves not
enough.

**Total:** Phases 0 to 5 about 28 to 34 working days (6 to 7 weeks).
Phase 6 adds about a week. A useful internal tool (Phases 0 to 2) is
ready in about 3 weeks.

### Order of PRs

Each ticket is one PR per repo it touches; a change across `inroad-api`
and `inroad-admin` is two PRs, API first. Regenerate `schema.d.ts` in the
admin PR, never by hand.

---

## 15. Decisions needed

| # | Decision | Recommendation |
|---|---|---|
| D1 | Approve R1 to R4 and R7 (repo, second frontend, admin cross-user reads, audit table without FK, tokens copy) | Approve; required for Phase 0 |
| D2 | Cloudflare Access in front of `admin.` and `admin-api.` | Yes if the domain is on Cloudflare (free up to 50 users). Without it the admin API's own checks still hold; Access is the extra network layer |
| D3 | Which Google accounts are admins, and is MFA enforced on them | Workspace accounts with enforced 2-step verification |
| D4 | Build Phase 7 ("view as") | Not now; decide after Phase 1 is in use |
| D5 | External uptime monitor (Better Stack or UptimeRobot free tier) | Yes; the panel cannot report its own outage |
| D6 | Approve R5 (Sentry and PostHog) and which plan | Sentry free developer plan and PostHog free tier to start; GlitchTip (self-hosted Sentry-compatible) is ruled out by the "no self-hosted infrastructure" rule |
| D7 | Slack channel for admin action notices | A private `#admin-audit` channel |
| D8 | Who owns `inroad-admin` reviews (CODEOWNERS) | The two core engineers |
