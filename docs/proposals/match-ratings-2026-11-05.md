# Match ratings, the match score and fresh roles (2026-11-05)

Status: built 2026-11-05 on `feat/match-ratings` (api, web, intelligence,
docs), not committed. Tested end to end on the local dev stack.

## 1. Goal

1. **Let the user teach it.** Rate a matched company or role "Good fit" or
   "Not for me", with a reason. Ratings change what is shown and in what
   order.
2. **Show the system's own judgement.** Every role and company gets a match
   score, 0 to 100, with every part that made it visible. Skills count as
   much as the role, read from the whole resume.
3. **Fresh roles only.** Roles posted over 90 days ago are left out.

## 2. Consent

Rating a match is consent to learning from it. The UI says so beside every
rating control ("Your ratings teach Inroad what to show you. Manage in
Settings") and in Settings ("Learning from your ratings"), which shows what
was learned and has one Reset that deletes every rating here and in
inroad-intelligence. No separate opt-in.

Only the rated job's facts cross to intelligence: company domain, role
family, the posting's skills, country, workplace type, level, the verdict,
the reasons and when. Never the profile, resume or contact details. The
rating key is `<domain>|<role key>`.

## 3. Who does what

| Repo | Owns |
|---|---|
| inroad-api | `match_ratings` (the user's ratings, with the role's facts as rated) and `rating_syncs` (the hash of what intelligence was sent and what it learned, no FK to users). Hard rules, the match score, freshness, the routes, the sync. |
| inroad-intelligence | `intel.ratings` (a copy of the facts) and learning (`app/ratings/learning.py`, pure). `PUT /v1/ratings/{user_id}` replaces the whole set; `GET /v1/preferences/{user_id}`. Scopes `ratings:write`, `preferences:read`. |
| inroad-web | Rating control, match badge and breakdown, Settings panel. |

Fit and ranking stay in the API: they read the work history and summary,
which never leave it. Intelligence learns patterns only; the API applies
them.

**Sync.** A rating, undo or reset queues `sync_ratings` (job id per user,
two-second delay, no kept result) and the 10-minute opportunity cron sends
anything it missed. Each sync sends the user's whole set and keeps what
intelligence learned in `rating_syncs`, so pages never wait on
intelligence. An empty set clears intelligence's copy and the ledger row; a
deleted account's row outlives it, so its copy is cleared the same way.

## 4. What a rating does

At once, in the API (`services/preference_fit.py`):
- a role rated "Not for me" leaves that company's fitting roles;
- a company rated "Not for me" (or any rating with "Not interested in this
  company") leaves next steps and every Overview number;
- a role rated "Good fit" goes first, whatever was learned since.

Learned by intelligence, from at least 2 ratings agreeing and none
contradicting (a skill also rated up is never avoided):
- wrong tech stack: skills to avoid. One hides a role only when the title
  names it ("PHP Developer"); listed in the posting it lowers the score.
  A posting lists many skills, most of them incidental (the first live test
  learned "Kubernetes" from two infrastructure-heavy postings);
- wrong location: countries and workplace types to avoid;
- wrong role: role families to avoid;
- too senior / too junior: a level shift (fewer senior and staff roles, or
  fewer junior ones);
- good fit: families and skills to prefer (raise the score).

## 5. The match score (`services/match_score.py`, pure)

| Part | Points | From |
|---|---|---|
| Role | 35 | Title vs target roles: all words 100%, a role held before or described in the summary 70%, close 50%+ |
| Skills | 40 | Each skill the posting names: shown in a job or project 100%, only listed or in the summary 60%, missing 0. Aliases (Postgres = PostgreSQL) and implications (PostgreSQL or MySQL show SQL, TypeScript shows JavaScript). No skills on the posting: its text is read for the person's own, which only add to neutral |
| Level | 10 | Title level vs expected level for the years worked: same 100%, one step 50% |
| Posted | 15 | Within 7 days 100%, 30 days 80%, 60 days 50%, 90 days 20% |
| Your ratings | +/- | Liked role +15; liked family or skill +5 each; avoided skill listed -5 each (2 at most) |

A part that cannot be checked counts as half and says so ("Not listed in
this posting", "Date not given"): leaving it out let postings that say less
outscore ones that say more. Location is not scored; match_fit already
left out every role the person cannot work in, and the breakdown shows its
reason. Bands: 75 and up strong, 55 good, below possible.

Company score: 70% best role, 15% fitting roles (5 or more full), 15% how
much of the company's stack the person has. None when no role fits.

**Years of experience** (`match_fit.experience_years`, also used by the
seniority filter): months actually worked across dated jobs, overlapping
jobs once, gaps not at all, internships and fellowships at half; dates in
any common form ("Sep '25", "Sep 2025", "09/2025", "2025", "Present").
Only with no dated job, what the summary says. The first resume tested had
"Sep '25" dates, which the old year-only reader missed entirely: 3.6 years
now, from 43 months.

## 6. Freshness

- 41% of applications to a posting arrive in its first 48 hours and 56% in
  four days (St. Louis Fed, 80M applications, 2017).
- Median time to fill is about 44 days across roles (SHRM 2025); about 62
  for engineering, 30 to 45 for mid-level engineers (Gem, Workable, cited
  by staffing firms).
- About 5% of live postings are over 90 days old, concentrated at
  employers that leave postings up (SeekerScore); 18 to 22% of Greenhouse
  postings were classed as ghost jobs (Greenhouse, 2024). Vendor numbers:
  estimates.

So a posting over 90 days old is left out of fitting roles, next steps and
the match scan (`role_fit.MAX_AGE`; the scan reports "posted over 90 days
ago"), unless the user marked it a good fit. The company page says how
many were left out. An undated posting is kept.

## 7. Routes

- `PUT /api/companies/{id}/ratings` `{role_key, verdict, reasons}`;
  `DELETE /api/companies/{id}/ratings?role_key=`.
- `GET /api/settings/learning`, `DELETE /api/settings/learning` (reset).
- `CompanyDetail` adds `match`, `ratings`, `old_roles`; `FittingRoleOut`
  adds `key`, `match`; `NextStep` adds `role_key`, `role_rating`,
  `match_score`, `match_band`.

## 8. Results

- api 949 tests, intelligence 58, web typecheck, lint, format and
  `next build` clean.
- Browser, dev stack: three Supabase roles rated "Not for me" disappeared
  and are listed under "3 roles you passed on" with Undo; the liked role
  went first; intelligence learned "Kubernetes roles (2 ratings)", shown in
  Settings; Reset cleared the API, the ledger and intelligence. Supabase:
  13 fitting roles before freshness, 7 after, 25 old roles left out.

## 9. Research quality, from two live runs

infisical.com (84 s) and linear.app (64 s), on the local runner (10 pages,
20 requests; production reads 30 and 60).

| Found | Fix |
|---|---|
| Every Infisical posting tagged "Figma" from "experience from companies like Figma, Databricks, Wiz" | sourcing `posting_skills`: sentences listing companies (past employers, backers, customers) are skipped |
| The crawl spent 2 of 10 pages on `/docs` while `/blog/series-b` (the funding news) was never read | sourcing `crawl_planner`: core pages first, then up to 2 announcement posts (series-x, raises, acquires...), then the rest; docs, contact, security and unclassified last |
| A Gemini 503 left the profile half read, and one extracted fact marked the category fresh for a week, so a re-run would not retry it | sourcing `research_memory`: an extractor the provider failed in a run is never fresh from that run |
| With nothing fitting, "Your skills" compared a full-stack profile with "Analytics Engineer" (shares "engineer") | api: the closest open role of a targeted kind (`role_fit.closest_role`), else the company's stack; "Full Stack" = "Fullstack"; "Solutions Engineer" is its own family (`sales_engineering`), not software engineering |
| "Researching https://linear.app/", "https://linear.app/ is ready." | web: the run keeps the bare domain |

Not changed, for a decision:
- **Gemini 503s.** Both runs lost the company profile to 503 UNAVAILABLE
  (Google overloaded, not a quota): 50 of Infisical's 84 seconds were
  retries. Proposed: a fallback model for a task whose retries all end in
  503.
- **Evergreen roles.** Every Linear engineering role was first posted over
  90 days ago and is still open; the freshness rule hides them. Linear
  keeps standing roles up on purpose.
- Generic hiring facts ("The company is actively hiring for various open
  roles") still reach "Worth knowing".

## 10. Left open

- The match scan applies learned preferences and the age cutoff but was
  not re-run live this round.
- The browser acceptance suite (`local/acceptance.mjs`) does not cover
  ratings or the score yet.
