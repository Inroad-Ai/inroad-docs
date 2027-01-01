# Data sources

This is the catalogue of public data sources that `introlee-sourcing` reads. Every entry is implemented in the sourcing code. Use it to see what the service touches, whether a source needs a key, and how its data is used.

Related documents: [sourcing](services/sourcing.md), [data model](data-model.md), [configuration](configuration.md).

## How sources are used

- Every source is off by default. Each has its own `*_ENABLED` or `*_INTAKE_ENABLED` flag, and its cron job re-checks the flag on every run.
- Every source is read from one fixed host. The fetcher pins allowed hosts and checks DNS and IP ranges on every request.
- Each source that publishes an allowance has quotas counted before each request in `sourcing.api_quota_usage`. A per-source gap between requests handles per-second and per-minute limits. A run stops cleanly when a quota is used up.
- Company leads from registers, grants and feeds are stored in `sourcing.register_discoveries`, unique per `(source, external_id)`. A lead gets a domain only when the source itself publishes the website. A domain is never guessed from a name.
- Job feeds keep the employer, job titles and the job URL for attribution. Job text is not kept.
- Sources that ask for a link back keep the job URL and source name so attribution is possible if a listing is ever shown.
- Respect each provider's terms. Where robots rules or terms limit automated use, the source stays off.

Kinds used below: **company website** (a company's own pages), **ATS board** (a public job-board listing API), **register** (government company register), **funding** (grants, awards, contracts), **feed** (job feed), **directory**, **signal** (dated event source), **provider** (a service called for rendering or search).

## Company websites

| Source | Kind | Key | What it provides | How it is used |
|---|---|---|---|---|
| A company's own site (homepage, about, products, careers, team, news, press, blog, `robots.txt`, sitemaps) | company website | None | Page text for facts, openings, people and first-party signals | Research, first-party signals and first-party people. Crawled within strict limits and honouring robots rules. See [sourcing](services/sourcing.md#network-safety-and-politeness) |

## Applicant tracking systems

Public listing interfaces of these job boards are read when a company's own site links to the board. A board is attached to a company only with proof.

| System | Kind | Key | How it is used |
|---|---|---|---|
| Greenhouse | ATS board | None | Openings with title, location, workplace and employment type, department, apply URL |
| Lever | ATS board | None | Same |
| Ashby | ATS board | None | Same |
| SmartRecruiters | ATS board | None | Same |
| Workable | ATS board | None | Same |
| Recruitee | ATS board | None | Same |
| Workday | ATS board | None | Same |
| iCIMS | ATS board | None | Same |
| ATS board list (a public dataset of board identifiers, code under MIT, data under CC0) | directory | None | Seeds companies that have live boards. Hosted as raw files on a code-hosting domain |

Openings feed the job index, the opportunity index and company discovery. A board existing is never treated as a hiring signal.

## Signal sources

| Source | Kind | Key | What it provides | How it is used |
|---|---|---|---|---|
| Hacker News public API: monthly "Who is hiring?" threads and job stories | signal | None | Hiring announcements with company, text, links and dates | `hn_hiring` provider, read for all companies at once. Resolved posts also give company hiring inboxes on the company's own domain (a lead-enrichment job) |
| Bluesky public Jetstream stream | signal | None | Posts that say a company is hiring. Only text, time and links are kept. The author is dropped on purpose | Hiring-announcement leads. Intake state is kept so it can resume |
| GDELT public news API | signal | None | News mentions | Experimental provider, off until validated |
| Company news, press and blog pages and feeds | signal | None | Dated events (funding, launches, expansion, leadership changes) | `first_party` provider |
| Investor portfolio pages (each investor's own public page) | signal | None | Which companies an investor lists | Weekly reads. A newly listed company starts a funding round in the funding index. Companies new to the system have their site and board links read |

## Company registers

| Source | Kind | Key | Licence stated in code | What it provides |
|---|---|---|---|---|
| Norway business register (Brreg) | register | None | NLOD 2.0 | New IT companies, with website when registered |
| Finland trade register (PRH) | register | None | CC BY 4.0 | New IT companies, with website |
| Czech ARES | register | None | Czech open data | Tech-named companies |
| Estonia business register | register | None | CC BY 4.0 | Tech-named companies registered recently |
| France INSEE Sirene | register | Required (`INSEE_SIRENE_API_KEY`) | Licence Ouverte 2.0 | New IT companies, excluding sole traders |
| Israel companies (data.gov.il) | register | None | Israel Government open data terms | New tech companies. Keep disabled where the host's robots rules disallow the API path |
| UK Companies House | register | Required (`UK_COMPANIES_HOUSE_API_KEY`) | Provider terms | Advanced search by software industry code |
| SEC EDGAR full-text search | register | None. Callers must identify themselves with a contact in `SEC_EDGAR_USER_AGENT` | US public filings | Form D filings (US private fundraises) |
| Ireland CRO open data | register | None | Provider terms | New companies |
| Singapore (data.gov.sg, ACRA) | register | None | Provider terms | New companies |
| Canada corporations (federal active list, a public CSV) | register | None | Provider terms | Active federal corporations |
| Netherlands IND register of recognised sponsors | register | None | Public register | Organisations recognised as sponsors (name and registration number) |
| UK register of licensed sponsors (gov.uk publication) | register | None | Open Government Licence | A "licensed to sponsor" label, downloaded daily. Not a lead source |
| GLEIF legal entity identifiers | register | None | CC0 1.0 | New identifiers with tech names. A new identifier is an early sign of a new business |

## Funding, grants and contracts

| Source | Kind | Key | Licence stated in code | What it provides |
|---|---|---|---|---|
| EU CORDIS (research projects) | funding | None | CC BY 4.0 | EU-funded SMEs with website and grant totals |
| EIC Accelerator (CORDIS) | funding | None | CC BY 4.0 | Winners and grants |
| NIH RePORTER | funding | None | US public domain | Small-business awardees in biotech |
| UKRI Gateway to Research (Innovate UK) | funding | None | Open Government Licence v3.0 | UK companies on grants |
| USAspending | funding | None | US public domain | Recent IT-contract winners |
| SBIR and STTR awards API | funding | None | US government data | Small-business technology awardees |
| EU TED (tenders) | funding | None | EU open data (TED reuse policy) | IT-contract winners |

## Job feeds

Each is read once a day by its own cron job, produces one lead per employer, and keeps titles and the job URL only.

| Source | Kind | Key | Licence or terms stated in code |
|---|---|---|---|
| Sweden JobTech API | feed | None | JobTech Dev open data (CC0) |
| We Work Remotely RSS | feed | None | Public feed, link back to the job |
| Himalayas jobs API | feed | None | Public API, link back to the job |
| Jobicy API | feed | None | Credit Jobicy with a direct link |
| Working Nomads | feed | None | Public feed, link back |
| MyJobMag XML | feed | None | Public feed, link back |
| NoDesk RSS | feed | None | Public feed, link back |
| Landing.jobs Atom | feed | None | Public feed, link back |
| Remotive API | feed | None | Provider terms: link back and attribution. Used only as an internal lead source |
| Remote OK API | feed | None | Provider terms: link back and attribution |
| Jobboard Deutschland category pages | feed | None | Public category pages. Paths that robots rules disallow are not used |
| Work in Luxembourg (ADEM) | feed | Needs the rendering provider key | A JavaScript app read through a rendering provider. Only reads further pages when new offers appear |

## Directories and communities

| Source | Kind | Key | What it provides | How it is used |
|---|---|---|---|---|
| Startup accelerator public company directory | directory | None (a short-lived public search credential is read from the page on each run) | Company names, sites, batch, size, hiring flag | Leads, and a separate enrichment job for founder names and titles |
| BetaList | directory | None | New startups | Leads |
| Wikidata, through the QLever public endpoint | directory | None | CC0 data: companies founded recently with website and founder or CEO names | Leads with founders from a clean licence. Also the first companies of a new Explore industry, found by industry field |
| GitHub search API | directory | Optional token (`GITHUB_TOKEN`) for rate limit headroom | Organisations found by repository search, kept when the repository names a homepage. Public profiles and repositories for the people-search pipeline | Leads, and developer finding in the people-search pipeline |
| Overture Maps public places data | directory | None | Local places by city | Founder customer pipeline. Read with DuckDB and copied once per city. On by default |

## Providers called by sourcing

These are services sourcing calls on purpose, not data sources in themselves.

| Provider | Key | Used for | Notes |
|---|---|---|---|
| Rendering and search provider (Olostep) | Required (`OLOSTEP_API_KEY`) | Rendering pages that need a browser, site-restricted and open-web search, domain resolution for register leads, the one-time seed of a new Explore industry | Off unless `OLOSTEP_COLLECTION_ENABLED` or a feature flag that needs it is set. Per-run and per-day call caps, a circuit breaker and a cache bound its use. Only pages the site's robots rules allow are sent for rendering |
| Language-model providers | Required for the chosen provider | Structured extraction and the product pipelines | See [LLM providers](llm-providers.md) |

## Keys

| Variable | Needed for |
|---|---|
| `INSEE_SIRENE_API_KEY` | France Sirene intake |
| `UK_COMPANIES_HOUSE_API_KEY` | UK Companies House intake |
| `GITHUB_TOKEN` | Optional. Raises GitHub API headroom |
| `SEC_EDGAR_USER_AGENT` | SEC asks every caller to identify itself. Set a contact you own |
| `OLOSTEP_API_KEY` | Rendering, search, register processing, Luxembourg feed |
| Model provider keys | Extraction and the pipelines |

Everything else needs no key. Keys are secret types and are never logged.

## Not used

Some sources were evaluated and left out. The reasons are principled and worth keeping:

- Tools that need a paid key for email finding or verification. Contact enrichment belongs to the API and uses the user's own connection.
- Personal contact details scraped from developer or package accounts. Personal contacts belong to the people pipeline, which has suppression and erasure. Only company inboxes on a company's own domain are stored from hiring posts.
- Sources whose terms or robots rules forbid automated use, or that require a login.
- Sources with no stated licence for reuse.

## Adding a source

1. Write an `OpenSource` spec (one host, pages for a given day, a pure parser, optional quotas and request gap) under `app/discovery/open_sources/`, or a dedicated module for sources that need more than a spec.
2. Add a `RegisterSource` value and a `<SOURCE>_INTAKE_ENABLED` setting, default false.
3. Register a cron job in the worker. It must re-check its flag on each run.
4. Add parser tests with recorded sample bodies. Tests must not use the network.
5. Check the source's terms and robots rules. Record the licence in the spec.
6. Probe it against the real host with `scripts/probe_open_sources.py`, which stores nothing.
7. Add it to this catalogue.
