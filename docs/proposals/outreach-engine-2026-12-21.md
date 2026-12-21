# Outreach engine: personal emails that do not read like AI

Date: 2026-12-21. Status: proposal, nothing built. For the whole team (api, web, sourcing).

## Agreed decisions (final review, 2026-12-21)

1. **Outreach is the last step of every pipeline.** A shared hand-off takes the pipeline's top people and returns ready drafts. Pipelines built by agents at runtime get a generic adapter.
2. **One engine for all journeys and channels.** Facts, angle, writing and checks are shared. Each channel is a plug-in (email now, LinkedIn paste, others later).
3. **Every claim traces to a stored, sourced fact.** No fact, no draft ("needs context").
4. **Use the data the pipelines already collected.** No new paid fetching. The free read of a person's own website is still an open question.
5. **Sender voice is built by us** from profile and career stories, then corrected by the user's edits. No pasted emails.
6. **Sending mode is a user setting:** manual (default), approve the day's batch, or automatic with conditions.
7. **Follow-ups are decided by a governor,** not a flat number. Talha's 3 becomes the safety ceiling.
8. **Spacing and caps:** keep Talha's floor, ramp and bounce pause. Add the soft warning, same-company rule and cool-off. Where his values have no source, the research wins.
9. **Routines:** a per-user, opt-in, default-off schedule (research, drafting, sending) under a standing set of rules (SOP). It extends the existing daily review instead of adding a new scheduler.
10. **Nothing in the current send path is rewritten.** No new env flags. New code ships dark (nothing calls it until a later phase wires it), migrations are additive, and a user's own settings switch behaviour on.
11. **User choices live in the UI and database, not in env.** No new env flags are added for switching features on or off. Env keeps only Talha's existing safety ceilings.
12. **One composition core in inroad-api.** inroad-agents' `message_writer` calls it. inroad-intelligence stays a signal source.
13. **Every pipeline, existing or agent-built, qualifies by saving people rows.** A `JourneySpec` can add an `outreach` entry for better facts.
14. **Owner of the agents' dynamic flow is Abdullah.** The contract in phase 2 is agreed with them at the end of the build. A longer page excerpt per person in sourcing is wanted, as a separate small additive change.

## Review of our own assumptions (2026-12-21, after reading inroad-agents and inroad-intelligence)

Before finalising, each assumption in this plan was checked against the code. Seven changed the plan.

| # | What I assumed | What the code shows | Change |
|---|---|---|---|
| 1 | One writer to improve, in inroad-api | **There are three.** inroad-api drafts (`services/outreach.py`, `outreach_meet.py`), the founder checker (`outreach_founder.py`), and inroad-agents has its own `message_writer` agent and prompt (80 to 140 words, founder first messages and follow-ups in the daily review, Ask Inroad) | One composition core in inroad-api. The agents `message_writer` becomes a thin caller of it. Otherwise we would fix one writer and the other would still sound like AI |
| 2 | A new `routines` scheduler | **A daily review already exists:** agents' `reviews/service.py` and `daily_review` job, api's `agent_reviews.start_daily_reviews`, per-user `daily_review_enabled` (default **on**), an env flag (off) and one fixed UTC hour. Agents also has resumable **Projects** (find, research, people, draft, review) | No fourth scheduler. A **routine** is the per-user, per-time, opt-in version of the daily review. It reuses the hand-off and agents' run machinery. Default **off** per user |
| 3 | Pipelines hand over their people in a custom way | Every journey saves people into the same `people` table, and each journey is a `JourneySpec` ("a journey is added by writing its package and one line in `registry.JOURNEYS`") | The contract is simply **save people rows for the goal**. The generic adapter reads that. A journey adds an optional `outreach` entry on its `JourneySpec` to improve on it. Agent-built (dynamic) pipelines already end in a saver step, so they qualify with no extra code |
| 4 | `draft_today` drafts for everyone | It returns nothing unless the goal is a job-seeker goal. Founder drafts come from the agents writer. Meet people has no daily drafting at all | The hand-off covers all journeys through the generic source, not through `draft_today` |
| 5 | Follow-up logic lives in the queue | Agents' daily review picks quiet threads itself (`quiet_threads`, 7 days, 3 a day) | The governor sits in inroad-api behind `quiet_threads`. Agents then gets governed answers with no change on its side |
| 6 | Evidence from stored data will be enough | **Measured in phase 0 on three real searches (23 people): 30% strong, 39% usable, 30% thin.** Web page quotes are page titles (an interview or event exists, its content is not kept). No team page people appeared | The ready gate passes strength 2 or more and marks the rest `thin`. A longer page excerpt per person in sourcing is an open decision. Measurements are kept locally and summarised in the final report |
| 7 | Settings can be env flags | The user wants choices in the UI. Env is for operators | **Two layers.** User choices (mode, routine, SOP) live in the database and the settings screen. Env keeps only operator rollout flags, kill switches and the existing safety ceilings. A user setting can only tighten a ceiling |

Smaller changes: the free read of a person's own website is **dropped from v1** (sourcing owns outside reads, and phase 0 will say whether it is needed). Voice learning from edits moves later; varied shapes and code checks come first because they give more for less. Intelligence needs **no code change** in v1: it is a source of signals, and the evidence adapter reads the signals inroad-api already receives (verify in phase 0 how they are stored).

What is unchanged: the evidence pack, one engine with channel plug-ins, the governor, sending modes, and keeping Talha's send path untouched.

## 1. The goal

Every email InRoad drafts, in any journey, should read like one person who looked at one other person for five minutes and had one useful thought. It must also be true: every claim traces to a stored, sourced fact.

Decisions already made (from Abdul, 2026-12-21):
- **Reach:** all journeys, now and future. This is one shared engine. A new pipeline plugs in. It does not get its own prompt.
- **Sender voice:** we work it out ourselves. We do not ask users to paste their own emails.
- **Research:** use the data the pipelines already collect. No new paid fetching.

## 2. Why outreach is in the product, and where it will run

**Why.** Inroad exists to skip the queue. A job board puts you behind a thousand applicants and a filter. Inroad finds who fits, researches why they are worth writing to, and then the user has to actually reach a person. Outreach is the action step of every journey: find, research, **reach**, learn what happened. Without it the research is a report. With it, "a real message to a real person who has no idea you did an hour of homework" (`product-identity.md`) is the product. It is also where the risk sits: the message goes out under the user's own name and from their own mailbox, so a bad one costs the user, not us.

**What the engine is for, in one line:** turn sourced facts about a person into a message the user is proud to send, on whichever channel suits that person, and learn what happened.

**Channels, today and planned** (from `people-network-direction`, `tools-connectors` and `trust-behavior-compliance`):

| Channel | Who it reaches | Delivery | Status |
|---|---|---|---|
| Email via the user's Gmail (`gmail.compose`, `gmail.metadata` for replies) | The target person | Draft or send, schedule, reply and bounce noticed | Built |
| LinkedIn DM | The target person | Draft plus link, the user pastes. No scraping, no automation, ever | Draft only |
| Other mailboxes (Outlook, IMAP) | The target person | Same as Gmail | Later, via a connector layer |
| Warm intro | A mutual contact who forwards to the target | A short forwardable note. Double opt-in before contact details are shared | Phase 3 of the direction doc |
| SMS, WhatsApp, Telegram | **The user**, not the target | Nudges, approvals, digests. Opt-in only (10DLC, template rules) | Planned. Never cold-text or cold-call a stranger |
| An MCP server | The user, from ChatGPT or Claude | Ask Inroad to find, draft, schedule | Later |

Two consequences for the design:
1. **Most future channels talk to the user, not the recipient.** The message-to-a-stranger channels stay few: email, LinkedIn paste, and warm intros. So the engine must not assume "more channels means more cold sends".
2. **Every channel has its own rules** (length, subject, how it is delivered, how a reply is noticed, what consent it needs). Those belong in the channel, not in the writer. Section 7 covers it.

## 3. Where outreach sits in a pipeline, and the send queue

### Outreach is the last step of every pipeline

Every journey ends the same way: research finishes, the people most worth contacting are known, and the next thing is a message. Today that last step is only partly joined up. Meet people and founder searches end with saved people and the user drafts by hand. Job seeker has the agents' daily review (`agents_daily_review`, `agent_tools`), which starts drafts for the top items in the Today queue up to a limit. There is no shared end-of-pipeline step.

Plan: a shared **outreach hand-off**, the final node of any pipeline, including pipelines that agents build at runtime:

1. The pipeline hands over its top people: person ids, the journey, and the goal. Nothing else is required. A pipeline does not need to know about drafting, channels or queues.
2. The engine picks up to the user's daily budget (section below), builds each evidence pack, and drafts the message. A person with no strong fact is marked `needs_context` and skipped. The next person takes the slot.
3. What happens to a ready draft depends on the user's setting:
   - **Review (default):** the draft waits for the user. One tap approves it and the queue picks a slot.
   - **Approve the day's batch:** the user approves the day's drafts together in one screen. The queue spreads them out.
   - **Auto-send:** the queue sends without a further tap. See the decision below.
4. For a pipeline generated at runtime with no adapter of its own, a **generic adapter** builds facts from what every found person already has: `person_sources` quotes, `why`, `fit_breakdown` evidence, links. So a new pipeline can send outreach on day one, and gets better when it adds its own adapter.

### The send queue already exists. We build on it, not beside it.

Read from `origin/staging`, 2026-12-21. Talha's work covers:

| Already built | Where | What it does |
|---|---|---|
| Queue in the database | `outreach_drafts.scheduled_for`, `jobs/send_scheduled.py` | A cron runs every minute. Each user's due drafts go to one job per user, so a user's sends never overlap. Survives restarts |
| One send at a time | `send_due`, `claim_send` | A claimed send is never repeated. A claim that dies shows "check your Sent folder" |
| Minimum gap | `INROAD_SEND_MIN_GAP_SECONDS`, default **120 s** | Too soon means the send moves later, not fails |
| New-sender ramp | `INROAD_SEND_RAMP_DAYS` (7, 14), `INROAD_SEND_RAMP_CAPS` (10, 20), cap **30** | 10 a day for the first week, 20 for the second, then 30. Counted over a rolling 24 hours |
| Bounce pause | `INROAD_SEND_BOUNCE_*`: **2 of the last 20 sends within 7 days** | Sending stops with a plain reason until the user checks addresses |
| Bounce and reply tracking | `jobs/check_replies.py`, `reply_tracking.py` | Every 30 minutes, headers only. A reply or bounce stops that person's waiting sends. Auto-replies ignored |
| Address trust gate | `email_trust.py`, `check_message` | Unverified or risky addresses are refused unless the user confirms |
| Contact window | `INROAD_CONTACT_WINDOW_DAYS`, default **30** | The same address is not emailed from a second goal for 30 days |
| Other guards | `send_guard.py` | Do-not-contact list, one link at most, follow-up limit (`INROAD_FOLLOWUPS_MAX`, default 3), overdue sends (24 h) are dropped |

**Nothing here is changed by this plan.** The hand-off only decides what goes into the queue and when. It calls the same `schedule` and `check_sendable` as the manual path.

### What is missing in the queue

The queue enforces a floor (120 seconds) and a ceiling (a daily cap). It does not yet choose *good times*. Added by the hand-off, as slot assignment before `scheduled_for` is written:

- **Spread across a day, not in a burst.** Slots fall in ordinary working hours (the sender's, or the recipient's when known) so a batch approval does not send everything at once. This protects the mailbox. It is not tuned for reply rate, since the research finds hour and weekday effects close to noise.
- **Jitter.** Gaps vary by about plus or minus 30 percent and never land on a round minute.
- **A daily budget the user cannot exceed by approving more.** A new-contact budget and a total budget. Unused budget does not roll over.
- **Per company limits.** Not two people at the same company on the same day, and at most two per company in 30 days (research: 1 to 2 contacts per company replies better than 3 or more).
- **Follow-ups wait their turn.** Day 3 to 4 for the first, about a week for the second. They take budget before new contacts, since a follow-up to a warm thread costs less reputation than a new cold one.
- **Slot assignment reads the ledger.** It counts what is already sent and already scheduled, so two pipelines finishing at once do not both fill the same day.

### What is a good wait between emails?

Research already in this repo (`trust-behavior-compliance.md`, section 2.3, a framework, not tested here): about 10 new contacts a day, 20 total sends including follow-ups, auto-pause on a bounce rate above about 2 percent over 50 sends. Vendor guidance for a new mailbox is 20 to 30 a day in the first week.

Proposed, to discuss:

| Thing | Today | Proposed |
|---|---|---|
| Hard floor between two sends | 120 s | Keep as the floor |
| Normal gap from the queue | none (only the floor) | **About 35 to 60 minutes**, jittered, so 10 a day fit in a working day without a burst. Computed from the day's budget and window, not a fixed number |
| New contacts a day | ramp 10, 20, then 30 total | Keep the ramp. Treat **10 new contacts** as the target, 30 as a ceiling for established senders |
| Same company | 30 days contact window across goals | Add: not twice the same day, two in 30 days |
| Same recipient domain | none | Not twice within 24 hours (a company with several people) |
| Follow-up 1 and 2 | user cadence | Default 3 to 4 days, then 7 |
| Bounce pause | 2 of last 20 in 7 days (10%) | Discuss: the research number is about 2% over 50. At our volumes that means one bounce in the first 50 is already a warning. Suggest a **soft warning at 1 bounce** and keep Talha's hard pause at 2 |

The best protection against bounces is not timing. It is the address trust gate: send only to verified or published addresses by default. Spacing protects the mailbox reputation; verification protects the bounce rate. Both stay.

### Sending mode is a user setting (decided 2026-12-21)

The user chooses, in settings, how their outreach goes out. Per user, with an optional override per goal:

| Mode | What happens |
|---|---|
| **Manual** (default) | Drafts wait. The user approves each one, and the queue picks the time |
| **Approve the day's batch** | One screen with the day's drafts and their sources. The user removes any, approves the rest, and the queue spreads them out |
| **Automatic** | The queue sends without a further tap, inside the user's own limits |

Automatic is opt-in and carries conditions, so a setting cannot hurt the mailbox it protects:
- It is turned on with a plain-words confirmation ("emails will go out from your Gmail without you reading each one").
- The user sets their own daily number, never above the system ceiling (the ramp and cap already in `send_guard`).
- Only drafts with status `ready` go out: no warnings, a strong fact behind the opener, a verified or published address (never a "risky" one), and no `needs_edit`.
- Everything lands in an audit log the user can read, with a one-tap pause.
- A brand-new account stays on approval until the user has approved a handful of drafts themselves (proposed: 5), so a fresh connection never starts by mailing strangers unseen.

**This reverses a written rule.** `CLAUDE.md` (Email section) says "Nothing is sent without the person approving it", and the trust research says no auto-send in beta. Per `CLAUDE.md` a reversal has to be explicit. It needs updating in `inroad-docs/CLAUDE.md`, the copies in `inroad-api`, `inroad-web`, `inroad-sourcing` and `inroad-intelligence`, and `project-overview.md`, with wording such as "nothing is sent unless the person approved it or has turned on automatic sending in settings". I have not edited any of them yet.

### Follow-ups are decided by a rule, not a number

Today `INROAD_FOLLOWUPS_MAX` (3) is a flat cap, and the user's cadence adds `max_sequence_index`. The research gives no single right number: Hunter sees 3 messages beat 1 (6.8% against 3.3%) but lower results above 3; Smartlead's email 1 gets 1.18% and email 7 gets 0.33%; Instantly suggests more. Our own earlier note says "cap at 2" and marks it a framework. So the cap should depend on what is actually happening. Proposed: a **follow-up governor**, one pure function the queue and the draft step both ask:

`next_step(person, user_health, material, now) -> allow or stop, earliest time, plain reason`

It checks, in order:

1. **This person.** A reply ends the cold sequence for good, on any channel. A bounce ends it for that address. Wrong person, do-not-contact, or the user closing them also end it. (Existing code already stops waiting sends on reply and bounce. The governor makes the same call before a follow-up is even drafted.)
2. **Material left.** A follow-up needs a new fact or a different ask (section 5). With nothing new, the sequence stops there, however few steps that is. This makes the cap vary naturally: a person with two strong facts can get two follow-ups, one with a single fact gets none.
3. **The user's mailbox health**, from the same bounce data the guard already reads:
   - Healthy: follow-ups allowed up to the ceiling.
   - One recent bounce: follow-ups drop by one for this user, and new contacts slow down.
   - At the bounce pause: no follow-ups and no new contacts until the user checks addresses.
4. **Evidence from outcomes.** Per step, the share of replies and negative signals across all users. Used to move the default ceiling, but only with enough sends (proposed: a few hundred per step) before it moves. Below that the default stays. At beta volume this will not move for a long time, and the plan says so.
5. **The user's own choice.** Settings offer "automatic" (the governor decides, default) or a number (1 to the ceiling). The number cannot exceed the ceiling.

`followups_max` stays as an **absolute safety ceiling** (for example 3), not a target. Gaps grow with each step (3 to 4 days, then about a week).

**Reaching the same person again.** The governor has a memory of rounds, not only steps:
- A sequence that ended with no reply puts the person in a **cool-off** (research: not within 90 days). The current 30 day contact window only covers a second *goal*; the cool-off covers the same goal too.
- After the cool-off they can be written to again only with a **new reason**: a new fact or trigger since the last round (a new job post, funding, a fresh public item). No new reason, no new round. The round number is stored, and a new round starts again at message one, not as "follow-up 4".
- Bounced addresses stay stopped until the address itself changes. A replied person is a conversation, handled by the user (later a suggested reply), not a cold sequence.
- No open tracking, so the governor has no "they read it" signal. It uses only reply, bounce and the user's own labels.

### Timing: what the research says and where we follow whom

`trust-behavior-compliance.md` finds send timing **second-order** (day and hour differences are close to noise; "do not build features around it"). So slot assignment exists to protect the **mailbox** (no bursts, human-looking spread), not to raise replies. Keep it simple: spread, jitter, and the floors. Do not tune hours.

On the numbers, the rule is **whichever side has the stronger evidence wins**:

| Number | Talha's current value | Our research | Verdict for now |
|---|---|---|---|
| Minimum gap | 120 s | None specific | Keep. It is a floor, not a cadence |
| Ramp | 10, 20, then 30 a day | New mailboxes 20 to 30 a day in week one is a vendor rule of thumb (unverified); 10 new contacts a day is a framework | Keep his ramp. It is more careful than the vendor figure |
| Bounce pause | 2 of last 20 in 7 days | About 2% over 50 sends (framework, our own) | Keep his as the hard stop. Add a soft warning at the first bounce. His rule acts sooner at small volumes |
| Contact window | 30 days across goals | Not within 90 days of a finished no-reply sequence | Ours for the cool-off. His window stays for cross-goal |
| Follow-up cap | 3 flat | 2 default, sources disagree on the optimum | The governor replaces the flat number; his 3 becomes the ceiling |
| Same company | none | 1 to 2 contacts per company replies better than 3 or more (Hunter, vendor) | Ours, added: not the same day, at most two in 30 days |

I found no research cited alongside Talha's values in the code, which does not mean there is none. Talha should say where each value came from. Where he has data or a source, his wins. Where he does not, the research table above does.

### Routines: the user's own schedule (opt-in, off by default)

A **routine** is a saved, repeatable run a user switches on once: "every night at 9 pm, research and get my outreach ready, and send it under my rules". It is a product feature. It is not Claude Code's scheduled tasks.

**It extends what exists.** Today the daily review runs for every signed-in user with an active goal, unless they turned it off, at one fixed UTC hour, gated by an env flag that is off. A routine replaces that for users who opt in, with their own time and rules:

| | Daily review today | Routine |
|---|---|---|
| Who | Everyone with an active goal, unless they opt out (`daily_review_enabled` defaults to true) | Only users who switch it on. Default off |
| When | One UTC hour for all, spread by seconds | The user's time, timezone and weekdays |
| Rules | Fixed (3, 1, 1 drafts by goal rank) | The user's SOP |
| Control | Env flag | Settings screen (database), no env flag |
| Journeys | Job seeker drafts through `draft_today`, founder through the agents writer | Every journey through the generic hand-off |

A user with a routine on is skipped by the global daily review, so nothing runs twice. The global review stays as is for now and can later become "a routine with defaults".

**Data** (additive migration, `user_id` on every row): `routines` (user, enabled, local time, timezone, weekdays, `next_run_at`, SOP as a validated JSON document) and `routine_runs` (the report). One routine per user in v1, covering their active goals by priority like the daily review. Per goal routines come later if needed.

**How a run goes**

1. **Dispatcher.** A cron every minute (same pattern as `send_scheduled`) finds routines whose `next_run_at` is due, claims one, and sets the next run in the user's timezone. The database is the queue, so a restart loses nothing.
2. **Research.** For each active goal, in priority order, it starts that journey's research through the existing path. Job seeker and agent-planned journeys go to inroad-agents through the same hand-off the daily review uses (`start_review_for`, with a minted capability). Meet people and founder start their own api runs (`start_goal_run` with the journey's research kind, named in its `JourneySpec`). Existing limits apply, such as the meet people search limit per day. When a limit is hit the step stops cleanly and says so.
3. **Hand-off.** When research is finished, the generic hand-off picks the top people from the goal's `people` rows, builds evidence packs and drafts. No strong fact means `needs_context` and the next person takes the slot.
4. **Send, by sending mode.** Manual: drafts wait and the user is told. Batch: one approval screen. Automatic: the queue assigns spread slots in the user's send window, through the existing path.
5. **Report.** One saved summary: who was researched, drafted, scheduled, sent, skipped and why, and what a limit or the bounce pause held back. The same record backs the automatic-send audit log.

Sends are spread over the send window (default ordinary working hours the next day). Nothing goes out at night unless the user picks that.

**Settings, in the UI (database), never env**

| Setting | Default |
|---|---|
| Routine on or off | **Off** |
| Run time, timezone, weekdays | 9 pm local, weekdays |
| Sending mode | Manual |
| New people per day | The system budget (the ramp applies) |
| Minimum fit and evidence | Fit 60 or more, a strong fact |
| Send window | Working hours, chosen weekdays |
| Follow-ups | Governor decides, or a number up to the ceiling |
| Pause on bounces | Always on (not a choice) |

A setting can only tighten a system limit, never loosen it. If the ramp says 10 and the user says 25, 10 applies.

**No new env flags.** Rollout of the new writer follows eval parity, not a switch. Routines and sending mode are per-user database settings, default off or manual. Only Talha's existing send ceilings stay in env, and a user setting can never loosen them.

**Cost and safety.** A routine respects the user's own LLM key and the research credit limits and never raises them. Two runs of the same routine never overlap. A run that stalls is closed by the same stale-run sweep other runs use. If Gmail is disconnected the send step is skipped and the report says why.

## 4. What exists today (read on origin/staging, 2026-12-21)

| Piece | Where | State |
|---|---|---|
| Meet people draft | `app/services/outreach_meet.py` | One fixed prompt. Uses only `person.why` and up to 3 lines of `fit_breakdown` evidence |
| Job seeker draft | `app/services/outreach.py` (`_PROMPT`) | Company dossier fields, plus the sender's career stories. The person is only name, title, role |
| Founder draft | `app/services/outreach_founder.py` | Best of the three: a "think first" step, the customer's own site read for free, a code check, 3 tries |
| Follow-ups | `_FOLLOW_UP_PROMPT` | One prompt for every step. "Reference the earlier outreach in one clause" |
| Send path | `outreach_gmail.py`, `outreach_scheduling.py`, `send_guard.py`, `email_trust.py` | Solid: Gmail draft or send, scheduling, daily cap, do-not-contact, stops on reply or bounce |
| Learning | `person_outcomes` | Only `bounced`, `wrong_person`, `no_reply`. No "replied", "meeting" or "useful" label. Edits are not kept |

### Data the pipelines already hold but the writers ignore

Meet people stores much more than the draft uses:
- `person_sources`: every public page that names the person, with the quote, kind and `seen_at` date.
- `links`: website, GitHub, LinkedIn.
- `headline`, `location`, `org_name`.
- For GitHub people: the bio and up to 3 repositories (`context` from sourcing).
- The team page of their company, read in the `team_pages` node.
- `fit_breakdown`: role, field and place checks, each with the person's own words.

Job seeker also has a contact reason and rank (`contact_reason`: why this person is the contact), the job-seeker evidence index (hiring intent, careers jobs), and the sender's career stories. Founder has the customer's homepage (`read_site`), quotes from the web, and the competitor listings.

**A large part of "personal" is free: pass the writer the evidence we already paid for.**

### Why drafts feel like AI today

1. One fixed prompt gives every email the same skeleton: a fact, one why sentence, one small ask, "Regards,".
2. The static `OPT_OUT_LINE` is appended to every email from every user. That is a fingerprint, and recipients and spam filters can both see it.
3. The email and the DM come from one call, so the DM is a shrunk copy.
4. Only founder drafts are checked in code. Meet people and job seeker rely on the prompt alone.
5. The duplicate check (`similarity`, 5-word Jaccard at 0.9) only catches near-identical text. A template with the name swapped scores about 0.5 and passes.
6. Follow-ups do not need anything new to say.
7. Sends carry no human timing.
8. Nothing learns. A user's edit overwrites the draft, so we lose the signal.
9. Writing runs on the user's own model (BYOK). Small models make small-model mistakes (`tidy()` already fixes literal `\n`). Code checks must carry the quality, not the prompt.

## 5. Design: one engine, five stages

```
journey adapter ──► 1 Evidence pack ──► 2 Angle + shape ──► 3 Write ──► 4 Check + repair ──► 5 Send + learn
(meet people,        facts with          chosen by code,     think-first   plain code, no       timing, follow-ups
 job seeker,         source + date,      varied per person   then write    second model         with new facts, edits
 founder, future)    ready gate                                                                  and outcomes kept
```

The model only writes (stage 3). Everything that decides, varies or verifies is plain code, so it works the same on any model.

### Stage 1: Evidence pack (the single source of truth)

Each journey supplies an **adapter** that turns stored rows into an `EvidencePack`:

```
Fact: id, text, kind, source_url, seen_at, strength (1-3), quotable
kinds: role | org | recent_activity | work_sample | shared_background
       | company_signal | contact_reason | sender_story
```

- Adapters: `meet_people` (person_sources, fit evidence, links, GitHub context, team page), `job_seeker` (dossier, contact reason, hiring intent, sender career stories), `founder` (product, customer site, quotes). Moving `outreach_founder.facts_for` into this shape is the template.
- Strength is code, not model: recent (< 12 months) and specific (a named thing, a date or a number) scores higher than a title.
- **Ready gate.** A person needs at least one fact of strength 2 or more from a page that names them. Otherwise the draft status is `needs_context` with a plain reason, and the UI says so. We do not write a generic email. The trust research (section 1.5 of `trust-behavior-compliance.md`) asks for exactly this.
- The pack is saved with the draft (`evidence` snapshot). So "what was this email based on" is always answerable, and the UI can show it.
- No new paid calls. One optional **free** read of the person's own website (`links.website`), cached on the person, reusing `fetch_homepage` as founder outreach does. Needs a yes or no (section 12).

### Stage 2: Angle and shape (code chooses, so emails vary)

- **Angle** from the evidence and the journey. Examples:
  - Meet people: recent work question, shared background, pointer ask.
  - Job seeker: company signal plus one sender story, ask who owns this.
  - Founder: what I noticed, my guess at the need, one question.
- **Ask** matches the angle: a one-line reply, a short call, or who to talk to. One ask only.
- **Shape**: a pool of 6 to 8 structures, for example observation first, question first, shared-background first, two-liner. Plus greeting variants (`Hi Sara,` / `Sara,` / `Hello Sara,`), sign-off variants and subject styles.
- Shape is picked by a stable seed from the person id, then steered away from the user's last 10 shapes. Re-drafting the same person is stable. Different people differ.
- Length follows evidence and seniority: strong evidence means shorter. Target 50 to 90 words, shorter for follow-ups.
- "Regenerate" picks the next angle, not the same one again.

### Stage 3: Write (what makes it feel human)

Stages 1 to 3 produce a channel-free **message core**; section 7 explains how a channel renders it.

- **Think first, then write**, as founder drafts already do. The model answers short working fields from the pack: `hook_in_own_words`, `why_this_sender`, `the_ask`. Then it writes. Working fields are dropped before saving.
- **Voice card**, one small record per user, built by us (section 8): formality, typical sentence length, greeting and sign-off habit, phrases to avoid, regional spelling. It is passed to every write.
- Human touches that are allowed, because they are true:
  - A guess written as a guess ("my guess is", "I imagine").
  - A curiosity question about their work. No claimed feelings and no claimed experience.
  - One honest reason from the sender's own story or goal.
  - Contractions, short sentences next to longer ones, no tidy triplets.
  - The "where we found you" line (GDPR Art. 14, already on the trust list) written as a natural hook ("I found your page on X").
- **Not allowed:** fake typos, invented shared experience, invented admiration, "saw your post" without a source, pretending to be spontaneous.
- Each channel renders the same message core separately (section 7). The DM uses the second-best fact and a shorter shape.

### Stage 4: Check and repair (plain code)

Generalise `outreach_founder.check` into a shared checker, and port the useful rules of the linked cold-email skill (MIT) into code. Hard failures go back to the model with the reason, up to 3 tries. After that the draft is saved as `needs_edit` with the reason. It is never saved as if it were fine.

Hard rules:
- Placeholders, unrendered tokens, "Re:" on a first touch.
- Numbers, amounts, names, places, organisations not in the pack. Track-record claims ("teams like yours", "we helped").
- A line copied from a source (12 words or more), or a web address pasted in.
- Banned phrases: advert words plus AI tells ("I hope this finds you well", "reaching out", "I came across", "I'd love to", "delve", "passionate", "excited to"), exclamation marks, em-dashes.
- Exact greeting, word band, one ask, links within the send guard limit.
- Subject: 60 characters or less, not "quick question", no spam words, no all-caps.
- Opt-out line present (in varied wording, see section 12).

Soft score (shows as a warning, and triggers one rewrite when low):
- Sentence-length variety, count of sentences starting with "I" or "We".
- Repeated opening: first 6 words or structure id matching the user's last 20 emails.
- Replaces the 0.9 Jaccard with structure and opening fingerprints.

Every draft keeps `used_fact_ids`, so the UI can show "Based on" chips with the source link.

### Stage 5: Send and learn

- **Timing:** a suggested send time in the recipient's local business hours (from `person.location`, else the sender's), with jitter and never on the hour. The existing caps and scheduler stay as they are.
- **Follow-ups:** a follow-up must use a **fact not used before**, or a different ask shape. With nothing new it becomes a one or two line nudge. It never says "just checking in" or "circling back". Gaps grow (about 3 to 4 days, then 7). Research caps follow-ups at 2, so the user setting stays but we default to 2. The existing stop on reply or bounce stays.
- **Keep edits:** store the generated text and the final text. Classify the edit (shortened, dropped a phrase, changed opener, changed greeting).
- **Outcomes:** widen `person_outcomes` to `replied`, `meeting`, `useful`, one tap, labelled by the user (already proposed in `people-network-direction`).
- **First-party signals only.** We never read message bodies. `gmail.metadata` (headers only) is used just to notice replies, and Google Limited Use bars training on Gmail data.

## 6. Where it lives, and how a pipeline plugs in

### Which repo does what

| Repo | Role in outreach | Change |
|---|---|---|
| **inroad-api** | Owns people, sources, drafts, the guard and queue, Gmail, user settings, BYOK key resolution. The composition core, checker, governor, hand-off and routines live here | The bulk of the work |
| **inroad-agents** | Plans and runs dynamic pipelines (catalogue of sub-agents, plans, Projects, Ask Inroad, daily review) and proposes messages for approval | Small: `message_writer` delegates to the api's compose endpoint. Plans end with an `outreach_handoff` step. Follow-ups come from the governed `quiet_threads`. Honour the user's sending mode on approval cards |
| **inroad-intelligence** | Matches public signals to opted-in users with reasons | **None in v1.** Its output is a source of fresh facts and of "a new reason" for a second round. Verify in phase 0 how the api stores it |
| **inroad-sourcing** | Reads the outside world | None in v1. If phase 0 shows the facts are too thin, a richer person read goes here, not in the api |
| **inroad-web** | Settings, review screens | Settings for sending mode, routine and SOP. "Based on" chips. `needs_context` state. Run report |

Agents never write to user data directly. They call internal tools on the api with a per-user capability. The new tools follow that: `compose_outreach` (returns a message core and rendered channels, saves nothing) and `outreach_handoff` (draft the top people for a goal).

### How any pipeline plugs in

**The only requirement is to save people rows for the goal** (the `people` table, with `goal_id`, optionally `person_sources`, `why`, `fit_breakdown`). Meet people, founder and job seeker all do this already. A pipeline planned by agents at runtime already ends in a saver step (`match_saver`, the founder saver), so it qualifies without new code. The generic adapter then turns those rows into facts.

To improve on the generic facts, a journey adds an optional `outreach` entry to its `JourneySpec` (`app/journeys/spec.py`), next to `pipelines` and `run_kinds`:

```
outreach: facts adapter (dotted path), research run kind (what a routine starts),
          default angles, channels it supports
```

Leaving it out is allowed: the generic adapter and the default angles apply, and a routine skips the research step for that journey. The full checklist is in `outreach-integration-contract-2026-12-21.md`.

For a new **channel**: one renderer file plus one registry entry (section 7). For an agent-side pipeline: end the plan with the hand-off mission, or call `outreach_handoff` after the saver. Nothing else.

## 7. Channels as plug-ins

Today a draft is "an email and a LinkedIn DM, written together in one call", and a follow-up cannot start until both exist for the step before (`_ensure_can_draft`). `CHANNEL_VALUES` is a fixed pair. That coupling will break the first time a channel is added or one does not apply (a person with no email, a LinkedIn-only contact).

Split the engine in two:

- **Message core (channel-free):** the person, the chosen angle, the hook fact, the one ask, the voice card, and the facts used. This is stages 1 to 3 below. One core per person per step.
- **Channel renderer (one per channel):** turns the core into that channel's message, checks it against that channel's rules, and delivers it.

A channel is a small record plus a renderer:

```
Channel: id, audience (target | user), delivery (send | draft_only | manual_paste),
         limits (max chars, subject?, greeting and sign-off style),
         reply_detection (gmail_metadata | none | user_label),
         consent (user_sent_1to1 | opt_in_required | never_cold),
         own caps (extends send_guard), compliance lines (opt-out, source line)
```

- **Email:** subject plus 50 to 90 words, opt-out and source line, Gmail delivery, reply and bounce from metadata.
- **LinkedIn DM:** no subject, under 600 characters, a different hook (the second-best fact), manual paste with a deep link, reply is a one-tap user label. A connection note has a smaller limit; confirm it when we build it.
- **Warm intro:** a short note to the helper with a blurb they can forward unedited, and nothing about the target that the helper did not already know.
- **User nudges (SMS, WhatsApp, Telegram):** not an outreach renderer. They ask the user to approve or send ("3 drafts ready"). Built on the same drafts.

Rules that hold across channels:
- **One contact ledger.** A person is contacted once across all channels and goals (the `outreach_guard` and `contact_ledger` in `multi-goal-architecture`). A reply on any channel stops every later step.
- **Stagger, do not stack.** If a person gets an email and later a DM, they go on different days, and the DM does not repeat the email's hook.
- **Per-channel drafts are independent.** A step can exist for one channel only. A follow-up needs the previous step on the channel it uses, not on all channels.
- **Evidence and checks are shared.** The same fact rules and banned-phrase checks run in every renderer; each channel adds only its own limits.

Code: `app/outreach/channels/{email,linkedin,intro}.py`, each exposing `render`, `check`, `deliver`, `detect_reply`. `outreach_gmail.py`, `outreach_scheduling.py` and `send_guard.py` become the email channel's delivery, not rewritten. DB: `outreach_drafts.channel` stays a text column with the check list moved to the channel registry, so adding a channel is a code change plus no migration.

## 8. Sender voice without their emails

We cannot copy a voice we have never seen, so we build a **persona that fits the sender**, then let edits correct it:
1. **Day one:** derive the voice card from the profile summary, career-arc principles ("how the sender works"), goal text, seniority, location and language. Plain, direct, no flourish is the default.
2. **From the first sends:** every edit moves the card (drops phrases they delete, matches the length they keep). A few edits are enough to notice a consistent habit.
3. **Be honest in the UI:** "Edit freely. The next draft will sound more like you."

We say this plainly. It will not match someone's real voice at the start.

## 9. Measuring "does it feel human"

**Offline harness first, before any change ships.**
- Golden set: about 40 real people from existing local runs, across meet people, job seeker and founder (the local disposable databases already hold them).
- Compare old against new in a blind read: "would you send this?" and "does this sound like AI?" (Abdul, Talha, Ali, 3 raters).
- Automatic: check pass rate, retries per draft, distinct shapes and openings per 20 drafts, unsupported claims (target 0).
- Run on at least two models, since users bring their own.

**Live:** "sent as written" rate and edit size are the early quality signal. Reply rate is too slow to steer by: research puts cold reply at 0.5% to 3%, so tens of users sending about 10 a day need months to see a difference. Track positive-reply and negative-signal rate per prompt version, and roll a version back on negative signals.

## 10. Skills reviewed: what we take and what we reject

Two outside skills were read. Neither runs in the product. They are sources of rules, ported into our checker and angle tables, with the MIT licence noted where we copy wording.

**`borghei/Claude-Skills` cold-email (MIT): the main base.** We take:
- Subject checks: no unrendered tokens, no fake "Re:" on a first touch, short, not generic ("quick question"), no spam words or all-caps.
- One ask per email, phrased as a question. Under 150 words (ours is stricter, 50 to 90).
- No "just checking in" or "circling back". Every follow-up brings something new and is shorter than the last.
- Gaps between follow-ups grow (3 to 4 days, then 7). Optional breakup note.
- An opt-out line must exist.
- Personalization must connect to the reason for writing, not decorate it.
- Judge replies, not opens. Open tracking stays off.
We reject: its five to six step sequence (our cap is two follow-ups) and its B2B proof-point framing, which does not fit a person asking for advice.

**`rediumvex/hormozi-sales-cold-outreach-claude` (sales persuasion board): ideas only.** We take:
- **Shared background as an angle** (Cialdini "unity" and "liking"): only when a stored fact shows it.
- **A small first ask** (Cialdini commitment, Belfort's "ask for 10 minutes"): the first message asks for a one-line reply or a pointer, not a call.
- **Give something real first** (Cialdini reciprocity, Hormozi lead magnet): for meet people, a specific pointer or piece of feedback on their work, only if the sender truly has it.
- **Plain words** (Hormozi): short sentences, low reading level, added as a soft check.
- **New angle on every follow-up** (Cardone): already in the plan; the cap stays at two.
- **Direct statements over hedging** (Belfort): state facts plainly. Hedge only what is a guess.
- **Specific subjects** (Kennedy): short, about them, tied to one fact.
- **Reply handling** (Hormozi acknowledge, compliment, ask): later, to help draft a reply when someone answers. The user still sends it.
We reject, because they conflict with our research and rules:
- Volume (100 a day, 10x follow-ups, 30 messages).
- Problem, agitate, solve, urgency and scarcity, big claims.
- "We helped companies like yours" and guarantee offers.
- Looping past a "no" (a decline ends contact for 90 days).
- Asking the user questions before writing: the evidence pack replaces that.

## 11. Final build plan (revised after the review)

Nothing adds an env flag, migrations are additive, the bounce, cap and ramp code is not touched, and each phase ends with the existing tests green. The order proves value on the smallest slice first (meet people, email) and puts routines last, since they only wire things that already exist.

| Phase | Work | Done when |
|---|---|---|
| 0. Measure and agree (done 2026-12-21) | Coverage measured on three real searches. Baseline of stored drafts. Skill scripts, reply detection, intelligence path and Talha's numbers read. Findings kept locally; a final report comes at the end. The eval harness moved to phases 1 and 2 | Approval rule wording and the agents-side owner still to agree |
| 1. Evidence and compose (4 days) | `EvidencePack`, strength scoring, ready gate, generic adapter over `people`, `compose_outreach` internal endpoint, `based_on` and status in the draft API. Meet people first | A meet people draft cites stored sources. People with no strong fact come back `needs_context` |
| 2. Writer v2 (5 days) | Angles and shapes, think-first prompt, shared checker with repair, message core and channel split (email, LinkedIn). Agents' `message_writer` delegates to compose (small change on the agents side). Flag per journey | Golden set: 0 unsupported claims, varied shapes, raters prefer new over old on two models. Flag off gives exactly today's behaviour |
| 3. Other journeys (3 days) | Job seeker and founder adapters through `JourneySpec.outreach`. Founder's check moves into the shared checker. Retire the duplicate writers once parity is shown | One writer, three journeys |
| 4. Governor, settings, hand-off (5 days) | Follow-up governor (rounds, cool-off) behind `quiet_threads` and the draft path. User settings for sending mode and SOP, in the API and the web settings screen. Hand-off node and `outreach_handoff` tool. Slot assignment on the existing queue. Automatic mode with its conditions and audit log | A pipeline's people come back as ready drafts and a spaced queue. Manual scheduling behaves as before |
| 5. Routines (4 days) | `routines` and `routine_runs`, dispatcher, SOP validation, settings screen and run report, skip-the-global-review rule. Default off | A user who switches a routine on gets research, drafts and sends under their SOP at their time, and a report |
| 6. Learning and UI (3 days) | Edit capture, outcome labels, per-version metrics, voice card from edits, "Based on" chips, `needs_context` state | Edits stored, version metrics visible |
| 7. Documentation (1 day) | Turn this proposal into `docs/architecture/outreach.md` (current state) and finish the integration checklist | A new pipeline or channel can be added from the docs alone |

About 6 weeks for one person. The api engine, the web screens and the eval work can run in parallel after phase 0.

**Gate before each merge:** existing tests pass (bounce, cap, scheduling and reply tests included), the eval harness shows no regression, `/openapi.json` is regenerated and the web client rebuilt, the flag defaults off, and for anything touching agents the contract tests on both sides pass.

**Documentation rule (`CLAUDE.md`):** each phase updates `project-overview.md` and the architecture doc in the same change, so the next person is not reading a proposal.

**Main risks:**
- *Thin facts.* If phase 0 shows few strong facts, the work moves to research quality before writing.
- *Voice without the user's writing* is a persona at first. The UI says edits will tune it.
- *More model calls* (think, write, up to 3 repairs) cost the user's key. Cap at 4 per draft. Checks are code.
- *Model variety* (BYOK): the code checker is what makes weak models safe.
- *Agents-side coordination.* Two repos, two owners. Contracts are agreed in phase 0 and each side tested against the same fixtures.
- *Automatic sending* is the highest-trust feature. It ships last in phase 4, with its conditions, and only after the written rule changes.
- *Reply data is slow.* At beta volume, edit rate and sent-as-written are the early signals.

## 12. Open decisions

1. **Rule change:** approve rewording "nothing is sent without the person approving it" to include automatic sending turned on in settings. Needed in `CLAUDE.md` (all copies) and `project-overview.md` before phase 4. Also in `inroad-agents` `CLAUDE.md` ("sends wait for the user's approval").
2. **Agents contract:** confirm with the owner of the dynamic flow in inroad-agents that `message_writer` may delegate to the api's compose endpoint, that plans may end with an `outreach_handoff` step, and how approval cards behave when the user is in automatic mode.
3. **Talha's numbers:** the source for each current value (gap, ramp, bounce pause, contact window, follow-up cap). Where there is none, the research table in section 3 wins.
4. **Numbers to agree:** governor ceiling, cool-off length (90 days proposed), sends needed per step before the default may move, "approve 5 first" for new accounts.
5. **Opt-out and Art. 14 wording:** varied wording for job seeker and meet people, fixed legal text for commercial founder email. Counsel.
6. **Other skills:** only two were reviewed. None searched for.

## 13. Not yet verified

- **Not read:** Talha's open branch beyond `staging`, the web messages UI, `gmail_api.py` details, the job-seeker evidence index's path into outreach, the three Python scripts in the cold-email skill.
- **inroad-agents:** read the `CLAUDE.md`, catalogue and plan validator, journey playbooks, `message_writer` and its prompt, the daily review service and job, the tools in `connectors/inroad_api/tools.py`, and `docs/plans-2-7-status.md`. Not read: the executor, Projects, the planner and Concierge prompts, and the agents architecture proposal (it is not in the repo). These were read from the local checkout (branch `feat/job-seeker-api-search`), which may differ from `staging`.
- **inroad-intelligence:** read the README and file list only. How its matches reach inroad-api is unverified.
- **Code facts for inroad-api** are from `origin/staging` on 2026-12-21. Phase 0 covers every gap above.
