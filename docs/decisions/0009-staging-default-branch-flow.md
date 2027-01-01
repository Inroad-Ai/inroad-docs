# ADR 0009: Staging is the default branch; main is production

Status: Accepted

## Context

Contributors need one obvious place to start work and open pull requests.
Production needs a branch that moves only when a deliberate release happens.
Several repositories ship together, so the same rules should apply to each.

## Decision

Every IntroLee repository uses two long-lived branches (see each repository's
`CONTRIBUTING.md`):

| Branch | Purpose |
|---|---|
| `staging` | Where all work lands first. It is the default branch. |
| `main` | Production. Receives merges only from `staging`. |

Rules:

1. Every working branch starts from `staging`.
2. Every pull request targets `staging`.
3. Nobody pushes directly to `main` or `staging`. Changes go through a pull
   request.
4. `main` is updated by a release pull request from `staging`.
5. CI runs on every pull request and on pushes to `staging` and `main`. CI
   also rejects a pull request into `main` that does not come from `staging`.

Because `staging` is the default branch, a fork, a clone, and a new pull
request all point at the integration branch without extra steps. A
contributor who forgets to choose a base cannot target production by default.

## Consequences

- Positive: production changes only through a reviewable release pull
  request, and what is in `main` has already run on `staging`.
- Positive: external contributors target the right branch automatically.
- Positive: the rule is mechanical. CI enforces the `main` source branch
  instead of relying on reviewers noticing.
- Negative: `main` lags `staging` between releases. Hotfixes still go through
  `staging` first and then a release pull request.
- Negative: services are released per repository. Changes that span services
  must be merged in dependency order (callee before caller) so a deployed
  caller never calls a route that does not exist yet.

## Alternatives considered

- **Trunk-based development on `main`.** Fewer branches, but every merge is a
  production candidate, and it needs stronger feature-flagging than the
  project uses.
- **`main` as default with a `develop` branch.** The common alternative, but
  it makes the default target of forks and new pull requests the production
  branch.
- **Release branches per version.** More ceremony than needed for services
  that deploy continuously.
