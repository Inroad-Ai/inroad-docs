# ADR 0011: The opportunity feed is a separate service that pulls public signals and matches them to opted-in users

Status: Accepted

## Context

IntroLee collects public, dated signals about companies (a hiring post, a
funding event, a launch). Turning those into per-user notifications requires
scoring every new signal against every opted-in user. That work is different
from research (public only, ADR 0001) and from account management, and it
should not force sourcing to hold user data or the API to run scoring loops.

## Decision

Matching lives in `introlee-intelligence`, connected by pull-based contracts.

- **Sourcing** exposes a public signal feed (`GET /v1/company-signals/feed`).
  Items are ordered by creation time and id and read with an opaque cursor.
  The response always returns a next cursor, so a consumer resumes exactly,
  including after an empty page.
- **Intelligence** pulls the feed, keeps its own copy of opportunities, and
  holds a minimal profile snapshot per opted-in user (ADR 0007). It scores,
  explains, caps, and stores matches and feedback. Every user table carries a
  user id and every query filters on it.
- **The API** pushes snapshots on opt-in or profile change, deletes them on
  opt-out or account deletion, pulls new matches by cursor into notifications,
  and forwards user feedback.
- **No cycles.** Intelligence never calls the API. Sourcing never calls
  anyone. All calls use service tokens with narrow scopes (ADR 0002).
- **Late rows.** Rows can commit out of order under concurrency, so the
  consumer re-reads from slightly before its cursor. Ingestion is idempotent
  by signal id and a re-read updates whether a signal is still current.
- **Deterministic first version.** Scoring is rule and word-overlap based,
  with no model call, and every match carries short human-readable reasons.
  A match must clear a threshold, there is a per-user daily cap, and a
  dismissal suppresses that company for that user.
- **Opt-in.** A user receives nothing until they enable the feed.

## Consequences

- Positive: a service that is down catches up from its cursor. No message
  bus or delivery guarantees are needed.
- Positive: scoring can change or later use a model without touching sourcing
  or the API.
- Positive: the reasons shown to the user are the same data used to score.
- Negative: three services cooperate on one feature, so contract changes
  need coordinated releases (callee first, ADR 0009).
- Negative: word-overlap scoring is coarse and will miss paraphrases. The
  explanation and feedback loop exist so it can be improved with data.
- Negative: intelligence stores a copy of public signals, which must be kept
  consistent with sourcing by the re-read rule.

## Alternatives considered

- **Match inside the API.** Avoids a service, but puts scoring loops and a
  copy of every signal into the user-data service.
- **Match inside sourcing.** Would require user profiles in the public-data
  service, breaking ADR 0001.
- **Push events over a message bus.** Adds infrastructure, and a consumer
  that is down loses events unless the bus is durable.
- **Model-based matching first.** Harder to explain and to test. Rules ship
  first, with room to add a model later.
