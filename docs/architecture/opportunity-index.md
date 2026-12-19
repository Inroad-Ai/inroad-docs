# Opportunity index and job seeker evidence

How a job seeker's matches get proof that a company is hiring, and how the
profile is made strong enough to search well. Three pieces, each behind its
own flag, all off by default.

| Piece | Repo | Flag |
|---|---|---|
| Opportunity index | inroad-sourcing `app/pipelines/job_seeker/` | `OPPORTUNITY_INDEX_ENABLED` |
| Evidence in matching | inroad-api `app/pipelines/job_seeker/` | `INROAD_JOB_SEEKER_EVIDENCE_ENABLED` |
| Readiness questions | inroad-api `app/pipelines/job_seeker/`, inroad-web `ReadinessCard` | `INROAD_JOB_SEEKER_READINESS_ENABLED` |

## Opportunity index (sourcing)

One table, `sourcing.opportunity_evidence`, keyed by `(source, external_ref)`.
Each row is one piece of proof about one company domain, in one of three
tiers:

| Tier | Comes from | Fresh for |
|---|---|---|
| `open_role` | an open posting on the company's own ATS board (one proven owner) | 7 days from last seen |
| `likely_hiring` | a hiring post (Hacker News "Who is hiring") | 45 days |
| `early_signal` | funding news | 120 days |

Nothing is collected for the index. A cron job (`project_opportunities`,
every 10 minutes from minute 6, 420 s budget) projects rows from tables
sourcing already fills: `job_postings` on single-owner boards, owner changes
on boards, postings that closed, and `signals`.

- Each projection reads keyset batches from a saved position, starting 2
  hours back so rows committed late are not skipped, and never moves the
  saved position backwards.
- A Postgres advisory lock stops two runs overlapping; the second run
  returns `skipped`.
- A board that gains a second owner has its `ats:` rows expired: a shared
  board is not proof for either company.
- Hiring post headers ("Acme | Senior Engineer | Remote (US) | ...") give
  countries and remote/onsite/hybrid. Bare short codes count only for US,
  USA, UK and UAE.

Routes (service token, `research:read`):

- `POST /v1/opportunities/search`: roles, skills, a country or remote, and
  `include_early`. Returns companies with their evidence, at most 6 rows per
  company, open roles first.
- `GET /v1/opportunities/coverage`: counts per tier.

With the flag off both answer 503 `opportunity_index_disabled`.

## Evidence in matching (api)

`pipelines/job_seeker/services/evidence.py` asks the index beside the usual
`/v1/company-discovery` call, with the same minimized request (roles,
generic skills, city, remote flag; never a user id or profile text).

- Open roles become ATS postings, hiring posts become postings with origin
  `hiring_post`. Funding alone adds no company.
- Index companies go through the same `rank()` fit check as discovered ones,
  so a company in the wrong country is still rejected.
- The proof line ("Open role on their own job board, seen 12 Dec") goes
  first in the match's reasons.
- The index can never fail a run: any error or the 8 s timeout costs only
  its own candidates and adds a warning. If discovery fails but the index
  found companies, those are offered with a warning.

## Readiness (api + web)

`GET /api/goals/{goal_id}/job-seeker/readiness` scores the saved profile
(not_ready, basic, good, strong) and picks 1 to 3 questions from what is
missing: import a resume, target titles, where, the field when it cannot be
read, then the field's own questions (licence, specialty, portfolio, years,
skills, shifts), places to leave out. A resume-backed profile gets different
questions from an empty one. `POST .../readiness/answers` saves only what was answered and returns
the next questions.

Typed years go to `profiles.stated_years` with `stated_years_at`. They are
read only when no dated job gives the years, and age from the date they were
given.

The questions live on the profile page (`ReadinessCard`, above the tabs). It
prefills from the profile, reloads the form after a save and waits while the
form has unsaved edits, so neither overwrites the other. It starts a match
when the profile first becomes ready.

Every other page can show a banner at the top (`ReadinessNotice` in the
dashboard shell) pointing to the profile. Timing is
`lib/journeys/readiness-nudge.ts`: a profile that cannot search yet shows it
on every page until dismissed for a day; basic or good shows it at most once
every 12 hours and 3 days after "Not now"; strong never. It hides itself
after 15 seconds unless hovered or focused.

A match reads the goal's copy of the profile (`goals.intent`). The default
job search's copy is refreshed from the profile when a match starts
(`journeys/job_seeker/service.refresh_if_default`); before this, the web's
goal header meant it was never refreshed after onboarding. Other job
searches keep their own intent.

When live discovery and the index both return a company, discovery's record
keeps the index's postings as alternatives, so a fitting index posting is
not lost behind discovery's own.

## Thin profiles and every field

- Unknown is not "no" (`match_fit.location_fit`). Right after onboarding
  there is often no country and no way of working. Remote openings then
  pass with a reason that asks for the country; an unknown way of working
  with a known country counts as remote or in that country. Facts the
  person gave, and places they left out, stay strict. The nudge for the
  rest is `add_where`, not "turn on relocation".
- Role fit works for any field. Targets outside the software family (nurse,
  accountant, teacher, civil engineer) match on the words of the title
  first, grading words like Senior or Registered ignored, and only when the
  target and the title do not read as two different fields. A generic
  software target never takes a posting whose title reads as another field.
  "Engineer" alone reads as software unless a discipline qualifies it.

## Career fields

`inroad-api/app/services/career_fields.py` holds 23 fields (software, data,
product, nursing, medicine, allied health, four engineering disciplines and
other engineering, architecture, design, marketing, sales, finance, legal,
education, trades, operations, hospitality, HR, support, research). Each
says what proves the work (GitHub, a portfolio or neither), whether a
licence is expected and its examples, its specialties, whether shifts
matter, whether the work is onsite only, and the order of its questions.

- Detection is keyword rules over target roles, then work-history titles,
  then the summary. Titles are split at commas, dashes and brackets; the
  phrase that ends last wins, then the longer one ("Accountant Recruiter"
  is HR). A field the person picks (`profiles.career_field`) always wins.
- New profile columns: `career_field`, `specialties` and `shifts`
  (migration `b71e0c4d9a2f`). Omitted on save keeps the stored value.
- Profile strength is per field: licence, specialty and shifts for nursing,
  a portfolio counts as proof for design and architecture, GitHub and
  projects only where the field shows work that way.
- Licences are saved as resume certificates (`name`, `issuer` is where).
  Only licence-like entries count. They are kept out of `ProfileSnapshot`,
  because the goal intent built from it is sent to inroad-agents.
- Onsite fields never get the "add Remote" suggestion, and the projects
  nudge shows only where the field shows work.
- Onboarding now saves the years read from the "who you are" sentence as
  `stated_years`.

Index coverage by field, 2026-12-19 (signals data, any place, companies):
software engineer 48, account executive 34, marketing manager 18, product
designer 15, sales manager 13, customer success 13, operations manager 10,
recruiter 9, accountant 8, counsel 8, data analyst 4, mechanical engineer
4, electrical engineer 4, nurse 1, financial analyst 1, civil engineer 0,
teacher 0. The code is field-neutral; the sources are not: they are tech
company boards and Hacker News. Healthcare, civil engineering, teaching and
trades need new sources (Workday and iCIMS boards of hospitals and
engineering firms, public job feeds).

## Local signals profile

`local/inroad-local.sh up signals --seed-from-dev` runs the full stack on
ports 3200/8200/8201/8202 with every keyless collector, the index, ATS
refresh and live Olostep discovery under a daily cap
(`OLOSTEP_MAX_CALLS_PER_DAY`, default 150). `local/inroad-local.sh coverage
signals --project` writes a coverage report.

## Coverage baseline (2026-12-19, signals profile, dev data)

| Tier | Companies | Evidence |
|---|---|---|
| open_role | 39 | ~780 postings seen in the last 7 days |
| likely_hiring | 99 | 110 |
| early_signal | 1 | 1 |

- Countries are mostly US, GB, CA, DE, NL, FR, ES.
- 92 of 100 role-by-place probes have fewer than 5 companies.
- No known-local evidence for Pakistan, UAE or the Gulf. Data and ML roles
  are near zero.
- The main lever is more boards refreshed (264 boards have a proven domain;
  most postings were older than 7 days), then more signal sources.

## Deploy

Turn on in this order, each after the one before is live: sourcing
migration and `OPPORTUNITY_INDEX_ENABLED`, wait for one projection run, then
the API migration and `INROAD_JOB_SEEKER_EVIDENCE_ENABLED`, then
`INROAD_JOB_SEEKER_READINESS_ENABLED` with the web change.
