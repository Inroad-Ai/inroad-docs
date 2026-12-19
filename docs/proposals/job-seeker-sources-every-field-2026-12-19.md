# Sources for every field: real data on the first visit

Status: proposal, 2026-12-19. Nothing here is built. Every new external source
below needs a yes before it is added (CLAUDE.md: a new external service is a
structural decision).

## The problem, measured

A nurse in Lahore finishes onboarding and lands on an empty Home. The matching,
readiness and field detection all work; the sources have nothing for her. The
opportunity index (`sourcing.opportunity_evidence`, local `signals` stack,
2026-12-19) holds 217 companies, almost all from public ATS boards
(Greenhouse, Lever, Ashby, Workday, iCIMS), which list tech companies.

Companies with an open role, by field and country:

| Field | Any | PK | AE | SA | UK | US | Remote |
|---|---|---|---|---|---|---|---|
| Software | 76 | 2 | 1 | 1 | 25 | 45 | 29 |
| Marketing | 54 | 0 | 1 | 0 | 15 | 33 | 22 |
| Sales | 52 | 0 | 3 | 1 | 15 | 32 | 10 |
| Design | 28 | 0 | 0 | 0 | 6 | 16 | 7 |
| Accountant | 13 | 0 | 1 | 0 | 1 | 7 | 2 |
| Mechanical / electrical eng. | 8 / 5 | 0 | 0 | 0 | 0 | 6 / 4 | 0 |
| Trades | 5 | 0 | 0 | 0 | 0 | 3 | 0 |
| Doctor / nurse / pharmacist | 3 / 2 / 1 | 0 | 0 | 0 | 0 | 3 / 2 / 1 | 1 |
| Civil engineer | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Teacher | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

Outside tech, sales and marketing, and anywhere in Pakistan or the Gulf, the
first visit is empty. No change to matching fixes that.

## What other tools do

None of them has special data for local, non-tech employers:

- **Clay, Apollo, Explee** search LinkedIn-style B2B databases (Clay adds a
  waterfall of 100+ enrichment providers). Strong for tech and sales targets,
  thin for a clinic in Lahore.
- **Boardy, Happenstance** search only their own users' networks (Boardy's
  calls, your Gmail and LinkedIn contacts). Nothing for someone with no network.
- **Exa** searches the open web by entity type (`category: company`), the
  closest of these to local coverage.
- **Jobright** aggregates job boards, US only. **Bayt, Rozee** have no API.

Tools that do cover clinics, schools and contractors get them from three
places: **maps and public registers** (who the employers are), **job feeds**
(who is hiring), and **open-web search** (their websites and careers pages).
This plan does the same, cheapest first.

## The plan

Three layers, each one a sourcing adapter that writes into the existing
opportunity index, so matching, the fit rules and evidence tiers stay as they
are. Only profession words and a city or country cross to sourcing, as today:
never a user id or profile text.

### Layer 1: employer directories (free, any field, no open role)

Who employs people in this field, near them. Shown as a new tier,
**Employer to approach**, below Open role / Likely hiring / Early signal, and
never presented as hiring.

| Source | Covers | Cost, access | Licence |
|---|---|---|---|
| OpenStreetMap (Geofabrik extracts, loaded per country; not the public Overpass server, whose policy forbids app backends) | Hospitals, clinics, schools, universities, engineering and architect offices, hotels, in all five countries | Free, a nightly file per country | ODbL: credit "© OpenStreetMap contributors" |
| Wikidata | Official websites for the larger hospitals, universities and companies (tested: PK 138 hospitals, 63 with a site; SA 84; AE 32) | Free SPARQL, 60 s query limit | CC0 |
| NHS ODS | Every NHS trust and GP practice | Free, no key | OGL |
| NPPES NPI registry | Every US hospital and provider organisation | Free, no key | Public domain |
| Companies House | UK companies by SIC code (construction, engineering, design) | Free key, 600 calls per 5 min | OGL |
| Dubai Pulse (DHA licensed facilities) | About 5.9k Dubai health facilities | Free if the dataset is open: to confirm | Dubai Pulse terms |

Field to place mapping lives next to the field catalogue
(`inroad-api/app/services/career_fields.py`): nursing and medicine to
hospital and clinic, education to school and university, civil engineering to
engineer, architect and construction offices, hospitality to hotel and
restaurant, and so on.

Tested counts: Lahore 229 hospitals; Dubai 131 hospitals and 359 clinics;
Karachi 80 engineering and construction offices. Weakness: few OSM entries
outside the West have a website (8 of 229 in Lahore), which is what layer 3
fixes.

### Layer 2: job feeds (free keys, open roles)

| Source | Countries | Access | Notes |
|---|---|---|---|
| Teaching Vacancies (DfE) | UK (England schools) | Free, no key; 7,796 live jobs, already JobPosting JSON | Fixes teachers in the UK at once |
| USAJOBS | US federal (VA nurses, Army Corps engineers) | Free key | |
| Adzuna | UK, US | Free key | Each job must carry an Adzuna credit and link |
| Jooble | PK confirmed (pk.jooble.org, 9,200+ jobs); AE, SA to test | Free key per country, 100 calls a day | Cached per field and city to stay inside the limit |
| Careerjet | Country sites; PK, AE, SA to test | Free publisher key | Needs the visitor's IP and user agent passed through: check that this is acceptable |
| ReliefWeb | PK and other aid markets | Free, app name must be approved | Health and engineering roles at NGOs |

Not usable without a partnership: NHS Jobs (key plus IP allow-list from
NHSBSA), Bayt, Rozee, GulfTalent, Indeed (publisher API retired).

### Layer 3: websites and careers pages (cheap, paid)

For layer-1 employers with no website: one place or web search to find the
site, then the careers page.

- Search: Serper ($0.30 to $1 per 1,000 searches, 2,500 free) or Exa ($4 to
  $7 per 1,000, $10 a month free). Google Places has the best local coverage,
  but its terms limit caching.
- On the careers page, read the ATS we already support, plus three more that
  are public: SmartRecruiters, Workable and Oracle Recruiting (used by Gulf
  hospital groups). Otherwise read the page's JobPosting JSON-LD, respecting
  robots.txt.
- This also replaces Olostep for discovery where Olostep is out of credits
  (it is returning 402 today).

## What each test person would see

| Person | Today | Layer 1 | Layer 2 | Layer 3 |
|---|---|---|---|---|
| ICU nurse, Lahore or UAE | Nothing | Lahore and Dubai hospitals and clinics to approach | Jooble PK nurse roles; ReliefWeb health roles | Careers pages and open roles of the large hospital groups |
| Civil engineer, Karachi or Dubai | Nothing | A few engineering and construction firms | Jooble PK | The main source: construction firms found by search, then their careers pages |
| School teacher, UK | Nothing | Schools nearby | 7.8k live jobs from Teaching Vacancies | Rarely needed |
| Graphic designer, remote | 7 remote companies | Agencies | Adzuna UK and US, Jooble | Agencies by Exa company search |

## First-visit rule

Home never ends with "nothing fit". If no open role passes the fit rules, it
shows employers to approach in the person's field and place (layer 1), says
plainly that no open role was found yet, and keeps the readiness nudge. If
there are no employers either, it says what was searched and which sources do
not cover that place yet.

## Order and cost

1. Teaching Vacancies and the NHS ODS, NPPES directories: free, no key, a
   day or two each. Fixes UK teachers and gives UK/US healthcare employers.
2. OSM per-country load for PK, AE, SA, UK, US plus Wikidata websites, and
   the Employer to approach tier and first-visit rule in the API and web.
3. Jooble (PK, then test AE and SA), Adzuna, USAJOBS: free keys.
4. Serper or Exa for websites and careers pages, with the SmartRecruiters,
   Workable and Oracle readers: about $1 to $7 per 1,000 searches, cached.

## Decisions needed

1. Approve each source above as a new external service, and who registers the
   free keys (Jooble, Adzuna, USAJOBS, Companies House, ReliefWeb app name).
2. Accept the ODbL attribution and share-alike terms for OSM data.
3. Pick the paid search for layer 3: Serper (cheapest) or Exa (better entity
   search), and a monthly cap.
4. Approve the new evidence tier, Employer to approach, and the first-visit
   rule.
