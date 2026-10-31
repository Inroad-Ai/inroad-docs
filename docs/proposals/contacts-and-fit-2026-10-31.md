# Who to contact, and fit on a pasted link (proposal, 2026-10-31)

Status: built 2026-10-31 on `feat/contacts-and-fit` (api, sourcing, web,
docs), not committed. Results in section 9.

## 1. Goal

For every company a user looks at, whether it was matched at onboarding or
pasted as a link:

1. **Who to contact.** Two or three named people who are right for the role
   the user wants there: the recruiter, the hiring manager, or a founder or
   CTO at a small company. Each comes with why they were picked, where they
   were found, and how to reach them.
2. **Jobs here that fit you.** On a pasted link, the company's open jobs
   checked against the user with the same fit rules matching uses.

## 2. Where things are today

- **People in research.** Three sources feed `dossier.people`:
  - sourcing's first-party people collection (`/v1/company-people`,
    `docs/people/DESIGN.md` in inroad-sourcing). This reads team and about
    pages and is deterministic. Every flag is off by default, so it
    returns nothing.
  - the leadership names the research extraction pulls from the site.
  - the user's own Apollo or Hunter key
    (`services/connectors/enrichment.py`), which finds an email for a person
    who is already named. It cannot find people.
- **Nothing ties a person to the job.** People are listed as the site lists
  them (`PersonRole`: founder, co_founder, executive, hr, recruiter,
  employee). No one is picked for the matched role, and many small or
  Pakistani sites list nobody.
- **Outreach** (`services/outreach.py`) already drafts for one saved person,
  so a chosen contact plugs straight in.
- **A pasted link** runs the same research. None of matching's fit work
  (`match_fit.py`) or proof ladder (`candidate_proof.py`) touches it.
  Openings come only from boards the home or careers page links to.

## 3. Who is the right person

These rules are deterministic and explainable. Company size comes from
`CompanyProfile.company_size` or the team page count.

| Company | First choice | Second | Third |
|---|---|---|---|
| Small (about 50 or fewer, or unknown and early stage) | Founder or CEO | CTO or co-founder | Anyone the posting names |
| Mid (about 50 to 500) | Hiring manager for the function (Head or VP of Engineering, Engineering Manager) | Recruiter or talent person | CTO |
| Large (about 500 or more) | Recruiter or talent person for the function | Hiring manager the posting names | Head of the function |

**What decides the order:**

- A person the **posting itself names** ("you will report to ...", "questions
  to ...") always goes first. That is the strongest evidence that ties a
  person to the job.
- The function follows the matched role's family (`match_fit` role
  families): an engineering role wants an engineering leader, not the CFO.
- People whose own role is not in hiring are never picked: investors,
  board members, advisors, sales.
- We never pad. One proven person is better than three guesses.

**Where it runs.** The picking lives in **inroad-api**, because it depends on
the user's target role, and that is personal. This differs from the people
design's D2, which puts "best contact" in inroad-intelligence. The change
gets written into that document. Sourcing still only supplies people and
the evidence for them.

## 4. Where people come from (free and allowed first)

| # | Source | Where it runs | Cost | Gives |
|---|---|---|---|---|
| A | The job posting text: "report to", "hiring manager", "contact", a signed name | sourcing, posting already read during proof or ingestion | none (a pattern match first; Gemini with a verbatim quote only when the patterns miss) | name and title tied to this job |
| B | The company's own team, about and leadership pages (people collection) | sourcing, exists, switch it on | none | names, titles, published email or LinkedIn |
| C | Leadership facts from research extraction | sourcing, exists | none | founder, CEO and CTO names |
| D | HN "Who is hiring" posts for the domain (already matched to the domain) | sourcing, exists | none | often written by the founder or CTO; a published contact line |
| E | **Hunter domain search** with the user's key: emails by department (hr, executive, it) and seniority | inroad-api, new call next to `hunter.py` | user's Hunter credits | recruiters and engineering leaders with emails |
| F | **Apollo people search** with the user's key, by domain plus titles | inroad-api, new call next to `apollo_enrichment.py` | user's Apollo credits; which plans include it is unchecked | same as E |
| G | A **LinkedIn search link** the user opens themselves, e.g. "Recruiter at Motive" | web only, nothing fetched | none | a starting point when A to F found nobody |

Rules:

- Sources A to D run in sourcing during research and hold no user data.
- E and F run in inroad-api with the user's own key, and their results
  never go to sourcing (the existing rule).
- E and F spend credits. Hunter's free plan is 50 a month. They run only for
  the top one or two picks that have no email, or when the user clicks
  "Find contact". They never run for every listed person.
- LinkedIn is never fetched or scraped (G only builds a link).
- An email is only one a page published, or one the user's own Hunter or
  Apollo returned, tagged with which. It is never guessed from a name
  pattern.

## 5. What the user sees

On each company page (and in the matches list, a one-line preview):

> **Who to contact**
> **Sara Ahmed**, Engineering Manager, Platform
> Why: the posting says "you will report to the Engineering Manager, Platform".
> Found on: the job posting and the team page. Email: on the team page.
> [Draft outreach]
>
> **Ali Khan**, Talent Partner
> Why: recruiter for engineering at a mid-size company. Found by: your Hunter key.
> [Draft outreach]
>
> Nobody else found. [Search LinkedIn for recruiters at Acme]

"Draft outreach" uses the existing outreach flow with that person.

## 6. A pasted link

The same research runs, and then three additions:

1. **Who to contact** (section 3). It uses the user's target roles because
   there is no matched role, so the posting rule (A) applies to the opening
   that fits best.
2. **Jobs here that fit you.** Run `match_fit.fit` over the dossier's openings
   and show something like "3 of 14 jobs fit you", with the fit reason on
   each. This needs the posting's country and workplace type in the dossier
   openings, which job ingestion already stores.
3. **Better board finding in research.** Reuse the proof ladder's checks (a
   careers page that embeds a board, or a board API URL) so research also
   finds boards it misses today. That is one shared function, not a second
   copy.

## 7. Build order

Each step is measured before the next one starts, like Matching v2.

| Step | What | Repo | Measure |
|---|---|---|---|
| C0 | **Eval set.** About 15 companies across sizes (5 from the matching eval, 5 Pakistani, 5 large), each with the right contact marked by hand from public pages. A runner that scores "right person in top 3". | api (`evals/contacts`) | baseline |
| C1 | **People from the posting** (source A): pattern first, Gemini plus a verbatim quote as fallback. Stored with the posting as evidence, and returned with discovery candidates and the dossier openings. | sourcing | how many postings name someone; precision by hand |
| C2 | **Switch on first-party people locally** (B), plus HN post contacts (D), and check the people design's production gates (section 8). | sourcing | coverage per eval company |
| C3 | **Contact picker** (`services/contact_picker.py`): section 3 rules over A to D, with a reason per pick, saved per user and company. | api | top-3 hit rate on C0 |
| C4 | **Hunter domain search plus Apollo people search** (E, F), only for picks without an email or on click, with credit use shown. | api | added hit rate per credit |
| C5 | **UI**: the Who to contact card, the LinkedIn search link, and Draft outreach from a pick. | web | acceptance suite |
| C6 | **Jobs here that fit you** on pasted links. | api, web | fit precision on 10 pasted companies |
| C7 | **Shared board finding** for research. | sourcing | boards found per company before and after |

C1 to C3 give the first useful result with no paid calls. C4 and C5 make it
usable. C6 and C7 are independent and can move up if you want pasted
links improved first.

## 8. Decisions needed before building

1. **People collection in production.** The people design has gates: legal
   review of retention (90 days, provisional), the opt-out owner,
   suppression keys, and FU-1 for the leadership names research already
   stores. Locally we can build and measure now; production waits on these.
   Is that OK?
2. **Picking in inroad-api instead of inroad-intelligence.** Recommended,
   because picking depends on the user's role (section 3). It means
   updating the people design's D2.
3. **HN post contact lines.** A public post often ends "email me at ...".
   Should we show that email next to the person? It is published by them
   for this purpose, but it is a personal address more often than a
   company one.
4. **Gemini for posting text (C1 fallback).** About one call per posting the
   patterns miss, within the existing discovery and research LLM budgets.
   What is the budget for the C0 and C1 measurement?
5. **Hunter and Apollo spend.** Automatic for the top pick, or only on
   click? I recommend: automatic for the single top pick when the user has
   a key, everything else on click.

## 9. Decisions taken and results (2026-10-31)

Everything is local, so the decisions in section 8 were made as follows:

1. People collection stays on locally; production gates are for later.
2. Picking lives in inroad-api (D2 changes; see the build log).
3. HN post contact lines are not used yet.
4. No Gemini: posting contacts use phrase patterns only.
5. Hunter or Apollo looks up the first pick's email automatically; the
   Hunter domain search runs only on a click. Apollo people search is not
   built (plan coverage unchecked).

Measured on 12 real companies, researched on the validation stack (stub
extraction, no Olostep):

| Company | Jobs | People on site | Picks |
|---|---|---|---|
| linear.app | 31 (0 before the board fix) | 8 | Head of Engineering, CEO, CTO |
| arbisoft.com | 0 | 19 | VP AI & ML, CEO, CPO |
| careem.com | 0 | 3 | the three co-founders |
| taptapsend.com | 54 | 1 (CEO) | none for a backend role at its size |
| canonical.com | 200 (19 fit a Lahore remote profile) | 0 | none; LinkedIn search for a technical recruiter |
| gomotive.com | 167 (Lahore jobs are support roles) | 0 | none; LinkedIn search |
| posthog, cal.com, 10pearls | 0 | 0 | none |

- Postings that name a "reports to" title: 9% of 2,093 stored postings.
- Fixes found by measuring: boards listed in page script data (Linear),
  "Islamabad & Lahore" locations, a malformed href crashing board finding,
  co-founder CTOs weighed as founders, the pasted-link role choosing the
  first fit rather than the closest one.
- Coverage is the limit: many sites list no team. The Hunter search and
  the LinkedIn search link are the fallback for those.
