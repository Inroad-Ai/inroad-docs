# ADR 0010: A typed web client generated from the API's OpenAPI schema

Status: Accepted

## Context

The web app calls many API routes whose request and response shapes change as
features land. Hand-written fetch calls and hand-maintained types drift from
the server, and the drift shows up as runtime errors in the browser.

## Decision

The web app reaches the backend only through a typed client generated from
the API's own OpenAPI document.

- FastAPI publishes `/openapi.json` for `introlee-api`.
- `pnpm generate-api-client` runs `openapi-typescript` against that document
  and writes `lib/api-client/schema.d.ts` (see `introlee-web/package.json`).
- Runtime calls go through `openapi-fetch` with that schema, in
  `lib/api-client/client.ts`. The client is the only way the web reaches the
  backend, with the API base URL taken from one public environment variable.
- The access token is sent as a bearer token. Refresh tokens rotate through
  the auth routes.
- The generated schema file is committed, so a type error appears in the pull
  request that changed the route, not later.
- The web never calls sourcing, intelligence, agents, or a provider directly
  (ADR 0001). Only routes on `introlee-api` appear in the schema.
- Response models on the server are explicit, so the generated types describe
  what is actually returned.

## Consequences

- Positive: renaming or removing a field breaks the TypeScript build where it
  is used.
- Positive: the server remains the single source of truth for shapes, with no
  second hand-written model to maintain.
- Positive: contributors find the available routes in one typed place.
- Negative: the generated file must be regenerated after API changes. A stale
  file is a review item.
- Negative: server-side schemas must be kept accurate. A route that returns
  an untyped dictionary produces a weak client type.
- Negative: generation needs a running API (or a saved schema) to work from.

## Alternatives considered

- **Hand-written types and fetch wrappers.** Quick at first, drifts over
  time.
- **GraphQL.** Strong typing, but would replace the existing REST routes and
  add a second API style for little benefit.
- **tRPC or a shared TypeScript backend.** Requires the backend to be
  TypeScript. The backend is Python so the OpenAPI document is the natural
  contract.
- **A full SDK generator producing classes.** More code to carry than a
  types-plus-thin-fetch approach.
