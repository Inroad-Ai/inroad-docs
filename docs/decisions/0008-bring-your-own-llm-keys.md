# ADR 0008: Users can bring their own LLM and enrichment keys

Status: Accepted

## Context

Several features call language models on behalf of a user: outreach drafts,
the concierge, the planner, and writer and reader roles in the agents
service. Self-hosters and users may prefer a particular provider or want
calls billed to their own account. Contact enrichment providers are likewise
account-based. At the same time, some work must be predictable and must not
depend on what a user configured.

## Decision

Per-user provider credentials are supported, scoped to a fixed set of
purposes, and stored encrypted.

- **Fixed purposes.** A user may redirect only these request-scoped calls to
  their own key: outreach drafting and the agent roles (concierge, planner,
  writer, reader). The set is enforced by a database CHECK constraint, so
  adding one is a code change plus a migration, not a silent widening
  (`introlee-api/app/models/llm_assignment.py`).
- **Per-purpose assignment.** An assignment names a provider and model for
  one purpose and one user. Removing it returns that purpose to the platform
  default.
- **Platform-only work.** Resume parsing always runs on the platform key.
  Sourcing's research extraction uses operator-configured keys, never user
  keys, because its results are shared public data (ADR 0001).
- **Encryption at rest.** Credentials are encrypted with Fernet, using a key
  that is independent of the JWT secret and never derived from it
  (`app/core/crypto.py`). Decryption failure raises a specific error and
  never echoes the stored value.
- **Provider interface.** Each service has its own provider abstraction, with
  no runtime import between services. The API supports several providers
  behind one base class. The agents service resolves a key per role through
  an injected resolver, so tests and operators can supply their own.
- **Enrichment keys.** Apollo and Hunter keys are user-supplied and kept as
  connections with encrypted fields, the same way.
- **Planner fallback.** If no key is available or the model fails, the
  planner falls back to a default plan, so a missing key degrades a goal
  instead of stopping it.

## Consequences

- Positive: operators are not forced to underwrite every user's model usage.
- Positive: a leaked database dump does not expose provider keys without the
  separate Fernet key.
- Positive: shared public data is never produced with a user's key.
- Negative: behavior varies with the model a user picks. Prompts and output
  checks have to be robust across providers.
- Negative: key handling adds surface (storage, validation, deletion) that
  must be audited. Keys should never be logged or returned by the API.
- Negative: losing the Fernet key makes stored credentials unrecoverable.

## Alternatives considered

- **Platform key only.** Simplest, but ties usage and provider choice to the
  operator for every deployment.
- **Allow user keys for any call.** Rejected. Shared public extraction and
  resume parsing would vary by user and could not be cached or compared.
- **Store keys in the browser and send them per request.** Avoids server-side
  storage, but background jobs (drafting, scheduled reviews) run when the
  browser is closed.
