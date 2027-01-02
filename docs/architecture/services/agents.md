# introlee-agents

`introlee-agents` is Introlee's agent system. One super agent writes a plan for a goal over a fixed catalogue of tested sub-agents, runs the plan, checks every result, and falls back to a default plan if anything goes wrong. The same service runs Ask Introlee, the chat assistant. It is called only by `introlee-api`, and it reaches user data only through the API's internal tool routes.

## What it is, and what it is not

- It is a planner plus a small set of single-purpose agents, a chat agent with approval cards, and long-running jobs (projects, tailoring, briefs, a daily review).
- It does not own user accounts and has no public routes. Every route requires a service token from an allow-listed caller.
- It does not make up facts. Every item an agent shows carries a source id, and the critic drops items with no source.
- It does not act without approval. Sending mail, changing a goal, and remembering a fact about the user all wait for the person to approve.

## Architecture

```mermaid
flowchart LR
    api["introlee-api"]
    subgraph agents["introlee-agents"]
        routes["HTTP routes<br/>plans, conversations, projects,<br/>reviews, tailor, briefs"]
        worker["Worker (arq)"]
        planner["Planner"]
        exec["Executor"]
        catalog["Catalogue of sub-agents"]
        critic["Critic"]
        concierge["Concierge (chat)"]
        mem[("agents schema<br/>Postgres")]
        redis[("Redis<br/>event streams, approvals")]
    end
    sourcing["introlee-sourcing"]
    tools["introlee-api /internal/v1"]
    llm["LLM provider"]

    api -->|"service token"| routes
    routes --> worker
    worker --> planner --> llm
    planner --> exec
    exec --> catalog
    catalog --> sourcing
    catalog --> tools
    exec --> critic
    concierge --> llm
    concierge --> tools
    concierge --> sourcing
    worker --> mem
    routes --> redis
    worker --> redis
```

### Planner and plans

The planner makes one structured model call that adjusts a default plan for the goal's journey. A plan is a list of missions. Each mission names one catalogue agent, a brief, and the missions it must wait for.

A validator is the single gate a model-written plan passes before anything runs. It refuses:

- unknown agents and malformed briefs, including limits above an agent's cap;
- unknown or forward dependencies and cycles;
- plans with more than a small fixed number of missions;
- a fit judge that is not placed after a scout, and a judge whose terms do not overlap the scouts' search;
- pipeline stages that only a hand-off from the API may use.

If the planner has no model key, the model errors, or the plan is invalid, the default plan for the journey runs unchanged. A model outage never stops a goal.

A `general` goal has no journey pipeline to adjust. There the model describes what the goal needs and code builds the plan from the same catalogue (`app/planner/journey.py`). `app/journeys/limits.py` lists what Introlee does not do. See [agentic-journeys.md](../agentic-journeys.md#journeys-decided-at-runtime).

Default plans ("playbooks") live in `app/journeys/playbooks.py`. A new journey is a new function there.

### Sub-agents

The catalogue is fixed in `app/catalog/registry.py`. The planner may only choose from it.

| Agent | Purpose |
|---|---|
| `role_scout` | Open postings that match target role titles |
| `company_scout` | Companies matching a description or industry, optionally hiring |
| `customer_scout` | Companies that could buy a product, one search per customer type |
| `fit_judge` | Rule-based fit score and reasons. Drops items with no source or already saved |
| `match_saver` | Saves the top fits as matches on the goal |

A second group of stages is available only for runs handed off from the API, which run in a fixed order and are never planned by the model: the founder pipeline (customer search, buyer picker, email finder, saver) and the job-search pair (search, saver).

Other agent packages serve specific features rather than plans: the Concierge (chat), message writer, resume tailor, industry mapper, market mapper and journey recommender.

### Executor and critic

The executor is a small async runner that works through missions in dependency waves. Each mission's result is stored as an artifact the next missions read by id. The critic applies two rules to every candidate: it must be grounded (a source and a domain) and new (not already saved by the person). Runs and missions are recorded in the `agents` schema, and recovery cron jobs re-offer plans whose lease has expired.

### Ask Introlee (the Concierge)

The Concierge is a LangGraph chat agent with a checkpointer. Its tools:

- **Look things up:** search companies, search jobs, get a company, search the web, read a page, research a company, read a goal's results.
- **Read the workspace** (`get_workspace`): what the person already has in a goal, with ids: saved companies and their stage and notes, people, a founder's found customers, Today, messages waiting in Review, scheduled emails, do not contact.
- **Read an attached file:** `read_file` (a part of the text, or the places a word appears) and `work_out` (totals, averages, counts or rows of a sheet, worked out in code).
- **Draw:** `show_table`, `show_chart`, `show_diagram`. Each sends one block with a title and a source, which the browser draws and the chat keeps.
- **Propose a change:** a goal, a goal update, goal order, search preferences, profile details, a remembered fact, a search or project to start, a message to send, and the workspace changes below.

A proposal does not change anything. It creates a pending approval record in Redis with an expiry. The browser shows an approval card, and the person's decision comes back through a resume call that carries the action out once. Approvals are bound to the user who owns them. The decision is also written to the conversation so later turns know it.

**Files.** `introlee-api` reads a file and sends its text or sheets with the message. They are kept in `conversation_files`, which is deleted with the conversation. A chat holds up to 20. The prompt lists their names, and the content comes only through the tools. A file is outside text, like a web page. See [ADR 0019](../../decisions/0019-files-and-visuals-in-ask-introlee.md).

**Our data first, then the web.** When a search of our own data finds nothing, or finds something only after dropping the country or the hiring filter, the tool's result tells the model to search the web in the same turn. The prompt does not allow an answer of "none" before that.

**Workspace changes** (`app/agents/concierge/workspace.py`):

| Tool | Changes | Goals |
|---|---|---|
| `propose_company_changes` | Stage, rating, a note, and done, snooze or put back on Today | Job search |
| `propose_people_changes` | Stage and outcome. Not now, for meet people only | All |
| `propose_leave_out_customers` | Leave found customers out, or put them back | Founder |
| `propose_do_not_contact` | Add or remove an address or a domain | All |
| `propose_cancel_emails` | Stop scheduled emails | All |
| `propose_send_draft` | Send one message that already waits in Review | All |
| `propose_save_companies` | Save companies to a goal | All but meet people |

The rules that hold them are code, not the prompt:

- An id is accepted only when it is in the workspace that `introlee-api` returned for this user and goal. The card names them from those stored records. What the person asked to add (a note, a role, an address to block) is shown on the card as it will be saved.
- A company is saved only under an address that was in this turn's web results or pages, in the person's own message, or in our data. An address the model only remembers is refused.
- When a name fits more than one record, the lookup says so and tells the model to ask which one. When a name matches nothing, it returns the whole goal with a note saying so.
- An approved change goes to `POST /internal/v1/users/{u}/goals/{g}/actions` in `introlee-api`, which runs the same service as the app's own button and refuses what that journey does not have.

The page the person has open is sent as an id with each message. `introlee-api` looks it up among that user's own records and passes its name on, so "move this" means that company or person.

Ask cannot delete an account or a goal, change a password, connect an app or a key, or change the sending mode. It says where to do that instead.

Answers stream as server-sent events: answer text, tool start and finish, result blocks, approval cards. The route tails a Redis stream, and the work itself runs in the worker, never inside the request.

## Tools and connectors

Each connector is a package with a typed client and, where needed, tool wrappers.

| Connector | Calls | Scope style |
|---|---|---|
| `inroad_api` | The API's `/internal/v1` routes: user context, LLM choice, goals, a goal's workspace and actions, drafts, research, outreach drafts, matches, run completion | `tools:read`, `tools:write`, `llm:keys` plus the user's capability |
| `sourcing` | Read-only catalogue endpoints for companies, jobs and funding rounds | Reuses sourcing's read scopes |
| `intelligence` | Client stub; no feature calls it today | |

Calls into the API carry a capability that the API minted for the user. It travels through the job queue as a masked value (its printed form hides the token), is used only for that user's calls, and is never written to the agents database. Details: [../service-auth.md](../service-auth.md).

## Model choice

Models are chosen per role, not globally. The roles are concierge, planner, writer and reader. For each role the service asks the API which provider and model the user selected. If the user connected their own key for that purpose, it is used for that call only. Otherwise the platform default is used. Platform defaults come from environment variables and can be overridden per role. Supported providers in this service are OpenAI, Gemini, Grok (xAI), Claude, Groq and ModelScope. When the platform's provider fails, the call moves to the next one that has a key: see [When the platform provider fails](../llm-providers.md#when-the-platform-provider-fails).

## How the API calls it

The API is the only caller. Each call is signed with a service token whose audience is `inroad-agents`. Routes are under `/v1`.

| Area | Routes | Used for |
|---|---|---|
| Plans | `/v1/plans` (start, events, steps by run) | Hand-off of a goal run, progress events |
| Conversations | `/v1/conversations` (list, messages, send, turn events, resume, delete) | Ask Introlee, relayed by the API as `/api/ask` |
| Files | `/v1/files/read-images` | Turns pictures attached in Ask into text, once |
| Projects | `/v1/projects` (preview, create, list, get, pause, resume, approve) | Longer multi-step requests |
| Reviews | `/v1/reviews` | The daily review: new matches and the day's drafts, which wait for approval |
| Tailor, founder brief, industries, journey recommendation | `/v1/tailor`, `/v1/founder-brief`, `/v1/industries`, `/v1/journey-recommendation` | Background jobs relayed from the matching `/api` routes |
| Intake | `/v1/intake/turn` | One turn of the onboarding conversation, relayed by the API as `/api/onboarding/intake/turn`. See [onboarding-intake.md](../onboarding-intake.md) |
| Users | `/v1/users/{id}` (delete) | Erase a user, including conversation checkpoints |
| Health | `/health` | Liveness |

When agents is disabled in the API (the default), goal runs use the journeys' fixed pipelines and Ask Introlee answers 503.

## Data

All tables are in the `agents` schema and managed by Alembic. Every table holding user data has a non-null `user_id`, and every query on it filters by `user_id`. Stored data includes plans and missions, conversations and their checkpoints, remembered facts the user approved, projects and events. See [../data-model.md](../data-model.md).

## Evaluation

`evals/` contains:

- `failures/`: fixed cases taken from failures people saw, run with the real model over frozen pages and a frozen workspace, so they spend no search credit. `uv run python -m evals.failures.run` runs the research, Ask and customer cases, and `--actions` runs the ones where Ask is told to do something. Each case runs three times by default, and the report gives the reason for every miss.
  The report ends with a total per journey.
- `journeys/`: invented people whose goals fit none of the four journeys. Each goal is planned for real, and some are run on frozen pages. `uv run python -m evals.journeys.run` checks that each gets the right people, companies and research, or the right refusal.
- `intake/`: invented people through the onboarding conversation, with goals that fit none of the four journeys among them.
- `run_planner.py` and `people.json`: a harness that runs the planner against a fixed set of sample people.
- `live/scenarios.py`: end-to-end scenarios that create users, a profile and a goal, then drive Ask Introlee turns and a goal run through the whole stack against a real model. Reports are written to `evals/reports/`.

`evals/EVALUATION.md` records what the live scenarios found. Two limits it names are worth knowing: planner output can vary between runs on the same input, so the validator and the default plan carry much of the reliability; and result quality depends on how much job and company data sourcing holds.

Unit and integration tests use `httpx.MockTransport` for outbound calls and never touch the public network. Test database and Redis names are set by `AGENTS_TEST_DB_NAME` and `AGENTS_TEST_REDIS_URL`.

## Configuration

Names only. See `.env.example`.

| Group | Variables |
|---|---|
| Core | `ENV`, `LOG_LEVEL`, `DATABASE_URL`, `REDIS_URL`, `ARQ_QUEUE_NAME` |
| Inbound auth | `SERVICE_AUTH_TRUSTED_ISSUERS`, `AGENTS_CALLERS` |
| Outbound auth | `SERVICE_TOKEN_ISSUER`, `SERVICE_TOKEN_KEY_ID`, `SERVICE_TOKEN_PRIVATE_KEY`, `SERVICE_TOKEN_LIFETIME_SECONDS` |
| Peers | `INROAD_API_BASE_URL`, `SOURCING_BASE_URL`, `INTELLIGENCE_BASE_URL`, `HTTP_TIMEOUT_SECONDS` |
| Platform model | `PLATFORM_LLM_PROVIDER`, `PLATFORM_LLM_MODEL`, `PLATFORM_LLM_FALLBACK`, `PLATFORM_MODEL_CONCIERGE`, `PLATFORM_MODEL_PLANNER`, `PLATFORM_MODEL_WRITER`, `PLATFORM_MODEL_READER`, `LLM_TIMEOUT_SECONDS` |
| Provider keys and models | `OPENAI_API_KEY`, `GEMINI_API_KEY`, `XAI_API_KEY`, `XAI_BASE_URL`, `CLAUDE_API_KEY`, `GROQ_API_KEY`, `MODELSCOPE_API_KEY`, `MODELSCOPE_BASE_URL`, and a `*_MODEL` variable for each provider |

Secrets are `SecretStr`. They are never logged, never in a `repr`, an error message or an event, and validation errors never echo input.

## Module layout

Each module has fixed file roles: `router.py` (HTTP only), `service.py` (logic), `repository.py` (the only SQL), `models.py`, `schemas.py`.

```
app/core/        settings, database, errors, logging, security
app/llm/         per-role model choice and construction
app/prompts/     one prompt file per agent, plus loader
app/agents/      one package per agent
app/catalog/     the fixed sub-agent list and the plan validator
app/journeys/    default plans per journey
app/connectors/  typed clients for peers
app/planner/ app/executor/ app/critic/ app/context/ app/memory/ app/runs/
app/conversations/ app/streaming/ app/events/ app/projects/ app/reviews/ app/users/ app/jobs/
```

Jobs, queues and crons are summarised in [../async-jobs.md](../async-jobs.md).
