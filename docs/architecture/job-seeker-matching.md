# Job seeker matching: evidence, readiness and career fields

How a job search gets proof that a company is hiring, how a profile is made strong enough to search well, and how matching works for jobs outside software. The sourcing side of the index is in [services/sourcing.md](services/sourcing.md#opportunity-index).

| Piece | Where | Flag (off by default) |
|---|---|---|
| Opportunity index | `introlee-sourcing`, `app/pipelines/job_seeker/` | `OPPORTUNITY_INDEX_ENABLED` |
| Evidence in matching | `introlee-api`, `app/pipelines/job_seeker/services/evidence.py` | `INROAD_JOB_SEEKER_EVIDENCE_ENABLED` |
| Readiness | `introlee-api`, `app/pipelines/job_seeker/services/readiness.py`; `introlee-web`, `ReadinessCard` and `ReadinessNotice` | `INROAD_JOB_SEEKER_READINESS_ENABLED` |

Career fields and the fit rules have no flag. They are always on.

## Evidence in matching

The first pass of a match asks sourcing's opportunity index at the same time as discovery. The request holds the same minimised fields as the discovery request: roles, generic skills, places and work flags. It never holds a user id or profile text.

| Evidence | Counts for | What the match does with it |
|---|---|---|
| Open role on the company's own board | 7 days after it was last seen | Becomes a posting |
| Hiring post (Hacker News, Bluesky, the company's own site) | 45 days | Becomes a posting when the company has no open role in the index |
| Funding news | 120 days | Adds a note. Funding alone never makes a match |

- **The same fit check applies.** A company from the index is judged like one from discovery. It is shown because it fits, not because the index had it.
- **The proof is shown.** For example, "Open role on their own job board, seen 2026-12-12".
- **The index cannot fail a run.** An error, or no answer within `INROAD_JOB_SEEKER_EVIDENCE_TIMEOUT_SECONDS` (8 by default), costs only its own companies and adds a warning. If discovery fails and the index found companies, those are offered with a warning.
- **Agent runs use it too.** When `introlee-agents` runs the job search, it calls the API's own search stage, so the index and the fit rules are the same.

## Readiness

Readiness says how ready a saved profile is for a search and asks for what is missing.

| Call | What it does |
|---|---|
| `GET /api/goals/{goal_id}/job-seeker/readiness` | Score, level, gaps, next actions and the questions to ask now |
| `POST /api/goals/{goal_id}/job-seeker/readiness/answers` | Saves the answers given, which can be partial, and returns readiness again |

- **Levels.** `not_ready` when a required fact is missing (target roles, a work preference, a place), `basic` under 60 points, `good` under 85, then `strong`. Facts that do not apply to the person are left out of the total.
- **Questions.** At most three, required facts first. They depend on the person's field and on whether the profile already has a background, such as a resume. An offer to import a resume does not count toward the three.
- **Typed years.** Years of experience the person types are used only when no dated job gives them, and they grow from the date they were given.

In the web app, the questions are on the profile page, and on Home while a job search has no jobs and is missing a required fact. Saving answers starts the first search once the profile is ready.

Other pages can show a banner that points to the profile (`lib/journeys/readiness-nudge.ts`). It is not shown on Home or the profile page.

| Level | When the banner shows |
|---|---|
| `not_ready` | On every page, until dismissed. Then again after 24 hours |
| `basic`, `good` | At most once every 12 hours. Again 72 hours after it is dismissed |
| `strong` | Never |

It hides after 15 seconds unless the person is pointing at it or using it.

## Career fields

`app/services/career_fields.py` in `introlee-api` lists the fields, from software and nursing to trades and hospitality. Each says what proves the work (GitHub, a portfolio or neither), whether a licence is expected, its specialties, and whether shifts matter.

- **Detection.** Keyword rules read the target roles first, then past job titles, then the summary. In a title the last job named wins, so "Nurse Recruiter" is recruiting. A field the person picks always wins.
- **Licences** are saved with the resume's certificates. They are left out of `ProfileSnapshot`, the trimmed profile that matching reads.

## Fit rules for thin profiles

- **Unknown is not "no".** When the person's country is unknown, remote openings pass with a reason that asks for it. Facts the person gave, and places they left out, stay strict.
- **The default job search follows the profile.** Its goal is refreshed from the profile when a match starts. Other job searches keep what they were given.

## Limits

Matching works for any field, but the public sources lean toward technology companies. Healthcare, teaching, civil engineering and trades have fewer openings, so those searches find less.

## Trying it locally

`introlee-docs/local/introlee-local.sh up signals` runs the stack with the index, the evidence and readiness flags, and every collector that needs no key. Web is on port 3200, the API on 8200.

- It uses live Olostep discovery, which spends credits. The cap is 150 calls a day, set with `INROAD_SIGNALS_OLOSTEP_PER_DAY`. Add `--mock-olostep` to spend none.
- `--seed-from-dev` first copies the `dev` profile's sourcing data into a new `signals` database.
- `introlee-local.sh coverage signals` reports companies per role and place. Add `--project` to update the index first.

## Turning it on

Each step needs the one before it:

1. In `introlee-sourcing`, run the migrations and set `OPPORTUNITY_INDEX_ENABLED`. The index only holds what the collectors write, so job index refresh and the hiring feeds must be on too.
2. Wait for one projection run. It runs every 10 minutes.
3. In `introlee-api`, run the migrations and set `INROAD_JOB_SEEKER_EVIDENCE_ENABLED`.

`INROAD_JOB_SEEKER_READINESS_ENABLED` does not depend on the index. Its routes answer 404 while it is off.
