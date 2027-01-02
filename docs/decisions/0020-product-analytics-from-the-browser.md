# ADR 0020: Product analytics go from the browser to PostHog

Status: Proposed

## Context

Introlee needs to know which parts of the product people use: how many finish
setup, which journeys they pick, and whether they come back. Page view counts
do not answer this, because they do not follow an action or an account.

`introlee-web` does not send user data to a third party from the browser
without an ADR and a note in the privacy copy. Its page addresses can hold
one-time codes for email verification and password reset, so a tool that
collects addresses or page content by default is a risk.

## Decision

**The website sends ten named events to PostHog, and nothing else.**
`lib/analytics.ts` in `introlee-web` is the only place that sends them.

| Event | Label | Linked to the account |
|---|---|---|
| `signed_up` | method | No, random ID |
| `email_verified`, `logged_in` | method | Yes |
| `onboarding_started`, `profile_updated`, `resume_uploaded` | none | Yes |
| `onboarding_completed`, `goal_created` | journey | Yes |
| `goal_status_changed` | journey, status | Yes |
| `account_deleted` | none | No, random ID |

- **Fixed lists.** Event names, labels and label values are listed in code. An
  event with any other label or value is not sent, so names, emails, resume
  text and typed text have no field to travel in.
- **What goes with an event.** The Introlee account ID or a random ID, the
  environment (production, staging or development), and settings that tell
  PostHog not to look up a location and whether to keep a person record. No
  page address, referrer, cookie or token is sent.
- **Own request, not `posthog-js`.** The library adds page addresses and can
  record clicks and screens. A single `fetch` does what is needed.
- **Sent after success.** An event goes out once the action is confirmed. A
  blocked or failed send never affects the page.
- **Off by default.** Nothing is sent unless `NEXT_PUBLIC_POSTHOG_KEY` is set
  at build time. It holds the project key, which is public and can only send
  events. A personal API key never goes there.

**PostHog** is used because it groups events by account and shows funnels and
return visits without Introlee building storage and dashboards for them.

**The US region** is used because the PostHog project is there. The region is
part of the project, so the key works only with `https://us.i.posthog.com`.
The privacy policy names PostHog and the United States.

**Deletion requests are handled by a person, on request.**

1. Someone writes to a contact address in the privacy policy from the email on
   their account. The policy promises an answer within 30 days.
2. An operator finds the account ID for that email in `introlee-api`.
3. The operator deletes that person and their events in PostHog. PostHog
   removes the person first and clears the events later, in the background.
4. Only then is the account deleted, if that was asked for too. Events sent
   after the PostHog deletion are not covered by it.

Deleting an account in Settings does not delete its past events. The privacy
policy says so.

## Consequences

- Product questions can be answered without sending names, emails or text.
- PostHog receives the browser's internet address and browser type with each
  request, as any site does. Whether it stores the address with the event
  depends on "Discard client IP data" in the PostHog project settings. That
  setting is outside the code and should be on.
- After an account is deleted, its email no longer leads to an account ID, so
  its events cannot be found from an email. They stay under an ID that
  Introlee no longer links to anyone.
- Events with a random ID cannot be traced to a person, so they cannot be
  deleted on request.
- Counts are lower than the truth. Ad blockers stop events, and actions by the
  AI agent are not seen. A new Google account appears only as `logged_in`. The
  same setup sent from two browsers can count twice.
- A new event or label needs a code change and a check that the privacy policy
  still describes it.

## Alternatives considered

- **Send events from `introlee-api`.** Counts would be more complete and
  PostHog would not see the person's internet address. It puts an analytics
  call and dependency in the API's request path. Doing both would count
  actions twice.
- **`posthog-js` with its collection turned off.** Each default would have to
  be switched off and checked again on every upgrade. One missed setting could
  send a one-time code.
- **PostHog's EU region.** It keeps the events in the EU. It needs a new
  project and key, and changing later means setting both variables and
  updating the privacy policy. Past events would stay in the US project.
- **Page view counts only.** Vercel Web Analytics counts pages without an
  account, so it cannot show whether someone who started setup finished it.
- **Delete PostHog data together with the account.** It would need a personal
  API key with delete rights on the server and a retry when PostHog is down.
  It is the better choice if requests become frequent.
