# Outreach integration contract: how a pipeline or channel plugs in

Date: 2026-12-21. Status: proposal, goes with `outreach-engine-2026-12-21.md`. For anyone building a pipeline (including the dynamic, agent-planned flow in inroad-agents) or a channel. Nothing here is built yet. When it is, this becomes `docs/architecture/outreach.md`.

## 1. What a pipeline must do

**Save people rows for the goal.** That is the whole requirement.

| Required | Where |
|---|---|
| A `people` row per person, with `user_id`, `goal_id`, `name` | inroad-api `people` table (`app/models/person.py`) |
| Why this person was picked | `people.why` |

| Strongly helpful (the writer's facts come from these) | Where |
|---|---|
| Public pages that name the person, with the quote and date | `person_sources` (`url`, `kind`, `quote`, `seen_at`) |
| The checks behind the fit | `people.fit_breakdown` |
| Title, organisation, place, links | `title`, `org_name`, `location`, `links` |
| A verified or published address | `email`, `email_status` (`published` or `verified` to be sent automatically) |
| For company-based journeys, the company dossier | `company_id` and its `profile_json` |

Without the helpful fields the person is marked `needs_context` and no draft is written. The product says "not enough to write a good email yet". It never writes a generic one.

Agent-planned pipelines already end in a saver step (`match_saver`, the founder saver) that writes these rows. They qualify without new code. A plan may also end with an `outreach_handoff` mission (below).

## 2. Optional: improve the facts for a journey

Add an `outreach` entry to the journey's `JourneySpec` (`app/journeys/spec.py`):

| Field | Meaning |
|---|---|
| `facts` | Dotted path to an adapter: stored rows to `Fact` records |
| `research_kind` | The run kind a routine starts for this journey (one of `run_kinds`). Omit it and routines skip the research step for this journey |
| `angles` | Default angles and asks for this journey |
| `channels` | Channels it supports. Default: email and LinkedIn |

A `Fact`: `id`, `text`, `kind` (`role`, `org`, `recent_activity`, `work_sample`, `shared_background`, `company_signal`, `contact_reason`, `sender_story`), `source_url`, `seen_at`, `strength` (1 to 3), `quotable`. Strength is computed in code. A fact with no source URL is not allowed.

## 3. Calls for inroad-agents (internal tools on inroad-api, per-user capability)

| Tool | Does | Saves anything |
|---|---|---|
| `compose_outreach(goal_id, person_id, step)` | Returns the message core, rendered channels, `based_on` facts and a status (`ready`, `needs_context`, `needs_edit`) | No |
| `outreach_handoff(goal_id, limit)` | Drafts for the goal's top people within the user's budget and settings. Returns what was drafted and skipped, with reasons | Drafts only. Never sends |
| `quiet_threads` (exists) | Will return only threads the follow-up governor allows | No |

Rules for the agents side:
- `message_writer` calls `compose_outreach`. It does not carry its own writing prompt once phase 2 lands.
- Whether a draft needs an approval card depends on the user's **sending mode** (read from settings). In automatic mode the api queue sends and agents only proposes.
- Agents never sends directly. Sending goes through `send_message` or the queue, which pass the send guard.

## 4. Settings (database, UI). Not env.

| Setting | Default | Who can change it |
|---|---|---|
| Sending mode: manual, automatic (batch approve is an action in manual mode, not a mode) | manual | The user |
| Routine: on or off, hour, timezone, daily limit | **off** | The user |
| SOP: daily budget, minimum fit and evidence, send window, follow-ups (governor or a number), quiet days | System defaults | The user, only to tighten |
| Pause on bounces | on | Nobody |

No new env flags. User settings live in the database. The existing send ceilings stay in env, and a user setting can never loosen one.

## 5. Adding a channel

One file `app/outreach/channels/<name>.py` with `render`, `check`, `deliver`, `detect_reply`, and one entry in the channel registry that declares: audience (target or user), delivery (`send`, `draft_only`, `manual_paste`), limits, reply detection, consent rule, own caps. The shared fact checks run on every channel. A channel needs no migration.

## 6. Checklist for a new pipeline

1. It saves `people` rows with `goal_id` (and ideally `person_sources`, `why`, `fit_breakdown`).
2. Optional `outreach` on its `JourneySpec`: a `Purpose` (see `app/outreach_writer/purpose.py`).
3. 20 golden cases added to the eval set (real people, expected status).
4. The generic hand-off produces `ready` drafts for at least half of the golden cases, or the gap is documented.
5. No new env setting for anything a user should decide.
6. `project-overview.md` and `docs/architecture/outreach.md` updated in the same change.
