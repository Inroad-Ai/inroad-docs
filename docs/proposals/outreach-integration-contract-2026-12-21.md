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

## 2. Optional: say what the journey's first message is for

Set `outreach` on the journey's `JourneySpec` (`app/journeys/spec.py`) to a `Purpose` (`app/outreach_writer/purpose.py`): an intro line for the writer and the rules for the ask. The built ones are `GENERIC`, `MEET_PEOPLE` and `JOB_SEEKER`. A journey with no `outreach` uses `GENERIC`. Founder leaves it empty and keeps its own writer.

Facts are not adapted per journey. They are built from what the pipeline already saves: `person_sources` quotes and the person's own fields, plus the company dossier when the person has a `company_id` (`app/outreach_evidence/`). Strength is computed in code. A fact with no source is only ever the sender's own reason, and that is never quoted.

## 3. Calls for inroad-agents (internal routes on inroad-api, per-user capability)

Built:

| Route | Does | Saves anything |
|---|---|---|
| `POST /internal/v1/users/{u}/goals/{g}/people/{p}/outreach/{n}` with optional `{"angle": "..."}` | Starts the same draft run the app starts (evidence pack, journey writer, checker). Returns the run | Drafts, once the run completes. Never sends |
| `GET /internal/v1/users/{u}/goals/{g}/people/{p}/outreach/runs/{run_id}` | The run's status, and its drafts when it has completed. A refused draft has `error_code` `draft_not_usable` | No |
| `quiet_threads` (existing) | Returns only threads the follow-up governor allows | No |

`inroad-agents` uses them in `app/agents/concierge/drafts.py`: Ask Inroad's `write_message` starts a run, polls it and shows the email. Founder goals keep the agents' own writer. Agents never sends directly. Sending goes through `send_message`, which passes the send guard.

Not built:
- An outreach hand-off tool for a plan to end with drafts for the goal's top people.
- Follow-ups written through the api. The daily review still writes them with the agents prompt (the list of who is quiet is already governed).
- Approval cards that depend on the sending mode. A card is shown today whatever the mode.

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
