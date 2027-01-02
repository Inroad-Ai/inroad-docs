# ADR 0001: Separate services, each with its own schema and no cross-service foreign keys

Status: Accepted

## Context

Introlee does several unrelated kinds of work: it holds user accounts and
private data, it reads the public web, it matches public events to users, and
it runs agents. These have different failure modes, different load, and
different privacy rules. The public-web work in particular must never hold
anything that identifies a user, because its results are shared across every
user.

A single application with one database would let any code join any table. That
makes the privacy rule above a matter of discipline instead of structure.

## Decision

Introlee is split into services, each owning its own code, process, and data:

| Service | Owns |
|---|---|
| `introlee-web` | Screens only. Talks to the API and nothing else. |
| `introlee-api` | Users, auth, profiles, saved companies, outreach, the only public API. |
| `introlee-sourcing` | Everything that reads the outside world. Public data only. |
| `introlee-intelligence` | The opportunity feed: matching public signals to opted-in users. |
| `introlee-agents` | Goals, plans, agent runs, memory, conversations. |

Rules that hold the split together:

- Each service has its own database or schema and its own migrations. The
  sourcing tables live in a dedicated `sourcing` schema (see
  `app/models/base.py` in `introlee-sourcing`, which sets the metadata schema).
- No foreign key crosses a service boundary. Foreign keys exist only between
  tables of the same service. Identifiers from another service (a user id, a
  company domain) are plain values, not references.
- No service reads another service's tables. Data moves over HTTP, through
  the callee's documented routes.
- `introlee-sourcing` stores no `user_id`, resume, or profile text. It is called
  by a service, never by a person.
- The browser only calls `introlee-api`.

## Consequences

- Positive: the privacy boundary is structural. A bug in sourcing cannot leak
  a resume because sourcing never has one.
- Positive: each service scales, deploys, and fails independently. A sourcing
  outage degrades research but does not stop sign-in or saved data.
- Positive: services can share a Postgres cluster in development (separate
  databases) and still be separable in production.
- Negative: no joins across services, so features that combine private and
  public data are composed in `introlee-api` after separate calls.
- Negative: referential integrity across services is by convention. A deleted
  user must be propagated explicitly (for example, the profile snapshot in the
  intelligence service has an explicit delete route).
- Negative: more processes to run locally. A single script starts them all.

## Alternatives considered

- **One monolith with one database.** Simplest to run, but any module could
  read any table, and the "public data holds no user data" rule would depend
  on code review alone.
- **Shared database with per-service schemas and cross-schema foreign keys.**
  Gives integrity checks, but couples deploy order and migrations of
  unrelated services and makes it easy to start joining private and public
  rows.
- **Message bus between services.** Considered heavier than needed. Plain
  HTTP with cursors (see ADR 0011) lets a service that was down catch up
  without extra infrastructure.
