# ADR 0012: Outreach safety model: grounded drafts, user control, and a send guard

Status: Accepted

## Context

Introlee drafts personal messages to people a user wants to meet and can send
them through the user's own mailbox. Two risks follow. A draft can state
something false or generic, and a send can be wrong, repeated, unwanted, or
harmful to the user's sender reputation. The user must stay in control, and
the code must hold even when the model misbehaves.

## Decision

Safety is layered, and each layer is code rather than prompt text.

**Grounding**
- An evidence pack is built per person (`outreach_evidence`). Each fact has a
  source and a strength level, and the pack has a status: ready, thin, or
  needs context. The sender's own stated reason is never quotable as a fact
  about the recipient.
- The code chooses the angle. The model returns a structured answer
  (`outreach_writer`) naming the fact it used.
- One checker rejects invented numbers or praise, pasted page text, URLs,
  placeholders, stock phrases, and asks for a job, referral, or money. A
  failing draft is repaired a bounded number of times and then refused
  rather than saved.

**User control**
- Sending mode is a per-user setting stored in the database. Manual is the
  default. Automatic sending is opt-in.
- Automatic sending is allowed only for a first message with strong
  evidence, a verified or published address, no draft warnings, and a
  minimum history of drafts the user approved by hand. Follow-ups stay
  manual. Every automatic decision, including refusals and their reasons,
  is written to a log the user can read.
- Daily drafting routines are opt-in and default off. They only write drafts.
- A user setting can tighten an operator ceiling but never loosen it.

**Send guard**
- Send decisions for one user are serialized with a database advisory lock,
  so two goals cannot both pass a cap or window at once.
- A do-not-contact list and a contact ledger are checked before every send.
- Operators set ceilings and spacing through configuration. A bounce pause
  stops a mailbox that is producing bounces.
- Send jobs run with `max_tries=1` so a retry cannot send a second copy.
- A follow-up governor is a pure function over reply, bounce, close, mailbox,
  and new-evidence state. It decides whether and when a follow-up is drafted,
  within the user's and operator's limits.

**Learning**
- The user's edits to a draft are kept as before and after pairs and shown to
  later drafts as style guidance, never as facts.

## Consequences

- Positive: a fact the system cannot source cannot appear in a message, and
  the refusal is visible as "needs context".
- Positive: unsafe sends are blocked by deterministic rules that are easy to
  test, including pure functions for the governor and auto-send gate.
- Positive: the user can audit what automatic sending did and why.
- Negative: some drafts are refused or marked thin, which costs coverage.
- Negative: conservative gates mean automatic sending applies to a minority
  of messages. This is intended.
- Negative: serializing sends per user adds lock contention, bounded by one
  user's own activity.

## Alternatives considered

- **Prompt-only safety.** Cheap, but not enforceable, and models ignore
  instructions.
- **Fully automatic sending by default.** Rejected, since mistakes are
  public and hard to undo.
- **Flat follow-up count.** Simple, but ignores replies, bounces, and new
  information. A governor with the flat limit as a ceiling does both.
- **Environment flags for user choices.** Rejected. User choices belong in
  the database and settings screen, and the environment holds operator
  ceilings only.
