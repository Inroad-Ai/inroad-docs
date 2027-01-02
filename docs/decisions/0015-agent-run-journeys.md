# ADR 0015: Agent-run journeys

Status: Accepted

## Context

These are the decisions made when every journey moved to agent-run work. The detail is in
[agentic-journeys.md](../architecture/agentic-journeys.md) and
[outreach.md](../architecture/outreach.md). Recorded on 2026-12-22.

## Decision

Decisions, with the detail in `docs/architecture/agentic-journeys.md` and `outreach.md`:

- **Every journey is worked by agents.** The journey's tested search is a required mission the
  planner model can never drop; the model only proposes research sessions beside it. A planner
  failure runs the playbook alone.
- **Live web research is bounded and grounded in code.** One allowance per run (3 rounds, 12
  sessions, 20 searches, 40 page reads, 25 minutes). A finding is kept only when its quote is on a
  page the session read. Search goes through a provider pool in sourcing, Olostep first; other
  providers are one client each, added later.
- **A shared public pool.** Pages we read and the facts and companies in them are kept in
  sourcing (`web_pages`, `web_findings`, `register_discoveries`). Provider result lists are not
  stored. Nothing about a user enters the pool; people a session finds stay with that user's goal.
- **Journeys are decided at runtime.** A fifth journey, `general`, holds goals that fit none of
  the four; the recommender names it. Explore and general goals start an agents plan when made.
- **Agents write outreach.** The Outreach Writer agent writes through the api's brief and submit
  routes; the api's evidence, checker, governor and sending rules are the limits. A message shown
  with a Send card always waits. Automatic follow-ups are a separate switch, off by default.
- **Meet people is cold outreach for now.** Introductions between users come later.
- **Merge order:** sourcing, agents, api, web, docs.

- **A goal change re-plans.** Editing what an explore or general goal is about cancels its unfinished
  plans and starts a new one; a running plan stops before its next round and stores nothing about
  the old goal. A job search or meet people edit while a search runs keeps that search.
- **A new job search goal searches once its profile has the required facts** (roles, how and where
  to work), spending the find-matches allowance. Without them the readiness banner asks first.
- **Next steps on every journey.** Each run stores its suggested next steps; every goal's home shows
  them, and pressing one starts a run on that angle. A list that changed since the page loaded is
  refused.
- **Ask Introlee reads the live web.** A few searches and page reads per turn, reading only addresses
  its own search returned. Once outside text reaches the model in a turn, no more searches after a
  page read, and company research and people lookups are limited to companies from the person's own
  data. Ask can also add a goal on a new path and pause, resume or finish goals, each with a card.
- **The api worker's cron hours are UTC**, so `INROAD_AGENTS_DAILY_REVIEW_HOUR_UTC` means UTC on any
  machine.
