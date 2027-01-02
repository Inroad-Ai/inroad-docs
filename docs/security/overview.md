# Security overview

This page describes who Introlee defends against and the controls the code implements, with the file where each one lives. It ends with the limitations we know about, because a reviewer should not have to discover them. Introlee has no compliance certification, and nothing here should be read as one.

## Threat model in plain words

Introlee holds an account, a résumé-derived profile, saved contacts, drafts of emails, and credentials that let it act on a user's behalf (a Gmail connection and optional provider keys). It also runs a crawler that fetches pages from the open internet on request. That leads to the following concerns, in rough order of severity.

| Threat | Who | What we protect |
| --- | --- | --- |
| One user reading or changing another user's data | A signed-in user | Per-user data isolation |
| Account takeover | An outsider guessing, stuffing or phishing | Passwords, sessions, verification and reset flows |
| Theft of stored credentials | Someone with a database copy or a backup | Gmail tokens and provider keys |
| A stolen or forged service call | Someone on the network between services | Service-to-service authentication |
| The crawler used as a proxy into a private network (SSRF) | Anyone who can influence a URL | Internal networks, cloud metadata |
| Abuse of paid or sensitive features | Scripts, bots | Cost, mailbox reputation, other people's inboxes |
| Supply-chain compromise | A malicious dependency or commit | The build and the repositories |

Not defended against: an attacker who controls the host or the secrets of a running deployment, a malicious operator, and a compromised third-party provider. Users who bring their own provider keys trust those providers.

## Architecture in one picture

```
browser ──> introlee-web ──> introlee-api ──signed service token──> introlee-sourcing
                              │      └──signed service token──> introlee-intelligence
                              └──────signed service token <──── introlee-agents
                              │
                      Postgres + Redis
```

The browser only ever talks to the web app and the API. The other services accept no user credentials. They accept only service tokens, and `introlee-sourcing` receives no user data at all.

## Authentication of users

| Control | Implementation |
| --- | --- |
| Password storage | bcrypt with a per-password salt (`app/core/security.py`). Passwords are truncated to bcrypt's 72-byte input limit up front so hashing and checking agree |
| Password rules | A minimum and maximum length are enforced by the request schema |
| Email verification | Login is refused until the address is verified through a single-use link that expires |
| Reset links | Single-use and short-lived. Resetting or changing a password revokes every refresh token for that user |
| No account enumeration at login | A wrong password, an unknown address and a Google-only account return the same error |
| Google sign-in | Authorization-code flow on the server. The client secret never reaches the browser, and the OAuth `state` is a signed token with a short expiry |
| Rate limits | Login, signup and emailing endpoints are limited per IP and per address (see below) |

## Tokens and sessions

| Token | Form | Lifetime | Notes |
| --- | --- | --- | --- |
| Access token | JWT, HS256, signed with `JWT_SECRET` | 15 minutes | Claims are subject, type and times. The verifier requires `type == access`, so other tokens signed with the same secret cannot be used as an access token |
| Refresh token | Opaque random string | 7 days | Only its SHA-256 hash is stored, so a database leak does not yield usable tokens. It can be revoked, and logout revokes it |
| Email and reset tokens | Opaque random string | 24 hours and 1 hour | Stored hashed, single use |
| OAuth connect state | Signed JWT | Minutes | The type claim is bound to a provider, so a state minted for one connector cannot be replayed against another |

Every protected route resolves the user from the access token (`app/core/auth.py`) and every data query filters by that user. There is no row-level security in the database, which makes the application code the only enforcement point and a missing filter the highest-severity class of bug.

## Service-to-service authentication

Calls between services use short-lived tokens signed with Ed25519, defined in `introlee-api/app/core/service_tokens.py` and verified in `introlee-sourcing/app/core/service_auth.py`.

- **Asymmetric.** Only the caller holds the private key. A receiving service holds a public key, so compromising `introlee-sourcing` does not let an attacker mint tokens.
- **Independent of user auth.** A different algorithm and a different key. The signer refuses to start if the key equals `JWT_SECRET`.
- **Narrow.** Tokens carry an issuer, an audience (the receiving service), a scope (for example research read or collect) and an expiry. Lifetime is capped at 15 minutes and the verifier allows only a small clock leeway.
- **Allow-listed.** Each route also checks that the calling service is on a per-scope list. An empty list refuses everyone.
- **Quota-limited.** Each caller has a request quota in Redis, so a compromised caller cannot exhaust the crawler.
- **No bypass.** The verifier reads no setting, environment value, peer address or header that can admit a request without a verified token. If no verifier is installed every route answers `503` before reading a body or touching the database.

The data boundary is part of the design. `introlee-sourcing` must never receive user identifiers, résumé text, profile text, saved companies or enrichment results, and `introlee-intelligence` receives only the minimal snapshot of an opted-in user. See [data handling](../policies/data-handling.md).

## Encryption of stored secrets

User-supplied provider API keys, Gmail and Apollo access and refresh tokens are encrypted with Fernet (authenticated symmetric encryption) before they are written (`app/core/crypto.py`).

- `FERNET_KEY` is independent from `JWT_SECRET` and is never derived from it. Each has a different job: the first protects data at rest, the second signs sessions.
- The key is read at the moment of use, and there is no hard-coded fallback. If it is missing, encryption raises and nothing is stored in plaintext.
- Stored keys and tokens are never returned to the browser, encrypted or not. They are decrypted only where a provider call is made.
- Saving a key validates it against the provider first, and the save route is rate limited, so it cannot be used as a free oracle to test stolen keys.
- A ciphertext that cannot be decrypted raises a dedicated error rather than returning garbage.

Passwords are not encrypted but hashed (above). Uploaded résumés are processed in memory and the file is not persisted.

## SSRF protection in the fetcher

All crawler traffic in `introlee-sourcing` goes through one fetcher (`app/net/fetcher.py`) and one transport.

1. The URL shape is checked first. Only `http` and `https` are allowed, with no credentials embedded in the URL.
2. The host is resolved and every address it resolves to is checked. If any one is private, loopback, link-local, multicast, unspecified or reserved, or is a cloud metadata address, the host is rejected outright rather than selectively fetched (`app/net/ssrf.py`).
3. Validation happens at connect time inside a custom network backend, not only before, so a hostname cannot be validated once and then reused.
4. Redirects are followed manually, with a bounded count, and each hop is revalidated, and robots rules are checked again when a hop changes host.
5. Callers that talk to a known API pin an allow-list of hosts: exact host match (not suffix), HTTPS only, default port only, so look-alike hosts and IP literals fail.
6. The vendor scraping client may contact exactly one configured host, with no redirects and no proxies from the environment.
7. Timeouts, a response size cap and an incremental decompression cap bound what a hostile server can make the crawler do. Only transient errors are retried.

Stated honestly in the code: there is a very small window between the address check and the connect syscall (DNS rebinding). The design narrows it to a single call rather than eliminating it.

## Rate limiting

Request limits are counted in Redis (`app/core/rate_limit.py`, with every policy in `rate_limit_policies.py`).

- **Keyed by IP** for signup, login and emailing endpoints, **keyed by email address** for login and emailing endpoints (so many machines cannot target one inbox), and **keyed by user** for work that costs money or sends mail, such as research, matching, drafting and provider-key saves.
- **Every signed-in request that changes something** also counts against one limit of 3,600 an hour per person, so a new route is never left without one.
- Keys are hashed, so Redis never holds a plain address or IP.
- Windows are fixed. The window starts at the first hit and does not slide, and a limited response carries `Retry-After`.
- The client address is taken from `X-Forwarded-For` only as deep as the configured number of trusted proxies, counted from the right, so a client cannot forge its own address. The default trusts no header. See the [hardening checklist](hardening-checklist.md).
- If Redis is unavailable the limiter fails open and logs a warning, so a Redis outage does not lock out all logins.
- Emails sent through the outreach feature have their own per-user caps, pacing and bounce protection. See [outreach and consent](../policies/outreach-and-consent.md).

## CORS and the browser

- `introlee-api` allows only the origins listed in the `ALLOWED_ORIGIN` setting, with credentials. Each entry must be a plain origin like `https://app.example.com`, and an invalid entry stops the process at startup. A wildcard is rejected.
- Allowed methods are limited to those the app uses.
- The web app keeps its session in cookies set from JavaScript, scoped to the site, `SameSite=Lax`, and `Secure` over HTTPS. Pages are gated in Next.js middleware, which verifies the access token and refreshes it when it has expired.

## Input validation

- Request bodies are validated by Pydantic schemas. Lengths, enums and formats are explicit.
- Routers are thin. Parsing, such as the do-not-contact normaliser, is done in services and rejects malformed values with a typed error.
- A request body over 21 MB is refused with 413 before it is read, signed in or not.
- Uploads are checked by type and size (10 MB for a resume or a file in Ask, 20 MB for a career history document), then parsed in memory. A Word or Excel file that unpacks to over 50 MB is refused.
- Database access is through SQLAlchemy with bound parameters.
- Outbound text generated by language models is treated as untrusted. It is validated against a schema, and drafts are reviewed by the user before sending unless automatic mode was chosen.
- Error responses use a typed error envelope and do not echo stored credentials.

## Secret scanning, malware scanning and dependency updates

| Control | Where | What it does |
| --- | --- | --- |
| Secret scanning | `ci.yml` in `introlee-api`, `introlee-web`, `introlee-sourcing` and `introlee-agents` | Gitleaks runs over the full git history on every pull request and push. The scanner image is pinned by digest and findings are redacted in logs |
| Malware scan | `malware-scan.yml` in the code and docs repositories | Looks for the signatures of a self-spreading supply-chain malware that has hit the project. It runs on every push and pull request, and nightly. It checks out with no stored credentials and runs the scanner copy from the trusted side of the change (the pull request base), so a malicious change cannot weaken the scanner that checks it |
| Branch flow | `ci.yml` in the API repository | A pull request into `main` is accepted only from `staging` |
| Lint, type and test gates | `ci.yml` | Lint, format check and tests must pass |
| Dependency updates | `.github/dependabot.yml` in `introlee-api`, `introlee-web` and `introlee-agents` | Weekly updates for packages and GitHub Actions. Security updates are kept out of groups so each stays its own pull request. Major bumps of core frameworks are never grouped |
| Lockfiles | uv and pnpm lockfiles | Installs use frozen lockfiles in CI |
| Container | `Dockerfile` | Runs as a non-root user and has a health check |

## Known limitations

These are real, and we would rather you read them here.

1. **Session tokens are readable by JavaScript.** The web app stores its access and refresh tokens in cookies written by client-side code, so they are not `HttpOnly`. A cross-site scripting bug would expose them. Moving to server-set `HttpOnly` cookies is a known improvement, as noted in the code.
2. **Access tokens cannot be revoked early.** They live 15 minutes. Revoking refresh tokens prevents renewal. Refresh tokens are not rotated on use.
3. **No startup check on secret strength.** The API does not refuse to start with an empty or weak `JWT_SECRET` or `FERNET_KEY`. Deployers must set both (see the checklist). The web middleware also holds `JWT_SECRET` to verify access tokens.
4. **Per-user isolation relies on application code.** There is no database row-level security.
5. **The rate limiter fails open** when Redis is unreachable.
6. **No self-service data export** endpoint exists yet. Account deletion is in Settings. See [data handling](../policies/data-handling.md).
7. **DNS rebinding window** in the fetcher, described above.
8. **CI coverage is uneven.** Secret scanning and automated dependency updates are not yet configured in every repository, notably `introlee-intelligence` and `introlee-docs`.
9. **Development compose files are not production configurations.** They use a known database password, and some publish ports to all interfaces.

## Reporting

See [reporting](reporting.md).
