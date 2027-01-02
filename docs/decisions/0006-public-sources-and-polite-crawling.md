# ADR 0006: Public data sources only, and polite, identifiable crawling

Status: Accepted

## Context

Introlee's research depends on reading the public web: company sites, public
job boards, public registers, and open feeds. Site owners did not agree to
be read by us, so the crawler has to be a good citizen. Fetching arbitrary
user-influenced URLs from a server is also a classic source of server-side
request forgery.

## Decision

Only public data is collected, and every fetch goes through one hardened,
identified, rule-respecting path.

- **Public sources.** Company pages, public job-board APIs, open registers
  and feeds (the intake jobs under `introlee-sourcing/app/jobs/`), and public
  people information published on a company's own pages. No logins, no
  form submissions, no scripts run on a target site, no following links to
  other sites. The crawler documents this in its public policy
  ([crawler policy](../policies/crawler.md)).
- **Identity.** One module defines the crawler's product token and
  User-Agent, which links to a page describing the crawler and how to block
  it. The HTTP header and the robots.txt token come from the same constant
  so they cannot drift (`app/net/identity.py`).
- **robots.txt.** Evaluated with a standard parser following RFC 9309 group
  selection and longest-match rules. An explicit disallow stops the crawl.
  Rules are re-checked when a redirect lands on another host. A crawl-delay
  that is longer than the crawler is willing to wait means the site is
  skipped, not hammered. Pages that robots disallows are never sent to the
  third-party rendering service either.
- **SSRF containment.** All hostname resolution happens in one module that
  denies private, loopback, link-local, and cloud-metadata addresses.
  Redirects are followed manually with a bound, and ATS adapters can only
  talk to their provider's fixed hosts (`app/net/ssrf.py`,
  `app/net/fetcher.py`).
- **Bounded volume.** Page counts, parallelism, timeouts, and response sizes
  are limited per company per visit. Results are reused rather than refetched.
- **People data.** Only names and titles published on a company's own pages,
  with the source page recorded. No guessing of email addresses. Records are
  retained for a limited time, and a removal request is honored and
  remembered as a one-way fingerprint so the person is not collected again.

## Consequences

- Positive: site owners can identify, understand, and block the crawler.
- Positive: one choke point makes SSRF defenses reviewable.
- Negative: some data is unreachable (sites that disallow us, pages behind
  logins). Coverage gaps are reported as unknown (ADR 0005).
- Negative: the DNS check and the connect are separate steps, so a very fast
  rebind between them is narrowed but not eliminated. The module documents
  this limit.

## Alternatives considered

- **Scraping logged-in or gated sources.** Rejected. It violates site terms
  and creates legal and trust risk.
- **Ignoring robots.txt for "public" pages.** Rejected. Public is not the
  same as permitted for automated reading.
- **A general-purpose HTTP client per module.** Rejected, since each module
  would need its own SSRF and robots handling.
- **Guessing contact emails.** Rejected in favor of published addresses and
  user-supplied enrichment keys (ADR 0008).
