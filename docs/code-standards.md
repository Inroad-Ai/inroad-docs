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
- A React component renders one piece of UI. If it has more than one
  reason to change, break it apart.
- If a file crosses roughly 200-300 lines, stop and ask whether it's
  actually two files pretending to be one.

## 2. Stay inside your layer

Backend: routers call services, services call the db layer, schemas
define shape. A router never talks to the database directly. A service
never touches HTTP request/response objects. If you catch yourself
importing something from the wrong layer, that's a sign the code belongs
somewhere else, not a sign to add an exception.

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

## 4. No silent failure

Every external call (API, database, third-party fetch) can fail. Handle
it explicitly:

- Catch specific errors, not bare `except:` or `catch (e) {}`.
- If you catch an error and don't re-raise it, that's a deliberate
  decision, write a one-line comment saying why swallowing it is correct
  here.
- Never return `null`, `None`, or an empty object to paper over a failure
  the caller needs to know about. Let it fail loudly, or return a result
  that clearly says "this failed" (a typed error, a status field), not a
  value that looks like success.

## 5. No dead code, no commented-out code

If code isn't used, delete it. Git history is where old code goes to be
remembered, not a comment block. A commented-out block left "just in
case" is a question nobody's going to come back and answer, delete it,
trust git.

Same for unused imports, unused variables, unused function parameters.
If the linter flags it, fix it, don't suppress the warning.

## 6. No magic values

A number or string with meaning gets a name.

Bad: `if retries > 3`
Good: `MAX_RETRIES = 3` then `if retries > MAX_RETRIES`

This applies to stage names, status strings, timeout values, anything
that shows up more than once or would be unclear to someone reading it
cold.

## 7. Types are not optional

Backend: every function signature is typed. Every API input and output
has a Pydantic model. `Any` or `dict` as a return type is a last resort,
not a default.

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
arbitrary.

## 9. Don't build a second way to do something that already has a way

Before writing a new service function, component, or utility, check if
one already exists that does this or something close to it. Extend or
reuse it. Two slightly different functions that both fetch a company by
id is a bug waiting to happen, not two features.

This applies especially hard to: API calls (use the generated typed
client, always, never a second hand-written fetch), styling (use existing
tokens and components from `ui/`, don't hardcode a color or spacing value
that already has a token), and state management patterns (match how the
rest of the app already handles loading/error/empty states, don't
invent a new pattern per page).

## 10. Every table with user data has RLS, every query is scoped

No exceptions, no "I'll add it later." A migration that creates a table
holding user data and a migration that enables RLS on it are the same
migration, not two.

Even with RLS in place, service-layer queries filter by user_id
explicitly. RLS is the backstop, not the only line of defense.

## 11. Validate at the boundary

Any data coming from outside the system (a request body, a third-party
API response, a scraped page, user input) gets validated the moment it
enters your code, before it's used or stored. Don't pass unvalidated data
deeper into the system and hope something downstream catches it.

## 12. No N+1, no unbounded fetches

If a loop makes a database call or an API call per iteration, that's a
bug, not a working solution, fix it to batch before calling it done.

Every list endpoint is paginated from day one, even if the table is
small today. "It's fine for now, we'll fix it later" is how a table with
20 rows becomes a table with 20,000 rows and a broken page.

## 13. Every function does what its name says, nothing extra

If a function called `saveCompany` also sends an email as a side effect,
that's a bug in the making, not an efficiency. Side effects are either in
the name (`saveCompanyAndNotify`) or they don't happen inside that
function, call the second thing explicitly from the caller instead.

## 14. Before you say a task is done

Run through this, out loud, before reporting anything as finished:

- Does this match an existing pattern already in the repo, or did I
  invent a new one without a reason to?
- Did I add a table or column with user data, and if so, did I also add
  RLS and an explicit user_id filter in the service layer?
- Did I paginate anything that returns a list?
- Are there any commented-out blocks or unused imports left behind?
- Did I use the typed client for every API call, no raw fetch calls?
- Does every new function and component have real types, no `any`,
  no untyped dict?
- Did I test the actual failure path, not just the happy path, at least
  once?
- Would a teammate reading this file for the first time understand what
  it does within thirty seconds, without needing me in the room?

If the answer to any of these is no, fix it before calling the task
complete, don't leave it as a note for later.

---

## File organization: hooks, utils, and shared code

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
