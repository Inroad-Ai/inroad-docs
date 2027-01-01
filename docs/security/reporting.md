# Reporting a vulnerability

If you find a security problem in IntroLee, please tell us privately so that we can fix it before it is public. This page explains how, what is in scope, and what you can expect. The authoritative policy is [`SECURITY.md` in introlee-api](https://github.com/IntroLee-Ai/introlee-api/blob/HEAD/SECURITY.md), which covers every repository in the organisation; this page summarises it and adds guidance.

## How to report

Use GitHub private vulnerability reporting.

1. Open the affected repository's **Security** tab.
2. Choose **Report a vulnerability**.
3. Describe what you found, how to reproduce it and what you think the impact is.

Only the maintainers can see the report. Do not open a public issue, pull request or discussion for a vulnerability, and do not post details publicly before a fix ships.

If you cannot use GitHub for some reason, write to abdulmoiz3140@gmail.com or abdul.moiz@devweekends.com with a short note asking for a private channel. Do not put exploit details in the first message.

## Per-repository links

Each repository carries a short `SECURITY.md` that points to the same process.

| Repository | Policy file | Report here |
| --- | --- | --- |
| `introlee-api` | [SECURITY.md](https://github.com/IntroLee-Ai/introlee-api/blob/HEAD/SECURITY.md) | [Advisories](https://github.com/IntroLee-Ai/introlee-api/security/advisories/new) |
| `introlee-web` | [SECURITY.md](https://github.com/IntroLee-Ai/introlee-web/blob/HEAD/SECURITY.md) | [Advisories](https://github.com/IntroLee-Ai/introlee-web/security/advisories/new) |
| `introlee-sourcing` | [SECURITY.md](https://github.com/IntroLee-Ai/introlee-sourcing/blob/HEAD/SECURITY.md) | [Advisories](https://github.com/IntroLee-Ai/introlee-sourcing/security/advisories/new) |
| `introlee-intelligence` | [SECURITY.md](https://github.com/IntroLee-Ai/introlee-intelligence/blob/HEAD/SECURITY.md) | [Advisories](https://github.com/IntroLee-Ai/introlee-intelligence/security/advisories/new) |
| `introlee-agents` | [SECURITY.md](https://github.com/IntroLee-Ai/introlee-agents/blob/HEAD/SECURITY.md) | [Advisories](https://github.com/IntroLee-Ai/introlee-agents/security/advisories/new) |
| `introlee-admin` | [SECURITY.md](https://github.com/IntroLee-Ai/introlee-admin/blob/HEAD/SECURITY.md) | [Advisories](https://github.com/IntroLee-Ai/introlee-admin/security/advisories/new) |
| `introlee-docs` | [SECURITY.md](https://github.com/IntroLee-Ai/introlee-docs/blob/HEAD/SECURITY.md) | [Advisories](https://github.com/IntroLee-Ai/introlee-docs/security/advisories/new) |

A report filed against the wrong repository is fine. We will move it.

## What to expect

- An acknowledgment within 2 business days.
- A fix or a mitigation plan within 7 days, depending on severity.
- When a fix ships, the advisory is published and you are credited, unless you ask not to be.

Only the latest commit on the default branch receives security fixes. There are no maintained release lines yet.

## Scope

In scope:

- All IntroLee repositories, and the boundaries between them, including the service tokens that `introlee-api` uses to call `introlee-sourcing` and `introlee-intelligence`.
- How the code uses Postgres, Redis, Gmail OAuth, enrichment connections, the scraping API and the language-model providers.
- The crawler's behaviour toward third-party sites, including any way to make it reach an internal address.

Out of scope:

- The third-party services themselves (Google, enrichment vendors, the scraping vendor, language-model providers). Report those to the vendor.
- Findings that need a deployer to ignore the [hardening checklist](hardening-checklist.md), such as a database exposed to the internet with a default password.
- Denial of service by sheer volume, and social engineering of maintainers.
- Missing best-practice headers with no demonstrated impact.

## What we treat as most serious

These are the classes the maintainers rank highest, so an accurate report of any of them gets priority.

| Class | Why it matters |
| --- | --- |
| Missing per-user filter on a data query | There is no database row-level security, so the application code is the only barrier between users |
| Exposure or derivation of the signing secret, the encryption key or the service-token private key | The three are independent on purpose. If one can be derived from another, or any is exposed in a log, response or committed file, it is critical |
| Service boundary leaks | `introlee-sourcing` must never receive user data, and `introlee-intelligence` only an opted-in snapshot. Both must refuse requests without a verified service token |
| Uploaded files written to storage | Resumes are processed in memory and must never be persisted |
| SSRF or robots bypass in the crawler | It would let a request reach internal networks or ignore a site owner's wishes |

## Guidance for researchers

- Test against your own deployment or local instance. Do not run scans or load tests against any hosted instance operated by someone else, and do not access data that is not yours.
- Stop as soon as you have shown the issue. Do not download other users' data, keep it, or share it.
- Include versions or commit hashes, request and response samples, and any proof-of-concept needed to reproduce.
- Tell us how you would like to be credited, or that you would rather not be.

## If you found a leaked secret

If you find a real credential in a repository or its history, report it privately in the same way. Please do not use it, even to confirm that it works. We will rotate it. Values that look like secrets in CI files or tests are placeholders for test runs; if in doubt, report and we will say so.

## Contact

abdulmoiz3140@gmail.com or abdul.moiz@devweekends.com, for questions about this policy only. Do not send vulnerability details by email unless asked.
