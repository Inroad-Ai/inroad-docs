# Data model

Inroad stores data in PostgreSQL. Each service owns its own tables, and no table has a foreign key into another service's tables. This document lists what each service owns, shows the key relationships, explains how schema changes are made, and says where personal data lives.

Related documents: [system overview](overview.md), [sourcing](services/sourcing.md), [intelligence](services/intelligence.md), [API service](services/api.md), [agents service](services/agents.md), [service authentication](service-auth.md).

## Ownership

| Owner | Where its tables live | Holds |
|---|---|---|
| `inroad-api` | Default (`public`) schema of its database | Users, auth tokens, profiles, goals, saved companies, people and contacts, outreach, notifications, connections (encrypted credentials), pipeline run records |
| `inroad-sourcing` | `sourcing` schema | Public company data: research runs, crawled pages, facts and evidence, job boards and postings, signals, funding, people listings from company sites, register leads, opportunity index |
| `inroad-intelligence` | `intel` schema | Profile snapshots of opted-in users, opportunities copied from the signal feed, matches, feedback, ratings, feed cursor |
| `inroad-agents` | `agents` schema (plus LangGraph checkpoint tables managed by the checkpointer library) | Conversations, plans and missions, artifacts, memory facts, episodes, projects, goal events |
| `inroad-web` | none | Screens only. It never touches a database |

Locally, the services can share one PostgreSQL server with separate databases. In a shared cluster, the schema boundary is what separates them.

## The rule: no cross-service foreign keys

- A service reads and writes only its own tables.
- Data crosses a service boundary only through that service's HTTP API, authenticated with a [service token](service-auth.md).
- Identifiers from another service are stored as opaque values. Examples: a `user_id` in `intel.matches`, a `request_id` in `sourcing.research_runs`, a `goal_id` in `agents.plans`.
- Foreign keys exist only between tables of the same service. Deleting a user in the API therefore does not cascade into other services. The API calls each service's delete route explicitly (for example `DELETE /v1/profiles/{user_id}` on intelligence and `DELETE /v1/users/{user_id}` on agents), so a copy is removed even though no database constraint links it.
- Every query against a user-data table in `inroad-api` filters by `user_id`. There is no row-level security, so this filter is the authorization boundary.

```mermaid
flowchart LR
    subgraph api["inroad-api (public schema)"]
        a[("users, profiles, goals,<br/>companies, people,<br/>outreach, notifications")]
    end
    subgraph src["inroad-sourcing (sourcing schema)"]
        s[("research, evidence,<br/>boards, signals,<br/>people listings")]
    end
    subgraph intel["inroad-intelligence (intel schema)"]
        i[("profiles, opportunities,<br/>matches, ratings")]
    end
    subgraph ag["inroad-agents (agents schema)"]
        g[("plans, missions,<br/>memory, conversations")]
    end
    api -- "HTTP + service token" --> src
    api -- "HTTP + service token" --> intel
    api -- "HTTP + service token" --> ag
    intel -- "HTTP + service token" --> src
    ag -- "HTTP + service token" --> api
```

## inroad-api

Every table that holds user data has a non-nullable `user_id` that references `users.id`.

```mermaid
erDiagram
    users ||--|| profiles : has
    users ||--o{ refresh_tokens : owns
    users ||--o{ auth_tokens : owns
    users ||--|| user_settings : has
    users ||--o{ connections : owns
    users ||--o{ llm_assignments : owns
    users ||--o{ goals : owns
    goals ||--o{ companies : scopes
    goals ||--o{ people : scopes
    companies ||--o{ people : employs
    people ||--o{ outreach_drafts : receives
    people ||--o{ person_outcomes : records
    people ||--o| meetings : has
    people ||--o| founder_deals : decided
    people ||--o{ founder_sent_replies : answered
    goals ||--o| founder_writing : styles
    goals ||--o{ founder_reminders : has
    founder_products ||--o| founder_search_settings : repeats
    founder_products ||--o| founder_check_sets : judged_by
    founder_products ||--o{ founder_alerts : announces
    goals ||--o{ pipeline_runs : runs
    pipeline_runs ||--o{ pipeline_steps : logs
    companies ||--o{ research_runs : researched_by
    users ||--o{ notifications : receives
    users ||--o{ match_ratings : gives
```

| Group | Tables | Notes |
|---|---|---|
| Account | `users`, `refresh_tokens`, `auth_tokens`, `user_settings` | Passwords are bcrypt hashes. Refresh and email tokens are stored only as SHA-256 hashes |
| Profile | `profiles`, `onboarding_drafts` | Parsed resume and career history as structured JSON. Raw resume files and text are not stored |
| Goals | `goals`, `today_item_states` | A goal scopes companies, people and pipelines |
| Companies and people | `companies`, `people`, `person_outcomes`, `do_not_contact` | `companies` holds the per-user copy of research mapped from sourcing's dossier |
| Founder customers | `founder_products`, `founder_results`, `founder_contacts`, `founder_deals` | A founder's products, search results, customers written to and what each decided |
| Founder daily work | `founder_reminders`, `founder_notice_states`, `founder_writing`, `founder_search_settings`, `founder_alerts`, `founder_check_sets`, `founder_sent_replies` | Reminders, notification read state, email style, repeat searches and their notices, the founder's own checks and answers sent |
| Calls | `meetings` | One per person: time, preparation, notes, promises, next step, quote and things to remember. Meet people and founder both use it |
| Outreach | `outreach_drafts`, `outreach_edits`, `outreach_send_log`, `contact_ledger` | Drafts, send state and the guard that limits sending |
| Pipelines | `pipeline_runs`, `pipeline_steps`, `research_runs` | Every background run writes progress as it executes |
| Integrations | `connections`, `llm_assignments`, `enrichment_usage` | Provider credentials are encrypted. See [LLM providers](llm-providers.md) |
| Explore | `industries`, `industry_companies`, `industry_problems`, `industry_events`, `explore_primers`, `explore_industry_requests`, `saved_items` | The industry tables are a public copy with no `user_id`. Requests and saved items belong to a user. See [Industry Explore](industry-explore.md) |
| Notifications and sync | `notifications`, `opportunity_snapshots`, `sync_cursors`, `match_ratings`, `rating_syncs` | `opportunity_snapshots` and `sync_cursors` carry no foreign key to `users`, so a deleted account's copy in intelligence is still deleted |

`founder_deals` holds one row per person:

| Column | Holds |
|---|---|
| `id`, `created_at`, `updated_at` | Row id and times |
| `user_id`, `goal_id`, `person_id` | Owner, goal and customer. Each cascades on delete. `person_id` is unique |
| `result` | `won`, `not_yet` or `no` (a `CHECK` constraint) |
| `agreed` | What they agreed to, in the founder's words. Optional |
| `lost_reason` | Why they said no, as the founder picked or typed it. Only with `no`. Optional |
| `previous_stage`, `previous_company_stage` | Stages before the decision, to restore when `won` is undone. The company one is empty when there is no saved company |
| `decided_at` | When the decision was made |

The founder daily work tables. Every one carries `user_id`, and rows are removed with the user, goal, product or person they belong to.

| Table | Key columns | Holds |
|---|---|---|
| `founder_reminders` | `goal_id`, optional `person_id`, `customer_key`, `company` | `note`, `due_at`, `done_at` |
| `founder_notice_states` | Primary key `(user_id, goal_id)` | `read_at` and the `muted` groups. The notices themselves are not stored |
| `founder_writing` | Primary key `goal_id` | `rules`, `tone` (a `CHECK` constraint), `never_friday` |
| `founder_search_settings` | Primary key `product_id` | `frequency` (`off`, `daily`, `weekly`), `next_run_at`, `watching` |
| `founder_alerts` | Unique `run_id` | `product_id`, how many companies were `found` and the first five `names` |
| `founder_check_sets` | Primary key `product_id` | `checks` as JSON |
| `founder_sent_replies` | Unique `(person_id, body_hash)` | `subject`, `body`, Gmail thread and message ids, `sent_at`. The unique hash stops a double send |

Fit ratings and check answers are not stored. They are worked out when a search result is read.

## inroad-sourcing

Foreign keys exist only inside the `sourcing` schema. No table has a `user_id`.

```mermaid
erDiagram
    research_runs ||--o{ source_documents : crawled
    research_runs ||--o{ structured_facts : extracted
    structured_facts ||--o{ evidence_excerpts : supported_by
    source_documents ||--o{ evidence_excerpts : quoted_from
    research_runs ||--o{ job_board_scans : scanned
    job_boards ||--o{ job_board_scans : scanned
    job_boards ||--o{ job_postings : lists
    job_boards ||--o{ domain_job_boards : proven_for
    research_runs ||--o{ domain_job_boards : proof

    signal_runs ||--o{ signal_provider_attempts : tries
    signal_source_items ||--o{ signal_source_revisions : revised
    signal_source_items ||--o{ company_signals : yields
    company_signals ||--o{ signal_status_events : history

    people_runs ||--o{ people_page_observations : observed
    people_pages ||--o{ people_page_revisions : revised
    persons ||--o{ person_affiliations : affiliated
    person_affiliations ||--o{ person_roles : holds
    persons ||--o{ person_listing_absences : absent_from

    funding_rounds ||--o{ funding_round_sources : sourced_by
    portfolio_entries ||--o{ funding_round_sources : evidences
```

| Group | Tables |
|---|---|
| Research | `research_runs`, `source_documents`, `structured_facts`, `evidence_excerpts` |
| Job boards | `job_boards`, `domain_job_boards`, `job_board_scans`, `job_postings`, `ats_boards` |
| Signals | `signal_runs`, `signal_provider_attempts`, `signal_sources`, `signal_source_items`, `signal_source_revisions`, `signal_source_absences`, `signal_evidence`, `signal_mentions`, `signal_identity_resolutions`, `company_signals`, `signal_status_events`, `signal_collection_states` |
| Funding | `funding_rounds`, `funding_round_sources`, `funding_index_progress`, `portfolio_entries`, `investor_reads` |
| People | `people_runs`, `people_pages`, `people_page_revisions`, `people_page_observations`, `persons`, `person_affiliations`, `person_roles`, `contact_channels`, `people_evidence`, `people_provider_attempts`, `people_collection_states`, `person_listing_absences`, `people_suppressions`, `people_erasure_requests` |
| Leads and reference | `register_discoveries`, `uk_licensed_sponsors`, `hn_hiring_threads`, `bluesky_intake_state`, `company_discovery_runs`, `api_quota_usage` |
| Opportunity index | `opportunity_evidence`, `opportunity_index_progress` |
| Pipelines | `customer_searches`, `product_reads`, `people_searches`, `places`, `place_areas` |
| Industry Explore | `industry_definitions`, `industry_aliases`, `industry_refreshes`, `industry_companies_raw`, `industry_labels`, `industry_news_hits` |

Notes:

- A research run stores serialized summaries (crawl, extraction, jobs) as JSON. The documents, facts and postings themselves live in their own tables.
- `research_runs` is unique per `(caller_service, request_id)`. It records the calling service name and an opaque request id, not a user.
- `source_documents` stores cleaned, bounded text. Raw HTML is not stored.
- Fact rows keep the extractor, extractor version, provider and model that produced them.

## inroad-intelligence

See the diagram in [intelligence](services/intelligence.md#schema).

| Table | Purpose |
|---|---|
| `profiles` | Minimal snapshot per opted-in user, keyed by `user_id` |
| `opportunities` | Public signals copied from sourcing, keyed by signal id |
| `matches` | Unique per `(user_id, signal_id)`, with score, reasons, intent and evidence |
| `feedback` | Unique per `(match_id, action)` |
| `ratings` | Unique per `(user_id, rating_key)` |
| `feed_cursors` | Position in sourcing's signal feed |

## inroad-agents

```mermaid
erDiagram
    plans ||--o{ missions : contains
    plans ||--o{ artifacts : produces
```

| Table | Purpose |
|---|---|
| `plans`, `missions`, `artifacts` | A planned run, its steps for individual agents, and what they produced |
| `conversations` | A user's chat threads and the cards shown in them |
| `memory_facts`, `episodes` | What the system remembers about a user and what happened in past runs |
| `projects` | Multi-step user projects |
| `goal_events` | Events about a goal, such as intent changes |

All carry `user_id` with no foreign key to the API. Foreign keys exist only between `plans`, `missions` and `artifacts`. LangGraph checkpoint tables are created by the checkpointer library and are excluded from Alembic autogenerate. The service deletes a user's threads when the API calls its user delete route.

## Migrations

- Each service owns its Alembic setup (`alembic.ini`, `alembic/env.py`, `alembic/versions/`). Migrations are plain files committed to git.
- A schema change is always a migration. Tables are never created with `create_all` and never changed by hand.
- Sourcing, intelligence and agents set the Alembic version table to their own schema and use an `include_name` filter. Autogenerate can therefore see only the service's own schema and can never propose dropping another service's tables on a shared database. Each creates its schema if missing.
- User-data tables carry `user_id` from their first migration.
- Run records (`research_runs`, `pipeline_runs`, `pipeline_steps`) exist from the first migration that needs a background job.
- Constraints that express rules (status lists, purposes, uniqueness) are database `CHECK` and unique constraints, not only application checks.
- Run migrations with `alembic upgrade head` from the owning repo.

## Personal data map

| Data | Service | Where | Handling |
|---|---|---|---|
| Account email, password hash | api | `users` | Password stored as bcrypt hash |
| Name, phone, location, profile links | api | `profiles` | User-entered |
| Parsed resume and career history | api | `profiles` (structured JSON) | Resume file and raw text are discarded after parsing. Only the validated structure is saved |
| Contacts the user saves, with emails found through the user's own enrichment connections | api | `people` | Per user. Email carries status, confidence, provider and check time |
| Call preparation, notes and decisions about a contact | api | `meetings`, `founder_deals` | Per user. Removed with the account, goal or person |
| Outreach drafts and send log | api | `outreach_drafts`, `outreach_send_log` | Per user |
| Answers sent to customers, reminders and writing rules | api | `founder_sent_replies`, `founder_reminders`, `founder_writing` | Per user, free text written by the founder. Removed with the account, goal or person |
| Provider and mail credentials | api | `connections` | Encrypted before storage. Write-only through the API |
| Email and reset tokens, refresh tokens | api | `auth_tokens`, `refresh_tokens` | Stored as hashes only |
| Minimal profile snapshot (roles, skills, place, saved company domains, years, excluded countries) | intelligence | `profiles` | Only for users who opted in. Removed on opt-out or account deletion |
| Ratings of roles | intelligence | `ratings` | Facts about the rated role plus a verdict, per user |
| Conversations, plans, memory about the user | agents | `agents` schema | Per user. Removed on account deletion |
| Names and titles of people a company publicly lists, plus channels the page published | sourcing | `persons`, `contact_channels` and related tables | Public data with page evidence, bounded retention, suppression ledger and erasure requests. No user link |
| Erasure fingerprints | sourcing | `people_suppressions` | Keyed one-way hashes only, never the name |
| Company facts, postings, signals | sourcing | `sourcing` schema | Public data, no user link |

Sourcing holds no user data at all. A request to it carries a company domain, an opaque request id, or generic search terms.

## Redis

Redis is not a system of record. It holds arq queues (each service has its own queue name), research progress events that the browser stream replays, per-caller request quotas, provider caches, and rate-limit counters. Cron jobs use fixed job ids so only one runs at a time. See [async jobs](async-jobs.md).
