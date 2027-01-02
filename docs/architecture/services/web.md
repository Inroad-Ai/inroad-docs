# introlee-web

`introlee-web` is the Next.js frontend. It renders every screen and talks to exactly one backend, `introlee-api`, through a typed client generated from the API's OpenAPI schema. It holds no product logic that the API does not also enforce, and it never calls sourcing, intelligence or agents directly.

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
| `(dashboard)` people and messages | `/contacts`, `/contacts/[id]`, `/contacts/keep-in-touch`, `/contacts/requests`, `/people`, `/compare`, `/messages`, `/messages/new`, `/messages/review`, `/messages/[personId]` | Signed in and onboarded |
| `(dashboard)` founder | `/product`, `/product/new`, `/companies/customers/[rank]`, `/companies/competitors`, `/companies/investors` | Signed in and onboarded |
| `(dashboard)` explore | `/explore`, `/explore/map`, `/explore/[industry]`, `/explore/[industry]/[problem]`, `/explore/[industry]/primer`, `/explore/[industry]/people`, `/explore/[industry]/moving`, `/explore/people`, `/explore/primer`, `/explore/moving`. Top-level `/primer` and `/moving` show a "not open yet" screen. See [Industry Explore](../industry-explore.md) | Signed in and onboarded |
| `(dashboard)` account | `/profile`, `/settings`, `/integrations`, `/notifications` | Signed in and onboarded |
| `(dashboard)` assistant | `/projects`, `/projects/[id]`, `/coach` | Signed in and onboarded |

### Founder product form

A founder describes the product with one short form, `ProductBasics`: name, one sentence, what kind of product, who buys it, and where the customers are. The same form shows in three places: the last onboarding step when the founder has a website (`StepCheckProduct`, filled from the site read), the last onboarding step without one (`StepProduct`), and the top of `/product`. "Who buys it" is a list of chips picked from ideas or typed by hand, up to 6. The ideas are the site read's own suggestions first, then a fixed list for the product kind (`lib/founder/buyer-suggestions.ts`), so the kind question comes first.

`/product` adds one more card below, `ProductExtras`, with the optional fields: website (and "Read my site again"), price, features, tools buyers use, existing customers, who to leave out, category and description. A site read fills what it found; the rest stays empty for the founder.

### Founder Companies page

The founder's list of customers from a search is called Companies (`/companies`, nav label in `lib/journeys/config.ts`, rendered by `LiveCustomersPage`). A second tab, Market brief, shows `MarketBrief`. Each company gets a contact state from `lib/founder/leads.ts`: Ready to contact (a checked email, a contact form, a join or profile page, or a phone number), Email unsure (only an unchecked email), or No contact yet. A company with a started message shows the message status instead. One row of tabs (`LeadFilters`) filters the list by that status (`leadBucket`): All, Ready to contact, Email unsure and No contact yet, then Draft, Sent and Replied once any company has one. The counts add up to the total.

Above the list sit a customer type picker, a search box and a sort: Ready to contact first (companies that can be contacted first, then rank) or Recently found first. The first 10 companies show, with "Show all N companies" below; a search, filter or type shows every match. Export list downloads the list as CSV.

`CustomersTable` has one row per company: Company (name, kind and site), Why now, Write to (the named buyer, or "Nobody found yet"), Where it is (the status and `WriteMessage`), and Found. Companies the newest search found first carry a New badge. Clicking a row opens the company in a `Drawer` on the right (`/companies/customers/[rank]`, `LiveCustomerPage`), over the list, which stays mounted with its filters (`app/(dashboard)/companies/(list)/layout.tsx`). The drawer shows Why now, What they said (the proof), Facts, People and Competitors, with Write a message, Not a fit, and Previous and Next at the bottom. Close or Escape goes back to the list.

People (`/contacts`, `BuyersTable`) lists every named buyer from the latest search: Person (name and title), Company, Best way (a saved email first, then the best found route) and Where it is, with Write a message. Clicking a row opens that person's page once a message is started, otherwise the company drawer. People with a way to reach them come first.

### Meet people pages

Meet people uses the layouts in [Page standards](../../design/page-standards.md). This is which page uses which, and what each one adds.

| Page | Layout | What is specific to Meet people |
| --- | --- | --- |
| Home (`MeetHome`) | `HomeTemplate` | The numbers go from the people searched to the people met. "Nobody to show yet" appears only once the list has loaded and is empty |
| People (`PeopleBrowser`) | `ListPage` | Tabs by status, then search, place, industry, reason and order. A filter nobody has a value for is left out |
| One person (`PersonDrawer`) | `SidePanel`, size `read` | The reasons and the facts sit side by side when the panel is wide enough. Find customers and Find a job open their people in the same panel |
| Conversations (`ConversationsPage`) | `ListPage` | A board by stage, or a list with 10 a page |
| How we choose (`MeetChoosing`) | `ChoosePage` | Moving a slider shows who would move up or down before anything is saved |
| Reports (`MeetReports`) | `RecordPage` | The answer rate is left out until something has been sent |
| Side by side (`ComparePage`) | `Screen` | Picking who to compare uses the shared search and page numbers |

A page that could not load says so and offers Try again. It never shows the empty state instead, because "Nothing is waiting for you" would be untrue. For drafts, `useLiveReview` returns `problem` and `reload` for this. An address of someone who is not on the goal's list shows `PersonGone`, with a way back to the list.

### Side by side (Meet people)

On the Meet people list, picking two or three people shows Compare in the bulk bar. It opens `/compare?people=id,id,id` (`ComparePage`), which asks the same six questions about each person: what you share, whether you can help them, whether they like messages, who could introduce you, how to reach them, and how well they match. The page has no endpoint of its own. The answers come from the goal's people and its connections (`lib/data/compare-people.ts`), and a fact nobody found is shown as not known.

"Start here" marks who to write to first, in the same order the list uses for "Best reason first". People already written to, turned down, or who said not now are skipped. When the top two rank the same, nobody is marked. The API stores no time zone and no best time to write for a person, so the page does not ask about either.

### Find customers on a phone or tablet

Below 768px Find customers has a bottom bar (`FounderTabBar`): Home, Companies, a raised Talk button, Deals and More, which opens the side menu. The menu slides in from the right there, on the same side as More. From 768px to 1023px the menu button in the top bar opens it instead.

- Companies: the tabs and the search box stay on the page. Below 1024px the other filters and the order sit behind one Filters button, which opens a drawer (`CompaniesTools`, `ShowOnly`).
- Compare: below 768px the companies are listed under each question instead of in a table (`CompareByQuestion`).
- The bar for picked companies stays above the bottom bar and its raised button (`PickedBar`).

### Meet people on a phone

Below 768px Meet people has a bottom bar (`MeetTabBar`, tabs in `lib/journeys/meet-tabs.ts`): Home, People, Messages, Conversations and More, which opens the side menu. Messages carries the number waiting to be read. The menu button in the top bar is hidden there, because More does the same job.

The two bottom bars are separate components with one shared height (`--size-tabbar`). `DashboardShell` draws the one for the active journey. The side menu itself is `SideRail` in every journey.

Below 640px some screens are arranged differently, with the same data and actions:

- People and Conversations: the search box stays on the page and the filters sit behind one Filters button, as on every list (`ListTools` with `panel`). This also applies up to 1023px.
- People: the bar for the people picked is fixed above the bottom bar (below 768px).
- Conversations: one stage at a time, picked from tabs that show how many are in each.
- How we choose: once a slider moves, a bar at the bottom says who moves and saves the change (`ChoosingBar`).

On Messages, below 1024px, tapping a line shows the proof it stands on right under the line (`ProofUnder`). From 1024px the proof cards sit beside the letter.

Which journeys a person can choose is controlled by `lib/features.ts`, which also has switches for areas that should be hidden until their backend exists.

### Starting a customer search

A founder pastes a website, or up to 10 of them in Add a pipeline, and confirms once. Each confirmed product is read and then searched, with no second click. The question "Who do you want to find?" is optional: `lib/founder/buyer-from-goal.ts` fills it from the founder's own sentence, so "dental clinics in Manchester" becomes local places in one city. The founder can change every part of it.

A search starts with one kind of buyer: the one the founder named or, when they named none, the main buyer on the website. Other kinds are only offered, with a link to Campaigns, because each one the founder did not ask for spends credits and fills the list with companies they did not want.

### What a customer search shows on Home

While a search runs, Home shows its steps and its results as they arrive, buyers first (`BUYERS_FIRST` in `lib/founder/build-steps.ts`). When it has finished, Home says so. A search that found nobody says what it looked for, how it looked (the notes that come with the result) and what to change (`emptyResult` in `lib/founder/results.ts`).

A link to a company names the company as well as its place in the list, because the place changes when a new search adds results. A link that names no company opens the search it was made from, never the newest one. A company that has left the list says so.

## Auth and session handling

The API issues a short-lived access token and a longer-lived refresh token. The web app stores both as cookies so server code can read the same value without an extra round trip.

```mermaid
sequenceDiagram
    participant B as Browser
    participant M as middleware.ts (edge)
    participant L as (dashboard)/layout.tsx
    participant A as introlee-api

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

Two options of `useLive` cut waiting, and each has a case where it must stay off:

- `shared`: components that ask for the same key at the same time get one request between them. Use it only for a loader that does nothing but read, because one component's loader runs for all of them.
- `kept`: a page that was open before shows its last answer at once while it is read again. Leave it off for data that fills in a form. The form would start from old values and save them over newer ones, so `PersonGate`, which feeds the call and reply forms, waits for a fresh read.

The requests on their way and the kept answers live in `lib/data/live-store.ts`, in memory only, at most 40 answers. Each one belongs to the person who was signed in when it was read, and signing out empties the store. Any `invalidate` drops every kept answer, not only those under its prefix, because one change shows in several places: a sent message moves a card, a count in the menu and a number in the report. To read something again when nothing was written, use `refresh`, which leaves the kept answers alone. The menu does this for its counts on every page. An empty answer is never kept, because a Meet people goal without a search starts a paid one.

A screen whose backend is not ready shows a `NotOpenYet` placeholder. There is no sample data and no mock mode.

### Long-running work

Three patterns cover work that takes more than a request:

1. **Polling a run.** `lib/run-polling.ts` polls a pipeline run until it is no longer `pending` or `running`, with an interval, an attempt budget and an abort signal. Match runs, outreach draft runs and several journey runs use it.
2. **Streaming research.** `lib/research-runs.tsx` calls `POST /api/companies/research/stream` and reads the event stream, showing per-source progress. If the API answers with a header that marks the run as resumable and the connection drops, the stream reopens and the API replays progress from the start.
3. **Streaming chat.** Ask Introlee reads the API's server-sent event relay (`lib/ask/live.ts`) and renders answer text, tool steps, result blocks and approval cards. Only http and https links in streamed items are rendered. Tables, charts and diagrams are checked in `lib/ask/visuals.ts` before they are drawn, and one that does not hold together is skipped.

### Live work

`/live` shows what a goal's searches are doing and what they did. What runs now comes from `GET /api/goals/{id}/work`. The history comes from `GET /api/goals/{id}/work/history`, which covers 7, 30 or 90 days: totals, a chart by day, and each run with what it looked for and the first five people, customers or companies it found.

The search words, filters, period, page and the choice of list or table are kept in the address (`useWorkQuery`), so a reload, a shared link or the back button shows the same view. If the history cannot be read, the page says so, offers to try again and still lists the last few runs.

### Results of a goal's research

`useGoalResearch` reads a goal's research every four seconds while it runs, and new results join the top of the list as each step ends. After a run is started, the page counts it as running until a read that introlee-agents answered says otherwise. Without that rule, one lost read would show the previous run's "Done" while the new one is still working.

A result can be saved, asked about, opened at its source, or written to. Writing is offered only when the API names the person (`person_id`), which it does when the goal already holds exactly one person of that name whose organization does not contradict the finding.

### Founder reach-out

The write drawer and thread for a founder's customer (`FounderDraftEditor`) have three parts. `ReachTo` says who the message goes to: the buyer and company, the email address with its trust badge and a Change link, or a box to type one and "Find their email" (`POST /api/people/{id}/enrich`, which needs a connected Apollo, Hunter or Prospeo; without one it links to Connections). It also says whether Gmail is connected. Below the message, `ReachActions` shows one main button picked by `mainAction` in `lib/founder/outreach.ts`: Send email when there is an address and Gmail, Connect Gmail to send when Gmail is missing, or copy the message and open the contact page when there is no address. Send asks once in `SendConfirm`, with the bounce warning for an unchecked address in the same step. Gmail drafts, Send later, Open in my email app, Save draft and Write it again sit below as smaller buttons.

Once sent, `SentCard` shows when and to whom, links to the Gmail thread (`gmail_thread_id` on the founder contact), and says that replies and bounces are checked every 30 minutes. `FollowUps` writes the next follow-up, which goes in the same Gmail thread, until the contact replies. The "How did it go?" outcome buttons show only once a message was sent. On `/messages`, `FounderMessagesList` has its own tabs (All, Not started, Drafts, Scheduled, Sent, Replied, with counts) and a search by company, person or subject (`filterContacts`); the older tabs show only when there are other messages.

### Founder investors page

`/companies/investors` (`LiveInvestorsPage`) lists who funded the founder's competitors, from `run.investors` on the founder run. Each investor is a tile with the competitors it backs; each backing shows the round when known, the quoted words that name the investor, and a link to the funding news or the investor's own portfolio page. An angel investor (one person, `kind: "angel"`) shows an Angel badge beside the name. Investors that back more competitors come first, in the order introlee-sourcing returns them. A run saved before this field existed reads as an empty list, and the page says to search again. The side navigation has its own Investors entry, beside Competitors.

### Founder searches add up

A founder run read from the API holds every finished search of the product together, and `run.searches` lists them, newest first. `SearchGate` keeps the last finished search on screen while a new one runs or after one fails, with a line above it that says so (`shownRun` in `lib/founder/searches.ts`). Companies, People, Competitors and Investors pass `bySearch`: once there are two searches, a Show picker offers all searches or one of them, kept per product in the browser (`useChosenSearch`). Companies also sorts by ready to contact or recently found, and tags the companies the newest search found first as New. Search again says new results join the lists and nothing is removed.

## Typed API client generation

`lib/api-client/schema.d.ts` is generated from the running API's `/openapi.json` and is never edited by hand.

```bash
cd ../introlee-api && uv run uvicorn app.main:app --port 8000
cd ../introlee-web && pnpm generate-api-client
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

See [Page standards](../../design/page-standards.md), [Design tokens](../../design/tokens.md) and [Code standards](../../engineering/code-standards.md).

## Configuration

| Variable | Scope | Purpose |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Browser and server | Base URL of the API. No trailing slash. The API's `ALLOWED_ORIGIN` must include the origin this app runs on |
| `JWT_SECRET` | Server only | Same signing secret as the API, used only to verify access tokens locally |
| `NEXT_PUBLIC_POSTHOG_KEY` | Browser | PostHog project key. Empty, the default, sends no analytics. Inlined at build time. See [ADR 0020](../../decisions/0020-product-analytics-from-the-browser.md) |
| `NEXT_PUBLIC_POSTHOG_HOST` | Browser | PostHog address. Defaults to `https://us.i.posthog.com` |

## Running and testing

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

CI runs `format:check`, `typecheck`, `test` (Vitest, under `lib`, `components` and `scripts`), `lint` and `build`, plus a malware scan. The repository includes deployment config for Vercel and Netlify.
