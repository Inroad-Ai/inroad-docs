# Configuration and feature flags

Every service is configured through environment variables, read once at start-up into a typed settings object. Anything that adds outbound requests, spends paid provider quota, or sends mail is off by default and enabled per environment with a flag. This page explains the mechanics and lists the important flags. Names and purposes only: no secrets and no environment-specific values.

## How configuration works

| Rule | Detail |
|---|---|
| Typed settings | The Python services use pydantic-settings (`app/core/settings.py`). Values are validated at start-up: types, ranges and combinations. The web app reads two variables. |
| One place | Application code does not read `os.environ` directly. The API also has `core/config.py` for research pipeline limits and provider endpoints. |
| `.env` file | Each repo has a `.env.example` listing every variable with a comment. Copy it to `.env` for local work. The real `.env` is never committed. |
| Prefixes | In the API, newer variables use the `INROAD_` prefix. Sourcing, intelligence and agents use bare names. Names are case-insensitive in the environment. |
| Secrets | Secret values are held as `SecretStr` where the service uses it. They are excluded from logs, `repr`, error messages and validation errors. |
| Fail closed | Missing keys never open a door. With no trusted issuer keys, every authenticated route answers 503. Sourcing refuses to start with any people flag on unless `ENV` is set explicitly and a suppression keyring (`PEOPLE_SUPPRESSION_KEYS`) is configured. |
| Required in production | Outside development, services require `DATABASE_URL`. Sourcing, intelligence and agents also refuse arq's shared default queue name. |
| No flag bypasses auth | There is no setting, environment value or header that admits a request without a verified token. |
| Re-checked at run time | Sourcing jobs re-check their enable flag when they start, so turning a flag off stops new work even for runs already queued. |
| Environment label | `ENV` is `development`, `staging` or `production`. |

## Variables every Python service has

| Variable | Purpose |
|---|---|
| `ENV`, `LOG_LEVEL` | Environment label and log verbosity |
| `DATABASE_URL`, `REDIS_URL` | Postgres and Redis connections |
| `INROAD_ARQ_QUEUE_NAME` (API) or `ARQ_QUEUE_NAME` (others) | This service's own queue name |
| `SERVICE_AUTH_TRUSTED_ISSUERS` (sourcing, intelligence, agents) or `INROAD_AGENTS_TRUSTED_ISSUERS` (API) | Public keys of the services allowed to call this one |
| Caller allow-lists | Which named callers may use which scope. For example `RESEARCH_COLLECT_CALLERS`, `PEOPLE_READ_CALLERS`, `SIGNAL_READ_CALLERS` (sourcing), `INTELLIGENCE_CALLERS` (intelligence), `AGENTS_CALLERS` (agents), `INROAD_AGENTS_CALLERS` (API) |
| `SERVICE_TOKEN_ISSUER`, `SERVICE_TOKEN_KEY_ID`, `SERVICE_TOKEN_PRIVATE_KEY`, `SERVICE_TOKEN_LIFETIME_SECONDS` (API uses the `INROAD_` prefix) | This service's own signing identity for outbound calls |
| Peer base URLs | `INROAD_SOURCING_BASE_URL`, `INROAD_INTELLIGENCE_BASE_URL`, `INROAD_AGENTS_BASE_URL` in the API; `INROAD_API_BASE_URL`, `SOURCING_BASE_URL`, `INTELLIGENCE_BASE_URL` in agents; `SOURCING_BASE_URL` in intelligence |

A key pair for service tokens is generated with `scripts/generate_service_keypair.py` in each repo. The private key stays in the issuing service. The public entry goes into the callee's trusted issuers. See [service-auth.md](service-auth.md).

## Secrets that must be independent

In the API, `JWT_SECRET` (signs user access tokens) and `FERNET_KEY` (encrypts stored provider credentials) are generated separately. Neither is derived from the other, and the service-token key is a third, independent Ed25519 key. The web app needs `JWT_SECRET` server-side to verify access tokens locally, so it must match the API's value.

## Feature flags

### introlee-api

| Flag | Default | Purpose |
|---|---|---|
| `INROAD_RESEARCH_BACKEND` | `sourcing` | `sourcing` or `legacy`. Where company research runs. No automatic fallback between them |
| `INROAD_MATCH_DISCOVERY_BACKEND` | `sourcing` | Same choice for match discovery |
| `INROAD_RESEARCH_ORCHESTRATION` | `job` | `job` hands research to the worker (survives an API restart). `inline` keeps the old in-process task |
| `INROAD_AGENTS_ENABLED` | off | Hand goal runs to agents and enable Ask Introlee. Off: fixed pipelines run and Ask answers 503 |
| `INROAD_AGENTS_DAILY_REVIEW_ENABLED` | off | Daily hand-off of opted-in users to agents |
| `INROAD_JOB_SEEKER_READINESS_ENABLED` | off | Profile readiness check. Off: its routes answer 404 |
| `INROAD_JOB_SEEKER_EVIDENCE_ENABLED` | off | Matching also asks sourcing's opportunity index. Needs the index enabled in sourcing |
| `INROAD_MATCH_START_ON_PROFILE_SAVE` | on | Start the first scan on the server when a profile is first saved |
| `INROAD_MATCH_READY_EMAIL_ENABLED` | on | One email when the first scan is ready |
| `INROAD_ONBOARDING_LOOKUP_ENABLED` | on | Look up public facts for a verified signup address |
| `INROAD_ONBOARDING_PERSON_LOOKUP_ENABLED` | on | Also use Gravatar and GitHub for that lookup |
| `INROAD_PROFILE_NAME_SEARCH_ENABLED` | off | Search the web for the person's own name from their profile. Also needs `INROAD_TAVILY_API_KEY` |
| `INROAD_PROFILE_NAME_SEARCH_DAILY_CAP` | 15 | Name searches a day for all users together, 2 Tavily credits each |
| `INROAD_INTAKE_ENABLED` | off | The adaptive first screen. Off: onboarding shows its two fixed questions. See [onboarding-intake.md](onboarding-intake.md) |
| `INROAD_SEND_TRUST_GATE_ENABLED` | on | Refuse guessed and bounced addresses at send time |
| `INROAD_RATE_LIMIT_ENABLED` | on | Request limits on auth and paid routes |
| `INROAD_EXPLORE_COPY_ENABLED` | off | Copy the Explore industries sourcing publishes. See [industry-explore.md](industry-explore.md) |

User-level switches live in the database, not the environment: sending mode (manual or automatic), the nightly routine, and which LLM provider a user's drafts use. They are changed through `/api/settings`.

### introlee-sourcing

All default to off unless noted. Each gates outbound requests or writes.

| Flag | Gates |
|---|---|
| `COMPANY_DISCOVERY_ENABLED` | Open-web company discovery for matching |
| `CUSTOMER_SEARCH_ENABLED`, `CUSTOMER_SEARCH_PLACES_ENABLED` | Founder customer search, and local places data for it |
| `PEOPLE_SEARCH_ENABLED` | Meet-people search |
| `INDUSTRY_EXPLORE_ENABLED` | Industry Explore requests, seeds and daily refreshes. See [industry-explore.md](industry-explore.md) |
| `PEOPLE_COLLECTION_ENABLED`, `PEOPLE_PROVIDER_FIRST_PARTY_ENABLED`, `PEOPLE_READ_ENABLED` | Collecting and reading public people from company pages |
| `SIGNAL_COLLECTION_ENABLED`, `SIGNAL_PROVIDER_FIRST_PARTY_ENABLED`, `SIGNAL_PROVIDER_GDELT_ENABLED` | Company signal collection and which providers it may use |
| `OLOSTEP_COLLECTION_ENABLED` | Optional rendered fetches and site-restricted searches that fill gaps in first-party crawling |
| `JOB_INGESTION_ENABLED`, `JOB_INDEX_REFRESH_ENABLED`, `ATS_REFRESH_ENABLED` | ATS job ingestion and refresh |
| `OPPORTUNITY_INDEX_ENABLED` | Projection of the opportunity index that API matching can read |
| `HN_INTAKE_ENABLED`, `HN_JOB_INTAKE_ENABLED`, `FUNDING_INDEX_ENABLED`, `PORTFOLIO_INTAKE_ENABLED` | Hiring-post, funding and investor-portfolio intake |
| `*_INTAKE_ENABLED` for public registers and directories | One flag per data source, each doing nothing unless on |
| `RUNTIME_SEARCH_ENABLED` | Search over data already held (default on) |
| `LLM_PROVIDER`, `LLM_FALLBACK_PROVIDER` | Which model extracts facts, and an optional second provider used only while the first is rate-limited or down |

The full list is the boolean fields of `Settings` in `introlee-sourcing/app/core/settings.py`.

### introlee-intelligence

| Flag | Default | Purpose |
|---|---|---|
| `OPPORTUNITY_MATCHING_ENABLED` | off | The ingest-and-match cron does nothing unless true |

### introlee-agents

No feature flags. Whether agents is used at all is decided by the API's `INROAD_AGENTS_ENABLED`. Platform model choice is configuration (`PLATFORM_LLM_PROVIDER`, `PLATFORM_LLM_MODEL`, and optional per-role models). `PLATFORM_LLM_FALLBACK` (on by default) lets a failed call move to another provider that has a key. A user's own key, if connected, overrides it for that call.

Onboarding intake has its own key and model, `INTAKE_GEMINI_API_KEY` and `INTAKE_GEMINI_MODEL`. They are separate from the platform settings and never replaced by a user's key. Empty key: intake answers 503 and the web falls back to the fixed questions.

### introlee-web

`lib/features.ts` is a code-level switch for areas that should stay hidden until their backend exists. It is compiled in, not an environment variable. The journeys a person may choose are listed in the same file.

## Limits and caps

Numeric limits are settings, not hard-coded, so deployments can tune them. They fall into these groups:

| Group | Where | Examples of what is capped |
|---|---|---|
| Request limits | API | Auth attempts per IP and per email, paid actions per user, Explore questions and industry requests per user |
| Explore | API, sourcing | New industries per person and per day, saved items per person. See [industry-explore.md](industry-explore.md) |
| Sending safety | API | Sends per rolling day, ramp for new senders, minimum gap, bounce pause, follow-ups, contact window |
| Concurrency | API | Active goals and in-flight runs per user, match research concurrency |
| Provider budgets | API, sourcing | Monthly enrichment lookups per user, calls per run and per day to the search provider, circuit breaker on repeated failures |
| Service quotas | Sourcing | Runs per hour and status requests per minute, per caller and scope |
| Timeouts | All | Per-call and per-run deadlines. Job time limits are derived from these |

## Local development

The workspace script and each repo's README describe how to start Postgres, Redis and every service. Each service has its own database (sourcing uses its own schema), so local runs create one database per service in a single Postgres container. Keep `.env` files local and never commit them.
