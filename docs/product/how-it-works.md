# How Inroad works

This document follows one person through Inroad, from sign-up to tracking replies. For each step it names the web routes (in `inroad-web/app`) and the API areas (in `inroad-api/app/routers`) that implement it. The examples use the job seeker journey, the most developed one. Differences for other journeys are noted at the end.

```mermaid
flowchart TD
    A[Sign up and verify email] --> B[Onboarding]
    B --> C[Profile and first goal]
    C --> D[Match: companies and roles that fit]
    D --> E[Company dossier]
    E --> F[Contacts]
    F --> G[Outreach draft and review]
    G --> H[Send or schedule via Gmail]
    H --> I[Track: stages, replies, follow-ups]
    I -.ratings and edits.-> D
```

## 1. Sign up

| | |
| --- | --- |
| Web | `/signup`, `/login`, `/verify-email`, `/forgot-password`, `/reset-password`, `/auth/callback` (Google sign-in) |
| API | `/api/auth/*`: signup, verify-email, resend-verification, login, refresh, logout, forgot and reset password, Google start and callback, `/me` |

A person signs up with an email and password, or with Google. Email and password accounts must confirm the address through a link before they can sign in. After sign-in the app checks whether the person has a profile and at least one goal. If not, it sends them to onboarding. If so, it opens the Today view at `/overview`.

## 2. Onboarding

| | |
| --- | --- |
| Web | `/onboarding` (a step flow driven by a `step` query parameter) |
| API | `/api/onboarding/draft`, `/lookup/retry`, `/lookup/link`, `/understand`, `/complete`; `/api/resume/parse`; `/api/journey-recommendation` |

Onboarding is short. It does three things.

1. **Look the person up.** From the verified account email, Inroad checks a fixed chain of free public sources (for example the email's own domain, GitHub, Gravatar and a personal site). No language model is used in this step. The person sees what was found and can correct it or add a link. If nothing is found, they continue without it.
2. **Read two answers back.** The person writes a few free-text lines about themselves and what they want. One model call turns them into structured rows (target roles, work preference, regions and so on). The person confirms the read-back before anything is written to the profile.
3. **Choose a path.** Inroad suggests a journey (job seeker, founder, explore, meet people) and the person picks one. Founders add a product and its website, which Inroad can read to prefill the details.

Progress is saved as an onboarding draft, so leaving and coming back resumes the flow. On completion the API creates the profile and the first goal.

## 3. Profile and resume

| | |
| --- | --- |
| Web | `/profile`, with a resume manager and a career document |
| API | `/api/profile` (get, put), `/api/resume/parse`, `/api/career-arc` (upload, parse status, get, put) |

The profile holds contact details, links, work history, education, projects, certificates, languages, a summary and search preferences: target roles, work preference (remote, hybrid, onsite, relocation), regions, and places to leave out. A resume upload (PDF or DOCX) is parsed into these fields. A separate **career document** captures roles, stories, strengths and recognition in more depth, and each item can point at evidence from the resume.

The profile is the single source the rest of the product runs on. Editing it changes later matches.

## 4. Matching

| | |
| --- | --- |
| Web | `/research` (Find companies), `/companies`, `/opportunities` |
| API | `POST /api/companies/match`, `GET /api/companies/match/latest` and `/{run_id}`; `/api/goals/{goal_id}/job-seeker/readiness`; `/api/discover/*` |

A match run is a background job. Inroad builds a minimal discovery request from the profile (roles, skills, city, remote flag) and sends it to `inroad-sourcing`, which returns candidate companies and open roles from public sources. `inroad-api` ranks them against the full profile, applies the person's exclusions, and researches the best candidates. Progress is shown as the run goes.

Each match has a **fit score**, **reasons** in plain words, and the role it matched, with a link to the posting. A **readiness** check tells the person how complete their profile is for matching and what to add. A person can rate a match or a role with a thumbs up or down. Ratings change later ranking. See [features](features.md#match-ratings-and-learning).

The Discover page also offers search chips written from the profile, and results for a typed query.

## 5. Company research and the dossier

| | |
| --- | --- |
| Web | `/research` (research by domain), `/companies`, `/companies/[id]` |
| API | `POST /companies/research`, `POST /companies/research/stream`, `GET /companies`, `GET /companies/{id}`; `GET /api/research/history` |

A person can research any company by typing its domain, or open one from the match list. The API worker submits the domain to `inroad-sourcing`, which crawls the company's own pages and public sources, extracts facts with a language model, and returns a **dossier** where each fact keeps the excerpt and URL it came from. The API adds the person's own enrichment, saves the result for that user and shows progress per source as it runs.

The company page at `/companies/[id]` shows a data-quality panel, why the company fits this person, things worth mentioning, fitting roles, a short summary, a facts table, hiring, people, news and the person's own relationship to the company (stage, notes, primary contact). Where two sources disagree, the page shows both.

A company can also be sent to the resume tailor at `/companies/[id]/tailor`, which shows how the resume meets one role's requirements, with evidence from the resume, and proposes edits to its own lines. An edit to a line the resume does not contain is dropped.

## 6. Contacts

| | |
| --- | --- |
| Web | `/contacts`, `/contacts/[id]` |
| API | `GET /people`, `GET /people/{id}`, `POST /companies/{id}/contacts/search`, `POST /people/{id}/enrich`, `PATCH /people/{id}/stage`, `POST /people/{id}/outcome` |

For a researched company Inroad lists people found from public sources, grouped by role (founder, executive, HR, recruiter, employee) and ranked for who is worth writing to, with a reason. An email address carries a **status** that says how it was obtained or checked: published on a company page, verified, accept-all, unverified, guessed, bounced or unknown. If the person has connected Apollo, Hunter or Prospeo, Inroad can use those to look up or check an address, with the person's own key.

Anyone can be marked with an outcome (bounced, wrong person, no reply) so Inroad stops suggesting them.

## 7. Outreach

| | |
| --- | --- |
| Web | `/messages`, `/messages/new`, `/messages/review`, `/messages/[personId]`, `/contacts/[id]` |
| API | `/people/{id}/outreach` (drafts, runs, edit, Gmail draft, send, schedule), `POST /outreach/approve-batch`, `GET /review`, `/api/do-not-contact`, `/api/outreach/domain-check` |

Drafting is a background run for one person. In order:

1. Inroad builds an **evidence pack** for the person: facts from their public pages and the company dossier, each with a source and a strength. The pack is marked ready, thin or needs context.
2. Code chooses the angle. The model writes one message from the chosen fact.
3. A checker rejects drafts that invent numbers or praise, paste page text, include links, use placeholders or stock phrases, or ask for a job, a referral or money. A failed draft is repaired a few times and then refused rather than shown.
4. The draft is saved. It waits in the **review queue** at `/messages/review`.

The person edits the draft and decides. They can save it as a draft in their own Gmail, send it now, or schedule it. Before any send, Inroad checks the do-not-contact list, whether the address has bounced, the daily cap, and the sender's domain setup. A draft that was already sent is never sent twice. Scheduled sends sit in the database and are picked up by a worker, so a restart loses nothing.

Follow-ups are offered in a sequence whose length follows the person's cadence setting (light, standard or aggressive). A follow-up is drafted only if there was no reply, no bounce and the gap has passed.

Sending mode is `manual` by default: the person approves every message. An `automatic` mode exists for first messages only, and only under strict rules (strong evidence, a verified or published address and a record of earlier manual approvals). Every automatic decision is logged and readable in Settings.

## 8. Tracking

| | |
| --- | --- |
| Web | `/overview` (Today), `/companies/pipeline` (Stages), `/contacts`, `/notifications` |
| API | `GET /today`, `PATCH /companies/{id}/stage`, `PATCH /people/{id}/stage`, `/notifications` |

- **Stages.** Companies move through researched, contacted, responded, interviewing and closed (or rejected). People move through found, contacted, replied and closed. Moving a company or person updates the board.
- **Replies and bounces.** For mail sent from the person's Gmail, Inroad reads message headers only. A reply marks the person as replied and stops follow-ups. A bounce marks the address bad. Automatic replies are ignored. Threads older than a set window are not watched.
- **Today.** A daily list of what needs attention: replies to answer, interviews, follow-ups that are due and new people to reach out to. Items can be snoozed or marked done.
- **Notifications.** If the person opts in, new public hiring posts and company news that fit their roles appear in a bell and at `/notifications`. Each shows why it matched and links to its source. See the [opportunity feed](../architecture/services/intelligence.md).

## Other journeys

| Journey | Entry points | API area |
| --- | --- | --- |
| Founder | `/product` and `/product/new` (the product and website report), `/research` (find customers), `/companies` (customers), `/companies/competitors`, `/contacts` (people at customers), `/messages`, `/deals` (from first email to customer) | `/api/goals/{goal_id}/founder/*` |
| Meet people | `/contacts` and `/messages` for the goal | `/api/goals/{goal_id}/meet-people/*` |
| Explore | `/explore`, `/explore/[industry]` and its pages, `/saved` | `/api/explore/*`, `/api/saved` |

A person can switch between goals from the goal switcher in the dashboard. Each goal has its own companies, people and drafts.

In the founder journey a person also:

- says what they sell by typing, speaking or adding a file;
- keeps track of the day on `/tasks` and `/notifications`, with their own reminders;
- sets how emails should sound on `/writing`, and changes one email to be shorter or warmer;
- sends an answer to a customer from their own Gmail after confirming it;
- sets their own checks on `/rules`, and sees how well each company fits;
- stops a search, searches for companies like one they name, or lets it repeat daily or weekly;
- looks back on `/history` and `/reports`.

## Assistants

Two surfaces run in `inroad-agents` and are reached through `inroad-api`:

- **Ask Inroad**, a chat panel (`/api/ask/*`). It can read the person's pipeline, answer questions, and propose actions such as writing a message. Actions that change anything wait for the person's approval. Where the browser supports it, the person can talk instead of type. The browser turns speech into text, and Inroad gets only the text.
- **Projects** (`/projects`, `/api/projects/*`), work the person asks for that an agent plans and runs. The person can preview, approve, pause and resume.
