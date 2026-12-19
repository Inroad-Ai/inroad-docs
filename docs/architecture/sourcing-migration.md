# Sourcing migration: public company intelligence in inroad-sourcing

Status as of 2026-10-24. Local only: nothing here is deployed or enabled in
staging or production. The current-state overview with diagrams is
`system-architecture.md` in this folder. Read with `docs/proposals/
integration-foundation-2026-10-22.md` (sections 9 and 10 cover the A-03 service
auth and the first Olostep work this builds on).

## 1. Target architecture

- **inroad-sourcing** owns public company discovery, collection, extraction,
  evidence and freshness. It never holds user data: no `user_id`, no resume, no
  personal criteria beyond a minimized discovery request.
- **inroad-api** owns users, auth, personalized workflows (matching decisions,
  ranking, narratives, outreach), Apollo/Hunter enrichment, CRM, and the only
  API the frontend talks to.
- **inroad-web** talks only to inroad-api.
- **inroad-intelligence** is reserved; nothing was built there.

## 2. Ownership matrix

| Capability | Owner | State |
|---|---|---|
| Public company discovery (matching Stage A) | sourcing | Migrated: `/v1/company-discovery`, off by default |
| Domain identification and resolution | sourcing | Migrated (discovery) |
| Olostep public web search | sourcing | Migrated for discovery and gap-filling; API copy legacy-only |
| Website crawling and rendering | sourcing | Already in sourcing |
| Public company facts, products, engineering | sourcing | Already in sourcing; now exposed (dossier v2) |
| Evidence and citations | sourcing | Already in sourcing; exposed per item |
| Public leadership and employees | sourcing | Leaders from extraction in dossier; people runs integrated |
| Public LinkedIn research | sourcing | Not migrated: legacy API only (see 12) |
| Hiring and ATS ingestion | sourcing | Integrated: openings in dossier; ingestion still off by default |
| News and signals | sourcing | Integrated (first-party provider; GDELT off) |
| Research caching and freshness | sourcing | Migrated: `max_age_seconds` reuse |
| Auth, profile, resume | api | Unchanged |
| Personalized matching and ranking (Stage B) | api | `services/match_discovery.rank` |
| Apollo and Hunter enrichment | api | Unchanged (per-user overlay, never cached in sourcing) |
| Saved companies, pipeline, notes, outreach, Gmail | api | Unchanged |
| Frontend contract | api | Preserved; optional fields added |

## 3. Research data flow

1. Browser `POST /api/companies/research/stream?domain=…[&refresh=true]`.
2. API (`INROAD_RESEARCH_ORCHESTRATION=job`) enqueues
   `complete_company_research` on its own arq queue, job id
   `research:{user}:{domain}:{request_id}`, and streams a replay of the job's
   per-user Redis event log (`inroad:research:events:…`). Header
   `X-Inroad-Research-Resumable: 1` tells the browser it may re-open the stream.
3. API worker → sourcing `POST /v1/company-research` with
   `request_id=company-research:{domain}:{YYYYMMDDHH}` and
   `max_age_seconds=INROAD_RESEARCH_MAX_AGE_SECONDS` (86400). Sourcing returns
   a fresh or in-flight run of the same caller for the domain (`reused: true`)
   or creates one. Forced refresh: request id `…:refresh:{YYYYMMDDHH}{minute//10}`
   and `max_age_seconds=0` (an in-flight run is still reused).
4. Sourcing worker: discovery → crawl → Olostep gap-fill (budgeted) →
   extraction (Gemini/Anthropic, budgeted) ∥ ATS ingestion → one fenced
   completion transaction.
5. API worker polls, reads `GET /v1/company-research/{id}/dossier` (v2; on 404
   only, the facts-only `/results`), runs the signals and people collections,
   applies the user's Apollo/Hunter overlay, saves the company for that user,
   appends `complete`.
6. A browser whose stream dropped (API restart, network) re-opens it; the API
   replays the log from the start. `GET /api/companies/research/status?domain=`
   returns the user's latest state (queued/running/complete/failed, sourcing
   run id, company id).

## 4. Job matching data flow

Stage A (sourcing, `INROAD_MATCH_DISCOVERY_BACKEND=sourcing`):
`discover_candidates` builds a `SourcingDiscoveryRequest` from the profile:
≤4 target roles, ≤6 generic skill terms, the city and country of the
location, remote / onsite / relocation flags, and the relocation regions'
names. Anything email-, URL-,
profile-link- or phone-shaped is dropped (sourcing refuses it again); resume
text, work history, summary, name and the user's saved companies never leave
the API, which filters saved companies out of the result itself.

Sourcing's `discover_companies` job takes open postings from its own job
index first, then runs one ATS-restricted query per role, each in the next
of the person's work modes. Every candidate is then proven
(`app/services/candidate_proof.py`): its posting is read from its own ATS
board (still listed; locations, country, workplace type, visa and relocation
statements; other open postings for the same roles), and its domain is shown
to own the board: already associated, named by the board's own page, linked
from a posting with a matching name, or linking or embedding the board from
its home or careers page. A name search only proposes a domain to check.
Unproven, closed and unreadable candidates are rejected with a reason, and
each proven board's scan is written to the job index, which a cron
(`refresh_job_index`, off unless `JOB_INDEX_REFRESH_ENABLED`) keeps fresh.

Stage B (API): `match_discovery.rank` keeps only postings that fit the
person (`services/match_fit.py`: location by work preference, seniority from
work history, role family), trying each company's other postings when the
searched one does not fit, and never pads. Among those it scores title
overlap, skill mentions and recency; the top `MATCH_DEFAULT_COMPANY_COUNT`
are saved at once with `matched_role_*`, then each is researched
(`research_via_sourcing`, shared and fresh-reusing) and saved onto its row
as it finishes; the match run reports both while it runs. No LLM call on this path. Design and measurements:
`docs/proposals/matching-v2-2026-10-31.md`.

Legacy (`INROAD_MATCH_DISCOVERY_BACKEND=legacy`): LLM query building, API
Olostep search, LLM posting extraction, API Olostep name resolution. Kept until
sourcing discovery has a live validation.

## 5. Olostep ownership

| Call | Where | When |
|---|---|---|
| Gap-fill search/scrape (official sites) | sourcing `services/source_augmentation.py` | research runs, `OLOSTEP_COLLECTION_ENABLED` or runner budget, ≤4/run |
| Discovery web search + name resolution | sourcing `services/company_discovery.py` | `COMPANY_DISCOVERY_ENABLED`, ≤8/run, 20 runs/h/caller |
| Hiring board probes (Indeed/Glassdoor/LinkedIn Jobs) | api `services/hiring.py` | legacy research only |
| LinkedIn company page | api `services/linkedin.py` | legacy research only |
| Team page / LinkedIn people search | api `services/people.py` | legacy research only |
| Careers page scrape | api `services/sources/careers_page.py` | legacy research only |
| Match search and resolution | api `pipelines/discover_candidates.py` | legacy match discovery only |

Separate policies: discovery searches the open web but never fetches a hit;
official-site research keeps strict domain containment (`HostContainedTransport`,
scope policy); people and signals keep their own first-party rules.
Discovery results are cached in Redis (`sourcing:discovery:*`, queries 6 h,
resolutions 7 d); gap-fill results 24 h. Cache hits cost no budget.

## 6. Gemini configuration and accounting

- `LLM_PROVIDER=gemini`, `GEMINI_MODEL=gemini-3.5-flash-lite`,
  `GEMINI_THINKING_LEVEL=minimal` in inroad-sourcing's local `.env`. The code
  default remains `anthropic`. Tests pin `anthropic` and blank both keys.
- Budget: `LLMCallBudget` per run (max calls, retries included, reserved before
  sending), per-request input cap (`LLM_MAX_INPUT_TOKENS`), output cap.
- Accounting fix: the stored `extraction_summary.stats` used to be rebuilt
  from each task's final reply, so retries, truncated/invalid billed replies
  and budget refusals were lost (the 2026-10-23 run stored `llm_calls=6`,
  `llm_retries=0` for 7 requests). The budget is now threaded into extraction:
  `llm_calls` = billable requests, `llm_retries`, tokens = every reply,
  `llm_tasks_succeeded`, `llm_tasks_not_sent`, `usage_source=provider_budget`.
  Summaries written before the fix still load.
- No Gemini call was made for this work; validation is mocked.

## 7. People, ATS, news

- Leaders named on team/leadership pages come from extraction (`leadership`
  in the dossier, `verification: named_on_company_site`). People runs
  (`/v1/company-people`) and signal runs (`/v1/company-signals`) are separate
  sourcing runs the API already calls; their coverage is stated alongside.
  No private contact data enters shared research; Apollo/Hunter stays per user.
- ATS: openings are read from `job_postings` for the boards the domain's own
  site links to. Each opening has `availability`:
  `listed_in_latest_complete_scan` | `listed_in_latest_scan` |
  `not_seen_in_latest_scan`. Closed postings are history and never returned.
  `JOB_INGESTION_ENABLED` is still off by default; the provider capability
  flags (job closing) are unverified and stay off.
- News: first-party signals and Hacker News hiring posts (GDELT disabled). A
  news item never becomes a "why now" claim. The one exception is a current,
  domain-matched HN hiring post: the API sets `why_reach_out_now` to where it
  was posted ("Hiring: posted in the Hacker News "Who is hiring?" thread for
  October 2026."), never as a verified fact. The API reads stored signals even
  when the company's own news collection is off or failed, since HN signals
  do not depend on it.

## 8. Internal result contract (dossier v2)

`GET /v1/company-research/{run_id}/dossier`, scope `research:read`, owner only
(404 for another caller), 409 until completed. `/results` is unchanged for
existing clients. Fields: `schema_version` (2), `run_id`, `domain`, `status`,
`requested_at`, `researched_at`, `company_name`, `homepage_url`, `overview[]`,
`products[]`, `leadership[]`, `engineering[]`, `hiring{statements, careers_pages,
boards, openings, open_postings, closed_postings, openings_truncated}`,
`documents[]` (no page text), `coverage{category: {status, reason, items,
fresh_until}}`, `partial_failures[]` (generic messages only), `usage[]`.

Coverage states: `not_researched` (no page for the category, the collector
is off, or the company is suppressed), `not_found` (pages read, nothing
stated), `found_verified`, `found_uncertain` (conflicting values),
`collection_failed` (a provider failure, or the extraction deadline cut the
category's extractor off). None of them is a claim about the company.

The API keeps each opening's `availability` on `RolePosting`, uses the
board's `open_postings` as `open_roles` when openings are truncated, and
progress events use `done`, `failed` or `not_collected` per source. A 503
whose code says a collector is turned off is `not_collected`, not retried.

Contract tests: the same fixture lives in
`inroad-sourcing/tests/contract/research_dossier_v2.json` and
`inroad-api/tests/contract/`; sourcing checks its schema round-trips it, the
API checks it parses and maps it, and sourcing checks the two copies match.

## 9. Feature flags

| Flag | Service | Default | Local stack |
|---|---|---|---|
| `INROAD_RESEARCH_BACKEND` | api | `sourcing` | `sourcing` |
| `INROAD_MATCH_DISCOVERY_BACKEND` | api | `sourcing` | `sourcing` |
| `INROAD_RESEARCH_ORCHESTRATION` | api | `job` | `job` |
| `INROAD_RESEARCH_MAX_AGE_SECONDS` | api | 86400 | default |
| `COMPANY_DISCOVERY_ENABLED` | sourcing | false | true only with `--mock-olostep` |
| `OLOSTEP_COLLECTION_ENABLED` | sourcing | false | per `.env` (true locally) |
| `JOB_INGESTION_ENABLED` | sourcing | false | false |
| `HN_INTAKE_ENABLED` | sourcing | false | true (Hacker News hiring cron, real HN API and company sites; `inroad-sourcing/docs/signals/DESIGN.md` §19) |
| `SIGNAL_*`, `PEOPLE_*` | sourcing | false | first-party on |

No backend falls back to another. A disabled sourcing discovery fails the match
run with `collection_disabled`; it never runs the API's Olostep path.

### Deploy checklist: what a first deployment needs

Every sourcing collector defaults to off, so a deployment that sets only the
secrets runs, but "Find companies" fails and research has no people, news or
openings. Decide each line on purpose.

| Needed for | Sourcing setting | Notes |
|---|---|---|
| "Find companies for me" at all | `COMPANY_DISCOVERY_ENABLED=true` plus `OLOSTEP_API_KEY` | Off: every match run fails with `collection_disabled` (the user sees "Company search is not switched on yet"). Spends Olostep credits, up to `COMPANY_DISCOVERY_MAX_CALLS_PER_RUN` (default 12) per run: 4 searches, a retry wave for any that fail, and name lookups. |
| Filling gaps in a company report | `OLOSTEP_COLLECTION_ENABLED=true` | Separate from discovery. Up to `OLOSTEP_MAX_CALLS_PER_RUN` (default 4) Olostep calls per researched company. |
| Research calls from the API | `RESEARCH_COLLECT_CALLERS=["inroad-api"]`, `RESEARCH_READ_CALLERS=["inroad-api"]`, `SERVICE_AUTH_TRUSTED_ISSUERS` with the API's public key | Empty caller lists refuse every call. The API side needs `INROAD_SOURCING_BASE_URL` and the `INROAD_SERVICE_TOKEN_*` values. |
| Company news in the report | `SIGNAL_COLLECTION_ENABLED`, `SIGNAL_PROVIDER_FIRST_PARTY_ENABLED`, `SIGNAL_COLLECT_CALLERS`, `SIGNAL_READ_CALLERS` | Without them the report says news was not collected. |
| Openings from ATS boards | `JOB_INGESTION_ENABLED=true` | Unverified against live boards. |
| People at a company | `PEOPLE_COLLECTION_ENABLED`, `PEOPLE_PROVIDER_FIRST_PARTY_ENABLED`, `PEOPLE_READ_ENABLED`, `PEOPLE_COLLECT_CALLERS`, `PEOPLE_READ_CALLERS`, `PEOPLE_SUPPRESSION_KEYS`, `ENV` set explicitly | **Gated.** Startup fails if any people flag is on without a valid suppression keyring. `inroad-sourcing/docs/people/DESIGN.md` section 16 lists the production gates (legal and privacy review, database roles, opt-out and erasure owner, retention purge, precision sample). Until they are met, leave people off: the report says "people collection is turned off" and the user can still use Apollo or Hunter on a named person. |

Required infrastructure and model settings (without these the service does not
start or research cannot extract facts):

| Needed for | Setting | Notes |
|---|---|---|
| Database and queue | `DATABASE_URL` (required when `ENV` is not `development`), `REDIS_URL`, `ARQ_QUEUE_NAME` | Sourcing and the API use separate databases. |
| Fact extraction in research | `LLM_PROVIDER` plus that provider's API key and model name (for example `GEMINI_MODEL`; no default) | Unset: research cannot extract facts. Spends LLM calls, capped per run by `max_calls`. |
| Open-web search in discovery | `COMPANY_DISCOVERY_OPEN_WEB_ENABLED=true` | Off by default. Needs `LLM_PROVIDER=gemini`. |
| Discovery reading its own job index | `JOB_INDEX_REFRESH_ENABLED=true` | The index stays fresh only through this cron. `JOB_DESCRIPTION_RETENTION_*` also decides how long posting contacts can be read (default 30 days). |
| The job seeker's opportunity index | `OPPORTUNITY_INDEX_ENABLED=true` | Off by default: the projection cron does nothing and `/v1/opportunities/*` answer 503. Holds only what the collectors above have written, so it needs `JOB_INDEX_REFRESH_ENABLED` and the hiring feeds on to be useful. See `opportunity-index.md`. |
| Alert and funding feeds | `HN_INTAKE_ENABLED`, `HN_JOB_INTAKE_ENABLED`, `FUNDING_INDEX_ENABLED`, `PORTFOLIO_INTAKE_ENABLED`, `UK_SPONSOR_REGISTER_ENABLED`, `SIGNAL_DISCOVERY_FALLBACK_ENABLED`, `SIGNAL_PROVIDER_GDELT_ENABLED` | All default off. Switch on only the feeds you want. |

People keyring and access, when people collection is on:

- `PEOPLE_SUPPRESSION_KEYS` is a comma-separated list of
  `<version>:<active|verify>:<base64 key, at least 32 bytes>`. The keyring must
  contain every key version already recorded in the suppression ledger, or
  reads and collection are refused.
- Setting any people flag requires `ENV` to be set explicitly, or startup fails.
- Collect and read need both the caller lists (`PEOPLE_COLLECT_CALLERS`,
  `PEOPLE_READ_CALLERS`) and the matching `people:*` scopes on the API's service
  token.
- Defaults you may want to tune: `PEOPLE_QUOTA_RUN_REQUESTS_PER_HOUR=10`,
  `PEOPLE_QUOTA_STATUS_REQUESTS_PER_MINUTE=60`,
  `PEOPLE_QUOTA_READ_REQUESTS_PER_MINUTE=30`, `PEOPLE_MAX_LIVE_RUNS=2`, and the
  per-caller research and signal quotas (section 10).
- Signals: the DML-only runtime database role gate in
  `inroad-sourcing/docs/signals/DESIGN.md` section 15 applies before production.

Worker processes: the API worker and the sourcing worker are separate
processes and both must run, or research and matching jobs queue and never
start.

## 10. Budgets

Research run: Olostep ≤4 calls, LLM ≤`max_calls` (runner) with input/output
caps, crawl ≤ policy pages/requests. Discovery run: ≤`COMPANY_DISCOVERY_MAX_CALLS_PER_RUN`
Olostep calls (default 12; ≤4 query searches), 90 s deadline. Per caller: research 30 runs/h, discovery 20 runs/h
(Redis fixed windows). Per user request: one research job per
(user, domain, hour) and per (user, domain, 10-minute refresh window); one
discovery run per match run (`request_id=match:{pipeline_run_id}`).

## 11. Cache and freshness

One authoritative public cache: sourcing's completed runs, reused by
`max_age_seconds` under a per-(caller, domain) advisory lock so concurrent
requests share one run. Category freshness (dossier `fresh_until`): overview,
products, leadership 7 d; engineering 14 d; hiring and openings 1 d (the reuse
window). The API's in-memory `cache` is used only by the legacy path; the
sourcing path does not use it. User data (Apollo/Hunter overlay, saved
companies, progress logs) never enters sourcing: discovery requests carry no
`exclude_domains`; the API drops the user's saved companies from the result.

## 12. Local startup, tests, shutdown

```
inroad-docs/local/inroad-local.sh up acceptance --fresh --mock-olostep --fixture-extraction
node inroad-docs/local/acceptance.mjs          # 19 browser checks
inroad-docs/local/inroad-local.sh down acceptance
```

Services: sourcing API (8001), sourcing worker, inroad-api (8000), inroad-api
worker (research jobs + matching), web (3000). `--fixture-extraction` is a
no-model extraction that tags every value `[fixture]`; never real findings.
The acceptance run seeds a `[fixture]` Greenhouse board for example.com.

Tests (each against its own disposable DB / Redis DB):

```
cd inroad-sourcing && SOURCING_TEST_DB_NAME=inroad_sourcing_p4_test \
  REDIS_URL=redis://localhost:6379/14 .venv/bin/pytest \
  --ignore=tests/test_migration_schema.py --ignore=tests/test_people_migration.py \
  --ignore=tests/test_people_roles.py --ignore=tests/test_research_run_migrations.py \
  --ignore=tests/test_signal_migration.py
cd inroad-api && REDIS_URL=redis://localhost:6379/7 .venv/bin/pytest
cd inroad-web && pnpm typecheck && pnpm lint && pnpm build
```

Both suites refuse any public DNS lookup and blank every provider key, so a
missing mock fails instead of billing.

## 13. Remaining gaps

Found in the 2026-10-24 final review, not yet fixed:

- Research and discovery budgets (LLM, Olostep) are per claim attempt, not
  per run: a run re-claimed after a lost lease or a `/retry` gets a fresh
  budget (up to `MAX_ATTEMPTS` x the ceiling), and a failed attempt's usage is
  only logged, not persisted. The live runner is safe (`max_tries=1`).
- ATS boards made of expression-of-interest / talent-pool postings (gitlab.com's
  `gitlabcrm` Greenhouse board: 21 of 22) count as open roles, so the report
  says "hiring, 22 open roles". Needs a precision rule before matching uses it.
- Board discovery reads `<a>` links in home/careers HTML only. Sites whose
  apex redirects to another host (gitlab.com -> about.gitlab.com) or that load
  roles from a JS payload yield no board.
- Olostep gap-fill failures show only in `usage`, not `partial_failures`.
- `/v1/company-discovery`: reusing a `request_id` with other criteria returns
  the first run (research answers 409); `GET` has no per-caller read quota.
- A failed API research job stays the answer for its request-id bucket (1 h,
  10 min with refresh) until arq's result expires.
- The discovery criteria filter refuses emails, URLs, profile links and phone
  numbers, but cannot recognise a bare personal name in a role or skill.

- Live validation of sourcing discovery (Olostep) and of a Gemini-backed run
  with the new accounting: needs spending approval.
- ATS ingestion enablement and provider capability verification.
- LinkedIn company pages and Indeed/Glassdoor presence probes exist only in
  the legacy API path; not migrated (provider terms, no first-party evidence).
- API research history (`/api/research/history`, in-memory) is filled only by
  the legacy path.
- Index on `sourcing.research_runs (caller_service, domain, created_at)` for
  reuse lookups before production volume.
- The web's generated API client (`schema.d.ts`) does not yet include the new
  optional fields or `/research/status`; regenerate from `/openapi.json`.
- Legacy code removal: only after a separately approved cutover.
