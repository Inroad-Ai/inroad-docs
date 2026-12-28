# inroad-web

`inroad-web` is the Next.js frontend. It renders every screen and talks to exactly one backend, `inroad-api`, through a typed client generated from the API's OpenAPI schema. It holds no product logic that the API does not also enforce, and it never calls sourcing, intelligence or agents directly.

## Tech stack

Next.js 15 with the App Router, React 19, TypeScript, Tailwind CSS driven by design tokens, `openapi-fetch` and `openapi-typescript` for the API client, `jose` for token verification, Zod for form schemas, Framer Motion and Recharts for motion and charts, Vitest for unit tests. The package manager is pnpm.

## Route map

Routes are grouped by App Router route groups. The group name does not appear in the URL.

| Group | Routes | Access |
|---|---|---|
| `(marketing)` | `/`, `/privacy`, `/terms` | Public |
| `(auth)` | `/login`, `/signup`, `/check-email`, `/verify-email`, `/forgot-password`, `/reset-password`, `/auth/callback` (Google) | Public |
| `(onboarding)` | `/onboarding` | Signed in |
| `(dashboard)` overview | `/overview`, `/overview/welcome` | Signed in and onboarded |
| `(dashboard)` job search | `/opportunities`, `/research`, `/research/results`, `/companies`, `/companies/[id]`, `/companies/[id]/tailor`, `/companies/pipeline`, `/saved` | Signed in and onboarded |
| `(dashboard)` people and messages | `/contacts`, `/contacts/[id]`, `/contacts/keep-in-touch`, `/contacts/requests`, `/people`, `/messages`, `/messages/new`, `/messages/review`, `/messages/[personId]` | Signed in and onboarded |
| `(dashboard)` founder | `/product`, `/product/new`, `/deals`, `/companies/customers/[rank]`, `/companies/compare`, `/companies/[id]/prep`, `/companies/[id]/done`, `/companies/competitors`, `/companies/investors`, `/messages/[personId]/reply`, `/tasks`, `/history` | Signed in and onboarded |
| `(dashboard)` explore | `/explore`, `/explore/map`, `/explore/[industry]`, `/explore/[industry]/[problem]`, `/explore/[industry]/primer`, `/explore/[industry]/people`, `/explore/[industry]/moving`, `/explore/people`, `/explore/primer`, `/explore/moving`. Top-level `/primer` and `/moving` show a "not open yet" screen. See [Industry Explore](../industry-explore.md) | Signed in and onboarded |
| `(dashboard)` account | `/profile`, `/settings`, `/integrations`, `/notifications` | Signed in and onboarded |
| `(dashboard)` assistant | `/projects`, `/projects/[id]`, `/coach` | Signed in and onboarded |

### Founder navigation and Home

For a founder goal the side navigation lists Home, Tasks and Notifications, then Companies, Emails, Deals, Website report, People, Competitors and Investors, then Live work, History and Reports, then How we choose and How we write. Counts come from `lib/founder/menu.ts` and `menu/TaskCounts.tsx`. The pipeline card shows progress toward the first ten customers. On a phone, `FounderTabBar` adds a bottom bar with Home, Companies, Deals and More; its talk button is disabled and marked Soon.

Home (`/overview`, `FounderHomePage`) shows the next step until a search has companies. Then it shows the companies with a reason to buy and the emails that need a yes. Once an email is sent it also shows a funnel, any answer and this week's work (`lib/founder/daily.ts`). Home also has due reminders, up to three questions about missing product facts, the choice of how often to search again and, when a later search found something, New since you asked.

### Founder setup and results

The last onboarding step for a founder is the short product form. If there is a website, the site is read first and `StepCheckProduct` asks the founder to check what was filled. Setup then ends on a "See results" screen (`SearchResults`) that shows the search as it runs: what it is doing, what it knows, the companies so far and a first email. When nothing or only a few companies fit, it offers to change the request, or to look anywhere when the search is limited to a place.

A running search can be stopped from the results screen, which keeps the companies found so far, and Tell me when one shows up asks for later notices. When there are no companies, the founder can name one they would love to have and search for others like it.

The product form also takes input two other ways (`ProductInputs`): the founder can say what the product does (shown only where the browser has speech recognition, see [Talk to Inroad](#talk-to-inroad)), or Add a file (PDF, DOCX or text), which fills the answers from what the file says.

### Founder daily pages

| Route | What it shows |
|---|---|
| `/tasks` | Answers, emails, calls and reminders that wait, split into Today and Later, with scheduled sends, the week ahead and what was done lately |
| `/notifications` | For a founder goal: answers, finished searches, booked calls and reminders, what comes next, mark all as read and a switch per group. Other journeys keep their own page |
| `/history` | What happened in the pipeline by day, filtered to the founder or Inroad, with a CSV download |
| `/reports` | For a founder goal: weekly numbers, answers by kind of customer, answer times, what was left out and next steps. Download as PDF uses the browser's print |
| `/writing` | How we write: rules, tone, never on Friday, a trial email and what the founder's edits changed |
| `/rules` | How we choose, with Your checks: the founder's own must-haves and how important each is |

Customer rows and the company drawer show the check marks that come with each search result.

### Founder website report and product form

A founder describes the product with one short form, `ProductBasics`: name, one sentence, what kind of product, who buys it, and where the customers are. "Who buys it" is a list of chips picked from ideas or typed by hand, up to 6. The ideas are the site read's own suggestions first, then a fixed list for the product kind (`lib/founder/buyer-suggestions.ts`), so the kind question comes first.

`/product` is titled Website report. Above the form, `SiteReport` says which of four things a buyer looks for the last site read found: what the product does, who it is for, a price and a named customer. It lists what to add for each missing one. It reports only what the read found (`lib/founder/site-report.ts`). Three rings above come from the API's website check: how fast the site opens, its safety checks and which pages AI assistants can read (`lib/founder/site-check.ts`). Below it is the product form with its optional fields (website, price, features, tools buyers use, existing customers, who to leave out, category and description).

### Founder Companies page

The founder's list of customers from a search is called Companies (`/companies`, rendered by `LiveCustomersPage`). A Market brief button opens `MarketBrief`. Tabs split the list into Write to these, Waiting for them, Talking and All. A search box, filters by how a company can be reached and by customer type, "Show only" (kinds of email address) and a sort (Newest first or Ready to contact first) narrow it (`lib/founder/companies.ts`). The list can be downloaded as CSV.

`CustomersTable` has one row per company: why now, who to write to, where it is and when it was found. Companies the newest search found first carry a New badge. Clicking a row opens the company in a drawer on the right (`/companies/customers/[rank]`, `LiveCustomerPage`), over the list, which stays mounted with its filters. The drawer shows why now, the proof, facts, people, competitors and history, with Write a message, Not a fit, Previous and Next. Ticked rows can be compared, downloaded, marked not a fit, or opened as emails.

`/companies/compare` (`ComparePage`) puts two or three companies side by side: whether they need it now, who decides, whether they can be reached and whether they use a competitor. It marks which one to start with. Whether they can pay and how long it takes show as Soon.

People (`/contacts`, `BuyersTable`) lists every named buyer from the latest search, with the best way to reach each one. People with a way to reach them come first.

Which journeys a person can choose is controlled by `lib/features.ts`, which also has switches for areas that should be hidden until their backend exists.

## Auth and session handling

The API issues a short-lived access token and a longer-lived refresh token. The web app stores both as cookies so server code can read the same value without an extra round trip.

```mermaid
sequenceDiagram
    participant B as Browser
    participant M as middleware.ts (edge)
    participant L as (dashboard)/layout.tsx
    participant A as inroad-api

    B->>M: request /overview
    M->>M: verify access cookie (HS256, JWT_SECRET)
    alt access token missing or expired
        M->>A: POST /api/auth/refresh (refresh cookie)
        A-->>M: new access token
        M->>M: set cookie on request and response
    end
    alt no valid session
        M-->>B: redirect to /login
    else valid
        M->>L: continue
        L->>L: verify token again
        L->>A: GET /api/profile (is the user onboarded?)
        L-->>B: dashboard, or redirect to /onboarding
    end
```

Details:

- **Cookies.** `inroad_access_token` and `inroad_refresh_token`. Their lifetimes mirror the API's token lifetimes, and a comment in `lib/auth-native/constants.ts` records that the two must be changed together.
- **Not HttpOnly.** The tokens are written from browser code, which cannot set an HttpOnly cookie. This is a documented trade-off: HttpOnly storage would mean routing every auth call through a Next.js route handler. Keep this in mind when reasoning about XSS exposure, and note the strict link handling described below.
- **Verification.** `middleware.ts` and the dashboard layout verify the access token's signature locally with `jose`. This needs the same `JWT_SECRET` as the API, set as a server-only variable that is never exposed to the browser.
- **Gated prefixes.** `middleware.ts` lists the route prefixes that need a session. Anything else passes through.
- **Onboarding gate.** The dashboard layout redirects a signed-in user with no profile to `/onboarding`. Step 2 is the intake conversation (`StepIntake`), which falls back to two fixed questions. See [../onboarding-intake.md](../onboarding-intake.md).
- **Sign-out.** Calls the API's logout route best-effort and clears both cookies regardless.

## Data fetching and state

There is no global data store for server data. Each piece of product data has a small module and a hook.

| Layer | Location | Role |
|---|---|---|
| API client | `lib/api-client/` | The only way to reach the backend |
| Data hooks | `lib/data/`, `lib/data/live/`, `hooks/` | One hook per entity, returning `loading`, `error` or `ready`. Built on `useLive`, which runs a loader with the signed-in token and supports `reload` without clearing the screen |
| Cache invalidation | `invalidate(prefix)` in `lib/data/use-live.ts` | After a write, reloads every mounted hook whose key starts with the prefix |
| Domain helpers | `lib/*.ts`, `lib/founder/`, `lib/journeys/`, `lib/ask/`, `lib/projects/` | Pure functions and types for fit, funding, outcomes, safe links, and so on, with unit tests beside them |
| Local UI state | `lib/workspace/` | Per-user state kept in `localStorage` under a versioned prefix, exposed with `useSyncExternalStore` |
| Selected goal | `lib/api-client/selected-goal.ts` | Remembers the chosen goal and sends it as an `X-Inroad-Goal` header on every request |

A screen whose backend is not ready shows a `NotOpenYet` placeholder. A single part of a screen with no backend carries a Soon tag. There is no sample data and no mock mode.

### Long-running work

Three patterns cover work that takes more than a request:

1. **Polling a run.** `lib/run-polling.ts` polls a pipeline run until it is no longer `pending` or `running`, with an interval, an attempt budget and an abort signal. Match runs, outreach draft runs and several journey runs use it.
2. **Streaming research.** `lib/research-runs.tsx` calls `POST /api/companies/research/stream` and reads the event stream, showing per-source progress. If the API answers with a header that marks the run as resumable and the connection drops, the stream reopens and the API replays progress from the start.
3. **Streaming chat.** Ask Inroad reads the API's server-sent event relay (`lib/ask/live.ts`) and renders answer text, tool steps, result blocks and approval cards. Only http and https links in streamed items are rendered.

### Founder Emails page and reach-out

`/messages` (`FounderEmailsPage`) shows one email at a time: a queue, the proofs about the company and the founder's product on the left, and the letter on the right. Lines of the letter can be tapped to see what they rest on. `/messages?view=all` lists all messages, with tabs by status, a search, a filter and picking several.

In the letter (`FounderDraftEditor`), `ReachTo` says who the message goes to and offers to find an email (`POST /api/people/{id}/enrich`, which needs a connected Apollo, Hunter or Prospeo). `ReachActions` shows one main button picked by `mainAction` in `lib/founder/outreach.ts`: Send email, Connect Gmail to send, or copy the message. Send asks once in `SendConfirm`.

Once sent, `SentCard` shows when and to whom, links to the Gmail thread and links to the reply page. `FollowUps` writes the next follow-up in the same thread until the contact replies.

`/messages/[personId]/reply` (`FounderReplyPage`) is for an answer. The founder pastes what the customer wrote and the API drafts a reply, with what the customer asks for and what each line rests on. The founder can edit it or say what to change. Send my answer (`FounderReplySend`) asks once more and then sends it from the founder's Gmail. Nothing goes without the second click.

In the letter editor, `SoundChange` rewrites the email as Shorter, Warmer or as the founder says, and the founder keeps the new text or undoes it.

### Founder deals and calls

`/deals` (`DealsPage`) is a board, or a list, with the columns Written, Sent, Answered, Call booked and Customer, plus those who said no. A card joins the saved company with the customer written to, and reads calls and decisions from the API (`lib/founder/deals.ts`). Moving a card updates the person and company stages. Moving a draft that was not sent from Inroad asks first.

`/companies/[id]/prep` is the page before a call. `id` is the customer's person id (a saved company id also works). The founder books the time, then prepares: an aim, lines to say, questions the customer may ask and a checklist. It can save the call to a calendar file.

`/companies/[id]/done` asks how the call went. Notes are turned into promises and a next step for the founder to confirm, then the founder records the decision. A yes shows the new customer page with what to do next and what was learnt. For a no, the founder can pick or type a reason, there and on the deals board.

The call and conversation parts that meet people also uses live in `components/composed/call/` and `components/composed/conversation/`.

### Talk to Inroad

The Ask panel has a voice view (`components/composed/ask/TalkView.tsx`), opened from the microphone beside Ask Inroad or from inside the panel. It listens through the browser's Web Speech API (`hooks/useSpeechInput.ts`, `lib/ask/speech.ts`), shows the words, and sends them as an ordinary Ask question when the founder presses That is all. It can read the answer aloud with the browser's speech synthesis. Anything that changes data still needs a yes on screen. Where the browser has no speech recognition, the microphone buttons are hidden. Inroad receives only the words. See [ADR 0017](../../decisions/0017-browser-speech-recognition.md).

For a founder, an empty Ask panel on Home, Companies, Emails or Deals offers quick questions and actions for that page (`lib/ask/page-actions.ts`).

### Founder investors and competitors pages

`/companies/investors` (`LiveInvestorsPage`) lists who funded the founder's competitors, from `run.investors` on the founder run. Each investor is a tile with the competitors it backs, the round when known, the quoted words that name the investor and a link to the source. An angel investor shows an Angel badge. A run saved without the field reads as an empty list, and the page says to search again.

`/companies/competitors` lists competitors and, when there are at least two, compares the ones used by the most of the founder's companies side by side.

### Founder searches add up

A founder run read from the API holds every finished search of the product together, and `run.searches` lists them, newest first. `SearchGate` keeps the last finished search on screen while a new one runs or after one fails, with a line above it that says so. Companies, People, Competitors and Investors pass `bySearch`: once there are two searches, a Show picker offers all searches or one of them, kept per product in the browser. Search again says new results join the lists and nothing is removed.

## Typed API client generation

`lib/api-client/schema.d.ts` is generated from the running API's `/openapi.json` and is never edited by hand.

```bash
cd ../inroad-api && uv run uvicorn app.main:app --port 8000
cd ../inroad-web && pnpm generate-api-client
```

`client.ts` is hand-written. It wraps `openapi-fetch`, exposes one function per backend call, defines the shared `ApiError`, and derives most types from `schema.d.ts`. Per-journey call files such as `meet-people.ts` use the same client. If `client.ts` stops type-checking after regeneration, a route's shape changed: fix the call site rather than bypassing the client with a raw `fetch`. `pending-paths.ts` holds hand-written types for routes that shipped before the schema was regenerated and is meant to shrink to nothing after each regeneration.

## Component organisation

```
components/
  ui/         design-system primitives (Button, Input, Card, Modal, Tabs, Chip, ...)
  composed/   feature components built only from ui/ primitives, grouped by feature
app/          routes, layouts and page-level composition only
hooks/        shared React hooks
lib/          client, data hooks, domain logic, types
styles/       tokens.css and global styles
```

Rules enforced by convention and review:

- `ui/` is the only layer allowed to reference raw design tokens. `composed/` never hardcodes a colour, spacing value or font size.
- All tokens live in `styles/tokens.css`. A new value is added there first.
- Feature folders under `components/composed/` include `dashboard` (shell, company report, pipeline, people, settings, integrations), `journeys` (per-journey screens), `ask` (chat panel), `onboarding`, `career-arc`, `auth`, `landing` and `progress`.
- Every scraped or user-supplied link goes through `lib/safe-href.ts`, which allows http and https only.
- Missing data is shown as unknown ("Not researched", "Could not tell"), never as a negative fact. Source-backed facts show their provenance.

See [Design tokens](../../design/tokens.md) and [Code standards](../../engineering/code-standards.md).

## Configuration

| Variable | Scope | Purpose |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Browser and server | Base URL of the API. No trailing slash. The API's `ALLOWED_ORIGIN` must include the origin this app runs on |
| `JWT_SECRET` | Server only | Same signing secret as the API, used only to verify access tokens locally |

## Running and testing

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

CI runs `format:check`, `typecheck`, `test` (Vitest, under `lib`, `components` and `scripts`), `lint` and `build`, plus a malware scan. The repository includes deployment config for Vercel and Netlify.
