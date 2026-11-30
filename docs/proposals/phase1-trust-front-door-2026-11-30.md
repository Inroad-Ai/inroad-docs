# Phase 1: front door, data trust, outcome feedback (2026-11-30)

Status: proposal, uncommitted. Based on a code audit of api staging 21c463c, web staging 97b09fa, sourcing main 49f3f85 (all after the Phase 0 merges).

## 1. What the audit found (corrects earlier assumptions)

| Claim in the earlier list | Reality |
|---|---|
| "20 to 35 s" copy, polling gives up at 120 s | Not in the live UI. Copy says "15 to 60 seconds" (`lib/match-scan.ts`), "20 to 40 seconds" (`DiscoverPage.tsx:191`), "under a minute" (`TodayFirstRunPage.tsx:53`). Match polling is ~210 s. Three different claims, none measured. |
| Failed run hides saved matches | Not within a run (`matching.py:_result` reads succeeded steps). But `/match/latest` returns the newest run of any status, so a later failed run hides the earlier run's matches. |
| Coverage / partial_failures not built | The API carries them (`CompanyDossier`, via `latest_research`). Web declares the types but renders nothing. So this is web-only work. |
| Batch enrichment up to ~50 lookups | Legacy path caps at 8 people per research. Default sourcing backend spends 1 lookup (rank-1 pick). The real gap is no per-user credit cap and the miss cache being in-process (lost on restart, per worker). |
| Flags in api deploy checklist | PEOPLE_*/COMPANY_DISCOVERY_* live in sourcing, not api. The checklist covers the people row correctly but omits LLM provider/model, DATABASE_URL/REDIS_URL/ARQ, keyring format, OPEN_WEB flag, job-index cron, quotas. |
| "Chief of Staff" executive | Confirmed: classified OTHER (dropped) unless a department word is present, and counted as an executive, which can flip company size to MID/LARGE and shift every weight. |
| Front door | Nav entry is "Discover". "Find companies for me" is a card on Discover and the primary button on Overview first-run. Companies empty state and Overview-with-data only offer "Research a company" / plain text. |
| Scan history | Lost on leave (`useMatchScans` is local state). No list endpoint in the API; only latest and by-id. |

Other findings worth acting on: sourcing `Channel.verification` is a literal `"unverified"`; Hunter confidence/verification and Apollo `email_status` are discarded in `hunter.py` / `apollo_enrichment.py`; the API hard-codes `source="company-site"` for sourcing people and does not forward `observed_at`; "ran, pages read, zero people" and "no page found" are both reported as `not_collected`; web has no test runner and no Tooltip component; web has dead components (ResearchWorkspace, CompanyResearchTab, MatchScanTab, TodayFirstRun, CompaniesTable) that must not be edited by mistake.

## 2. Principles

1. Surface what we already store before building new collection.
2. Never present a guess as a fact. Every email carries a status and a source, and the UI shows it.
3. Absence has four causes, and the UI must say which: not collected (off or suppressed), no page found, pages read and nobody listed, collection failed.
4. Outcomes are the only ground truth about source quality. Capture them with the source snapshot, one click, from day one.
5. Additive migrations only; old rows keep working with null new fields.
6. Order of repos: sourcing -> api -> web. Regenerate the web API client after the api merges.

## 3. Work items

### A. Email trust model (api, sourcing)
Normalized `email_status`: `published` (on company page/posting), `verified` (provider says deliverable), `accept_all`, `unverified`, `guessed`, `bounced`, `unknown`.

- Provider mapping: Hunter -> keep `confidence` (0-100) and `verification.status`; Apollo -> keep `email_status`. Extend `ContactMatch` / `FoundContact` with `email_status`, `email_confidence`, `provider`.
- Person columns (migration): `email_status`, `email_confidence` (int), `email_provider`, `email_checked_at`, `first_found_at`, `last_seen_at`, plus `source_url` (evidence page).
- Upsert trust order: published > provider verified > provider unverified > guessed. Coalesce keeps the existing email unless the new one is non-null and at least as trustworthy. Same rule for status fields so a weaker re-run never downgrades.
- Sourcing people: stop hard-coding `source="company-site"` blindly; forward evidence page_url and `last_observed_at`.
- Surface `contact_reason` on the profile page, plus the ranked alternatives (picks 2-3 are already stored with `contact_rank`).

### B. Absence states (sourcing, api, web)
- Introduce `people_status` on company detail: `not_collected` | `no_page` | `none_listed` | `failed` | `suppressed` | `found`. Derive from sourcing `Coverage.last_attempt_outcome` (currently ignored) instead of collapsing to not_collected.
- Same wording rule for dossier categories; fix the stale "Greenhouse, Lever, Ashby" message (9 providers now).
- Web: one shared `AbsenceNotice` used by WhoToContact, PeopleSection, PeoplePage and the profile.

### C. Data quality panel (web, small sourcing change)
- Render `coverage` and `partial_failures` on the company page: a compact per-category chip row (found / uncertain / not found / not researched / failed) with reason on expand, and a failures list.
- Sourcing: add Olostep failures/refusals and `searches/scrapes` to `_usage` and a `_partial_failures` branch, so gap-fill failure is visible instead of silent.

### D. Front door (web)
- Nav: rename "Discover" to "Find companies" (route stays /research, `PAGE_TITLES` updated). Recommended; confirm with user.
- Overview first-run: keep primary "Find companies for me", add secondary "Research a company". Overview with data: replace the plain text with the two buttons. Companies empty state: primary "Find companies for me", secondary "Research a company".
- Make the Overview and Companies copy use one shared constant.

### E. Scan history and honest timing (api, web)
- api: `GET /api/companies/match?limit=20` (list runs, newest first, with status, counts, error_code, stage, notes). `/match/latest` returns the latest run that produced matches when the newest run failed before saving, and includes `last_failed` separately.
- web: `useMatchScans` hydrates from the list, so history survives leaving the page and reloads.
- Timing: measure from `pipeline_runs` (dev DB plus a few fresh runs) and set one constant with p50/p90; replace all three claims. No fabricated numbers: if measurement is thin, say "usually under N minutes" with the measured p90.

### F. Outcomes and feedback loop (api, web)
- Keep `stage` as progress. Add `outcome` (nullable): `bounced`, `wrong_person`, `no_reply`, plus `outcome_at`. Add append-only `person_outcomes` table: person_id, user_id, outcome, at, and a snapshot of `source`, `email_status`, `email_provider`, `contact_rank`, `contact_fallback`. This enables per-source scoring later.
- Effects: `bounced` sets `email_status=bounced` and stops that email being chosen; `wrong_person` demotes the pick and triggers re-pick of the next alternative; `no_reply` is informational, auto-suggested by the existing 7-day `isQuiet`.
- Endpoint: `POST /api/people/{id}/outcome`. Web: one-click chips on PersonRow, the profile and the company people list; undo for 10 s.
- Gmail bounce reading is out of scope (restricted scope); manual marking only.

### G. Spend safety and deploy (api, docs)
- Per-user monthly enrichment credit cap (DB counter, config default, clear 429 `enrichment_cap_reached`), and persist misses in Redis (7-day TTL) instead of in-process.
- Return an explicit `not_found` result from enrich so the UI can say "no email found" instead of silently doing nothing.
- Docs: complete the sourcing deploy checklist with the missing rows (LLM provider/model + key, DATABASE_URL/REDIS_URL/ARQ, keyring format and ledger rule, people scopes, OPEN_WEB flag, job-index cron, quotas, signals DML-only gate, people DESIGN section 16 gates). Fix `.env.example` (8 vs 12 calls, stale A-03 text) and the stale section 13 entries.

## 4. Explicitly not in Phase 1 (Phase 2+)
Picker fixes (Chief of Staff, ties, OTHER, posting contacts persisted and merged), identity key (email/LinkedIn over name), scoring floor and "weak match" label, more probe paths, same-registrable-domain subdomains, small-team extraction, headless-render fallback (cost/robots decision), open-roles precision (talent pool, status_code, is_hiring), Sentry/PostHog, per-source aggregates, Gemini 429 handling, oversized boards. A cheap scraping win to pull forward if capacity allows: add `/people`, `/about-us`, `/our-team`, `/company` to `PROBE_PATHS` and run probes when classified pages are few, not only when zero.

## 5. Sequence and PRs

1. sourcing (`feat/phase1-trust-signals`): forward provenance/observed_at, `Coverage` outcome in people status, Olostep failures in dossier, probe paths (optional).
2. api (`feat/phase1-trust-outcomes`): migrations (person trust columns, outcome + `person_outcomes`), provider mapping, trust-ordered upsert, `people_status`, match list endpoint, credit cap, outcome endpoint. Tests per item.
3. web (`feat/phase1-front-door-trust`): after api merges and client regenerated: front door, history, timing, absence notices, quality panel, reliability chips, outcome chips.
4. docs (`feat/phase1-docs`): checklist, `.env.example`, this proposal.

Verification per PR: existing baselines (api/sourcing test suites, web typecheck+lint+build), new unit tests for trust ordering, absence-status mapping, outcome effects; one real local run end to end (research a company, find companies, mark an outcome). Web has no test runner; decision needed (see below). Live Gemini/Olostep runs stay unapproved, so all results are checked on mocks or free paths.

## 6. Decisions needed from the user
1. Rename nav "Discover" to "Find companies"? (recommended yes)
2. Enrichment cap default (suggest 100 lookups per user per month) and whether to cap by calls or by distinct people.
3. Add a minimal vitest setup to web for pure helpers (absence mapping, timing label, trust labels)? (recommended yes, helpers only)
4. Pull the extra probe paths into Phase 1 or leave to Phase 2?
5. Approve a small live budget (say 10 Gemini/Olostep runs) to measure real timing and people yield, or measure from existing local runs only.
