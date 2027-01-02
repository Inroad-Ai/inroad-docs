# introlee-admin

`introlee-admin` is the planned admin panel for Introlee maintainers. At present it is a scaffold: the repository contains the project files (license, contributing guide, code of conduct, security policy, trademark notice and a README) and no application code. There is nothing to build or run yet.

## Stated purpose

The README describes the panel as a maintainer tool for:

- user lookup;
- service health;
- usage statistics;
- an audit log of admin actions.

These are goals, not features. None of them is implemented in this repository.

## What exists today

| Item | State |
|---|---|
| Application code | None. The default branch holds project files only |
| Build, test and CI configuration | None for the app itself |
| API routes for admin use in `introlee-api` | None. The API has no admin router and no admin role |
| License | MIT |

## Intended place in the architecture

The README states two constraints that any implementation should keep:

1. The panel talks only to `introlee-api`, through admin routes that the API would expose. It never calls sourcing, intelligence or agents directly.
2. It is for maintainers, not for end users, so it must not share the user-facing authentication path without an explicit admin role check.

```mermaid
flowchart LR
    maintainer(["Maintainer"]) --> admin["introlee-admin (not built)"]
    admin -->|"admin routes (not built)"| api["introlee-api"]
    api --> internal["sourcing, intelligence, agents"]
```

This diagram shows the intended direction. The admin routes it depends on do not exist yet.

## Contributing

Work on the panel happens in pull requests against the repository. Before starting, read the shared contributing guide referenced in the repository README and open an issue to agree on scope, since the API side (admin routes, roles, audit storage) has to be designed together with the UI. Read [overview.md](../overview.md) and [api.md](api.md) first.
