# ADR 0013: Agents service: validated plans, dependency-ordered missions, and a critic

Status: Accepted

## Context

A user goal ("find companies to approach for X") needs several steps: scout,
research, check fit, save, draft. Fully free-form agent loops are hard to
bound, test, or explain. Agents also need to act on other services (the API,
sourcing, intelligence) without gaining more access than they should.

## Decision

`introlee-agents` runs goals as explicit, validated plans over a catalog of
missions.

- **Catalog.** Missions are registered in a catalog. A plan can only name missions that exist.
- **Planner.** One structured model call adjusts a default plan for the
  journey. The result is validated against the catalog
  (`validate_plan`). Any failure (no key, model error, invalid plan) falls
  back to the default plan, so a model outage never stops a goal.
- **Executor.** A plan is run in dependency waves. Missions in a wave run in
  parallel, each emits live start and end events, and each saves its result
  as an artifact that later missions read by id (`app/executor/runner.py`).
- **Critic.** Candidates are filtered by deterministic rules before they are
  kept: a candidate needs a source and a domain, and must not already be
  saved by the user (`app/critic/rules.py`). The critic does not call a model.
- **Connectors.** Calls to other services go through signed connectors. Each
  call is signed for the callee's audience and scope (ADR 0002), never follows
  a redirect, and retries only on overload or gateway errors. Calls that may
  already have been processed retry only when idempotent. Errors carry a
  status, never the upstream body.
- **Approvals.** Actions the conversational agent proposes (a new goal, a new
  priority order, a fact to remember) wait for the user's approval. A pending
  approval is stored with a TTL, checked against the owner, and taken with an
  atomic delete so it runs once.
- **Keys.** Model keys are resolved per agent role, with user keys where the
  user assigned them (ADR 0008).
- **Memory and events.** Memory, run events, and conversations are persisted
  in the service's own database, which no other service reads.
- Message drafting requested through the conversational agent is delegated to
  the API's writer and checker (ADR 0012), so message rules are enforced in
  one place. Moving the remaining agent-written messages onto it is not done
  yet.

## Consequences

- Positive: runs are inspectable. A plan, its waves, events, and artifacts
  explain what happened.
- Positive: model failures degrade to defaults rather than blocking.
- Positive: agents hold no more access than a service token scope allows.
- Negative: a catalog constrains what agents can do until new missions are
  written. Flexibility is traded for predictability.
- Negative: deterministic critic rules are blunt. They remove bad candidates
  but do not rank good ones.
- Negative: the executor adds orchestration code that a framework could have
  supplied.

## Alternatives considered

- **A free-form tool-calling loop.** Flexible, but harder to bound in time
  and cost, and harder to test.
- **An agent framework with built-in graphs.** Would reduce code but adds a
  dependency and abstractions that do not map onto service tokens, approvals,
  and event streams used here.
- **LLM critic for every candidate.** More nuanced, but slower, non-
  deterministic, and not needed for the source and duplicate checks.
