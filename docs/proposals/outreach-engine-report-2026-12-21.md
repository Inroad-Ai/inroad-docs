# Outreach engine: full report for the team

Status as of 2026-12-21. Written for the engineers and the product owner who
will review the PRs. Nothing is merged. Branches: `feat/outreach-engine` in
`inroad-api` and `inroad-web`, `docs/outreach-engine-plan` in `inroad-docs`
(PR #32). PRs to `staging` are opened after the team has read this.

Related: `docs/architecture/outreach.md` (current-state reference),
`outreach-engine-2026-12-21.md` (plan and decisions),
`outreach-integration-contract-2026-12-21.md` (how a new pipeline or the agents
plug in).

## 1. Why

Each journey wrote its own outreach prompt. The model could invent details, a
message did not say where its facts came from, and the only choice a user had
was to approve everything by hand. Outreach is the last step of every pipeline
(job seeker, founder, meet people, and any pipeline the agents build later), so
it needs one writer, one set of honesty checks, and clear user control over how
much runs without them.

## 2. What was built, phase by phase

| Phase | What | Repo and commit |
|---|---|---|
| 0 | Measured how much evidence real people have (3 real searches, 23 people): 30% strong, 39% usable, 30% thin. Kept local, because it holds real people's public data. | docs |
| 1 | **Evidence pack.** Every fact about a person has text, kind, source URL, date, strength 1 to 3 and a quotable flag. Status: `ready`, `thin`, `needs_context`. `GET /api/people/{id}/outreach-evidence`. | api `7182bd4` |
| 2 | **Writer for met people.** The code picks the angle, the model returns one structured answer (fact, what it noticed, the ask, subject, message), one checker validates it, up to 3 repairs, then refusal (`422 draft_not_usable`). Email and LinkedIn render from the same core message. | api `340f0eb` |
| 2b | **Job seeker on the same writer.** `JourneySpec.outreach` is a `Purpose` (generic, meet people, job seeker). Company research becomes facts. Founder keeps its own writer. | api `932f75a`, `03e85dd`, `3be5afb` |
| 3 | **Follow-up governor.** A follow-up is drafted only when the person has not replied, bounced or been closed, the mailbox is healthy, there is a new strong fact and the gap has passed (4, 7, 7 days). The user's cadence and `followups_max` stay the ceiling. | api `4934777` |
| 4a | **Batch approve.** `POST /api/outreach/approve-batch`, up to 50 people, scheduled through the normal check with spread, varied gaps. Refusals come back in `skipped`. | api `6964365` |
| 4b | **Checker fix** after a code review found false positives (funding, clean energy). Only asks for a job, referral or money are refused now. | api `cd75490` |
| 4c | **Automatic sending.** User setting `manual` (default) or `automatic`. Strict rules, every decision logged, `GET /api/outreach/auto-log`. | api `1c09958` |
| 5 | **Daily drafting routine.** Opt-in, off by default, hour, time zone and daily limit per user. 15-minute cron, drafts only. | api `add42e9`, `ccb2e7c` |
| 6 | **Learning from edits** (api) and **Settings screens** (web). | api `add42e9`, web `cebd2de`, `2cb4b2d` |
| 7 | Architecture reference, updated overview, system architecture and contract, this report. | docs `dcf26d3` and this commit |

## 3. How it behaves

### Evidence and strength
- GitHub quote naming repositories = 3. Event or article = 2. Everything else = 1.
- Company facts: why reach out now = 3. Challenge, roles, funding, stack = 2.
  What it does, problem = 1.
- The sender's own reason for reaching out is never quotable.
- `ready` needs a quotable fact of strength 2 or more. `thin` has only strength 1.
  `needs_context` has nothing to say, and no draft is written.

### The checker (one for every channel)
A draft is rejected when it: cites a fact that is not in the pack or not
quotable; is outside 30 to 75 words; has a subject over 60 characters; uses `!`,
dashes, placeholders or URLs; uses a stock phrase; praises work the writer could
not have seen; uses a number or a spelled-out number that is not in the facts or
the sender's own context; pastes 12 words or more of source text; shares no real
word with the chosen fact; or asks for a job, a referral, investment, a loan or
money.

### Sending modes
- **Manual** (default): nothing is sent until the user approves, one by one or as a batch.
- **Automatic**: a first message is scheduled on its own only when all of these hold:
  it is the first message; its best fact has strength 3; the address is verified
  or published; the draft has no warning; the user has approved at least 5
  messages by hand. Otherwise it is left for the user, and the reason is logged.
  Follow-ups are never sent automatically. The existing schedule check and send
  guard still run, and the env send ceilings still apply.

### Daily drafting routine
Per user: enabled (default off), hour (default 21), time zone (default UTC),
daily limit (default 10). A cron every 15 minutes finds users whose hour it is,
skips anyone not signed in for 14 days, marks the run first so a crash cannot
repeat the night, and starts drafts for their best contacts without a message.
It only writes drafts. If one user's run fails the session is rolled back so the
rest still run.

### Learning
When the user edits an email body, the before and after are kept if it was a
real rewrite (not a typo fix). The latest 20 per user are kept, the latest 3 are
shown to the next draft as style. They are never facts and the checker ignores
them when checking facts.

## 4. Surface added

API routes: `GET /api/people/{id}/outreach-evidence`, `POST /api/outreach/approve-batch`,
`GET /api/outreach/auto-log` (each also under `/api/goals/{goal_id}/job-seeker/...`),
and `/api/settings` now carries `sending_mode` and a nested `routine`.

Tables: `outreach_send_log`, `outreach_edits`. New `user_settings` columns:
`sending_mode`, `routine_enabled`, `routine_hour`, `timezone`,
`routine_daily_limit`, `routine_last_run_at`. Migrations `a7d3c5e19b24`,
`b8e4d6f20c35`, `c9f5e7a31d46`. All are additive and existing users read as
manual with the routine off.

Packages in `inroad-api/app/`: `outreach_evidence`, `outreach_writer`,
`outreach_governor`, `outreach_auto`, `outreach_learning`, `routines`, plus
`services/outreach_batch.py` and `jobs/run_routines.py`.

Web (Settings, Outreach tab): sending mode choice, daily drafting (switch, time,
time zone, drafts per day), and a log of what automatic sending did and why.
`SendingModeOptions`, `NightlyRoutine`, `AutoSendLog` use only `ui/` primitives
and tokens.

No new env variables. User choices live in the database and the UI.

## 5. Decisions made along the way
- No env flags to turn the feature on or off.
- Evidence and real people's data stay local, and only feature code is pushed.
- One branch per repo for the whole feature. No merging until the team has read this.
- The `CLAUDE.md` Email rule changed (section 7).
- Follow-ups: the governor decides, and Talha's `followups_max` is the ceiling.
- Real Gemini and Olostep calls were approved to check the feature locally.

## 6. Checks run
- inroad-api: the full suite passes on a fresh test database after every phase
  (the last full run is the final commit). New test packages: `outreach_evidence`,
  `outreach_writer`, `outreach_governor`, plus `test_outreach_auto`,
  `test_outreach_batch`, `test_routines`, `test_outreach_learning`. Existing
  outreach tests were updated for the shared writer.
- Each api phase went through a code review and a security review. Fixed: fact
  de-duplication kept the weaker fact; checker false positives; a wrong
  reason on a strained mailbox; automatic-send approvals were undercounted;
  edit ordering ties; a missing rollback in the routine.
- inroad-web: typecheck, lint, 332 tests and a production build pass. The API
  client was regenerated, which also fixed founder test fixtures that had
  fallen behind (`people_found`).
- Real model calls on about five real people: grounded, nothing invented. Small
  sample. Read a larger side-by-side before enabling for users.
- Not run: mypy (not installed in the api venv), a browser click-through of the
  new Settings sections, migration down and up for the three new migrations
  (the suite runs migrations to head).

## 7. A rule changed
`CLAUDE.md` used to say nothing is sent without the person approving it. It now
says nothing is sent unless the person chose a sending mode that allows it, with
manual as the default. The product owner approved it. It is changed in the docs
and api copies. The other repos' copies do not repeat the sentence.

## 8. Not done
1. Follow-ups are never sent automatically.
2. The routine covers the job seeker's fresh contacts only, not met people.
3. Learning is from edits only. Learning from replies and outcomes needs send volume first.
4. The founder journey still uses its own writer.
5. Agents, partly done (inroad-agents PR 10, depends on the api PR): Ask Inroad's
   `write_message` now goes through the api for job seeker and meet people goals, so the
   checks apply. Still on the agents' own prompt: the daily review's follow-ups and
   founder messages. Not built: an outreach hand-off tool, and approval cards that
   follow the sending mode. Needs agreeing with the owner of `inroad-agents`.
6. Sourcing keeps a short page excerpt per person. A longer one would give the
   writer more to use. A separate small change.
7. The web does not show evidence strength on people lists, and has no batch
   approve screen yet. The API for both exists.
8. Writer quality has only been read on a handful of real messages.

## 9. Merge order
`inroad-api` first, then `inroad-web` (it depends on the regenerated client),
then this docs PR. Set the sending ceilings in env as before. No new env.
