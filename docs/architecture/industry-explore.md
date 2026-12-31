# Industry Explore

This page explains how Explore works from end to end: how industries are defined, how `introlee-sourcing` builds one shared package per industry each day, how `introlee-api` copies it and serves it, and how `introlee-web` shows it. It is for engineers who work on any of the three parts. The code is in `introlee-sourcing/app/pipelines/industry_explore/`, `introlee-api/app/pipelines/industry_explore/` with `introlee-api/app/journeys/explore/`, and `introlee-web/components/composed/journeys/explore/`.

Industry data is public company data and is the same for every person. Sourcing stores no user data for it. Saved items, follows and search history live in `introlee-api`.

The feature was added in IntroLee-Ai/introlee-sourcing#108, IntroLee-Ai/introlee-api#196 and IntroLee-Ai/introlee-web#183.

## Flow

```mermaid
flowchart LR
    W[introlee-web] -->|POST /api/explore/industries| A[introlee-api]
    A -->|POST /v1/industries/requests| S[introlee-sourcing]
    S -->|new industry| D[(industry_definitions)]
    S --> Seed[seed_industry job]
    Seed -->|web pool and Wikidata| L[(leads)]
    Cron[daily cron 03:15 UTC] --> R[refresh_industry job]
    Seed --> R
    R -->|collect, sort, count, moving, people, problems, primer, publish| P[(industry_refreshes)]
    Copy[copy_industries cron] -->|GET /v1/industries| S
    Copy --> T[(api industry tables)]
    W -->|GET /api/explore/...| A
    A --> T
```

## Industries

Industries are rows in `sourcing.industry_definitions`. No industry is named in code and no migration inserts one. A row has a slug, name, blurb, sub-industries, hint words, the words it was asked as, and optional communities, courses and a place (`location`). The `core` flag marks industries sorted together in one shared label scope. An industry a person asked for is not core and is sorted on its own.

A person can type any industry, with an optional country or region. Sourcing's `POST /v1/industries/requests` resolves the words in this order:

1. The same words as an industry it has. No model call.
2. Words the model matched to an industry before (`industry_aliases`).
3. Words someone asked before.
4. Otherwise the model, told which known industries share a word. A match is saved as an alias. A new definition is stored, and its seed is queued.

The model is asked only when a new industry could still be made. `introlee-api` sends `allow_new` as false once the person has started 3 new industries (`MAX_NEW_PER_USER`). Asking for one that exists never counts. Sourcing allows 20 new industries per UTC day across everyone (`MAX_NEW_PER_DAY`). It checks the count before the model call and again under a database lock when it writes the row. A place must be a short plain place name. It is passed to the model as data, never in its instructions. An industry in a place is its own build.

The answer has a status: `existing`, `created`, `not_found` (no room for a new one), `daily_limit`, `not_an_industry` or `unavailable`. Nothing is stored or queued while `INDUSTRY_EXPLORE_ENABLED` is off.

## The seed

`jobs/seed_industry.py` runs once for a new industry, then starts its first refresh. It uses no model.

- Web searches for the industry and each sub-industry (up to 6, `seed_max_searches`), plus three news searches for funding, launches and hiring. They go through the shared web pool in `app/net/web_access.py`, so `OLOSTEP_COLLECTION_ENABLED`, each provider's daily cap and breaker, and one call budget for the seed all apply.
- One Wikidata query by industry field, through the QLever endpoint, for up to 500 companies (`seed_wikidata_limit`).
- Found companies are stored as leads like any other source. Their sources, with the loaded company file, are in `EXPLORE_ONLY_SOURCES` in `app/domain/register_discovery.py`. Register processing, ATS probing and the visa sponsor match skip them.
- When the web pool was open, the seed sets `seeded_at` on the industry, also when it found nothing, so it is never run twice. With the pool off, `seeded_at` stays empty and a later seed may still search.
- The seed does nothing while `INDUSTRY_EXPLORE_ENABLED` is off.

## The daily refresh

A cron at 03:15 UTC creates one `industry_refreshes` row per open industry for the day and queues it. The jobs start 2 minutes apart, all within 90 minutes, so research for people is not queued behind them. Each job claims its row with a lease, runs under a 30 minute deadline, and writes its result only while it still holds the claim. A recovery cron every 10 minutes requeues stalled rows and fails lost ones. Every job re-checks `INDUSTRY_EXPLORE_ENABLED`.

| Step | What it does |
|---|---|
| Collect | Picks leads whose hints match the industry's hint words, joins repeats by website, and reads a home page once when a company has no line about itself. The home page read checks `robots.txt` first and stays on the company's host. A site is read again after 30 days |
| Sort | The model labels new or changed companies in byte-capped batches. Code accepts only a listed industry with a quote found in the company's text. A label is redone only when the text changes |
| Count | Companies, funding rounds in 12 months and hiring posts in 90 days, per sub-industry. A source that never ran gives `null` ("not known yet"), not 0 |
| Moving | Funding rounds and hiring posts for every company, and company news for a daily watch list of the 30 busiest plus 30 others in turns |
| People | Founders named on accelerator pages, investors whose portfolio lists companies here, and founders and leaders from company sites while people reads are on. Suppression and opt-outs apply. No contact channel is kept |
| Problems | Only new or changed companies go to the model, with the known problems listed. Every company gets one place. A problem with fewer than 3 companies goes to "Other problems" |
| Primer | A short guide with numbered sources, rewritten weekly or when the shared problems change. A sentence with no real source is dropped. A failed primer keeps the last good one |
| Publish | Builds the package and its totals and decides to publish or hold |

Each model step has its own call budget (`core/steps.py`), so one step cannot spend another's calls. Limits are in `core/policy.py`.

Publish rules (`steps/publish/rules.py`):

- A first version publishes once it has at least 5 sorted, quoted companies. With fewer it is held as `too_few_companies`.
- A later version is held when a total (companies, funding rounds, problems) falls below half of the last published one.
- A total that was below 10 never holds.
- A fall still there on the third refresh in a row publishes by itself.
- A held version can be published by hand with `scripts/approve_industry_refresh.py`.
- After each refresh, only the newest 5 published versions and the newest held one keep their package JSON. Older rows keep their totals.

## Copy into introlee-api

`introlee-api` serves Explore from its own copy, so a page never waits on sourcing and never mixes two versions.

- The `copy_industries` cron runs at 06:20, 12:20 and 18:20 UTC. It is off unless `INROAD_EXPLORE_COPY_ENABLED=true` and does nothing without a configured sourcing client.
- It reads `GET /v1/industries` and fetches only industries newer than its copy. Each industry is replaced in its own transaction. One that fails is logged and retried next run, and the others still copy.
- The write locks the industry row and never writes an older or equal version.
- When a person waits on a build and sourcing reports it published, the API queues a copy at once, at most once a minute.
- Sourcing must list `inroad-api` in `SIGNAL_READ_CALLERS` for reads and in `RESEARCH_COLLECT_CALLERS` for industry requests.

## API routes

All routes need a signed-in user. Code: `app/journeys/explore/routes.py` and `app/routers/saved.py`.

| Route | What it does |
|---|---|
| `GET /api/explore` | Copied industries with their counts. `limit` (default 100, max 200) and `offset` |
| `GET /api/explore/{industry}` | Sub-industry counts, problems, companies and whether the primer is ready. `companies_limit` (default 100, max 500) and `companies_offset` |
| `GET /api/explore/{industry}/problems/{problem}` | Approaches with their companies and the software fit |
| `GET /api/explore/{industry}/people` | Founders, leaders, investors and communities |
| `GET /api/explore/{industry}/moving` | Events from the last 30 days. `kind` (`funding`, `hiring`, `launches`) and `before` for older windows |
| `GET /api/explore/{industry}/primer` | Primer sections, sources and courses |
| `GET /api/explore/{industry}/related` | Industries that share companies, then words |
| `GET /api/explore/{industry}/state` | Whether an asked-for industry is ready, building or failed, with build progress |
| `GET /api/explore/feed` | News about followed people and saved items, then the newest news |
| `POST /api/explore/ask` | A question of up to 300 characters, matched by words to a page. Never stored |
| `POST /api/explore/industries` | Ask for any industry, with an optional place |
| `GET /api/explore/searches`, `DELETE /api/explore/searches/{id}` | The person's last 30 industry searches, and hiding one |
| `GET /api/saved`, `PUT` and `DELETE /api/saved/{kind}/{key}` | Saved and followed items. Only people and communities can be followed |

Rate limits are in `app/core/rate_limit_policies.py`:

| Policy | Limit |
|---|---|
| `EXPLORE_ASK_PER_USER` | 30 per hour |
| `EXPLORE_INDUSTRY_ASK_PER_USER` | 1800 per hour on `POST /api/explore/industries`. The web asks again every 4 seconds while a build runs |
| `EXPLORE_INDUSTRY_REQUEST_PER_USER` | 20 per hour on calls that reach sourcing |

A person can hold up to 500 saved and followed items together (`MAX_SAVED_PER_USER` in `app/services/saved_items.py`). Saving more answers 409 `saved_limit`. A failed build is asked for again at most twice per person, 30 minutes apart.

## Web screens

| Route | Screen |
|---|---|
| `/explore` | Search for an industry, then a place, the person's search history, and the industry grid |
| `/explore/map` | The industry map from `/api/industries`, served by `introlee-agents` |
| `/explore/[industry]`, `/explore/[industry]/[problem]` | Industry page and problem page |
| `/explore/[industry]/people`, `/primer`, `/moving` | People, primer and the news feed. `?kind=` opens a filter |
| `/explore/people`, `/explore/primer`, `/explore/moving` | The same for the active goal's industry, or the first industry |
| `/saved` | Saved and followed items |

Home for an Explore goal shows the goal, its build progress and the news feed. Onboarding's `IndustryPicker` lists the industries that exist as cards and has a box for any other. A typed one is built after setup.

Data behaviour, in `lib/data/`:

- A failed read shows what could not load and a Try again button, not an empty page. With no industry yet, the page says so and links to Explore.
- `ask-poll.ts` asks for a building industry every 4 seconds. A failed ask is tried again after a doubling wait, capped at 30 seconds. It gives up after 4 failures in a row, or at once when the session has ended.
- `saved-store.ts` keeps one copy of the saved list for every Save and Follow button. A change shows at once. A failed write is undone and the button says it failed.
- Links from scraped or provider data go through `safeHref` in `lib/safe-href.ts`, which allows only `http` and `https`.

## Settings

| Setting | Repo | Default | Effect |
|---|---|---|---|
| `INDUSTRY_EXPLORE_ENABLED` | `introlee-sourcing` | `false` | Industry requests, seeds and refreshes. Off: requests answer `unavailable` and jobs do nothing |
| `OLOSTEP_COLLECTION_ENABLED` | `introlee-sourcing` | `false` | Whether the seed can use the shared web pool |
| `INROAD_EXPLORE_COPY_ENABLED` | `introlee-api` | `false` | The copy cron |

## Jobs

| Job | Repo | Schedule | Purpose |
|---|---|---|---|
| `start_industry_refreshes` | sourcing | 03:15 UTC daily | One refresh row per open industry, started 2 minutes apart |
| `refresh_industry` | sourcing | queued | One industry's refresh. Single try, 30 minute deadline |
| `recover_industry_refreshes` | sourcing | every 10 minutes | Requeue stalled rows, fail lost and exhausted ones |
| `seed_industry` | sourcing | queued | One seed of a new industry, 10 minute limit |
| `copy_industries` | api | 06:20, 12:20, 18:20 UTC, and on demand | Copy newer published versions |

## Tables

| Repo | Tables |
|---|---|
| `introlee-sourcing` | `industry_definitions`, `industry_aliases`, `industry_refreshes`, `industry_companies_raw`, `industry_labels`, `industry_news_hits` |
| `introlee-api` | `industries`, `industry_companies`, `industry_problems`, `industry_events`, `explore_primers` (public copy, no user id); `explore_industry_requests`, `saved_items` (per user) |

In the copy, `industry_events` only grows. A problem a newer version drops stays with `active = false`, so a saved link still opens.
