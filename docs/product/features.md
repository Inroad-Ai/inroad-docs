# Features

A reference for what Inroad does, feature by feature. Each section says what the feature is, where it lives in the UI, and which API area backs it. For the order in which a person meets these features, see [how it works](how-it-works.md).

## Contents

- [Accounts and sign-in](#accounts-and-sign-in)
- [Onboarding](#onboarding)
- [Goals and journeys](#goals-and-journeys)
- [Profile and resume](#profile-and-resume)
- [Opportunity matching](#opportunity-matching)
- [Match ratings and learning](#match-ratings-and-learning)
- [Company dossier and evidence](#company-dossier-and-evidence)
- [People and contacts](#people-and-contacts)
- [Outreach](#outreach)
- [Gmail and other connectors](#gmail-and-other-connectors)
- [Today, stages and notifications](#today-stages-and-notifications)
- [Resume tailor](#resume-tailor)
- [Ask Inroad and Projects](#ask-inroad-and-projects)
- [Founder journey](#founder-journey)
- [Explore journey](#explore-journey)
- [Settings](#settings)
- [Admin](#admin)
- [Not built yet](#not-built-yet)

## Accounts and sign-in

- Email and password, with a verification link that must be used before sign-in works.
- Google sign-in.
- Password reset by email.
- Short-lived access tokens with refresh, checked in the web app's middleware.
- Sign-in and paid routes are rate limited per user or per address.

Web: `/signup`, `/login`, `/verify-email`, `/forgot-password`, `/reset-password`. API: `/api/auth/*`.

## Onboarding

A short step flow that creates the profile and the first goal. It looks the person up from free public sources, reads two free-text answers back as structured rows for confirmation, and asks which journey to start. The path step shows a recommended journey. Progress is saved as a draft. See [how it works](how-it-works.md#2-onboarding).

Web: `/onboarding`. API: `/api/onboarding/*`, `/api/journey-recommendation`.

## Goals and journeys

A **goal** is one pipeline the person runs. It has a journey, a title, an intent (the structured answers that journey needs), a status (active, paused or done) and a priority. Companies, people and drafts belong to a goal, so goals do not mix.

The four journeys are job seeker, founder, explore and meet people. A journey is a package in `inroad-api/app/journeys/` plus one registry line. It declares its intent model, the run kinds it can start and the background job for each. The web app picks the right view for the active goal on shared routes such as `/companies` and `/contacts`.

## Profile and resume

| Capability | Notes |
| --- | --- |
| Contact and links | Name, email, phone, location, LinkedIn, GitHub, portfolio, X. |
| Resume upload | PDF or DOCX, parsed to structured fields. Parsing runs on the platform's own key, not the user's. |
| Work history, education, projects, certificates, languages | Editable lists. |
| Search preferences | Target roles, work preference (remote, hybrid, onsite, relocation), shifts, regions, career field and specialties. |
| Places to leave out | Countries or places the person does not want results from. Matching removes them. |
| Career document | A structured record of roles, stories, strengths and recognition, built from an uploaded document and edited by hand. Items can cite evidence. |

Web: `/profile`. API: `/api/profile`, `/api/resume/parse`, `/api/career-arc`.

## Opportunity matching

Matching finds companies and open roles that fit the profile and ranks them.

- **Discovery.** `inroad-sourcing` returns candidate companies and open roles from public sources. It receives only a minimized request: roles, generic skills, city and a remote flag.
- **Ranking.** `inroad-api` ranks candidates against the full profile. The **match score** runs from 0 to 100 and is deterministic: it uses no model call. It combines role fit, skill fit, level and how recently the role was posted. Skills count most when the person's own work shows them, and less when only listed. Every part of the score can be shown. Roles the person cannot work in because of location or exclusions are removed before scoring, and roles below a minimum score are never shown.
- **Reasons.** Each match lists why it fits in plain words.
- **Readiness.** A readiness check says how ready the profile is for matching and which answers would improve it.
- **Run history.** Each run is saved. The latest result is shown, and earlier runs can be opened.
- **Discover.** Chips written from the profile, and results for a typed query.

Web: `/research`, `/companies`, `/opportunities`. API: `/api/companies/match`, `/api/goals/{goal_id}/job-seeker/*`, `/api/discover/*`.

## Match ratings and learning

On a company or on one of its open roles the person can choose **Good fit** or **Not for me**. A rating:

- applies at once to later rankings for that person;
- records facts about the role (family, skills, country, workplace, level), not the profile, so patterns can be learned;
- can be removed one at a time, or all at once with a reset in Settings that also clears what was learned.

Rating is the person's consent to this learning, and the Settings page says so.

Web: rating controls on the match list and company page; `/settings`. API: `PUT` and `DELETE /companies/{id}/ratings`, `/api/settings/learning`.

## Company dossier and evidence

The dossier is Inroad's research on one company. It is produced by `inroad-sourcing` from the company's own pages and other public sources, then mapped and saved per user by `inroad-api`.

A dossier can include:

- what the company does, the problem it solves, size, funding and backers;
- products and tech stack;
- open roles, with a check on whether each posting's apply link works;
- leadership and other people;
- recent news and signals;
- a short list of things worth mentioning in outreach.

**Evidence.** Each sourced fact keeps its type, its value, which provider and model produced it, and one or more excerpts. An excerpt is verbatim text from a fetched page together with the page's URL. The company page shows facts with their source, flags where two sources disagree, and shows a data-quality panel that says what is thin or missing. If research found nothing for a section, the page says so instead of filling it.

Research is by domain. A run streams progress per source and survives navigating away. A company can be re-researched. Batch research is available.

Web: `/research`, `/companies/[id]`. API: `/companies/*`, `/api/research/history`.

## People and contacts

- People are found from public sources at a researched company, or for a meet-people goal from a description.
- Each person has a role category, a title, links, how they were found and, where relevant, a fit score and a reason.
- For a company, Inroad ranks who is worth contacting and gives a reason. A fallback pick is marked as such.
- **Email status** ranks how far an address can be trusted: published, verified, accept-all, unverified, guessed, unknown, bounced. When two addresses exist for one person, the more trusted one wins.
- A person can be marked with an outcome: bounced, wrong person or no reply.
- People move through the stages found, contacted, replied and closed.
- A primary contact can be set on a company.

Web: `/contacts`, `/contacts/[id]`. API: `/people/*`, `POST /companies/{id}/contacts/search`.

## Outreach

| Capability | Notes |
| --- | --- |
| Evidence pack | Facts about the person and company, each with a source and a strength. A pack is ready, thin or needs context. |
| Draft writing | Code chooses the angle, the model writes one message, and a checker rejects invented claims, pasted text, links, placeholders and stock phrases, and asks for a job, referral or money. Failed drafts are repaired a few times, then refused. |
| Channels | Email and LinkedIn text, from the same core message. |
| Sequences | An initial message plus follow-ups. Cadence is light, standard or aggressive. |
| Review queue | All drafts waiting for the person, across everyone they are writing to for the goal. |
| Edit learning | When the person rewrites a draft, the before and after are kept and shown to later drafts as style, never as facts. |
| Gmail draft | Save a draft into the person's own Gmail. |
| Send and schedule | Send from the person's Gmail now or at a chosen time. Scheduled drafts are stored in the database and sent by a worker. |
| Batch approve | Approve many drafts at once. They are spread over time and go through the same checks. |
| Send guards | Do-not-contact list, bounced addresses, daily cap, sender domain check, and a guard against sending the same draft twice. |
| Reply and bounce detection | From message headers only. A reply stops follow-ups. A bounce marks the address bad and counts toward pausing the mailbox. |
| Follow-up governor | Decides whether and when a follow-up is drafted: no reply, no bounce, the mailbox not paused, and the gap has passed. |
| Sending mode | `manual` (default) or `automatic`. Automatic covers first messages only and requires strong evidence, a trusted address and a history of manual approvals. Each decision is logged. |
| Daily drafting routine | Optional. Writes drafts on a schedule the person sets. Only writes drafts. |

Web: `/messages`, `/messages/review`, `/messages/new`, `/messages/[personId]`, `/contacts/[id]`, Settings (Outreach tab). API: `/people/{id}/outreach/*`, `/outreach/approve-batch`, `/review`, `/api/do-not-contact`, `/api/outreach/*`. Full detail: [outreach engine](../architecture/outreach.md).

## Gmail and other connectors

Connections are per user. The person adds them on `/integrations`.

| Connector | Type | Used for |
| --- | --- | --- |
| Gmail | OAuth | Saving drafts, sending, and reading reply and bounce headers. |
| Apollo | OAuth | Looking up contacts. |
| Hunter | API key | Finding and checking email addresses. |
| Prospeo | API key | Finding and checking email addresses. |
| Language model key | API key | The person's own model for chosen purposes (see below). |

Keys are write-only: they are stored encrypted and never returned by the API. A key is validated with its provider before it is saved. A connection shows as connected or invalid. Enrichment tries providers in a waterfall and caches misses so repeated lookups do not spend the person's quota.

Web: `/integrations`. API: `/api/connections/*`.

### Bring your own model key

A person can point certain features at their own key. Supported providers: OpenAI, Groq, ModelScope and Gemini. Purposes that can be redirected: outreach drafts, and four agent roles (concierge, planner, writer, reader). Each purpose has its own provider and model. Without an assignment the platform default is used. Resume parsing always uses the platform key.

API: `/api/settings/llm`.

## Today, stages and notifications

- **Today** lists what needs attention: replies to answer, interviews, follow-ups that are due and new people to reach out to. Each item says why it is there and can be snoozed, marked done or removed. A first-run view helps a new account.
- **Stages** is a board of companies by stage: researched, contacted, responded, interviewing, closed. Rejected is also a stage. A list view and a people view are also offered.
- **Notifications** are opt-in. Public hiring posts that fit the person's roles, and news from companies they follow, appear in a bell and a page. Each says why it matched and links to its source. The person can open it, research the company, or dismiss it. The number per day is capped, and a score threshold applies.

Web: `/overview`, `/companies/pipeline`, `/notifications`. API: `/today`, `/notifications`.

## Resume tailor

For one open role, the tailor reads the requirements and shows how the resume meets each (strong, some or missing), with evidence from the resume. It proposes edits to the resume's own lines. An edit to a line the resume does not contain is dropped. It runs in `inroad-agents` and is reached through `inroad-api`.

Web: `/companies/[id]/tailor`. API: `/api/companies/{company_id}/tailor`.

## Ask Inroad and Projects

Both run in `inroad-agents`. The person's token is checked in `inroad-api`, and the agent service receives a capability limited to that user.

- **Ask Inroad** is a chat panel. It has a fixed tool list. It can read the person's pipeline and research, and write messages. Anything that changes data is only proposed, and the person approves it on an approval card. It streams its steps live.
- **Projects** are pieces of work the person asks for. An agent plans them as missions (for example find roles, find companies, judge fit, save matches), shows a preview, and runs after approval. A project can be paused and resumed.

Agents include a role scout, company scout, fit judge, match saver, message writer, resume tailor, customer scout, market mapper, industry mapper, journey recommender and concierge.

Web: the Ask panel, `/projects`. API: `/api/ask/*`, `/api/projects/*`.

## Founder journey

A founder adds a product and its website. Inroad can read the site and prefill the details. The founder lists customer types and places to include or leave out. A search finds companies that could buy, ranks them, and finds people there. Companies can be compared side by side. Competitors and their investors have their own pages. A website report says what a buyer can find on the founder's site. Messages use the founder's own writer, and the founder confirms what was sent. When a customer answers, the founder pastes the answer and gets a reply to edit and send. A deals board follows each customer from first email to yes or no, with help before and after a call.

The founder also has:

- **Tasks and reminders.** What waits today and later, with reminders the founder sets.
- **Notifications.** In-app news of answers, finished searches, booked calls and due reminders, with a switch per group.
- **History and Reports.** What happened day by day, with a download, and simple weekly numbers that can be saved as PDF.
- **How we write.** Rules and tone for every email, a trial email, and a choice never to send on a Friday.
- **Change how it sounds.** Make one email shorter or warmer, or say what to change, without adding new facts.
- **Send my answer.** Send a reply from the founder's own Gmail after one more yes.
- **Your checks and fit.** Each company is rated and marked against the founder's own must-haves.
- **Search when you like.** Stop a search and keep what it found, search for companies like a named one, repeat daily or weekly, and hear about new ones.
- **Website check.** How fast the founder's site opens, basic safety checks and which pages AI assistants can read.
- **Talk and files.** Ask Inroad by voice where the browser supports it, or add a file to fill in the product. The browser does the listening.
- **What we learnt.** After a yes or a no, what is saved about why.

Web: `/tasks`, `/notifications`, `/history`, `/reports`, `/writing`, `/rules`, `/product`, `/product/new`, `/research`, `/companies`, `/companies/compare`, `/companies/competitors`, `/companies/investors`, `/companies/customers/[rank]`, `/companies/[id]/prep`, `/companies/[id]/done`, `/messages`, `/messages/[personId]/reply`, `/deals`. API: `/api/goals/{goal_id}/founder/*`.

## Explore journey

Each industry has one shared page, rebuilt daily from public data: the companies in it, the problems they work on, who to follow, what is moving (funding, hiring, launches) and a short primer with numbered sources. A person can type any industry, with an optional place. One Inroad has opens at once. A new one is built for them and the page shows its progress. People and communities can be followed, and industries, problems, companies and people can be saved.

Web: `/explore`, `/explore/[industry]` and its pages, `/saved`. API: `/api/explore/*`, `/api/saved`. See [Industry Explore](../architecture/industry-explore.md).

## Settings

- Account and password.
- Alerts: opportunity alerts (opt-in) and a daily review.
- Outreach: follow-up cadence, sending mode, daily drafting routine, do-not-contact list, and the automatic sending log.
- Learning: reset ratings.
- AI models: see bring your own model key above.

Web: `/settings`, `/integrations`. API: `/api/settings`.

## Admin

`inroad-admin` is a separate repository for maintainers. Its goal is user lookup, service health, usage statistics and an audit log of admin actions. The app is being built in open pull requests and nothing runs on its main branch yet. `inroad-api` has no admin routes today.

## Not built yet

- The Coach page is a design with sample values and no backend.
- The top-level People, Primer, Moving, Requests and Keep in touch routes show a "not open yet" screen.
- Automatic sending of follow-ups.
- Vector matching.
