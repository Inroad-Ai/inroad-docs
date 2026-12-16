# Inroad — 6-month builder and learner plan

**Window:** Mon 2026-10-05 → Sun 2027-03-28 (6 months, 25 working weeks + 1 holiday buffer week)
**Team:** 4 engineers, each owns one service and one learning track
**Status:** proposal. Nothing here is decided until the team signs off on §3 (Decision register). Once a
decision is accepted, fold it into `project-overview.md` per `CLAUDE.md`. This file is the plan,
`project-overview.md` stays the record of what exists.

> **Status note, 2026-10-24.** Part of the service split in §12–§13 now exists, locally only (nothing
> deployed). Current state: `docs/architecture/system-architecture.md`; detail and open gaps:
> `docs/architecture/sourcing-migration.md`.
>
> - **Exists:** `inroad-sourcing` (B) as its own repo, FastAPI + arq worker: company discovery
>   (matching Stage A), crawling, Olostep gap-fill, LLM extraction with evidence (Gemini or Anthropic),
>   ATS boards, public people, first-party signals, freshness reuse. It owns the `sourcing` Postgres
>   schema with its own Alembic migrations, holds no user data, and is called only by `inroad-api`
>   with short-lived Ed25519 service JWTs (`aud` = the callee, as §13.4 proposed). `inroad-api` runs
>   research and matching as arq jobs that call sourcing; ranking (Stage B), enrichment and all user
>   data stay in the API. The web talks only to the API.
> - **Reserved, not built:** `inroad-intelligence` (the plan's `inroad-intel`, C). Nothing built for
>   `inroad-engage`, the edge, desktop or extension either.
> - **Differs from this plan:** separate repos, not the §13.2 monorepo; no `packages/` and no shared
>   `BaseLLMProvider` package (D3 not done) — sourcing has its own budgeted extraction provider
>   interface; no outbox/Redis Streams events, service calls are synchronous HTTP with polling; no
>   object storage. Locally the two schemas live in separate databases in one Postgres container.
> - The §1 baseline is as of 2026-09-24: company research no longer runs inline.

---

## Contents

- [0. TL;DR](#0-tldr)
- [1. Where we are today (baseline)](#1-where-we-are-today-baseline)
- [2. How to use this document](#2-how-to-use-this-document)
- [3. Decision register — what this plan would change](#3-decision-register--what-this-plan-would-change)

**Part I — Product**
- [4. Problems worth solving](#4-problems-worth-solving)
- [5. Who it helps](#5-who-it-helps)
- [6. Niches and the beachhead](#6-niches-and-the-beachhead)
- [7. Product principles](#7-product-principles)
- [8. The flows](#8-the-flows)
- [9. Autopilot and approvals](#9-autopilot-and-approvals)
- [10. Feature specs](#10-feature-specs)
- [11. Related companies, open-source projects, and what to take from each](#11-related-companies-open-source-projects-and-what-to-take-from-each)

**Part II — System**
- [12. Architecture overview](#12-architecture-overview)
- [13. Four services, four owners](#13-four-services-four-owners)
- [14. Bounded contexts (the 6-month system)](#14-bounded-contexts-the-6-month-system)
- [15. Data architecture](#15-data-architecture)
- [16. The engines](#16-the-engines)
- [17. Cost model and cost-cutting playbook](#17-cost-model-and-cost-cutting-playbook)
- [18. Security, privacy, legal, compliance](#18-security-privacy-legal-compliance)
- [19. Tooling map, step by step](#19-tooling-map-step-by-step)

**Part III — Plan**
- [20. Team model and rituals](#20-team-model-and-rituals)
- [21. Month by month](#21-month-by-month)
- [22. Timeline](#22-timeline)
- [23. Work package catalog (the pick list)](#23-work-package-catalog-the-pick-list)
- [24. Turning a work package into a full project plan](#24-turning-a-work-package-into-a-full-project-plan)
- [25. Metrics](#25-metrics)
- [26. Risks](#26-risks)
- [27. Learning library](#27-learning-library)

**Appendices**
- [A. AI-fill intake prompt and template](#appendix-a-ai-fill-intake-prompt-and-template)
- [B. Autopilot policy reference](#appendix-b-autopilot-policy-reference)
- [C. Event catalog](#appendix-c-event-catalog)
- [D. Scoring rubrics](#appendix-d-scoring-rubrics)
- [E. Glossary](#appendix-e-glossary)

---

## 0. TL;DR

**What we build.** Inroad turns "I found a job" or "I like this company" into a finished, truthful
application: analysis against your real background, honest improvement suggestions, a cover letter, a
tailored resume, and an outreach email to a real person with your resume, cover letter and best
portfolio links attached. Around that core sit a sourcing engine that finds and ranks jobs for you, a
research engine for companies and hiring signals, a presence builder for resume, GitHub, website,
LinkedIn and projects, and an interview module. Everything runs on an autonomy ladder: manual,
then batch approve ("approve → it all goes out"), then autopilot under rules you set.

**Who first.** Software and AI engineers applying across borders: remote-global roles and GCC
startups, with visa-sponsored relocation as the second wedge. The shared problem is eligibility and
signal: "can this company actually hire someone where I am, and is this job real?" Public data (sponsor
registers, ATS feeds, job text) plus our own outcome data answers it better than generic job copilots.
Month 1 validates this with 25+ interviews before we commit (§6).

**How we split work.** Four services, one per person, in one repo, all sharing one managed Postgres
cluster and one Redis:

| Owner | Service | Owns |
|---|---|---|
| A | `inroad-api` (core, exists) | Identity and connections vault, profile, application workspace, writing studio, autopilot, interview prep, billing |
| B | `inroad-sourcing` (new) | Sourcing, fetch gateway and sandbox, job catalog, company intelligence, hiring signals, contacts and enrichment |
| C | `inroad-intel` (new) | Taxonomy and knowledge graph, profile scoring and presence analyzers, recommendations, saturation engine, analytics, human-in-the-loop |
| D | `inroad-engage` (new) + `inroad-edge` + `inroad-desktop` | Outreach delivery and follow-ups, reminders and alerts, tracked links, desktop app, browser extension, BYO storage, local compute |

**Month themes.**

| Month | Dates | Theme | Ships |
|---|---|---|---|
| M1 | Oct 5 – Nov 1 | Focus and foundations | Niche chosen on evidence, 4 service skeletons, research + drafting moved to workers, taxonomy, gold eval set |
| M2 | Nov 2 – Nov 29 | The core flow | Add a job → analysis → suggestions → cover letter → tailored resume → email with attachments → send. Closed beta (15 users) |
| M3 | Nov 30 – Jan 3 | Sourcing, graph, feed | Crawled job catalog, classification, knowledge graph, ranked daily feed, alerts, extension capture. Includes holiday buffer week |
| M4 | Jan 4 – Jan 31 | Research, signals, outreach engine | Shared company intel, hiring signals, contact waterfall, sequences + reply detection, batch approve ("BOOM"), saturation v1, analytics v1, correction loop |
| M5 | Feb 1 – Feb 28 | Presence, interviews, desktop | GitHub/website/LinkedIn/project analyzers, skill-gap project suggestions, interview module, desktop app with local vault + Drive + assisted apply |
| M6 | Mar 1 – Mar 28 | Autopilot, learning loop, launch | Autopilot L3 with exception queue, learning-to-rank, saturation v2, billing, community-compute pilot, public launch |

**North-star metric:** qualified conversations per active user per week (replies from a hiring-relevant
human + interview invites). Guardrails that must stay at zero: fabricated claims shipped, sends that
skipped a policy check, saturation cap violations.

---

## 1. Where we are today (baseline)

Read from `docs/project-overview.md` on 2026-09-24. The plan builds on this; it does not restart it.

| Area | State | Notes that matter for this plan |
|---|---|---|
| Auth | Built | JWT + opaque refresh, Google sign-in, email verification and reset |
| Profile + resume parse | Built | Resume file never stored; parsed into `resume_parsed_json`; one write path (`PUT /api/profile`) |
| LLM layer | Built | One `BaseLLMProvider`, 5 providers (Groq, ModelScope, OpenAI, Gemini, Claude), tenacity retries, truncation guard, usage logged to `app.llm.usage` |
| Company research by domain | Built, runs inline | Homepage, 4-source news, hiring, LinkedIn page, people finder, LLM dossier with `why_reach_out_now`. 20–35 s inline. Moving to arq is the known top gap |
| Hiring sources | Built | Greenhouse, Lever, Ashby, careers-page LLM extraction; tiered sources (`ats` / `careers_page` / `aggregator`); apply-link verification |
| People at a company | Built | Team page scrape + LinkedIn-search fallback with company-identity check |
| Enrichment connectors | Built | Apollo (OAuth), Hunter (API key), waterfall; provider-generic `connections` table |
| Outreach drafting | Built, runs inline | Email + LinkedIn DM in one call; follow-up cadence tiers; on-demand follow-ups |
| Gmail | Built | User's own mailbox via `gmail.compose` (restricted scope): draft, send or schedule; guarded against double send. `gmail.metadata` to notice replies |
| Company matching | Built | arq + LangGraph graph (queries → discover → research → save), `pipeline_runs`/`pipeline_steps` |
| Pipeline boards | Built | Companies pipeline, Contacts board, Overview dashboard |
| Not built | — | pgvector matching, shared job catalog, sent-message history, scheduling/cron, rate limiting, Stripe, cover letters, job-first flow, scoring, desktop, extension |

**What this means:** about a third of the "core flow" already exists in company-first form. M1 finishes
the known gaps (§6 of `project-overview.md`: Redis cache, ATS additions, research + drafting on arq)
because autopilot depends on everything running off the request path.

---

## 2. How to use this document

- **Product people** read Part I. It answers "what, for whom, and why".
- **Service owners** read §13–§16 for their service, then their rows in §21 and §23.
- **Anyone starting new work** picks a work package from §23 and expands it with the template in §24.
  A work package is small enough for one person in 3 days to 4 weeks, and it names its bounded context,
  dependencies, and what you learn doing it.
- **Monthly review** uses §21 exit criteria and §25 metrics. If a month misses its exit criteria, the
  next month's scope shrinks. The timeline doesn't stretch.
- Numbers marked *(target)* are starting guesses. Replace them with M1 baselines.
- Vendor prices and product status reflect what we knew in September 2026. Check them again before you
  commit to a vendor.
- **Order of operations:** decide (§3 sign-off, M1 niche decision) → plan (expand the chosen WPs with
  §24) → track. Work packages move to Linear only after that: one issue per WP, one project per
  service, labels for long-lead and critical path. Until then this document is the only copy.

---

## 3. Decision register — what this plan would change

`CLAUDE.md` says: if a plan contradicts something already decided, say so explicitly. These are the
contradictions and new structural decisions. Each needs an explicit yes/no from the team in M1 week 1.

| # | Proposed change | Current decision it touches | Why | Recommended |
|---|---|---|---|---|
| D1 | A **global job + company catalog** (shared reference tables with no user data) plus per-user overlay tables | "Roles live only on the company row they belong to… no shared listing of roles anywhere"; `companies` is one row per company per user | Recommendations, saturation control, analytics and cost ("research once, serve many") are impossible if every user re-scrapes the same job. Catalog rows hold public facts only; anything a user does stays in `user_id`-scoped tables | Yes |
| D2 | **Four deployable services** + `packages/` for shared code (new top-level folders) | "Ask before a new top-level folder"; one API today | Team preference for one-service-per-owner; §13 shows how to keep it cheap | Yes, capped at 4 services |
| D3 | Move `app/core/llm` into a shared Python package used by every Python service | "One interface, `BaseLLMProvider`, never a second client" | Keeps the one-interface rule true across services instead of copying it | Yes |
| D4 | **Generated documents persist** (tailored resume PDF, cover letter, package) in the user's Google Drive and/or local desktop vault, not our storage. The uploaded original is still never stored | "Resume files are never written to storage" | The core flow attaches files to emails and keeps a record per application. Storing them in user-owned storage keeps the spirit of the rule | Yes |
| D5 | **Object storage** (Cloudflare R2 or DigitalOcean Spaces) for raw crawl snapshots, compressed and content-addressed, 30–90 day lifecycle | No object storage today | Re-parse without re-fetch, debugging, dedupe. Managed, not self-hosted | Yes (pick vendor in M1) |
| D6 | **Decided: `gmail.metadata`** (headers only) for reply detection, built | `gmail.compose` only | Sequences must stop on reply. `gmail.compose` is already restricted, so the Google security assessment (CASA) is needed anyway and adding a read scope costs little extra | Yes; start verification in M1 |
| D7 | **Autopilot can send without a per-message click**, within user-set policy | Today every send is an explicit click with recipient confirmation | Requested product direction. Guarded by policy, caps, undo window, kill switch (§9) | Yes, behind opt-in |
| D8 | **A send moves the pipeline stage automatically** and is recorded (message id, thread id, body snapshot) | "Neither path moves the person's stage"; no sent history | Autopilot and analytics need a reliable event trail. Manual stage moves stay possible | Yes |
| D9 | **Cloudflare Workers** for the edge: tracked links, public "application packet" pages, inbound webhooks | DigitalOcean only | Scale-to-zero, free/$5 tier, no always-on process for tiny traffic | Yes |
| D10 | A **batch compute host with scale-to-zero** for sourcing and intel jobs (candidates: Google Cloud Run Jobs, Fly Machines, or DO if it covers scheduled jobs) | DO managed DB + app; "no self-hosted infra" | Batch work shouldn't pay for idle servers. All options are managed, not self-hosted | Spike in M1, decide by week 3 |
| D11 | **Desktop app (Tauri 2) + browser extension (MV3)** | Web only | Local vault, user-side compute, assisted apply, job capture from any page | Yes, M3–M5 |
| D12 | Durable workflows stay on **arq + a Postgres state machine**. Revisit DBOS (Postgres-backed, no new infra) or Temporal only if `pipeline_steps` data shows real step-level failures | Same, consistent | Nothing changes. Listed so nobody adds Temporal early | Keep |
| D13 | No email **open-tracking pixel**. Track replies and clicks on our own packet link only | Current HTML has no pixel | Open pixels are unreliable (Apple Mail Privacy Protection, image proxies), hurt deliverability, and read as bulk mail | Keep |
| D14 | Product copy covers a **job-first** entry next to company-first | `product-identity.md` is company-first only | The new core flow starts from a job the user found | Update copy in M2 |
| D15 | **Stripe** billing and credits | Decided, not built | Needed for launch | Build in M6 |
| D16 | **Contacts from enrichment vendors stay private** to the user whose key found them. Only contacts from public sources (team pages) enter the shared catalog | Not addressed | Vendor terms usually forbid redistributing data fetched with a customer's key | Yes |
| D17 | LLM evals as a **test suite** (gold sets + rubric judges run in CI on prompt changes), not a tracing stack | "No tracing stack beyond logs" | Evals are tests, not tracing. Langfuse-style tracing stays out until evidence | Yes |

---

# Part I — Product

## 4. Problems worth solving

Job-seeker side, ranked by how often we expect to hear them in interviews (validate in M1):

| # | Problem | What it looks like | Severity | Module that answers it |
|---|---|---|---|---|
| P1 | **Signal vs noise** | Hundreds of listings; many are stale, reposted, or never meant to hire ("ghost jobs") | High | Sourcing + job analytics + hiring signals |
| P2 | **Eligibility ambiguity** | "Remote" that means US-only; unclear visa sponsorship; timezone rules hidden in paragraph 9 | High for cross-border | Classification (region/visa/timezone) + eligibility data |
| P3 | **Tailoring is slow** | A good application takes 45–90 min: read JD, research company, tailor resume, write cover letter, find a human, write email | High | Core flow (§8) |
| P4 | **Black hole, no feedback** | Applications disappear; no idea what works, which source, which template | High | Analytics engine + outcome tracking |
| P5 | **Weak visible work** | Bullets with no impact, dead project links, empty READMEs, generic LinkedIn, a slow portfolio site | Medium–High | Profile scoring + presence analyzers |
| P6 | **Reaching a human** | Who is the hiring manager? What's their email? What to say? Then forgetting to follow up | High | Contacts + outreach engine + reminders |
| P7 | **Generic interview prep** | Prep isn't specific to the company, role, or your own stories | Medium | Interview module |
| P8 | **Tracking chaos** | Spreadsheets, bookmarks, inbox threads | Medium | Application workspace + pipeline |
| P9 | **Spray-and-pray damage** | Auto-apply bots flood employers; candidates get filtered harder, accounts get flagged | Market-level | Saturation engine + quality positioning |
| P10 | **Privacy** | Resumes (PII) handed to many tools | Medium | User-owned storage, local vault, delete/export |

Employer and other side (later, M6+): P11 recruiters drown in low-quality AI applications; P12
companies want pre-qualified candidates from specific regions; P13 freelancers and small agencies need
project leads.

> Avoid unsourced folklore ("ATS rejects 75% of resumes"). Our scores should be calibrated on our own
> outcome data by M6 (§16.5), not on myths.

## 5. Who it helps

| Persona | Situation | What Inroad does for them | Pays? |
|---|---|---|---|
| **Cross-border engineer** (beachhead) | 1–8 yrs, applying to remote-global or GCC roles from abroad | Eligibility filtering, region-hiring signals, company research, truthful tailored packages, outreach | Yes, modest |
| **Relocation seeker** | Wants UK/NL/DE/CA/US roles with sponsorship | Sponsor-register matching, visa signals, targeted outreach | Yes |
| **Senior / staff engineer** | Few, high-value targets; outreach to execs | Deep dossiers, hiring signals, exec-level outreach, interview prep | Yes, premium |
| **New grad / early career** | High volume, weak portfolio | Presence builder, project suggestions, feed | Low; partner channel |
| **Career switcher / bootcamp grad** | Needs visible proof | Presence builder, skill-gap projects | Via bootcamp/university (B2B2C) |
| **Laid-off engineer** | Urgent, time-boxed | Fast packages, high-signal feed, follow-up discipline | Yes, short-term |
| **Freelancer / small agency** | Needs project leads, not jobs | Lead engine: companies hiring for skills they sell (§16.12) | Later |
| **Recruiter / staffing agency** | Wants qualified candidates | Reverse marketplace (compliance-heavy, §18) | Later, maybe never |

## 6. Niches and the beachhead

Scored 1–5 by the team as a hypothesis. **Replace these with interview evidence in M1.**

Weights: Pain 25%, Data edge 20%, Reachability 15%, Willingness to pay 15%, Fit with what's built 15%,
Compliance risk (5 = low risk) 10%.

| Niche | Pain | Data edge | Reach | WTP | Fit | Risk | **Weighted** |
|---|---|---|---|---|---|---|---|
| Cross-border engineers: remote-global + GCC startups | 5 | 5 | 4 | 3 | 5 | 4 | **4.45** |
| Visa-sponsorship relocators (UK/NL/DE/CA/US) | 5 | 5 | 3 | 4 | 3 | 3 | **4.05** |
| Senior engineers, targeted outreach | 3 | 3 | 3 | 5 | 5 | 4 | **3.70** |
| Laid-off tech workers | 5 | 2 | 3 | 3 | 4 | 4 | **3.55** |
| New grads / early career | 5 | 2 | 5 | 2 | 3 | 3 | **3.45** |
| Career switchers via bootcamps (B2B2C) | 4 | 2 | 3 | 3 | 3 | 4 | **3.15** |
| Recruiters / staffing (reverse side) | 4 | 3 | 3 | 5 | 1 | 2 | **3.15** |
| Freelancer / agency project leads | 4 | 2 | 4 | 4 | 2 | 2 | **3.10** |

**Why cross-border engineers first**

- **Data edge.** Eligibility is answerable from sources generic tools ignore: job text ("worldwide",
  "EMEA only", "must be US-based"), EOR mentions (Deel, Remote.com, Oyster), public sponsor registers
  (UK Register of Licensed Sponsors, Netherlands IND recognised sponsors, US DOL LCA disclosure
  data), and later our own "who replied to people from this region" outcomes.
- **Fit.** The product came out of a GCC startup research routine. Regional news sources (Zawya,
  Wamda, Magnitt) are already wired into `services/news.py`.
- **Pain is concrete and repeated.** "I applied to 60 remote jobs and 40 were US-only" is a sentence
  we should expect to hear. Check it in M1.

**Expansion path:** cross-border (M1–M4) → relocation/visa (M4–M6, reuses the eligibility engine) →
senior premium tier (M6) → bootcamps/universities (after M6) → freelancer leads (the lead engine, M6
pilot).

**M1 decision rule.** Interview at least 25 people across the top 3 niches. Commit to the beachhead
if ≥ 60% of its interviewees rank eligibility or signal-vs-noise in their top 3 problems and ≥ 30% say
they'd pay. Otherwise, pick the next niche that clears the bar.

## 7. Product principles

1. **Truth over polish.** Every generated sentence traces to a fact the user gave us or confirmed.
   No invented metrics, titles, or tools. Suggestions for missing numbers are *questions*
   ("did this cut latency? by how much?"), never fills. (§10.6)
2. **Fewer, better applications.** We optimise replies and interviews, not volume. Caps are defaults,
   not upsells.
3. **Trust is earned step by step.** Manual → batch approve → autopilot. Every level can be reversed
   in one click, and there is always a kill switch.
4. **Protect the commons.** Don't saturate a job, a company, or a recruiter's inbox. Don't hammer
   sources. What's good for employers keeps our users' emails welcome. (§16.6)
5. **The user owns their data.** Documents live in their Drive or local vault. Export and delete are
   one click.
6. **Research once, serve many.** Public facts (jobs, companies, signals) are shared and cached.
   Private facts (profile, applications, contacts found with your keys) stay private.
7. **Measure outcomes, not activity.** "Emails sent" is not a success metric. Replies and interviews
   are.
8. **Cheapest correct method first.** Rules → small model → large model → human. (§17)

## 8. The flows

Two entry points, one pipeline. Company-first exists today; job-first is the new core flow. Both end
in an `Application` that carries a package and moves through one state machine.

### 8.1 Job-first core flow (M2)

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant W as inroad-web / extension
    participant A as inroad-api (core)
    participant S as inroad-sourcing
    participant I as inroad-intel
    participant E as inroad-engage
    participant G as User's Gmail / Drive

    U->>W: Paste job URL / text, or click "Add to Inroad" on a job page
    W->>A: POST /applications {url|text}
    A->>S: resolve_job(url) (job catalog lookup or fetch)
    S-->>A: canonical Job + Company (cached if seen before)
    A->>I: analyze(profile, job): requirements, evidence map, match score, gaps
    I-->>A: JobAnalysis + ProfileQuality warnings
    A-->>W: Analysis ready (required) + suggestions (optional)
    U->>W: Accept / edit suggestions (truthful only)
    A->>A: Writing studio: cover letter, tailored resume, email (claims → fact ids)
    A->>A: Truth check (no unsupported claims)
    A->>S: find_contacts(company, job department)
    S-->>A: ranked contacts + reachability
    A->>G: Save package (resume PDF, cover letter) to Drive (optional)
    A-->>W: Package ready for review
    U->>W: Approve
    A->>E: ApplicationApproved event
    E->>G: Send via user's Gmail (scheduled window, undo hold)
    E->>E: Schedule follow-ups and reminders, watch thread for replies
```

**What the user sees, step by step**

1. **Add** — URL, pasted text, or extension button. Duplicate detection tells them if they already
   added it.
2. **Analysis** *(required, automatic)* — requirement-by-requirement table: *met / partial / missing*,
   each with the evidence from their profile. Eligibility check (location, remote scope, timezone,
   visa). Seniority fit. Red flags (ghost-job signals, 90-day reposts, impossible requirements). A
   match score with its top 3 reasons.
3. **Suggestions** *(optional)* — "Your resume never mentions Kafka, but project X uses it (repo
   evidence). Add it?" and "Bullet 3 has no outcome. What changed after you shipped it?" Nothing is
   applied without a click.
4. **Package** — tailored resume (rendered from structured data, §10.7), cover letter, email draft
   with subject, and 2–3 portfolio links chosen for this job (e.g. the project using the job's
   stack).
5. **Contact** — ranked people (hiring manager > team lead > recruiter > founder for small companies),
   with reachability and source. The user picks one or accepts the default.
6. **Review → Approve → Send** — or queue for batch approval (§9).
7. **After** — follow-ups on cadence, stop on reply, reminders, stage moves, interview prep when an
   interview is booked.

**Profile gate.** The six required items (resume, interests, background, projects, GitHub, LinkedIn)
must *exist*. If quality scores are low, the flow still runs but shows a persistent warning:
"Applications from profiles scoring under 60 get fewer replies" (use our own number once §16.8 has
it).

### 8.2 Company-first flow (exists, extended)

Existing: pick a company → dossier → people → outreach drafts → send. Extended in M3–M4: the company
page shows its open jobs from the catalog, each with a match score, and "Prepare application" on any
job enters the job-first flow at step 2. Outreach without a specific job ("speculative inroad") stays
a first-class path. It's the original product.

### 8.3 Application state machine

```mermaid
stateDiagram-v2
    [*] --> captured
    captured --> analyzing
    analyzing --> needs_input: missing required profile data
    needs_input --> analyzing
    analyzing --> ready_for_review
    ready_for_review --> approved: user approves or policy auto-approves
    ready_for_review --> discarded
    approved --> scheduled
    scheduled --> approved: undo within hold window
    scheduled --> sent
    sent --> replied
    sent --> follow_up_due
    follow_up_due --> sent: follow-up sent
    follow_up_due --> no_response: sequence exhausted
    replied --> interviewing
    interviewing --> offer
    interviewing --> rejected
    replied --> rejected
    offer --> closed
    rejected --> closed
    no_response --> closed
    discarded --> [*]
    closed --> [*]
```

Every transition writes an event (Appendix C). Analytics, saturation, reminders and the tracker all
read those events. Nothing infers state after the fact.

## 9. Autopilot and approvals

### 9.1 The autonomy ladder

| Level | Name | What happens without a click | What needs a click |
|---|---|---|---|
| L0 | Manual | Nothing | Everything |
| L1 | Assisted | Discovery, analysis, package drafting | Each send, each submit |
| L2 | Batch approve | Everything up to "ready" | One daily/weekly review: *Approve all* or per item → **everything goes out** (sends, follow-up schedules, tracker updates, reminders, desktop apply tasks) |
| L3 | Autopilot | Everything that passes the policy (§9.2) | Only exceptions (low score, unverified contact, failed truth check, saturated job) land in the review queue |

Default is L1. L2 unlocks after 5 approved packages. L3 unlocks after 20 approved packages with less
than 20% edit rate, and needs an explicit opt-in screen that lists what will happen.

### 9.2 Policy gates

Each action has a gate: `auto`, `review`, or `auto_if` (conditions). Full reference in Appendix B.

```yaml
autopilot:
  level: L2
  kill_switch: false
  daily_limits: { new_applications: 10, first_emails: 10, follow_ups: 20, form_submits: 5 }
  send_window: { timezone: recipient, hours: "09:00-11:30", days: [Tue, Wed, Thu] }
  undo_hold_minutes: 10
  gates:
    discover_jobs:       auto
    prepare_package:     auto
    find_contacts:       auto          # may spend enrichment credits; budget below
    send_first_email:    review        # review | auto | auto_if
    send_follow_up:      auto_if
    submit_application:  review        # desktop assisted apply
  auto_if:
    min_match_score: 80
    truth_check: pass                  # zero unsupported claims
    contact_email: verified            # not catch-all, not guessed
    saturation_slot: granted
    company_not_in: [blocklist]
    max_similarity_to_recent_sends: 0.85
  budgets: { enrichment_credits_per_day: 15, llm_usd_per_day: 1.00 }
```

### 9.3 "Approve → BOOM", concretely

Approving a batch emits one `ApplicationApproved` event per item. Each event starts an independent
chain, so one failure doesn't block the rest:

1. `inroad-engage` schedules the send inside the recipient's window, holds it for `undo_hold_minutes`,
   then sends from the user's Gmail with attachments.
2. On `MessageSent`: record message id + thread id + body snapshot (D8), move the stage to `contacted`,
   schedule follow-ups from the cadence tier, create reminders.
3. If the job has an apply form and the desktop app is online: queue a `SubmitApplication` task
   (assisted apply, §16.11). It pauses before the final submit unless policy says otherwise.
4. The saturation ledger records the slot use. Analytics records the funnel entry.

**Safety rails:** global kill switch (stops all scheduled sends in < 5 s), per-user caps, a 2-week
new-account warm-up with lower caps, auto-pause on bounce rate > 5% or any spam complaint, and a full
audit log of what went out, when, and under which policy version.

## 10. Feature specs

### 10.1 Profile completion vs profile quality

Two separate numbers, always shown side by side:

- **Completeness** = does it exist? Required: resume, interests, background, projects, GitHub,
  LinkedIn. Optional: website, blog/writing, certifications, talks, open-source, references, cover
  letter base, work authorization details.
- **Quality** = how good is it? 0–100 per artifact with **goods / bads / uglies** lists and an
  effort estimate per fix.

| Artifact | Required? | Quality score inputs (details in Appendix D) | Phase |
|---|---|---|---|
| Resume | Yes | Parseability, structure, bullet impact, relevance to targets, consistency (gaps, dates), length, language quality | M2 |
| Experience descriptions | Yes (from resume) | **Impact score** per bullet: outcome vs activity, metric present, scope, ownership verb, tech specificity | M2 |
| Projects | Yes | Live and reachable, README quality, problem statement, depth, not a tutorial clone, screenshots/demo, evidence of use | M2 basic, M5 deep |
| GitHub | Yes | Profile README, pinned repos, README quality, tests/CI, commit history, languages → skill evidence, stale repos | M3 basic, M5 connector |
| LinkedIn | Yes | Headline, About, experience text vs resume consistency, featured, skills, recommendations | M2 (PDF export upload), M5 suggestions |
| Website | No | Lighthouse (performance, accessibility, SEO), mobile, clarity of who/what/proof/contact, project showcase, design critique from screenshot, generic-copy check | M5 |
| Interests / background / goals | Yes | Specificity (not "passionate about tech"), alignment with targets | M2 |

**Warnings.** A banner on every package step when overall quality < 60 *(target)*: "This application
will likely be weaker because: [top 2 reasons]. Fix: [shortest fix, est. 20 min]".

**About "AI detection" on websites and text.** Detectors like GPTZero are unreliable and flag honest
writing. Don't promise "passes AI detection". Instead we check for *generic* writing: cliché phrase
list, no concrete nouns or numbers, uniform sentence length. We explain how to fix it with the
user's own specifics. The goal is writing that reads like the person, which also reads as human.

### 10.2 Smart initial data collection (AI-fill intake)

Most users already have a ChatGPT/Claude account that knows them. We give them:

1. A **prompt** to paste into their assistant, plus a **YAML template** (Appendix A).
2. Their assistant fills the template from what it knows plus their resume. It must mark unknowns
   `null` and estimated numbers `estimated: true`.
3. They upload the YAML. We validate it against a Pydantic model, show a diff against the current
   profile, and they confirm. That's the same single write path (`PUT /api/profile`) the resume parse
   already uses.

Why: onboarding goes from 30 minutes of forms to 5 minutes, we get STAR stories and goals we'd never
get from a resume, and every fact arrives with a source tag (`intake_template`) for provenance.

### 10.3 Job analysis output (what the engine returns)

```yaml
job_analysis:
  eligibility: { location_ok: true, remote_scope: "EMEA", timezone_overlap_hours: 5, visa: "not_offered", verdict: eligible }
  seniority: { job: senior, candidate: mid_senior, gap: -0.5 }
  requirements:
    - text: "3+ years building data pipelines with Kafka"
      kind: must
      skills: [esco:kafka, esco:data-pipelines]
      status: partial            # met | partial | missing
      evidence: [fact:exp_2.bullet_3, fact:proj_4]
      suggestion: "Project 4 uses Kafka Streams; resume doesn't mention it. Add if accurate."
  red_flags: [ { type: reposted, detail: "3rd repost in 90 days" } ]
  match: { score: 78, top_reasons: ["4/5 must-haves met", "stack overlap 70%", "EMEA remote ok"] }
  emphasis: ["event-driven systems", "on-call ownership"]
```

### 10.4 Job analytics and company analytics

**Job page:** posted date (from `first_published`, never `updated_at`), repost history, days open,
applicant signal (captured count when visible, competition estimate otherwise), salary range (stated
or estimated from similar postings), description change history, eligibility breakdown, similar jobs,
and "Inroad demand": how many Inroad users saved or applied. Shown as a band, never an exact count
below k = 5.

**Company page:** dossier (exists), open roles by department over time, hiring velocity, funding and
news (tagged by topic), tech stack from postings (exists), team geography and region-hiring evidence,
sponsor-register status, EOR signals, leadership changes, layoffs and WARN notices, and the
proprietary one: **Inroad response rate** (replies ÷ Inroad applications, shown after ≥ 5
applications).

### 10.5 Hiring signals

Full catalog with formulas in §16.2. Examples: new role in your role family (last 72 h),
department's first-ever role, 30-day posting velocity up, funding round in the last 90 days, new VP
Eng/CTO, reposts (hard to fill *or* ghost), LinkedIn hiring post with high engagement (e.g. 200+
reactions means high competition), layoffs (negative), sponsor register listing, "worldwide" remote
wording.

### 10.6 Writing studio and the truth guard

Every generator (cover letter, email, follow-up, tailored bullets, LinkedIn suggestions) returns
**claims with fact ids**, not free text only:

```json
{
  "body": "…",
  "claims": [
    { "sentence": 2, "text": "cut p95 latency by 40%", "fact_ids": ["exp_2.b3"], "numbers": ["40%"] },
    { "sentence": 3, "text": "shipped the billing migration", "fact_ids": ["exp_1.b1"] }
  ]
}
```

The **truth check** (deterministic first, then a small-model judge) fails the draft if:
- a claim has no fact id, or the fact doesn't support it (judge),
- a number isn't byte-equal to a number in the cited fact,
- a named tool, employer, title or credential isn't in the profile graph,
- an email address or URL appears that isn't in the contact record or the user's links (this also
  blocks prompt injection, §18).

The UI highlights each sentence with its source on hover. Failed drafts get rewritten once
automatically. If they fail again, they go to review.

### 10.7 Tailored resume without storing the original

Render from structured profile data (the parse output plus user edits), never by editing the uploaded
file:
- Reorder and select bullets by relevance to the job; never rewrite facts, only emphasis and order.
- Templates: RenderCV (YAML → Typst → PDF) or Typst templates directly; WeasyPrint as fallback.
- Output goes to the user's Drive or desktop vault (D4) and is attached at send time.
- ATS-safe rules: single column, standard headings, no text in images, real text PDF.

### 10.8 Interview module (M5)

Triggered when an application reaches `interviewing` (from reply classification or manual):
- **Question bank** per company + role: company-published hiring guides and engineering blogs,
  questions reported by Inroad users after their interviews (our own crowd data, the long-term moat),
  and JD-derived generated questions. We don't scrape sites whose terms forbid it (§18).
- **Story bank:** STAR stories built from the experience graph and intake stories, each mapped to
  competencies (ownership, conflict, ambiguity, scale).
- **Prep plan:** days until the interview × topics, spaced repetition, calendar events (Google
  Calendar connector).
- **Mock Q&A:** text first with rubric feedback; voice (LiveKit Agents or Pipecat) as a stretch.
- **Post-interview:** "what did they ask?" (2 min) feeds the question bank; outcome feeds analytics.

### 10.9 Preferred companies, roles, alerts

Preferred companies (boost + watch), blocklist (never show, never contact), target roles and
seniority, locations and remote scope, company size/stage/industry, salary floor. Alerts: instant
(preferred company posts a matching role), daily digest (top 10 new matches), weekly (market report
for your role family).

### 10.10 Connectors

| Connector | Purpose | Auth | Status / phase |
|---|---|---|---|
| Gmail | Draft, send, reply detection | OAuth (restricted scopes, CASA) | Exists (compose) → M4 read |
| Google Drive | Package storage, BYO storage | OAuth `drive.file` (per-file, non-restricted) | M2 spike, M5 |
| Google Calendar | Interview dates → prep plan, reminders | OAuth `calendar.events` | M5 |
| Microsoft Graph (Outlook) | Send from Outlook users | OAuth `Mail.Send`, publisher verification | After M6 unless niche demands |
| Apollo | People + emails | OAuth (exists) | Exists |
| Hunter | Email finder/verifier | API key (exists) | Exists |
| Snov.io | Email finder, verification, drip + tracking | API key | M4 (tracking only relevant if user sends via Snov) |
| Lusha / ContactOut / Prospeo / Findymail | More finder coverage | API key | M4 evaluate (the free-tier-API bar from §4 of overview) |
| ZeroBounce / NeverBounce / MillionVerifier | Email verification | API key | M4 (pick one) |
| GitHub | Repo analysis, README PR suggestions | GitHub App, read-only first | M3 read, M5 PRs (opt-in) |
| LinkedIn | Profile content | **No scraping.** User uploads "Save to PDF" export or the data archive | M2 |
| Cal.com / Calendly | Interview scheduling links | API | Optional |

## 11. Related companies, open-source projects, and what to take from each

> **Fact-check before quoting externally.** Company status, pricing and features move monthly. The
> tables reflect what we knew in September 2026. One example of why this matters: Proxycurl, a
> LinkedIn-data API many tools depended on, shut down in 2025 after LinkedIn took legal action.
> Don't build a core feature on scraped LinkedIn data.

### 11.1 Related companies

| Category | Examples | What to take from them | Where they leave a gap for us |
|---|---|---|---|
| Resume builders + match scores | Teal, Jobscan, Rezi, Enhancv, Kickresume, Resume Worded | Score UX (a number plus a fix list), keyword coverage views, LinkedIn review flows | Scores are keyword overlap, not calibrated on outcomes; no truth guard; no outreach |
| Job copilots + trackers | Simplify, Jobright.ai, Huntr, Careerflow | Autofill extensions, one-click save, tracker boards, "insider connection" hints | Weak on eligibility (region/visa), shallow company research, rarely reach a human |
| Auto-apply bots | LazyApply, AIApply, JobCopilot, LoopCV, Massive | Form-filling mechanics, ATS coverage lists | Volume over quality, account bans, employer backlash. We position against this |
| Aggregators crawling ATS directly | Hiring Cafe, TrueUp, Wellfound, Welcome to the Jungle (ex-Otta), Levels.fyi Jobs, Built In, Remotive, We Work Remotely, RemoteOK, Himalayas | Sourcing straight from ATS feeds, freshness, filters (remote scope, salary) | Discovery only: no application package, no outreach, no presence building |
| Sales outreach tooling | Apollo, Hunter, Snov.io, Lemlist, Instantly, Smartlead, Clay | Waterfall enrichment (Clay), sequencing, send windows, deliverability tooling | Built for sellers; no candidate context; volume-first defaults |
| Interview prep | Final Round AI, Interviewing.io, Exponent, Yoodli, Google Interview Warmup | Mock formats, rubric feedback, question banks | Not tied to the specific application, company, and your own stories |
| Recruiter-side AI | Juicebox, Gem, hireEZ, SeekOut, Mercor, Paraform | Candidate search UX, recruiter workflows | Our possible B2B side later; heavy compliance (§18) |
| Job/company data vendors | TheirStack, Coresignal, PredictLeads, People Data Labs, Crustdata, Lightcast, Revelio Labs | Buy-vs-build benchmarks: coverage, freshness, price per record | Expensive at our stage; use to benchmark our crawler coverage in M3 |

### 11.2 Open-source projects to use or study

| Project | Use it for | Pros | Cons / watch-outs | Alternatives |
|---|---|---|---|---|
| **JobSpy** (python-jobspy) | Study multi-board scraping; one-off market research | Covers LinkedIn, Indeed, Glassdoor, Google, ZipRecruiter in one API | Scrapes sites whose terms forbid it. **Don't run it in production** | ATS public APIs (§16.1), licensed data vendors |
| **Resume-Matcher** | Study resume ↔ JD matching UX | OSS, local-first | Keyword/embedding matching only, no outcome calibration | Our graph matcher (§16.5) |
| **RenderCV** / Typst | Tailored resume PDFs from structured data | YAML → PDF, ATS-safe, versionable | Template design effort | WeasyPrint (HTML → PDF), Reactive Resume templates |
| **JSON Resume** | Interchange schema for import/export | Widely known schema | Needs extensions (evidence, impact) | Our own schema (Appendix A) exported to JSON Resume |
| **OpenResume** / **Reactive Resume** | Study resume parsing and builder UX | Mature OSS | Second parser path is out of scope (`CLAUDE.md`) | Keep pdfplumber + LLM parse |
| **Crawl4AI**, **Firecrawl** (OSS), **Crawlee**, **Scrapy** | Crawling at scale | Crawlee: queues, retries, sessions built in; Scrapy: mature Python | Need hosting (self-hosted = a decision); anti-bot work is ours | Olostep (already used), Cloudflare Browser Rendering |
| **trafilatura**, **extruct**, **selectolax** | Main-content text, JSON-LD `JobPosting` extraction, fast HTML parsing | Removes many LLM calls entirely | Site-specific edge cases | BeautifulSoup (already a dependency) |
| **Skyvern**, **browser-use**, **Stagehand** | LLM-driven form filling for assisted apply | Handle unknown forms | Slower and costlier than deterministic fillers; flaky on edge cases | Deterministic Playwright fillers for Greenhouse/Lever/Ashby first |
| **AIHawk Jobs Applier** | Study only (cautionary) | Shows form-fill flows | Automates LinkedIn Easy Apply: against LinkedIn terms, gets accounts banned | Don't automate LinkedIn |
| **GLiNER**, **SetFit**, **spaCy** | Cheap entity extraction and few-shot classification | Near-zero marginal cost after training; runs on CPU | Needs labeled examples (we'll have them from LLM + review) | LLM-only classification (costly at scale) |
| **fastembed**, **sentence-transformers**, BGE/E5/GTE models | Embeddings on CPU | Cheap, private, batchable | Quality below top API embeddings for some tasks | Provider embedding APIs, Workers AI |
| **pgvector** | Vector search in the Postgres we already run | Already decided; one DB; transactional | Tuning HNSW at millions of rows; memory | Qdrant, LanceDB (rejected by `project-overview.md` until evidence) |
| **NetworkX**, **igraph**, **PyG** | Graph algorithms offline (PageRank, co-occurrence, node2vec) | Batch jobs over Postgres exports; no graph DB to run | In-memory limits (fine at our scale) | Neo4j/Memgraph/FalkorDB if graph queries go online-heavy |
| **LightGBM** (LambdaRank), **implicit**, **Microsoft Recommenders**, **Gorse** | Learning-to-rank and collaborative signals (M6) | LightGBM LTR is proven, fast, explainable with SHAP | Needs enough labeled feedback (plan for ≥ 5k judgments) | Hand-tuned weights (M3–M5), bandits |
| **datasketch**, **rapidfuzz**, **Splink** | Near-duplicate jobs (MinHash), fuzzy names, entity resolution for companies | Well-tested, fast | Threshold tuning needs a gold set | LLM pairwise checks for the ambiguous middle only |
| **PostHog** (OSS/cloud), **DuckDB**, **dbt**, **Metabase** / **Evidence** | Product analytics, cheap analytical queries, dashboards | DuckDB over Parquet in object storage is almost free | Another tool per layer; keep it minimal | Plain Postgres + SQL views until volume forces a change |
| **Label Studio**, **Argilla** | Review queues and gold-set labeling | Ready-made annotation UIs | Self-hosting is infra (a decision); a small in-app review UI may be enough | Our own review console (M4) |
| **promptfoo**, **DeepEval** | LLM eval suites in CI | Declarative tests, CI friendly | Judges need calibration against humans | pytest + our own rubric judges |
| **Reacher** (check-if-email-exists) | SMTP-level email verification | Free, OSS | Self-hosted plus IP reputation work; catch-all domains stay unknown | Hunter verifier, ZeroBounce, NeverBounce |
| **Tauri 2**, **Ollama**, **llama.cpp**, **Transformers.js**, **Wasmtime** | Desktop app, local models, sandboxed local compute | Small binaries (Tauri), private local inference | Hardware varies a lot; support burden | Electron (heavier), web-only |
| **gVisor**, **Firecracker**, **ClamAV**, **YARA**, **nh3**, **defusedxml** | Security engine (§16.13) | Standard, well-audited | Operating sandboxes is infra work | Managed: Cloudflare Browser Rendering, E2B, Fly Machines (Firecracker) |

---

# Part II — System

## 12. Architecture overview

```mermaid
flowchart LR
    subgraph Clients
        WEB["inroad-web (Next.js)"]
        EXT["Browser extension (MV3)"]
        DESK["inroad-desktop (Tauri)"]
    end

    subgraph Edge["Cloudflare edge (D)"]
        EDGE["inroad-edge Worker: tracked links, packet pages, webhooks"]
    end

    subgraph Core["DigitalOcean (existing)"]
        API["inroad-api (A): identity, profile, applications, writing, autopilot"]
        ENG["inroad-engage (D): send, sequences, replies, reminders, alerts"]
    end

    subgraph Batch["Scale-to-zero batch host (decide in M1)"]
        SRC["inroad-sourcing (B): crawl, catalog, company intel, contacts"]
        INT["inroad-intel (C): graph, scoring, reco, saturation, analytics"]
    end

    subgraph Data["Shared managed data"]
        PG[("Postgres + pgvector, one schema per service")]
        RD[("Redis: arq queues, cache, counters")]
        OBJ[("Object storage: raw snapshots")]
    end

    subgraph External
        GM["Gmail / Drive / Calendar (user's own)"]
        OLO["Olostep, ATS APIs, job boards, news"]
        LLM["LLM providers via BaseLLMProvider"]
        ENR["Apollo, Hunter, Snov, verifiers"]
    end

    WEB --> API
    EXT --> API
    DESK --> API
    DESK --> GM
    API --> PG
    API --> RD
    API --> INT
    API --> SRC
    ENG --> GM
    ENG --> PG
    EDGE --> ENG
    SRC --> OLO
    SRC --> OBJ
    SRC --> ENR
    SRC --> PG
    INT --> PG
    API --> LLM
    SRC --> LLM
    INT --> LLM
```

**Rules that keep this manageable with 4 people:**

1. **Four services, not twenty-three.** Bounded contexts (§14) are *modules* inside services, not
   separate deployables. A context moves to its own service only when a measured reason exists.
2. **One Postgres cluster, one schema per service** (`core`, `sourcing`, `intel`, `engage`). Each
   service writes only its own schema, enforced by database roles. Cross-service reads go through
   the owner's API or a read-only view the owner publishes.
3. **Async by default between services.** Each service writes events to its own outbox table in the
   same transaction as the state change. A relay publishes them to Redis Streams, and consumers run as
   arq jobs. Synchronous calls are only for "the user is waiting on this answer".
4. **Contracts first.** OpenAPI for sync APIs (already how the web client is generated). JSON Schema
   for events in `packages/contracts/`. Breaking changes need a new version.
5. **One LLM interface everywhere.** `BaseLLMProvider` moves into `packages/inroad-common/` (D3). No
   service talks to a model SDK directly. *(Status 2026-10-24: not done. `inroad-sourcing` has its own
   extraction provider interface; see the status note at the top.)*
6. **The existing layer rules apply inside every Python service** (`routers/ services/ pipelines/
   schemas/ db/ core/`) and the existing `user_id` rule applies to every user-data table in every
   schema.

## 13. Four services, four owners

### 13.1 Split and ownership

| | **A — `inroad-api`** | **B — `inroad-sourcing`** | **C — `inroad-intel`** | **D — `inroad-engage` + edge + clients** |
|---|---|---|---|---|
| Role | Core product, user-facing API (backend-for-frontend) | Everything that fetches the outside world | Everything that scores, ranks, learns, measures | Everything that leaves the building or runs on the user's machine |
| Contexts | BC-01..06, BC-21 | BC-07..10, BC-23 (fetch gateway) | BC-11..16 | BC-17..20, BC-22 (with B) |
| Language | Python (FastAPI, arq, LangGraph) | Python (arq, httpx, Playwright via remote browser) | Python (arq, numpy, LightGBM, NetworkX) | Python (arq) + TypeScript (Workers, extension) + Rust/TS (Tauri) |
| Always on? | Yes: API + worker | No: scheduled + on-demand jobs | Mostly no: small ranking endpoint + nightly batch | Worker yes (small), edge scale-to-zero |
| Owns schema | `core` | `sourcing` (global catalog) | `intel` | `engage` |
| Starts from | Existing app | `services/sources/`, `research.py`, `people.py`, connectors | New | `outreach_gmail.py`, `gmail_api.py` (sending half) |
| Learning track | Product engineering, LLM writing quality, state machines | Crawling, data quality, security | Search, recsys, graphs, analytics | Deliverability, OAuth, edge, desktop, automation |

Frontend (`inroad-web`) is shared: each owner ships the UI for their own features using the existing
`ui/` primitives and the generated client. One person reviews design each sprint, on rotation.

### 13.2 Repo layout (proposal, D2)

*(Status 2026-10-24: not adopted. The services are separate sibling repos (`inroad-api`,
`inroad-sourcing`, `inroad-web`, `inroad-docs`, reserved `inroad-intelligence`), no `packages/`.)*

```
Inroad/
├── inroad-api/          # A: existing FastAPI app (core)
├── inroad-sourcing/     # B: new, same layer structure
├── inroad-intel/        # C: new, same layer structure
├── inroad-engage/       # D: new, same layer structure
├── inroad-edge/         # D: Cloudflare Worker (TypeScript)
├── inroad-desktop/      # D: Tauri 2 app (M3+)
├── inroad-extension/    # D: MV3 browser extension (M3+)
├── inroad-web/          # shared Next.js app
├── packages/
│   ├── contracts/       # OpenAPI + JSON Schema events, codegen for Python + TS
│   └── inroad-common/   # BaseLLMProvider, logging, crypto helpers, http client, db session factory
└── docs/
```

One monorepo, one CI with path filters (only changed services build and test), one service template so
all Python services look the same (health route, JSON logging, settings, Alembic per schema, arq
worker entrypoint, Dockerfile).

### 13.3 Keeping four services cheap

**The honest number first.** At beta scale, compute is a small slice of cost. LLM tokens, Olostep
calls and enrichment credits dominate (§17). Four services pay off mainly through clear ownership and
parallel learning. They only save compute if we plan them like this:

| Cost lever | How | Saves |
|---|---|---|
| Shared data plane | One managed Postgres cluster (schemas, not clusters), one Redis | Avoids ~$15–60/month per extra managed database, per service |
| Scale-to-zero batch | `inroad-sourcing` and `inroad-intel` batch jobs run on a scheduler (Cloud Run Jobs / Fly Machines / equivalent) and bill per second | No idle 24/7 workers for crawls that run 20 min an hour |
| Edge for tiny traffic | Tracked links, packet pages, webhooks on Workers | No always-on server for spiky, low-volume endpoints |
| Right-size the always-on | `inroad-api` and `inroad-engage` workers on the smallest instance that meets p95 | Pay for what's used |
| No chatty sync calls | Events + read models instead of service-to-service loops | Fewer instances needed for fan-out |
| Shared template + CI | One Dockerfile/CI pattern | Engineer time: the real cost |
| User-side compute | Desktop app runs the user's own automation and optional local models (§16.11) | Headless browser hours, some LLM calls |

**Pros and cons of the 4-service split**

| | |
|---|---|
| **Pros** | Clear ownership and on-call; each person learns a whole vertical; independent deploys; batch services can scale to zero; failures are contained (a crawler bug can't take down sending) |
| **Cons** | More deploy/observability surface; contracts to maintain; distributed debugging; data consistency across services needs outbox/events; onboarding cost for newcomers |
| **Alternatives** | *Modular monolith* (one deployable, 4 packages with enforced boundaries): cheapest to run, simplest to debug, but less deploy independence. *Two services* (API + workers): middle ground |
| **Recommendation** | Go with 4 services because the team wants per-owner ownership, but use the shared data plane and one template. If contract churn or on-call pain gets heavy by M3, collapse `inroad-intel` back into `inroad-api` as a package. The module boundaries make that a one-day change |

### 13.4 Service-to-service communication

- **Sync:** REST over the private network, typed from OpenAPI. Service-to-service tokens are JWTs
  signed with a **separate key per service** (not the user JWT secret, same rule as JWT vs Fernet),
  with `aud` set to the callee.
- **Async:** outbox → Redis Streams → arq consumers. At-least-once delivery, so every consumer is
  idempotent (event id dedupe table).
- **Token broker:** Gmail/Drive refresh tokens stay encrypted in `core.connections` (existing). Other
  services ask `inroad-api` for a short-lived access token scoped to one user and one purpose. Refresh
  tokens never leave the core.
- **Read models:** e.g. `intel` keeps a denormalized copy of the job features it needs, rebuilt from
  `JobNormalized` events, instead of calling `sourcing` per ranking request.

## 14. Bounded contexts (the 6-month system)

### 14.1 Catalog

Type: **Core** (our differentiation), **Supporting** (needed, specific to us), **Generic** (buy or
copy patterns).

| ID | Context | Type | Service / owner | Main aggregates | Key events out | Ships |
|---|---|---|---|---|---|---|
| BC-01 | Identity, access and connections vault | Generic | api / A | User, Session, Connection, TokenGrant | UserSignedUp, ConnectionLinked, ConnectionRevoked | Exists |
| BC-02 | Candidate profile and evidence | Core | api / A | Profile, Fact (with provenance), IntakeImport | ProfileUpdated, FactsChanged | Exists → M1/M2 |
| BC-03 | Application workspace | Core | api / A | Application, Package, JobAnalysis | ApplicationCreated, PackageReady, ApplicationApproved, StageChanged | M2 |
| BC-04 | Writing studio and truth guard | Core | api / A | Draft, ClaimSet, TruthCheck | DraftGenerated, TruthCheckFailed | Exists (outreach) → M2 |
| BC-05 | Autopilot and approvals | Core | api / A | Policy, ReviewItem, AuditEntry | PolicyChanged, ItemAutoApproved, KillSwitchToggled | M4, M6 |
| BC-06 | Interview prep | Supporting | api / A | InterviewPlan, QuestionBank, Story, MockSession | InterviewScheduled, PrepPlanCreated | M5 |
| BC-07 | Sourcing | Supporting | sourcing / B | Source, Board, CrawlTask, RawSnapshot | BoardDiscovered, SnapshotCaptured, SourceUnhealthy | Exists → M3 |
| BC-08 | Job catalog | Core | sourcing / B | Job, JobVersion, JobLifecycle | JobNormalized, JobChanged, JobClosed | M2/M3 |
| BC-09 | Company intelligence and hiring signals | Core | sourcing / B | Company, Dossier, Signal, EligibilityRecord | CompanyResearched, SignalDetected | Exists → M4 |
| BC-10 | Contacts and enrichment | Supporting | sourcing / B | Contact, EnrichmentAttempt, Verification | ContactFound, ContactVerified | Exists → M4 |
| BC-11 | Taxonomy and knowledge graph | Core | intel / C | Skill, Title, Node, Edge, Embedding | GraphUpdated, TaxonomyVersioned | M1/M3 |
| BC-12 | Profile quality and presence | Core | intel / C | ScoreCard, AssetAudit, ImprovementPlan | ProfileScored, AssetAudited | M2/M5 |
| BC-13 | Matching and recommendation | Core | intel / C | MatchSet, Feed, Explanation | MatchesComputed, FeedPublished | M3 |
| BC-14 | Saturation and fair allocation | Core | intel / C | Slot, Cap, Ledger | SlotGranted, SlotDenied, CapReached | M4/M6 |
| BC-15 | Analytics and evaluation | Supporting | intel / C | Metric, Funnel, GoldSet, EvalRun, Experiment | EvalRunCompleted, MetricAlert | M1/M4 |
| BC-16 | Feedback and corrections (human loop) | Supporting | intel / C | Correction, ReviewQueue, SourceReliability | CorrectionSubmitted, CorrectionResolved | M4 |
| BC-17 | Outreach delivery and sequencing | Core | engage / D | Sequence, ScheduledMessage, SentMessage, Thread | MessageScheduled, MessageSent, ReplyReceived, Bounced | M2/M4 |
| BC-18 | Notifications, alerts, reminders | Generic | engage / D | Alert, Digest, Reminder | ReminderDue, DigestSent | M3 |
| BC-19 | Tracking and edge | Supporting | edge / D | TrackedLink, PacketPage, ViewEvent | LinkClicked, PacketViewed | M4 |
| BC-20 | Client runtime: desktop, extension, local vault, BYO storage, local compute | Supporting | desktop, extension / D | Device, VaultSync, LocalTask, StorageBinding | JobCaptured, LocalTaskCompleted, VaultSynced | M3–M6 |
| BC-21 | Billing and entitlements | Generic | api / A | Plan, CreditLedger, UsageRecord | CreditsConsumed, PlanChanged | M6 |
| BC-22 | B2B distribution and lead engine | Supporting | sourcing + engage / B+D | Lead, Campaign | LeadQualified | M6 pilot |
| BC-23 | Security and trust | Cross-cutting | B: fetch gateway, A: content/action guard, D: client sandbox | FetchPolicy, AbuseCase | FetchBlocked, AbuseFlagged | M1 onward |

### 14.2 Context map

```mermaid
flowchart TB
    subgraph A_api["inroad-api (A)"]
        BC01[BC-01 Identity & vault]
        BC02[BC-02 Profile & evidence]
        BC03[BC-03 Application workspace]
        BC04[BC-04 Writing & truth guard]
        BC05[BC-05 Autopilot]
        BC06[BC-06 Interview prep]
        BC21[BC-21 Billing]
    end
    subgraph B_src["inroad-sourcing (B)"]
        BC07[BC-07 Sourcing]
        BC08[BC-08 Job catalog]
        BC09[BC-09 Company intel & signals]
        BC10[BC-10 Contacts & enrichment]
    end
    subgraph C_int["inroad-intel (C)"]
        BC11[BC-11 Taxonomy & graph]
        BC12[BC-12 Profile quality]
        BC13[BC-13 Matching & reco]
        BC14[BC-14 Saturation]
        BC15[BC-15 Analytics & eval]
        BC16[BC-16 Corrections]
    end
    subgraph D_eng["inroad-engage + clients (D)"]
        BC17[BC-17 Outreach delivery]
        BC18[BC-18 Notifications]
        BC19[BC-19 Tracking & edge]
        BC20[BC-20 Desktop / extension]
    end

    BC07 -->|snapshots| BC08
    BC08 -->|JobNormalized| BC11
    BC09 -->|SignalDetected| BC13
    BC02 -->|FactsChanged| BC11
    BC02 -->|FactsChanged| BC12
    BC11 -->|graph + embeddings| BC13
    BC13 -->|MatchesComputed| BC03
    BC03 -->|needs contacts| BC10
    BC03 -->|draft request| BC04
    BC05 -->|ApplicationApproved| BC17
    BC17 -->|asks slot| BC14
    BC17 -->|MessageSent / ReplyReceived| BC15
    BC17 -->|ReplyReceived| BC03
    BC20 -->|JobCaptured| BC03
    BC19 -->|PacketViewed| BC15
    BC16 -->|corrections| BC09
    BC16 -->|corrections| BC08
    BC15 -->|calibration| BC13
    BC03 -->|interviewing| BC06
    BC01 -.->|token broker| BC17
    BC01 -.->|token broker| BC20
```

Relationships: BC-08 → BC-11 is **published language** (the job event schema). BC-01 → others is
**open host service** (token broker). BC-10 wraps vendors with an **anti-corruption layer**, so
Apollo/Hunter shapes never leak past it. BC-03 is **customer** to BC-13 and BC-10 (it states what it
needs; they provide).

### 14.3 Context cards

Each card: purpose · owns · key decisions · tools · first work package (§23).

**BC-01 Identity, access, connections vault (A).** Exists. Adds the token broker (short-lived,
purpose-scoped access tokens for other services), service-to-service JWTs, auth rate limiting (a
known gap), and a consent ledger: which scopes the user granted and when. *Tools:* existing
JWT/Fernet, Redis token bucket for rate limits. *First WP:* A-03.

**BC-02 Candidate profile and evidence (A).** Turns `resume_parsed_json` into **facts with
provenance**: every bullet, skill, project, link is a `Fact {id, kind, value, source, confidence,
confirmed_by_user, observed_at}`. Sources: resume parse, intake template, GitHub analyzer, user edit.
Generators can only cite facts. *Decision:* keep JSONB for the document plus a `facts` table for
citation and graph sync; no second write path. *First WP:* A-02, A-04.

**BC-03 Application workspace (A).** The heart of the job-first flow: `Application` aggregate, the
state machine in §8.3, packages, tracker views. Company-first outreach becomes an Application without a
job. *Tools:* LangGraph for the analysis → drafting graph (it has a conditional retry edge: the truth
check), arq jobs. *First WP:* A-05.

**BC-04 Writing studio and truth guard (A).** Cover letters, emails, follow-ups, tailored bullets,
LinkedIn suggestions, all returning claims with fact ids (§10.6). Prompt versions are pinned, with an
eval suite per generator. *Tools:* `BaseLLMProvider`, promptfoo or pytest judges, RenderCV/Typst for
PDFs. *First WP:* A-06, A-07.

**BC-05 Autopilot and approvals (A).** Policy (Appendix B), review queue, batch approve, kill switch,
audit log, budgets. Deterministic rules decide gates; the LLM never decides whether to send. *First
WP:* A-10.

**BC-06 Interview prep (A).** Question bank, story bank, prep plan, mock sessions, post-interview
capture (§10.8). *First WP:* A-13.

**BC-07 Sourcing (B).** Source registry (extends `sources/registry.py`), board discovery, the crawl
scheduler with adaptive frequency, the **fetch gateway** (every outbound HTTP call goes through it,
§16.13), and raw snapshot storage. *First WP:* B-01, B-02.

**BC-08 Job catalog (B).** Normalize from ATS JSON / JSON-LD / LLM extraction into one `Job` schema,
dedupe (exact + MinHash), versioning (description diffs), lifecycle (open → closed when it disappears
twice in a row), classification fields written by C's models. *First WP:* B-04, B-05.

**BC-09 Company intelligence and hiring signals (B).** The existing research pipeline, moved onto
workers and made **global**: one dossier per domain with per-source TTLs (§15.4), plus the signal
catalog (§16.2) and eligibility data (sponsor registers, EOR mentions, remote scope history). *First
WP:* B-07, B-08.

**BC-10 Contacts and enrichment (B).** Existing people finder + Apollo/Hunter waterfall; adds
verification, role mapping (which department's manager for this job), reachability score, and the
privacy split in D16 (vendor-found contacts private to the user). *First WP:* B-09.

**BC-11 Taxonomy and knowledge graph (C).** Canonical skills (ESCO + Lightcast Skills Taxonomy ids +
aliases), titles (O*NET-SOC mapping + seniority), locations (GeoNames), industries; the node/edge
store (§15.2); embeddings; skill co-occurrence. *First WP:* C-01, C-02.

**BC-12 Profile quality and presence (C).** Completeness + quality scorecards (Appendix D), asset
analyzers (GitHub, website, LinkedIn export, projects), improvement plans with effort estimates,
skill-gap project suggestions. *First WP:* C-04, C-10.

**BC-13 Matching and recommendation (C).** Candidate generation, ranking, re-ranking, explanations,
feed, alert content (§16.5). *First WP:* C-06, C-07.

**BC-14 Saturation and fair allocation (C).** Slots per job, caps per contact/company, message
similarity checks, allocation by fit (§16.6). *First WP:* C-09.

**BC-15 Analytics and evaluation (C).** Gold sets, eval runs, data-quality metrics per source,
application funnel, score calibration, experiments (§16.8). Every other context emits the events it
needs. *First WP:* C-03, C-08.

**BC-16 Feedback and corrections (C).** "This is wrong" on any fact, review queues, resolution,
propagation (cache invalidation, source reliability), gold-set growth (§16.9). *First WP:* C-11.

**BC-17 Outreach delivery and sequencing (D).** Scheduling inside send windows, undo hold, sending
through the user's mailbox with attachments, full sent record (D8), follow-up sequencing on the
existing cadence tiers, reply detection, bounce handling, stop-on-reply. *First WP:* D-03, D-06.

**BC-18 Notifications, alerts, reminders (D).** Instant alerts, digests, reminders, in-app
notification center; email digests go from the dedicated sender account (exists). *First WP:* D-07.

**BC-19 Tracking and edge (D).** Short tracked links to the user's packet page (resume + cover letter
+ chosen portfolio links), view events, inbound webhooks. No open pixels (D13). *First WP:* D-08.

**BC-20 Client runtime (D).** Extension (capture jobs, applicant counts, and post engagement the user
can see), desktop app (local vault, Drive sync, local compute, assisted apply). *First WP:* D-04,
D-09.

**BC-21 Billing and entitlements (A).** Plans, credits for LLM-heavy and enrichment actions, Stripe
(D15), usage metering from existing `app.llm.usage` logs → a `usage_records` table. *First WP:* A-15.

**BC-22 B2B distribution and lead engine (B+D).** Uses the catalog in reverse: companies hiring for X
are leads for (a) our own distribution (partnerships with bootcamps, communities), (b) freelancers and
agencies selling X. Pilot only, M6. *First WP:* B-12.

**BC-23 Security and trust (cross-cutting).** Fetch gateway and sandboxing (B), content/action guard
against prompt injection (A), client sandbox and local permissions (D), abuse detection (C, using
analytics). Details in §16.13 and §18. *First WP:* B-02, A-11.

## 15. Data architecture

### 15.1 Data zones

| Zone | Examples | Who reads | `user_id` column? | Lives in |
|---|---|---|---|---|
| **Global public catalog** | Companies, jobs, job versions, signals, taxonomy, sponsor registers, contacts found on public pages | All services (read), owner writes | No: no user data allowed here | `sourcing`, `intel` schemas |
| **User-private** | Profile, facts, applications, packages (metadata), drafts, sent messages, vendor-found contacts (D16), feedback, scores, policies | Owner service, scoped by `user_id` on every query | Yes, from the first migration | `core`, `intel`, `engage` |
| **Aggregated** | Company response rates, "Inroad demand" bands | Everyone, only above k = 5 | No (derived) | `intel` |
| **User-owned external** | Tailored resume PDFs, cover letters, packages | The user; we keep file ids only | n/a | User's Google Drive, local vault |
| **Ephemeral** | Uploaded resume bytes (never persisted), raw HTML | Parser only | n/a | Memory; object storage 30–90 days (raw HTML only) |

The `user_id` rule from `CLAUDE.md` applies to every user-private table in every schema. Catalog
tables are allowed without `user_id` because they never hold user data. A review checklist item
enforces that: **no user-derived field in a catalog table**.

### 15.2 Knowledge graph model

"All information becomes structured nodes and edges; the recommender scores jobs against them with
weights." This is the model.

**Nodes**

| Node | Key | Source |
|---|---|---|
| Candidate | user id | Profile |
| Skill | ESCO / Lightcast id | Taxonomy |
| Title / RoleFamily / Seniority | O*NET-SOC + our role families | Taxonomy |
| Experience, Project, Artifact (repo, site, post), Education, Certification | fact id | Profile, analyzers |
| Interest, Goal | normalized tag | Intake, profile |
| Location / Region / Timezone | GeoNames id | Taxonomy |
| Company, Industry | domain, NAICS-like tag | Catalog |
| Job | job id | Catalog |
| Contact | contact id | Contacts context |
| Signal | signal id | Signals |
| Application, Outcome | application id | Workspace, engage |

**Edges** carry `weight`, `confidence`, `evidence` (fact ids / snapshot ids), `source`,
`observed_at`, `valid_to`:

| Edge | Meaning | Weight comes from |
|---|---|---|
| Candidate —HAS_SKILL→ Skill | Evidenced skill | Evidence count, recency, depth (used in a job > side project > listed only) |
| Experience/Project —USED→ Skill | Where the evidence comes from | Extraction confidence |
| Artifact —EVIDENCES→ Project | Repo/site proves the project exists | Liveness + analyzer score |
| Candidate —WANTS→ RoleFamily / Industry / Region / CompanyType | Targets and interests | User weights (sliders) |
| Job —REQUIRES→ Skill | Must / nice | JD parse; must = 1.0, nice = 0.5 |
| Job —AT→ Company, Job —ELIGIBLE_IN→ Region | Eligibility | Classifier + confidence |
| Company —USES→ Skill (tech) | Stack from postings | Count across postings |
| Company —HAS_SIGNAL→ Signal | Momentum, risk | Signal strength × recency decay |
| Company —HIRES_FROM→ Region | Region-hiring evidence | Job text, EOR mentions, public team pages, Inroad outcomes (k ≥ 5) |
| Skill —RELATED_TO→ Skill | Adjacency | Co-occurrence in job postings (PMI) |
| Skill —BROADER→ Skill | Taxonomy hierarchy | ESCO |
| Candidate —APPLIED→ Job → Outcome | Feedback | Engage events |

**Storage decision**

| Option | Pros | Cons | Verdict |
|---|---|---|---|
| **Postgres tables** (`graph_nodes`, `graph_edges` + typed hot tables) + recursive CTEs + pgvector; nightly export to NetworkX/igraph for algorithms | No new infra; transactional with the rest; `user_id` rules apply; DO Managed Postgres supports pgvector | Deep traversals are clumsy; algorithms run offline | **Recommended** |
| Apache AGE (graph extension in Postgres) | Cypher inside Postgres | Managed Postgres providers often don't allow it (check DO's extension list) | Only if self-hosting, which is out of scope |
| Neo4j / Memgraph / FalkorDB | Great traversal and visualization, GDS algorithms | Another database to run, sync and secure | Optional read-only mirror for exploration, not the system of record |

Most "graph" work here is feature engineering for ranking (1–2 hops). Postgres handles that. Revisit
only if online queries need 3+ hops at p95 < 200 ms.

### 15.3 Lookup tables

| Table | Source | Refresh | Notes |
|---|---|---|---|
| `skills`, `skill_aliases` | ESCO (~14k skills) + Lightcast Skills Taxonomy, formerly Open Skills (30k+) + our aliases | Versioned quarterly | Canonical ids everywhere. **Fact-check counts and licenses** |
| `titles` → role family + seniority | O*NET-SOC + our rules | Quarterly | "Sr. SWE II" → software-engineering / senior |
| `locations`, `regions`, `timezones` | GeoNames + our region map (EMEA, APAC, GCC, LATAM…) | Yearly | Needed for eligibility |
| `ats_boards` | Discovery | Continuous | company domain → ATS, slug, last seen, job count |
| `company_aliases` | Entity resolution | Continuous | Names, domains, LinkedIn slugs → one company id |
| `visa_sponsors` | UK Register of Licensed Sponsors, NL IND public register, US DOL LCA disclosure data | As published (daily to quarterly) | Match to company ids with fuzzy + domain checks. **Fact-check formats and terms** |
| `eor_signals`, `remote_scope_phrases` | Curated dictionaries | Monthly | "anywhere in the world", "EMEA only", "via Deel" |
| `email_patterns` | Learned from **public-source** verified emails only | Continuous | `{first}.{last}@` per domain |
| `fx_rates` | ECB reference rates | Daily | Salary normalization |
| `source_reliability` | Corrections and audits | Weekly | Weights facts by source |
| `llm_cache` | `(prompt_version, model, input_hash)` → output | TTL per kind | Parse a public JD once for everyone |

### 15.4 Caching and TTLs

Builds on `project-overview.md` §6 item 1 (move `db/cache.py` to Redis, split TTLs by result type) and
item 9 (attach duplicate requests to an in-flight job instead of starting a second one).

| Data | Scope | Store | TTL / refresh | Invalidated by |
|---|---|---|---|---|
| ATS board listing | Shared | Redis + Postgres | 3–12 h adaptive; conditional GET (ETag / Last-Modified) | Content hash change |
| Normalized job | Shared | Postgres | Immutable per content hash; open/closed check daily | `JobChanged`, `JobClosed` |
| JD parse + classification | Shared | `llm_cache` + Postgres | Until the job's content hash changes | New job version |
| Job embedding | Shared | pgvector | Same as above | New job version |
| Company dossier (complete) | Shared | Postgres + Redis | 14 days | Funding/leadership signal, correction |
| Company dossier (partial) | Shared | Postgres + Redis | 2 days | Next research run |
| News items | Shared | Postgres | Fetch at most every 24 h per company | — |
| Headcount, tech stack | Shared | Postgres | 30 days | Correction |
| Contacts from public pages | Shared | Postgres | 90 days; re-verify email every 30–60 days | Bounce, correction |
| Contacts from vendors | **Private** (D16) | Postgres (`user_id`) | 90 days | Bounce |
| Negative results ("no ATS board for domain") | Shared | Redis | 7 days | Manual re-check |
| Profile embedding, scores | Private | Postgres | Until `FactsChanged` | `FactsChanged` |
| Feed | Private | Redis | 24 h | New matching jobs, feedback |
| Sponsor registers | Shared | Postgres | As published | — |

**Patterns:** single-flight (one in-flight job per key, others attach), stale-while-revalidate for
dossiers (serve stale, refresh in background), negative caching, and cache keys that include the
prompt version so a prompt change never serves old outputs. The cache is never a correctness
dependency: if Redis is down, fetch.

### 15.5 Storage tiers

| Tier | Holds | Where | Size at 10k users *(estimate)* | Our cost |
|---|---|---|---|---|
| Relational | Everything structured | Managed Postgres | 20–50 GB | One managed cluster |
| Object | Raw HTML/JSON snapshots, gzipped, content-addressed, 30–90 day lifecycle | R2 or DO Spaces (D5) | 5–20 GB | Under $1/month on R2 (≈ $0.015/GB-month, zero egress). **Fact-check pricing** |
| User-owned | Generated documents per application | User's Google Drive (`drive.file`) | ~7–10 MB per user | $0 to us |
| Local | Full vault + SQLite index | User's disk (desktop) | Same | $0 |

**About "users sharing their Google Drive" as a storage engine.** Two readings:

1. *Each user's own documents live in their own Drive.* **Yes.** It keeps the "we don't store your
   resume" promise, gives the user ownership, and costs us nothing. §16.10 has the design.
2. *Pool storage across users' Drives* (my data sitting in your Drive). **No.** It's a privacy breach
   waiting to happen, needs sharing permissions we'd never get approved, and saves almost nothing.
   All generated documents for 10k users come to roughly 75–100 GB, a few dollars a month in object
   storage.

## 16. The engines

### 16.1 Sourcing engine

**Source tiers** (extends the existing `SourceTier`):

| Tier | Sources | Access | Cost | Trust |
|---|---|---|---|---|
| `ats` | Greenhouse, Lever, Ashby (exist); SmartRecruiters, Workable, Recruitee (planned in overview §6); Personio, Teamtailor, Breezy after checking their public endpoints | Public JSON | ~free | Highest: a real, paid requisition |
| `structured` (new) | `JobPosting` JSON-LD on company careers pages | Plain HTTP + extruct | ~free | High |
| `careers_page` | LLM extraction from rendered careers pages (exists) | Olostep / remote browser + LLM | $$ | Medium |
| `board_api` (new) | Remotive, RemoteOK, Arbeitnow, Himalayas, We Work Remotely RSS, HN "Who is hiring" (HN API / Algolia), Adzuna, USAJobs, per niche | Public APIs/feeds | ~free | Medium. Check each board's terms for commercial use and attribution |
| `user_capture` (new) | Whatever the user is viewing when they click the extension button (incl. LinkedIn and Indeed pages, hiring posts) | User-initiated, in their browser | free | Medium. Only what's on screen, only on click |
| `aggregator` | Indeed / LinkedIn Jobs presence via Olostep (exists) | Corroboration only | $$ | Low: never a primary source |

**Discovery** (finding which companies to watch): niche seed lists (YC directory, MAGNiTT/Wamda
coverage for GCC startups, sponsor registers: every licensed UK sponsor is a company that hires
internationally), search queries like `site:boards.greenhouse.io <keyword>`, careers links found on
homepages (exists), and companies users add by hand.

```mermaid
flowchart LR
    D[Discovery: seeds, search, user adds] --> R[(ats_boards registry)]
    R --> S[Scheduler: next_crawl_at by change rate + user interest]
    S --> F[Fetch gateway: SSRF guard, limits, politeness]
    F --> O[(Object storage: raw snapshot, content hash)]
    O --> P{Parser}
    P -->|ATS JSON| N[Normalize]
    P -->|JSON-LD| N
    P -->|HTML only| L[LLM extract via BaseLLMProvider] --> N
    N --> DD[Dedupe: canonical URL, hash, MinHash]
    DD --> C[Classify: C's cascade]
    C --> J[(Job catalog)]
    J --> E((JobNormalized / JobChanged / JobClosed events))
```

**Scheduling.** Each board has `next_crawl_at`. Boards that change often, or that users watch
(preferred companies), get crawled every 2–6 h. Quiet boards drop to weekly. An unchanged content hash
skips parsing entirely.

**Politeness and source protection.** 1–2 concurrent requests per host, backoff on 429/503,
`robots.txt` respected for HTML crawling, an honest User-Agent with a contact URL, no login-walled
content, no CAPTCHA solving, and crawl budgets per source per day.

**Scale targets** *(target)*: M3: 2–3k companies, 20–60k live jobs in the niche. M6: 10k+ companies.

| Build vs buy | Pros | Cons |
|---|---|---|
| **Own crawler on ATS/JSON-LD** (recommended core) | Cheap, fresh, legally cleanest, our own history for signals | Coverage gaps (Workday, custom sites) |
| Olostep for everything | Fast to ship, handles rendering | Per-call cost at catalog scale |
| Data vendors (TheirStack, Coresignal) | Coverage from day one | Price, redistribution terms, no control of freshness |

**Recommendation:** own crawler for `ats` + `structured` + `board_api`, Olostep for `careers_page`
fallback, one vendor trial in M3 only to measure our coverage.

### 16.2 Job and company research engine, hiring signals

**Research orchestration (global, M4).** One dossier per domain, shared by all users (D1). Triggers:
(1) a user opens a company or job (on demand; attach to an in-flight run), (2) preferred-company watch
(scheduled), (3) a signal event (funding news → refresh), (4) **demand-driven pre-caching**: every
night, pre-research companies with open jobs that match ≥ 3 active users' targets, so the dossier is
ready before anyone clicks.

**Signals catalog**

| Signal | Source | Computation | Refresh | Direction | Needs history? |
|---|---|---|---|---|---|
| New role in your family | ATS | Posted in last 72 h | Crawl | + urgency | No |
| Posting velocity | Catalog | New roles 30 d ÷ previous 30 d | Daily | + | **Yes, 60 d** |
| New department | Catalog | First-ever role in a department | Daily | + (team building) | **Yes, 90 d** |
| Repost / long-open | Catalog | Same title reposted ≥ 2× in 90 d, or open > 60 d | Daily | ± (hard to fill or ghost) | **Yes, 90 d** |
| Funding round | News (topic-tagged, overview §6 item 3) | Funding story in 90 d | Daily | + | No |
| Leadership hire | News, team page | New VP Eng / CTO / Head of X | Weekly | + | No |
| Layoffs | News, layoffs trackers, WARN notices | Event in 180 d | Weekly | − | No |
| Region hiring evidence | Job text, EOR mentions, public team pages, Inroad outcomes | Weighted evidence score | Weekly | + for cross-border | Partly |
| Visa sponsorship | Sponsor registers, job text | Listed / stated | As published | + for relocation | No |
| Pay transparency | Job text | Range present | Crawl | + (quality signal) | No |
| Competition | User-captured applicant counts, hiring-post engagement (e.g. 200+ reactions), days since posted, Inroad saves/applies, remote-worldwide flag | Competition score (below) | Crawl / capture | − | No |
| Responsiveness | Inroad outcomes | Replies ÷ Inroad applications (k ≥ 5) | Nightly | + | **Yes** |

**Competition score** (0–100, higher = more crowded) *(starting formula, tune on outcomes)*:

```
z = 0.35·norm(log1p(applicants_seen))      # user-captured "N applicants" when visible
  + 0.20·norm(log1p(post_reactions))       # hiring post engagement, when captured
  + 0.20·norm(inroad_applications_share)
  + 0.15·remote_worldwide                  # global pool applies
  + 0.10·norm(days_since_posted)           # older ≈ more applicants already
competition = 100 · clip(z, 0, 1)
```

**Long-lead warning:** four signals need 60–90 days of crawl history. The crawler must log snapshots
from **M1**, even though signals ship in M4. See §21.1.

### 16.3 Classification engine

Labels: role family (~25), seniority (intern → principal/exec), employment type, **remote scope**
(onsite / hybrid / remote-country / remote-region / remote-worldwide), **eligible countries/regions**,
timezone window, **visa** (offered / not offered / unknown), salary (normalized to annual + currency),
language requirements, industry.

**Cascade: cheapest correct method first**

```mermaid
flowchart LR
    J[Job] --> R{Rules / structured fields}
    R -->|confident| OUT[Label + confidence]
    R -->|unsure| M{Small model: SetFit / logistic on embeddings}
    M -->|confident| OUT
    M -->|unsure| L{LLM with schema}
    L -->|confident| OUT
    L -->|unsure or high-impact disagreement| H[Human review queue]
    H --> OUT
    OUT --> G[(Gold set grows)]
    G -->|retrain weekly| M
```

- **Distillation loop:** the LLM labels everything in M3, humans review a sample, then SetFit models
  train on the reviewed labels. By M5 the LLM only sees what small models are unsure about. Target:
  < 15% of jobs reach the LLM.
- **Unknown beats wrong.** Eligibility below 0.7 confidence shows "unclear" with the source sentence,
  not a guess.
- **Metrics:** per-label precision/recall on a 500-job gold set, share handled per tier, cost per 1k
  jobs.

| Approach | Pros | Cons |
|---|---|---|
| LLM only | Fast to build, handles nuance | Cost grows with catalog size; drift across prompt versions |
| Small models only | Near-free, fast, stable | Needs labels; weak on rare phrasing |
| **Cascade** (recommended) | Cost of small models, quality of LLM on hard cases | More moving parts; needs a gold set (we're building one anyway) |

### 16.4 Profile scoring and presence analyzers

**How scores are made:** deterministic checks (fast, explainable) + an LLM rubric judge with anchored
examples (score 2 looks like X, score 5 looks like Y) + calibration against outcomes once we have them
(M6). Every score comes with goods / bads / uglies and a fix list ranked by
`expected score gain × relevance to targets ÷ effort`.

| Analyzer | Inputs | Checks | Phase |
|---|---|---|---|
| Resume | Parsed resume | Parseability, sections, bullet impact (XYZ: *accomplished X, measured by Y, by doing Z*), consistency, length, relevance | M2 |
| Experience impact | Each bullet | Outcome vs activity, metric, scope, ownership verb, tech specificity → good / bad / ugly | M2 |
| Projects | Links + descriptions | Live (HTTP check via fetch gateway), demo, README, problem → solution → impact, "tutorial clone" detection, screenshots | M2 basic, M5 deep |
| GitHub | GitHub App (read-only) | Profile README, pinned repos, README quality, tests/CI, commit history, licence, languages (Linguist), stale repos. **Code context:** repo summary (repomix/gitingest-style) + tree-sitter scan for frameworks and patterns → skill evidence edges. Each fix gets an effort estimate (S = 30 min, M = 2 h, L = 1 day) | M3 basic, M5 deep + optional README PRs |
| LinkedIn | User-uploaded PDF export or data archive | Headline, About, experience consistency with resume (titles/dates), skills, featured | M2 parse, M5 suggestions |
| Website | URL | PageSpeed Insights / Lighthouse (performance, accessibility, SEO), axe-core, mobile, screenshot → vision rubric (who you are, proof, projects, contact), broken links, generic-copy check | M5 |

**Skill-gap suggestions (small projects, blogs).** Target jobs' must-have skills minus evidenced
skills, ranked by how often they appear in matching jobs × adjacency to skills you already have (graph
edge `RELATED_TO`). Output: 1–2 week project briefs or blog outlines that would create **real**
evidence. Never "add Kafka to your resume". Always "build X with Kafka, then it's true".

### 16.5 Graph and recommendation engine

```mermaid
flowchart LR
    U[Candidate graph + weights] --> F1[Hard filters: eligibility, blocklist, closed, salary floor, already applied]
    CAT[(Job catalog)] --> F1
    F1 --> CG[Candidate generation: ANN top 500 + graph walks + preferred companies + fresh in family]
    CG --> FE[Feature compute]
    FE --> RK[Rank: weighted score v1 → LambdaMART v2]
    RK --> RR[Re-rank: diversity across companies, saturation slots, 10% exploration]
    RR --> EX[Explanations: top features + evidence]
    EX --> FEED[Feed / alerts / weekly plan]
    FEED --> FB((Feedback: view, save, dismiss + reason, apply, reply, interview))
    FB --> LTR[Training data for v2]
```

**v1 features and default weights** *(starting values; users adjust with sliders, the "weightage")*:

| Feature | Default weight | Notes |
|---|---|---|
| Must-have skill coverage (evidence-weighted, taxonomy-aware partial credit) | 0.25 | Nice-to-haves count half |
| Role/title fit | 0.12 | Role family + title similarity |
| Seniority fit | 0.10 | Penalize 2+ levels off |
| Interest and goal alignment | 0.10 | Industry, mission, company type, stage |
| Semantic similarity (profile ↔ JD embedding) | 0.10 | Catches what taxonomy misses |
| Company preference and similarity | 0.08 | Preferred list + graph similarity to preferred |
| Hiring momentum signals | 0.07 | §16.2 |
| Success prior | 0.07 | Reply rate for similar profiles at this company; 0 until data, weights renormalize |
| Freshness | 0.06 | `exp(-age_days / 7)` |
| Competition (inverse) | 0.05 | §16.2 |

**Cold start:** new users get v1 weights plus their stated targets. New jobs get content features only.
**Exploration:** 10% of feed slots go to high-uncertainty jobs (epsilon-greedy in M3, Thompson
sampling in M6). **Metrics:** offline nDCG@10 and recall@50 on gold users; online save rate, apply
rate, reply rate by rank position.

| Approach | Pros | Cons | When |
|---|---|---|---|
| **Weighted features** | Explainable, tunable by users, no training data needed | Hand-tuned; plateaus | M3 |
| LLM re-rank of top 30 | Handles nuance | ~$1–2/user/month if run daily (§17); latency | On demand only, or weekly |
| **LambdaMART (LightGBM)** | Learns from feedback, fast, SHAP explanations | Needs ≥ 5k labeled interactions | M6 |
| Two-tower neural retrieval | Scales to huge catalogs | Needs lots of data and ML infra | Not in 6 months |

### 16.6 Saturation protection engine

Goal: Inroad users never flood one job, company or inbox. Flooding hurts reply rates for everyone and
gets the product's emails treated as spam.

| Cap | Default *(target)* | Why |
|---|---|---|
| Inroad-assisted applications per job | 5 (company < 50 staff: 3; > 1000 staff: 10) | Keep us a small share of any applicant pool |
| First emails per contact, across all users | 2 per rolling 14 days | A recruiter shouldn't get 6 Inroad emails in a week |
| Emails per company domain, across all users | 10 per week | Protects the domain relationship |
| Per user per company | 1 initial email per 30 days (sequence follow-ups allowed) | No double-dipping |
| Near-duplicate messages to one company | Block above 0.85 similarity within 30 days | Stops template-looking waves |
| Per user daily first emails | 10 (3/day in week 1, 5/day in week 2) | Warm-up protects the user's mailbox |
| Global suppression | Anyone who says "don't contact me" is suppressed for **all** users | Respect + deliverability |

**Allocation:** when a job's slots are scarce, they go to the best-fit candidates first. A slot is
reserved when a package is approved and released if unused after 72 h. Users see "2 of 5 Inroad slots
left" instead of silent failure. **v2 (M6):** allocation across users as a capacity-constrained
assignment (greedy by fit with a fairness floor, so nobody only gets leftovers).

**Implementation:** Redis Lua scripts for atomic check-and-reserve (counters with TTL), a Postgres
ledger as the audit trail, similarity via MinHash on outgoing text. **Metrics:** Inroad share of
applicants per job, reply-rate decay per company over time, complaint count.

| Alternative | Pros | Cons |
|---|---|---|
| No caps (most competitors) | More volume | Burns contacts, sources and our reputation |
| Per-user caps only | Simple | Doesn't stop many users hitting one job |
| **Global caps + fit-based allocation** (recommended) | Protects the commons, rewards fit | Some users hit "slots full"; needs clear UI |

### 16.7 Outreach engine

- **Scheduler:** send windows in the recipient's timezone (from company location), undo hold,
  jitter so batches don't go out on the same second.
- **Sender:** Gmail API, `multipart/mixed` with resume + cover letter attachments. Keep the existing
  plain + minimal HTML body, and record message id, thread id and body snapshot (D8).
- **Reply detection:** Gmail push notifications (`users.watch` → Cloud Pub/Sub → `inroad-edge`
  webhook) with history-API polling as fallback. Needs the read scope (D6).
- **Reply classification:** small model → positive / negative / out-of-office / referral /
  unsubscribe. A reply stops the sequence and moves the stage; an unsubscribe adds a global
  suppression.
- **Bounces:** mailer-daemon replies in the thread → mark the contact invalid, lower the source's
  reliability.
- **Follow-ups:** existing cadence tiers. For autopilot, follow-ups are pre-drafted at schedule time
  and truth-checked like first emails.
- **LinkedIn DMs:** drafts only (exists). The desktop app can open the profile and pre-fill the
  clipboard. We never automate LinkedIn sending.
- **Deliverability guardrails:** caps + warm-up, no link shorteners except our own domain, no
  attachments on follow-ups, a check for custom-domain users (SPF/DKIM/DMARC advisory), auto-pause on
  bounce rate > 5%.
- **Snov.io:** optional connector for users who already run campaigns there (its own tracking
  applies). The default stays "your Gmail, your name".

### 16.8 Analytics engine

Two questions: **is our data good?** and **does it work?**

| Data-quality metric | Definition | Target *(M4)* |
|---|---|---|
| Coverage | Share of niche target companies with a found board; catalog vs a manual 100-job benchmark sample | ≥ 80% |
| Freshness | Time from a job's publish time to catalog (p50 / p90) | < 12 h / < 48 h |
| Field accuracy | Weekly audit of 50 random jobs, per field | ≥ 95% |
| Dedupe | Precision / recall on a 300-pair gold set | ≥ 98% / ≥ 90% |
| Dead-link rate | Apply URLs failing verification | < 3% |
| Parse path mix | Share via ATS / JSON-LD / LLM | LLM < 15% by M5 |
| Cost per 1k jobs | Fetch + parse + classify | Track, then drive down |
| Source reliability | Corrections per 1k facts, by source | Trend down |

| Outcome metric | Cut by |
|---|---|
| Reply rate, interview rate, time to first reply | Source, channel, template version, match-score band, company size, autopilot level |
| Calibration | Match-score decile vs reply rate: is the score meaningful? |
| Presence effect | Reply rate before/after presence-score gains (observational; label as such) |
| Saturation health | Inroad share of applicants, reply-rate decay per company |

**Stack:** events → Postgres analytics tables + nightly rollups (enough through M4) → Parquet exports
in object storage + DuckDB when queries get slow; PostHog for product usage; Metabase or Evidence for
dashboards. **Experiments:** template A/B tests need real sample sizes; at beta scale, expect to
detect only large effects. Say so on the dashboard.

### 16.9 Self-correction and human-in-the-loop

```mermaid
flowchart LR
    U[User flags a fact: this is wrong + optional correct value] --> T{Private or shared fact?}
    T -->|private| P[Apply to user's overlay now]
    T -->|shared catalog| Q[Mark disputed, queue for review; priority = users affected]
    AUTO[Low-confidence extraction or model disagreement] --> Q
    Q --> R[Reviewer resolves: team now, trusted users later]
    R --> PROP[Propagate: update entity, invalidate caches, recompute signals/scores]
    PROP --> GS[(Add to gold set)]
    PROP --> SR[Update source reliability]
    PROP --> N[Notify reporters]
```

Rules: high-impact fields (eligibility, visa, salary) get a second-model check, and disagreement goes
to review. Disputed facts show a badge, never silently. **Metrics:** correction rate, median time to
resolve (target < 72 h), repeat errors by source.

### 16.10 Storage engine (user-owned)

- **Google Drive, `drive.file` scope:** the app sees only files it created or the user opened with
  it. It is not a restricted scope. Folder `Inroad/Applications/<date>_<company>_<role>/`. We store
  file ids and checksums, never content. **Fact-check the scope classification before submitting for
  verification.**
- **Failure modes:** token revoked → prompt re-auth and keep working with in-app previews. User
  deleted a file → regenerate from structured data (it's all derivable).
- **Local vault (desktop):**

```
~/Inroad/
├── profile/            profile.yaml, facts.json
├── applications/
│   └── 2026-11-12_acme_senior-backend/
│       ├── job.md  analysis.md  research.md
│       ├── resume.pdf  cover-letter.md  email.md
│       └── status.json
└── interview/
```

- **Export / delete:** one click exports everything as the vault structure (zip). Delete removes
  server rows and revokes tokens. It never deletes the user's Drive files without asking.

| Option | Pros | Cons |
|---|---|---|
| **User's Drive + local vault** (recommended) | User owns data, $0 to us, keeps the "never store resumes" spirit | OAuth verification, API quotas, offline edge cases |
| Our object storage | Simple, fast | We hold PII documents; breach impact grows |
| Only regenerate on demand | Zero storage | No record of exactly what was sent |

### 16.11 Desktop app, assisted apply, distributed compute

**Desktop (Tauri 2), phased:** M3 vault mirror (read-only) → M5 two-way sync, Drive, local LLM
option (Ollama), assisted apply → M6 local compute agent. Auth by device linking (deep link + short
code), signed auto-updates. **Code-signing certificates for Windows and macOS take weeks to obtain.
Start in M1** (long-lead item).

**Assisted apply:**
1. Deterministic fillers for Greenhouse, Lever, Ashby forms (field map from profile facts). These
   cover a large share of startup jobs.
2. LLM browser agent fallback (browser-use / Stagehand pattern) for unknown forms.
3. A separate Chromium profile (Playwright persistent context), an allowlist of ATS domains, pause
   before submit (unless policy L3 allows), screenshots saved to the vault.
4. **Never** LinkedIn Easy Apply or Indeed automation: against their terms, and accounts get banned.

**Distributed compute engine: honest scoping**

| Tier | What runs | On whose machine | Status |
|---|---|---|---|
| T0 | Everything | Our servers | Default |
| **T1: own work, locally** | The user's own assisted apply, local drafting with a local model, vault file ops | The user's machine | **Yes, M5.** Real savings (browser hours) and better privacy |
| T2: community compute | Public-data tasks for others: embeddings of public JDs, JSON-LD parsing of already-fetched pages, small-model classification | Opt-in users' machines, idle + on power only | **Research spike M4, pilot M6 only if the numbers justify it** |
| ✗ Not allowed | Fetching the web with a user's IP for others (a residential proxy network), anything with PII, anything time-critical | — | **Never** |

**T2 design (if piloted):** a task broker hands out signed task bundles (a WebAssembly module hash +
public input + limits). Clients lease tasks, run them in **Wasmtime** with no network and CPU/memory/
time caps, and return result + hash. Verification: deterministic tasks run on 2 clients and must
agree; 5% are spot-checked on our servers. Reputation per device; credits as reward; a transparency
page listing everything that ran.

**The honest math:** crawling ATS JSON and computing embeddings on CPU cost little on our servers
(§17). T2 saves less money than it costs in engineering and trust until volumes are much larger. Treat
it as a community feature and a learning project, not a cost lever. T1 is where the real savings are.

### 16.12 Lead engine (B2B pilot, M6)

The catalog read backwards: "companies hiring 3+ engineers in stack X this month" are leads for
(a) freelancers and small agencies selling X, (b) our own distribution (bootcamps, university career
centers, communities whose members fit those jobs). Same rules as candidate outreach: user's own
mailbox, caps, suppression list, truthful copy. Separate data from candidate profiles. Compliance
check before launch (§18).

### 16.13 Security engine

Scraped pages and user uploads are untrusted input. Some pages carry malicious scripts, exploit kits,
drive-by downloads or crypto miners. Some documents are zip bombs or carry XML external entity (XXE)
payloads. Some text is written to hijack LLMs.

| Threat | Where | Control |
|---|---|---|
| Malicious JS / drive-by exploits | Rendering pages | Render **only** in isolated remote browsers (Olostep, already remote; or Cloudflare Browser Rendering / E2B / Firecracker VMs). Never on API or worker hosts. Fresh context per page, no credentials, hard timeout |
| Malicious downloads | Fetching | Content-type allowlist (HTML, JSON, XML, PDF), max size (5 MB), never save or execute binaries, decompression limits |
| SSRF | User-submitted URLs, redirects | Fetch gateway: http/https only, resolve DNS and block private, loopback, link-local and metadata ranges (IPv4 + IPv6), re-check every redirect hop (max 5), no cookies, egress through one audited path |
| Malicious files (PDF/DOCX) | Resume upload, scraped PDFs | Parse in a subprocess with CPU/memory/time limits; `defusedxml` / lxml with entity resolution and network off; optional ClamAV scan; the file is discarded after parse (existing rule) |
| Stored XSS | Showing scraped content | Store text/markdown, not raw HTML; sanitize with `nh3` when HTML is needed; strict CSP in `inroad-web` |
| Malicious links | Links we show or the desktop agent visits | Google Safe Browsing / URLhaus lookup before display or visit |
| **Prompt injection** | JDs, company pages, emails, READMEs fed to LLMs | Untrusted text goes in delimited data blocks; extraction calls have **no tools**; **deterministic policy decides actions, never the LLM**; recipients only from contact records; generated emails are scanned for URLs/emails/instructions not in profile or contact data (the truth guard, §10.6); injection canaries in the eval suite |
| Token theft | Gmail/Drive tokens | Fernet at rest (exists), token broker, short-lived access tokens, least-privilege scopes, revoke on logout/delete |
| Abuse (spammers using Inroad) | Outreach | Caps, warm-up, bounce/complaint auto-pause, content policy, manual review of outliers. One abuser can get our Google OAuth app suspended for everyone |
| Supply chain | Dependencies | Lockfiles, `pip-audit` / `npm audit` / OSV-Scanner in CI, the existing `scripts/detect-malware.py` in pre-commit, Dependabot, secret scanning (gitleaks) |
| Malicious community-compute results | T2 | Redundancy + spot checks + reputation (§16.11) |

```mermaid
flowchart LR
    REQ[Any outbound fetch] --> V{URL policy: scheme, DNS → IP not private, reputation}
    V -->|blocked| X[FetchBlocked event]
    V -->|ok| H{Needs JS?}
    H -->|no| HTTP[Plain HTTP via gateway: size, type, timeout limits]
    H -->|yes| RB[Remote isolated browser]
    HTTP --> SAN[Sanitize → text/markdown + JSON-LD]
    RB --> SAN
    SAN --> SNAP[(Snapshot store)]
    SAN --> LLMX[LLM extraction: data block, no tools, strict schema]
```

| Sandbox option | Pros | Cons |
|---|---|---|
| **Remote rendering service** (Olostep, Cloudflare Browser Rendering) | No browsers on our hosts; isolation is the vendor's job | Per-call cost; vendor limits |
| Containers + gVisor | Strong syscall isolation, cheap at scale | We operate it (self-hosted = decision) |
| Firecracker microVMs (via Fly Machines, E2B) | VM-level isolation, fast boot | Vendor cost; more moving parts |
| Plain Docker | Easy | Weak isolation for hostile content. **Not enough on its own** |

**Recommendation:** remote rendering for JS pages, the fetch gateway for everything else, subprocess
limits for parsing. Revisit gVisor/Firecracker only if we bring rendering in-house for cost.

## 17. Cost model and cost-cutting playbook

> **Fact-check every price here before budgeting.** LLM prices below are Anthropic first-party list
> prices as of mid-2026 (Claude Haiku 4.5: $1 in / $5 out per million tokens; Claude Sonnet 5: $2 / $10;
> Batch API: 50% off; prompt-cache reads ≈ 10% of the input price). The app already supports Groq,
> ModelScope, OpenAI and Gemini, and cheaper open models on Groq may win for extraction. Measure real
> token counts from the existing `app.llm.usage` logs instead of trusting these estimates.

### 17.1 LLM cost per application package *(estimate)*

| Step | Model tier | Tokens in / out | Cost |
|---|---|---|---|
| JD parse + classify | Small (Haiku-class) | 4k / 0.8k | ~$0.008, **shared across all users** of that job → ≈ $0 |
| Match analysis | Small | 6k / 1.5k | ~$0.014 |
| Suggestions | Small | 4k / 1k | ~$0.009 |
| Cover letter | Mid (Sonnet-class) | 5k / 0.8k | ~$0.018 |
| Email + subject | Mid | 4k / 0.4k | ~$0.012 |
| Truth check | Small | 3k / 0.3k | ~$0.005 |
| Contact role mapping | Small | 2k / 0.3k | ~$0.004 |
| Two follow-ups | Mid | 2 × (3k / 0.3k) | ~$0.018 |
| **Total** | | | **≈ $0.08 raw → ≈ $0.04–0.05** with prompt caching of the profile block; less again for autopilot packages prepared overnight via Batch |

**Per active user per month** *(40 packages)*: ≈ $1.5–3 in LLM costs, plus ≈ $0.3 for
scoring/analyzers. **Watch out for:** a daily LLM re-rank of 30 feed items costs about $1.8/user/month
on its own. Keep it on demand or weekly, or distill it into the ranker (§16.5).

**Shared costs (amortized across users):** a company dossier costs ≈ $0.03 in synthesis plus Olostep
calls (check your Olostep plan's per-call price). With 14-day TTLs and demand-driven pre-caching, one
dossier serves every user interested in that company.

### 17.2 Infrastructure per month at beta scale *(estimate; check vendor calculators)*

| Item | Estimate |
|---|---|
| Managed Postgres (one cluster, 4 schemas) | $15–60 |
| Managed Redis | $15 |
| `inroad-api` + worker | $12–24 |
| `inroad-engage` worker | $6–12 |
| Batch compute (`sourcing`, `intel`), scale-to-zero | $0–20 |
| Cloudflare Workers (paid plan) | $5 |
| Object storage | $1–5 |
| Olostep | Per plan |
| **Total before Olostep** | **≈ $55–140** |

### 17.3 Cost-cutting playbook (ranked by impact)

| # | Lever | Saves | Owner |
|---|---|---|---|
| 1 | **Research once, serve many**: shared JD parses, embeddings, dossiers, signals | The largest line item: every repeated scrape and LLM call | B, C |
| 2 | **Model routing**: small models extract/classify, mid models write, big models only for evals and hard cases | 3–10× on routed calls | A |
| 3 | **Prompt caching**: stable system prompt + profile block first, volatile content last | Up to 90% of cached input | A |
| 4 | **Batch API** for non-urgent work (overnight autopilot prep, backfills, re-scoring) | 50% | A, C |
| 5 | **Distill LLM labels into small models** (SetFit, logistic regression on embeddings) | Classification → near $0 | C |
| 6 | **Rules before LLM**: ATS JSON fields, JSON-LD, regex for remote/visa | Removes whole calls | B |
| 7 | **Skip unchanged content**: conditional GET + content hash | Parsing and LLM calls on unchanged pages | B |
| 8 | **Adaptive crawl frequency** | Fetches | B |
| 9 | **Source tiers** (exists): ATS first, Olostep only as fallback | Olostep calls | B |
| 10 | **User-side compute** (T1): assisted apply and optional local models on the desktop | Browser hours, some LLM calls | D |
| 11 | **Scale-to-zero batch + shared data plane** (§13.3) | Idle compute, extra databases | All |
| 12 | **BYO keys** (pattern exists for Apollo/Hunter; extend to LLM keys for power users) | Pass-through costs | A |
| 13 | **Budgets per user** (Appendix B) + credits (M6) | Stops runaway spend | A |

## 18. Security, privacy, legal, compliance

> **Not legal advice. Get a lawyer's review before public launch (M6) and before any B2B feature.**
> Laws and platform policies change often. Treat every item below as "fact-check with a professional".

| Area | What applies | What we do |
|---|---|---|
| Privacy (GDPR / UK GDPR, CCPA) | Users' own data (contract/consent); contacts' data (legitimate interest for B2B outreach, transparency duties) | Data map, retention limits, export/delete (§16.10), DPAs with vendors, minimal contact data, no prompt/resume content in logs (existing rule) |
| Commercial email | CAN-SPAM (US), CASL (Canada, stricter consent), PECR (UK) | Honest subject lines, real sender identity, easy opt-out, global suppression list (§16.6). **Check CASL before targeting Canadian contacts** |
| Web scraping | US case law (hiQ v. LinkedIn on the CFAA; Meta v. Bright Data on logged-out scraping), site terms, EU database rights | Public, logged-out data; official APIs first; respect robots.txt and terms; never bypass technical barriers or log in to scrape; LinkedIn only via user-initiated capture of what's on their screen, reviewed by counsel |
| Google API policies | Restricted Gmail scopes need verification + annual CASA assessment. The Workspace API user data policy limits how Gmail data may be used, including restrictions on using it to train AI models | Start verification in M1 (long lead). Never train models on Gmail content. Process replies only to provide the feature |
| LinkedIn | User Agreement prohibits automated access | No automation of LinkedIn accounts; drafts only; extension capture on click, minimal fields |
| AI regulation | EU AI Act: AI used for recruitment/selection is high-risk when used to decide about candidates; NYC Local Law 144 (automated employment decision tools); Colorado AI Act | The candidate-side product is likely outside these, but **B2B candidate ranking for employers would be in scope**. Don't launch it without a compliance plan. Check current effective dates; some were under revision in 2025–2026 |
| Truthfulness | Misrepresentation risk for users and us | Truth guard (§10.6), "AI-assisted, sent by you" stance, no fabricated claims shipped (a zero-tolerance metric) |
| Security baseline | OWASP Top 10, OWASP API Top 10, OWASP LLM Top 10 | Auth rate limiting (known gap), DB roles per service, backups + restore drill, audit logs, dependency scanning, pre-launch DAST (OWASP ZAP), incident runbook |

## 19. Tooling map, step by step

**Recommended** is the default. **Fact-check** flags items whose price, status or policy changes
often.

| Step | Recommended | Pros | Cons | Alternatives | Fact-check |
|---|---|---|---|---|---|
| Resume intake | Existing pdfplumber/python-docx + LLM parse | Built, tested, no file stored | Scanned PDFs fail (no OCR) | Docling, Marker (second parser path is out of scope until evidence) | — |
| Fast onboarding | AI-fill YAML template (Appendix A) | Rich data in 5 min, provenance tagged | Users may paste invented details | Long forms; LinkedIn export parse | — |
| Facts + provenance | Postgres `facts` table + JSONB profile | One DB, citations possible | Migration from current JSONB | Graph DB | — |
| Job fetch | ATS APIs → JSON-LD → Olostep | Cheap and clean first | Workday/custom gaps | Crawlee/Scrapy self-run, data vendors | Board terms of use |
| JS rendering | Olostep (exists) / Cloudflare Browser Rendering | Isolation outside our hosts | Per-call cost | Playwright in gVisor/Firecracker | Pricing |
| HTML → text | trafilatura + extruct | Removes LLM calls | Edge cases | BeautifulSoup rules, LLM | — |
| Dedupe | Canonical URL + content hash + MinHash (datasketch) | Fast, proven | Threshold tuning | Embedding similarity, LLM pair check | — |
| Classification | Rules → SetFit → LLM → human | Cheap at scale | More parts | LLM only | — |
| Embeddings | Small open model on CPU (fastembed / sentence-transformers) or provider API | Cheap, private | Quality varies by task | Provider embedding APIs, Workers AI | Model licenses, MTEB rank |
| Vector search | pgvector (HNSW) | Already decided, one DB | Tuning at scale | Qdrant, LanceDB | DO extension support |
| Graph | Postgres nodes/edges + NetworkX batch | No new infra | Offline algorithms | Neo4j, Memgraph, FalkorDB | — |
| Ranking | Weighted features → LightGBM LambdaMART | Explainable, proven | Needs labels | LLM re-rank, two-tower | — |
| Orchestration | arq + LangGraph (exists) + Postgres state machine | Decided, asyncio-native | Job-level retry only | DBOS, Temporal, Inngest (out until evidence) | — |
| Events | Outbox → Redis Streams | Redis exists | At-least-once semantics to handle | NATS, Kafka/Redpanda (overkill now) | — |
| Writing | `BaseLLMProvider`, mid-tier model | One interface | Provider quality varies | Per-task provider choice | Model prices |
| Truth check | Deterministic checks + small-model judge | Catches most fabrications cheaply | Judge false positives | Big-model judge on samples | — |
| PDF render | RenderCV / Typst | ATS-safe, versionable | Template work | WeasyPrint, react-pdf | — |
| Doc storage | User's Drive (`drive.file`) + local vault | User-owned, $0 | OAuth verification | Our object storage | Scope classification |
| Sending | User's Gmail API (exists) | Their reputation, their name | Restricted scope verification | Microsoft Graph for Outlook, Snov.io | Google policy |
| Reply detection | Gmail push (Pub/Sub) + history polling | Near real time | Needs read scope + CASA | Polling only; user BCC to an inbound address (Cloudflare Email Routing) | Google policy |
| Email verification | Hunter verifier (connected) → one paid verifier | Accurate, no infra | Credits | Reacher (self-host), ZeroBounce, NeverBounce | Pricing |
| Enrichment | Existing waterfall + Snov/Lusha/ContactOut if free-tier API exists | Coverage | Terms on redistribution (D16) | Pattern + verify | Terms |
| Caching | Redis (exists) + Postgres | No new infra | Memory sizing | Cloudflare KV at the edge | — |
| Object storage | R2 (zero egress) or DO Spaces (same vendor) | Cheap | New vendor (R2) | S3 | Pricing |
| Edge | Cloudflare Workers | Scale-to-zero, cheap | New vendor, TS runtime | FastAPI endpoints on core | Pricing |
| Batch compute | Cloud Run Jobs / Fly Machines | Per-second billing | New vendor | DO app workers (always on) | Pricing, DO features |
| Analytics | Postgres rollups → DuckDB; PostHog for product | Cheap, simple | Manual modeling | ClickHouse, BigQuery | — |
| Evals | pytest + promptfoo, gold sets in repo | Tests, not tracing (D17) | Judge calibration | DeepEval, Langfuse (tracing, out until evidence) | — |
| Review console | Small in-app admin page | No new infra | Build effort | Label Studio, Argilla | — |
| Desktop | Tauri 2 | Small, secure defaults | Rust learning curve | Electron | — |
| Extension | Chrome MV3 (+ Firefox later) | Capture where users browse | Store review, permissions | Bookmarklet | Store policies |
| Assisted apply | Playwright deterministic fillers → LLM agent fallback | Reliable on top ATS | Form drift | Skyvern, browser-use, model computer-use tools | Model tool versions |
| Local LLM | Ollama | Easy install | Hardware varies | llama.cpp, LM Studio | — |
| Sandbox | Remote rendering + fetch gateway + subprocess limits | No infra | Vendor cost | gVisor, Firecracker, E2B | — |
| Virus scan | ClamAV sidecar on the parser (optional) | Free | Signature-based only; infra decision | Cloud scanning APIs | Terms for commercial use |
| URL reputation | Google Safe Browsing API, URLhaus | Free tiers | Rate limits | — | Terms for commercial use |
| Billing | Stripe (decided) | Standard | — | Paddle, Lemon Squeezy (merchant of record) | Fees by country |

---

# Part III — Plan

## 20. Team model and rituals

### 20.1 Roles

Map names to roles at kickoff by interest. Every role is one service, one learning track, and a set of
engines.

| Role | Service | Engines | Also on the hook for |
|---|---|---|---|
| **A — Product/Core** | `inroad-api` | Application workspace, writing + truth guard, autopilot, interview module | Product decisions log, beta program, `project-overview.md` upkeep |
| **B — Data/Sourcing** | `inroad-sourcing` | Sourcing, catalog, research, hiring signals, contacts, security fetch gateway | Legal/terms checklist per source |
| **C — Intelligence** | `inroad-intel` | Taxonomy, graph, scoring, recommendations, saturation, analytics, corrections | Eval harness and gold sets for everyone |
| **D — Engagement/Clients** | `inroad-engage`, `inroad-edge`, desktop, extension | Outreach, reminders, tracking, storage engine, desktop, compute | Google verification, service template, CI |

### 20.2 How time is split: phases vs tracks

A **phase** is when something *ships to users*. A **track** is one person's continuous stream of work.
The two don't have to line up. Some phase-4 features must *start* in month 1, or they'll be late no
matter how hard we work later.

Each person's month:

| Share | What | Example |
|---|---|---|
| ~60% | **Ship** work for the current phase | M2: A builds the application workspace |
| ~25% | **Start-now-ship-later** foundations for a later phase (§21.1) | M1: B starts logging crawl snapshots that M4's hiring signals need |
| ~15% | **Learning**: reading (§27), a spike, and the monthly write-up | C reads *Practical Recommender Systems* ch. 1–4 before M3 |

### 20.3 Rituals

| When | What | Time |
|---|---|---|
| Monday | Plan the week: pick work packages, name dependencies, flag blocked long-lead items | 30 min |
| Daily | Async standup in chat: done / next / blocked | 5 min |
| Wednesday | **Learning hour**, rotating presenter: what I learned, what we should change | 60 min |
| Friday | Demo (working software only) + metrics check + 15 min retro | 60 min |
| Month end | Demo day with 2–3 beta users watching, exit-criteria review, next month's scope cut | 2 h |
| Monthly | Each person publishes a 1–2 page **build note** (internal, optionally public). It doubles as the team's own visible work, the same advice we give users | — |

**Cross-pollination:** at least one PR a week reviewed by someone from another service. Pair on one
cross-service work package per month.

**Definition of done** (extends `CLAUDE.md` / `code-standards.md`): tests pass against
`httpx.MockTransport` (no live network), `/openapi.json` and `packages/contracts` updated, events
emitted for analytics, eval suite green for any prompt change, `project-overview.md` updated for any
architectural decision, a demo recorded.

## 21. Month by month

### 21.1 Start now, ship later (long-lead items)

These start in the month listed even though users see the result much later. If any of them slips,
the phase it feeds slips.

| Item | Owner | Starts | Ships in | Why it can't wait |
|---|---|---|---|---|
| Google OAuth verification + CASA security assessment (restricted Gmail scopes, `drive.file`) | D | **M1 wk 1** | M4 (sending to non-test users) | Weeks of review; until approved only test users can connect Gmail |
| Crawl snapshot logging + object storage | B | **M1 wk 3** | M4 (hiring signals) | Velocity, new-department and repost signals need 60–90 days of history |
| Sponsor register ingestion + company matching | B | M1 wk 4 | M4 (eligibility) | Entity resolution takes several iterations |
| Gold sets (fit labels, classification, dedupe pairs) | C | **M1 wk 2** | M2 evals → M6 learning-to-rank | Labels are always the bottleneck |
| Taxonomy lookup tables | C | M1 | M3 graph + feed | Everything keys off canonical skill ids |
| Code-signing certificates (Windows, macOS) | D | M1 wk 2 | M3 desktop v0, M5 v1 | Vendor validation takes weeks |
| Story bank via intake template | A | M1 | M5 interview module | Stories arrive as users onboard |
| Analytics events emitted by every context | All | M2 | M4 analytics, M6 calibration | You can't analyze what you didn't log |
| Classification labeling with LLM + review | C | M2 wk 3 | M3 cascade | SetFit needs reviewed labels first |
| Chrome Web Store listing | D | M2 wk 3 | M3 extension | Store review time |
| Feedback logging (views, saves, dismiss reasons) | C | M3 | M6 learning-to-rank | Needs ≥ 5k interactions |
| Post-interview question capture | A | M3 | M5 interview module | Crowd data accumulates slowly |
| Autopilot policy design | A | M3 wk 3 | M4 batch approve | Needs team review and user testing on paper |
| Community compute research spike | D | M4 | M6 pilot (only if justified) | Decide early whether it's worth building |
| Stripe account + tax setup | A | M4 | M6 billing | Business verification |
| Legal review (privacy, email, scraping) | A + B | M4 | M6 launch | External lead time |

### 21.2 Month 1 — Focus and foundations (Oct 5 – Nov 1)

**Goal:** pick the niche on evidence, close the known architecture gaps, stand up four service
skeletons, and start every long-lead item.

| | Ship this month | Start now for later | Learn |
|---|---|---|---|
| **Team** | T-02 event storming + contracts v1 + decision register sign-off (week 1–2); T-01 25+ interviews → niche decision (week 3) | Beta waitlist (target 50 names) | *The Mom Test*; *Learning DDD* ch. 1–4 |
| **A** | A-01 research + drafting onto arq (overview §4, §6 item 9); A-03 token broker, service JWTs, auth rate limiting | A-02 facts + provenance; A-04 intake template (+ story bank); A-16 writing eval suite | State machines, idempotency, outbox pattern |
| **B** | B-01 `inroad-sourcing` skeleton (move sources/research/people behind an API); B-02 fetch gateway; B-07a Redis cache with split TTLs (§6 item 1); B-06a SmartRecruiters, Workable, Recruitee (§6 item 4) | **B-03 snapshot logging**; sponsor register ingestion | HTTP caching (ETag), robots.txt, JSON-LD `JobPosting`, SSRF |
| **C** | C-01 taxonomy lookups; `inroad-intel` skeleton; pgvector enabled | **C-03 gold sets + eval harness**; C-02 skill extraction + embeddings | Embeddings, IR metrics (nDCG, recall@k), labeling guidelines |
| **D** | D-01 service template + contracts package + CI path filters; D-05a edge Worker spike (tracked link) | **D-02 Google verification + CASA**; code-signing certs; D-04a extension spike | OAuth scopes and verification, Workers, MV3 |

**Exit criteria:** niche chosen with interview evidence (§6 rule) · decision register signed ·
research and drafting no longer inline · 4 services deployed to staging from one template · gold set
v0 (≥ 50 JDs × 10 profiles labeled) · all M1 long-lead items started.
**Demo:** research a domain through the worker with live progress; a URL rejected by the fetch gateway.

### 21.3 Month 2 — The core flow (Nov 2 – Nov 29)

**Goal:** a user adds a job and gets a truthful, sendable package. Closed beta of 15 users from the
niche.

| | Ship this month | Start now for later | Learn |
|---|---|---|---|
| **A** | A-05 application workspace + state machine; A-06 job analysis; A-07 writing studio v2 + truth guard; A-08 tailored resume render; A-04 intake import live | A-11 injection/action guard (baseline) | LLM evals (Hamel Husain's posts), prompt caching |
| **B** | B-04 job URL resolver (ATS → JSON-LD → Olostep); B-05 catalog normalize + dedupe (start) | Snapshot history keeps accumulating | MinHash/LSH, entity resolution basics |
| **C** | C-04 completeness + resume/impact scoring v1; match score for a single job (feeds A-06) | C-05a LLM labeling for classification; analytics events spec | Rubric design, LLM-as-judge calibration |
| **D** | D-03 send v2: attachments, sent record (D8), scheduling, undo hold, per-user caps | D-10a Drive adapter spike; D-04 extension v1 build; Chrome Web Store listing | Gmail API MIME, deliverability basics |

**Exit criteria:** median time from "add job" to "package ready" < 3 min · ≥ 70% of cover letters sent
with light or no edits · **0 fabricated claims** in a 50-package audit · 50 real applications sent by
beta users · `product-identity.md` updated for job-first (D14).
**Demo:** paste a Greenhouse URL → analysis → accept 2 suggestions → package → send with attachments.

### 21.4 Month 3 — Sourcing, graph, feed (Nov 30 – Jan 3, includes holiday buffer Dec 24 – Jan 3)

**Goal:** Inroad finds jobs for you. A ranked daily feed from our own catalog, with reasons.

| | Ship this month | Start now for later | Learn |
|---|---|---|---|
| **A** | A-09 feed UI, preferences (preferred companies, blocklist, weight sliders), alert settings; A-12 company page shows open jobs → prepare application | Autopilot policy design (A-10); post-interview capture prompt | Product analytics, UX for explanations |
| **B** | B-05 catalog finished (versioning, lifecycle); B-06 discovery + adaptive scheduler + board APIs for the niche | Company intel globalization design (B-07) | Crawl scheduling, source health metrics |
| **C** | C-05 classification cascade; C-06 knowledge graph v1; C-07 recommendations v1 + explanations | **Feedback logging for learning-to-rank**; GitHub basic analyzer | *Practical Recommender Systems*; exploration vs exploitation |
| **D** | D-04 extension v1 (capture job, applicant counts, hiring posts on click); D-07 alerts, digests, reminders; D-09 desktop v0 (vault mirror, read-only) | Sequence + reply detection design; Pub/Sub setup | Local-first sync, Tauri |

**Exit criteria** *(targets)*: 20–60k live jobs from 2–3k niche companies · dedupe precision ≥ 98% ·
freshness p50 < 24 h · feed precision@10 ≥ 0.6 on gold users · ≥ 40% of beta applications start from
the feed.
**Demo:** "Here are today's 10 jobs for you and why". Click → package in one step.

### 21.5 Month 4 — Research, signals, outreach engine, batch approve (Jan 4 – Jan 31)

**Goal:** the full loop with human approval: research, signals, contacts, sequences, and
**"approve → it all goes out"**. Beta grows to 50 users.

| | Ship this month | Start now for later | Learn |
|---|---|---|---|
| **A** | A-10 autopilot L0–L2: review queue, batch approve, kill switch, audit log, budgets; A-11 injection guard hardened | Stripe account + tax setup; legal review | Sagas, idempotent side effects |
| **B** | B-07 global company intel + demand-driven pre-caching; B-08 hiring signals v1 + eligibility (sponsor registers); B-09 contacts v2 (verification, role mapping, D16) | Interview question sourcing plan | Signal design, entity resolution in practice |
| **C** | C-08 analytics v1 (data quality + funnel); C-09 saturation v1; C-11 correction loop + review console | Presence analyzer rubrics (website, LinkedIn) | Experiment design, small-sample statistics |
| **D** | D-06 sequences, reply detection, reply classification, stop-on-reply, bounces; D-08 packet pages + tracked links | Community compute spike (D-12a); Drive adapter hardening | Gmail push, deliverability monitoring |

**Exit criteria:** Google verification done (or a written plan if still in review) · reply-rate
baseline measured per source/channel · **0 sends that skipped a policy check** · saturation caps
enforced on 100% of sends · median correction resolution < 72 h · 50 active beta users.
**Demo:** a morning review queue of 8 packages → Approve all → sends go out over the window,
follow-ups scheduled, one reply stops its sequence, the tracker updates itself.

### 21.6 Month 5 — Presence builder, interview module, desktop (Feb 1 – Feb 28)

**Goal:** help users get *better* (visible work, interview prep) and move automation onto their own
machine.

| | Ship this month | Start now for later | Learn |
|---|---|---|---|
| **A** | A-13 interview module: question bank, story bank, prep plan, mock Q&A | Autopilot L3 rules and exception queue | Structured interviewing, spaced repetition |
| **B** | B-10 interview question sourcing (public sources + crowd capture); B-13 sandbox hardening | Scale-up plan (10k companies), lead engine data | Security engineering: sandboxing, file parsing |
| **C** | C-10 presence analyzers: GitHub App (deep), website, LinkedIn suggestions, projects; skill-gap project briefs | Learning-to-rank dataset build; calibration analysis | Learning to rank, SHAP explanations |
| **D** | D-10 Drive storage adapter; D-11 desktop v1: two-way sync, local LLM option, assisted apply for Greenhouse/Lever/Ashby | Community compute pilot design (if spike said yes) | Browser automation, computer-use agents |

**Exit criteria** *(targets)*: ≥ 30% of active users raise their presence score by 10+ points ·
assisted apply succeeds ≥ 80% on the 3 ATS · interview prep used for ≥ 50% of reported interviews ·
desktop runs on Windows and macOS with signed builds.
**Demo:** GitHub audit → 3 fixes with effort estimates → re-score. Interview booked → prep plan
appears. Desktop fills a Lever form and pauses before submit.

### 21.7 Month 6 — Autopilot, learning loop, launch (Mar 1 – Mar 28)

**Goal:** autopilot for users who earned it, rankings that learn from outcomes, billing, public launch.

| | Ship this month | Start now for later (post-M6) | Learn |
|---|---|---|---|
| **A** | A-14 autopilot L3 + weekly plan + overnight batch prep; A-15 billing + credits | Team/organization accounts (bootcamps) | Pricing, activation metrics |
| **B** | B-11 scale-up to 10k+ companies, crawl budgets, source reliability; B-12 lead engine pilot | More regions/sources for the next niche | Cost engineering |
| **C** | C-12 LambdaMART + Thompson sampling + score calibration; C-13 saturation v2 (fair allocation) + abuse detection | Two-sided (employer) research | Fairness in ranking |
| **D** | D-13 launch infra (monitoring, backups + restore drill, status page, abuse ops); D-12 community compute pilot (only if justified) | Outlook/Microsoft Graph sending | Incident response |

**Exit criteria** *(targets)*: public launch · autopilot users' reply rate ≥ manual users' (quality
held) · LTR beats v1 on offline nDCG@10 and in a live test · cost per active user within budget ·
paying users (target set in M4 from beta willingness-to-pay data).
**Demo:** launch day.

## 22. Timeline

Mermaid renders this on GitHub. Highlighted (`active`) bars are **start-now-ship-later** items;
red (`crit`) bars are the critical path of the core loop.

An interactive version with owner filters, highlights and per-bar details is in
[`six-month-plan-gantt.html`](six-month-plan-gantt.html). GitHub shows HTML files as source, so open it
from a local clone or download it. It uses the same dates as the chart below, so update both together.

```mermaid
gantt
    title Inroad 6-month plan, Oct 2026 to Mar 2027
    dateFormat YYYY-MM-DD
    axisFormat %d %b

    section Team
    T-02 Event storming, contracts, decisions      :t2, 2026-10-05, 10d
    T-01 Interviews and niche decision             :t1, 2026-10-05, 21d
    Beta program 15 to 50 users                    :t3, 2026-11-23, 70d
    Holiday buffer                                 :hb, 2026-12-24, 11d
    Launch prep                                    :t4, 2027-03-01, 26d

    section A inroad-api
    A-01 Research and drafting onto arq            :crit, a1, 2026-10-05, 14d
    A-03 Token broker, service JWTs, rate limits   :a3, 2026-10-12, 14d
    A-02 Facts and provenance                      :active, a2, 2026-10-19, 21d
    A-04 AI-fill intake and story bank             :active, a4, 2026-10-19, 28d
    A-16 Writing eval suite, ongoing               :active, a16, 2026-10-26, 153d
    A-05 Application workspace                     :crit, a5, 2026-11-02, 21d
    A-06 Job analysis                              :crit, a6, 2026-11-02, 21d
    A-07 Writing studio v2 and truth guard         :crit, a7, 2026-11-09, 21d
    A-08 Tailored resume render                    :a8, 2026-11-16, 14d
    A-11 Injection and action guard                :a11, 2026-11-16, 14d
    A-09 Feed UI, preferences, alerts              :a9, 2026-12-07, 17d
    A-12 Company-first meets job-first             :a12, 2026-12-14, 10d
    A-10 Autopilot policy design                   :active, a10d, 2026-12-14, 10d
    A-10 Autopilot L0-L2, batch approve            :crit, a10, 2027-01-04, 28d
    A-15 Stripe account and tax setup              :active, a15s, 2027-01-18, 14d
    A-13 Interview module                          :a13, 2027-02-01, 28d
    A-14 Autopilot L3 and weekly plan              :crit, a14, 2027-03-01, 21d
    A-15 Billing and credits                       :a15, 2027-03-01, 21d

    section B inroad-sourcing
    B-01 Service skeleton, move sources            :b1, 2026-10-05, 14d
    B-02 Fetch gateway                             :b2, 2026-10-12, 14d
    B-03 Snapshot logging and storage              :active, b3, 2026-10-19, 7d
    B-03 Snapshot history accumulating             :active, b3h, 2026-10-26, 70d
    B-07a Redis cache, split TTLs                  :b7a, 2026-10-26, 7d
    B-06a SmartRecruiters, Workable, Recruitee     :b6a, 2026-10-26, 10d
    B-08a Sponsor register ingestion               :active, b8a, 2026-10-26, 14d
    B-04 Job URL resolver                          :crit, b4, 2026-11-02, 14d
    B-05 Catalog normalize, dedupe, lifecycle      :b5, 2026-11-16, 28d
    B-06 Discovery, scheduler, board APIs          :b6, 2026-11-30, 24d
    B-07 Global company intel, pre-caching         :b7, 2027-01-04, 21d
    B-08 Hiring signals and eligibility            :crit, b8, 2027-01-04, 28d
    B-09 Contacts v2 and verification              :b9, 2027-01-18, 14d
    B-10 Interview question sourcing               :b10, 2027-02-01, 21d
    B-13 Sandbox hardening                         :b13, 2027-02-15, 10d
    B-11 Scale-up to 10k companies                 :b11, 2027-03-01, 21d
    B-12 Lead engine pilot                         :b12, 2027-03-08, 18d

    section C inroad-intel
    C-01 Taxonomy lookups                          :c1, 2026-10-05, 14d
    C-03 Gold sets and eval harness, ongoing       :active, c3, 2026-10-12, 167d
    C-02 Skill extraction and embeddings           :active, c2, 2026-10-19, 21d
    C-04 Completeness and impact scoring           :crit, c4, 2026-11-02, 21d
    C-05a LLM labeling for classification          :active, c5a, 2026-11-16, 14d
    C-05 Classification cascade                    :c5, 2026-11-30, 21d
    C-06 Knowledge graph v1                        :c6, 2026-11-30, 14d
    C-07 Recommendations v1 and feed               :crit, c7, 2026-12-07, 17d
    C-12a Feedback logging for LTR                 :active, c12a, 2026-12-14, 104d
    C-08 Analytics v1                              :c8, 2027-01-04, 21d
    C-09 Saturation engine v1                      :crit, c9, 2027-01-04, 18d
    C-11 Correction loop and review console        :c11, 2027-01-18, 14d
    C-10 Presence analyzers and skill-gap briefs   :c10, 2027-02-01, 28d
    C-12 Learning to rank, bandits, calibration    :c12, 2027-03-01, 24d
    C-13 Saturation v2 and abuse detection         :c13, 2027-03-08, 18d

    section D engage, edge, clients
    D-01 Service template, contracts, CI           :d1, 2026-10-05, 14d
    D-02 Google verification and CASA              :active, d2, 2026-10-05, 110d
    D-09a Code-signing certificates                :active, d9a, 2026-10-12, 30d
    D-05a Edge Worker spike                        :d5a, 2026-10-19, 7d
    D-04a Extension spike                          :d4a, 2026-10-26, 7d
    D-03 Send v2, attachments, sent record         :crit, d3, 2026-11-02, 21d
    D-10a Drive adapter spike                      :active, d10a, 2026-11-16, 10d
    D-04 Extension v1 and store review             :d4, 2026-11-23, 24d
    D-07 Alerts, digests, reminders                :d7, 2026-12-07, 17d
    D-09 Desktop v0 vault mirror                   :d9, 2026-12-14, 10d
    D-06 Sequences and reply detection             :crit, d6, 2027-01-04, 28d
    D-08 Packet pages and tracked links            :d8, 2027-01-11, 14d
    D-12a Community compute spike                  :active, d12a, 2027-01-25, 7d
    D-10 Drive storage adapter                     :d10, 2027-02-01, 14d
    D-11 Desktop v1 and assisted apply             :d11, 2027-02-01, 28d
    D-13 Launch infra                              :d13, 2027-03-01, 21d
    D-12 Community compute pilot                   :d12, 2027-03-08, 18d

    section Milestones
    Decisions signed                               :milestone, m0, 2026-10-14, 0d
    Niche decided                                  :milestone, m1, 2026-10-26, 0d
    Closed beta starts                             :milestone, m2, 2026-11-23, 0d
    Core flow end to end                           :milestone, m3, 2026-11-27, 0d
    Feed live                                      :milestone, m4, 2026-12-23, 0d
    Approve and send live                          :milestone, m5, 2027-01-29, 0d
    Desktop v1 and interview module                :milestone, m6, 2027-02-26, 0d
    Public launch                                  :milestone, m7, 2027-03-26, 0d
```

**Same plan as a matrix** (for tools that don't render Mermaid):

| | M1 Oct | M2 Nov | M3 Dec | M4 Jan | M5 Feb | M6 Mar |
|---|---|---|---|---|---|---|
| **A** | arq move, token broker · *facts, intake, evals* | Workspace, analysis, writing + truth guard, resume render | Feed UI, prefs, merge flows · *autopilot design* | **Autopilot L0–L2, batch approve** · *Stripe, legal* | Interview module | Autopilot L3, billing |
| **B** | Skeleton, fetch gateway, cache, new ATS · ***snapshots**, sponsors* | Job URL resolver, catalog | Catalog, discovery, scheduler | **Global intel, signals, contacts v2** | Interview sourcing, sandbox | Scale-up, lead pilot |
| **C** | Taxonomy · ***gold sets***, *embeddings* | Scoring v1, match score · *labeling* | Classification, graph, **reco v1** · *feedback logging* | Analytics, saturation v1, corrections | Presence analyzers | LTR, saturation v2 |
| **D** | Template, CI, edge spike · ***Google verification**, certs* | Send v2 · *Drive spike, store listing* | Extension, alerts, desktop v0 | **Sequences, replies**, packet pages · *compute spike* | Drive, desktop v1, assisted apply | Launch infra, compute pilot |

*Italics = start-now-ship-later.* **Bold = critical path.**

## 23. Work package catalog (the pick list)

Size: **S** ≤ 3 days · **M** 1–2 weeks · **L** 3–4 weeks. "Start" is when work begins, "Ships" is
when users see it. Any WP can be expanded into a full project plan with §24.

### A — `inroad-api`

| ID | Work package | BC | Start → Ships | Size | Depends on | You'll learn |
|---|---|---|---|---|---|---|
| A-01 | Move research-by-domain and outreach drafting onto arq (enqueue + poll, `pipeline_steps`) | 03/09 | M1 → M1 | M | — | Job queues, idempotency |
| A-02 | Facts with provenance from `resume_parsed_json` | 02 | M1 → M2 | M | — | Data modeling, migrations |
| A-03 | Token broker, service-to-service JWTs, auth rate limiting | 01 | M1 → M1 | M | D-01 | OAuth token handling, rate limiting |
| A-04 | AI-fill intake: prompt, YAML template, import with diff, story bank | 02/06 | M1 → M2 | M | A-02 | Schema design, validation |
| A-05 | Application workspace: aggregate, state machine, intake endpoint, tracker | 03 | M2 → M2 | L | A-01, B-04 | State machines, event sourcing lite |
| A-06 | Job analysis graph: requirements ↔ evidence, eligibility, red flags | 03 | M2 → M2 | M | A-02, C-02 | LangGraph conditional edges |
| A-07 | Writing studio v2: cover letter, email, claims with fact ids, truth check | 04 | M2 → M2 | L | A-02, A-16 | Grounded generation, LLM judges |
| A-08 | Tailored resume rendering (RenderCV/Typst) | 04 | M2 → M2 | M | A-02 | Document rendering, ATS-safe design |
| A-09 | Feed UI, preferences, weight sliders, alert settings | 13 | M3 → M3 | M | C-07 | Explainable UX |
| A-10 | Autopilot L0–L2: policy, review queue, batch approve, kill switch, audit, budgets | 05 | M3 → M4 | L | D-03, C-09 | Policy engines, sagas |
| A-11 | Prompt-injection and action guard (+ eval canaries) | 23 | M2 → M4 | M | A-07 | LLM security |
| A-12 | Company page shows catalog jobs → prepare application | 03 | M3 → M3 | S | B-05 | — |
| A-13 | Interview module | 06 | M3 → M5 | L | A-04, B-10 | Learning science, rubric feedback |
| A-14 | Autopilot L3, weekly plan, overnight batch prep | 05 | M5 → M6 | M | A-10, C-12 | Batch APIs, exception handling |
| A-15 | Billing and credits (Stripe) | 21 | M4 → M6 | M | — | Payments, metering |
| A-16 | Writing eval suite (gold packages, rubric judges in CI) | 15 | M1 → ongoing | M | C-03 | Evals |

### B — `inroad-sourcing`

| ID | Work package | BC | Start → Ships | Size | Depends on | You'll learn |
|---|---|---|---|---|---|---|
| B-01 | Service skeleton; move `sources/`, research, people, connectors behind an API | 07/09/10 | M1 → M1 | M | D-01 | Service extraction |
| B-02 | Fetch gateway: SSRF guard, limits, politeness, URL reputation | 23 | M1 → M1 | M | B-01 | Network security |
| B-03 | Snapshot logging, object storage, content hashing | 07 | M1 → M4 (signals) | S | B-02 | Storage lifecycle |
| B-04 | Job URL resolver (ATS → JSON-LD → Olostep → LLM) | 08 | M2 → M2 | M | B-02 | Parsing strategies |
| B-05 | Catalog: normalize, dedupe (MinHash), versioning, lifecycle | 08 | M2 → M3 | L | B-04 | Entity resolution, LSH |
| B-06 | Discovery, `ats_boards` registry, adaptive scheduler, new ATS, board APIs | 07 | M1 → M3 | L | B-03 | Crawl scheduling |
| B-07 | Global company intel: shared dossiers, TTLs, pre-caching, Redis cache | 09 | M1 → M4 | L | B-01 | Caching patterns |
| B-08 | Hiring signals v1 + eligibility data (sponsor registers) | 09 | M1 → M4 | L | B-03, B-05 | Signal design |
| B-09 | Contacts v2: role mapping, verification, reachability, D16 split, connector evals | 10 | M4 → M4 | M | B-07 | Enrichment waterfalls |
| B-10 | Interview question sourcing (public + crowd capture) | 06 | M4 → M5 | M | A-13 | Content licensing |
| B-11 | Scale-up: 10k+ companies, crawl budgets, source reliability | 07 | M5 → M6 | M | B-06 | Cost engineering |
| B-12 | Lead engine pilot (B2B) | 22 | M6 → M6 | M | B-08 | Two-sided data products |
| B-13 | Sandbox hardening: parser subprocess limits, optional ClamAV, rendering policy | 23 | M5 → M5 | S | B-02 | Sandboxing |

### C — `inroad-intel`

| ID | Work package | BC | Start → Ships | Size | Depends on | You'll learn |
|---|---|---|---|---|---|---|
| C-01 | Taxonomy lookup tables (ESCO, Lightcast, O*NET, GeoNames, regions) | 11 | M1 → M1 | M | — | Ontologies |
| C-02 | Skill extraction + embeddings (pgvector) for profiles and JDs | 11 | M1 → M2 | M | C-01 | Embeddings, NER |
| C-03 | Gold sets + eval harness (fit, classification, dedupe) | 15 | M1 → ongoing | M | — | Labeling, IR metrics |
| C-04 | Completeness + resume/impact scoring v1 (goods/bads/uglies) | 12 | M2 → M2 | M | A-02 | Rubrics, LLM-as-judge |
| C-05 | Classification cascade (role, seniority, remote scope, eligibility, visa) | 08/11 | M2 → M3 | L | C-03, B-05 | Few-shot learning, distillation |
| C-06 | Knowledge graph v1 (nodes, edges, co-occurrence) | 11 | M3 → M3 | M | C-02 | Graph modeling |
| C-07 | Recommendations v1: filters, candidates, weighted rank, explanations, feed | 13 | M3 → M3 | L | C-05, C-06 | Recsys basics |
| C-08 | Analytics v1: data-quality dashboard + funnel | 15 | M2 → M4 | M | Events from all | Analytics engineering |
| C-09 | Saturation engine v1 (caps, slots, similarity) | 14 | M4 → M4 | M | D-03 | Atomic counters, fairness |
| C-10 | Presence analyzers: GitHub App, website, LinkedIn, projects; skill-gap briefs | 12 | M3 → M5 | L | C-06, B-02 | Static analysis, Lighthouse |
| C-11 | Correction loop + review console + source reliability | 16 | M4 → M4 | M | C-08 | Human-in-the-loop |
| C-12 | LambdaMART, Thompson sampling, calibration | 13 | M3 (logging) → M6 | L | C-07 | Learning to rank |
| C-13 | Saturation v2 (fair allocation) + abuse detection | 14/23 | M6 → M6 | M | C-09 | Constrained matching |

### D — `inroad-engage`, edge, clients

| ID | Work package | BC | Start → Ships | Size | Depends on | You'll learn |
|---|---|---|---|---|---|---|
| D-01 | Service template, `packages/contracts`, CI path filters | — | M1 → M1 | M | T-02 | Platform engineering |
| D-02 | Google OAuth verification + CASA (compose, read, `drive.file`) | 01 | M1 → M4 | S effort, long calendar | — | Platform policies |
| D-03 | Send v2: attachments, sent record, scheduling, undo hold, caps | 17 | M2 → M2 | M | A-03 | MIME, scheduling |
| D-04 | Browser extension v1 (capture, applicant counts, hiring posts) | 20 | M1 → M3 | M | A-05 | MV3, content scripts |
| D-05 | Edge Worker skeleton | 19 | M1 → M4 | S | — | Workers runtime |
| D-06 | Sequences, reply detection, classification, stop rules, bounces | 17 | M3 → M4 | L | D-02, D-03 | Gmail push, Pub/Sub |
| D-07 | Alerts, digests, reminders, notification center | 18 | M3 → M3 | M | C-07 | Notification design |
| D-08 | Packet pages + tracked links + view events | 19 | M4 → M4 | M | D-05 | Edge rendering |
| D-09 | Desktop v0: vault mirror (read-only) + signed builds | 20 | M1 (certs) → M3 | M | D-01 | Tauri, code signing |
| D-10 | Drive storage adapter (`drive.file`) | 20 | M2 → M5 | M | D-02 | Drive API |
| D-11 | Desktop v1: two-way sync, local LLM, assisted apply | 20 | M4 → M5 | L | D-09, D-10 | Playwright, local-first |
| D-12 | Community compute: spike (M4) → pilot (M6, if justified) | 20 | M4 → M6 | S → M | D-11 | Wasm sandboxing |
| D-13 | Launch infra: monitoring, backups + restore drill, status page, abuse ops | — | M6 → M6 | M | — | Operations |

### Team

| ID | Work package | Start → Ships | Size |
|---|---|---|---|
| T-01 | 25+ customer interviews, niche decision | M1 wk 1–3 | M |
| T-02 | Event storming, contracts v1, decision register sign-off | M1 wk 1–2 | S |
| T-03 | Beta program: recruit, onboard, weekly feedback calls | M1 → M6 | ongoing |

## 24. Turning a work package into a full project plan

Copy this template into `docs/plans/<WP-ID>-<slug>.md` when you pick a WP.

```markdown
# <WP-ID> <Title>
Owner: <role/name> · Bounded context: <BC-xx> · Start: <date> · Ships: <date> · Size: <S/M/L>

## 1. Problem and outcome
Who hurts, how we know (interview quotes, metrics), what "done" changes for them.

## 2. Scope
In: …   Out (explicitly): …   Later: …

## 3. User stories and acceptance criteria
- As a <persona>, I <action> so that <outcome>.
  - Given … when … then … (testable)

## 4. Design
- Data model changes (tables, columns, migrations; user_id on every user-data table)
- API (OpenAPI paths) and events (JSON Schema in packages/contracts)
- Sequence / state diagram (Mermaid)
- Prompts (versioned) and eval plan, if any LLM call
- Caching and TTLs; cost estimate per call and per user per month

## 5. Options considered
| Option | Pros | Cons | Cost | Why chosen / rejected |

## 6. Dependencies and risks
Upstream WPs, long-lead items, vendor terms to fact-check, security review needed?

## 7. Milestones
Week-by-week: spike → vertical slice → hardening → demo.

## 8. Metrics
What we'll measure after launch, targets, and where the dashboard lives.

## 9. Learning
Resources from §27 read, spike notes, the build note to publish at the end.

## 10. Definition of done
Tests (MockTransport), contracts, events, evals green, project-overview.md updated, demo recorded.
```

**Worked example (abridged): A-05 Application workspace**

- **Outcome:** a user can turn a job URL into a tracked application in one step. Median add → package
  < 3 min.
- **In:** `applications` table (`user_id`, `job_id` nullable for company-first, `state`,
  `policy_version`), `application_events`, `packages`; `POST /api/applications` (enqueue, return id),
  `GET /api/applications/{id}` (poll), state transitions as service functions, tracker view.
  **Out:** autopilot (A-10), sequences (D-06).
- **Design choices:** the state machine lives in the service layer with an explicit transition table
  (no free-form state writes). Every transition writes an `application_events` row and an outbox
  event. The analysis → draft → truth-check chain is a LangGraph graph because the truth check needs a
  conditional retry edge.
- **Options:** Postgres state machine (chosen: no new infra, fits arq) vs DBOS (Postgres-backed durable
  workflows, revisit if step failures show up in `pipeline_steps`) vs Temporal (out of scope per
  `CLAUDE.md`).
- **Risks:** B-04 slips → fall back to pasted-text intake only. LLM latency → stream stage progress to
  the UI via polling.
- **Milestones:** wk 1 schema + intake + poll; wk 2 analysis wired to C's scorer; wk 3 package + tracker +
  demo.
- **Metrics:** time to package, drop-off per state, error rate per graph node.

## 25. Metrics

**North star:** qualified conversations per active user per week.

| Area | Metric | Target *(set real values from M1–M2 baselines)* |
|---|---|---|
| Activation | Profile quality ≥ 60 within 7 days of signup | 50% |
| Core flow | Median add-job → package ready | < 3 min |
| Quality | Packages sent with light or no edits | ≥ 70% |
| Truth | Fabricated claims shipped | **0** |
| Outcomes | Reply rate (first email) | Beat the user's own pre-Inroad baseline (ask at onboarding) |
| Outcomes | Interview rate per application | Track; improve month over month |
| Feed | Precision@10 on gold users; save rate | ≥ 0.6; rising |
| Data | Coverage, freshness, accuracy, dedupe | §16.8 table |
| Safety | Sends skipping policy; saturation violations; spam complaints | **0**; **0**; < 0.1% |
| Cost | LLM + data cost per active user per month | Within the M4 pricing plan |
| Team | Build notes published; WPs shipped vs planned | 4/month; ≥ 80% |

## 26. Risks

| Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|
| Google verification/CASA delays block sending | Medium | High | Start M1 wk 1; test-user beta meanwhile; BCC-to-inbound fallback for reply tracking | D |
| Scraping/terms dispute | Medium | High | ATS APIs and JSON-LD first, no login-walled scraping, counsel review, source terms checklist | B |
| Fabricated claims in sent emails | Low if guarded | Very high (user trust) | Truth guard, evals in CI, zero-tolerance metric, human review below L3 | A |
| Our OAuth app suspended because of one abuser | Low | Very high | Caps, warm-up, complaint auto-pause, abuse review | C + D |
| 4 services = coordination overhead | Medium | Medium | One template, contracts first, shared data plane; collapse `intel` into `api` if needed (§13.3) | All |
| Niche wrong | Medium | High | M1 interview rule; the architecture is niche-agnostic | A |
| LLM costs grow faster than revenue | Medium | Medium | §17 playbook, budgets, credits | A + C |
| Data quality too low for good recommendations | Medium | High | Gold sets, audits, correction loop, "unclear" over wrong | B + C |
| Saturation caps frustrate users | Medium | Low–Medium | Clear "slots left" UI, fit-based allocation, alternatives suggested | C |
| Desktop support burden (OS variety) | Medium | Medium | Two OSes only, signed builds, auto-update, narrow v1 scope | D |
| Team burnout from parallel tracks | Medium | High | 60/25/15 split, a holiday buffer, cut scope instead of stretching dates | All |
| Key person risk (one owner per service) | Medium | Medium | Weekly cross-service reviews, build notes, pairing | All |

## 27. Learning library

For every topic in this plan: **1 book, 3 blogs, 3 docs, 3 videos**, plus the work packages it
helps you build better. Pick the topic before you start a WP, read the book chapters that match, and
skim the rest.

> **Fact-check before you assign reading.** All 240 entries were checked on 2026-09-24 (web search,
> HTTP status on every URL, YouTube lookups), and wrong speakers, venues, years and dead links were
> corrected. Links still move and videos get re-uploaded. Items marked *(verify)* had no confirmed
> recording or page. Search the title plus the author before assigning them.

### 27.1 Customer discovery and niche validation — *builds T-01, T-03, §6*
- **Book:** *The Mom Test*, Rob Fitzpatrick (2013)
- **Blogs:** [Do Things That Don't Scale](https://paulgraham.com/ds.html), Paul Graham (2013) · [How to Get Startup Ideas](https://paulgraham.com/startupideas.html), Paul Graham (2012) · [How Superhuman Built an Engine to Find Product/Market Fit](https://review.firstround.com/how-superhuman-built-an-engine-to-find-product-market-fit/), Rahul Vohra, First Round Review (2018)
- **Docs:** [YC Startup Library](https://www.ycombinator.com/library) · [Jobs to Be Done](https://www.christenseninstitute.org/theory/jobs-to-be-done/), Christensen Institute · [Value Proposition Canvas](https://www.strategyzer.com/library/the-value-proposition-canvas), Strategyzer
- **Videos:** *How to Talk to Users*, Eric Migicovsky (YC Startup School) · *How to Get and Evaluate Startup Ideas*, Jared Friedman (YC Startup School) · *How to Plan an MVP*, Michael Seibel (YC Startup School)

### 27.2 Domain-driven design, bounded contexts, event storming — *builds T-02, §14*
- **Book:** *Learning Domain-Driven Design*, Vlad Khononov (O'Reilly, 2021)
- **Blogs:** [BoundedContext](https://martinfowler.com/bliki/BoundedContext.html), Martin Fowler · [Introducing Event Storming](https://ziobrando.blogspot.com/2013/11/introducing-event-storming.html), Alberto Brandolini (2013) · [DomainDrivenDesign](https://martinfowler.com/bliki/DomainDrivenDesign.html), Martin Fowler
- **Docs:** [Bounded Context Canvas](https://github.com/ddd-crew/bounded-context-canvas), DDD Crew · [Context Mapping](https://github.com/ddd-crew/context-mapping), DDD Crew · [Using domain analysis to model microservices](https://learn.microsoft.com/en-us/azure/architecture/microservices/model/domain-analysis), Microsoft Azure Architecture Center
- **Videos:** *DDD & Microservices: At Last, Some Boundaries!*, Eric Evans (GOTO 2015) · [*50,000 Orange Stickies Later*](https://www.youtube.com/watch?v=cG-G6tNCGqY), Alberto Brandolini (KanDDDinsky 2017) · *Balancing Coupling in Software Design*, Vlad Khononov (conference talk)

### 27.3 Microservices, contracts, event-driven integration — *builds D-01, A-03, §13*
- **Book:** *Building Microservices*, 2nd ed., Sam Newman (O'Reilly, 2021)
- **Blogs:** [Pattern: Transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html), Chris Richardson · [Pattern: Saga](https://microservices.io/patterns/data/saga.html), Chris Richardson · [MonolithFirst](https://martinfowler.com/bliki/MonolithFirst.html), Martin Fowler (2015)
- **Docs:** [OpenAPI Specification](https://spec.openapis.org/oas/latest.html) · [AsyncAPI docs](https://www.asyncapi.com/docs) · [Redis Streams](https://redis.io/docs/latest/develop/data-types/streams/)
- **Videos:** *Microservices*, Martin Fowler (GOTO 2014) · *Principles of Microservices*, Sam Newman (Devoxx 2015) · [*Managing data consistency in a microservice architecture using Sagas*](https://microservices.io/microservices/general/2018/03/22/microxchg-sagas.html), Chris Richardson (microXchg 2018, video + slides)

### 27.4 LLM application engineering — *builds A-05, A-06, A-07, B-04, C-04*
- **Book:** *AI Engineering*, Chip Huyen (O'Reilly, 2025)
- **Blogs:** [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents), Anthropic (2024) · [Patterns for Building LLM-based Systems & Products](https://eugeneyan.com/writing/llm-patterns/), Eugene Yan (2023) · [LLM Powered Autonomous Agents](https://lilianweng.github.io/posts/2023-06-23-agent/), Lilian Weng (2023)
- **Docs:** [Prompt engineering overview](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/overview), Anthropic · [LangGraph overview](https://docs.langchain.com/oss/python/langgraph/overview) · [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs), OpenAI
- **Videos:** *Intro to Large Language Models*, Andrej Karpathy (2023) · *Deep Dive into LLMs like ChatGPT*, Andrej Karpathy (2025) · *Pydantic is all you need*, Jason Liu (AI Engineer Summit 2023)

### 27.5 LLM evals, truthfulness, guardrails — *builds A-07, A-11, A-16, C-03*
- **Book:** *AI Engineering*, Chip Huyen, evaluation chapters
- **Blogs:** [Your AI Product Needs Evals](https://hamel.dev/blog/posts/evals/), Hamel Husain (2024) · [What We Learned from a Year of Building with LLMs](https://applied-llms.org/), Yan, Bischof, Frye, Husain, Liu, Shankar (2024) · [Evaluating the Effectiveness of LLM-Evaluators](https://eugeneyan.com/writing/llm-evaluators/), Eugene Yan (2024)
- **Docs:** [promptfoo](https://www.promptfoo.dev/docs/intro/) · [Define success criteria and develop tests](https://platform.claude.com/docs/en/test-and-evaluate/develop-tests), Anthropic · [DeepEval](https://deepeval.com/docs/getting-started)
- **Videos:** *Lessons from a Year of Building with LLMs* (AI Engineer World's Fair 2024) · Hamel Husain & Shreya Shankar on AI evals (Lenny's Podcast, 2025) · [*Scaling Up "Vibe Checks" for LLMs*](https://www.youtube.com/watch?v=eGVDKegRdgM), Shreya Shankar (Stanford MLSys #97, 2024)

### 27.6 LLM cost engineering — *builds §17, A-14*
- **Book:** *Cloud FinOps*, 2nd ed., J.R. Storment & Mike Fuller (O'Reilly, 2023)
- **Blogs:** [Prompt caching with Claude](https://claude.com/blog/prompt-caching), Anthropic (2024) · [RouteLLM](https://lmsys.org/blog/2024-07-01-routellm/), LMSYS (2024) · [Welcome to LLMflation](https://a16z.com/llmflation-llm-inference-cost/), a16z (2024)
- **Docs:** [Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching), Anthropic · [Batch processing](https://platform.claude.com/docs/en/build-with-claude/batch-processing), Anthropic · [Batch API](https://developers.openai.com/api/docs/guides/batch), OpenAI
- **Videos:** FinOps X talks (FinOps Foundation channel) · [*Mastering LLM Inference Optimization: From Theory to Cost Effective Deployment*](https://www.youtube.com/watch?v=9tvJ_GYJA-o), Mark Moyou (AI Engineer channel; serving-side cost) · *(verify)* no RouteLLM talk found. Read the paper instead: Ong et al., *RouteLLM* (ICLR 2025, arXiv 2406.18665)

### 27.7 Web crawling and scraping at scale — *builds B-03, B-04, B-05, B-06, B-11*
- **Book:** *Web Scraping with Python*, 3rd ed., Ryan Mitchell (O'Reilly, 2024)
- **Blogs:** [How to crawl a quarter billion webpages in 40 hours](https://web.archive.org/web/20241225104656/https://michaelnielsen.org/ddi/how-to-crawl-a-quarter-billion-webpages-in-40-hours/), Michael Nielsen (2012; archived copy, original is offline) · [Marginalia Search dev log](https://www.marginalia.nu/log/), Viktor Lofgren · [The Web Scraping Playbook](https://scrapeops.io/web-scraping-playbook/), ScrapeOps
- **Docs:** [Crawlee](https://crawlee.dev/) · [Job posting structured data](https://developers.google.com/search/docs/appearance/structured-data/job-posting), Google Search Central · [RFC 9309: Robots Exclusion Protocol](https://www.rfc-editor.org/rfc/rfc9309)
- **Videos:** John Watson Rooney (web scraping channel) · *Scrapy Course – Python Web Scraping for Beginners*, freeCodeCamp (2023) · Extract Summit talks, Zyte

### 27.8 Data quality, dedupe, entity resolution — *builds B-05, B-08, C-08*
- **Book:** *Data Matching*, Peter Christen (Springer, 2012)
- **Blogs:** [An Interactive Introduction to Record Linkage](https://www.robinlinacre.com/intro_to_probabilistic_linkage/), Robin Linacre · [Data Distribution Shifts and Monitoring](https://huyenchip.com/2022/02/07/data-distribution-shifts-and-monitoring.html), Chip Huyen (2022) · *Detecting Near-Duplicates for Web Crawling*, Manku, Jain, Das Sarma (WWW 2007, paper)
- **Docs:** [Splink](https://moj-analytical-services.github.io/splink/) · [datasketch MinHash LSH](https://ekzhu.com/datasketch/lsh.html) · [pandera](https://pandera.readthedocs.io/)
- **Videos:** *Mining of Massive Datasets*, LSH lectures (Leskovec, Rajaraman, Ullman, Stanford) · [*Rapid deduplication and fuzzy matching of large datasets using Splink*](https://www.youtube.com/watch?v=eQtFkI8f02U) (PyData Global 2024) · [*Entity Resolution at Scale*](https://www.youtube.com/watch?v=Vyco67swTSk), Huon Wilson (YOW! 2019)

### 27.9 Information extraction, taxonomies, classification — *builds C-01, C-02, C-05*
- **Book:** *Natural Language Processing with Transformers*, Tunstall, von Werra, Wolf (O'Reilly, 2022)
- **Blogs:** [SetFit: Efficient Few-Shot Learning Without Prompts](https://huggingface.co/blog/setfit), Hugging Face (2022) · [Against LLM maximalism](https://explosion.ai/blog/against-llm-maximalism), Matthew Honnibal (2023) · *GLiNER: Generalist Model for Named Entity Recognition*, Zaratiana et al. (NAACL 2024, paper)
- **Docs:** [ESCO API](https://esco.ec.europa.eu/en/use-esco/use-esco-services-api) · [O*NET Web Services](https://services.onetcenter.org/) · [Lightcast Skills Taxonomy](https://lightcast.io/taxonomies/skills-taxonomy) (formerly Open Skills)
- **Videos:** Stanford CS224N, Christopher Manning · Hugging Face course videos · [*Transformers, the tech behind LLMs*](https://www.youtube.com/watch?v=wjZofJX0v4M), 3Blue1Brown (Deep Learning ch. 5, 2024)

### 27.10 Embeddings and vector search — *builds C-02, C-07*
- **Book:** *Introduction to Information Retrieval*, Manning, Raghavan, Schütze (2008, free online)
- **Blogs:** [Embeddings: What they are and why they matter](https://simonwillison.net/2023/Oct/23/embeddings/), Simon Willison (2023) · [HNSW explained](https://www.pinecone.io/learn/series/faiss/hnsw/), Pinecone · [pgvector posts](https://jkatz05.com/), Jonathan Katz
- **Docs:** [pgvector](https://github.com/pgvector/pgvector) · [Sentence Transformers](https://sbert.net/) · [MTEB leaderboard](https://huggingface.co/spaces/mteb/leaderboard)
- **Videos:** *Embeddings: What they are and why they matter*, Simon Willison (PyBay 2023) · James Briggs (vector search channel) · [*pgvector: Stylish Hierarchical Navigable Small World Indexes*](https://www.youtube.com/watch?v=YU66YlZW6dA), Jonathan Katz (CMU DB seminar, 2023)

### 27.11 Knowledge graphs and graph algorithms — *builds C-06, C-10*
- **Book:** *Graph Algorithms: Practical Examples in Apache Spark and Neo4j*, Mark Needham & Amy Hodler (O'Reilly, 2019)
- **Blogs:** [Building The LinkedIn Knowledge Graph](https://www.linkedin.com/blog/engineering/knowledge/building-the-linkedin-knowledge-graph), LinkedIn Engineering (2016) · *PinSage: A new graph convolutional neural network for web-scale recommender systems*, Pinterest Engineering (2018) · [GraphRAG](https://www.microsoft.com/en-us/research/blog/graphrag-unlocking-llm-discovery-on-narrative-private-data/), Microsoft Research (2024)
- **Docs:** [NetworkX](https://networkx.org/documentation/stable/) · [PostgreSQL WITH (recursive) queries](https://www.postgresql.org/docs/current/queries-with.html) · [Neo4j Graph Data Science](https://neo4j.com/docs/graph-data-science/current/)
- **Videos:** Stanford CS224W *Machine Learning with Graphs*, Jure Leskovec (2021) · [*GraphRAG: The Marriage of Knowledge Graphs and RAG*](https://www.youtube.com/watch?v=knDDGYHnnSI), Emil Eifrem (AI Engineer World's Fair 2024) · [*From Node to Knowledge Graph Embeddings*](https://www.youtube.com/watch?v=Fh-alMQ7h_U), Tomaz Bratanic (NODES 2022)

### 27.12 Recommender systems and learning to rank — *builds C-07, C-12*
- **Book:** *Practical Recommender Systems*, Kim Falk (Manning, 2019)
- **Blogs:** [System Design for Recommendations and Search](https://eugeneyan.com/writing/system-design-for-discovery/), Eugene Yan (2021) · *Netflix Recommendations: Beyond the 5 stars*, Netflix Tech Blog (2012) · [Rules of Machine Learning](https://developers.google.com/machine-learning/guides/rules-of-ml), Martin Zinkevich
- **Docs:** [Recommendation systems course](https://developers.google.com/machine-learning/recommendation), Google · [LightGBM](https://lightgbm.readthedocs.io/) (lambdarank objective) · [Microsoft Recommenders](https://github.com/recommenders-team/recommenders)
- **Videos:** Recommender systems lectures, *Mining Massive Datasets* (Stanford) · [*10 Lessons Learned from Building ML Systems*](https://www.youtube.com/watch?v=WdzWPuazLA8), Xavier Amatriain (MLconf SF 2014) · [*Learning "Learning to Rank"*](https://www.youtube.com/watch?v=VLbKkUwquCQ), Sophie Watson (Big Data Spain 2018)

### 27.13 Two-sided marketplaces, fairness, exposure control — *builds C-09, C-13*
- **Book:** *Who Gets What — and Why*, Alvin E. Roth (2015)
- **Blogs/papers:** *Fairness of Exposure in Rankings*, Singh & Joachims (KDD 2018) · *Calibrated Recommendations*, Harald Steck (RecSys 2018) · *Applying Deep Learning to Airbnb Search*, Airbnb (2018)
- **Docs/papers:** *Reciprocal Recommender Systems: Analysis of state-of-art literature, challenges and opportunities towards social recommendation*, Palomares et al. (Information Fusion, 2021; arXiv 2007.16120) · [*Personalized Job Recommendation System at LinkedIn: Practical Challenges and Lessons Learned*](http://www-cs-students.stanford.edu/~kngk/papers/personalizedJobRecommendationSystemAtLinkedIn-RecSys2017.pdf), Kenthapadi, Le, Venkataraman (RecSys 2017; covers spreading applications across jobs) · [*Building a Large-Scale Machine Learning Pipeline for Job Recommendations*](https://engineering.indeedblog.com/blog/2016/04/building-a-large-scale-machine-learning-pipeline-for-job-recommendations/), Indeed Engineering (2016)
- **Videos:** Alvin Roth, Nobel Prize lecture (2012) · [*The Cold Start Problem*](https://www.youtube.com/watch?v=TSnYO34b3TA), Andrew Chen (Talks at Google, 2021) · [*Fair Recommendations with Biased Data*](https://www.youtube.com/watch?v=qPl6nGc3mec), Thorsten Joachims (UCSB, 2021)

### 27.14 Analytics engineering, metrics, experiments — *builds C-08, C-12, §25*
- **Book:** *Trustworthy Online Controlled Experiments*, Kohavi, Tang, Xu (2020)
- **Blogs:** [How Not To Run an A/B Test](https://www.evanmiller.org/how-not-to-run-an-ab-test.html), Evan Miller (2010) · [What is analytics engineering?](https://www.getdbt.com/blog/what-is-analytics-engineering), dbt Labs · [PostHog blog](https://posthog.com/blog)
- **Docs:** [PostHog](https://posthog.com/docs) · [dbt](https://docs.getdbt.com/) · [DuckDB](https://duckdb.org/docs/)
- **Videos:** [*A/B Testing Pitfalls: Getting Numbers You Can Trust is Hard*](https://www.youtube.com/watch?v=HEGI5QN3fXE), Ronny Kohavi (CXL LIVE 2016) · [*DuckDB – The SQLite for Analytics*](https://www.youtube.com/watch?v=PFUZlNQIndo), Mark Raasveldt (CMU Database Group, 2020) · dbt Coalesce talks

### 27.15 Human-in-the-loop, labeling, active learning — *builds C-03, C-11*
- **Book:** *Human-in-the-Loop Machine Learning*, Robert (Munro) Monarch (Manning, 2021)
- **Blogs:** *Snorkel and The Dawn of Weakly Supervised Machine Learning*, Stanford Hazy Research (2017) · [A Field Guide to Rapidly Improving AI Products](https://hamel.dev/blog/posts/field-guide/), Hamel Husain (2025) · *Who Validates the Validators?*, Shankar et al. (2024, paper)
- **Docs:** [Label Studio](https://labelstud.io/guide/) · [Argilla](https://docs.argilla.io/) · [modAL](https://modal-python.readthedocs.io/)
- **Videos:** *A Chat with Andrew on MLOps: From Model-centric to Data-centric AI*, Andrew Ng (2021) · [*Software 2.0 & Snorkel*](https://www.youtube.com/watch?v=TWv5yb_0OEw), Chris Ré (O'Reilly AI NY 2019) · Robert Monarch interview series (Federica Bressan channel; no standalone talk found)

### 27.16 Email deliverability and outreach sequencing — *builds D-03, D-06, §16.7*
- **Book:** *Email Marketing Rules*, 4th ed., Chad White (2023, two volumes)
- **Blogs:** [New Gmail protections for a safer, less spammy inbox](https://blog.google/products-and-platforms/products/gmail/gmail-security-authentication-spam-protection/), Google (2023) · [Word to the Wise blog](https://wordtothewise.com/blog/), Laura Atkins · [Deliverability guides](https://postmarkapp.com/guides/deliverability), Postmark
- **Docs:** [Email sender guidelines](https://support.google.com/a/answer/81126), Google · [Sender Best Practices](https://senders.yahooinc.com/best-practices/), Yahoo · [Gmail API guides](https://developers.google.com/workspace/gmail/api/guides)
- **Videos:** [*M3AAWG Presents Email Fundamentals: Authentication*](https://www.youtube.com/watch?v=p39wsAXm-Pk) (SPF, DKIM, DMARC) · M3AAWG training videos (channel) · *(verify)* no good video on Gmail push notifications. Use the [official push guide](https://developers.google.com/workspace/gmail/api/guides/push)

### 27.17 OAuth, Google API verification, API security — *builds A-03, D-02, D-10*
- **Book:** *OAuth 2 in Action*, Justin Richer & Antonio Sanso (Manning, 2017)
- **Blogs:** [OAuth 2.0 Simplified](https://www.oauth.com/), Aaron Parecki · [What Are Refresh Tokens and How to Use Them Securely](https://auth0.com/blog/refresh-tokens-what-are-they-and-when-to-use-them/), Auth0 · [How We Passed Google CASA Tier 2 in a Weekend](https://meetorbis.com/blog/how-we-passed-google-casa-tier-2-with-claude), Orbis (a small company's experience; pair it with Google's official restricted-scope verification docs)
- **Docs:** [Using OAuth 2.0 to Access Google APIs](https://developers.google.com/identity/protocols/oauth2) · [CASA](https://appdefensealliance.dev/casa), App Defense Alliance · [OWASP API Security Top 10](https://owasp.org/API-Security/)
- **Videos:** *OAuth 2.0 and OpenID Connect (in plain English)*, Nate Barbettini (Okta, 2018) · [*Everything You Ever Wanted to Know About OAuth and OIDC*](https://www.youtube.com/watch?v=8aCyojTIW6U), Aaron Parecki (OktaDev, Oktane21) · *(verify)* no official video on restricted-scope verification. Read Google Cloud's help pages on it

### 27.18 Caching, TTLs, lookup tables — *builds B-07, §15.4*
- **Book:** *Designing Data-Intensive Applications*, 2nd ed., Martin Kleppmann & Chris Riccomini (O'Reilly, 2026)
- **Blogs:** [Caching challenges and strategies](https://aws.amazon.com/builders-library/caching-challenges-and-strategies/), Amazon Builders' Library · *Scaling Memcache at Facebook*, Nishtala et al. (NSDI 2013, paper) · [Sometimes I cache: implementing lock-free probabilistic caching](https://blog.cloudflare.com/sometimes-i-cache/), Cloudflare (2024)
- **Docs:** [HTTP caching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching), MDN · [RFC 9111: HTTP Caching](https://www.rfc-editor.org/rfc/rfc9111) · [Redis client-side caching](https://redis.io/docs/latest/develop/reference/client-side-caching/)
- **Videos:** *Scaling Memcache at Facebook* (NSDI 2013 talk, USENIX) · [*Cache Systems Every Developer Should Know*](https://www.youtube.com/watch?v=dGAgxozNWFE), ByteByteGo · *(verify)* a RedisConf talk on caching patterns

### 27.19 Security: sandboxing, SSRF, prompt injection — *builds B-02, B-13, A-11, §16.13*
- **Book:** *Security Engineering*, 3rd ed., Ross Anderson (2020)
- **Blogs:** [Prompt injection series](https://simonwillison.net/series/prompt-injection/), Simon Willison · [The lethal trifecta for AI agents](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/), Simon Willison (2025) · *Defeating Prompt Injections by Design* (CaMeL), Google DeepMind et al. (2025, paper)
- **Docs:** [OWASP SSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html) · [OWASP Top 10 for LLM Applications](https://genai.owasp.org/) · [gVisor](https://gvisor.dev/docs/)
- **Videos:** [*Prompt injection explained*](https://simonwillison.net/2023/May/2/prompt-injection-explained/), Simon Willison (2023, video + transcript) · [*Agentic ProbLLMs: Exploiting AI Computer-Use and Coding Agents*](https://www.youtube.com/watch?v=TWhKGqYQT9g), Johann Rehberger (39C3) · [*Learning SSRF Basics Using PortSwigger's Web Security Academy*](https://www.youtube.com/watch?v=324cZic6asE), NahamSec

### 27.20 Local-first desktop apps and sync — *builds D-09, D-10, D-11*
- **Book:** *The Rust Programming Language*, Klabnik & Nichols (free online)
- **Blogs:** [Local-first software](https://www.inkandswitch.com/local-first/), Ink & Switch (2019) · [How Figma's multiplayer technology works](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/), Evan Wallace (2019) · [Scaling the Linear Sync Engine](https://linear.app/now/scaling-the-linear-sync-engine), Tuomas Artman (2023)
- **Docs:** [Tauri 2](https://v2.tauri.app/) · [Drive API scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) · [SQLite](https://sqlite.org/docs.html)
- **Videos:** *CRDTs: The Hard Parts*, Martin Kleppmann (2020) · [*Building a synchronous experience with asynchronous data: Linear's sync engine*](https://www.youtube.com/watch?v=bnOpm3a1fRE), Tuomas Artman (Local-First Conf) · Local-First Conf talks (2024)

### 27.21 Browser automation and computer-use agents — *builds D-11*
- **Book:** *AI Engineering*, Chip Huyen, agents chapter
- **Blogs:** [Introducing computer use](https://www.anthropic.com/news/3-5-models-and-computer-use), Anthropic (2024) · [Computer-Using Agent](https://openai.com/index/computer-using-agent/), OpenAI (2025) · READMEs of [browser-use](https://github.com/browser-use/browser-use) and [Skyvern](https://github.com/Skyvern-AI/skyvern)
- **Docs:** [Playwright](https://playwright.dev/) · [Computer use tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool), Anthropic · [Chrome Extensions (MV3)](https://developer.chrome.com/docs/extensions)
- **Videos:** Playwright official channel · Anthropic computer use demos ([1](https://www.youtube.com/watch?v=vH2f7cjXjKI), [2](https://youtu.be/jqx18KgIzAE)) · *(verify)* only third-party browser-use / Skyvern demos exist; pick a recent one

### 27.22 Distributed and volunteer compute — *builds D-12, §16.11*
- **Book:** *Distributed Systems*, 4th ed., Maarten van Steen & Andrew S. Tanenbaum (free PDF)
- **Blogs/papers:** *BOINC: A Platform for Volunteer Computing*, David P. Anderson (J. Grid Computing, 2020) · [Announcing the Bytecode Alliance](https://hacks.mozilla.org/2019/11/announcing-the-bytecode-alliance/), Mozilla Hacks (2019) · [Folding@home](https://foldingathome.org/)
- **Docs:** [BOINC](https://boinc.berkeley.edu/) · [Wasmtime](https://docs.wasmtime.dev/) · [Transformers.js](https://huggingface.co/docs/transformers.js)
- **Videos:** MIT 6.824 *Distributed Systems*, Robert Morris · *Distributed Systems* lecture series, Martin Kleppmann (Cambridge, 2020) · *WebAssembly nanoprocesses*, Lin Clark (2019)

### 27.23 Edge and serverless (Cloudflare) — *builds D-05, D-08*
- **Book:** *Fundamentals of Software Architecture*, Mark Richards & Neal Ford (O'Reilly, 2020)
- **Blogs:** [Cloud Computing without Containers](https://blog.cloudflare.com/cloud-computing-without-containers/), Zack Bloom (2018) · *Announcing Cloudflare R2 Storage*, Cloudflare (2021) · [Workers Durable Objects Beta: A New Approach to Stateful Serverless](https://blog.cloudflare.com/introducing-workers-durable-objects/), Kenton Varda (2020)
- **Docs:** [Workers](https://developers.cloudflare.com/workers/) · [R2](https://developers.cloudflare.com/r2/) · [Durable Objects](https://developers.cloudflare.com/durable-objects/)
- **Videos:** *Fine-grained Sandboxing with V8 Isolates*, Kenton Varda (QCon London 2019) · Cloudflare Developer Week sessions · [*Learn Cloudflare Workers 101 – Full Course for Beginners*](https://www.youtube.com/watch?v=H7Qe96fqg1M), Cloudflare Developers (2024)

### 27.24 Hiring domain: resumes, recruiting, interviews — *builds A-04, A-13, C-04, Appendix D*
- **Book:** *Who: The A Method for Hiring*, Geoff Smart & Randy Street (2008)
- **Blogs:** *My Personal Formula for a Winning Resume* (the XYZ formula), Laszlo Bock (LinkedIn, 2014) · [interviewing.io blog](https://interviewing.io/blog) · [Use structured interviewing](https://rework.withgoogle.com/intl/en/guides/hiring-use-structured-interviewing), Google re:Work
- **Docs:** [JSON Resume schema](https://jsonresume.org/schema) · [Greenhouse Job Board API](https://docs.greenhouse.io/job-board.html) · [Ashby API](https://developers.ashbyhq.com/)
- **Videos:** interviewing.io mock interviews (channel) · [*Cracking the Coding Interview with Author Gayle Laakmann McDowell*](https://www.youtube.com/watch?v=aClxtDcdpsQ) (Dice, 2012) · [*How recruiters actually review your resume*](https://www.youtube.com/watch?v=ea45OfTx3w0), Microsoft Learn

---

## Appendix A. AI-fill intake prompt and template

Users paste this into ChatGPT, Claude, or any assistant that already knows them, attach their resume,
and upload the YAML it returns. Inroad validates it against a Pydantic model, shows a diff against
the current profile, and saves only what the user confirms (the existing single write path).

**Prompt**

```text
You are helping me build a truthful professional profile for a job-search tool.

Use ONLY what you already know about me from our past conversations and the resume I attached.
Rules:
- Never invent anything. If you don't know a field, write null.
- If a number is your estimate and not something I told you, add `estimated: true` next to it.
- Keep my own wording for achievements where you can.
- For each experience bullet, keep the action, the outcome and the metric in separate fields.
- Do not upgrade titles, dates, team sizes or tools.
- After the YAML, list up to 10 short questions about the most important missing fields.

Output one YAML document that follows the template exactly, then the questions. Nothing else.
```

**Template**

```yaml
schema_version: 1
identity:
  full_name: null
  headline: null            # one line, your words
  location: { city: null, country: null, timezone: null }
  work_authorization: [ { country: null, status: null } ]   # citizen, permanent resident, visa type, needs sponsorship
links: { linkedin: null, github: null, website: null, blog: null, x: null, other: [] }

targets:
  roles: []                 # e.g. "Backend Engineer", "ML Engineer"
  seniority: null           # junior | mid | senior | staff | principal | lead | manager
  locations: []             # countries/cities you'd work in
  remote: null              # onsite | hybrid | remote_country | remote_region | remote_worldwide | any
  relocation: { open: null, countries: [] }
  visa_sponsorship_needed: null
  salary_floor: { amount: null, currency: null, period: year }
  industries: []
  company_types: []         # startup, scale-up, enterprise, agency, non-profit…
  company_stage: []         # pre-seed … public
  preferred_companies: []
  blocklist_companies: []

background:
  summary: null             # 3–5 sentences, factual
  interests: []             # specific: "developer tooling for data teams", not "technology"
  goals:
    one_year: null
    three_years: null
  constraints: []           # notice period, caregiving hours, timezone limits…

experience:
  - company: null
    company_url: null
    title: null
    start: null             # "Mar 2021"
    end: null               # "present"
    location: null
    team_size: null
    scope: null             # what you owned
    stack: []
    bullets:
      - action: null        # what you did
        outcome: null       # what changed
        metric: null        # number + unit, or null
        estimated: false
        evidence: null      # link, PR, doc, or null

projects:
  - name: null
    problem: null
    role: null              # solo | lead | contributor
    stack: []
    repo_url: null
    live_url: null
    status: null            # live | archived | in_progress
    users_or_usage: null
    outcomes: []
    built_for_company: null # null means personal project

skills:
  - name: null
    level: null             # familiar | working | strong | expert
    years: null
    last_used: null
    evidence: []            # which experience/project shows it

education: [ { institution: null, degree: null, field: null, start: null, end: null } ]
certifications: [ { name: null, issuer: null, year: null, url: null } ]
writing_and_talks: [ { title: null, url: null, year: null } ]
open_source: [ { project: null, contribution: null, url: null } ]
awards: [ { name: null, year: null } ]
languages: [ { language: null, level: null } ]

stories:                    # for interview prep (STAR)
  - title: null
    situation: null
    task: null
    action: null
    result: null
    competencies: []        # ownership, conflict, ambiguity, scale, mentoring, failure…
```

## Appendix B. Autopilot policy reference

| Gate | L0 | L1 | L2 | L3 default |
|---|---|---|---|---|
| `discover_jobs` | review | auto | auto | auto |
| `prepare_package` | review | auto | auto | auto |
| `find_contacts` (spends credits) | review | review | auto (budget) | auto (budget) |
| `send_first_email` | review | review | batch approve | `auto_if` |
| `send_follow_up` | review | review | batch approve | `auto_if` |
| `submit_application` (desktop) | review | review | batch approve | `auto_if`, pause before submit unless disabled |
| `reply_to_recruiter` | review | review | review | review (always human) |

| `auto_if` condition | Meaning |
|---|---|
| `min_match_score` | Ranker score threshold |
| `truth_check: pass` | Zero unsupported claims |
| `contact_email: verified` | Verified, not catch-all, not guessed |
| `saturation_slot: granted` | Slot reserved (§16.6) |
| `company_not_in` | Blocklist and recently contacted companies |
| `max_similarity_to_recent_sends` | Near-duplicate guard |
| `eligibility: eligible` | No "unclear" eligibility on autopilot |
| `new_facts: none` | Draft adds no fact the user hasn't confirmed |

**Always on, at every level:** kill switch, daily limits, send window, undo hold, budgets, global
suppression list, audit log (`who/what/when/policy_version/inputs_hash`), auto-pause on bounce or
complaint spikes.

## Appendix C. Event catalog

| Event | Producer | Main consumers | Key fields |
|---|---|---|---|
| `FactsChanged` | api (BC-02) | intel (graph, scores) | user_id, fact_ids, source |
| `JobCaptured` | api / extension | sourcing (resolve), api (application) | user_id, url or text, captured_signals |
| `SnapshotCaptured` | sourcing | sourcing (parse), analytics | source, url, content_hash, fetched_at |
| `JobNormalized` / `JobChanged` / `JobClosed` | sourcing | intel (index, rank), api (applications) | job_id, version, fields hash |
| `CompanyResearched` | sourcing | api, intel | company_id, dossier_version, partial |
| `SignalDetected` | sourcing | intel (rank), engage (alerts) | company_id, type, strength, evidence |
| `ProfileScored` | intel | api (warnings), engage (nudges) | user_id, scores, top_fixes |
| `MatchesComputed` / `FeedPublished` | intel | api (feed), engage (alerts) | user_id, job_ids, explanations |
| `ApplicationCreated` / `PackageReady` | api | intel (analytics), engage | application_id, user_id, job_id |
| `ApplicationApproved` | api (BC-05) | engage (send), intel (slot) | application_id, policy_version, approved_by (user or policy) |
| `SlotGranted` / `SlotDenied` | intel | engage, api | job_id or contact_id, user_id, expires_at |
| `MessageScheduled` / `MessageSent` | engage | api (stage), intel (analytics, saturation) | message_id, thread_id, application_id, sequence_index |
| `ReplyReceived` | engage | api (stage), intel (analytics) | thread_id, class (positive, negative, ooo, referral, unsubscribe) |
| `Bounced` | engage | sourcing (contact validity), intel (reliability) | contact_id, reason |
| `LinkClicked` / `PacketViewed` | edge | intel (analytics) | link_id, application_id, ts (no personal data about the viewer) |
| `CorrectionSubmitted` / `CorrectionResolved` | api / intel | sourcing, intel | entity, field, old, new, resolver |
| `InterviewScheduled` | api | api (prep plan), engage (reminders) | application_id, date |
| `OutcomeRecorded` | api | intel (LTR, calibration) | application_id, outcome |

## Appendix D. Scoring rubrics

All weights are starting values. C recalibrates them against outcomes in M6.

**Completeness (0–100)**

| Item | Points |
|---|---|
| Resume | 25 |
| Projects (≥ 2 with a link) | 20 |
| GitHub | 15 |
| LinkedIn (export uploaded) | 15 |
| Background summary | 8 |
| Interests + goals | 7 |
| Optional: website, writing, certifications, open source | up to 10 |

**Bullet impact score (0–10)** → good ≥ 7, bad 4–6, ugly ≤ 3

| Check | Points |
|---|---|
| States an outcome, not just an activity | 3 |
| Has a metric (number + unit) | 2 |
| Shows scale or scope (users, money, data volume, team) | 1 |
| Ownership verb ("built", "led", "designed", not "helped with", "was responsible for") | 1 |
| Names specific technology | 1 |
| Concise (≤ 2 lines) | 1 |
| Relevant to target role family | 1 |

An automatic "ugly" for: no verb, buzzword strings, contradictions with dates or titles elsewhere.

**Resume (0–100):** parseability 15 · structure 10 · average bullet impact 30 · relevance to targets
20 · consistency 10 · length and density 5 · language quality 10.

**Project (0–100):** live and reachable 20 · explanation (problem, solution, stack, impact) 25 ·
technical depth 20 · demo/screenshots 10 · originality (not a tutorial clone) 10 · evidence of use 10 ·
maintenance 5.

**GitHub (0–100):** pinned repo quality 20 · README quality 20 · tests/CI 15 · profile README 10 ·
authentic commit history 10 · language alignment with targets 10 · hygiene (licence, no secrets) 10 ·
recent activity 5.

**Website (0–100):** first-screen clarity (who, what, proof, contact) 25 · performance 15 ·
accessibility 15 · project showcase 15 · mobile 10 · specific, non-generic writing 10 · SEO/meta 5 ·
no broken links 5.

**LinkedIn (0–100):** consistency with resume 25 · experience descriptions 20 · About 20 · headline 15 ·
skills alignment 10 · featured/links 10.

## Appendix E. Glossary

| Term | Meaning |
|---|---|
| ATS | Applicant tracking system (Greenhouse, Lever, Ashby…). Many publish job boards as public JSON |
| JSON-LD `JobPosting` | Structured job data embedded in career pages for search engines |
| EOR | Employer of record (Deel, Remote.com, Oyster): a strong signal a company hires across borders |
| CASA | Cloud Application Security Assessment, required by Google for apps using restricted scopes |
| `drive.file` | Google Drive scope limited to files the app created or the user opened with it |
| SSRF | Server-side request forgery: tricking our server into fetching internal addresses |
| Prompt injection | Text in untrusted content that tries to steer an LLM's behavior |
| Outbox pattern | Writing an event in the same DB transaction as the state change, then publishing it |
| Saga | A multi-step process across services with compensating steps on failure |
| Bounded context | A part of the domain with its own model and language (DDD) |
| MinHash / LSH | Techniques to find near-duplicate documents quickly |
| SetFit | Few-shot text classification with sentence embeddings |
| LTR / LambdaMART | Learning to rank; a gradient-boosted ranking algorithm (LightGBM implements it) |
| nDCG@k | A ranking quality metric that rewards relevant items near the top |
| Thompson sampling | A bandit method that balances trying new options against using known good ones |
| k-anonymity | Only showing aggregates when at least k people are in the group |
| Truth guard | Our check that every generated claim maps to a user-confirmed fact |
| Slot | One of the limited Inroad-assisted applications allowed per job (saturation engine) |
