# Agent-run journeys

Current-state reference for how `introlee-agents` works every journey, the live web
research it can do, and the shared pool that research feeds. Outreach is in
`outreach.md`; the services and who owns what are in `overview.md`.

## What runs a goal

Every goal is worked by agents, not only Ask Introlee. A goal's plan is made of
missions over a fixed catalogue (`introlee-agents/app/catalog/`) and run in waves,
several missions at once.

```
goal added, button, Ask, daily review, a pressed next step
        |
   plan = the journey's required missions (playbook, never dropped or changed)
        + research sessions the planner model proposed (up to 4 a round)
        |
   run in parallel  ->  review round when little grounded came back (3 rounds at most)
        |
   save where each screen reads, write next steps (chips), store what was tried
```

- **Required missions** are the journey's tested search: a job search, a founder
  customer search, a meet people search, an industry map. For job seekers, founders
  and meet people, agents opens a run in `introlee-api` and follows its stages, so
  stop, progress and quotas keep working.
- **Research sessions** (`app/agents/session/`) are the new part: one free
  objective, a tool loop (`web_search`, `read_page`, `search_companies`,
  `search_jobs`, `get_company`, `report`) and a step limit. The model proposes
  objectives (`app/planner/sessions.py`); code adds them as missions. A planner
  failure runs the playbook alone.
- **One allowance per run** (`app/executor/budget.py`): 3 rounds, 6 sessions at once
  and 12 in all, 20 web searches, 40 page reads, 25 minutes. Each provider also has
  a daily cap in sourcing.
- **Grounding is code, not the model.** A finding is kept only when the session read
  its page, its quote is on that page, and, for a person, the quote names them. Every
  dropped finding is counted with its reason. A session reads only the exact addresses
  its own search returned, sees only the search-relevant profile fields, and never
  sends anything.
- **Findings are reported as they are found.** A model error is retried twice. After
  that the session ends with what it had already reported, marked "stopped early". If
  it had reported nothing, the mission fails.
- **A company is saved only under its own website** (`app/agents/session/site.py`). The
  site that published the page is never used unless it is named for the company. The
  company's site is looked for on the page, in the session's searches, in our data and
  then with one web search. A company whose site is not found stays as a fact.
- **A founder's goal gets customers only.** The session says what each company is to
  the product: customer, competitor or other. Anything but a customer stays as a fact.
  A general goal works the same way with `wanted` and `other`.

## Where a session's findings go

| Finding | Goes to |
|---|---|
| Company with its own site, public fact | sourcing's shared pool (`POST /v1/web-findings`). A company joins `register_discoveries` only when its name is on a page of its own site. |
| Company, for founder, explore and general goals | the goal's companies (`match_source = agents`). A job-search goal keeps its own scoring: such companies are pooled and listed, not put on it unjudged. |
| Person, for meet people and general goals | `POST /internal/v1/users/{u}/goals/{g}/people-found`: same gates as a search (named in the quote, not held, not turned down, not on do-not-contact), saved with the page and quote. Never pooled. |

Findings that are not saved as a company or a person are returned with the goal's plan.
Home, Jobs and the goal page list them, each with why it matters and a link to the page
it came from.

## Journeys decided at runtime

The Journey Recommender (`POST /v1/journey-recommendation`) answers one of the four
journeys, or `general` with a short `label` for a goal that fits none ("Freelance
clients"), plus what the person already said (`details`: who, where, industry,
roles). `introlee-api` has a fifth journey, `general` (`app/journeys/general/`), with the
generic outreach purpose. Explore and general goals start an agents plan when made. The
web page for them is `/goal`: live steps, messages waiting for a yes, what was found,
next steps to press, and "Research again".

A general goal gets a pipeline of its own (`app/planner/journey.py`). One model call says
what the goal needs, and code builds the plan:

| The model says | The plan gets |
|---|---|
| up to two kinds of company | `company_scout` for each, `fit_judge`, `match_saver` |
| who the person should write to | `people_search`, then `outreach_handoff` |
| up to four objectives | a `research_session` for each |
| what a good result is | the goal the sessions judge against: a company marked `other` stays as a fact |

- **Goals we do not serve** are listed in `app/journeys/limits.py`, each with the words
  shown. They get research sessions and nothing else: no company or people search, no messages. A private person or a
  harmful goal gets no plan. Each is logged as `journey.unserved` with the kind of help.
- **The people search** opens a meet people run with the words the plan wrote
  (`meet-people/runs` takes `who`, `why` and `where` in its body on a general goal). The
  people are listed by `GET /api/goals/{id}/meet-people/people`, as on a meet people goal.
- **Messages always wait** on a general goal, first messages and follow-ups, whatever the
  sending mode (`always_ask` in the journey's spec).
- **A later run looks elsewhere.** Company kinds already searched are left out unless the
  person asks for something themselves.
- **A failed model call** runs the default plan: research in the goal's own words.

The reasons are in [ADR 0018](../decisions/0018-pipelines-for-goals-of-their-own-kind.md).

## Next steps

After each run the planner writes up to four suggestions (label, reason, objective),
stored in the run's episode. `GET /api/goals/{id}/research` returns the plan, the
labels and reasons and the results; `POST` with `{suggestion: n}` runs that angle (the
objective stays on the server). Ask's `get_results` reads them too. A later run starts
from the objectives earlier runs tried and does not repeat them. Every start spends
`GOAL_RESEARCH_PER_USER` (10 an hour).

## Routes added

| Service | Route |
|---|---|
| sourcing | `POST /v1/web-search`, `POST /v1/web-pages/read`, `POST /v1/web-findings` (scope `research:collect`); `domain` filter on `/v1/funding-rounds` |
| api, internal | `founder/runs`, `meet-people/runs`, `.../stages/search`, `results`, `people-found`, outreach `brief` and `submit` |
| api, public | `GET/POST /api/goals/{id}/research` |
| agents | `GET /v1/goals/{id}/plan`, `GET /v1/goals/{id}/suggestions`, `request` on `POST /v1/plans` |

## Web search providers

`WEB_SEARCH_PROVIDERS` (sourcing, default `["olostep"]`) is an ordered pool. The next
provider is tried when one is unavailable, over its daily cap (`WEB_SEARCH_DAILY_CAP`,
fails closed when the counter breaks) or returns fewer than 5 results; results are
merged. Only Olostep is built. A new provider is one client file and one entry. Pages
we read ourselves are kept for 7 days (`web_pages`, `web_findings`, migration
`dd892127b560`); a provider's result lists are cached briefly and never stored.

## Flags and settings

| Where | Name | Default |
|---|---|---|
| agents | `RESEARCH_SESSIONS_ENABLED` | true |
| sourcing | `WEB_SEARCH_PROVIDERS`, `WEB_SEARCH_DAILY_CAP`, `PEOPLE_SEARCH_ENABLED`, `OPPORTUNITY_INDEX_ENABLED` | see `.env.example` |
| api | `INROAD_AGENTS_ENABLED`, `INROAD_JOB_SEEKER_READINESS_ENABLED`, `INROAD_JOB_SEEKER_EVIDENCE_ENABLED`, `INROAD_JOB_SEEKER_EVIDENCE_TIMEOUT_SECONDS` | see `.env.example` |

Deployments must set the four job seeker and index flags that are in each
`.env.example`; they are not set by this work.

Sourcing must also list `inroad-agents` in `RESEARCH_COLLECT_CALLERS` and trust its
public key in `SERVICE_AUTH_TRUSTED_ISSUERS`, or agents gets 403 on the web routes and
sessions work from our own data only.

## Merge order

sourcing, agents, api, web, docs. Agents before api, because an old agents service
would plan a generic company search for a meet people run the new api hands it.
Agents' writer needs the api's `brief` and `submit` routes; until api ships, Ask falls
back to the api's own writer and the daily review skips follow-ups.

## Not built yet

- Providers beyond Olostep (Serper, Exa, Firecrawl, LangSearch). Google's own search API
  is closed to new customers and shuts down 1 January 2027.
- Introductions between users (meet people is cold outreach).
- The funding `domain` filter is in sourcing but no agent uses it yet.
- Chips' own filters as a session angle, and `match_scoring` for roles found on the web.
- Reading replies and booking meetings.
