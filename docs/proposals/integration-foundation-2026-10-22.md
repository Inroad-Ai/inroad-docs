# Integration foundation: proposals for review

Status: **PROPOSED, not implemented,** except section 1 (A-03), which is
IMPLEMENTED (2026-10-22, uncommitted): self-issued Ed25519 tokens from
`inroad-api/app/core/service_tokens.py`, verified by
`inroad-sourcing/app/core/service_auth_keys.py`. Scopes as built are
`research:collect`, `research:read`, `people:collect` and `people:read`.
Each section ends with the decisions that need approval.

Written for: Inroad engineers reviewing the next step toward authenticated
`inroad-api` to `inroad-sourcing` calls.

---

## 1. A-03 service authentication

### 1.1 What exists (PR8 Stage 5, `inroad-sourcing/app/core/service_auth.py`)

- `ServiceTokenVerifier.verify(token) -> ServiceTokenClaims` (signature and
  decode only).
- `authorize_claims(...)`: issuer, audience, `exp`/`nbf`/`iat` with leeway
  (default 30 s, capped at 2 min), maximum lifetime (default 15 min), service
  name pattern, per-route allow-list, scope.
- `get_service_auth()` returns `None`, so every people route answers
  `503 service_auth_unavailable`. There is no bypass, and none is proposed
  (`docs/people/DESIGN.md` still describes `PEOPLE_ALLOW_UNAUTHENTICATED_LOCAL`;
  the code deliberately did not build it, and the doc should be corrected).
- `CallerQuota`: Redis fixed-window quotas keyed by authenticated service,
  failing closed.
- `/v1/company-research` has **no** authentication today.

### 1.2 Proposal: per-service Ed25519 keys, self-issued short-lived JWTs

This follows `six-month-plan.md` §13.4 ("a separate key per service, `aud`
set to the callee"). There is no broker round trip for service tokens. The
broker in A-03 remains the user-scoped Gmail/Drive token service, which is a
separate concern.

| Item | Proposal |
|---|---|
| Issuer | The calling service signs its own tokens. `iss` = `sub` = service name (`inroad-api`). |
| Verifier | `inroad-sourcing`, implementing the existing `ServiceTokenVerifier`. |
| Algorithm | `EdDSA` (Ed25519) only. The verifier pins `algorithms=["EdDSA"]`, rejects `none`/HS*/RS*, and ignores `jku`, `x5u`, `jwk` and `x5c` headers. |
| Signing key | Ed25519 private key held by `inroad-api` only: `INROAD_SERVICE_SIGNING_KEY` (PEM, base64) and `INROAD_SERVICE_SIGNING_KID`. Generated separately from `JWT_SECRET` and `FERNET_KEY`, and never derived from either. |
| Verification keys | Public keys only, in sourcing: `SERVICE_AUTH_TRUSTED_KEYS` = `{"inroad-api": {"<kid>": "<public PEM b64>"}}`. A static keyring first; an internal JWKS endpoint later if callers multiply. |
| Key IDs and rotation | Add the new public key to sourcing, deploy, switch the signer's `kid`, then remove the old key after the maximum token lifetime plus leeway. Two keys per issuer at most. |
| Audience | `aud = "inroad-sourcing"` (existing `SOURCING_AUDIENCE`). |
| Identity | `sub` must match `^[a-z][a-z0-9-]{0,62}$` (existing) and equal `iss`. |
| Scopes | `scope` claim, space-separated: `research:create`, `research:read`, `people:collect`, `people:read`. Each route requires exactly one. |
| Allow-lists | research create/read: `{inroad-api}`; people collect: `{inroad-api}`; people read: `{inroad-api}` (add `inroad-intelligence` only when it has a consumer). |
| Lifetime | Minted with 120 s lifetime, cached by the signer until 30 s before `exp`. Set policy `max_lifetime` to 5 min (the current default is 15). |
| Clock tolerance | 30 s (existing default). `iat` is required. |
| Replay | `jti` (UUIDv4) is logged for audit. There is no replay cache: every route is idempotent by `request_id`, and the lifetime is short. |
| Quotas | Reuse `CallerQuota` keyed by `sub`. Add research buckets: run creates 30/hour per caller, status reads 120/min. Over quota is `429` with `Retry-After`. |
| Fail-closed | No keyring configured: `get_service_auth()` returns `None`, so 503 (unchanged). A malformed keyring refuses to start, with a settings error that never echoes the key. A verifier exception is 503 (existing). There is no ENV-based bypass in any environment. |
| Transport | Private network only. In staging and production, the ingress allow-list admits only Inroad services, and `https` is required for the base URL outside development. |

### 1.3 Change needed to Stage 5 code (small)

`ServiceAuthPolicy.issuer` is a single string. With self-issued tokens, the
check becomes "`iss` is a key in the trusted keyring and `iss == sub`". This
is a narrow change to `authorize_claims`, and every existing negative test
still applies.

### 1.4 Wiring

- **inroad-sourcing:**
  - `app/core/service_auth_keys.py` implements the verifier (PyJWT).
  - `get_service_auth()` returns a binding only when the keyring is
    configured.
  - `/v1/company-research` POST and GET gain `require_service_caller(...)`.
  - The people routes are already wired.
- **inroad-api:** `app/core/service_tokens.py` implements the
  `ServiceTokenProvider` protocol that `app/services/sourcing_client.py`
  already expects: `async (audience, scope) -> token`.
- **Compatibility:** nothing calls `/v1/company-research` in any deployed
  environment (inroad-api's research runs in-process). Adding auth breaks
  only the README `curl` examples and sourcing's own route tests. Those
  move to signed test tokens through dependency overrides.

### 1.5 Dependencies

- `inroad-sourcing`: `pyjwt[crypto]` (new). `cryptography` is already
  transitive.
- `inroad-api`: none. `PyJWT[crypto]` is already present and supports EdDSA.

### 1.6 Negative tests (must all fail closed)

1. Missing header, two `Authorization` headers, a non-Bearer scheme, or an
   oversize token.
2. Malformed JWS, a bad signature, an unknown `kid`, or no `kid`.
3. `alg` is `none`, `HS256` signed with the public key as secret, or
   `RS256`.
4. Wrong `aud`, `aud` missing, or the audience list without sourcing.
5. `iss` not in the keyring, or `iss != sub`.
6. Expired beyond leeway, `nbf` in the future, `iat` in the future, or a
   lifetime over the maximum.
7. A naive datetime in any claim.
8. A valid token from a service not on the route's allow-list (403).
9. A valid token without the route's scope (403).
10. A token signed by the user-auth `JWT_SECRET` (HS256), which is refused.
11. No keyring configured: 503 before the header is read.
12. The verifier raises an unexpected exception: 503, with no token text
    logged.
13. Quota: Redis down gives 503; over limit gives 429 and still counts.
14. A token for the people scope used on a research route (403), and the
    reverse.

### 1.7 Local secret injection

Add a script, `scripts/generate_service_keypair.py`, to inroad-api. It prints
a fresh keypair to stdout. The developer pastes the private half into
`inroad-api/.env` and the public half into `inroad-sourcing/.env`. Neither
file is committed, and `.env.example` gets empty placeholders only.

**Approval needed:**
- (a) Self-issued per-service keys rather than a central issuer.
- (b) The `authorize_claims` issuer change.
- (c) PyJWT in sourcing.
- (d) Putting `/v1/company-research` behind auth, which changes its
  contract.
- (e) Token lifetime and quota numbers.

---

## 2. Reusable company intelligence and selective refresh

### 2.1 Ownership

| Data | Owner | Store |
|---|---|---|
| Canonical company identity (domain, aliases), public facts, evidence, snapshots, freshness state, people evidence (PR8) | `inroad-sourcing` | `sourcing.*` |
| Users, user-company relationship, pipeline stage, notes, outreach, **restricted enrichment (Apollo/Hunter)**, imported contacts | `inroad-api` | `public.*`, always filtered by `user_id` |

There are no cross-service foreign keys. `inroad-api` stores sourcing
identifiers (`company_domain`, `sourcing_person_id`) as opaque values and
reads sourcing data only over HTTP (§2.6).

### 2.2 Model (sourcing)

- **`company_domains`**: canonical domain (lowercase, IDNA punycode, no
  `www.`, no trailing dot), `first_seen_at`, and status (`active`,
  `parked`, `blocked_by_robots`). This is not a general "companies" table,
  just domain identity.
- **`domain_aliases`**: `(alias_domain → canonical_domain, evidence)`.
  Written only from first-party evidence (a same-organization redirect, or
  a declared canonical link), never from guessing.
- **`fact_heads`**: one current value per `(domain, fact_type, key)` with
  `value`, `confidence`, `first_observed_at`, `last_confirmed_at`,
  `last_changed_at`, and `current_revision_id`.
- **`fact_revisions`**: append-only `(fact_head, value, observed_in_run,
  observed_at)`, written only when the value changes. This gives history
  where it is permitted.
- **Evidence**: the existing `source_documents` and `evidence_excerpts`,
  deduplicated by `(domain, normalized_url, clean_content_hash)`. An
  unchanged page does not get a new document row; its
  `last_confirmed_at` moves instead.
- **`domain_category_state`**: one row per `(domain, category)`, holding:
  - timestamps: `last_attempted_at`, `last_succeeded_at`,
    `last_changed_at` and `next_due_at`;
  - failure tracking: `consecutive_failures` and `last_error_code`;
  - lease: `active_run_id`, `lease_epoch` and `lease_expires_at`, which
    gives per-domain deduplication. It is the same pattern as the signal
    and people leases.
- **People**: the PR8 tables unchanged. Currency, suppression, retention and
  erasure stay exactly as PR8 defines them.

### 2.3 Freshness policy (initial hypotheses, to be tuned from data)

| Category | Fresh for | Serve stale up to | Notes |
|---|---|---|---|
| Basic profile (name, description, industry) | 30 days | 90 days | Rarely changes. |
| Website facts (products, engineering, leadership mentions) | 7–14 days | 45 days | Conditional GET first. |
| News and announcements | 6–24 hours | 7 days | Per-source ordering by observed date. |
| Hiring (ATS boards, careers page) | 24 hours | 7 days | ATS closure rules unchanged. |
| Leadership and people | 7–30 days | Per PR8 currency rules | A listing past its currency window is reported `not_current`, never as fresh. |

These are not permission to retain anything. Retention limits (PR8 D5)
override freshness.

### 2.4 Request flow and refresh scheduling

The walkthrough below uses `stripe.com` and users A to E:

1. **A (cold):** no state. Sourcing creates a refresh run for all
   categories, holding the domain lease. The API waits up to its budget and
   otherwise returns what has arrived so far.
2. **B (2 h later):** every category is fresh, so B is served from
   `fact_heads` and makes no fetch.
3. **C (next day):** news and hiring are stale and the rest is fresh.
   C is served at once, with `stale: true` on news and hiring.
   Stale-while-revalidate enqueues a refresh of **only those two
   categories**, unless a lease is already held, in which case C joins the
   active run.
4. **D (3 days):** website facts are still fresh, hiring and news are
   stale. Same as C.
5. **E (weeks later):** the profile is stale and the people data may have
   passed currency. A selective refresh runs; non-current people are
   returned flagged, or omitted per PR8.

Mechanics:

- **Selective fetching:** each category maps to page types (hiring to
  careers/jobs plus ATS boards; leadership to team/about), so a refresh
  fetches only those pages. Stored `ETag`/`Last-Modified` drive
  conditional GETs. A matching `clean_content_hash` skips LLM extraction
  and only moves `last_confirmed_at`.
- **Deduplication:** one lease per `(domain, category)`. A concurrent
  request gets the active run id instead of a new run.
- **Retry and backoff:** on failure, `next_due_at` = now + min(1 h × 2^n,
  7 days). `blocked_by_robots` or a parked domain gets a long backoff, and
  the last good facts are kept and served with their age.
- **Failed refresh:** never erases good data. The category keeps serving
  its last values, flagged stale with `last_error_code`.
- **Background refresh:** an arq cron selects rows with `next_due_at <
  now()` **only for domains a user requested in the last N days**. This
  avoids crawling the long tail for nobody.

### 2.5 Contact data and provider rights

| Kind | Where | Shared across users? |
|---|---|---|
| First-party published (team page names and titles, company-published emails) | sourcing, PR8 tables, with evidence | Yes, subject to PR8 suppression, erasure, retention and currency. |
| Third-party provider results (Apollo, Hunter) | inroad-api `user_contact_enrichments(user_id, company_domain, person_ref, provider, value, fetched_at, expires_at, entitlement_ref)` | **No.** Per user, and per the provider terms on that user's account. Never written to sourcing. |
| User-imported contacts, CRM data, notes | inroad-api, `user_id`-scoped | No. |
| Suppressed or erased people | sourcing suppression ledger | Never returned. API copies are purged through §2.6's erasure feed. |
| Current versus historical roles | PR8 `person_roles` plus read-time currency | Historical roles returned only when the request asks and the retention policy allows. |

Today's in-memory fix already enforces the "No" row in `run_research`.
Apollo/Hunter overlays live in a per-user cache that is never merged into
the shared one.

### 2.6 Proposed API contract (sourcing, service-authenticated)

```
GET  /v1/companies/{domain}/intelligence?categories=profile,hiring,news&include_stale=true
  200 {
    "domain": "stripe.com", "canonical_domain": "stripe.com",
    "categories": {
      "hiring": {"status": "fresh|stale|missing|refreshing",
                 "last_succeeded_at": "...", "last_changed_at": "...",
                 "next_due_at": "...", "active_run_id": null,
                 "facts": [{"type": "...", "value": {...}, "confidence": 0.9,
                            "evidence": [{"url": "...", "excerpt": "...", "observed_at": "..."}]}]}
    }
  }
POST /v1/companies/{domain}/refresh  {"categories": ["hiring"], "request_id": "..."}
  202 {"run_id": "...", "joined_existing": true|false}
GET  /v1/people/erasures?since=<cursor>
  200 {"items": [{"sourcing_person_id": "...", "erased_at": "..."}], "next": "..."}
```

Scopes: `intel:read`, `intel:refresh`, `people:erasures`. inroad-api calls
these through the typed client and never queries `sourcing.*`.

**Approval needed:**
- New sourcing tables and migrations: `company_domains`,
  `domain_aliases`, `fact_heads`, `fact_revisions` and
  `domain_category_state`.
- The freshness numbers.
- The `user_contact_enrichments` table in inroad-api.
- The erasure feed.

---

## 3. Research run migrations (IMPLEMENTED in code 2026-10-23; NOT applied to `inroad`)

Built as migrations `4961580509a4` (3A) and `411a57ffb859` (3B), tested on
disposable databases only. Two deliberate departures from the text below:

- **Retry has its own route,** `POST /v1/company-research/{id}/retry`,
  instead of being a re-POST of the same request id. That keeps the
  existing POST exactly idempotent.
- **Cancellation writes nothing.** The lease expires, and recovery re-offers
  the run, bounded by attempts, instead of failing it as `interrupted`.


Both target `sourcing.research_runs`, which today has `request_id` unique
globally, no caller identity, and status-only fencing:
- `claim_run` is `pending -> running` once.
- Completion and failure write only from the expected status.
- Recovery fails abandoned runs but never re-enqueues them.

### 3A. Caller ownership

**Precedent.** PR8 people runs isolate callers with no column at all:
`request_id` is stored as `"{service}/{caller_request_id}"`
(`app/services/people_dispatch.py::owns_run`). That works, but it hides
identity inside a string. Research should use an explicit column.

**Columns and constraints** (migration `research_runs_caller`):
- `caller_service text NULL` at first, with
  `CHECK (caller_service ~ '^[a-z][a-z0-9-]{0,62}$')`, the same alphabet as
  the token's subject.
- Replace `UNIQUE (request_id)` with `UNIQUE (caller_service, request_id)`:
  - create `research_runs_caller_request_key` concurrently first;
  - then drop `research_runs_request_id_key`.
- `CREATE INDEX research_runs_caller_created_idx ON (caller_service,
  created_at)`, for per-caller listing later.

**Backfill.** Existing rows get `caller_service = 'inroad-api'`. That is the
only caller that has ever existed. The dev DB holds 0 research rows and no
deployed environment has any. After the backfill, a second migration sets
`NOT NULL`. That migration refuses to run if any `NULL` remains.

**Request ID namespace.** The key becomes per caller: `inroad-api/abc`
and `inroad-intelligence/abc` are different runs. Within one caller,
behaviour is unchanged: same id and domain returns the existing run, and a
different domain is `409 request_id_conflict`.

**Read authorization.**
- `GET /v1/company-research/{id}` loads by `id`; when `caller_service !=
  caller.service` it returns **404** (not 403), so run ids don't leak
  across callers, matching people.
- `POST` dedupe looks up `(caller.service, request_id)`.
- `create_or_get_existing` takes `caller_service` and uses
  `ON CONFLICT (caller_service, request_id) DO NOTHING`.

**Compatibility.**
- The response shape is unchanged; `request_id` stays the caller's own
  string, with no prefix.
- The worker job still takes only `run_id`.
- Status endpoints for pre-migration runs work via the backfill.

**Rollback.**
- Downgrade restores `UNIQUE (request_id)` only if no `request_id` repeats
  across callers. Otherwise it refuses, with a message telling the
  operator to resolve the duplicates; it never deletes rows.
- It then drops the index and the column.
- Code rolls back first: the old code ignores the column, so the
  migration can stay applied safely.

**Tests.**
- Same `request_id` from two callers gives two runs.
- A cross-caller `GET` is 404.
- The conflict rule holds within one caller.
- The backfill sets every existing row.
- The `NOT NULL` step refuses when a `NULL` remains.
- The downgrade refuses on duplicates.
- A concurrent same-caller `POST` creates one row.

### 3B. Worker claim fencing

**Columns** (migration `research_runs_claim`):
- `attempt integer NOT NULL DEFAULT 0 CHECK (attempt >= 0)`.
- `claim_expires_at timestamptz NULL`.
- A partial index on `claim_expires_at WHERE status = 'running'`.

This is the same shape as `people_runs`, so the recovery code and tests can
follow one pattern.

**Claim acquisition.** One `UPDATE ... RETURNING attempt`, as in
`people_run.claim_run`:
- The `WHERE` accepts `pending`, or `running` with
  `claim_expires_at <= clock_timestamp()`, and always `attempt <
  max_attempts` (3).
- It sets `status = running`, `attempt = attempt + 1` and
  `claim_expires_at = clock_timestamp() + ttl`, and keeps the first
  `started_at`.
- The worker carries `(run_id, attempt)` as its claim.

**Lease.**
- TTL is 2 minutes, renewed every 30 s by a heartbeat task during
  `service.run`.
- Renewal is conditional on `(id, attempt, status = running)`. A failed
  renewal raises `ClaimLostError`, which cancels the research and writes
  nothing.
- The job's own deadline (330 s) and arq's timeout (390 s) stay as they
  are.

**Recovery.**
- The sweep no longer fails "running older than 16.5 min". Instead:
  - a `running` run whose claim expired and is below `max_attempts` is
    re-enqueued with `_job_id = research:{run_id}:{attempt}` (unique per
    attempt);
  - at `max_attempts` it is failed as `abandoned`;
  - `pending` past 30 min is still failed as `dispatch_lost`.
- Re-enqueue is bounded by `attempt`, so a domain can be crawled at most 3
  times per run.

**Stale-worker rejection.**
- `mark_completed` and `mark_failed` add `attempt = :attempt AND status =
  'running'`.
- `rowcount = 0` means the result belongs to an older attempt: roll back
  and log `research.stale_result_discarded`. This is today's status
  fencing, made exact.

**Document ingestion fencing.**
- `source_documents`, `structured_facts` and `evidence_excerpts` are
  inserted in the same transaction, after
  `SELECT ... FROM research_runs WHERE id = :id AND attempt = :attempt AND
  status = 'running' FOR UPDATE`. A lost claim inserts nothing.
- ATS job ingestion commits per board on its own, by design: jobs are
  domain facts, not run state. Its sink also checks `(run_id, attempt)`
  before each board transaction. That is one extra `SELECT`, and no
  schema change for the job tables.

**Retry under the same `request_id`.**
- A `POST` whose `(caller, request_id, domain)` matches a `failed` run
  with `attempt < max_attempts` and a retryable `error_code` resets it:
  - `status = pending`;
  - error fields cleared;
  - `completed_at = NULL`;
  - one conditional `UPDATE ... WHERE status = 'failed'`.
- It then re-enqueues the job. Retryable codes are `interrupted`,
  `deadline_exceeded`, `abandoned` and `dispatch_failed`.
- `discovery_failed` is not retryable.
- A completed run is never reset.

**Concurrent-execution tests.**
- Two workers claiming one run: exactly one wins.
- Takeover after expiry: the old worker's completion is discarded and its
  documents are absent.
- A heartbeat lost mid-run cancels the work.
- Two sweeps re-enqueue once per attempt.
- Exhaustion: the third expiry fails the run.
- A retry `POST` racing a stale completion: exactly one outcome.
- Job-sink writes after a lost claim are refused.
- Redelivery of an old attempt's job is a no-op.

**Rollback.**
- The downgrade drops the index and both columns.
- Code must roll back first, because the old code's status-only fencing
  stays safe with the columns present.
- No data loss beyond the attempt counters.

### 3C. One series or two?

**Two independent migrations, deployed in order 3A then 3B.**
- They touch different invariants: who owns a run, and who may write it.
- Either is useful alone.
- 3A's unique-key swap is the riskier DDL and should be verified on its
  own.
- 3B's retry path reads `caller_service`, so 3B depends on 3A in code,
  not in schema.
- Neither rewrites existing rows except the 3A backfill on an empty
  table.

## 4. Local integration environment

### 4.1 Current state (verified read-only, 2026-10-22)

**Cluster.** One Postgres 15.19 container, `inroad-sourcing-postgres`:
- published on `0.0.0.0:5432`, so it is reachable from the LAN, not only
  localhost;
- one role, `inroad`, which is a **superuser**, with a default password;
- no other cluster is running. inroad-api's compose (`inroad-ai-postgres`)
  has never been started; only the sourcing volumes exist.

**Databases.**

| Database | Owner | Contents | Alembic |
|---|---|---|---|
| `inroad` | sourcing (dev) | `sourcing`: 19 tables, 0 `research_runs` rows; `public`: empty | `sourcing.alembic_version = 0e7063f774f7`; no `public.alembic_version` |
| `inroad_sourcing_test` | sourcing tests | `sourcing`: 33 tables | `796520d6c692` (head) |
| `inroad_sourcing_people_migration_test`, `inroad_sourcing_signal_migration_test` | sourcing migration tests | test scratch | n/a |
| API dev database | **does not exist** | | |
| `inroad_test` (API tests) | **does not exist** | | |

**Extensions.** Only `plpgsql` is installed. `pgcrypto` and `citext` are
available. **`vector` (pgvector) is not available in this image.** No
current API migration needs it, but matching will need a pgvector image
(`pgvector/pgvector:pg15`) later.

**Pending migrations.**

*Sourcing* (`inroad`, from `0e7063f774f7` to head):
1. `b06e02a4656b` "add people tables". It creates 13 `sourcing.people*`
   and `person*` tables, plus row and truncate guard triggers and the
   `people_*` erase, purge and retention functions. **It does not alter
   any existing table.**
2. `796520d6c692` "add people page observations". It creates one table
   and its guards.

Neither upgrade is destructive. The `TRUNCATE` matches in them are guard
triggers that *refuse* truncation. Once applied, the guards make people
history append-only; that is intended PR8 behaviour, and purging needs
`session_replication_role = replica`. The downgrades drop only the
tables and functions these revisions created. Those tables are empty
locally, so nothing is lost.

*inroad-api* (new database, `<base>` to `6a9c3d7e2f10`): 21 linear
revisions.
- Upgrade-time drops apply only to objects the chain itself created
  earlier:
  - `89d547097161` drops `jobs`, created by `d4a8e2f6b913`;
  - `9f4c2b81a7de` drops two `profiles` columns.
- On an empty database they remove nothing.
- No extension is required.
- The downgrades are ordinary `drop_table` / `drop_column`, plus two
  `UPDATE`s and one `DELETE` on rows that would not exist locally.

**Production.** Neither `.env` file references a non-local host:
- `inroad-sourcing/.env`: `DATABASE_URL=postgresql+asyncpg://inroad:***@localhost:5432/inroad`.
- `inroad-api/.env`: does not exist.

No production URL appears anywhere in the proposed steps.

### 4.2 Database plan (needs explicit approval of each marked step)

Proposed targets, with passwords redacted:
- **sourcing:** `postgresql+asyncpg://inroad:***@localhost:5432/inroad`,
  unchanged.
- **API:** `postgresql+asyncpg://inroad:***@localhost:5432/inroad_api`,
  new.

1. **Backup (read-only to the source):**
   ```
   docker exec inroad-sourcing-postgres pg_dump -U inroad -Fc inroad > ~/inroad-backups/inroad-$(date +%F-%H%M).dump
   docker exec inroad-sourcing-postgres pg_dumpall -U inroad --globals-only > ~/inroad-backups/globals-$(date +%F-%H%M).sql
   ```
   Verify: `pg_restore --list <dump> | head`.
2. **(APPROVAL) Create the API database:**
   `docker exec inroad-sourcing-postgres createdb -U inroad -O inroad inroad_api`.
   It is separate from `inroad`, because inroad-api's `alembic/env.py` has
   no schema filter.
3. **(APPROVAL) Migrate sourcing:**
   `cd inroad-sourcing && uv run alembic upgrade head`. Then check that
   `alembic current` reports `796520d6c692`.
4. **(APPROVAL) Migrate the API:**
   `cd inroad-api && DATABASE_URL=...inroad_api uv run alembic upgrade head`.
   Then check that `alembic current` reports `6a9c3d7e2f10`.
5. **Rollback:**
   - sourcing: `uv run alembic downgrade 0e7063f774f7`, or
     `pg_restore --clean -d inroad <dump>`;
   - API: `dropdb inroad_api`, since nothing else lives there.

Destructive, so it needs its own approval at the time it's used.

### 4.3 A-03 local configuration (instructions; nothing populated)

1. **Generate the keypair:**
   `cd inroad-api && uv run python scripts/generate_service_keypair.py`.
   It prints three lines to the terminal and writes nothing.
2. **inroad-api `.env`** (gitignored; confirm with
   `git check-ignore -v .env` before saving):
   - `INROAD_SERVICE_TOKEN_ISSUER=inroad-api`
   - `INROAD_SERVICE_TOKEN_KEY_ID=<printed kid>`
   - `INROAD_SERVICE_TOKEN_PRIVATE_KEY=<printed private key>`. Never
     `JWT_SECRET`; the signer refuses an identical value.
   - `INROAD_SERVICE_TOKEN_LIFETIME_SECONDS=120`
   - `INROAD_SOURCING_BASE_URL=http://127.0.0.1:8001`
   - `INROAD_ARQ_QUEUE_NAME=arq:queue`
   - `DATABASE_URL=postgresql+asyncpg://inroad:***@localhost:5432/inroad_api`
   - a fresh `JWT_SECRET` and `FERNET_KEY`, generated independently.
3. **inroad-sourcing `.env`:**
   - `SERVICE_AUTH_TRUSTED_ISSUERS='<printed JSON>'`. This is the public
     key only, `issuer = subject = inroad-api`.
   - `RESEARCH_COLLECT_CALLERS=["inroad-api"]`
   - `RESEARCH_READ_CALLERS=["inroad-api"]`
   - `RESEARCH_QUOTA_RUN_REQUESTS_PER_HOUR=30`
   - `RESEARCH_QUOTA_STATUS_REQUESTS_PER_MINUTE=120`
   - `ARQ_QUEUE_NAME=arq:sourcing`
   - `PEOPLE_*_CALLERS` stay `[]`, and every `*_ENABLED` flag stays
     `false`.
4. **Fail-closed default:** an empty `SERVICE_AUTH_TRUSTED_ISSUERS` means
   503 on every research and people route.

### 4.4 Authenticated HTTP smoke test (plan; runs only after 4.2 is approved and done)

- **Processes:** only the sourcing API:
  `uv run uvicorn app.main:app --port 8001`. No sourcing worker, no API
  worker, no cron. inroad-api's HTTP server isn't needed; the client runs
  as a script with the API's own settings.
- **Collection cannot run, by construction.** The sourcing API is started
  for the test with `REDIS_URL=redis://localhost:6379/15` and
  `ARQ_QUEUE_NAME=arq:sourcing-smoke`. That is a Redis database and queue
  no worker consumes, so the enqueued job can never be picked up, even if
  a worker is started later on the normal queue. The run row stays
  `pending`.
- **Before and after**, record:
  - `select count(*), max(created_at) from sourcing.research_runs`;
  - the row counts of `source_documents`, `structured_facts` and
    `job_postings`;
  - `ps` for `arq` processes.
- **Domain and id:** `example.com` (IANA-reserved) with request id
  `a03-smoke-2026-10-22-1`.
- **Expected records:** exactly one `sourcing.research_runs` row in
  `pending`, and one arq job key in Redis DB 15. No document, fact or job
  rows.
- **Cases:**

  | Case | Expected |
  |---|---|
  | No token | 401 `missing_service_token` |
  | Forged key | 401 `invalid_service_token` |
  | `research:read` on POST | 403 `insufficient_scope` |
  | Valid POST | 202 `pending` |
  | Valid GET | 200, same id |
  | Same `request_id` again | 202, same id, no second job |
  | Unknown run id | 404 `research_run_not_found` |
  | Malformed run id | 422 after authentication |

  After the cases, grep the server log for the key id, the private key,
  and `eyJ`.
- **Cleanup** (separate approval): `DEL` the one Redis DB 15 arq key, and
  leave the run row, or `UPDATE` it to `failed` / `smoke_test`.
  Deletion only with explicit approval.

---

## 5. First isolated live crawl: runbook (PREPARED 2026-10-23, NOT EXECUTED)

Every step below needs explicit approval. Nothing has been run.

### 5.1 Configuration

| Item | Value |
|---|---|
| Database | `inroad_sourcing_live_1` (new, disposable, migrated to `411a57ffb859`) |
| Redis | DB 13, queue `arq:sourcing-live-1` (empty, unused anywhere) |
| Worker | `scripts/run_one_research_job.py`: only `research_company`, no cron, `burst`, `max_jobs=1`, `max_burst_jobs=1`, `max_tries=1` |
| Flags | all `*_ENABLED` false (the runner refuses otherwise) |
| Limits (`TEST_LIMITS`) | discovery 20 requests / 5 sitemaps / 30 s; crawl 10 pages / 20 requests / 60 s, 10 s per page; extraction 10 documents, 20 tasks, 2 attempts, 2 concurrent, 120 s; 2,048 output tokens per call; **40 billable calls** |
| Job ceilings | 330 s research deadline, 390 s arq timeout, 2 min lease with 30 s heartbeat |
| Target | `example.com` |

### 5.2 Commands

Use one shell. `LIVE_DB_URL` is built from the existing `.env` credential and is never echoed.

```bash
cd inroad-sourcing
LIVE_DB_URL=$(uv run python -c "from app.core.settings import settings as s; u=s.database_url; assert u.endswith('/inroad'); print(u[:-len('/inroad')]+'/inroad_sourcing_live_1')")
# Exported, not passed on a command line: argv is visible to `ps`.
export DATABASE_URL="$LIVE_DB_URL" REDIS_URL=redis://localhost:6379/13 ARQ_QUEUE_NAME=arq:sourcing-live-1

# 1. Baseline fingerprints of inroad, inroad_api and Redis DB 0/15 (read-only).
# 2. Create and migrate the disposable database.
docker exec inroad-sourcing-postgres createdb -U inroad -O inroad inroad_sourcing_live_1
uv run alembic upgrade head && uv run alembic current

# 3. Sourcing HTTP only, pointed at the live DB and queue (terminal A, same exports).
uv run uvicorn app.main:app --host 127.0.0.1 --port 8001

# 4. Submit through inroad-api's SourcingClient (terminal B); prints the run id.
cd ../inroad-api && uv run python -c "
import asyncio
from app.services.sourcing_client import SourcingClient
async def main():
    c = SourcingClient.from_settings()
    run = await c.submit_research('example.com', 'live-1-2026-10-23')
    print(run.id, run.status.value)
    await c.aclose()
asyncio.run(main())"

# 5. Isolation checks only (read-only), then the one job. Stub extraction first.
cd ../inroad-sourcing
uv run python scripts/run_one_research_job.py --database inroad_sourcing_live_1 \
  --queue arq:sourcing-live-1 --run-id <RUN_ID> --domain example.com --extraction stub --check
uv run python scripts/run_one_research_job.py --database inroad_sourcing_live_1 \
  --queue arq:sourcing-live-1 --run-id <RUN_ID> --domain example.com --extraction stub

# 6. Poll the final status through the client (get_run), then stop terminal A.
```

### 5.3 Checks after the run (read-only, against `inroad_sourcing_live_1`)

1. **Exactly one run, one claim:** `research_runs` has 1 row, owned by `inroad-api`, with `attempt = 1`. The status is `completed` or a documented failure code. The worker log has one `research.started` and no `stale_*` events.
2. **The queue is drained, and no second job ran:** arq reports `jobs complete=1 failed=0`, and `arq:sourcing-live-1` is empty.
3. **Destinations:**
   - every `source_documents.final_url` host is `example.com`;
   - fetcher logs name no other host;
   - for `--extraction anthropic`, `api.anthropic.com` is the only addition.
4. **Limits:**
   - `crawl_summary` shows at most 10 pages and 20 requests;
   - discovery stats show at most 20 requests;
   - `research.llm_usage` shows `llm_calls <= 40` (0 with stub).
5. **Evidence:** every `structured_facts` and `evidence_excerpts` row belongs to this run, and no row has a different `research_run_id`.
6. **Nothing else collected:** `job_postings`, `job_board_scans`, `people_*`, `persons*` and `signal_*` are all 0.
7. **Untouched:**
   - `inroad` and `inroad_api` fingerprints are unchanged;
   - the smoke run `c6c50fbe…` is still `pending` at attempt 0;
   - Redis DB 15 hashes and DB 0 are unchanged.

**What counts as success:**
- **Infrastructure:** checks 1–7 hold. `example.com`, a static IANA page, makes this a fast, low-traffic test of the full path (auth, claim, fenced writes, limits, clean exit).
- **Company-intelligence quality:** this is a separate test, on an approved real company domain, with `--extraction anthropic`, judging facts against the site's content. `example.com` cannot show quality.

### 5.4 Cleanup (separate approval; nothing deleted otherwise)

- Stop the uvicorn process. The runner exits by itself.
- `dropdb inroad_sourcing_live_1`.
- In Redis DB 13, delete only `arq:sourcing-live-1`, `arq:job:research:<id>:0`, `arq:result:research:<id>:0` and `sourcing:research:quota:*`.
- Dev databases and DB 15 were never touched, so there is nothing to roll back there.

### 5.5 Known gap before a real-company crawl

The crawler's per-page fetch passes no `allowed_hosts` or redirect policy. A root-site page that redirects to another public host is followed (SSRF-checked, public only), and robots is not re-checked on that hop.

Fix before a quality test on a real domain: give `ControlledCrawler` an `allow_redirect` that admits only the root host and that host's robots rules.

---

## 6. Real-company validation: stripe.com, stub extraction (PREPARED 2026-10-23, NOT EXECUTED)

### 6.1 Target and hosts

- **Allowed hosts:** exactly `{stripe.com, www.stripe.com}` (`--allow-www`). That is the scope policy's ROOT_SITE set: the apex and its www alias.
- **Refused:** every other host is refused before connecting, including `docs.`, `support.`, `dashboard.` and CDNs. The crawler never fetches same-organisation subdomains anyway.

### 6.2 Configuration

| Item | Value |
|---|---|
| Database | `inroad_sourcing_live_2` (new, disposable; not `_live_1`) |
| Redis | DB 12, queue `arq:sourcing-live-2` |
| Request id | `live-2-stripe-<date>` (exactly one) |
| Worker | `run_one_research_job.py --redis-db 12 --allow-www --extraction stub` |
| Limits | `TEST_LIMITS`: discovery 20 requests / 5 sitemaps / 30 s; crawl 10 pages / 20 requests / 60 s, 10 s per page, 5 MB per response; extraction 10 documents, 20 tasks |

The commands are those of §5.2 with `live_1` → `live_2`, `/13` → `/12`, `arq:sourcing-live-1` → `arq:sourcing-live-2`, plus `--redis-db 12 --allow-www`.

### 6.3 Pass criteria

1. At least one useful first-party page is fetched: home, about/company, products, careers or leadership.
2. Extraction input is adequate: at least 1 document with at least 200 clean characters, and `extraction_summary.stats.tasks_created >= 1`. The target is at least 3 documents covering at least 2 extractor types.
3. `research.network_audit` shows `hosts_contacted` ⊆ {stripe.com, www.stripe.com}. Refusals are listed, and a refusal is a safe outcome, not a failure.
4. Every redirect either stays within the two hosts or is refused at the hop.
5. Robots is respected: `blocked_by_robots` is counted, and no disallowed path is fetched.
6. Exactly one claim (`attempt = 1`).
7. The worker exits with `complete=1` and the runner exits 0.
8. `inroad`, `inroad_api`, the shared test DBs, Redis DBs 0, 13, 14 and 15, and `inroad_sourcing_live_1` are all unchanged.

**If the run yields too little text** (for example, a client-rendered page, a robots block, or an over-5 MB homepage), report it as that outcome. Do not widen the hosts, the pages or the byte caps.

---

## 7. Stripe stub rerun after the source-quality fix (PREPARED 2026-10-23, NOT EXECUTED)

Why: run `726f8144` (live-2) sent 17 of 20 extraction tasks to blog and guide articles. The classifier matched keywords inside article slugs, and the planner let long, misclassified articles fill each extractor's quota before the homepage and `/products` got a turn.

The fix:
- **Editorial sections are classified first.** `/blog/`, `/guides/`, `/resources/`, `/news/`, `/press/` and similar sections are classified as editorial before any slug keyword. The exception is `/blog/engineering/...`, which is ENGINEERING.
- **No keyword matches inside a slug of four or more words.**
- **Priority order:** home > about/company > products > careers > leadership/team > engineering > editorial.
- **Crawl seeds:** editorial pages only take slots that official pages leave free.
- **Second hop:** official pages' links are scanned before editorial pages' links.
- **Extraction sources:** each extractor has an explicit, ordered list of source page types. It takes chunks round-robin across those sources. No editorial URL ever feeds an extractor. The extractors share the total task cap round-robin.

Offline replay over live-2's stored documents: 9 tasks, all from official pages (homepage 3, `/about` 1, `/products` 3, `/careers` 2), with no leadership or engineering filler.

### 7.1 Configuration

| Item | Value |
|---|---|
| Database | `inroad_sourcing_live_3` (new, disposable; not `_live_1`/`_live_2`) |
| Redis | DB 11 (verified empty 2026-10-23), queue `arq:sourcing-live-3` |
| Request id | `live-3-stripe-2026-10-23` (exactly one) |
| Hosts | exactly `{stripe.com, www.stripe.com}` (`--allow-www`) |
| Worker | `run_one_research_job.py --redis-db 11 --allow-www --extraction stub`: one job, no cron or recovery |
| Limits | `TEST_LIMITS`, unchanged from §6 |

### 7.2 Commands

These are the §5.2 steps, with each export written out:

```bash
cd inroad-sourcing
LIVE_DB_URL=$(uv run python -c "from app.core.settings import settings as s; u=s.database_url; assert u.endswith('/inroad'); print(u[:-len('/inroad')]+'/inroad_sourcing_live_3')")
export DATABASE_URL="$LIVE_DB_URL" REDIS_URL=redis://localhost:6379/11 ARQ_QUEUE_NAME=arq:sourcing-live-3
# 1. fingerprints (read-only)   2. create + migrate
docker exec inroad-sourcing-postgres createdb -U inroad -O inroad inroad_sourcing_live_3
uv run alembic upgrade head && uv run alembic current
# 3. terminal A: uv run uvicorn app.main:app --host 127.0.0.1 --port 8001
# 4. terminal B (inroad-api): SourcingClient.submit_research('stripe.com', 'live-3-stripe-2026-10-23')
# 5. checks, then the one job:
uv run python scripts/run_one_research_job.py --database inroad_sourcing_live_3 \
  --queue arq:sourcing-live-3 --run-id <RUN_ID> --domain stripe.com --redis-db 11 \
  --allow-www --extraction stub --check
uv run python scripts/run_one_research_job.py --database inroad_sourcing_live_3 \
  --queue arq:sourcing-live-3 --run-id <RUN_ID> --domain stripe.com --redis-db 11 \
  --allow-www --extraction stub
```

### 7.3 Pass criteria

The §6.3 criteria still apply. In addition:

1. One completed run, `attempt = 1`, worker `complete=1`.
2. `hosts_contacted` ⊆ {stripe.com, www.stripe.com}, and 0 LLM calls.
3. Of the pages actually fetched, the homepage, `/about` and `/products` each get tasks from their extractor (company_profile, company_profile and products).
4. No editorial URL is the source of any task.
5. `inroad`, `inroad_api`, `_live_1`, `_live_2`, and Redis DBs 0, 12, 13, 14 and 15 are unchanged.

If the crawl finds a different page mix, judge it on the pages actually fetched. Never widen hosts or limits to reach an expected result.

---

## 8. First paid Gemini extraction (DESIGNED 2026-10-23, NOT EXECUTED; separate approval)

| Item | Value |
|---|---|
| Database | `inroad_sourcing_live_4`; Redis DB 10 (verified empty), queue `arq:sourcing-live-4` |
| Target | one approved domain (stripe.com, only after §7 passes) |
| Model | `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_THINKING_LEVEL=minimal` |
| Worker | `--extraction gemini --max-llm-calls 8 --redis-db 10 --allow-www` |
| Per request | 2,048 output tokens (Google documents this as including thinking tokens); input ≤ 8,192 by a UTF-8 byte estimate, checked before sending |
| Per run | at most 8 billable requests, retries included; a later run may use up to 40 |

**What is enforced:**
- **Request count:** reserved before every send; this is a hard limit.
- **Output tokens:** `max_output_tokens` is enforced server-side.
- **Input bytes:** checked before every send.
- **Overruns:** any response whose reported usage exceeds either per-request limit stops the run's budget.

The input check is an estimate, not a tokenizer count.

**What is not enforced:** a dollar amount. On a free-tier key nothing is billed, and the limit is Google's per-project quota. If billing is enabled, the cost follows Google's current price list. Free-tier inputs may be used by Google to improve its products, which is acceptable here only because the inputs are public website text.

**Checks:**
- `llm.call` log lines: count ≤ 8, model id as configured, and `thoughts_token_count` present.
- `output_tokens` ≤ 2,048 per call.
- No `llm.usage_limit_exceeded` lines.
- Facts trace back to an official source document.

---

## 9. Local full-stack run with sourcing-backed research (EXECUTED 2026-10-23)

### 9.1 What changed

- **inroad-sourcing:** added `GET /v1/company-research/{id}/results`. It requires the `research:read` scope and returns the owner's completed run only. Another caller gets 404, and a run that isn't completed gets 409. The response holds the fetched pages (no page text) and every fact with its verbatim evidence and source URL.
- **inroad-api:** added the flag `INROAD_RESEARCH_BACKEND=legacy|sourcing`, default `legacy`. With `sourcing`, both research routes:
  - submit to sourcing with request id `company-research:{domain}:{YYYYMMDDHH}`. That id is shared across users and tabs within the hour, so a duplicate submit never starts a second job;
  - poll sourcing and retry only failures sourcing marks retryable;
  - fetch the results and map them into the existing `CompanyDossier`, using the new additive fields `research_backend`, `sourcing_run_id`, `facts` and `sources`. They are stored in the existing `research_runs.raw_response` JSONB, so no migration is needed.

  The SSE events are the same ones the frontend parser accepts. Fields sourcing doesn't produce stay empty: news, people, funding and company size. Hiring is "unknown" unless a hiring statement was extracted. Per-user Apollo/Hunter enrichment stays on the legacy path. Both routes stop building the LLM provider when the sourcing backend is selected.
- **inroad-web:** added a "Sourced facts" section on the company page (facts, evidence quotes with source links, and pages fetched), plus the matching types.

### 9.2 Startup (isolated; Postgres/Redis from inroad-sourcing's compose, loopback only)

| Service | Command (env exported, never on argv) | Binding |
|---|---|---|
| sourcing API | `DATABASE_URL=…/inroad_sourcing_live_N REDIS_URL=redis://localhost:6379/9 ARQ_QUEUE_NAME=arq:sourcing-live-N uv run uvicorn app.main:app --host 127.0.0.1 --port 8001` | 127.0.0.1:8001 |
| sourcing worker | `scripts/run_one_research_job.py … --redis-db 9 --allow-www --extraction stub`, once the browser's run exists (one job; no cron or recovery) | — |
| inroad-api | `DATABASE_URL=…/inroad_api_e2e REDIS_URL=redis://localhost:6379/8 INROAD_ARQ_QUEUE_NAME=arq:queue-e2e INROAD_RESEARCH_BACKEND=sourcing uv run uvicorn app.main:app --host 127.0.0.1 --port 8000` | 127.0.0.1:8000 |
| inroad-web | `pnpm install --frozen-lockfile --ignore-scripts`, then `next dev -p 3000 -H 127.0.0.1`; `.env.local` holds `NEXT_PUBLIC_API_URL` and the server-only `JWT_SECRET` (same value as inroad-api's) | browse `http://localhost:3000`, the CORS origin |

Install with `--ignore-scripts`, because the repo's `prepare: husky` step would rewrite its git `core.hooksPath`.

Signup needs a verified email. With Gmail unconfigured, the API logs the verification link at WARNING.

A normal sourcing worker must never be started against `inroad`, because of the pending smoke run there.

---

## 10. Olostep in inroad-sourcing (IMPLEMENTED 2026-10-23, offline only; collection OFF)

**Decision:** public company acquisition belongs to sourcing, so Olostep is a second, optional acquisition provider there. inroad-api's Olostep integration is unchanged and still serves the legacy workflows.

### 10.1 How the two providers split the work

- **First-party crawler (default):** discovery, robots, sitemaps, and every official page (home, about/company, products, careers, leadership, engineering), with SSRF checks and host containment.
- **Olostep, only after the crawl and only for a concrete gap** (`app/crawl/source_gaps.py`):
  - **SCRAPE:** an official page the crawler fetched but read fewer than 200 clean characters from, typically JavaScript-rendered. It applies only when no other page in that category is readable (a thin job posting next to a readable `/careers` is skipped). A thin homepage goes first. Robots must allow the path.
  - **SEARCH:** `site:{domain} <terms>` for a category with no usable page: about/company, products, careers, leadership, in that order. Hits are kept only if they:
    - are on the apex or www host;
    - use http(s) on the default port with no credentials;
    - are not editorial;
    - have the gap's page type;
    - are not already collected;
    - are robots-allowed.

    Kept hits are fetched by the **first-party crawler**. Olostep renders a hit only when the crawler can't read it either.
- **Same output:** both providers produce the same `CleanDocument` (`app/crawl/markdown_document.py` for Olostep's markdown), so extraction, evidence verification, the source-quality planner and persistence are unchanged.
- **Provenance:** recorded in `source_documents.metadata`: `acquired_via` (crawler or olostep), `olostep_operation`, `olostep_reason`, `acquired_at`, `discovered_via`. It is exposed as `acquired_via` on the results endpoint, the API dossier and the UI.
- **Deduplication:** by normalized URL, including the crawl's duplicate URLs, and by clean-content hash. A rendered page replaces its thin original rather than being added.

### 10.2 Limits

- **Per-run budget:** reserved before every request, retries included. The default is `OLOSTEP_MAX_CALLS_PER_RUN=4`, split as at most 2 searches, 3 scrapes and 1 hit per search. The runner cap is 8.
- **Client:** 30 s timeout, 2 attempts (on 408, 429, 5xx, timeouts and transport errors), 4 MB response cap, 50k markdown characters.
- **Network:** Olostep traffic goes only to the Olostep API host, over https, with no redirects or proxies.
- **Cache:** a shared Redis cache with a 24 h TTL holds public pages and search results only, so a cache hit costs no call.
- **Failures:** an Olostep failure, or a missing key, never fails a run.
- **Logging:** usage goes to the crawl summary (`augmentation`) and to `research.olostep_usage`. The key and the response bodies are never logged.

### 10.3 Configuration

- `OLOSTEP_COLLECTION_ENABLED=false` and `OLOSTEP_API_KEY=` (sourcing's own key; it is never copied from inroad-api).
- The bounded runner grants a budget to one run with `--olostep-max-calls N` (0–8). It requires the key, and it keeps the global flag off.

### 10.4 Estimated usage per company (planner on stored crawls)

| Crawl | Olostep calls |
|---|---|
| stripe.com (live_3) | 1 (search for the leadership page) |
| example.com (live_1) | 3 (homepage render, about search, products search) |
| Fully crawlable site | 0 |

Retries can add at most one call per action. Cache hits cost none.

### 10.5 Controlled live test (needs separate approval)

1. Add `OLOSTEP_API_KEY` to `inroad-sourcing/.env` by hand.
2. Run the one-shot runner on a new `inroad_sourcing_live_N` with `--extraction stub --olostep-max-calls 3`. Stripe is a reasonable target, because it exercises the leadership search.
3. Check:
   - `research.olostep_usage` calls are at most 3;
   - `hosts_contacted` covers only the site's hosts, plus the Olostep API host on the client's own transport;
   - added documents carry `acquired_via`;
   - no editorial URL is added.

---

## 11. Running Inroad on localhost (EXECUTED 2026-10-23)

```bash
inroad-docs/local/inroad-local.sh up dev            # start everything
inroad-docs/local/inroad-local.sh status dev
inroad-docs/local/inroad-local.sh restart api dev   # or web | sourcing-api | sourcing-worker
inroad-docs/local/inroad-local.sh down dev          # stop (Postgres/Redis containers keep running)
```

Open **http://localhost:3000**. Use `localhost`, not `127.0.0.1`: `localhost` is the API's CORS origin.

| Profile | API DB / Redis | Sourcing DB / Redis / queue | Purpose |
|---|---|---|---|
| `dev` | `inroad_api_dev` / 2 | `inroad_sourcing_dev` / 3 / `arq:sourcing-dev` | manual testing |
| `acceptance` | `inroad_api_acceptance` / 12 | `inroad_sourcing_acceptance` / 13 / `arq:sourcing-acceptance` | automated browser tests; `--fresh` recreates only these |

### 11.1 How the services run

- **Research backend:** inroad-api runs with `INROAD_RESEARCH_BACKEND=sourcing`.
- **Sourcing worker** (`inroad-sourcing/scripts/run_dev_worker.py`):
  - refuses any database, Redis DB or queue other than its own profile's;
  - runs only the research job and its recovery sweep;
  - uses **stub extraction**, so it never makes an LLM call;
  - works under bounded crawl limits (10 pages, 20 requests), with SSRF and robots checks.
- **Olostep:** live only if `OLOSTEP_COLLECTION_ENABLED=true` and a key are both set in `inroad-sourcing/.env`. Each run then makes at most `OLOSTEP_MAX_CALLS_PER_RUN` requests, and only for gaps in what the crawl found. `--mock-olostep` replaces it with a network-free fixture.
- **Shutdown:** the servers run with `--timeout-graceful-shutdown 3`, so a restart closes open research streams instead of leaving the old process serving them. `stop` waits for a real exit and escalates to SIGKILL if it has to.

### 11.2 Signing up

1. Sign up with any `@example.com` address. Reserved TLDs such as `.test` are rejected.
2. Gmail isn't configured locally, so open the verification link the API logs: `grep verify-email ~/.inroad-local/dev/api.log | tail -1`.
3. Onboarding: resume parsing needs an LLM key, which isn't configured. The upload fails, so choose **Skip for now** and fill in the screens by hand.

### 11.3 Browser acceptance

```bash
inroad-docs/local/inroad-local.sh up acceptance --fresh --mock-olostep
node inroad-docs/local/acceptance.mjs
```

Covers 14 checks. Screenshots and `results.json` go to `~/.inroad-local/acceptance/report/`.
