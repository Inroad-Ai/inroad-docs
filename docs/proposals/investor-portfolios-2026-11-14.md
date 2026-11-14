# Investor portfolios: funded startups from the investors' own pages (2026-11-14)

Status: built 2026-11-14 on `feat/hiring-intent` and tested live with 8
investors (registry in sourcing `app/domain/investors.py`).
Decisions by the owner:
- users are worldwide;
- "VC-backed" is a label only;
- Getro and Consider are used only for investors with no list of their
  own (none needed yet);
- the bot contact address comes later, so this runs locally only until
  it is set.

## 1. Why

Every startup a venture firm or accelerator backs has passed its bar and
has money to hire. Investors publish those companies on their own sites,
for founders and candidates to see. Two gaps this closes:

- **Companies we never hear of.** The match scan only finds companies on
  Greenhouse, Lever and Ashby, or in the job index. Most seed-stage
  startups, and most startups in Pakistan and the Gulf, are on neither.
  The 2026-11-14 scans for Lahore and Dubai profiles matched nothing for
  this reason.
- **Proof of who a company is.** A filing or a headline names a company,
  not a website. An investor's portfolio page links each company's own
  site, which is exactly the proof the identity rules ask for.

## 2. What was checked (2026-11-14)

- **Precursor Ventures** (pre-seed and seed, San Francisco).
  - robots.txt allows every crawler and publishes a sitemap.
  - `/llms.txt` describes the firm: about 30-40 new investments a year.
  - `/portfolio` is a JavaScript page. Its 359 companies (name, website,
    sector) are inside the site's own script bundle, so a plain HTML
    reader sees none of them.
  - No investment dates anywhere.
- **Portfolio job boards** (Getro, Consider). Many firms run a job board
  over their portfolio: Consider lists Costanoa, QED, Insight Partners,
  Bain Capital Ventures, SOSV and others; Getro powers boards such as
  8VC's. Getro's API is for the network that owns the board (its key),
  not for third parties. These boards also list the portfolio's
  companies, with their sites.
- **Aggregators** (Crunchbase, CB Insights, Dealroom, Seedtable,
  VCBacked). They hold the dates and amounts, but are paid or forbid
  reuse, and disagree with each other: Precursor's count varies from 247
  to 500+ across them. Not used.
- **Y Combinator's directory.** It is served by a search index behind
  YC's site, with no published API, and the third-party copies are
  scrapers. Not used until YC's terms are checked. HN job stories (phase
  1) already carry YC companies that say they are hiring.
- **Regional investors** (Pakistan, the Gulf). There are active seed firms
  in both:
  - **Pakistan:** Sarmayacar, Fatima Gobi Ventures, Indus Valley Capital,
    Zayn VC.
  - **The Gulf:** BECO, Global Ventures, Shorooq, Wamda, Plus VC, Oraseya,
    STV.

  Their portfolio companies hire locally, which is the gap the Lahore and
  Dubai scans showed. Pakistan's startups raised about $36.6M in 2025
  (Profit, Jan 2026): few companies, but they hire.

## 3. Principles

The hiring-intent proposal's principles hold, plus:

1. **The investor's own page, nothing in between.** A portfolio entry is
   the investor's claim; no aggregator copies.
2. **Facts only.** Kept per entry:
   - the company's name and website as listed;
   - the sector, when given;
   - when we first and last saw the entry.

   No logos, descriptions or page text.
3. **Polite.** Each investor is added only after its robots.txt and terms
   are checked and recorded. Pages are read once a week, through
   `SafeFetcher`, with the bot user agent.
4. **Honest dates.** A company already on the page at the first read is
   "backed by X, date unknown". Only a company that appears later is "new
   to X's portfolio, first seen on <date>". Nothing claims a round's date
   it does not know.

## 4. Sources, by kind of page

| Kind | Reader | Example |
|---|---|---|
| HTML list with outbound links | Links leaving the investor's site from the portfolio page, minus its own and social hosts | Most Webflow and WordPress firm sites |
| Data in the site's own script | The objects in the page's script bundle that carry a name and a website | Precursor (`name`, `websiteUrl`, `sector`) |
| Portfolio board (Getro, Consider) | The board's public companies page, after its terms are checked | Firms with no list on their own site |
| JavaScript-only with no readable data | Not read (Olostep would cost per page) | |

A per-investor adapter setting, like the ATS adapters: which reader, the
page URL, and its settings. Each investor is validated by hand once
(entries read, websites right) before it is turned on, and a weekly read
that suddenly finds far fewer entries is treated as a broken reader, not
as companies leaving.

## 5. How it works (inroad-sourcing)

1. **Investors** (`investors`, a curated table seeded from a reviewed list
   in the repo). Per firm:
   - name, site, portfolio URL and reader;
   - region and stage focus;
   - when its terms were checked;
   - whether it is on.
2. **Portfolio reads** (`portfolio_entries`). A weekly cron per investor
   stores, per entry: the investor, the company name, the website link,
   and first and last seen. An entry missing from two complete reads a
   week apart is marked gone, the same rule as job postings.
3. **Identity.** The website link is the candidate domain. The existing
   matcher confirms it: the company's site must name itself as the
   investor lists it. A resolved entry becomes a source item, a mention and
   a resolution in the existing signal tables, provider `investor_portfolio`.
4. **Signals.**
   - **An entry that appears after the first read** is a `funding` signal:
     claim source "investor statement", dated by first sight. It enters
     the funding index and intelligence's evidence ("New to Precursor's
     portfolio, first seen Nov 12").
   - **Entries already there at the first read** are not funding signals.
     They mark the company as investor-backed, a fact on the company
     brief, never an alert.
5. **Roles.** A resolved company that is new to us gets a light read: its
   home and careers pages, robots.txt first, for job-board links and
   careers-page openings. That uses the same free path discovery uses to
   prove candidates. Boards found go into the job index, which the match
   scan and "Recently funded, fits you" already read. A cap per day (500
   companies) keeps the first backfill gentle.

## 6. What it feeds

| Feature | Change |
|---|---|
| Match scan | The job index holds investor-backed companies from every region, so a Lahore or Dubai profile has local startups to match; an investor-backed company ranks a little higher (+5 match points, shown as "Backed by Precursor") |
| Recently funded, fits you | New portfolio entries join the funding index with "first seen" dates |
| Opportunity alerts | Evidence "New to <investor>'s portfolio" adds to hiring intent (counted as funding, decaying from first sight) |
| Company page | "Backed by Precursor, Sarmayacar" with links to the investors' pages |

## 7. Phases

1. **Readers and five investors.** The two readers (HTML links, script
   data), the tables, and a hand-checked run on five investors with
   different site builds. Measured: entries read against the page by eye,
   websites right, sites that confirm their name.
2. **Identity and the light read.** Entries resolved to domains; boards
   and careers openings found; roles in the job index. Measured: how many
   portfolio companies have a findable open role.
3. **Signals and consumers.** New-entry funding signals, "Backed by" on
   companies, the match boost. Re-run the four 2026-11-14 test profiles:
   Lahore and Dubai should match something.
4. **More investors.** Grow to about 40, weighted to where users are (see
   decision 2), each with its terms recorded. Portfolio boards (Getro,
   Consider) only for firms with no list of their own.

## 8. How we know it works

- **Precision:** per investor, entries checked by hand on the first read;
  below 95% right, that investor's reader stays off.
- **Yield:** per investor, the companies resolved, with a job board or
  careers page, with an open role, and with a match for a test profile. An
  investor that yields nothing after a month is turned off.
- **Reach:** matches per scan by profile region, before and after. The
  Lahore and Dubai profiles are the test.
- **Dating:** new entries per week per investor, against the firm's stated
  pace (Precursor: 30-40 a year).

## 9. Decisions needed

1. **Who to start with.** Proposed first five, one per site build and
   region:
   - Precursor (US seed, script data);
   - a Webflow-built US seed firm;
   - Sarmayacar (Pakistan);
   - a Gulf seed firm (BECO or Plus VC);
   - one accelerator with a public list (Techstars or Antler).
2. **Regional weight for the 40.** Proposed:
   - US and Canada seed and accelerators: 15
   - Gulf and MENA: 10
   - Pakistan: 5
   - India: 5
   - Europe: 5

   Tell me where your users are and I will shift it.
3. **"Investor-backed" in ranking.** A small boost (+5) and a label, or a
   label only?
4. **Portfolio job boards (Getro, Consider).** Read their public companies
   pages for firms with no list of their own (after a terms check), or
   never?
5. **The bot identity.** Every read sends a user agent with a contact
   address and a page explaining the bot. There is no domain yet
   (2026-11-14), so this needs at least a contact address before phase 1
   runs anywhere but locally.

## 10. Not in this proposal

Aggregators and paid data (Crunchbase, CB Insights, Dealroom, PitchBook),
YC's directory until its terms are checked, LinkedIn, logos and company
descriptions, and investors' blog posts announcing deals (a later source:
the investors' news pages could date entries more precisely).
