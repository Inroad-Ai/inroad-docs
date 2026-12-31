# Hardening checklist for self-hosters

This checklist is for anyone running their own IntroLee deployment. The defaults in the repositories are tuned for local development: they use a known database password, trust no proxy headers, listen on all interfaces inside containers, and leave several secrets empty. Work through this list before exposing a deployment to anyone else. Each item names the setting or file it comes from, so you can verify it. For the reasoning behind the controls, read the [security overview](overview.md).

## 1. Generate and set the secrets

Set each secret to a unique, random value per environment. Never reuse one for another purpose and never commit them.

| Setting | Service | What it does | How to generate |
| --- | --- | --- | --- |
| `JWT_SECRET` | `introlee-api`, `introlee-web` | Signs and verifies access tokens (HS256) and OAuth state | A random string of at least 32 bytes, for example `openssl rand -base64 48` |
| `FERNET_KEY` | `introlee-api` | Encrypts stored provider keys and OAuth tokens | `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"` |
| `INROAD_SERVICE_TOKEN_PRIVATE_KEY`, `INROAD_SERVICE_TOKEN_KEY_ID` | `introlee-api` | Signs service tokens (Ed25519) | `uv run python scripts/generate_service_keypair.py` in `introlee-api` |
| `SERVICE_AUTH_TRUSTED_ISSUERS` | `inroad-sourcing`, `inroad-intelligence` | Public key that lets them verify the API | The public half printed by the same script |
| `INROAD_AGENTS_TRUSTED_ISSUERS` | `inroad-api` | Public key of `inroad-agents`, for calls into the API | Printed by `inroad-agents`' own key script |
| `PEOPLE_SUPPRESSION_KEYS` | `introlee-sourcing` | Keyring for the people suppression ledger. Required before any people flag is turned on | A random key set, kept safe: losing it means losing the ability to match suppressions |

Rules that the code enforces or depends on:

- **`JWT_SECRET`, `FERNET_KEY` and the service-token key must be three different values.** The service-token signer refuses to start if its key equals `JWT_SECRET`. Nothing stops you reusing `FERNET_KEY`, so do not.
- **The API does not check that `JWT_SECRET` and `FERNET_KEY` are set or strong.** An empty value is accepted at start-up, which would make tokens forgeable or encryption fail. Verify them yourself.
- **`introlee-web` needs the same `JWT_SECRET`** as the API so its middleware can verify access tokens. Keep it server-side only. Never prefix it with `NEXT_PUBLIC_`.
- Keep the private service-token key only in `introlee-api` (and `introlee-agents` for its own). Receivers hold public keys only.
- Put secrets in your platform's secret store or environment, not in a file in the repository. A `.env` file must stay out of version control.

## 2. Set the environment explicitly

- Set `ENV=production` (or `staging`) on `introlee-sourcing`. It defaults to `development`, and a non-development value requires `DATABASE_URL`. Turning on any people flag refuses to start unless `ENV` is set explicitly.
- Review every feature flag. Optional pipelines (people collection, signal collection, agents, daily review, job-seeker readiness) are off by default. Enable only what you need.
- Leave `INROAD_RATE_LIMIT_ENABLED` at its default of on.

## 3. Rate limits and proxy hops

Rate limits depend on knowing the client's real address.

- Set `INROAD_TRUSTED_PROXY_HOPS` on `introlee-api` to the exact number of reverse proxies and load balancers in front of it that append to `X-Forwarded-For`. The default, `0`, ignores the header and uses the socket address.
- If it is `0` behind a proxy, every user appears to come from the proxy's address and shares one limit. If it is higher than the real count, a client can write the address the limiter trusts and evade per-IP limits. Count carefully, and make sure your proxy overwrites or appends to the header and does not pass through a client-supplied one.
- Rate limiting needs Redis. If Redis is unreachable the limiter allows requests, so monitor Redis.
- Tune the cost-related limits to your own provider budgets, for example the daily cap on people searches and the monthly enrichment cap per user.
- Keep the per-user sending caps in place for outreach. Raising them can damage users' mailboxes. See [outreach and consent](../policies/outreach-and-consent.md).

## 4. CORS and URLs

- Set `ALLOWED_ORIGIN` on `introlee-api` to the exact origin or origins of your frontend, for example `https://app.example.com`. Use `https` and no trailing slash and no wildcard. The API refuses to start if an entry is malformed. Credentials are allowed for the listed origins, so a loose list is a security hole.
- Set `APP_URL` to the public frontend URL. Verification and reset links point there.
- Set `GOOGLE_REDIRECT_URI` and the Gmail and Apollo redirect URIs to your public API URL over HTTPS, and register exactly the same values on the provider's OAuth client.
- Set `NEXT_PUBLIC_API_URL` in the web app to your API's public URL.

## 5. TLS and network exposure

- Terminate TLS in front of every public endpoint. The web app sets the `Secure` cookie attribute only when served over HTTPS, so serving over plain HTTP leaves session cookies unprotected on the wire.
- Serve only `introlee-web` and `introlee-api` to the public. `introlee-sourcing`, `introlee-intelligence` and `introlee-agents` should sit on a private network, reachable only from the API. They verify service tokens on every route, but defence in depth matters. Do not publish their ports.
- The API container listens on `0.0.0.0` inside the container and runs as a non-root user. Put it behind your proxy and publish only that.
- Add HTTP security headers (HSTS, `X-Content-Type-Options`, a content security policy, `Referrer-Policy`) at your proxy or host. The web app does not currently set a full set itself, and a content security policy is especially valuable because session tokens are readable by JavaScript.
- Restrict outbound traffic from the crawler host if you can. The fetcher blocks private and metadata addresses itself, but an egress firewall is a second layer.

## 6. Database

- Never run the development compose file in production. It sets the Postgres password to a known value and, in `introlee-api/docker-compose.yml`, publishes port `5432` on all interfaces.
- Use a strong unique password and a managed or private Postgres. Allow connections only from the API, worker and migration hosts.
- Use separate roles. Run migrations as an owner role. Run the application as a role that can read and write its tables but cannot alter schema or create roles. `introlee-sourcing` ships migrations and tests for its people-data roles, so apply and keep them.
- Require TLS to the database where the network is not private.
- Encrypt backups and apply the same retention rules to them as to live data. Backups contain the encrypted provider keys, and `FERNET_KEY` must not be stored with them.
- Remember that there is no row-level security. Do not give any other application or analyst direct write access to user-data tables.

## 7. Redis

- Do not expose Redis to the internet. The development compose file publishes `6379` on all interfaces with no password, which is only safe on a private laptop network.
- Set a password or use ACLs, bind to a private interface, and use TLS where the network is shared (put it in `REDIS_URL`).
- Redis holds the job queue, rate-limit counters (hashed keys), and per-caller quotas. Compromise of Redis would allow queue tampering, so treat it as a sensitive store.
- Use separate Redis databases or instances for `introlee-api` and `introlee-sourcing` if you want fault isolation. They use different queue names.

## 8. Third-party credentials

- Use dedicated accounts for platform keys (language models, the scraping API, Google OAuth, the sender account). Give each only the access it needs, and set spending limits at the provider.
- Create the Google OAuth client with only the scopes IntroLee uses. See [third-party services](../policies/third-party-services.md).
- Review the data each provider receives before enabling it, and set your own privacy notice accordingly.

## 9. Key rotation

| Secret | How to rotate | Effect |
| --- | --- | --- |
| `JWT_SECRET` | Change it on the API and the web app together | All access tokens and OAuth connect states become invalid. Users refresh or sign in again. Refresh tokens are opaque and stored hashed, so they are not affected |
| `FERNET_KEY` | There is no built-in re-encryption job. To rotate, decrypt and re-encrypt `connections` rows with a script that holds both keys, then switch the setting | Changing the setting alone makes existing stored keys and tokens undecryptable. Users would have to reconnect Gmail and re-enter provider keys |
| Service-token key | Generate a new pair, add the new public key (with a new key id) to each receiver's trusted issuers, switch the API to the new private key, then remove the old public key | Service calls continue throughout if you add the new key before removing the old |
| Provider keys and platform OAuth secrets | Rotate at the provider, update the environment, restart | Users' own keys are theirs to rotate in the app |
| `PEOPLE_SUPPRESSION_KEYS` | Add a new key to the keyring before retiring an old one | Dropping an old key too soon stops matches against old suppressions |

Rotate immediately if a secret appears in a log, a screenshot, a commit or a chat. Remember that removing a secret from the current files does not remove it from git history. Treat it as exposed and replace it.

## 10. Operations

- Run the malware scan and secret scan in your own fork's CI, and keep dependency updates on. See the [overview](overview.md#secret-scanning-malware-scanning-and-dependency-updates).
- Set `LOG_LEVEL` to `INFO` or above in production. Do not log request bodies at your proxy for authentication and upload routes.
- Ship logs somewhere access-controlled and set a retention period. Logs contain user IDs and request metadata.
- Back up Postgres, test restores, and keep a record of who can read the secret store.
- Subscribe to the repositories' security advisories and apply fixes. Only the latest commit of the default branch is supported.
- Publish your own contact for abuse and removal requests, and change the contact in the crawler identity to it. See [crawler](../policies/crawler.md#self-hosters).

## Final check

Before go-live, confirm each of the following:

- [ ] The three secrets are set, different, random and out of version control.
- [ ] `ENV` is set to a non-development value where supported.
- [ ] `INROAD_TRUSTED_PROXY_HOPS` matches your real proxy count.
- [ ] `ALLOWED_ORIGIN` lists only your frontend over HTTPS.
- [ ] Only the web app and API are reachable from the internet, over TLS.
- [ ] Postgres and Redis are private, authenticated and not using development defaults.
- [ ] Backups are encrypted and `FERNET_KEY` is not stored with them.
- [ ] You have a way to rotate each secret and a person who owns doing it.
