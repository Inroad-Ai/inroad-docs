# Security

This section explains how IntroLee is defended, how to deploy it safely, and how to report a problem. It is written for security researchers, deployers who self-host, and engineers reviewing the project before relying on it. IntroLee is not certified against any compliance standard, and these pages avoid implying otherwise: they describe controls that exist in the code and name the ones that do not.

## Index

| Page | Audience | What it covers |
| --- | --- | --- |
| [Overview](overview.md) | Researchers and reviewers | Threat model, authentication, tokens, encryption, SSRF protection, rate limiting, CORS, input validation, CI scanning, known limitations |
| [Hardening checklist](hardening-checklist.md) | Deployers | The settings and network choices that make a self-hosted deployment safe |
| [Reporting](reporting.md) | Everyone | How to report a vulnerability privately, what is in scope, what to expect |

## In one paragraph

Users sign in with a password or Google and receive a short-lived signed access token and a revocable refresh token. Services talk to each other with separate, short-lived, asymmetric service tokens, so the public-data service can verify callers without holding any secret that can mint tokens. Provider keys and OAuth tokens are encrypted at rest with a key that is independent of the login secret. Outbound fetches of arbitrary websites go through a single fetcher that blocks internal addresses. Sensitive routes are rate limited in Redis. CI scans for committed secrets and for known supply-chain malware on every change, and dependency updates are automated.

## Repositories

| Repository | Security-relevant role |
| --- | --- |
| `introlee-api` | Accounts, login, token issuing, encrypted credentials, outreach safeguards. The most sensitive service |
| `introlee-web` | Browser app. Verifies access tokens in middleware to gate pages |
| `introlee-sourcing` | Public-data crawler and API. Holds no user data and verifies service tokens on every route |
| `introlee-intelligence` | Matching service. Holds a minimal snapshot for opted-in users and verifies service tokens |
| `introlee-agents` | Agent runtime. Calls back into the API with service tokens |
| `introlee-admin` | Operator interface |
| `introlee-docs` | This documentation |

## Related policies

- [Data handling](../policies/data-handling.md)
- [Outreach and consent](../policies/outreach-and-consent.md)
- [Crawler](../policies/crawler.md)
- [Third-party services](../policies/third-party-services.md)

## Contact

Vulnerabilities go through the private advisory process in [reporting](reporting.md). For anything else, write to abdulmoiz3140@gmail.com or abdul.moiz@devweekends.com.
