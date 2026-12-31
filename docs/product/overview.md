# IntroLee overview

IntroLee is a platform for people who want to reach a real person at a company instead of applying into a queue. A user builds a profile once. IntroLee finds companies that fit, researches each one from public sources, finds people to contact, and drafts outreach grounded in that research. The user reviews every message before it goes out.

The website is [introlee.com](https://introlee.com). The tagline is "Get an intro, not a rejection email."

## The problem

Job boards put a candidate in a queue behind many other applicants. Cold outreach works better, but it is slow to do well. Finding the right companies, reading about them, finding the right person and writing something specific takes hours for each target. Most people skip the research and send a template, which is why most cold email is ignored.

IntroLee does the repeatable parts of that work and keeps the person in control of what is said and sent.

## Who it is for

The first and most developed audience is a **job seeker** who is done with job boards. The same engine also supports three other goals, described below. Each is a separate journey with its own workspace, and one account can run several at once.

## The core idea

Every journey follows the same four steps.

```mermaid
flowchart LR
    A[Profile] --> B[Match]
    B --> C[Research]
    C --> D[Outreach]
    D --> E[Track]
    E -.feedback.-> B
```

1. **Profile.** The person describes who they are and what they want. A resume upload fills most of it in. Everything later is a correction, not typing from scratch.
2. **Match.** IntroLee finds companies, and open roles at them, that fit the profile. Each match carries reasons the person can read and a score.
3. **Research.** For a company the person cares about, IntroLee builds a dossier: what it does, hiring, products, funding, people, news. Facts link back to the page they came from.
4. **Outreach.** IntroLee finds people to contact, picks something specific to mention, and writes a draft. The person edits, approves and sends it from their own Gmail.
5. **Track.** Companies and people move through stages. Replies and bounces are detected, and follow-ups are suggested.

The person's feedback (thumbs up or down on a match, edits to a draft) feeds back into later matches and drafts.

## Journeys

A **goal** is one pipeline a user is running, such as "Job search". Each goal has a **journey** that decides what the goal does. The journey registry lives in `introlee-api/app/journeys/`.

| Journey | What the user wants | What it does today |
| --- | --- | --- |
| Job seeker | A role at a company that fits | Matches companies and open roles to the profile, researches companies, finds contacts, drafts outreach, tracks stages, tailors a resume to a company. |
| Founder | Customers for a product | The founder describes a product. IntroLee reads the product's site, finds companies that could buy it, finds people there and drafts messages. |
| Meet people | Conversations with specific kinds of people | Finds people matching a description and drafts a first message for each. |
| Explore | Learn about an industry | Shows one shared page per industry, refreshed daily: companies, problems, people, recent news and a primer. A person can ask for any industry, and a new one is built for them. See [Industry Explore](../architecture/industry-explore.md). |

Matching for a goal can run on demand, and an opt-in opportunity feed adds notifications for new public hiring posts and company news that fit.

## What is built

This is a summary. [Features](features.md) has the detail.

- Accounts with email and password or Google sign-in, with email verification.
- Onboarding that looks the person up from free public sources, reads two short answers back for confirmation, and creates the profile and first goal.
- Profile with resume upload (PDF or DOCX), work history, education, projects, search preferences and a structured career document.
- Company matching and a ranked list with reasons, a match score and thumbs-up or thumbs-down ratings.
- Company research by domain, with a dossier that links facts to evidence.
- People and contacts per company, with a ranked "who to contact" pick and an email status that says how far an address can be trusted.
- Outreach drafting with an evidence check, a review queue, scheduling, sending through the user's Gmail, reply and bounce detection, and follow-up suggestions.
- Connectors: Gmail, Apollo, Hunter, Prospeo, and the user's own key for the language model.
- Stage boards for companies and people, a daily "Today" view, and notifications.
- Explore: shared industry pages rebuilt daily, asking for any industry, and saved and followed items at `/saved`.
- Ask IntroLee, a chat assistant that can look things up and propose actions, and a Projects area for work the user asks agents to do (both run in `introlee-agents`).

## What is not built

- The Coach page is a design with sample values and no backend.
- Several routes (the top-level People, Primer and Moving, Requests, Keep in touch) render a "not open yet" screen.
- The admin panel is an early-stage repository with no running app on its main branch.
- Automatic sending of follow-ups.

## How the system is split

The browser talks only to `introlee-api`. The API calls other services for specific work.

| Repo | Role |
| --- | --- |
| `introlee-web` | The Next.js app. Every screen. |
| `introlee-api` | Accounts, profiles, goals, matching and ranking, saved companies and people, outreach, Gmail. The only API the browser calls. |
| `introlee-sourcing` | Reads public sources: company sites, hiring boards, people, news. Never holds user data. |
| `introlee-intelligence` | Scores public signals against opted-in profile snapshots for the opportunity feed. |
| `introlee-agents` | The agent system behind Ask IntroLee, Projects and the daily review. |
| `introlee-admin` | Admin panel for maintainers. Early stage. |
| `introlee-docs` | This documentation and the local full-stack scripts. |

See [system architecture](../architecture/overview.md) for diagrams.
