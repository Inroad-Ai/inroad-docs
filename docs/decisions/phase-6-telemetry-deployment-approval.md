# Phase 6 telemetry deployment approval

Status: pending approval. This record must be completed before any deployment
sets `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `POSTHOG_PROJECT_API_KEY`, or
`NEXT_PUBLIC_POSTHOG_KEY`.

Phase 6 code is deliberately inert when these configuration values are absent.
This document does not itself approve sending data to either external service.

## Required decision (R5 / D6)

| Field | Required value |
| --- | --- |
| Decision owner | Name and role of the authorized product/security owner |
| Approval date | UTC date of approval |
| Sentry organization, project, and plan | Exact approved deployment destination; do not place DSNs here |
| PostHog organization, project, and plan | Exact approved deployment destination; do not place project keys here |
| Data residency, retention, and DPA review | Approved terms or the linked legal/security review |
| Scope | Error-only Sentry; allow-listed PostHog events listed below |

## Fixed data contract

- Sentry: error events only; tracing, profiles, request data, user objects, and
  local variables are disabled or removed before send.
- PostHog: `signup_completed`, `research_started`, `outreach_sent`,
  `dashboard_opened`, and authenticated `page_view` only.
- PostHog browser initialization occurs after a verified product identity is
  available. No anonymous browser identifier, route, URL, query string,
  referrer, DOM capture, session replay, prompt, completion, secret, email,
  or request body is permitted.

## Required staging evidence

Before production enablement, link or attach the following evidence here:

1. A controlled API and each worker error visible in the approved Sentry
   staging project, with no request or user data present.
2. Each API and browser product event visible in the approved PostHog staging
   project, containing only the approved identity and event name.
3. Confirmation that deployment secrets are stored separately per environment
   and never exposed through `NEXT_PUBLIC_*` variables except the explicitly
   approved public browser DSN/project key.

## Approval

| Owner | Date (UTC) | Sentry plan/project | PostHog plan/project | Staging evidence |
| --- | --- | --- | --- | --- |
| _Pending_ | _Pending_ | _Pending_ | _Pending_ | _Pending_ |
