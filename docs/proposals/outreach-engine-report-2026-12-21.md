# Outreach engine: report for the team

Status as of 2026-12-21. Branches named `feat/outreach-engine` in `inroad-api`
and `inroad-web`, `docs/outreach-engine-plan` here. Nothing is merged. The PRs
to `staging` are opened when the team has read this.

## What changed, in plain words

Before: each journey wrote its own outreach prompt. The model could invent
details, and a message did not say where its facts came from.

Now: every first message is built from facts we can show a source for. The code
picks the fact to build on, the model writes around it, and a checker rejects
the draft if it invents a number, praises work nobody saw, pastes page text,
uses a stock phrase, or asks for a job or money. A bad draft is repaired up to
three times, then refused instead of saved.

On top of that the user can choose, in Settings, how much runs without them:

- **Manual** (default): nothing is sent until they approve. They can approve a
  batch of drafts in one call.
- **Automatic**: a first message is scheduled on its own only if it rests on
  real work of the person's, the address is verified or published, the draft
  has no warning, and the user has approved five messages by hand. Each
  decision is logged and shown in Settings.
- **Daily drafting** (off by default): drafts are written at the hour and time
  zone the user picks, up to a daily limit.

Follow-ups are decided by a governor (no reply, no bounce, mailbox healthy, a
new fact to say, enough days since the last message). Edits the user makes to a
draft are remembered and shown to later drafts as style, never as facts.

## Where it lives

See `docs/architecture/outreach.md`. No new env variables. The existing send
ceilings still apply and a setting can never loosen them.

## What was checked

- inroad-api: the full suite passes on a fresh test database. Each phase got a
  code review and a security review; the findings were fixed (checker false
  positives, fact de-duplication, approval counting, routine rollback).
- inroad-web: typecheck, lint, 332 tests and a production build pass. The
  settings screens were not clicked through in a browser.
- Real model calls on about five real people: the messages stayed grounded and
  invented nothing. That is a small sample. Read a larger side-by-side before
  turning anything on for users.
- Phase 0 (30 percent of 23 real people had strong evidence, 39 percent usable,
  30 percent thin) is kept locally. It holds real people's public data and is
  not in any repo.

## Not done, and why

1. Follow-ups are never sent automatically.
2. The daily routine covers the job seeker's fresh contacts only, not met people.
3. Learning is from edits only. Learning from replies needs send volume first.
4. The founder journey still uses its own writer.
5. The agents side is not built: `message_writer` calling the api, an outreach
   hand-off tool, and approval cards in automatic mode. The contract is in
   `outreach-integration-contract-2026-12-21.md` and needs agreeing with the
   owner of `inroad-agents` before work starts there.
6. Sourcing keeps only a short page excerpt per person. A longer one would give
   the writer more to use. A separate, small change.
7. The web does not yet show evidence strength on people lists or a batch
   approve screen.
8. A `CLAUDE.md` rule changed: nothing is sent unless the person chose a mode
   that allows it (it used to say every message needs approval). Approved by the
   product owner, copied into the api and docs `CLAUDE.md` files.

## Merge order

`inroad-api` first (migrations `a7d3c5e19b24`, `b8e4d6f20c35`, `c9f5e7a31d46`),
then `inroad-web` (its client was regenerated, which also fixed fixtures that
had fallen behind the API), then this docs PR.
