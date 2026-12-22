# ATS postings in the opportunity feed (2026-12-02)

Owner: intelligence.

Match people against real job postings with real descriptions, and show
on the Opportunities page which technologies a role wants that the person
has, and which it wants that they do not.

## 1. Why

`inroad-intelligence` reads one thing from sourcing: the company signals
feed. Everything it has ever ingested is 128 rows, and 126 of those are
Hacker News hiring lines. A Hacker News line looks like this, in full:

```
Hatch | Staff Backend Engineer | REMOTE (US/Canada, Pacific Time hours) | Full-time
```

It names no technologies, so matching cannot say what the role wants, and
no relevance breakdown can be computed from it. Sourcing's stored evidence
for these signals is 96 to 124 characters: the header line and nothing
else.

Meanwhile sourcing holds 4,553 open ATS postings, 4,361 of them with the
board's own description text, averaging about 6,000 characters. Those name
the stack. No endpoint exposes them, because the ATS section of sourcing's
`CLAUDE.md` deferred a jobs read endpoint "until a consumer exists".
Intelligence is that consumer.

The two populations do not overlap today: 129 domains have Hacker News
signals, 49 have ATS boards, and the intersection is empty. Enriching
Hacker News signals from ATS data would therefore return nothing. ATS
postings have to be a source in their own right.

## 2. Principles

- **Browse is not alert.** The Opportunities page is pull, notifications
  are push. The 3-a-day cap and the 30-day company cooldown exist to keep
  push scarce and stay exactly as they are. Nothing in this proposal
  creates a notification.
- **Silence is not a negative.** Every dimension in this data is partial.
  A posting that does not state its workplace type is not a bad posting.
  Unknown never rejects and is never scored as zero.
- **Every claim is checkable.** A technology is shown only when the word
  appears in the posting. No model, no inference.
- **The profile contract does not change.** Matching uses the seven fields
  inroad-api already pushes and nothing else.

## 3. What the data supports

Measured 2026-12-02 over the 673 open ATS postings whose title names an
engineering role.

| Dimension | Where it lives | Coverage |
| --- | --- | --- |
| Location | `locations` column | 99% |
| Recency | `posted_at` column | 100% |
| Country | `country` column | 92% |
| Technologies | description text | 77% |
| Seniority | title | 65% |
| Years required | description text | 63% |
| Salary | description text | 42% |
| Workplace type | `workplace_type` column | 18% |
| Visa or sponsorship | description text | 16% |
| Employment type | `employment_type` column | 15% |

Nothing is present on every posting. A dimension covered 18% of the time
cannot be a gate: it would reject four postings in five for saying
nothing. This single fact decides the design.

Two things the profile cannot express, so they are not matched here:
salary (no expected-pay field) and needing sponsorship (there is
`excluded_countries`, which is the opposite question). `work_preference`
already carries `relocation`, which is the nearest available signal and is
used by the place gate.

## 4. Reading postings in

Sourcing gains `GET /v1/jobs/feed`: open postings across every company,
oldest seen first by `(first_seen_at, id)`, cursor or `since`, each item
carrying the board's description. Same `signals:read` scope as the
register discoveries feed, so no new scope or setting.

Intelligence gains a `postings` package and an `intel.postings` table: the
public posting fields as sourcing holds them, keyed by `job_id`. Separate
from `opportunities` because a posting is not a signal. It has a place, a
contract and a description; forcing it into the signal shape would lose
the fields this proposal needs.

Ingest runs in the existing cron, re-reading a 15 minute lookback, and a
re-read replaces what was stored because a board revises a job in place.
**Postings are stored and never passed to `match_new`.** That is what
keeps notifications unchanged.

## 5. Gates

Each posting is tested against the person. The first failure rejects it
and no score is computed.

| Gate | Profile | Posting | Rule |
| --- | --- | --- | --- |
| Role | `target_roles` | title | the title's role family must overlap a target role's family |
| Place | `location`, `work_preference`, `excluded_countries` | `country`, `locations` | the person must be able to take the role where it is |
| Level | `years_experience` | seniority word in title | the title's level must be reachable at those years |

Role uses families, not the word-share rule the alert path uses. "Backend
Engineer" should match "Staff Backend Engineer, Database Automation";
demanding half the target role's words in the title is the strictest part
of the alert path and too strict for browsing.

Place reads the **structured** `country` and `locations` columns, not the
description prose. `matching/fit.py`'s `place()` regexes prose because a
Hacker News header is prose; ATS postings keep location in fields, and
those fields are better. Measured: a correct role-and-level match still
failed the prose rule on all three sample postings because the marketing
copy never named a city, while the columns said "Bellevue, Washington; San
Francisco, California".

**A gate whose posting field is absent passes.** Silence is not a
rejection.

## 6. Score

Only survivors are scored, 0 to 1.

| Signal | Weight |
| --- | --- |
| Technology overlap with the person's skills | heaviest |
| How recently the posting was first seen | small |
| Workplace type matches the person's preference, where stated | small |
| A company the person saved | small bonus |

The score is computed over the signals the posting actually states and
normalised across those, so a posting that never mentions a workplace type
is not dragged down for it.

Four details were settled by measuring against the 673 stored engineering
postings rather than by argument, and each corrects something that looked
reasonable on paper:

- **A saved company is added on top, outside the division.** Inside it,
  every company the person had not saved lost a tenth of its score for no
  fault of its own: a bonus behaving as a penalty.
- **The technology share is shrunk by two notional unmet technologies**,
  so 1 of 1 scores 0.33 and 5 of 5 scores 0.71. Unshrunk, a posting naming
  a single technology the person happened to have outranked one naming
  five and matching all five.
- **A posting naming no technology is marked unstated and ranked below
  everything that could be assessed**, rather than scored. Leaving the
  dominant signal out of the division inflated what remained, and a recent
  posting that said nothing about its stack scored 1.00. Capping those
  instead was worse: the cap became a floor and they still outranked real
  partial matches.
- **A floor plus ranking, not a fixed threshold.** One threshold does not
  work across people. At 0.5 an infrastructure profile saw 23 results and
  a Python and Django profile saw none, because the floor interacts with
  how common a person's skills are in the corpus. At a floor of 0.35 the
  same three test profiles saw 15, 30 and 78. The score stays internal;
  what the person reads is the count.

Salary is displayed where stated and never scored, because there is
nothing in the profile to compare it against.

A posting's technologies are worked out once, when it is ingested, and
stored on the row. They do not depend on who is reading, and computing
them per request cost 19ms a posting: 35 seconds for one page, over the
API's ten second timeout. Stored, the same read takes about a second and
does not slow down as users are added.

## 7. What the person sees

The relevance breakdown is the point of the feature and is shown on the
row:

```
Senior Full-Stack Engineer      Builder        4 of 7
  have: Docker, JavaScript, PostgreSQL, React
  gap:  Kubernetes, Node.js, TypeScript
```

**Counts, not a percentage.** Ranking a trial run by percentage put
single-technology postings at the top on 100%: 29 of 521 postings name
only one technology, and "1 of 1" tells the reader the posting barely said
anything where "100%" misleads them. This is also the shape LinkedIn's
Skills Match uses.

A posting that names no technology shows "not stated" rather than a zero.
That is 23% of engineering postings.

Technologies come from a curated vocabulary of 54 entries with their
aliases (`golang`, `k8s`, `postgres`), matched as whole words. Names that
are also ordinary English (Go, Swift, Spark, Rust) count only when another
technology appears within 80 characters: naive matching found "Go" in 214
postings, mostly from phrases like "go to the conferences" and "go-live
coordination", and the proximity rule brings that to 176 with spot checks
reading "Python, Bash, or Go" and "backend languages: Go/Golang". The
vocabulary is the one place a skills taxonomy such as ESCO would later
replace.

## 8. Near misses

A posting that fails **exactly one** gate and would otherwise have scored
well is kept and shown with the reason, apart from the matches:

```
Staff Backend Engineer (Go)     GitLab      close, but remote in US and Canada only
```

A near miss is scored like any other posting and has to clear the same
floor, so a role the person could not take and would not have wanted
anyway stays out. Postings that fail two or more gates are never shown.

The response also carries how many postings were considered and how many
passed every gate, so a short page can account for itself instead of
looking broken.

This matters because strict gates on this data can empty the page. A
person in Lahore with remote-only preference fails the place gate on all
three sample postings, correctly: they are remote within North America. An
empty page should say "12 roles matched your target but none were open to
your location", not show nothing.

## 9. What changes where

- **inroad-sourcing**: `GET /v1/jobs/feed`. Read-only, no schema change.
- **inroad-intelligence**: the `postings` package, `intel.postings`, the
  technology vocabulary, the gates and score, and
  `GET /v1/opportunities/{user_id}`. It reuses the `matches:read` scope
  rather than adding one, since it reads what intelligence worked out for
  a user and a new scope would mean changing what inroad-api asks for. A
  user with no snapshot is a 404: intelligence holds snapshots only for
  people who opted in.
- **inroad-api**: a route the browser may call, passing the ranked list
  through. No new storage.
- **inroad-web**: the Opportunities page reads that route instead of
  `/api/notifications`, and renders the breakdown.

## 10. How we know it works

- Coverage: the share of stored postings that pass all gates for a real
  profile, and the share of those with a technology breakdown. Measured
  before the threshold is fixed.
- The page shows real postings for a real profile, with a breakdown whose
  technologies can be found in the posting text by hand.
- Notifications are unchanged: the count of matches created per day does
  not move.

## 11. Decisions (2026-12-02)

- Gates then score, with rejection at the first failed gate.
- Three gates: role family, place, level. Silence passes.
- Role matches on family, not on the alert path's word share.
- Technology overlap carries the heaviest weight in the score, and the
  breakdown is shown to the person.
- The profile contract is unchanged, so salary and sponsorship are not
  matched.
- Reasons are shown for near misses only, not for every rejected posting.
- A floor with ranking rather than a fixed threshold, because one
  threshold does not hold across people with different skills.
- Postings naming no technology rank below every posting that could be
  assessed, instead of being scored or capped.
- The ranked read reuses the `matches:read` scope.
- Notifications, the daily cap and the company cooldown are untouched.

## 12. Not in this proposal

- Matching on salary or on needing sponsorship. Both need new profile
  fields from inroad-api.
- Turning ATS postings into notifications.
- Enriching Hacker News signals from ATS data. There is no overlap to
  enrich from yet; running discovery over Hacker News companies would
  create it, and that is its own piece of work.
- Embeddings, a learned ranker, or adopting ESCO. The vocabulary is the
  seam where a taxonomy would go.
