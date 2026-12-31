# Glossary

Terms used in the IntroLee codebase and interface. Each entry names where the term lives so it can be checked. Terms are grouped by area.

## Goals and journeys

| Term | Meaning |
| --- | --- |
| **Goal** | One pipeline a user is running, such as a job search. Companies, people and drafts belong to a goal. Has a journey, title, intent, status (`active`, `paused`, `done`) and a priority. Model: `introlee-api/app/models/goal.py`. |
| **Journey** | The kind of a goal: `job_seeker`, `founder`, `explore` or `meet_people`. A journey is a package plus one line in the registry. Code: `introlee-api/app/journeys/`. |
| **Journey spec** | The declaration of a journey: its intent model, run kinds and the background job for each. `journeys/spec.py`. |
| **Intent** | The structured answers a journey needs, stored on the goal. For a job seeker: target roles, skills, work preference, location. For a founder: the product and customer types. |
| **Run kind** | A type of background work a goal can start, such as `company_match` or `outreach_draft`. |
| **Job seeker** | The journey for a person looking for a role. |
| **Founder** | The journey for finding customers for a product. |
| **Meet people** | The journey for finding people to talk to and drafting a first message. |
| **Explore** | The journey for learning about an industry. It reads shared industry pages that sourcing builds daily, and has no run kind of its own. See [Industry Explore](../architecture/industry-explore.md). |
| **Onboarding draft** | Saved progress of the onboarding flow, so a person can leave and resume. |

## Profile

| Term | Meaning |
| --- | --- |
| **Profile** | One per user. Contact details, links, work history, education, projects, skills, summary and search preferences. Model: `models/profile.py`. |
| **Work preference** | Remote, hybrid, onsite or relocation. Used to decide which places matter. |
| **Excluded places** | Countries or places the person never wants results from. |
| **Career arc** | The code name for the **career document**: a structured record of roles, stories, strengths and recognition, built from an upload and edited by hand. Route: `/api/career-arc`. |
| **Readiness** | A check of how complete a profile is for matching, with the answers that would help most. |

## Research and evidence

| Term | Meaning |
| --- | --- |
| **Sourcing** | The service (`introlee-sourcing`) that reads public sources. It never holds user data. |
| **Research run** | One background job that researches a company by domain. Progress is logged per source. |
| **Dossier** | The saved research on one company. The sourcing service produces a versioned dossier (currently v2), and the API maps and saves it per user. |
| **Sourced fact** | One claim in a dossier: a type, a value, the provider and model that produced it, and its evidence. |
| **Evidence** | A verbatim excerpt of a fetched page together with the page URL that supports a fact. |
| **Source document** | A page the research fetched, with its URL, page type and how it was acquired (crawler or hosted reader). |
| **Signal** | A dated public event about a company: a hiring post, a funding round, a launch. Produced by sourcing and read by the opportunity feed. |
| **Discovery** | Finding candidate companies from a minimized request, before ranking. |
| **Apply URL state** | How far a posting's apply link has been shown to work: `verified`, `board`, `fallback` or `unverified`. |
| **Data quality** | The panel on a company page that says what is thin, missing or in conflict. |

## Matching

| Term | Meaning |
| --- | --- |
| **Match** | A company, and usually one of its open roles, judged to fit a profile. |
| **Match run** | One background job that discovers, ranks and researches matches for a goal. Runs are saved and can be reopened. |
| **Fit score / match score** | A 0 to 100 number from fixed rules over role, skills, level and posting age. No model call. Shown with its parts. |
| **Fit reasons** | The plain-language reasons a match is shown. |
| **Rating** | A thumbs up (`up`, "Good fit") or down (`down`, "Not for me") on a company or one role. Model: `models/match_rating.py`. |
| **Learning** | The patterns derived from a person's ratings and applied to later ranking, with consent. Can be reset. |
| **Opportunity** | A current public event that makes a company worth contacting now. |
| **Opportunity feed** | The opt-in flow that scores public signals against profile snapshots and turns the best into notifications. Service: `introlee-intelligence`. |
| **Profile snapshot** | The minimal copy of a profile sent to `introlee-intelligence` for opted-in users. |
| **Notification** | An in-app alert from the feed. Kind `hiring_fit` (a post that fits) or `followed_company` (news from a saved company). |
| **Discover chips** | Search suggestions written from the profile. |

## People and pipeline

| Term | Meaning |
| --- | --- |
| **Company (saved)** | A researched company saved to a goal, with a stage, notes and a primary contact. |
| **Company stage** | `researched`, `contacted`, `responded`, `interviewing`, `closed`, `rejected`. |
| **Person / contact** | Someone found at a company or for a goal. Has a role category (`founder`, `co_founder`, `executive`, `hr`, `recruiter`, `employee`, `other`). |
| **Person stage** | `found`, `contacted`, `replied`, `closed`. |
| **Outcome** | What happened to a contact attempt: `bounced`, `wrong_person` or `no_reply`. |
| **Contact rank / reason** | The "who to contact" order at a company, with why. |
| **Email status** | How far an address can be trusted: `published`, `verified`, `accept_all`, `unverified`, `guessed`, `unknown`, `bounced`. |
| **Enrichment** | Looking up or checking a contact's email using the person's own Apollo, Hunter or Prospeo connection. |
| **Today** | The daily list of items needing attention. Item kinds: `reply`, `interview`, `follow_up`, `reach_out`. |

## Outreach

| Term | Meaning |
| --- | --- |
| **Draft** | One message for one person on one channel (`email` or `linkedin`) at one sequence position. Redrafting replaces it. Model: `models/outreach_draft.py`. |
| **Sequence index** | Position in a sequence: 0 is the first message, 1 and up are follow-ups. |
| **Evidence pack** | Facts about the recipient and company used to write a draft, each with a source and strength. Status `ready`, `thin` or `needs_context`. Package: `outreach_evidence`. |
| **Strength** | How specific a fact is: 1 generic, 2 pointer, 3 specific. |
| **Angle** | The one fact a message is built around, chosen in code. |
| **Purpose** | What a journey's first message is for, and what the one small ask looks like. |
| **Checker** | The rule set that rejects unsafe or invented drafts. Package: `outreach_writer`. |
| **Review queue** | All drafts waiting for the person for the current goal. |
| **Governor** | The rules that decide whether and when a follow-up is drafted. Package: `outreach_governor`. |
| **Mailbox state** | `healthy`, `strained` or `paused`, based on recent bounces. |
| **Sending mode** | `manual` or `automatic`. |
| **Cadence** | Follow-up length: `light`, `standard` or `aggressive`. |
| **Routine** | The optional daily drafting job per user. |
| **Do-not-contact** | An email address or domain the person never wants to write to. Model: `models/do_not_contact.py`. |
| **Send guard** | The checks run before any send: do-not-contact, bounced address, daily cap, sender domain, and no double send. |
| **Sender domain check** | A check of the sending address's domain set-up. Route: `/api/outreach/domain-check`. |

## Connections and models

| Term | Meaning |
| --- | --- |
| **Connection** | A person's link to a third-party provider, stored encrypted. Status `connected` or `invalid`. Model: `models/connection.py`. |
| **LLM assignment** | A person's choice of provider and model for one purpose. Model: `models/llm_assignment.py`. |
| **Purpose** (LLM) | A feature that can be redirected to the person's key: `outreach_draft`, `agent_concierge`, `agent_planner`, `agent_writer`, `agent_reader`. |
| **Platform key** | The default model key run by the deployment. |
| **BYOK** | Bring your own key: using a personal provider key instead of the platform key. |

## Agents

| Term | Meaning |
| --- | --- |
| **Agent service** | `introlee-agents`: the system behind Ask IntroLee, Projects, the resume tailor and the daily review. |
| **Ask IntroLee** | The chat panel. Its tool list is fixed, and changes wait for approval. |
| **Concierge** | The agent behind Ask IntroLee. |
| **Project** | Work a person asks an agent to do. Planned as missions, previewed, then run after approval. |
| **Mission / plan** | One step of a project, with the agent that does it and the missions it waits for. Default plans live in `introlee-agents/app/journeys/playbooks.py`. |
| **Approval card** | The prompt where a person accepts or declines an action an agent proposes. |
| **Resume tailor** | The agent that compares a resume to one role and proposes grounded edits. |

## Platform

| Term | Meaning |
| --- | --- |
| **arq** | The Redis-backed job queue used by every Python service. |
| **Service token** | A short-lived Ed25519-signed token one service uses to call another. |
| **Fixture extraction** | A no-model extraction mode for tests that tags every value `[fixture]`. |

## Terms that are not in the code

There is no "notebook" feature, model or route in the codebase. Research on a company is the **dossier**, and the saved record is the **company**.
