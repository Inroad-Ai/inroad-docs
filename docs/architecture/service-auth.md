# Authentication and authorization

Introlee has two separate authentication systems. Users authenticate to `introlee-api` with their own tokens. Services authenticate to each other with short-lived, asymmetrically signed tokens. The two use different keys, different algorithms and different code, so a leak of one does not give access through the other.

This document names environment variables only. It never contains key values. See [configuration](configuration.md) for the full list and [system overview](overview.md) for the service map.

## Summary

| Boundary | Mechanism | Signed with | Lifetime |
|---|---|---|---|
| Browser to `introlee-api` | Access JWT plus opaque refresh token | HS256 with `JWT_SECRET` | Access: minutes. Refresh: days |
| Service to service | Service JWT, scoped, one audience | Ed25519 private key of the calling service | Minutes (bounded) |
| API to a user's mailbox or provider | The user's own OAuth grant or API key | Stored encrypted | Until revoked |

## User authentication

Users reach `introlee-api` only. The web app never calls any other service.

### Accounts

- Sign-up with email and password, with email verification before first login.
- Optional sign-in with Google (`/api/auth/google/start` and `/callback`).
- Password reset by emailed link.
- Passwords are hashed with bcrypt. Passwords longer than the algorithm's input limit are truncated consistently on hash and verify.
- Rate limits protect sign-up, login, reset and paid routes. They are counted in Redis per IP, per email or per user, depending on the route. Set `INROAD_TRUSTED_PROXY_HOPS` to the number of reverse proxies that append to `X-Forwarded-For`. If it is wrong behind a proxy, all users share one limit. `INROAD_RATE_LIMIT_ENABLED` turns the feature on or off.

### Tokens and sessions

| Token | Form | Storage on server | Use |
|---|---|---|---|
| Access token | JWT (HS256) with `sub`, `type=access`, `iat`, `exp` | Nothing. Verified by signature | Sent as a bearer token on every API call |
| Refresh token | Opaque random string | SHA-256 hash in `refresh_tokens`, with expiry and revocation time | Exchanged at `/api/auth/refresh` for a new access token |
| Email verification and password reset tokens | Opaque random strings | SHA-256 hash in `auth_tokens`, with purpose, expiry and used time | One-time links. A new request invalidates outstanding ones |

- Access tokens are short-lived. Refresh tokens live longer. Reset links are the shortest-lived because an inbox is where a stale link is most likely to be found.
- Opaque tokens are stored only as hashes. A database leak does not yield usable tokens.
- Logout revokes the refresh token. It does nothing visible if the token was already invalid.
- Every authenticated route resolves the user id from the access token. Every query against user data filters by that `user_id`. There is no row-level security, so this filter is the authorization boundary.

### Secrets for user auth

| Variable | Purpose |
|---|---|
| `JWT_SECRET` | Signs and verifies access tokens |
| `FERNET_KEY` | Encrypts stored credentials. Independent of `JWT_SECRET`. Never derive one from the other |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Google sign-in |

## Service-to-service authentication

Every call between services carries a service token. Nothing else admits a request: no setting, environment value, peer address or header bypasses it.

### Token format

A service token is a JWT signed with EdDSA (Ed25519).

| Part | Content |
|---|---|
| Header | `alg=EdDSA`, `typ=JWT`, `kid` naming the signing key |
| `iss` | The issuing service, for example `introlee-api` |
| `sub` | The calling service name (same as the issuer) |
| `aud` | The one service the token is for |
| `scope` | One scope, such as `research:read` |
| `iat`, `exp` | Issued and expiry times |
| `jti` | A fresh id per token, used for audit only. It never authorizes anything |

- Tokens are short-lived. The default lifetime is two minutes, configurable within a small range, and verifiers refuse anything longer than fifteen minutes.
- A caller caches a token per audience and scope and reissues it shortly before it expires.
- One token carries one scope, so a leaked token can do only one kind of thing in one service for a few minutes.
- The signer refuses to use the user JWT secret as a service key.

### Issuers and trusted keys

Each calling service has its own Ed25519 key pair. The private key stays in that service. A callee holds only public keys.

```mermaid
flowchart LR
    api["inroad-api<br/>(private key, issuer inroad-api)"]
    intel["inroad-intelligence<br/>(private key, issuer inroad-intelligence)"]
    agents["inroad-agents<br/>(private key, issuer inroad-agents)"]
    src["inroad-sourcing<br/>trusts api + intelligence public keys"]
    in["inroad-intelligence<br/>trusts api public key"]
    ag["inroad-agents<br/>trusts api public key"]
    ap["inroad-api (internal routes)<br/>trusts agents public key"]
    api --> src
    intel --> src
    api --> in
    api --> ag
    agents --> ap
```

| Callee | Audience | Accepts tokens from | Scopes it defines |
|---|---|---|---|
| `introlee-sourcing` | `introlee-sourcing` | `introlee-api`, `introlee-intelligence` | `research:collect`, `research:read`, `signals:collect`, `signals:read`, `people:collect`, `people:read` |
| `introlee-intelligence` | `introlee-intelligence` | `introlee-api` | `profiles:write`, `matches:read`, `feedback:write`, `ratings:write`, `preferences:read`, `queries:read` |
| `introlee-agents` | `introlee-agents` | `introlee-api` | `plans:write`, `plans:read`, `conversations:write`, `events:write`, `users:delete` |
| `introlee-api` (internal routes) | `introlee-api` | `introlee-agents` | `tools:read`, `tools:write`, `llm:keys` |

Trusted keys are configured as a JSON list, for example:

```json
[{"issuer": "inroad-api", "subjects": ["inroad-api"],
  "keys": {"<key id>": "<base64url raw 32-byte public key>"}}]
```

The first entry is the primary issuer. Each issuer lists the subjects it may assert and up to a few keys, so keys can rotate: add the new key, switch the signer, then remove the old one.

The verifier ignores any key a token points at. Headers that name a key or extension (`jku`, `jwk`, `x5u`, `x5c`, `x5t`, `crit`) are refused.

### What a callee checks

Every verified token must pass these checks, in order:

1. The signature is valid for a configured key of the claimed issuer.
2. The issuer is trusted and may assert this subject.
3. The audience includes this service.
4. The token is within its time window, with a small leeway, and its lifetime is within the maximum.
5. The subject is a well-formed service name.
6. The subject is in the route's **caller allow-list** (authorization on top of authentication).
7. The token carries the **scope** the route needs.

Failures return fixed codes with no token content:

| Code | Status | Meaning |
|---|---|---|
| `service_auth_unavailable` | 503 | No trusted keys configured. The route refuses rather than running open |
| `missing_service_token` | 401 | No bearer token |
| `invalid_service_token` | 401 | Anything wrong with the token itself |
| `caller_not_authorized` | 403 | Valid token, but the service is not on this route's allow-list |
| `insufficient_scope` | 403 | Valid token without the needed scope |

A malformed trusted-keys setting stops the process at startup. A missing one leaves every authenticated route answering 503.

### Allow-lists

Scopes say what a token may do. Allow-lists say who may do it. Each route family has its own list of service names.

| Service | Variables |
|---|---|
| `inroad-sourcing` | `RESEARCH_COLLECT_CALLERS`, `RESEARCH_READ_CALLERS`, `SIGNAL_COLLECT_CALLERS`, `SIGNAL_READ_CALLERS`, `PEOPLE_COLLECT_CALLERS`, `PEOPLE_READ_CALLERS` |
| `inroad-intelligence` | `INTELLIGENCE_CALLERS` |
| `inroad-agents` | `AGENTS_CALLERS` |
| `inroad-api` | `INROAD_AGENTS_CALLERS` |

An empty list refuses everyone.

### Configuration by service

| Service | Signing identity | Trusted callers |
|---|---|---|
| `inroad-api` | `INROAD_SERVICE_TOKEN_ISSUER`, `INROAD_SERVICE_TOKEN_KEY_ID`, `INROAD_SERVICE_TOKEN_PRIVATE_KEY`, `INROAD_SERVICE_TOKEN_LIFETIME_SECONDS` | `INROAD_AGENTS_TRUSTED_ISSUERS` |
| `inroad-sourcing` | none (it calls no service) | `SERVICE_AUTH_TRUSTED_ISSUERS` |
| `inroad-intelligence` | `SERVICE_TOKEN_ISSUER`, `SERVICE_TOKEN_KEY_ID`, `SERVICE_TOKEN_PRIVATE_KEY`, `SERVICE_TOKEN_LIFETIME_SECONDS` | `SERVICE_AUTH_TRUSTED_ISSUERS` |
| `inroad-agents` | `SERVICE_TOKEN_ISSUER`, `SERVICE_TOKEN_KEY_ID`, `SERVICE_TOKEN_PRIVATE_KEY`, `SERVICE_TOKEN_LIFETIME_SECONDS` | `SERVICE_AUTH_TRUSTED_ISSUERS` |

Each service also needs the base URL of the services it calls (for example `INROAD_SOURCING_BASE_URL`, `INROAD_INTELLIGENCE_BASE_URL`, `INROAD_AGENTS_BASE_URL` in the API). Key pairs are generated with the key generation script in `introlee-api/scripts/`. Private keys are `SecretStr` values and are never logged or echoed in validation errors.

### Identity is the service, not the user

The token identifies a service. When `introlee-api` asks intelligence or agents about a user, the user id in the path or body is trusted only because the caller is an authenticated `introlee-api`. Those services never see a user's login credentials and do not verify user tokens.

Sourcing runs belong to the verified calling service. Another caller asking for the run gets a 404.

## Per-user credentials for third parties

| Credential | Storage | Notes |
|---|---|---|
| User's own model key (BYOK) | `connections.encrypted_api_key`, encrypted with Fernet | Write-only through the API. See [LLM providers](llm-providers.md) |
| User's Gmail OAuth tokens | `connections.encrypted_access_token` and `encrypted_refresh_token` | Used for drafts and sending by the user's choice. Reply detection reads message headers only |
| User's contact-enrichment key or OAuth grant | `connections` | Same encryption |

When `introlee-agents` needs a user's model key for one call, it fetches it from `introlee-api` with a `llm:keys` token. The API logs that a key was read, for which user and purpose, and never the key. The key is used for that call only.

## Public company traffic

Outbound requests to company sites and providers have their own protections: SSRF checks on every hop, host containment, size and time caps, robots handling, and budgets. See [sourcing](services/sourcing.md#network-safety-and-politeness).

## Operating notes

- Rotate a service key by adding the new public key to every callee's trusted list, switching the signer to the new key id, then removing the old key.
- Use a different key pair in each environment.
- Keep `JWT_SECRET`, `FERNET_KEY` and every service private key independent. A leak of one must not compromise another.
- Report vulnerabilities as described in each repo's `SECURITY.md`.
