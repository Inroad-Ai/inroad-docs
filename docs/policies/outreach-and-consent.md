# Outreach and consent

Introlee helps a job seeker write to people at companies they are interested in. It is a drafting and sending assistant for one person's own mailbox. It is not a bulk mailer. This page lists the safeguards the code applies so that outreach stays personal, low volume, reviewable and easy to stop. The limits described here are configuration, and a deployer can tighten them. The exact numbers are in `introlee-api/app/core/settings.py` and are not promised as stable.

## What Introlee does and does not do

- Emails are sent from the user's own connected Gmail account, never from a shared Introlee sender. Introlee uses its own dedicated sender address only for account emails such as verification and password reset.
- Every outreach message is a draft first. In the default mode (`manual`) each message is sent only after the user reviews it and presses send or schedules it.
- A user can opt in to an `automatic` mode where rules decide that a drafted first message goes out. Even then, every decision (sent, scheduled, held, and why) is written to a visible log, and all of the send guards below still apply.
- Introlee does not buy or trade contact lists, and it does not guess people's email addresses on the public-data side. A contact address comes from the company's own published pages, or from an enrichment provider the user connected with their own key.

## Safeguards in the send path

Every journey that sends email goes through one function, `check_and_record` in `app/services/send_guard.py`, before anything leaves. It checks, in this order:

| Check | What it does |
| --- | --- |
| Do-not-contact | Refuses an address or a whole domain on the user's do-not-contact list |
| Address trust | Refuses an address that bounced before. Refuses guessed or unchecked addresses unless the user explicitly insists on a risky one |
| Message shape | Refuses a message with several links, which is a common spam signal |
| Follow-up limit | Refuses more than a small number of follow-ups to one person |
| Contact window | Refuses to email the same address from a second goal within a window, so one person is not contacted twice by different campaigns |
| Bounce pause | Pauses all sending when several recent emails bounced |
| Minimum gap | Refuses a send too soon after the previous one. Bursts look like spam |
| Daily cap | Caps emails per rolling 24 hours |
| Slow start | A new sender is capped lower for the first weeks, then moves to the normal daily cap |

The check, the ledger entry and the send commit together. If the send fails the ledger entry is released, and a send is claimed before it starts so a crash does not cause a duplicate. If a scheduled send never finishes, the user is told to check their Sent folder instead of risking a second copy.

Scheduled sends are held in the database, not in memory. A send may be scheduled only a bounded time ahead, and a send that sat overdue past a day is not sent, because the moment the user chose has passed.

### Do-not-contact list

Users add an email address or a whole domain at `/do-not-contact`. Values are normalised to lowercase and validated. The list applies across every goal the user has. Removing an entry is also supported. The list belongs to the user, so it protects the user's own recipients; it is not a global suppression list across all Introlee users.

## Opt-out line

The first message includes a plain-language line telling the recipient they can say it is not relevant and the sender will not write again. The text is added automatically unless the draft already contains an equivalent. Introlee sends through the user's own mailbox, offers a check that the user's own sending domain has SPF, DKIM and DMARC set up, and the code adds no tracking pixels or tracked links.

Because messages are personal email from the user's own address, the recipient's reply is the opt-out channel. The user is responsible for honouring it; the product helps by stopping follow-ups automatically (below) and by providing the do-not-contact list for the user to record the request.

## Replies, bounces and stopping follow-ups

A background job reads message headers only (the `gmail.metadata` scope) on threads the user sent, for a limited number of days:

- A reply marks the person as replied. That ends follow-ups, and anything still scheduled for them is stopped. Automatic replies are ignored.
- A bounce marks the address as bad so it is never written to again, counts toward the bounce pause, and stops anything scheduled.
- A person the user marks as closed, or a company marked responded, interviewing, rejected or closed, also ends the thread.

Follow-ups are decided by the "governor" (`app/outreach_governor/rules.py`): there is a hard ceiling on follow-ups, the gaps between them grow, each follow-up needs fresh material rather than a repeat, and a strained mailbox gets fewer while a paused one gets none.

## Review and honesty

- Drafts are grounded in facts gathered for that person and company. The evidence used is recorded with the draft so the user can see why a line was written.
- The user edits the draft before it is sent. Edits are saved and used to learn the user's tone, and the user can clear what was learned from settings.
- Emails are written from the user's own profile, so the user's real name and real background appear. The product is not designed to impersonate anyone.
- A daily "review" and nightly routine only draft. Neither sends without approval unless the user chose automatic mode.

## Enrichment and opted-out contacts

Contact lookups run on the user's own Apollo, Hunter or similar key and count against a monthly cap per user. In the people-finding search, if an enrichment provider answers that a contact has opted out of its data (HTTP 451), Introlee treats the contact as opted out and does not use a result for them.

## Provider terms and your responsibilities

Gmail is used under Google's API terms and the Gmail limited-use requirements: Introlee requests the narrowest scopes it can, reads no message bodies, and uses mailbox data only to run the user's own outreach. Users and self-hosters remain responsible for complying with the law that applies to their email (for example anti-spam laws in the places they write to) and with the terms of Google and each enrichment provider. Introlee's safeguards reduce risk. They do not make unlawful use lawful.

If you received an email that was sent with Introlee and you want it to stop, reply to the sender, who controls the mailbox. If you cannot reach them or you suspect abuse, write to abdulmoiz3140@gmail.com or abdul.moiz@devweekends.com.

## Related

- [Data handling](data-handling.md)
- [Third-party services](third-party-services.md)
- [Security overview](../security/overview.md)

## Quick reference for users

| I want to | How |
| --- | --- |
| Never email a person or company again | Add the address or domain to your do-not-contact list |
| Stop automatic sending | Switch the sending mode back to manual in settings. Drafts then wait for you |
| Stop a scheduled email | Cancel the draft's schedule before it is due |
| Remove my stored credentials | Disconnect Gmail or the provider in connections, which deletes the stored tokens and keys |
| Reset what the product learned from my edits | Clear learning in settings |
