# introlee-intelligence

`introlee-intelligence` is the matching and recommendation service. It reads public company signals from `introlee-sourcing`, scores them against the profile snapshots of users who opted in, and keeps the resulting matches with the reasons behind each one. It also answers catalogue queries over stored opportunities and learns simple preferences from a user's ratings. Only `introlee-api` calls it.

- Stack: Python, FastAPI, SQLAlchemy 2.0 (async), PostgreSQL, Redis, arq worker.
- Database: its own tables in the `intel` schema, with its own Alembic migrations.
- Processes: an HTTP API and an arq worker with one cron job.

Related documents: [data model](../data-model.md), [service authentication](../service-auth.md), [sourcing](sourcing.md), [API service](api.md), [system overview](../overview.md).

## Responsibilities

| Intelligence does | Intelligence does not do |
|---|---|
| Pull sourcing's public signal feed and store opportunities | Crawl or read the outside world |
| Hold a minimal profile snapshot for each opted-in user | Hold resume text, work history, names or contact details |
| Score opportunities against snapshots and explain every match | Call `introlee-api` (there is no cycle) |
| Apply caps so alerts stay few | Send notifications (the API turns matches into notifications) |
| Run catalogue queries and rank results for a user | Use a language model. Scoring is deterministic |
| Learn countable preferences from ratings | Decide on its own what to show in the product |

## How it fits

```mermaid
flowchart LR
    S["introlee-sourcing<br/>GET /v1/company-signals/feed"] -->|"pull, cursor"| I["introlee-intelligence"]
    A["introlee-api"] -->|"PUT /v1/profiles/{user_id}"| I
    I -->|"GET /v1/matches?cursor="| A
    A -->|"POST /v1/feedback"| I
    A -->|"PUT /v1/ratings/{user_id}<br/>GET /v1/preferences/{user_id}"| I
    A -->|"POST /v1/query-results"| I
    I -->|"register and visa feeds (queries)"| S
```

Every exchange is either a pull with a cursor or a push of the caller's own data. There is no message bus. A service that was down catches up from its cursor. Intelligence calls only sourcing. Sourcing calls no one.

## Opportunity feed

An **opportunity** is a current, public, dated event about a company that makes it worth contacting now: a hiring statement, funding, a launch, an expansion. Opportunities are copied from sourcing's signal feed and keyed by the signal id.

The ingest-and-match cron job runs on a fixed interval with a fixed job id, so only one run happens at a time:

1. Read sourcing's signal feed from the stored cursor, minus a short lookback. Rows can commit out of order, so the lookback catches ones that landed behind the cursor. Ingest is idempotent by signal id, and a re-read updates the `is_current` flag.
2. Store new opportunities.
3. Score each new current opportunity against each opted-in profile.
4. Store matches that pass the thresholds and caps.

A new profile is also scored against opportunities that are still current within the hiring window, so turning alerts on is not silent.

The cron does nothing unless `OPPORTUNITY_MATCHING_ENABLED` is true.

## Matching

Scoring is a pure function. It is the one place a learned ranker could replace without touching anything else.

### Match kinds

| Kind | When it applies |
|---|---|
| `followed_company` | The opportunity's domain is one of the user's saved companies. Any signal type matches. |
| `hiring_fit` | A hiring signal that fits the user's target roles, skills, level and place |

### Scoring inputs (general terms)

- **Role fit.** How much of a target role's wording appears in the first line of the post. Words every role shares ("engineer", "developer") do not count on their own.
- **Skills.** How many of the user's skills the post mentions, counted up to a small cap.
- **Work mode.** Whether the post's remote, onsite, hybrid or relocation terms suit the user's preference.
- **Intent.** How strongly the company's recent signals say it is hiring. Hiring statements and funding raise it most, expansion and launches add smaller amounts, and each signal type fades with age. Evidence beyond a fixed age never counts. A recent layoff reduces it.
- **Fit rules.** A post must also pass checks that mirror the API's own fit rules: the role's family and stack, the level against years of experience, and whether the person can work where the role is. A role from another family, a stack none of the user's skills cover, a level far from the user's experience, or a region that excludes the user's country does not match.
- **Exclusions.** Countries and regions the user left out on their profile.

The weights and thresholds live in `app/matching/scoring.py` and `app/matching/constants.py`. A hiring match needs a minimum role fit and a minimum combined score. Every match stores short reasons, for example which role it matched and which skills it mentions, so a person can check why it appeared.

### Caps and suppression

- A small number of matches per user per day, best first.
- At most one match per user and company within a cooldown window.
- A company the user dismissed is never matched again for that user.

The goal is precision over recall, never a claim of a perfect match.

## Catalogue queries

`POST /v1/query-results` runs a catalogue query's filters for one user over stored opportunities and ranks the results for them, one result per company. It reads only. Nothing is fetched or stored except a best-effort cache of the profile snapshot supplied with the request.

- Filters are parsed into a query spec. Supported filters include signal kinds, industry words, role words, places and remote. Filters the data cannot answer are reported in `ignored_filters` and never silently dropped. The response also reports `applied_filters`.
- A database prefilter narrows candidates, then exact checks apply (whole words, countries and regions named in the text).
- Register and visa-sponsor domain lists are fetched from sourcing when a filter needs them. If sourcing is unavailable the route answers 503 with `source_unavailable`.
- Without a stored or supplied profile, results are ranked by recency and learned preferences only, and `personalized` is false.

## Ratings and learned preferences

A user can rate roles up or down with reasons. `introlee-api` replaces the user's ratings with `PUT /v1/ratings/{user_id}` and reads what they imply with `GET /v1/preferences/{user_id}`.

| Reason | What it teaches |
|---|---|
| `wrong_stack` | Avoid a skill |
| `wrong_role` | Avoid a role family |
| `wrong_location` | Avoid a country or workplace type |
| `too_senior`, `too_junior` | Shift the level |
| `not_this_company` | Avoid a company |

Learning is deterministic and countable. A pattern becomes a preference only when at least two ratings agree and none contradicts it (a skill the user also rated up is never avoided). Every preference states how many ratings it rests on, so the user can see why and reset it. Sending an empty list forgets everything learned. Ratings store facts about the rated role (domain, family, skills, country, workplace, level), not the user's profile.

## HTTP API

All routes except health need a service token. The user id in a path or body is trusted only from an authenticated `introlee-api`.

| Route | Scope | Purpose |
|---|---|---|
| `PUT /v1/profiles/{user_id}` | `profiles:write` | Opt in with a snapshot, or update it |
| `DELETE /v1/profiles/{user_id}` | `profiles:write` | Opt out or account deleted. Removes the snapshot, matches and feedback |
| `GET /v1/matches?cursor=&limit=` | `matches:read` | New matches across users, oldest first, with a next cursor |
| `POST /v1/feedback` | `feedback:write` | Record `seen`, `opened`, `researched` or `dismissed` for a match. Idempotent per match and action |
| `PUT /v1/ratings/{user_id}` | `ratings:write` | Replace a user's ratings |
| `GET /v1/preferences/{user_id}` | `preferences:read` | Learned preferences with evidence counts |
| `POST /v1/query-results` | `queries:read` | Run a catalogue query for one user |
| `GET /health` | none | Liveness |

### The profile snapshot

The snapshot is the only user data that crosses into this service. Fields:

| Field | Notes |
|---|---|
| `target_roles` | Bounded list |
| `skills` | Bounded list |
| `location` | Free text place |
| `work_preference` | One or more of `remote`, `hybrid`, `onsite`, `relocation` |
| `followed_domains` | Domains of the user's saved companies, bounded |
| `years_experience` | Worked out by the API. Null when unknown |
| `excluded_countries` | Country codes, regions already expanded |

No resume text, work history, contact details or name is sent. `PUT` means "opted in with this profile". `DELETE` means opted out or deleted.

### Match payload

Each match carries its id, `user_id`, `signal_id`, `domain`, `kind`, `signal_type`, `provider`, `title`, `url`, `excerpt`, `event_start`, `score`, `reasons`, `intent` and up to a few pieces of `evidence` (the company's other signals, newest first). The API stores its cursor and is idempotent by match id. See [API service](api.md) for how matches become notifications.

## Schema

All tables are in the `intel` schema.

```mermaid
erDiagram
    opportunities ||--o{ matches : "signal_id"
    matches ||--o{ feedback : "match_id"
    profiles {
        uuid user_id PK
        text[] target_roles
        text[] skills
        text location
        text[] work_preference
        text[] followed_domains
        float years_experience
        text[] excluded_countries
    }
    opportunities {
        uuid signal_id PK
        text domain
        text signal_type
        text provider
        text title
        text url
        bool is_current
    }
    matches {
        uuid id PK
        uuid user_id
        uuid signal_id FK
        text kind
        float score
        text[] reasons
        float intent
        jsonb evidence
    }
    feedback {
        uuid id PK
        uuid user_id
        uuid match_id FK
        text action
    }
    ratings {
        uuid id PK
        uuid user_id
        text rating_key
        text verdict
    }
    feed_cursors {
        text name PK
        timestamptz position_at
    }
```

- `profiles`, `matches`, `feedback` and `ratings` carry `user_id`. There is no foreign key from them to the API's `users` table. Deleting a user in the API calls `DELETE /v1/profiles/{user_id}`.
- `matches` is unique per `(user_id, signal_id)`. `feedback` is unique per `(match_id, action)`. `ratings` is unique per `(user_id, rating_key)`.
- `feed_cursors` stores where the sourcing feed was last read.
- Foreign keys exist only inside the `intel` schema.

## Configuration (names only)

| Setting | Purpose |
|---|---|
| `DATABASE_URL`, `REDIS_URL`, `ARQ_QUEUE_NAME` | Infrastructure. The service uses its own queue and refuses arq's shared default |
| `SERVICE_AUTH_TRUSTED_ISSUERS` | Public keys of services allowed to call it |
| `INTELLIGENCE_CALLERS` | Allow-list of calling service names |
| `SOURCING_BASE_URL`, `SOURCING_TIMEOUT_SECONDS` | Where to read signals |
| `SERVICE_TOKEN_ISSUER`, `SERVICE_TOKEN_KEY_ID`, `SERVICE_TOKEN_PRIVATE_KEY`, `SERVICE_TOKEN_LIFETIME_SECONDS` | Its own signing identity for calls to sourcing |
| `OPPORTUNITY_MATCHING_ENABLED` | Turn the ingest-and-match cron on |

See [service authentication](../service-auth.md) and [configuration](../configuration.md).

## Privacy properties

- Only opted-in users have a snapshot. Opting out or deleting an account removes the snapshot, matches and feedback.
- Snapshots are minimal by construction. The service has no endpoint that accepts resume or contact data.
- Scoring uses no model, so no user data is sent to a model provider from this service.
- Every user table is keyed by `user_id`, and the id is trusted only from an authenticated `introlee-api`.

## Testing

Tests run against a disposable database. Scoring, fit rules, intent and preference learning are pure functions with unit tests. Route tests use stubbed token providers and stubbed sourcing clients, so no test calls another service.
