# Architecture decision records

This folder holds Introlee's Architecture Decision Records (ADRs). Each one
captures a single technical decision: the situation that forced a choice, what
we chose, what follows from it, and what we looked at and did not choose.

The architecture documents describe how the system works today. ADRs explain
why it works that way, so a contributor can tell a deliberate constraint from
an accident before changing it.

## How ADRs work here

- One decision per file, named `NNNN-short-kebab-title.md`. Numbers are
  assigned in order and never reused.
- An ADR is short, roughly 40 to 120 lines. Link to code paths and other
  documents instead of copying them.
- Only decisions that are built are recorded. An idea that was never
  implemented is not an ADR.
- Accepted ADRs are not rewritten when the design moves on. Write a new ADR
  that supersedes the old one, then change the old one's status line to
  `Superseded by ADR NNNN` and leave the rest as it was. Typo and link fixes
  are fine.
- Propose a new ADR in a pull request that targets this repo's default branch (`main`), together with
  or just before the change it explains. Reviewers discuss the decision in
  that pull request. Status is `Proposed` until it merges, then `Accepted`.
- Statuses: Proposed, Accepted, Deprecated, Superseded by ADR NNNN.
- Alternatives are technical alternatives that were weighed. Keep the
  reasoning about the code, not about people or schedules.

## Index

| Number | Title | Summary |
|---|---|---|
| [0001](0001-separate-services-own-schemas.md) | Separate services, own schemas, no cross-service foreign keys | Web, API, sourcing, intelligence and agents each own their data. Public-data storage holds no user data. |
| [0002](0002-ed25519-service-tokens.md) | Short-lived Ed25519 service tokens | Services authenticate each other with scoped, asymmetric JWTs, separate from user auth. |
| [0003](0003-arq-redis-background-jobs.md) | arq and Redis for background jobs | Long work runs in separate worker processes on Redis queues, with explicit timeouts and no-retry sends. |
| [0004](0004-durable-runs-with-leases-and-fencing.md) | Durable runs with leases and fencing | Sourcing runs are Postgres rows claimed with a fencing token, so duplicates and stalled workers are safe. |
| [0005](0005-evidence-backed-facts.md) | Every extracted claim carries verified evidence | Quotes must appear verbatim in the source, and unknown is shown as unknown. |
| [0006](0006-public-sources-and-polite-crawling.md) | Public sources only, polite crawling | One identified, robots-respecting, SSRF-contained fetch path. |
| [0007](0007-minimal-data-across-service-boundary.md) | Minimum data across service boundaries | Callers send little and callees refuse identifying text. |
| [0008](0008-bring-your-own-llm-keys.md) | Bring-your-own LLM and enrichment keys | Per-user keys for a fixed set of purposes, encrypted at rest. |
| [0009](0009-staging-default-branch-flow.md) | Staging as the default branch | Work lands on `staging`, and `main` is production updated by release pull request. |
| [0010](0010-typed-api-client-from-openapi.md) | Typed web client from OpenAPI | The web reaches the backend only through a generated typed client. |
| [0011](0011-opportunity-feed-in-intelligence-service.md) | Opportunity feed in a separate service | Cursor-pulled public signals are matched to opted-in users with explained, rule-based scoring. |
| [0012](0012-outreach-safety-model.md) | Outreach safety model | Grounded drafts, user-controlled sending modes, and a deterministic send guard. |
| [0013](0013-agents-service-plan-execute-critique.md) | Agents: validated plans, waves, critic | Plans are validated against a catalog, executed in dependency waves, and filtered by rules. |
| [0014](0014-ats-board-ingestion-with-completeness.md) | ATS board ingestion with completeness | Provider adapters plus a conservative verdict on whether a scan can prove a job closed. |
| [0015](0015-agent-run-journeys.md) | Agent-run journeys | Every journey is worked by agents. Live web research is bounded, and agents write outreach inside the API's checks. |
| [0016](0016-adaptive-onboarding-intake.md) | Adaptive onboarding intake | A short model-led conversation fills a quote-checked profile card. Code sets the limits, and fixed questions remain the fallback. |
| [0018](0018-pipelines-for-goals-of-their-own-kind.md) | Pipelines for goals of their own kind | A model describes the goal, code builds the plan, and a list in code says what Introlee does not do. |
| [0019](0019-files-and-visuals-in-ask-introlee.md) | Files, tables, charts and diagrams in Ask Introlee | The text read from a file is kept with its chat, code does the sums, and the model describes what code draws. |
| [0020](0020-product-analytics-from-the-browser.md) | Product analytics from the browser | The website sends ten named events to PostHog in the US, with no names, emails, text or page addresses. Deletion is by request. |

## Template

Copy this into `NNNN-short-kebab-title.md`.

```markdown
# ADR NNNN: Title that states the decision

Status: Proposed

## Context

The forces at play: what problem, what constraints, what was true of the
system when the decision was made.

## Decision

What we chose, stated plainly, with the rules that make it hold. Link to
the code that implements it.

## Consequences

What gets easier and what gets harder. Include the costs.

## Alternatives considered

Technical alternatives that were weighed and why they were not chosen.
```
