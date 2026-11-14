# Opportunity feed: public signals matched to users, in inroad-intelligence

Status as of 2026-10-26: built on `feat/opportunity-feed` in every repo and
run end to end on the local dev stack (real HN signals, real services,
headless browser); not deployed. Six-month plan contexts: BC-13 (matching and
recommendation: match sets, feed, explanations) and BC-14 (caps) in
`inroad-intelligence`; BC-18 (notifications) in `inroad-api` until an
engagement service exists.

## 1. What it does

An **opportunity** is a current, public, dated event about a company that
makes it worth contacting now: a hiring post (Hacker News "Who is hiring?"),
a hiring statement, funding, a launch, an expansion. Every opportunity is
scored against every opted-in user's profile; the best become in-app
notifications that say *why* ("You target Backend Engineer - mentions
Python - remote"). The user can research the company, open the source, or
dismiss it; that feedback is kept for later learning.

Never "perfect match": a score is word overlap and rules, shown with its
reasons, behind a threshold, capped per day, opt-in.

## 2. Who owns what

| Service | Owns | Data |
|---|---|---|
| inroad-sourcing | Signals (already) and the **signal feed** `GET /v1/company-signals/feed` | Public only |
| inroad-intelligence | Pulls the feed; a **minimal profile snapshot** per opted-in user; scoring, explanations, caps; **matches** and **feedback** | Public + user-private (`user_id` on every user table) |
| inroad-api | The opt-in setting; pushes snapshots; pulls new matches into **notifications**; notification routes and actions; forwards feedback | User data; the only API the web calls |
| inroad-web | Bell with unread count, notifications page, actions, the opt-in toggle | - |

```
sourcing ── GET /v1/company-signals/feed (public) ──► intelligence ◄── PUT /v1/profiles/{id} ── api
                                                          │ score, explain, cap -> matches
                                         api ◄── GET /v1/matches?cursor= ─┘
                                          │ notifications -> web
                                          └── POST /v1/feedback ──► intelligence
```

Every call is a pull with a cursor or a push of the caller's own data: no
message bus, a service that was down catches up. Intelligence never calls
the API (no cycle); sourcing never calls anyone.

## 3. Contracts

All calls are A-03 service tokens (Ed25519 JWTs, at most 15 minutes).

| Caller -> callee | Audience | Scope |
|---|---|---|
| intelligence -> sourcing | `inroad-sourcing` | `signals:read` (intelligence is added to `SIGNAL_READ_CALLERS`) |
| api -> intelligence | `inroad-intelligence` | `profiles:write`, `matches:read`, `feedback:write` |

Intelligence holds its own signing key (issuer `inroad-intelligence`);
sourcing trusts its public key through `SERVICE_AUTH_TRUSTED_ISSUERS`.
Intelligence trusts `inroad-api`'s public key the same way.

### 3.1 `GET /v1/company-signals/feed?cursor=|since=&limit=<1..200>` (sourcing)

Active signals across every company, oldest first by `(created_at, id)`.
Each item: `signal_id`, `domain`, `signal_type`, `provider`, `claim_source`,
`title`, `url`, `excerpt` (the current revision's first), `event_date`
(`start`, `precision`, `basis`) or null, `published_at` or null,
`is_current` (assessed at read time), `created_at`. `next_cursor` is
always returned - the last item's position, or the request's own cursor
when the page is empty - so a consumer resumes exactly. `since` (a
timezone-aware time) starts at that `created_at` instead of a cursor;
sending both is a 422.

Rows commit out of `created_at` order under concurrency, so a reader can
miss one that commits behind its cursor: intelligence re-reads from its
cursor minus a lookback (15 minutes), using `since`, then pages by
cursor; its ingest is idempotent by `signal_id`, and a re-read updates
`is_current`.

### 3.2 `PUT /v1/profiles/{user_id}` / `DELETE /v1/profiles/{user_id}` (intelligence)

Body: `target_roles` (<= 10), `skills` (<= 50), `location`,
`work_preference` (`remote` | `hybrid` | `onsite` | `relocation`),
`followed_domains` (the user's saved companies, <= 500),
`years_experience` (months worked, in years, worked out by inroad-api's
`match_fit.experience_years`; null when unknown), `excluded_countries`
(ISO codes of the countries and regions the user left out on their
profile, regions expanded). Nothing else crosses: no
resume text, work history, contact details or name. PUT means
"opted in, with this profile"; DELETE means opted out or deleted, and
removes the snapshot and the user's matches and feedback.

### 3.3 `GET /v1/matches?cursor=<cursor>&limit=<1..200>` (intelligence)

New matches across users, oldest first by `(created_at, id)`, each with
`match_id`, `user_id`, `signal_id`, `domain`, `kind` (`followed_company` |
`hiring_fit`), `signal_type`, `provider`, `title`, `url`, `excerpt`,
`event_start` (date or null), `score`, `reasons` (short strings),
`intent` (0 to 1 or null: how strongly the company's recent signals say it
is hiring, `app/matching/intent.py`), `evidence` (up to 6 of the company's
signals, newest first: `signal_id`, `signal_type`, `title`, `url`,
`happened_on`), `created_at`;
`next_cursor` as in 3.1. The API stores its cursor and is idempotent by
`match_id`.

### 3.4 `POST /v1/feedback` (intelligence)

`{user_id, match_id, action}`, action `seen` | `opened` | `researched` |
`dismissed`. Idempotent per (match, action). A dismissal suppresses that
company for that user.

## 4. Matching (intelligence, v1, no model)

For each new current opportunity and each opted-in user:

1. **Followed company**: the domain is one of the user's saved companies.
   Any signal type matches ("A company you saved: Funding").
2. **Hiring fit** (hiring signals only): role fit = the best share of a
   target role's words found in the post's first line (a body names other
   teams), not counting words every role shares ("engineer", "developer")
   on their own, nor "full time"; skills = how many
   of the user's skills it mentions (counted up to 3); work mode, below.
   `fit = 0.6 * role_fit + 0.25 * min(skills, 3) / 3 + 0.15 * work_mode`,
   ranked as `score = 0.7 * fit + 0.3 * intent` (a funded company first);
   a hiring match needs `role_fit >= 0.5` and `score >= 0.5`, and must pass
   the rules in `app/matching/fit.py`, the same as inroad-api's
   `match_fit` but read from the post's first line:
   - **Role**: a title naming another family than the user's targets
     ("Android" for a full-stack profile) or a stack none of their skills
     cover ("PHP Developer") does not match; negated roles ("not a
     Full-stack role") are ignored. A post listing several roles matches
     when one fits.
   - **Level**: staff and principal need 7 years; senior 3; junior roles
     are for under 3. Unknown years rule out only staff-level roles. A post
     hiring at several levels fits when one of them does.
   - **Where**: remote, when the segment that says remote is open to the
     user's country (names it, a region holding it, or "anywhere");
     "Remote US" and "Remote India" are not open to Pakistan. A bare
     "Remote" may be, at half work-mode weight ("Remote, region not
     stated"). Onsite or hybrid, when the post names the user's country or
     a city in it. Relocation, when the post mentions a visa or relocation
     and does not rule sponsorship out. Nothing else matches, and a post
     whose first line names only places the user left out never does.
3. **Suppressed**: a company the user dismissed is never matched again.
4. **Caps**: at most 3 matches per user per UTC day (best first), and one
   per (user, company) in 30 days.

Every match stores its reasons; the score function is pure and is the one
place a learned ranker would replace later.

New profiles are scored against current opportunities from the last 45
days (the hiring window), within the same caps, so turning alerts on is
not silent until next month.

## 5. Schedules

- Intelligence `ingest_and_match`: every 10 minutes - pull the feed, store
  opportunities, score new ones. Fixed arq job id: one run at a time.
- API `sync_opportunities`: every 10 minutes - push snapshots that changed
  (hash of the snapshot, kept per user), then pull new matches into
  notifications. Fixed arq job id.

HN data arrives in bursts (most posts in the first days of each month), so
the caps matter most then.

## 6. Storage

- sourcing: no new table.
- intelligence (schema `intel`): `profiles` (user_id PK, snapshot),
  `opportunities` (signal_id PK, public fields), `matches` (user_id,
  signal_id unique; score, reasons), `feedback` (match_id, action unique),
  `feed_cursors` (the sourcing cursor).
- api: `user_settings.opportunity_alerts_enabled` (default false),
  `opportunity_snapshots` (user_id, hash, pushed_at; no foreign key to
  users, so a deleted account's copy is still deleted in intelligence),
  `notifications` (user_id, match_id unique per user, the match's public
  fields and reasons, `seen_at` / `opened_at` / `researched_at` /
  `dismissed_at`, and `feedback_version` / `feedback_synced_version`: every
  action bumps the first, the sync forwards rows ahead of the second),
  `sync_cursors` (the intelligence cursor).

## 6a. API routes (web-facing)

`GET /api/notifications?cursor=&limit=` (newest first, dismissed left out,
with `unread_count`), `GET /api/notifications/unread-count`,
`POST /api/notifications/seen`, `POST /api/notifications/{id}/actions`
(`opened` | `researched` | `dismissed`; another user's id is 404). The
settings route takes `opportunity_alerts_enabled` alongside the cadence;
only fields sent change.

## 6b. Running it locally

`inroad-intelligence/.venv/bin/python inroad-docs/local/link-intelligence.py`
once (keys into the three `.env` files, never printed), then
`local/inroad-local.sh up`: it starts `intel-api` (8002) and `intel-worker`
with matching on, gives sourcing `SIGNAL_READ_CALLERS` with intelligence,
and points the API at 8002.

## 7. Not in v1

Region limits on remote posts: "Remote (US)" or "US only" still matches a
user in Berlin, since the rules read "remote" without its region. Email or
push delivery (needs a sending service), withdrawing a
notification whose signal is later invalidated, learning from feedback,
user-adjustable weights, non-hiring matches beyond followed companies, and
cross-source grouping of one event.
