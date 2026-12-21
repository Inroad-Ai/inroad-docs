# Outreach engine, phase 0 report

Date: 2026-12-21. Goes with `outreach-engine-2026-12-21.md` and `outreach-integration-contract-2026-12-21.md`.

Phase 0 was meant to measure, baseline and agree. This report says what was done, what could not be done and why, and what changes in the plan as a result.

## 1. Fact coverage: measured on real searches

The question: for the people our pipelines find, what share has at least one strong, sourced fact to write from? That decides whether the "not enough to write a good email yet" gate works.

**How it was measured.** The local databases have the old schema and no stored meet people output, so three real searches were run in-process through the sourcing people search (`_pipeline(...).run(...)`, no database writes) with the real Olostep and Gemini keys. What the search returns is exactly what the api stores as `person_sources`.

| Search | Brief | People | Sources |
|---|---|---|---|
| A | Founders of early-stage AI startups, anywhere | 4 | 4 article pages |
| B | Open source maintainers of Python web frameworks (GitHub path, no Olostep) | 9 | 9 GitHub profiles |
| C | Engineering leaders at Series A SaaS companies, London | 10 | 1 event page, 9 GitHub profiles |

Cost: 140 Olostep credits for A and C (70 each), 0 for B, plus one 15 credit key check. About 66 to 90 seconds per search. One of about six Gemini calls failed in each of A and C (the search still finished). Raw results are kept outside git, in `~/inroad-backups/outreach-phase0-runs/`. They are real people's public data, so they are not committed, and the golden set will be anonymised.

**Strength rubric** (what phase 1 will implement in code):
- **3, strong:** names a specific piece of work or an item about them (a repository with real following, a named talk, post or episode with its topic).
- **2, usable:** a specific item exists but only its title or a short bio shows (an interview title, an event title, a bio with a role and an employer).
- **1, thin:** only a generic bio or a title line ("Software engineer, SaaS builder").

| Search | Strong (3) | Usable (2) | Thin (1) |
|---|---|---|---|
| A, AI founders | 0 | 4 | 0 |
| B, maintainers | 6 | 2 | 1 |
| C, London leaders | 1 | 3 | 6 |
| **All 23** | **7 (30%)** | **9 (39%)** | **7 (30%)** |

**So 70% of people have a usable or strong fact, and 30% have a strong one. 30% are thin.**

What the data shows beyond the headline:

1. **Web page quotes are page titles, not content.** In A and C every web result's `quote` is the page title ("<Name> (<Company>): Founder Interview | <site>", "Live Q&A with <Name> (CTO @ <Company>)", "Lessons for early-stage AI founders from <Company> CEO <Name>"). It proves the person did an interview, a podcast or an event, which is a real and checkable hook. It does not say what they said. A draft can honestly say "I saw your interview on X". It cannot discuss what was in it.
2. **No team page people appeared.** All three searches returned zero companies and zero `company_site` sources. The team-page-first design did not produce anyone for these briefs.
3. **GitHub quality varies by brief.** For maintainers (B) the bios and repositories are strong. For "engineering leaders in London" (C) the nine GitHub people are mostly junior or generic profiles, one says "Open to Global Opportunities". That is a **fit** problem for the api's scoring step, not a fact strength problem. It means "thin" and "not the right person" must stay separate checks.
4. **Gemini and Olostep reliability.** Olostep first answered 402 `usage_limit_reached` (the key had no credits), which made all four searches fail quietly with "Web search did not answer this time". A key swap fixed it. The pipeline's note was accurate but easy to miss, so the compose step should surface "research failed" separately from "no strong fact".

**Decisions from the numbers**
- The ready gate **passes strength 2 or more** (70% today). Strength 1 becomes status `thin`: a draft is still produced but it is marked, lists its source, and is not eligible for automatic sending. The gate therefore ships on, not off.
- **Raise the facts, not only the gate.** The biggest lever is a longer excerpt from the page than a 300 character title. That is a sourcing change (`PersonSource` would carry a short surrounding passage, within the existing "never invent, quote exactly" rule). It needs your approval and a contract update on both sides, so it is listed as a phase 1 option, not assumed.
- Automatic sending requires strength 3, or strength 2 with a confirmed role match.

## 2. Baseline: what today's drafts look like

The only real stored drafts are two rows from `inroad_api_signals`, job seeker, email and LinkedIn for the same person (a company founder). A thin sample, but it already shows the problems the plan targets.

Email, quoted: "I see a chance to **streamline** your reporting processes. My experience with TypeScript and React in building web applications **positions me to enhance** the workflow ... making implementation smoother. I can share insights from my previous role where I **significantly improved application performance**."

| Finding | Rule that would catch it |
|---|---|
| "streamline", "positions me to enhance", "I see a chance to" | Banned phrase list (advert and AI tells) |
| "significantly improved application performance" names no project and no number | Unsupported claim check: it must trace to a stored fact (a career story or a work history line) |
| The email says "your reporting processes", but the facts are that the company does radiology AI. The link is the sender's guess | Angle and ask must come from a fact, not a guess |
| LinkedIn message repeats the email's hook (rising patient volumes, in both) and ends "I'd love to connect and discuss how I might contribute" | DM uses a different fact. "I'd love to" is banned |
| Same sign-off ("Regards,") and the same opt-out sentence as every email from every user | Varied shape, sign-off and opt-out wording, within the legal minimum |
| The subject, "Improving Reporting for Radiology AI", reads as a pitch headline | Subject rules (short, specific to them, no pitch) |

The full baseline needs more drafts than exist. It will be produced from the golden set in phase 2, with the same checks run on old and new output.

## 3. The numbers already in the send guard

From the pull request that added them (#134, Talha) and the current settings:

| Rule | Value in #134 | Value now | Matches our research |
|---|---|---|---|
| Ramp (cap in the first 7 and 14 days) | 10, 20, then 30 | same | Yes, same as the research framework (10 new a day, 20 total) |
| Gap between sends | 120 s | same | No research number. Treated as a floor |
| Bounce brake | 2 of the last 20 sends, in 7 days | same | Stricter at small volumes than the 2 percent over 50 in our notes |
| Follow-ups | `followups_max` 2 | **3** | #134 matched our "2" default. Raised to 3 later by `f6b7cde` ("Make the follow-up cadence match the send limit", #162) |
| Contact window | 30 days | same | Ours adds a 90 day cool-off for the same person |

The values in #134 were not given a source in the pull request, but they agree with the research already in the repo, so they are kept. One question for Talha: why the ceiling moved from 2 to 3. The governor makes it a ceiling in any case.

## 4. Reads completed

- **Cold-email skill scripts** (`deliverability_checker.py`, `subject_line_scorer.py`, MIT, standard library only). Rules worth porting into our checker, with their wording and thresholds adapted and credited in a comment: unrendered merge tags, a fake "Re:" on a first touch, a self-focused opener pattern list ("I hope", "my name is", "I came across", "I wanted to"), a spam phrase list, a call-to-action pattern list for counting asks, a link and image count, a keyboard-run and placeholder-word check, an acronym-aware shouting check. Not ported: the postal address and bulk-sender header rules (they concern bulk senders and our mail goes from the user's own Gmail one at a time).
- **How replies are detected:** `reply_tracking.check_replies` reads Gmail thread headers every 30 minutes through `gmail_api.thread_activity`. A reply marks the person `replied`. A bounce marks the person `bounced` and counts toward the brake. Both stop waiting sends. Auto-replies are ignored. Message bodies are never read.
- **How intelligence output reaches the api:** `opportunity_sync` copies matches from inroad-intelligence into notifications for opted-in users. The evidence adapter in phase 1 can read those stored rows. Nothing changes in inroad-intelligence.

## 5. Agreements still needed

| Item | Owner | Blocks |
|---|---|---|
| Longer page excerpt per person in sourcing (section 1) | You, then the sourcing owner | A stronger writer. Not needed for phase 1 |
| `inroad-agents` contract: `message_writer` calls the api's compose, plans may end with an outreach hand-off, approval cards in automatic mode | Owner of the dynamic flow in inroad-agents | Phase 2 agents change |
| Wording of the approval rule for automatic sending | You | Phase 4 |
| Why the follow-up ceiling moved from 2 to 3 | Talha | Nothing (informational) |

## 6. Changes to the plan

1. **The eval harness moves from phase 0 to phases 1 and 2.** It needs the checker and the evidence pack to score anything, so building it first would leave dead code. Phase 1 ships the strength rubric, the coverage report and the check rules, with tests. Phase 2 ships the golden set (anonymised from the three runs above plus synthetic cases) and the old against new comparison.
2. **The ready gate ships on**, at strength 2 or more, with a `thin` status below it (section 1).
3. **A research failure is its own status,** separate from "no strong fact".
4. **New open decision:** keep a longer page excerpt per person in sourcing (section 1, point 1).
5. Nothing else changes. The send path, queue, bounce brake and ramp stay untouched.
