# Outreach engine

The outreach engine writes, schedules and sends messages to people at companies a user cares about. It works from sourced evidence, writes each message in code-checked form, and sends only through the user's own Gmail account. By default nothing is sent until the person approves it. The code lives in `introlee-api`.

## Principles

- **Evidence first.** A message may only state what a source supports. Each fact carries a source and a strength.
- **Code decides, the model writes.** Code chooses the angle and checks the result. The model returns one structured answer and is never trusted to follow the rules by itself.
- **Refuse rather than send something weak.** If a draft cannot pass the checks after repair attempts, the API refuses it instead of saving it.
- **The user stays in control.** Manual approval is the default. Automatic sending is an opt-in setting with strict conditions.
- **Safety is enforced at send time,** not only at draft time. Every path to a send goes through the same guard.

## Flow

```mermaid
flowchart TB
    people["People + sources + company dossier"] --> evidence
    evidence["outreach_evidence<br/>facts with source and strength<br/>status: ready, thin, needs_context"] --> writer
    writer["outreach_writer<br/>code picks the angle<br/>model returns one answer<br/>checker validates, repair, or refuse"] --> draft["Saved draft<br/>(email and LinkedIn text)"]
    draft --> decide{"Sending mode"}
    decide -->|manual| approve["Person approves<br/>(one, or a batch)"]
    decide -->|automatic| auto["outreach_auto rules<br/>decide and log"]
    approve --> guard
    auto --> guard
    guard["Schedule check and send guard"] --> gmail["Gmail, the user's account"]
    gmail --> replies["Reply and bounce check<br/>(message headers only)"]
    replies --> governor["outreach_governor<br/>whether and when to draft a follow-up"]
    governor --> draft
```

The Outreach Writer agent (`introlee-agents`) writes through the API's brief and submit routes. The checker is the gate, so an agent cannot save a message that fails it. See [Agents write the messages](#agents-write-the-messages).

## Packages

| Package or module | Job |
|---|---|
| `outreach_evidence` | Builds the evidence pack for a person (`GET /api/people/{id}/outreach-evidence`). Each fact has a source, a strength and a flag for whether it can be stated to the recipient. |
| `outreach_writer` | `compose_first_message`: chooses an angle, builds the prompt, asks the model for one structured answer, checks it, repairs it a limited number of times, then renders email and LinkedIn text from the same core message. |
| `journeys/*/spec.py` | Each journey declares a `Purpose`: who the sender is to the recipient and what one small ask looks like. Job seeker, meet people and a generic default exist. Founder keeps its own writer. |
| `services/outreach.py`, `services/outreach_gmail.py`, `services/outreach_scheduling.py` | Draft lifecycle, putting a draft in Gmail or sending it, and scheduled sends. |
| `services/send_guard.py` | The send-time safety checks. |
| `services/outreach_batch.py` | Approve several drafts at once, scheduled with spread-out times. |
| `outreach_auto` | Automatic sending rules and the decision log. A follow-up also needs its own switch (see [Automatic follow-ups](#automatic-follow-ups)). |
| `outreach_governor` | Pure rules for follow-ups. |
| `routines` | Optional nightly drafting. |
| `outreach_learning` | Remembers how the user edits drafts and feeds that back as style. |
| `services/reply_tracking.py` | Detects replies and bounces from message headers. |
| `services/sender_domain.py` | Checks whether a custom sending domain has the DNS records that mail filters expect. |

## Evidence

An evidence pack is a list of facts about a person, drawn from public pages sourced earlier, plus facts about their company from the dossier. Facts have a strength:

| Strength | Meaning | Example source |
|---|---|---|
| Specific | Quotable detail about their actual work | A public code profile quote that lists named repositories |
| Pointer | Points at something they did, without detail | A talk, event or article |
| Generic | Who they are and where they work | A role title on a company page |

The pack status follows from the strongest quotable fact: `ready` when at least a pointer exists, `thin` when only generic facts do, and `needs_context` when nothing can be stated. The sender's own reason for writing is never counted as evidence, because it cannot be presented to the recipient as something read about them.

## Writing and checking

The angle follows the strongest quotable fact:

| Angle | When | Behaviour |
|---|---|---|
| Work | A specific fact exists | Open on the named piece of work and say why the sender wants to talk |
| Pointer | Only a pointer exists | Name it as something the sender came across, never claim to have read or watched it |
| Intro | Only generic facts exist | Say plainly what was noticed and keep it short |

The model returns a structured answer (fact id, what was noticed, the ask, subject, message). A single checker then rejects an answer that has any of the following:

- numbers or praise the evidence does not support;
- text copied from a page;
- URLs or placeholders;
- stock phrases and unseen-work praise;
- an ask for a job, referral or money (the ask must be small);
- a length outside the allowed range.

A failed check is sent back to the model with the reason, a limited number of times. If it still fails, the API answers `422 draft_not_usable` and saves nothing. Email and LinkedIn text are rendered from the same core message, so they cannot disagree.

## Agents write the messages

Messages are written by the Outreach Writer agent in `introlee-agents`
(`app/agents/outreach_writer/`), for every journey and every way in: Ask, plans,
projects, the daily review, the app's Write button and the nightly routine. The api
supplies the evidence, the checker, the follow-up governor and the sending rules, as
tools and limits around it:

- `GET .../people/{p}/outreach/{n}/brief`: the evidence pack, the journey's purpose, the
  sender's background without name, email or phone, style examples from their edits and
  earlier messages.
- `POST .../people/{p}/outreach/{n}/submit` with `fact_id`, `subject`, `message`, `hold`:
  runs the checker, answers 422 with the reason, or renders email and LinkedIn, saves the
  draft and applies the sending mode. The sign-off is always the sender's. A sent draft is
  never overwritten.
- The checker also covers follow-ups and founder messages to customers agents saved.
- `hold: true` for anything shown with a Send card, which always waits for the person.
  Work without a card follows the sending mode.
- The Write button and the routine hand their draft run to agents; the api's own writer
  stays as the fallback when agents is off or fails, so drafting never stops.

Start a draft run for one person and read it back (`internal_agents.py`), with an optional
`angle` of up to 500 characters given to the writer as part of the sender's details.

## Automatic follow-ups

A switch of its own, `user_settings.auto_follow_ups` (default off, shown only in automatic
mode). A drafted follow-up is scheduled only when the governor, asked again at that moment,
says it is due; the first-message rules hold (strength 3 evidence, verified or published
address, no draft warning, 5 hand approvals); and the Gmail thread, read again just before,
shows no reply or bounce. A thread that cannot be read sends nothing. Every decision,
including each skip and its reason, goes to `outreach_send_log`. Migration `3d94521afb37`.

## Evidence chips and the batch screen

People lists, meet people and Review items carry an `evidence` badge (`status` of the pack
and the `strength` of the best quotable fact), computed from one read of their sources and
companies (`outreach_evidence/badge.py`). Review lets the person tick drafts and approve
them together through `POST /api/outreach/approve-batch`, with who was left out and why.

## Approval and sending

Sending mode is a user setting: `manual` (default) or `automatic`.

**Manual.** The person reviews a draft and either saves it as a Gmail draft, sends it, or schedules it. They can also approve a batch. A batch is scheduled through the same call as a single schedule, so every refusal that applies to one send applies to all. Refused items are reported back with reasons. Sends are spaced out so they do not leave in a burst.

**Automatic.** A draft is sent without a click only when every rule passes. Otherwise it waits for manual approval. The rules, in general terms:

- the goal is not a `general` one: there every message waits, because the words it is written from are a model's reading of the goal;
- it is a first message, or a follow-up when the person has turned on automatic follow-ups;
- the evidence is at the strongest level;
- the address is verified or published, not guessed;
- the draft has no warnings;
- the account has already approved a number of messages by hand.

Every automatic decision, sent or not, is written to `outreach_send_log` with a plain reason code, and the user can read it at `GET /api/outreach/auto-log`.

**Undo.** Gmail cannot take an email back, so the web app holds an approved send for ten seconds before it calls the API, with Undo on every screen. Closing the tab in that time drops the send unsent. The confirm step shows the address and the connected Gmail account.

**Stopping.** Settings lists every email waiting to go out, with who it is to and when, and each can be cancelled. Switching sending back to `manual` cancels what automatic sending had queued (turning off automatic follow-ups cancels queued follow-ups). Emails the person scheduled stay. A queued email counts as automatic while the send log has a `scheduled` entry for the same draft and time.

**Scheduling.** The database is the queue. A draft with a scheduled time is picked up by a cron that runs every minute and fans out one job per user with something due. A send is claimed before it starts and never repeated: if a send does not finish, the user is told to check their Sent folder rather than risking a second copy. Anything that stops a send (a reply, a bounce, a limit, a missed time) is written on the draft so it can be shown.

## Safety rules

The send guard runs on every send, scheduled or not. In general terms it:

- refuses addresses that bounced before, and guessed or unchecked addresses unless the person explicitly confirms a risky one;
- blocks anyone on the user's do-not-contact list, by address or domain;
- refuses emails with more than one link;
- limits follow-ups, whatever the user's chosen cadence says;
- applies a per-user cap on sends in any rolling day, with a slower ramp for a new sender;
- enforces a minimum gap between sends from one user;
- pauses sending when recent sends have bounced too often;
- does not email the same address from a second goal within a contact window;
- serialises decisions per user so two goals cannot both pass the same cap.

The numeric values are settings, not constants in docs. See [configuration.md](configuration.md) and the sending-safety group in [services/api.md](services/api.md).

Other protections:

- **Gmail scopes.** The connection requests compose and metadata access. It can create drafts and send, and it can read message headers to see replies and bounces. It cannot read message bodies.
- **Replies and bounces.** A cron checks watched threads. A reply ends the follow-ups and marks the person as replied. A bounce marks the address bad and counts toward the pause. Automatic replies are ignored. Anything still scheduled for that person is cancelled.
- **Draft warnings.** A draft that needs a look is never sent automatically.
- **Sender domain check.** For a custom domain, the API can check SPF, DMARC and DKIM through public DNS and tell the user what is missing. Gmail addresses need none of this.
- **Credentials.** The Gmail tokens are encrypted at rest and cannot be read back through the API.

## Follow-ups

`outreach_governor.next_step` is a pure function. Its decisions are `draft`, `wait` or `stop`. It stops on a reply or a closed thread, stops on a bounce, waits until a growing gap has passed, and requires a new strong fact for each follow-up, so a follow-up never repeats the first message. A strained mailbox takes a follow-up away from everyone and a paused mailbox stops them all. The user's cadence and the configured maximum are ceilings the governor cannot exceed. Follow-ups are drafted for the user to approve. They are sent automatically only when the person has turned on automatic follow-ups (see [Automatic follow-ups](#automatic-follow-ups)).

## Nightly routine

An opt-in setting. At the hour the user chooses, in their own time zone, the routine drafts first messages for the day's best fresh contacts up to the user's daily draft limit. A cron checks every few minutes, skips users who have not signed in recently, records the run before starting it so a night cannot run twice, and only writes drafts. Whether anything is sent still follows the sending mode.

## Learning from edits

When a user rewrites a draft body, the before and after text is kept (only real rewrites, a limited history). A few recent pairs are shown to the next draft as examples of the user's style. They are style guidance only, never facts. The user can read and clear what was learned through `/api/settings/learning`.

## User settings

All stored on `user_settings` and read and written through `/api/settings`:

| Setting | Meaning |
|---|---|
| `sending_mode` | `manual` or `automatic` |
| Follow-up cadence | `light`, `standard` or `aggressive`, bounded by the configured maximum |
| Routine | Enabled flag, hour, time zone, daily draft limit, last run time |
| `auto_follow_ups` | Off by default. Lets automatic mode send drafted follow-ups under the same rules |

## API surface

| Route | Purpose |
|---|---|
| `GET /api/people/{id}/outreach` | List drafts |
| `POST /api/people/{id}/outreach/{n}` | Start a draft run for position `n` (0 is the first message) |
| `GET /api/people/{id}/outreach/runs`, `/runs/{run_id}` | Progress and result of draft runs |
| `PATCH /api/people/{id}/outreach/{channel}/{n}` | Save an edited draft |
| `POST /api/people/{id}/outreach/gmail-draft/{n}` | Put the draft in Gmail drafts |
| `POST /api/people/{id}/outreach/send/{n}` | Send now |
| `POST` and `DELETE /api/people/{id}/outreach/send/{n}/schedule` | Schedule or cancel |
| `POST /api/outreach/approve-batch` | Approve and schedule many drafts |
| `GET /api/outreach/auto-log` | Automatic sending decisions, with who each was about |
| `GET /api/outreach/scheduled` | Every email waiting to go out, across goals |
| `DELETE /api/outreach/scheduled/{draft_id}` | Cancel one |
| `GET /api/connections/gmail/mailbox` | The account email goes out from |
| `GET /api/people/{id}/outreach-evidence` | Evidence pack |
| `GET /api/outreach/domain-check` | Sender domain DNS check |
| `/api/do-not-contact` | Manage the block list |

Agents can start a draft run for a person through the internal routes. That path uses the same evidence pack, writer and checker as the app, with an optional short angle passed in as part of the sender's details.

## Known limits

- Learning is from edits only. It does not yet learn from outcomes.
- Founder outreach keeps its own writer rather than the shared one.
- Reading replies is by Gmail headers only, never bodies.
