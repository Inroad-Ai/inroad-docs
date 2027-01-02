# ADR 0002: Short-lived Ed25519 service tokens for service-to-service calls

Status: Accepted

## Context

Services call each other (the API calls sourcing and intelligence, agents call
the API, sourcing and intelligence, intelligence calls sourcing). These calls
need to be authenticated, scoped to what the caller may do, and independent of
how end users sign in.

Reusing the user JWT secret for this would mean a service that can verify
tokens could also forge them, and a leaked user secret would grant
service-level access.

## Decision

Every service-to-service call carries a bearer JWT with these properties:

- Signed with Ed25519 (`alg` is `EdDSA`). The caller holds the private key.
  The callee holds only the caller's public key, so verifying cannot forge.
- Lifetime is short. The signer refuses a configured lifetime above 15
  minutes (`MAX_LIFETIME` in `introlee-api/app/core/service_tokens.py`) and
  reissues a token shortly before expiry. Each token has a fresh `jti`.
- Claims name an issuer, an audience (the callee), and a scope such as
  `signals:read`. The callee checks the issuer against its configured
  trusted-issuer list, the audience against itself, timing, and that the
  caller is on the route's allow-list with the required scope.
- The key is independent of user authentication: a different key, a
  different algorithm, and never the user JWT secret.
- A callee with no verifier installed answers `503 service_auth_unavailable`
  for every protected route before it reads a header or touches data. There
  is no setting, header, or peer address that admits a request without a
  verified token.
- Key pairs are generated with a script in each service, which prints the
  public entry to add to the other services' trusted-issuer lists. Keys carry
  a key id so they can be rotated.

The same contract is implemented in the API, sourcing, intelligence, and
agents services.

## Consequences

- Positive: compromise of a callee's configuration does not let it mint
  tokens for other services.
- Positive: scopes limit blast radius. A caller that may read signals cannot
  write profiles.
- Positive: rotation is possible by listing more than one public key per
  issuer during a changeover.
- Negative: every pair of services needs key exchange at deploy time.
- Negative: clocks must be roughly in sync. Short lifetimes make skew visible
  quickly, which is the intended trade.
- Negative: no per-request user identity travels in the token. Where a call is
  on behalf of a user, the user id is passed explicitly in the request and the
  callee trusts only the verified caller to assert it.

## Alternatives considered

- **Shared static API key.** Easy, but a single leaked value grants
  permanent access to every route, and rotation breaks all callers at once.
- **HMAC-signed JWT with a shared secret.** Any verifier can also forge, so
  a compromised callee could impersonate the caller.
- **Mutual TLS.** Strong, but pushes certificate management onto every
  deployment target and makes scope checks a separate mechanism.
- **Reusing user JWTs.** Mixes two trust domains and gives no way to express
  a service caller or scope.
