# Inroad — Code Standards

Read this before writing any code. These are non-negotiable defaults for
this repo. If a specific build prompt says something different, the build
prompt wins for that task, but come back to this after.

---

## 0. Three guiding principles, applied with judgment, not blindly

**KISS.** Build the simplest thing that solves the actual problem in
front of you today. Not the version that handles five hypothetical future
cases. If a simpler approach works, use it, even if a more "impressive"
approach exists. Complexity has to earn its place, it's never the default.

**DRY, but correctly.** DRY means don't duplicate the same business rule
or piece of knowledge in two places, so they can drift apart and
disagree. It does not mean "any two blocks of code that look similar must
be merged." Two things that look alike today might represent different
concepts that will diverge tomorrow, if you merge them early, you end up
threading if/else branches through one function to handle both cases,
which is worse than the original duplication. Rule of thumb: don't
extract a shared abstraction until you've seen the same actual concept
repeat three times, not two. Duplicated code is cheap to fix later. A
wrong abstraction is expensive to unwind, because now everything depends
on it.

**YAGNI.** Don't build the config option, the extra parameter, the
generic version, or the extensibility hook for a use case that doesn't
exist yet. Build for the requirement you have. When the second real use
case shows up, you'll know what it actually needs, which is almost never
what you would have guessed in advance.

These three pull in the same direction: write the direct, specific,
minimal version first. Generalize only once reality has shown you the
pattern, not before.

## 1. One file, one job

A file does one thing. If you can't describe what a file does in one
sentence without using "and," split it.

- A service function does one operation. Not "create or update or delete
  depending on a flag."
- A LangGraph node does one step of the pipeline. Not "scrape and
  synthesize," that's two nodes with an edge between them.
- A React component renders one piece of UI. If it has more than one
  reason to change, break it apart.
- If a file crosses roughly 200-300 lines, stop and ask whether it's
  actually two files pretending to be one. Graph definition files are the
  one place this gets checked harder, not looser: a `StateGraph` with ten
  nodes crammed into one file is exactly the kind of file this rule
  exists for, one node per file, the graph file itself only wires them
  together.

## 2. Stay inside your layer

Backend (`inroad-api`), six layers: `routers/` calls `services/`,
`services/` calls `db/`, `pipelines/` holds the LangGraph graphs and nodes,
`schemas/` defines shape, `core/` holds config, auth, logging, and the
shared `BaseLLMProvider`.

`inroad-sourcing` uses the same split with `api/` for HTTP and no
`pipelines/`: `api/` calls `services/`, which orchestrate pure components
(`discovery/`, `crawl/`, `extraction/`, `ats/`, `signals/`); outbound site
traffic goes only through `net/` (`SafeFetcher`), and SQL only through
`db/`. Its own `CLAUDE.md` has the detail.

- A router never talks to the database directly, and never awaits a
  pipeline run inline, it creates a job and returns.
- A service never touches HTTP request/response objects.
- A pipeline node never touches Postgres or calls Olostep directly, it
  calls a service, the same one a router would call. A node is business
  logic wearing a LangGraph shape, it doesn't get its own parallel path
  to the database.
- `db/` is the only place SQL or an ORM query gets written. If you're
  writing a query anywhere else, that's the tell you're in the wrong
  layer.

If you catch yourself importing something from the wrong layer, that's a
sign the code belongs somewhere else, not a sign to add an exception.

Frontend: `ui/` components know nothing about the API or app state, they
just render props. `composed/` components own the data fetching and
business logic and hand plain props down to `ui/`. A `ui/` component that
imports the API client is a bug, not a shortcut.

## 3. Name things for what they are, not how they're used today

`getUser` not `getUserForProfilePage`. `Company` not `CompanyRowForTable`.
A name tied to today's one call site rots the moment there's a second call
site. Name the thing, not the usage.

Booleans read as yes/no questions: `isHiring`, `hasError`, `canEdit`. Not
`hiring`, `error`, `edit`.

Pipeline nodes are named as the verb they perform, not as their position
in the graph: `scrape_company_homepage`, not `step_two`. If the node's
name doesn't tell you what it does without opening the file, rename it.

## 4. No silent failure

Every external call (API, database, LLM call, Olostep call, any
third-party fetch) can fail. Handle it explicitly:

- Catch specific errors, not bare `except:` or `catch (e) {}`.
- If you catch an error and don't re-raise it, that's a deliberate
  decision, write a one-line comment saying why swallowing it is correct
  here.
- Never return `null`, `None`, or an empty object to paper over a failure
  the caller needs to know about. Let it fail loudly, or return a result
  that clearly says "this failed" (a typed error, a status field), not a
  value that looks like success.
- Inside a pipeline node specifically: a failed node writes its failure
  to `pipeline_steps` before it propagates or gets routed around by a
  conditional edge. A node that fails silently and lets the graph just
  continue with stale or missing state is the one failure mode this
  architecture exists to prevent, don't reintroduce it inside a node.

## 5. No dead code, no commented-out code

If code isn't used, delete it. Git history is where old code goes to be
remembered, not a comment block. A commented-out block left "just in
case" is a question nobody's going to come back and answer, delete it,
trust git.

Same for unused imports, unused variables, unused function parameters.
If the linter flags it, fix it, don't suppress the warning. Backend:
`ruff` (`inroad-api/pyproject.toml`, `inroad-sourcing/pyproject.toml`).
Frontend: `eslint` (`inroad-web/.eslintrc.json`). Both run automatically on commit
(`.pre-commit-config.yaml`) and in CI, so a suppressed warning doesn't
just annoy a reviewer, it fails the build.

## 6. No magic values

A number or string with meaning gets a name.

Bad: `if retries > 3`
Good: `MAX_RETRIES = 3` then `if retries > MAX_RETRIES`

This applies to stage names, status strings, timeout values, model names,
job queue names, anything that shows up more than once or would be
unclear to someone reading it cold. Model names and provider identifiers
belong in config, resolved through `BaseLLMProvider` (in `inroad-sourcing`,
through its settings and extraction provider), never a string literal typed
into a node.

## 7. Types are not optional

Backend: every function signature is typed, this includes pipeline node
functions and arq job functions, not just routers and services. Every API
input and output has a Pydantic model. Every LangGraph state object is a
typed model too, not a bare dict passed between nodes. `Any` or `dict` as
a return type is a last resort, not a default.

Frontend: TypeScript strict mode stays on. No `any` unless there's a
written reason in a comment for why it's unavoidable. Props are typed
explicitly, not inferred from usage.

## 8. Comments explain why, not what

The code already says what it does, if it needs a comment to explain
what a line does, the code is probably unclear and should be rewritten,
not annotated.

A good comment explains a decision that isn't obvious from the code
itself: why this edge case is handled this way, why a seemingly simpler
approach doesn't work here, why a value is set to something that looks
arbitrary, why a node retries instead of failing the whole graph, why an
error from one source is treated as recoverable and another isn't.

How many and how long is a separate question, and it's the one that
actually goes wrong in practice: the default is no comment, and anything
needing more than a line or two is design rationale that belongs in
`project-overview.md`. See "Code comments" in `CLAUDE.md` for the full
rule, including what not to write.

## 9. Don't build a second way to do something that already has a way

Before writing a new service function, component, pipeline node, or
utility, check if one already exists that does this or something close to
it. Extend or reuse it. Two slightly different functions that both fetch a
company by id is a bug waiting to happen, not two features. Same for two
nodes that both scrape a URL with slightly different logic, that's one
node with a parameter, not two.

This applies especially hard to: API calls (use the generated typed
client, always, never a second hand-written fetch), LLM calls (always
through `BaseLLMProvider` in `inroad-api`, or `inroad-sourcing`'s
`StructuredLLMProvider` for research extraction, never a direct SDK call
from inside a node or service, that's how a codebase ends up with two generations of client
code doing the same job), styling (use existing tokens and components
from `ui/`, don't hardcode a color or spacing value that already has a
token), and state management patterns (match how the rest of the app
already handles loading/error/empty states, don't invent a new pattern
per page).

## 10. Every user-data query is scoped by user_id, explicitly, every time

This is `inroad-api`'s rule. `inroad-sourcing`'s tables hold public
company data only and have no `user_id`; user data never goes there, and
no table in either service has a foreign key into the other's.

This architecture has no Row Level Security backstop. There is no
database-level enforcement of who can read what row, Postgres will
happily return any row to any query that asks for it. The `db/` layer's
explicit `user_id` filter is not a defense-in-depth extra on top of
something else, it is the entire authorization boundary. Treat a query
against a user-data table with a missing or incorrect `user_id` filter as
a security bug, not a style nitpick, and treat it that way in review.

This applies with no exceptions inside arq jobs and pipeline nodes too.
A background job runs with no live user session to inherit scoping from,
which means the job itself is responsible for knowing which user it's
running for and filtering every query accordingly, on every call, for
the entire duration of the job. There is nothing else scoping it.

## 11. Validate at the boundary

Any data coming from outside the system (a request body, a third-party
API response, Olostep's response, an LLM's structured output, a scraped
page, user input) gets validated the moment it enters your code, before
it's used or stored. This includes LLM output specifically: a model
returning JSON that's supposed to match a schema still gets validated
against that Pydantic model before anything downstream trusts it. A model
hallucinating a field or returning malformed structure is an external
input failure like any other, not a special case that gets waved through.
Don't pass unvalidated data deeper into the system and hope something
downstream catches it.

## 12. No N+1, no unbounded fetches

If a loop makes a database call or an API call per iteration, that's a
bug, not a working solution, fix it to batch before calling it done. This
includes a pipeline node looping over companies or contacts and making a
fresh LLM or Olostep call per iteration with no concurrency, no batching,
and no rate awareness, that's the same N+1 problem wearing an agent
costume.

Every list endpoint is paginated from day one, even if the table is
small today. "It's fine for now, we'll fix it later" is how a table with
20 rows becomes a table with 20,000 rows and a broken page.

## 13. Every function does what its name says, nothing extra

If a function called `saveCompany` also sends an email as a side effect,
that's a bug in the making, not an efficiency. Side effects are either in
the name (`saveCompanyAndNotify`) or they don't happen inside that
function, call the second thing explicitly from the caller instead. Same
for a node named `synthesize_dossier` that also writes to
`pipeline_steps` as an unstated side effect versus one that's named to
say so, or where the step logging happens in one consistent wrapper every
node goes through rather than being reinvented per node.

## 14. Before you say a task is done

Run through this, out loud, before reporting anything as finished:

- Does this match an existing pattern already in the repo, or did I
  invent a new one without a reason to?
- Did I add a table or column with user data, and if so, did every query
  against it in `db/` get an explicit user_id filter?
- Did I add or touch a pipeline node, and if so, does it log to
  `pipeline_steps` on both success and failure, and does it fail in a way
  the graph can route around instead of dying silently?
- Did I paginate anything that returns a list?
- Are there any commented-out blocks or unused imports left behind?
- Did I use the typed client for every API call, no raw fetch calls, and
  `BaseLLMProvider` (or, in `inroad-sourcing`, `StructuredLLMProvider`) for
  every model call, no direct SDK calls?
- Does every new function, node, and component have real types, no
  `any`, no untyped dict, no bare state object passed between graph
  nodes?
- Did I test the actual failure path, not just the happy path, at least
  once, including what happens when an external call (Olostep, the LLM,
  a scraped page) comes back malformed or times out?
- Would a teammate reading this file for the first time understand what
  it does within thirty seconds, without needing me in the room?

If the answer to any of these is no, fix it before calling the task
complete, don't leave it as a note for later.

---

## File organization: hooks, utils, pipeline nodes, and jobs

**Hooks (`hooks/` in frontend).** One hook per file, filename matches
the hook name (`useCompanies.ts` exports `useCompanies`). A hook does one
job: a data-fetching hook fetches and exposes loading/error/data state,
it doesn't also own unrelated UI state or trigger side effects that
aren't obviously part of "fetching this data." If a hook needs to do two
distinct things, that's two hooks, composed together in the component
that uses them, not one hook doing both. Every hook has a typed return
value, no inferred-from-usage shapes.

**Utils / lib.** A util is a pure function: same input, same output, no
side effects, no API calls, no reading from global state. If a function
needs to make a network call, touch the database, or depend on request
context, it's not a util, it belongs in the service layer instead.

Never create a single catch-all `utils.ts` or `helpers.ts` that
accumulates unrelated functions over time, that file always turns into a
junk drawer nobody wants to touch and everybody's scared to refactor.
Group utils by the domain they serve: `utils/dates.ts`, `utils/format.ts`,
`utils/validation.ts`. If a function only has one caller and isn't
conceptually reusable, it doesn't need to live in `utils/` at all, keep it
next to the one place that uses it until a second caller actually shows
up (this is the same YAGNI/DRY reasoning as above, applied to file
placement).

Every util function is small enough to unit test in isolation with no
setup beyond its direct inputs. If a "util" needs mocks or fixtures to
test, that's a sign it's not actually a pure util.

**Pipeline nodes (`inroad-api/app/pipelines/`).** One node per file,
filename matches the node's function name. A node file contains the node
function and nothing else, no shared helper that a second node also
needs, that helper goes to `services/` where both nodes can call it. The
graph definition file (`research_graph.py`, `outreach_graph.py`) only
wires nodes and edges together, it imports nodes, it does not define
node logic inline. Conditional edges (the quality-retry logic, for
example) are their own small named functions, not an inline lambda
buried in the graph wiring, since that's exactly the kind of logic
someone will need to find and change later without reading the whole
graph to locate it.

Every node function has the same shape: typed state in, typed state out,
wrapped by the same step-logging behavior (write to `pipeline_steps` on
entry and on exit, success or failure) so that behavior lives in one
place, not copy-pasted into every node.

**arq jobs (`inroad-api/app/jobs/`).** One job per file. A job function
is thin: it creates or resumes a `pipeline_runs` row, invokes the
relevant LangGraph graph, and lets the graph's own node-level logging
handle the rest, it is not where business logic or retry logic lives,
both of those belong one layer down. A job is idempotent with respect to
being retried by arq itself, running it twice for the same trigger should
not produce duplicate companies or duplicate outreach drafts, check for
an existing in-progress or completed run before starting a new one.

---

## Git and commits

- Commit after every logical change, not one giant commit at the end of a
  session.
- Push immediately after committing.
- No AI attribution in commit messages, no "Generated with Claude" or
  similar, write the message like a person wrote it, describing what
  changed and why.
- A commit message describes the change, not the process. "Add stage
  transition endpoint with first-touch contacted_at logic," not "Update
  companies.py."
