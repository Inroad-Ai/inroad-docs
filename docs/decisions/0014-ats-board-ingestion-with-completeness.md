# ADR 0014: ATS job-board ingestion through provider adapters and a completeness verdict

Status: Accepted

## Context

Company job openings are best read from the public listing feeds of
applicant tracking systems (ATS), not scraped from marketing pages. Those
feeds differ in shape and pagination. A bigger problem is absence: if a job
disappears from a scan, it may be closed, or the scan may simply have been
partial. Marking real openings as closed misleads users, and keeping closed
ones open does too.

## Decision

Job boards are read through one adapter per provider, and a pure function
decides whether a scan may be trusted to prove absence.

- **Adapters.** Greenhouse, Lever, Ashby, Workable, SmartRecruiters,
  Recruitee, Workday, and iCIMS each have an adapter in
  `introlee-sourcing/app/ats/`, built on a shared template-method base. An
  adapter says how to read its provider, which fixed hosts it may contact,
  and how to identify and normalize one entry.
- **Detection.** A board is found when a company's own site links to a
  supported provider (`detector.py`). Only the provider's public listing
  interface is used.
- **Contained network access.** Adapters never open sockets or import an HTTP
  client. All traffic goes through the shared safe fetcher (ADR 0006),
  restricted to the adapter's own hosts. No URL taken from provider data is
  ever requested.
- **Completeness.** After each scan, `classify_scan` (`completeness.py`)
  receives facts about the listing: entries received, entries without ids,
  duplicates, malformed drops, over-cap, whether pagination reached an
  explicit end, any total the provider declared, and whether a later page
  failed. A scan is COMPLETE only with positive proof that the whole visible
  listing was received and every entry accounted for. Anything uncertain is
  INCOMPLETE.
- **Effect.** An incomplete scan still refreshes the jobs that were seen. It
  can never advance toward closing the ones that were not. The interface
  marks openings that may be stale by availability rather than hiding or
  closing them on weak evidence.
- **Budgets.** Each board scan has a budget for entries and text, so one
  large board cannot consume a run.
- **Refresh.** A scheduled job refreshes boards, and retention jobs remove
  old job descriptions.

## Consequences

- Positive: openings come from first-party structured data, not guessed from
  page text.
- Positive: a flaky provider cannot cause mass false closures.
- Positive: adding a provider means writing an adapter and its capability
  entry. Completeness rules are shared and table-tested with no network.
- Negative: conservative verdicts leave some closed jobs shown as open for
  longer.
- Negative: providers change their interfaces without notice, so adapters
  need monitoring and tests against recorded fixtures.
- Negative: providers without an explicit end marker or declared total can
  rarely reach COMPLETE.

## Alternatives considered

- **Scrape careers pages with the language model.** Works anywhere, but is
  slow, costly, and less accurate than structured feeds. It remains the
  fallback for sites without a supported ATS.
- **Treat any missing job as closed.** Simple, but wrong whenever a scan is
  partial.
- **A third-party jobs aggregator.** Rejected in favor of reading sources
  directly (ADR 0006).
