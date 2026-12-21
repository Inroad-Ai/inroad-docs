# Outreach engine

Current-state reference for how Inroad writes, schedules and sends outreach. The
rationale and the decisions behind it are in
`docs/proposals/outreach-engine-2026-12-21.md`; how a new pipeline plugs in is in
`docs/proposals/outreach-integration-contract-2026-12-21.md`. The code lives in
`inroad-api`, in feature packages next to `app/services/outreach.py`.

## Flow

```
people + sources + company dossier
        |
        v
outreach_evidence   facts, each with a source and a strength 1-3, and a status
        |            ready | thin | needs_context
        v
outreach_writer     choose the angle in code, ask the model for one answer,
        |            check it, repair up to 3 times, render email and LinkedIn
        v
saved draft  ---->  user approves (manual)  or  outreach_auto decides (automatic)
        |
        v
existing schedule check + send guard  ->  Gmail
        |
        v
outreach_governor   decides whether and when a follow-up is drafted
```

## Packages (`inroad-api/app/`)

| Package | Job |
|---|---|
| `outreach_evidence` | Builds the evidence pack for a person. `GET /api/people/{id}/outreach-evidence`. Strength: a quotable GitHub quote with repositories = 3, an event or article = 2, anything else = 1. The sender's own reason is never quotable. |
| `outreach_writer` | `compose_first_message`. The code picks the angle. The model returns `WriterAnswer(fact_id, noticed, ask, subject, message)`. One checker (`checker.py`) rejects invented numbers or praise, pasted page text, URLs, dashes, placeholders, stock phrases and asks for a job, referral or money. A failure is repaired up to 3 times, then the draft is refused (`422 draft_not_usable`). Email and LinkedIn are rendered from the same core message. |
| `journeys/*/spec.py` | `JourneySpec.outreach` is a `Purpose` (generic, meet people, job seeker). Founder leaves it empty and keeps its own writer. |
| `outreach_governor` | Pure `next_step` rules for follow-ups: no reply, bounce or close, mailbox not paused (bounce count), a new strong fact, and the gap passed (4, 7, 7 days). The user's cadence and `followups_max` are the ceiling. Wired into `agent_sending.quiet_threads`. |
| `services/outreach_batch.py` | `POST /api/outreach/approve-batch`: up to 50 people, scheduled through the normal check with spread slots. Refusals come back in `skipped`. |
| `outreach_auto` | Automatic sending. `rules.refusal` allows a send only for a first message with strength 3 evidence, a verified or published address, no draft warning and at least 5 messages the user approved by hand. Every decision goes to `outreach_send_log`, readable at `GET /api/outreach/auto-log`. |
| `routines` | Optional daily drafting. Per user: enabled (default off), hour, timezone, daily limit. A cron runs every 15 minutes (`jobs/run_routines.py`), skips users not signed in for 14 days, marks the run before starting it, and only writes drafts. Whether anything is sent still follows the sending mode. |
| `outreach_learning` | Keeps the user's before and after pairs when they edit an email body (latest 20, only real rewrites). The latest 3 are shown to the next draft as style, never as facts. |

## Settings (database, no env flags)

`user_settings.sending_mode` (`manual` default, `automatic`), `routine_enabled`
(false), `routine_hour` (21), `timezone` (`UTC`), `routine_daily_limit` (10),
`routine_last_run_at`. They are read and written through `/api/settings` (the
`routine` object is nested). The existing env send ceilings stay and a setting
can never loosen them.

## Tables added

`outreach_send_log` (what automatic sending did and why), `outreach_edits`
(style pairs). Migrations `a7d3c5e19b24`, `b8e4d6f20c35`, `c9f5e7a31d46`.

## Web (`inroad-web`)

Settings, Outreach tab: sending mode (`SendingModeOptions`), daily drafting
(`NightlyRoutine`) and the automatic sending log (`AutoSendLog`).

## Internal routes for inroad-agents

Start a draft run for one person and read it back (`internal_agents.py`), with an optional `angle` of up to 500 characters that is given to the writer as part of the sender's details. Same writer, evidence pack and checker as the app.

## Not built yet

- Follow-ups are never sent automatically.
- The routine covers job-seeker fresh contacts only, not met people.
- Learning is from edits only. Outcome-based learning needs send volume first.
- Agents: only Ask Inroad's `write_message` goes through the api (internal routes
  `.../outreach/{n}` and `.../outreach/runs/{run_id}`, optional `angle`). The daily
  review still writes follow-ups and founder messages with the agents prompt, and
  there is no outreach hand-off tool or mode-aware approval card yet.
- No evidence strength shown in the people lists, and no batch approve screen.
