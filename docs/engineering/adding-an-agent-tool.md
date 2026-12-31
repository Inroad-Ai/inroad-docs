# Adding an agent tool

This guide explains how to give `introlee-agents` a new capability. In this repo a "tool" can be one of three things, and a new capability usually touches more than one. A connector method fetches data from another IntroLee service. A sub-agent is a catalogue entry the planner can put in a plan. A Concierge tool is a function the Ask IntroLee chat model can call. This page shows the real files for each, the order to build them in, and how to test them. It is written against the code as it is today.

## How the pieces fit

```text
planner or playbook ---> plan (missions over the fixed catalogue) ---> executor ---> sub-agent.run(ctx, brief, inputs)
                                                                                         |
Ask IntroLee chat model ---> Concierge tool (StructuredTool) ----------------------------> connector method ---> signed call
                                                                                         to introlee-api, sourcing or intelligence
```

| Piece | Location | Who uses it |
| --- | --- | --- |
| Connector client and methods | `app/connectors/<service>/client.py`, `tools.py` | Sub-agents and Concierge tools |
| Sub-agent | `app/agents/<name>/agent.py`, registered in `app/catalog/registry.py` | The planner, playbooks and the executor |
| Plan validator | `app/catalog/plan.py` | The one gate every model-written plan passes |
| Concierge tools | `build_tools` in `app/agents/concierge/tools.py` | The Ask IntroLee chat model |
| Prompts | `app/prompts/*.md`, loaded by `app/prompts/loader.py` | Agents that call a model |

Design rules that apply to every tool (from the repo's `CLAUDE.md`):

- Every fact an agent shows carries a source id.
- Anything that sends, changes a goal, or records a fact about the user waits for the user's approval. In the Concierge that is an approval card backed by `app/conversations/approvals.py`. A tool never does these things directly.
- Long work runs in the worker, never inside a request.
- Secrets are `SecretStr` and never appear in logs, errors or events.
- Every user-data table has `user_id` and every query filters by it.
- Outbound calls are signed Ed25519 service tokens with the callee's audience and the call's scope.

## Step 1: add a connector method

A connector is a signed client to one service plus the methods agents use. The base class is `ServiceClient` in `app/connectors/base.py`. It:

- signs a token for the callee's audience and the call's scope on every attempt;
- never follows redirects;
- refuses any path that is not a single-slash relative path (a path built from model output cannot redirect your signed token to another host);
- retries only on overload or gateway errors, and retries a non-idempotent call only on statuses that prove it was not processed (429, 503, and connect failures);
- raises `ConnectorUnavailable` with only the status, never the upstream body.

The pattern to copy is `app/connectors/sourcing/tools.py`:

```python
class Sourcing:
    def __init__(self, client: SourcingClient) -> None:
        self._client = client

    async def _get(self, path: str, params: dict[str, Any], scope: str = READ) -> Any:
        response = await self._client.request("GET", path, scope=scope, params=...)
        if response.status_code == 404:
            return None
        if response.status_code >= 400:
            raise ConnectorUnavailable(..., status=response.status_code)
        return response.json()
```

To add a method:

1. Add an async method on the existing class (`Sourcing` in `app/connectors/sourcing/tools.py`, or `InroadApi` in `app/connectors/inroad_api/tools.py`). Give it keyword-only arguments, a bounded `limit` default, and a typed return value.
2. Choose the scope. Sourcing uses `research:read` (`READ`) and `signals:read` (`SIGNALS`). The callee must accept that scope for this caller, so a new scope is a change in the callee repo first.
3. For a POST that the callee de-duplicates by request id, pass `idempotent=True` so it may retry on gateway errors.
4. For `InroadApi`, calls act for one user through a capability the API minted for the run. Keep every call user-scoped and never pass another user's id.
5. If you need a new service, add a package under `app/connectors/<name>/` with `client.py` (subclass `ServiceClient`, set `AUDIENCE`, a `from_settings()`), `tools.py` and `schemas.py`, then build it in `build_tools` in `app/core/deps.py` and add it to the `Tools` dataclass. Add the base URL to settings and `.env.example`.

If the endpoint you call does not exist yet, add it to the callee first, merge it, then add the connector method. See [Contributing workflow](contributing-workflow.md).

## Step 2: choose how the capability is exposed

| You want | Build |
| --- | --- |
| The planner to be able to use it in goal runs | A sub-agent (step 3) |
| The chat model to call it during a conversation | A Concierge tool (step 4) |
| Both | Both, sharing the same connector method |

## Step 3: add a sub-agent

A sub-agent is a name, a plain label, a typed brief and a run function. The type is `SubAgent` in `app/catalog/base.py`. The smallest real example is `app/agents/company_scout/agent.py`. Copy its shape.

```python
class Brief(BaseModel):
    query: str = Field(min_length=2, max_length=100)
    limit: int = Field(default=20, ge=1, le=40)

async def run(ctx: MissionContext, brief: Brief, inputs: list[dict[str, Any]]) -> MissionResult:
    found = await ctx.sourcing.search_companies(q=brief.query, limit=brief.limit)
    items = [company_item(c) for c in found]
    return MissionResult(items=items, summary=f"{len(items)} companies found", sources=len(items))

AGENT = SubAgent(
    name="company_scout",
    label="Searching our company data",
    description="Companies matching a description or industry. Brief: query, country, hiring, limit.",
    brief_model=Brief,
    run=run,
)
```

Steps:

1. Create `app/agents/<name>/` with `__init__.py` and `agent.py`. Add `schemas.py` or `tools.py` if the file grows. Keep each file to one job.
2. Define the `Brief` as a Pydantic model with hard bounds (`ge`, `le`, `min_length`, `max_length`, patterns). The validator uses it to reject a bad plan, so bounds here are your safety limits on model-written input. Coerce values models commonly get wrong, as `company_scout` does for an empty country.
3. Write `run`. It receives a read-only `MissionContext` (user id, goal, profile, saved domains, the `sourcing` and `api` connectors) and the results of upstream missions in `inputs`. Return a `MissionResult`:
   - `items`: dicts that each carry a `source` id such as `sourcing.companies:<domain>`. A result without a source is not allowed to be shown as a fact.
   - `summary`: one plain line for live progress.
   - `sources`: how many sources backed it.
   - `failed=True` when it could not do its job, instead of returning an empty list that looks like success.
4. If the agent calls a model, put the prompt in `app/prompts/<name>.md`, load it with `app/prompts/loader.py`, and choose the model through `app/llm/` (per-role model choice, with the user's own key when they set one). Never call a provider SDK directly. Validate the model's structured output with Pydantic before use.
5. Register it in `app/catalog/registry.py`: import `AGENT` and add it to the `CATALOG` dict tuple. The planner's prompt is built from `describe()`, which lists every catalogue entry that is not in `HANDOFF_ONLY`. Put an agent in `HANDOFF_ONLY` only if it must run solely in a handed-off pipeline run, never planned by the model.
6. Add plan rules in `app/catalog/plan.py` if your agent depends on others. Existing examples: a `fit_judge` must come after a scout and judge the terms the scout searched; `match_saver` may only follow `fit_judge`. A writer that changes the user's data must follow a judge and wait for approval.
7. If the default plan for a journey should use it, add it to `app/journeys/playbooks.py` and add a person to `evals/people.json` with the expected agents and terms.

## Step 4: add a Concierge tool

Concierge tools are plain async functions defined inside `build_tools(d: TurnDeps)` in `app/agents/concierge/tools.py`. They close over `TurnDeps` (user id, database session, Redis, the connectors, the emitter and the person's focused goal). The function list at the bottom of `build_tools` is wrapped with `StructuredTool.from_function`, so:

- The function name is the tool name.
- The docstring is the description the model reads. Write it for the model: what it does, when to use it, what each argument means.
- Type hints become the argument schema.

The read-only pattern is `search_companies`:

```python
async def search_companies(query: str, country: str | None = None, hiring_only: bool = False) -> str:
    """Search IntroLee's company data by name, industry, product or description. ..."""
    async with d.emitter.tool("search_companies", "Searching our company data", query) as progress:
        found, widened = await _widening(lambda f: d.tools.sourcing.search_companies(q=query, **f, limit=10), filters)
        progress.done(f"Found {len(found)} companies", sources=len(found))
    return _clip({"companies": found, "widened": widened})
```

Rules for a Concierge tool:

1. Wrap the work in `d.emitter.tool(name, label, detail)` so the person sees live progress. Call `progress.done(...)` with a count of sources.
2. Return a string, bounded by `_clip` (6000 characters by default), so one result cannot flood the model's context.
3. A read tool returns data. A tool that changes anything is a proposal: it calls `ask_approval(kind, payload, title, detail)`, which stores the proposal, emits an approval card and returns text telling the model to wait. The change happens only when the person approves the card, through the approvals module. See `propose_goal` and the message-sending tool as examples.
4. A tool acts on the focused goal by default. Do not let the model pick another user's data.
5. Add the function to the tuple at the bottom of `build_tools`.
6. Mention the tool and when to use it in `app/prompts/concierge.md` if the model needs guidance beyond the docstring.

## About `ToolSpec` and `ToolRegistry`

`app/connectors/base.py` defines `ToolSpec` (name, live label, access `read`, `write` or `approval`, cost unit, required connection) and `app/connectors/registry.py` defines `ToolRegistry`, a name-to-function map with per-agent allow-lists. Today they are exercised only by `tests/connectors/test_registry.py` and are not wired into the planner or the Concierge. Registering a tool there does not make it callable. Follow steps 3 and 4. If you wire the registry in, do it as its own reviewed change.

## Tests

Place tests next to the kind of code you wrote.

| Code | Test file | Pattern |
| --- | --- | --- |
| Connector method | `tests/connectors/test_<service>.py` | Build the client with `httpx.MockTransport` and a stub signer, then assert the path, query parameters, scope headers and parsed result. See `tests/connectors/test_inroad_api.py` |
| Retry or signing change | `tests/connectors/test_base.py` | |
| Sub-agent | `tests/agents/test_<name>.py` | Fake the connector with a small class that records calls, build a `MissionContext`, call `run` and assert items, summary and the exact calls. See `tests/agents/test_company_scout.py` |
| Plan rules | `tests/runtime/test_plans.py` | Valid and invalid plans through `validate_plan` |
| Default plan | `tests/evals/test_playbooks.py` | Add a person to `evals/people.json` |
| Concierge tool | `tests/runtime/test_concierge.py` | Build tools with fake deps, find the tool by name, call it, and assert the emitted events and that a proposal changes nothing until approved. See `test_propose_goal_emits_an_approval_card_and_changes_nothing` |

Always test the failure path: connector unavailable, a 404, a malformed body, an empty result. Tests use the `db_session` and `redis` fixtures from `tests/conftest.py` and never reach the network.

Run:

```bash
uv run ruff check . && uv run ruff format --check .
uv run mypy app tests
uv run pytest
```

## Evals

If the change affects what the planner or an agent produces, add or update an eval under `evals/`. `evals/run_planner.py` compares model-written plans with the default plan for the people in `evals/people.json`. `evals/live/scenarios.py` runs people through the whole stack with a real model. Both are run by hand. See [Testing](testing.md#evals).

## Review checklist

- The connector method has a bounded limit, a scope that the callee accepts, and a typed return.
- No direct provider SDK call. Model output is validated with Pydantic.
- Every item shown carries a source id.
- Anything that changes user data is a proposal that waits for approval.
- The brief model has hard bounds, and the plan validator rejects bad shapes.
- The tool is registered where it is used: `CATALOG` for a sub-agent, the tuple in `build_tools` for a Concierge tool.
- Prompts live in `app/prompts/`, not inline.
- Tests cover the happy path, the failure path and the approval path.
- No secrets in logs, events or errors.
- A schema change has a migration with a random revision id. See [Database migrations](database-migrations.md).

For the wider system, see the [architecture overview](../architecture/overview.md).
