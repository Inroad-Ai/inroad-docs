## What & Why

<!-- What changed and why? -->

## Related Issue / Task

<!-- Example: Closes #123 -->

## Changes

<!-- List the important changes made in this PR. -->

- 
- 
- 

## How was this implemented?

<!--
Briefly explain the important technical decisions.
Mention any new service, module, API, database model, external service,
or significant change to the existing flow.
-->


## Checklist

- [ ] `pytest` passes in `inroad-api` (if backend changed)
- [ ] `npm run typecheck && npm run lint && npm run build` pass in `inroad-web` (if frontend changed)
- [ ] Any table change is a new file in `inroad-api/alembic/versions/`, not a manual DB change
- [ ] No `.env`, secret, or credential staged
- [ ] No leftover `print()` / `console.log()`
- [ ] `docs/project-overview.md` updated if this makes an architectural decision (new table, new API shape, a new library, a decision reversal)
- [ ] `/openapi.json` still reflects reality if a router or schema changed

## Notes

<!-- Anything important for reviewers. -->
