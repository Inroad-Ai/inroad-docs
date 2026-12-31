# Voice and content

This page sets the voice, microcopy rules and formatting conventions for text in the IntroLee interface. It builds on `docs/product-identity.md` and the voice rule in `CLAUDE.md`, and it uses real strings from `introlee-web` as examples. The same voice applies to error messages, code comments and commit messages.

## Voice

IntroLee speaks like an engineer explaining something to another engineer. It is direct, plain and specific. It does not sell, and it does not apologise more than once.

| We are | We are not |
| --- | --- |
| Direct. We say what happened. | Corporate. No "solutions", "ecosystem", "unlock". |
| Specific. "Found 3 open roles." | Vague. "Great results found!" |
| Calm. "We could not load your overview." | Alarmed. "Oops! Something went terribly wrong!" |
| Honest about limits. "No team page listing people." | Evasive. Hiding that a step found nothing. |
| Respectful of the reader's time. | Chatty. No filler, no jokes at the reader's expense. |

### Words to avoid

Never use these in UI copy, comments or commit messages: leverage, seamless, revolutionize, empower, "AI-powered", cutting-edge, unlock, supercharge, game-changing.

Also avoid "agent", "powered" and "AI" as selling points. The tagline rule in the product identity file is "no AI, agent, powered or revolutionize". Describe what the product does for the person instead.

### Product description to keep consistent

The core copy lives in `docs/product-identity.md`. Do not restate it in new places and let copies drift. Link to it or reuse the strings.

- Tagline: "Get an intro, not a rejection email."
- Three steps: find companies that fit what you want, research the details worth mentioning, send outreach that sounds like you.

### Naming the product

- The product is **IntroLee**. Capitalise the I and the L. Do not write "Introlee" or "INTROLEE".
- "IntroLee" works as a noun ("get an intro", "IntroLee finds companies"). It does not take a verb form. Do not write "introleeing" or "to introlee".
- Use "IntroLee" when the product is the actor ("Inferred by IntroLee"). Use "we" when the team is speaking ("We could not load this company.").

## Principles for microcopy

1. **Lead with the point.** Put what the person needs first. Cut introductions.
2. **Use the person's words.** Say "company", "person", "message", "stage". Do not leak internal terms such as "pipeline run", "dossier v2" or "enrichment".
3. **Say what happens next.** A button says its result. An error says what to do.
4. **Short sentences.** One idea each. Aim for 20 words or fewer. Titles are shorter still.
5. **Sentence case everywhere.** "Complete onboarding", not "Complete Onboarding". The exceptions are proper nouns (Gmail) and the uppercase mono eyebrow, which is styled with CSS from sentence-case text.
6. **Active voice.** "We read 6 pages", not "6 pages were read".
7. **No exclamation marks.** No emoji.
8. **No em dashes.** Use a comma, a colon, parentheses or a new sentence.
9. **Do not blame the reader.** "We could not find that" beats "You entered an invalid domain".

## Buttons and links

- Use a verb and, where it helps, the object: "Save profile", "Send reset link", "Complete onboarding", "Try again".
- Avoid "Submit", "OK" and "Click here".
- Keep it to one to four words.
- A link says where it goes: "Open careers page", not "here".
- A destructive button names the thing: "Delete resume", not "Delete".
- Pairs match: "Sign in" and "Sign out". The interface uses "Sign in", "Sign up" and "Sign out". Avoid "Log in" and "Log out", One link in the landing footer still says "Log in".
- Loading text is a present participle with an ellipsis only when the wait is visible: "Signing out...".

## Labels, hints and placeholders

- A label names the field in two or three words. It is not a sentence.
- A hint states a constraint or the reason we ask: one short sentence under the field.
- A placeholder shows an example format, never the label.
- Optional fields are unmarked. Required fields that block progress carry a required tag.

## Empty states

An empty state is a plain sentence, then the next step if there is one. It distinguishes why it is empty.

| Situation | Example from the app |
| --- | --- |
| Nothing exists yet | "Nothing yet. Decisions appear here once automatic sending is on." |
| Looked and found nothing | "No recent news" |
| Not looked | "We have not read anything recent from them." |
| Source cannot be read | "No job board we can read" |
| Nothing at this stage | "Nobody at this stage." |
| Needs setup first | Title "Finish setting up first", body "Complete onboarding to see your profile here." |

Do not fill an empty state with marketing. Do not use sad faces.

## Error messages

An error says what went wrong in the reader's terms, whether anything was lost, and what to do. Keep it to one or two short sentences.

Structure: **what failed**, then **what is safe**, then **what to do**.

Real examples:

- "We could not load this company. Nothing was changed. Try again in a moment." (`ErrorBlock`, with a "Try again" button)
- "Could not copy. Select the message and copy it yourself." (gives the way around)
- "Your session expired. Sign in again to run this." (says why and the fix)
- "Could not parse this resume." (names the object)

Rules:

- Name the object. "Could not move this company", not "Something went wrong".
- Say "Nothing was changed" when that is true. It is the most reassuring line.
- Offer a retry or a workaround where one exists.
- Do not show raw codes, stack traces or HTTP status text. API error text is shown only if it is written for people.
- Use "could not" in full. Do not use "couldn't" or "can't" in error text.
- Do not stack apologies. "Sorry" is not needed.
- Pick one opening and stay with it. The code today mixes "Could not ..." (about 40 strings) and "We could not ..." (about 20). New copy should use "We could not ..." for page-level problems and "Could not ..." for short inline messages next to a control.
- Field errors are fragments next to the field: "Enter a valid email address."

## Success and status messages

- Say what changed: "Marked as contacted."
- Keep it to one short sentence with a full stop.
- Do not celebrate. "Saved" is enough.
- Progress copy states the action in progress, then the result with a count: "Reading their website" becomes "Read 6 pages". See `research-progress.ts`.

## Naming things in the UI

Use these names consistently. They come from the navigation, badges and components.

| Concept | UI name | Notes |
| --- | --- | --- |
| Landing page after sign in | Home | Route `/overview`. |
| Company search and matching | Discover | |
| Saved companies | Saved | |
| People you may contact | People | |
| Pipeline stages board | Stages | |
| A company's research report | Company page, or "the report" in code | Avoid "dossier" in UI text. |
| Draft and sent outreach | Messages | |
| Third-party accounts | Connections | Route `/integrations`. |
| Goal | Goal | A person can have more than one. |
| Where a fact came from | Source | Shown with a provenance label. |

Provenance labels, exactly as shown: Verified, Public source, Possible signal, Inferred by IntroLee, You told us, Connected account, Unknown.

Pipeline stage labels: Researched, Contacted, Responded, Interviewing, Closed, Rejected.

Contact stage labels: Found, Contacted, Replied, Closed.

Use the same word in the nav, the page title and the button that leads there.

## Dates, times and numbers

All formatting helpers are in `lib/format.ts`. Use them instead of formatting inline.

| Need | Helper | Example output |
| --- | --- | --- |
| A day | `formatDay` | `Nov 10, 2026` |
| A month | `formatMonth` | `October 2026` |
| A date and time | `formatTimestamp` | Short month, day, year and time in the reader's locale. |
| How long ago | `formatRelativeDays` | `today`, `1 day ago`, `3 days ago`, `2 weeks ago`, `3 months ago` |
| Count with a noun | `plural(count, one, many)` | `1 company`, `3 companies` |
| Money | `formatAmountUsd` | `$42M`, `$1.5B`, `$250K` |
| Seconds | `totalTimeSeconds` | `1.62` |

Rules:

- Day-precise and month-precise dates are read in UTC so the reader's time zone never moves them into the wrong day or month.
- Timestamps use the reader's own locale.
- Relative time is for recency. Use an absolute date when the exact day matters.
- Always pluralise correctly with `plural`. Never "1 companies" or "company(s)".
- Show a missing value as plain text ("Not recorded.") or omit it. Do not show "null" or "N/A" in running prose.
- Currency amounts are in US dollars and abbreviated to fit one line. Say the full amount where precision matters.
- Use numerals for counts ("3 roles"). Spell out "one" only in flowing prose.
- Timers are written without a space, as `12s`, in mono.
- Counts in tabs and badges are bare numbers.
- Use `tabular-nums` for numbers that change or line up.

## Truncation

- Truncate names and domains with an ellipsis in lists, and keep the full value reachable (a title attribute or the detail page).
- Never truncate an error message.

## Punctuation and style

- Sentences in body text end with a full stop. Labels, button text and titles do not.
- Use straight, plain punctuation. No em dashes.
- Use "..." or "…" for an ellipsis sparingly, only for work in progress. The code uses both forms today (about 44 three-dot strings against 9 single-character ones). Prefer the single character in new copy.
- Write numbers and domains in mono when they are data (`font-mono`).
- Keyboard keys are written `Ctrl K` in a `kbd` style. The interface shows the Windows and Linux form.

## Spelling

Use American English. One string in the code uses "Licence" (an `aria-label` on a certificate field). That is a stray British spelling. Write "License".

## Checklist before you ship copy

- Could someone skim it in two seconds?
- Does it use the person's words?
- If it is an error, does it say what to do?
- Is it free of banned words, exclamation marks, emoji and em dashes?
- Does it match the names in the table above?
