# Job seeker for every field: proposal, 2026-12-19

Status: proposal, not built. Built so far is in
`docs/architecture/opportunity-index.md` (thin profiles, role fit for any
field, GitHub only for technical targets).

## What other tools ask

- LinkedIn Open to Work: titles, work mode, locations, start date, job type.
- Indeed: languages, education, skills, licences, certifications. Employer
  screeners treat licence, clearance and work authorisation as hard filters.
- Wellfound and Welcome to the Jungle: role and level, salary floor (private),
  remote and timezone, work authorisation, company size, start timing.
- Healthcare (Vivian, Incredible Health): up to 2 specialties, shift, licence
  and where it is valid, certifications (BLS, ACLS, CCRN).
- Hourly and trades (Instawork, Wonolo): certificates checked by staff
  (forklift, food handler), physical and schedule fit, references.
- Data tools (People Data Labs, Apollo) reduce everyone to a function (about
  24) and a seniority level.

Common pattern: show matches first, then ask one thing that visibly improves
them; pre-fill from the resume; hard filters first, then preferences, then
proof.

## Field families and their questions

| Family | Questions (in order) | Proof |
|---|---|---|
| Software, data, IT | stack, domain, remote timezone | GitHub, portfolio, cloud certs |
| Engineering (mech, elec, civil, chem) | discipline, PE/EIT/CEng and where, CAD and simulation tools, industry, site or travel | licence lookup, project portfolio |
| Healthcare | licence and where, 2 specialties, shift, BLS/ACLS/CCRN | licence lookup, cert cards |
| Finance, accounting | area (audit, tax, FP&A), CPA/ACCA/CFA, systems (SAP, NetSuite) | credential registry |
| Sales | segment, deal size, quota, CRM | LinkedIn |
| Marketing | channel, tools, B2B or B2C | portfolio |
| Design | discipline, tools | portfolio (required) |
| Education | level, subject, teaching licence and where | licence lookup |
| Skilled trades | trade, licence level and where, OSHA/welding/EPA certs, own transport, shift | cert photo, work photos |
| Legal | practice area, bar admissions, PQE | bar register |
| Operations, supply chain | area, ERP, Lean/Six Sigma/PMP, shift | certifications |
| Hospitality, retail | shift and weekends, food or alcohol certificate | certificate |
| Transport | CDL class and endorsements, routes | licence |
| Research | field, degree, techniques, publications | Scholar, ORCID |
| Admin, HR, support | function, systems, languages | LinkedIn |

Every family also gets the core: titles, where and how, years, skills,
places to leave out, resume, plus two new core facts: work authorisation or
sponsorship, and start date.

## Design

1. Detect the family from the target title: keyword rules for common titles
   first; then O*NET alternate titles (US, CC BY 4.0) or ESCO labels (EU,
   28 languages, free) mapped by occupation group; then the platform LLM
   picks from the list; below a confidence threshold, one tap "Which best
   describes your field?". Store family, code and confidence on the profile.
2. Profile strength per family: each family has its own checklist and
   points, so a nurse is scored on licence, specialty and shift, never on
   GitHub.
3. Questions: 1 to 3, hard filter first (licence and where), then
   specialty, then tools, then schedule; skip what the resume answers; each
   says what it changes.
4. Evidence slots per family: GitHub for software and research, portfolio
   for design, marketing, engineering, trades; licence and certificate for
   healthcare, trades, legal, finance, education, transport; LinkedIn for
   all.
5. Matching uses the new hard filters where postings state them (licence,
   clearance, sponsorship), and family to pick sources and role words.
6. Sources: the code is field-neutral, the data is not (index coverage on
   2026-12-19: nurse 1 company, civil engineer 0, teacher 0). Healthcare,
   engineering firms, schools and trades post on Workday and iCIMS boards
   and public job feeds; those are the next sources.

## Decisions needed

- New profile fields: family, licences (name, where), certifications,
  specialties, shift, work authorisation, start date. One migration.
- O*NET and ESCO data in the repo (attribution in the app), or the LLM only.
- Which new job sources to add first, and whether any need an API key.
