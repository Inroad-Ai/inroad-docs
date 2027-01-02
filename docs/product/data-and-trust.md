# Data and trust

This document explains, at the product level, what data Introlee handles, how it shows where facts came from, what the user controls, and the rules the product follows so that it does not mislead anyone. The technical security design (token handling, encryption, network boundaries) is covered separately in the security documentation.

## Principles

1. **Show the source.** A fact about a company is shown with the page it came from. If there is no source, the product says it does not know.
2. **No invented specifics.** Outreach may only mention things Introlee can point to. Drafts that invent numbers, praise or details are rejected.
3. **The person decides.** Introlee drafts. The person reviews and sends. Automatic sending is off by default and is restricted when on.
4. **Collect the minimum.** Services receive only what they need. Public-data services never receive profile text.
5. **User keys stay the user's.** Keys for third-party providers are write-only and are used only for that user's requests.
6. **Say when the data is thin.** Gaps and disagreements are displayed, not hidden.

## What Introlee collects

### From the user

| Data | Why | Where it is kept |
| --- | --- | --- |
| Account email, password hash or Google identity | Sign-in | `introlee-api` database |
| Profile: name, contact details, links, location, work history, education, projects, skills, summary | Matching and drafting | `introlee-api` database |
| Resume file contents (parsed text and fields) | Fill the profile | Parsed fields are stored in the profile. The upload is read, parsed and not kept as a file store. |
| Files attached in Ask Introlee (the text read from them) | Answer questions about them | `introlee-agents` database, with the chat. Deleted with the chat, with the account, or after 30 days without use. The file itself is not kept. |
| Career document | Deeper context for drafts and matching | `introlee-api` database |
| Search preferences, places to leave out | Matching and filtering | `introlee-api` database |
| Goals and their intent | Decide what each pipeline does | `introlee-api` database |
| Ratings, edits to drafts | Improve later matches and drafts, with consent | `introlee-api` database, and rating facts in `introlee-intelligence` |
| Saved companies, people, stages, notes, outcomes | The pipeline | `introlee-api` database |
| Drafts and sent-message records | Review, send, track | `introlee-api` database |
| Connections: encrypted keys and tokens | Use the person's own providers | `introlee-api` database, encrypted |

### From public sources

`introlee-sourcing` reads public information about companies and people: a company's own website, public job-board feeds linked from that site, news, and public profile pages. It never holds user data. Its crawler identifies itself, honours `robots.txt`, does not log in, does not submit forms and does not follow links to other sites. See the [crawler information page draft](../policies/crawler.md).

### From the user's mailbox

If the person connects Gmail, Introlee uses it to save drafts, send messages the person approved, and read **message headers** to detect replies and bounces. It does not read message bodies for tracking. Automatic replies are ignored. Threads older than a set window are no longer watched.

### At sign-up

Onboarding looks the person up using their verified account email and a fixed chain of free public sources, without a language model. The person sees what was found and can correct or discard it before anything reaches their profile.

## What leaves each service

| From | To | What is sent |
| --- | --- | --- |
| Browser | `introlee-api` | Everything the user does. The browser calls no other service. |
| `introlee-api` | `introlee-sourcing` | A company domain, or a minimized discovery request: roles, generic skills, city and a remote flag. No name, no resume, no contact details. |
| `introlee-api` | `introlee-intelligence` | Only for users who opt in to alerts: a snapshot of target roles, skills, location, work preference, saved company domains, years of experience as one number and countries to leave out. Never resume text, work history, name or contact details. Extra fields are rejected. Rating facts (role family, skills, country, workplace, level, reasons), never the profile, go here too. |
| `introlee-api` | Language model provider | The text needed for the task, such as the evidence for one draft. Whose key is used depends on the person's settings. |
| `introlee-api` | Gmail, Apollo, Hunter, Prospeo | Only what each request needs, using the person's own connection. |

Service-to-service calls carry short-lived signed tokens that name the caller and what it may do.

## How evidence and sources are shown

### Company dossier

- Each sourced fact keeps its type, value, the provider and model that produced it, and one or more excerpts. An excerpt is text copied word for word from a fetched page, with that page's URL.
- The company page shows the facts table with a tooltip or link to the source, so a reader can check a claim in one click.
- When sources disagree (for example two funding figures), the page shows both.
- A data-quality panel states what is thin or missing, and sections with nothing found say so.
- Open roles are checked. The product records whether a posting's apply link was verified, taken from a known job board, replaced by the company careers page, or could not be checked. An unchecked link is not described as a failed one.
- Older postings count for less in the match score, so a stale role does not outrank a fresh one.

### Matches

A match shows its reasons in words and a score whose parts are visible. The score is computed by plain rules, not by a language model, so the same input gives the same score. Notifications from the opportunity feed say why they matched and link to the public source.

### Contacts

An email address carries a status: published on a company page, verified, accept-all, unverified, guessed, unknown or bounced. The status tells the person how much to trust it. A guessed address is labelled as guessed. A bounced address is never used again.

### Outreach

Before drafting, Introlee builds an evidence pack. Each fact has a source and a strength (generic, pointer, specific). The pack is marked ready, thin or needs context. A thin pack is shown as thin. The checker rejects drafts that:

- state numbers or praise not supported by the evidence;
- paste page text;
- include links or placeholders;
- use stock phrases;
- ask for a job, a referral or money.

The sender's own stated reason for writing is never treated as a quotable fact about the recipient.

## What the user controls

| Control | Where | Effect |
| --- | --- | --- |
| Review every message | `/messages/review` | Nothing is sent without the person's action, unless they turn on automatic mode. |
| Sending mode | Settings | `manual` by default. `automatic` covers first messages only, needs strong evidence and a trusted address, and logs every decision. |
| Do-not-contact list | Settings | Addresses or whole domains that are never emailed, from any goal. |
| Places to leave out | Profile | Countries or places removed from matching. |
| Opportunity alerts | Settings | Off until the person opts in. Opting out stops snapshots and notifications. |
| Learning from ratings | Rating controls, Settings | Ratings are the consent to learn. A reset forgets every rating and what was learned. |
| Follow-up cadence | Settings | Light, standard or aggressive, and a daily cap on sends. |
| Daily drafting routine | Settings | Off by default. When on, only writes drafts. |
| Connections | `/integrations` | Connect or disconnect Gmail, Apollo, Hunter and Prospeo at any time. |
| Bring your own model key | `/integrations` | Redirect outreach drafts and agent roles to the person's own OpenAI, Groq, ModelScope, Gemini, Grok (xAI) or Claude key. |
| Edit anything | Profile, drafts | The profile and every draft are editable. |

### Bring your own keys

Keys the person adds are validated with the provider, then stored encrypted. The API never returns a stored key. They are used only for that person's requests. Resume parsing always runs on the platform's key so that a bad personal key cannot break onboarding.

## Honesty rules the product follows

- **Never "perfect match".** A score is rules plus word overlap, shown with its reasons, behind a minimum threshold.
- **No fake urgency.** Notifications are capped per day.
- **No hidden automation.** Anything an agent proposes that changes data waits on an approval card.
- **No double sends.** A send is claimed before it starts and never repeated. If it cannot be confirmed, the person is told to check their Sent folder.
- **Stop when asked.** A reply ends follow-ups. A bounce retires the address. A wrong-person outcome removes the contact from suggestions.
- **Mailbox care.** Repeated bounces pause drafting and sending so the person's mailbox reputation is protected.
- **Fixtures are labelled.** Test runs that use no model tag every value as a fixture so they cannot be mistaken for research.
- **Missing is missing.** A company with too little public content produces a thin result, not a guess.

## Third-party providers

| Provider type | Examples | Role |
| --- | --- | --- |
| Language models | OpenAI, Anthropic, Gemini, xAI (Grok), Groq, ModelScope | Parsing, extraction and drafting. The platform's own keys are used by default. |
| Web reading | A hosted crawling and search provider | Fills gaps the crawler cannot reach. Called only from `introlee-sourcing`. |
| Email lookup | Apollo, Hunter, Prospeo | Only with the person's own connection. |
| Mail | Gmail | The person's own mailbox through OAuth. |

## Where to look in the code

| Topic | Location |
| --- | --- |
| Dossier evidence shapes | `introlee-api/app/schemas/dossier.py` |
| Match score | `introlee-api/app/services/match_score.py` |
| Rating consent and learning | `introlee-api/app/services/match_ratings.py` |
| Outreach evidence, writer, checker | `introlee-api/app/outreach_evidence/`, `outreach_writer/` |
| Follow-up rules | `introlee-api/app/outreach_governor/` |
| Reply and bounce detection | `introlee-api/app/services/reply_tracking.py` |
| Opportunity feed snapshot | `introlee-intelligence/README.md` and [opportunity feed](../architecture/services/intelligence.md) |
