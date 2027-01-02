# ADR 0007: Send the minimum across service boundaries, and refuse the rest on both sides

Status: Accepted

## Context

The API knows who a user is. Sourcing and intelligence do work that benefits
from knowing a little about the user (what roles they want, where) but must
not become stores of personal data (ADR 0001). A rule enforced only by the
sender is one bug away from failing.

## Decision

Calls from the API to other services carry only the fields the callee needs,
and the callee validates and refuses anything more.

- **Research.** The API sends a company domain and a request id.
- **Discovery.** The API sends a short list of target roles, a short list of
  generic skill terms, a city, and a remote flag. List lengths and string
  lengths are capped.
- **Sender side.** Text that looks like an email address, URL, profile link
  or phone number is dropped before sending.
- **Receiver side.** Sourcing's request schema independently rejects any
  criteria field that matches identifying patterns or contains characters
  outside a small allowed set (`app/schemas/company_discovery.py`). The caller
  must generalize before asking.
- **Saved companies.** Filtering out companies a user already saved is done
  by the API after discovery returns. The saved list is never sent.
- **Opportunity feed.** The profile snapshot sent to intelligence holds target
  roles, skills, location, work preference, followed domains, years of
  experience, and excluded countries. It holds no resume text, work history,
  contact details, or name. Opting out or deleting an account deletes the
  snapshot and the user's matches and feedback.
- Every table that holds user data in a service filters by user explicitly in
  its queries. That filter is the authorization boundary, not a convenience.

## Consequences

- Positive: the public data store stays public. Its results can be shared
  across users without per-user filtering.
- Positive: a bug on either side alone does not leak identifying text.
- Negative: matching quality is limited to coarse inputs. Fine-grained
  ranking against the full profile happens in the API, after retrieval.
- Negative: two validators must be kept in agreement when fields change.
  Contract tests should cover both sides.

## Alternatives considered

- **Send the full profile and let the callee ignore what it does not need.**
  Rejected, since it makes every callee a processor of personal data.
- **Trust-the-caller validation only.** Rejected. Defense in depth is cheap
  here, and the refusal doubles as a contract test.
- **Pseudonymous user ids with per-user searches in sourcing.** Rejected.
  Per-user state in sourcing would break the shared-public-data model.
