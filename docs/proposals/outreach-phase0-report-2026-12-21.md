# Outreach engine, phase 0 report

Date: 2026-12-21. Goes with `outreach-engine-2026-12-21.md` and `outreach-integration-contract-2026-12-21.md`.

Phase 0 was meant to measure, baseline and agree. This report says what was done, what could not be done and why, and what changes in the plan as a result.

## 1. Fact coverage: could not be measured yet

The question: for the people our pipelines save, what share has at least one strong, sourced fact to write from? That decides whether the "not enough to write a good email yet" gate works or holds most people back.

**What is available locally:**

| Database | People | Person sources | Drafts | Note |
|---|---|---|---|---|
| `inroad_api_signals` | 40 | table missing (old schema) | 2 | Job seeker people only: 21 employees, 13 executives, 5 founders, 1 HR |
| `inroad_api_final_test` | 0 | 0 | 0 | Empty test database |
| all others | old schema, no `person_sources` table | | | Created before the meet people tables existed |

There is no stored meet people output to measure. Producing some needs one real run, which uses Olostep credits (about 15 per search) and the Gemini free tier. Live use of both is not approved for this work yet.

**What the sourcing code guarantees** (`inroad-sourcing/app/pipelines/people_search`):
- Every person comes with at least one source: a page URL, a kind, a dated `seen_at`, and a `quote` of up to 300 characters.
- For a page, the quote is one sentence copied from the page that contains the person's exact name (`quote_for`, with `name_in_quote` as a gate). Nothing is invented.
- For GitHub, the quote is the name, the bio and up to three repositories.

So a fact always exists and is real. What is unknown is how many are **strong**: a team page line such as "Jane Doe, CTO" is true but weak, while a sentence from a talk or an article is strong. Only a real run shows the mix.

**Decision needed from you:** approve one real meet people run, limited to 2 searches (about 30 Olostep credits, a few Gemini calls), on a disposable database. Until then the strength rule is written and unit-tested on fixtures, and phase 1 ships a read-only coverage report that can be pointed at any database. The ready gate stays off by default, so nothing is held back before the number is known.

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
| One real meet people run (2 searches) for the coverage number | You | The ready gate being switched on. Not phase 1 code |
| `inroad-agents` contract: `message_writer` calls the api's compose, plans may end with an outreach hand-off, approval cards in automatic mode | Owner of the dynamic flow in inroad-agents | Phase 2 agents change |
| Wording of the approval rule for automatic sending | You | Phase 4 |
| Why the follow-up ceiling moved from 2 to 3 | Talha | Nothing (informational) |

## 6. Changes to the plan

1. **The eval harness moves from phase 0 to phase 1 and 2.** It needs the checker and the evidence pack to score anything, so building it first would leave dead code. Phase 1 ships the coverage report and the check rules with tests. Phase 2 ships the golden set and the old against new comparison.
2. **The ready gate ships off by default** until the coverage number exists. Drafts are still written, with the sources listed, and a person with only a weak fact is flagged `thin` instead of held back.
3. Nothing else changes. The send path, queue, bounce brake and ramp stay untouched.
