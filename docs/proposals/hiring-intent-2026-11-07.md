# Hiring intent: alerts about companies, not job ads (2026-11-07)

Status: phases 1 to 3 built 2026-11-14 on `feat/hiring-intent` (sourcing,
intelligence, api, web, docs), tested on the local stack; phases 4 (Form D)
and 5 (GDELT) not started. Phase 1 dropped Launch HN after measuring it
(sourcing DESIGN.md section 19, "Job stories"). Phase 3's "Recently funded,
fits you" is a list on Overview, not alerts, per decision 1.

## 1. Why

Opportunity alerts read one source, the monthly Hacker News "Who is
hiring?" thread. Since the fit rules of 2026-11-07, every alert is right
for the user, but the source is mostly US and EU companies, so users
outside those regions see almost nothing.

Adding job boards is not the answer. Boards are what every job site
already shows, many postings are stale or never filled (18 to 22% of
Greenhouse postings classed as ghost jobs, Greenhouse 2024), and a list of
ads is not what Inroad offers. Inroad's value is knowing that a company
really wants to hire, ideally before the ad, and getting the user to the
right person.

The strongest public evidence of that intent:

- **A founder or engineering lead saying so,** in their own words, with a
  way to reach them (the HN thread works for this reason).
- **Money just arrived.** A company that has just raised usually hires
  next; the round is often what pays for the hires. Section 8 measures
  how often this holds in our own data rather than assuming it.
- **Growth news:** a new office, a new country, a launch.

So an alert becomes a **company with its evidence**:

> **Acme** raised a $12M Series A 5 days ago (SEC filing). Its founder
> posted on Hacker News: "hiring backend engineers, remote, worldwide".
> Fits your Backend Engineer target, TypeScript and Postgres. Reach out to
> the CTO.

Matching stays per user, with today's hard rules (role, level, where they
can work, places left out).

## 2. Principles

1. **Evidence, never inference presented as fact.** Every alert lists its
   sources with dates. "Raised money" never reads as "is hiring for your
   role"; it reads as "likely hiring soon".
2. **Identity before anything.** A signal is about a company only when its
   domain is proven, the same rule HN posts follow today (sourcing
   CLAUDE.md: never guess a domain from a name). An unproven mention is
   kept and waits for proof; it is never shown.
3. **Free sources only,** each with its terms checked and recorded before
   it is enabled (the 2026-10-26 decision).
4. **Precision over recall.** Every new source gets a hand-checked live run
   before it is switched on, as HN did (131/131 correct, 2026-10-26).
5. **No new services.** Sourcing collects, intelligence scores, the API
   delivers. Same boundaries as now.

## 3. Sources

| # | Source | Signal | Reach | Status today |
|---|---|---|---|---|
| A | HN monthly "Who is hiring?" | Hiring, founder-posted | Mostly US/EU | Built, on locally |
| B | HN job posts (`/v0/jobstories`, YC companies' own posts, e.g. "Acme (YC S25) is hiring a founding engineer") | Hiring, founder-posted, with a link | YC startups, global | New |
| C | HN "Launch HN" posts (YC launches, in the official API's story lists) | Product launch; the company is funded and usually hiring | YC startups | New |
| D | The company's own news, press and blog pages | Funding, expansion, hiring statements | Any company we know | Built (PR #7), disabled |
| E | SEC EDGAR Form D filings (daily index, free; a declared User-Agent, 10 requests/s) | A private funding round, often before it is announced | US only | Deferred in DESIGN.md; needs approval |
| F | GDELT news index, searched across all companies for funding and expansion phrases, any language | Funding, expansion, new office | Worldwide, including Pakistan, the Gulf, India | Per-company provider built, disabled; feed-wide search new |

Left out: LinkedIn and X (no free access; scraping breaks their terms),
Reddit (commercial use restricted), job boards as a source of alerts,
mining HN comment threads for "we're hiring" (noisy and expensive; revisit
after B and C).

All HN reads stay on the official Firebase API (the 2026-10-26 decision:
no Algolia in product code).

## 4. Identity: the hard part

Form D and GDELT name companies, not websites. Most of the work is proving
which domain a filing or article is about.

- **Known companies first.** Sourcing already knows thousands of domains:
  researched companies, boards in the job index, HN-resolved companies,
  discovery candidates. A filing or article is attached to one only with
  two independent proofs, for example the exact legal or declared name
  plus the city, or the name plus the company's own site announcing the
  round (source D).
- **New companies wait.** An unresolved mention is stored in the existing
  `signal_mentions` / `signal_identity_resolutions` tables and is resolved
  later, when another source links the name to a site (an HN post, a user
  researching it, a discovery run). It is never shown before then.
- **No search engine** to guess a site from a name: that would be a guess,
  and Olostep costs money.

Expected effect: funding signals reach mostly companies already in our
universe at first. That universe grows with every research run and every
HN post, so coverage grows over time.

## 5. The hiring score (intelligence)

Today intelligence scores single posts. It moves to scoring **companies**.

**Inputs per company,** from the signal feed: every current signal, with
type, date, source and claim source. A new **company brief** added to the
feed (public facts sourcing already holds): open roles by family and
country, remote stance, stack, size.

**Hiring intent** (0 to 1, with reasons):

| Evidence | Weight | Decay |
|---|---|---|
| Founder or company says it is hiring (A, B, D hiring statement) | Strongest | Full for 30 days, gone at 45 |
| Funding round (D, E, F, from the funding index, section 5a) | Strong | Full for 30 days, high to 90, medium to 6 months, low to 12, gone at 18 |
| New roles on its own board in the last 30 days | Strong | Over 30 days |
| Expansion: a new office or country (D, F) | Medium | Over 90 days |
| Product launch (C, D) | Weak | Over 30 days |
| Layoff | Negative | Over 180 days |

Order set by the owner, 2026-11-07: what the company or founder says first,
then recent funding and new roles on its own board.

Two independent kinds of evidence count for more than two of the same
kind: a funding round plus a founder post beats two founder posts. Exact
weights are tuned on the section 8 measurements, not fixed up front.

**Fit to a user,** same hard rules as now, read from the posts and the
brief:
- **role:** families from posts and open roles, else the company's stack
  against the user's skills;
- **level;**
- **where:** remote open to their country, their country, or a visa
  offer; places left out exclude;
- **learned avoids** from their ratings.

**Two kinds of alert:**
- **Hiring now:** explicit hiring evidence that fits the user. As today.
- **Likely hiring soon:** strong intent (funding, growth) and a company
  that fits the user, but no role posted that fits yet. Shown separately,
  for example as a weekly digest, so it never crowds out "hiring now".

Caps and suppression stay (3 a day, one per company per 30 days, never a
dismissed company). New evidence on a company already alerted, such as a
role posted after the funding, may re-alert once.

**When location is unknown,** for example a US filing with no word on
remote work: the company is "likely hiring soon" only for users who can
work there (same country, or relocation with a visa offer stated
somewhere). Never for a remote user on a guess.

## 5a. The funding index: funded companies in our own database

Alerts only use the last few weeks of signals. A durable index of every
company that raised in the last 18 months is worth more: it answers "which
companies have money to hire" at any time, for every feature.

**What it holds** (sourcing, public data only, no user data):
`funding_rounds`:
- the company: its domain when proven, else the issuer's legal name, city
  and country, and the SEC CIK for filings;
- round type and amount, when stated;
- the round's date, and how that date is known: the filing's date of first
  sale, or the date an announcement states;
- every source that reports it, each with its URL and when we read it.

One round reported by a filing, a news article and the company's blog is
**one row with three sources**, not three events (sourcing's signal design
leaves cross-source merging out today; this index is where it is added,
scoped to funding). Matching sources: same company, dates within 45
days, amounts that agree when both are stated.

**How it fills:**
- **Backfill:** Form D filings for the last 18 months (the daily index goes
  back years), technology industry groups only. This gives a large US set
  on day one, most of it not yet resolved to a domain.
- **Ongoing:** daily Form D, GDELT funding news, the companies' own pages,
  and HN (a Launch HN or job post from a YC company).
- **Resolution:** a name-only row gets its domain when two proofs agree
  (section 4), including lazily: whenever any part of Inroad meets a
  domain (a research run, a discovery candidate, an HN post), it is
  checked against unresolved rows by name and city.

**Who uses it:**
- **Alerts:** funding is evidence in the hiring score (section 5).
- **Company matching:** the match scan already finds companies with roles
  that fit. It gains a second pool: recently funded companies whose stack
  and location fit, ranked by recency of money. A funded company with a
  fitting role ranks above one without funding.
- **Company page:** "Raised a $12M Series A, March 2026 (SEC filing,
  TechCrunch)", with the sources.
- **Outreach:** a real reason to reach out now, cited.
- **Measurement:** the base for section 8's funding-then-hiring check.

Read through a sourcing endpoint, `GET /v1/funding-rounds` (filters: since,
country, industry, resolved only), and in the signal feed as today.

## 6. What changes where

| Repo | Change |
|---|---|
| inroad-sourcing | B and C readers (HN item API, new feed sources like A); scheduled signal runs over the known-company universe (D, then F per company); Form D intake and name resolution (E); feed-wide GDELT queries (F); the company brief in the feed. New provider values, claim sources and migrations as DESIGN.md requires. |
| inroad-intelligence | Company-level scoring (`app/matching/`), intent plus fit, the two alert kinds, evidence lists on matches. Matches gain `kind` values and an evidence array. |
| inroad-api | Notifications carry evidence and the alert kind; "likely hiring soon" digest; opening an alert starts research and contacts as today. Contract change in `opportunity-feed.md`. |
| inroad-web | Alert card shows the evidence list with dates and sources; a "Likely hiring soon" section. |
| inroad-docs | `opportunity-feed.md` v2, sourcing DESIGN.md sections for B, C, E, F. |

## 7. Phases

Each phase ships on its own and is switched on only after a hand-checked
live run.

1. **More from HN (B, C).** Readers for job posts and Launch HN, identity
   from the post's own link (same matcher as A). Small: reuses the HN
   client, matcher and recorder.
2. **Company scoring and the "hiring now" company alert.** Intelligence
   scores companies from A, B, C and board activity; alerts show evidence.
   No new source needed to start.
3. **Funding and growth for known companies (D, then F per company).**
   Turn on the built first-party collection on a schedule for the known
   universe; then GDELT per company after its validation gate. Adds
   "likely hiring soon".
4. **Form D (E).** Daily index, technology filings, resolved to known
   companies with two proofs; unresolved held.
5. **GDELT feed-wide (F).** Funding and expansion phrases across languages,
   resolved the same way. Most of the reach outside the US comes from here.

## 8. How we know it works

- **Precision per source:** a live run checked by hand, at least 100 items:
  identity correct, event correct, date correct. Below 95% correct, the
  source stays off.
- **Funding then hiring, measured:** of companies in our index with a
  funding signal, how many add roles on their own board within 60 and 90
  days, against companies without one. This decides the funding weight and
  whether "likely hiring soon" is worth showing.
- **Alerts:** opened, researched and dismissed rates per alert kind and
  source (feedback already flows back to intelligence). A source whose
  alerts are mostly dismissed is down-weighted or turned off.
- **Reach:** matches per user per week, by user country. The goal of this
  work is that number rising for users outside the US and EU.

## 9. Decisions (2026-11-07)

1. **"Likely hiring soon": shown, but not pushed yet.** It appears as a
   "Recently funded, fits you" list on Overview and in the match scan, not
   as an alert. Funding-only alerts are switched on once section 8 shows a
   clear lift (funded companies add roles in 90 days markedly more often
   than others). Reason: alerts are the product's most trusted surface; one
   wave of "raised money, no role for you" alerts teaches people to ignore
   them. Funding plus a fitting role posted is "hiring now" and alerts
   immediately.
2. **No automatic full research.** A fitting funded company we know little
   about gets a **light brief** instead: its homepage, careers page and job
   board, read through sourcing's existing free path (no Olostep, no model
   call), capped at 200 companies a day. Enough for role and location fit.
   Full research runs when the user opens the company, as today.
3. **Form D: approved.** Official, free, public data; often the earliest
   sign of a round. US only is acceptable: many remote-first companies
   hiring worldwide are US-registered. Built to EDGAR's fair-access rules
   (declared User-Agent with a contact address, at most 10 requests a
   second, we pace well below).
4. **GDELT across all companies: approved for a validation run only.**
   First step of phase 5: confirm its terms and rate limits in writing,
   then a hand-checked run. Switched on only at 95% or better precision.
5. **Production gates: before any of this runs in production,** after phase
   2 and in parallel with phase 3. Engineering does the separate runtime
   database role, the retention job and the bot page; phases 1 and 2 run
   locally and on staging until then.

Still needed from the owner:
- **A contact email for the SEC User-Agent** (an inbox someone reads, for
  example a bot@ address on inroad.ai).
- **Retention period** for source excerpts (proposed: 12 months after a
  signal stops being current; funding rows themselves are kept, they are
  facts with sources).

Phase order is unchanged, with the funding index built across phases 3 to
5: its table and merge rules in phase 3 (from the companies' own pages),
the Form D backfill in phase 4, GDELT in phase 5.

## 10. Not in this proposal

Job boards as an alert source, LinkedIn, X, Reddit, paid data vendors,
email or push delivery, mining HN comment threads, embeddings or a learned
ranker.
