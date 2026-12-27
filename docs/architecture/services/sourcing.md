# inroad-sourcing

`inroad-sourcing` is the service that reads the public outside world for Inroad. It discovers companies, crawls their own websites, reads public job boards, collects dated company signals and public people listings, and turns all of it into structured, evidence-backed records. It holds no user data. It is called by other services, never by a browser.

- Stack: Python, FastAPI, SQLAlchemy 2.0 (async), PostgreSQL, Redis, arq workers.
- Database: its own tables, all in the `sourcing` schema.
- Processes: an HTTP API and a separate arq worker (`arq app.jobs.worker.WorkerSettings`). The API never starts the worker.

Related documents: [data model](../data-model.md), [service authentication](../service-auth.md), [LLM providers](../llm-providers.md), [data sources](../data-sources.md), [intelligence](intelligence.md), [API service](api.md), [system overview](../overview.md).

## Responsibilities

| Sourcing does | Sourcing does not do |
|---|---|
| Find companies that may be hiring | Hold user accounts, profiles, resumes or saved companies |
| Crawl a company's own website within strict limits | Rank companies for a person (that is `inroad-api` and `inroad-intelligence`) |
| Extract company facts with a verified quote for each | Send email or contact anyone |
| Read public ATS job boards and keep openings | Serve a browser. Every route needs a service token |
| Collect dated company signals from public sources | Infer hiring from the mere existence of a job board |
| Record people a company publicly names on its own pages | Guess email addresses |

Two rules shape the design:

1. **No user data.** Sourcing never stores a user id, name, resume or profile text. A request carries a company domain, a caller-chosen request id, or generic search terms (roles, skills, a place, a remote flag). Requests that contain email-, URL-, profile-link- or phone-shaped values are refused.
2. **Public facts only, with proof.** Every extracted fact keeps a short quote from the page it came from. Missing data is reported as missing, never as a negative fact.

## Layout

```text
app/
  api/          HTTP routes (thin)
  services/     orchestration of one run or one intake
  discovery/    website discovery, robots, sitemaps, register and feed parsers
    open_sources/   declarative specs for keyless open-data sources
  crawl/        controlled crawler, page planning, text cleaning
  extraction/   LLM extraction and evidence verification (see domain/)
  ats/          one adapter per applicant tracking system
  signals/      signal providers, classification, dates
  people/       first-party people extraction
  pipelines/    product pipelines: founder_customers, people_search, job_seeker, industry_explore
  net/          SafeFetcher and the other outbound HTTP clients
  llm/          model provider adapters
  db/           all SQL
  domain/       pure rules and types, no I/O
  jobs/         arq jobs and cron entry points
  models/       SQLAlchemy models
```

Dependencies point downward: routes call services, services call pure components and `db/`, and only `net/` makes outbound HTTP for site traffic.

## Public API

All routes are under `/v1` and, except health checks, require a service token with the scope shown. See [service authentication](../service-auth.md).

| Area | Routes | Scope |
|---|---|---|
| Company research | `POST /v1/company-research`, `GET /{id}`, `GET /{id}/results`, `GET /{id}/dossier`, `POST /{id}/retry` | `research:collect` to start, `research:read` to read |
| Company discovery | `POST /v1/company-discovery`, `GET /{id}` | `research:collect`, `research:read` |
| Company signals | `POST /v1/company-signals/runs`, `GET /runs/{id}`, `GET /v1/company-signals`, `GET /v1/company-signals/feed` | `signals:collect`, `signals:read` |
| Company people | `POST /v1/company-people/runs`, `GET /runs/{id}`, `GET /v1/company-people` | `people:collect`, `people:read` |
| Catalogue reads | `GET /v1/companies/search`, `/v1/jobs/search`, `/v1/companies/{domain}`, `/v1/domain-queries`, `/v1/register-discoveries/feed`, `/v1/visa-sponsors/domains` | `research:read` or `signals:read` |
| Funding | `GET /v1/funding-rounds`, `GET /v1/company-backers` | `signals:read` |
| Opportunity index | `POST /v1/opportunities/search`, `GET /v1/opportunities/coverage` | `research:read` |
| Founder pipeline | `POST /v1/customer-searches`, `POST /v1/product-reads` and their `GET` routes | research scopes |
| People-search pipeline | `POST /v1/people-searches`, `GET /{id}` | research scopes |
| Industry Explore | `POST /v1/industries/requests`; `GET /v1/industries`, `GET /{slug}`, `GET /{slug}/status` | `research:collect` to request, `signals:read` to read |
| Health | `GET /health`, `GET /ready` | none |

Runs belong to the verified calling service. Another service asking for the run gets a 404. If no trusted key is configured, every authenticated route answers 503 rather than running open.

## Run model

Research, discovery, signals and people collection all use the same durable run pattern.

```mermaid
stateDiagram-v2
    [*] --> pending: POST (idempotent per caller and request id)
    pending --> running: worker claims run (attempt + 1, lease)
    running --> running: lease expires, re-claimed (bounded attempts)
    running --> completed: fenced completion
    running --> failed: error, deadline or abandoned
    pending --> failed: dispatch lost
    failed --> pending: retry (retryable codes only)
    completed --> [*]
```

- **Idempotency.** A run is unique per calling service and request id. The same request returns the existing run.
- **Fencing.** Each claim increments an `attempt` counter. Every write a worker makes checks it. A worker that lost its lease writes nothing.
- **Leases use the database clock**, not the worker's clock.
- **Recovery crons** re-offer runs whose lease expired and fail runs that exhausted their attempts. They never create new work.
- **Reuse.** A caller passes `max_age_seconds`. A recent completed run for the same domain is returned instead of starting another, so many users asking about one company cost one run.

## Research pipeline

One research run takes a company domain and produces a dossier.

```mermaid
flowchart TB
    claim(["claim run"]) --> disc["Website discovery<br/>homepage, robots.txt, sitemaps,<br/>classify and prioritise URLs"]
    disc --> crawl["Controlled crawl<br/>official host only, robots checked on every hop,<br/>clean text, de-duplicate by hash"]
    crawl --> gaps{"Gap planner<br/>thin page or missing<br/>about, products, careers, team?"}
    gaps -- "gap and budget left" --> olo["Optional rendering or<br/>site-restricted search"]
    gaps -- "no gap" --> extract
    olo --> extract
    crawl --> board["Board links on home or careers pages"]
    board --> ingest["ATS ingestion<br/>(JOB_INGESTION_ENABLED)"]
    extract["LLM extraction<br/>each fact needs a quote,<br/>verified against the page"] --> done
    ingest --> done
    done(["one fenced transaction:<br/>documents, facts, evidence, summaries"])
```

| Stage | What happens |
|---|---|
| Website discovery | Fetches the homepage, `robots.txt` and sitemaps. Classifies URLs (about, products, careers, team, news, blog) and picks a bounded set. |
| Controlled crawl | Fetches the selected pages on the official host only, with page, depth, request and time limits. Stores cleaned text, not raw HTML. |
| Gap planner | Decides whether a category (about, products, careers, leadership) has too little content. If an optional rendering provider is enabled, it may render a thin page or run a search restricted to the company's site. Hits are re-fetched first-party. |
| ATS ingestion | If the company's pages link a supported job board, reads the board's public listing API and stores openings. |
| Extraction | Splits text into chunks and asks a model for structured facts. A fact is stored only if its quote is found verbatim (after whitespace and Unicode normalisation) in the chunk it came from. |
| Completion | One transaction writes documents, facts, evidence and summaries and marks the run completed. |

Every stage has a budget. Crawl pages and requests, rendering calls and model calls are all capped per run, and every request is counted before it is sent, retries included. Failures become generic partial-failure entries and per-category coverage, never invented facts.

### What evidence verification does and does not prove

Evidence verification proves that a quoted string is present in the source chunk. It does not prove the page asserts what the model claims. Defence against injected instructions in page text relies on layers: untrusted page text goes only in the user turn, the model has no tool access, and facts are bounded by schema. The service does not add a second model to check meaning.

## Dossier v2 and the evidence model

The dossier (`GET /v1/company-research/{id}/dossier`, schema version 2) is the structured result for one domain.

| Category | Facts it can hold |
|---|---|
| `overview` | name, description, industry, business model, headquarters, founded year, mission, values, size |
| `products` | products, target customers |
| `leadership` | leaders with titles |
| `engineering` | technologies, engineering practices |
| `hiring` | hiring status, hiring areas, workplace policy, benefits |
| `job_openings` | openings from a job board or from the careers page |

Each category carries a coverage status that describes what the research did, not what is true of the company:

| Status | Meaning |
|---|---|
| `not_researched` | No page for the category was found to read |
| `not_found` | Relevant pages were read and stated nothing |
| `found_verified` | Facts found and verified against quotes |
| `found_uncertain` | Facts found with conflicts or weak support |
| `collection_failed` | The category could not be collected |

Each category also has a freshness window after which a caller should ask for new research. Hiring and job openings go stale fastest, engineering slowest.

Stored evidence:

```mermaid
erDiagram
    research_runs ||--o{ source_documents : crawled
    research_runs ||--o{ structured_facts : extracted
    structured_facts ||--o{ evidence_excerpts : supported_by
    source_documents ||--o{ evidence_excerpts : quoted_from
```

- `structured_facts` holds typed values with the extractor name, extractor version, provider and model that produced them.
- Singleton fact types (for example company name) keep conflicting values side by side as a conflict group rather than merging them. Multi-valued types (for example technologies) keep distinct values.
- `evidence_excerpts` holds a bounded quote per fact and points at the document it came from.

## Job boards

Supported applicant tracking systems: Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Recruitee, Workday and iCIMS. Each adapter reads only the board's public listing interface and normalises postings (title, location, workplace type, employment type, department, apply URL, description).

- A board is tied to a company domain only with proof (a link from the company's own site, a verified match, or a recorded proof). A board existing is never treated as a hiring signal.
- Per-provider capability flags describe what is known about a listing (complete single response, trustworthy total, authoritative empty list). All default to false, so a scan that needs one is marked incomplete and an absent posting is never read as closed.
- Postings track when they were last seen. A retention job can clear the full description text of postings not seen for a configured number of days while keeping the row.
- A refresh job re-scans boards whose owner is proven so matching can answer from the stored index.

## Signals

A signal is a dated, evidence-backed company event. Types: `funding`, `acquisition`, `leadership_change`, `hiring_announcement`, `expansion`, `partnership`, `product_launch`, `layoff`.

| Provider | What it reads | State |
|---|---|---|
| `first_party` | The company's own news, press and blog pages and feeds | Standard |
| `hn_hiring` | Public Hacker News "Who is hiring?" threads and job stories, read for all companies at once | Standard |
| `gdelt` | A public news index | Experimental, off until validated |

Design rules:

- Classification is deterministic (rules), not model-driven.
- A signal keeps its source item, revisions, evidence excerpt, event date with precision, and status history. Currency is computed at read time.
- Collection respects robots rules with RFC 9309 semantics: an unreachable `robots.txt` is treated as disallow for signal collection.
- A feed route (`GET /v1/company-signals/feed`) returns active signals across companies in stable cursor order. `inroad-intelligence` reads it. See [intelligence](intelligence.md).
- Scoring and ranking are not done here. Sourcing reports facts and provenance only.

## People

People collection records people a company publicly presents on its own pages: a name, an affiliation (staff, board, advisor), the title as published, and any contact channel the page itself publishes (a company-domain email or a professional profile URL, stored as text and never fetched).

- Extraction is deterministic.
- Each observation keeps its source page, page revision, method, dates and a short excerpt.
- Retention is bounded. Deletion goes through hardened database functions, and the runtime role has no `DELETE` grant on these tables.
- Erasure and opt-out requests are recorded with a keyed one-way fingerprint (HMAC under a versioned keyring) so a removed person is not collected again.
- The routes fail closed: they need service authentication, an allow-list of callers, and their own feature flags.

A separate people-search pipeline (`/v1/people-searches`) finds public people for a "who to meet" brief using web search and team pages, with code-side gates for a real name, a quote that contains it, a current role, and de-duplication.

## Open data intakes

Company registers, grant and contract awards, job feeds and directories are read on a schedule and stored as leads in `sourcing.register_discoveries` with a unique `(source, external_id)`. A lead has a domain only when the source itself publishes the website. A separate processing job can resolve domains and start research for leads. The full list is in [data sources](../data-sources.md).

- Each source is a declarative `OpenSource` spec: one allowed host, the pages to request, a pure parser, optional quotas and a minimum gap between requests.
- Quotas are counted in `sourcing.api_quota_usage` with an atomic upsert before each request, so parallel workers cannot exceed a source's allowance.
- Every intake is off by default and re-checks its flag on every run.

## Opportunity index

`sourcing.opportunity_evidence` holds one row per piece of public evidence that a company may be hiring. Rows belong only to domains with proven ownership and have a tier:

| Tier | Evidence |
|---|---|
| `open_role` | An opening read from the company's own board |
| `likely_hiring` | An active `hiring_announcement` signal |
| `early_signal` | An active `funding` signal |

A cron job projects postings and signals into the table in resumable batches and expires stale rows. `POST /v1/opportunities/search` answers from the table only and carries roles, keywords, places and flags, never user identifiers. It is off unless `OPPORTUNITY_INDEX_ENABLED` is set.

## Founder and people-search pipelines

Two product pipelines live beside the research code. Each has its own folder, steps, limits and README under `app/pipelines/`.

- **Founder customers:** given a product brief, plans search terms, finds competitors and who funded them, then candidate customers (companies, local places, communities), reads their sites, and keeps those that fit. Local places come from an open map dataset read with DuckDB. Investors come from one funding news search per top competitor (an investor is kept only when the result names it word for word, under its full name as the news writes it; banks in a loan or credit facility are lenders and are dropped; one person investing is marked `kind: "angel"`) and from the investor portfolio lists this service already collects. The brief may carry `already_found` (websites and names the founder already has from earlier searches); the one-list step removes those, so a new search spends its places on new customers.
- **People search:** described above.

Both are off by default and refuse requests that carry personal identifiers.

### Customer search status and early results

While a customer search has status `running`, `GET /v1/customer-searches/{search_id}` returns in `customers` what the search has so far. A finished search returns the final list, and the stored result never holds an unchecked row. The list of a running search has two kinds of row.

| Row | `checking` | Meaning |
|---|---|---|
| Early list | `true` | Found by a source, not yet researched or decided. Built only from what the source gave (name, website if known, kind, which search found it), with no model call and no extra request |
| Decided | `false` | Researched and kept |

- Company sources, places and groups add rows as they answer, up to `early_list_size`. One source takes at most half.
- Places and companies of a trade show as each city is read, and saved data runs its need phrase and job title searches, without waiting for competitor names. A row that turns out to be a competitor leaves the list.
- Web search results, competitors' customer pages and job boards do not appear early.
- After the shortlist step only shortlisted rows stay, filled up from the shortlist.
- When research decides, decided customers come first and rejected ones leave the list.
- Research reads all sites and companies together, best ranked first. The first wave (`first_wave`) is decided as soon as it is read. After `first_wave_read_seconds` the best ranked customers already read take the places of slow ones, with at least `first_wave_min` in the wave. A slow read is not dropped: it is decided with the rest. The model call for the rest does not wait for the first one.

The limits are in `app/pipelines/founder_customers/core/policy.py`. They are code, not environment variables.

| Limit | Value | Meaning |
|---|---|---|
| `early_list_size` | 10 | Unchecked rows shown while sources search. 0 turns the early list off |
| `first_wave` | 8 | Best ranked customers decided first. 0 turns the first wave off |
| `first_wave_read_seconds` | 8 | How long the first wave waits for slow reads |
| `first_wave_min` | 3 | Fewest customers in a first wave |

`timings` in the result includes `first_live` (with `first_live_seconds`, from search start to the first customer shown), `first_wave_read` and `first_wave` (from research start). The pipeline's own README has the full step list.

A third pipeline, Industry Explore, builds one shared package per industry each day. See [Industry Explore](../industry-explore.md).

## Network safety and politeness

- **One fetcher.** `SafeFetcher` is the only HTTP client for site traffic. It checks DNS and IP ranges on every hop (SSRF protection), pins allowed hosts, caps response size while streaming, and counts every attempt against the run's budget.
- **Host containment.** Crawls stay on the company's official host. Redirects to other hosts are not followed.
- **Robots.** The crawler honours `robots.txt` for its own user-agent token and re-checks on redirects to another host. The user-agent identifies the crawler and points to an information page that tells site owners how to block it. See the [crawler policy](../../policies/crawler.md) in the docs repo.
- **Bounded volume.** A run reads a small, fixed number of pages with limited concurrency and strict timeouts.
- **No logins, forms or scripts.** The crawler only fetches public pages and public listing APIs.
- **Rendering provider.** Pages that need a browser can be rendered by an external service, but only pages the site's robots rules allow are sent.
- **Quotas per caller.** Each calling service has request quotas, kept in Redis. If Redis is unavailable the call is refused.

## Feature flags

All collection features are off by default. A queued job re-checks its flag and does nothing if it was turned off.

| Setting | Purpose |
|---|---|
| `JOB_INGESTION_ENABLED` | Read ATS job boards during research |
| `OLOSTEP_COLLECTION_ENABLED` | Optional rendering and site-restricted search for gap filling |
| `COMPANY_DISCOVERY_ENABLED` | Company discovery for roles |
| `COMPANY_DISCOVERY_OPEN_WEB_ENABLED` | Add open-web search to discovery |
| `RUNTIME_SEARCH_ENABLED` | Also search the job index and register leads during discovery (on by default) |
| `CUSTOMER_SEARCH_ENABLED`, `CUSTOMER_SEARCH_PLACES_ENABLED` | Founder customer pipeline and its local places |
| `PEOPLE_SEARCH_ENABLED` | People-search pipeline |
| `INDUSTRY_EXPLORE_ENABLED` | Industry Explore requests, seeds and daily refreshes |
| `SIGNAL_COLLECTION_ENABLED` plus `SIGNAL_PROVIDER_FIRST_PARTY_ENABLED`, `SIGNAL_PROVIDER_GDELT_ENABLED` | Signal collection (global flag and provider flag both required) |
| `HN_INTAKE_ENABLED`, `HN_JOB_INTAKE_ENABLED` | Hacker News hiring threads and job stories |
| `FUNDING_INDEX_ENABLED`, `PORTFOLIO_INTAKE_ENABLED` | Merge funding signals into rounds; read investor portfolio pages |
| `JOB_INDEX_REFRESH_ENABLED`, `ATS_REFRESH_ENABLED` | Re-scan proven boards; probe register-lead domains for boards |
| `JOB_DESCRIPTION_RETENTION_ENABLED` | Clear stale posting descriptions |
| `OPPORTUNITY_INDEX_ENABLED` | Opportunity index projection and routes |
| `UK_SPONSOR_REGISTER_ENABLED` | Daily "licensed to sponsor" register |
| `REGISTER_PROCESSING_ENABLED` | Turn register leads into domains and start research |
| `PEOPLE_COLLECTION_ENABLED`, `PEOPLE_PROVIDER_FIRST_PARTY_ENABLED`, `PEOPLE_READ_ENABLED` | People collection and reads. Needs `PEOPLE_SUPPRESSION_KEYS`; the process refuses to start without it |
| `<SOURCE>_INTAKE_ENABLED` | One flag per open-data or register intake (see [data sources](../data-sources.md)) |

Other configuration, by name only:

- Auth: `SERVICE_AUTH_TRUSTED_ISSUERS`, `RESEARCH_COLLECT_CALLERS`, `RESEARCH_READ_CALLERS`, `SIGNAL_COLLECT_CALLERS`, `SIGNAL_READ_CALLERS`, `PEOPLE_COLLECT_CALLERS`, `PEOPLE_READ_CALLERS`.
- Infrastructure: `DATABASE_URL`, `REDIS_URL`, `ARQ_QUEUE_NAME` (its own queue; arq's shared default is refused).
- Models: `LLM_PROVIDER`, `LLM_FALLBACK_PROVIDER`, per-provider key and model variables. See [LLM providers](../llm-providers.md).
- Providers: `OLOSTEP_API_KEY` and related limits.

See [configuration](../configuration.md) for the full reference.

## Jobs

| Job | Kind | Purpose |
|---|---|---|
| `research_company` | on demand | One research run |
| `discover_companies` | on demand | One discovery run |
| `collect_company_signals`, `collect_company_people` | on demand | Signal and people runs |
| `find_customers`, `read_product`, `find_people` | on demand | Founder and people-search pipelines |
| `seed_industry`, `refresh_industry` | on demand | Industry Explore seed and refresh |
| `start_industry_refreshes`, `recover_industry_refreshes` | cron | Daily Explore start at 03:15 UTC, and its recovery sweep |
| `recover_*` | cron | Re-offer expired runs and fail lost ones for each run type |
| HN hiring and job-story intakes | cron | Public Hacker News data, one run at a time |
| Funding index, portfolio intake | cron | Merge funding signals, read investor pages |
| Job index refresh, description retention | cron | Keep the postings index current and bounded |
| Opportunity projection | cron | Project evidence into `opportunity_evidence` |
| Register, grant and job-feed intakes | cron | One cron per source, each behind its own flag |
| Lead enrichment | cron | Add facts to stored leads |

Cron jobs use fixed job ids so only one instance runs at a time. See [async jobs](../async-jobs.md) for how workers fit together.

## Schema

All tables live in the `sourcing` schema and no table has a foreign key to another service. Foreign keys exist only between sourcing tables. The schema is managed with Alembic; the version table is also in `sourcing`. See [data model](../data-model.md) for the diagram.

| Group | Tables |
|---|---|
| Research | `research_runs`, `source_documents`, `structured_facts`, `evidence_excerpts` |
| Discovery and leads | `company_discovery_runs`, `register_discoveries`, `uk_licensed_sponsors`, `hn_hiring_threads`, `bluesky_intake_state`, `api_quota_usage` |
| Job boards | `job_boards`, `domain_job_boards`, `job_board_scans`, `job_postings`, `ats_boards` |
| Signals | `signal_runs`, `signal_provider_attempts`, `signal_sources`, `signal_source_items`, `signal_source_revisions`, `signal_source_absences`, `signal_evidence`, `signal_mentions`, `signal_identity_resolutions`, `company_signals`, `signal_status_events`, `signal_collection_states` |
| Funding | `funding_rounds`, `funding_round_sources`, `funding_index_progress`, `portfolio_entries`, `investor_reads` |
| People | `people_runs`, `people_pages`, `people_page_revisions`, `people_page_observations`, `persons`, `person_affiliations`, `person_roles`, `contact_channels`, `people_evidence`, `people_provider_attempts`, `people_collection_states`, `person_listing_absences`, `people_suppressions`, `people_erasure_requests` |
| Opportunity index | `opportunity_evidence`, `opportunity_index_progress` |
| Pipelines | `customer_searches`, `product_reads`, `people_searches`, `places`, `place_areas` |
| Industry Explore | `industry_definitions`, `industry_aliases`, `industry_refreshes`, `industry_companies_raw`, `industry_labels`, `industry_news_hits` |

## Testing

- Tests run against a disposable database and Redis database.
- Test configuration blanks every provider key and refuses non-loopback connections, so a missing mock fails instead of calling a provider.
- `scripts/probe_open_sources.py` checks a source against the real site and stores nothing.
- `scripts/run_one_research_job.py` runs one controlled research job with hard provider budgets in an isolated database and queue.
