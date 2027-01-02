# Onboarding intake

How the first screen learns who a new person is and what they want. It is for engineers working on onboarding in `introlee-web`, `introlee-api` and `introlee-agents`.

Intake is a short conversation. A model reads each answer into a small profile card and proposes the next question. Code checks every quote, every question and decides when the conversation ends. When intake is off or unavailable, onboarding shows its two fixed questions.

## Flow

```
answer -> introlee-web -> POST /api/onboarding/intake/turn (introlee-api)
                           |  loads the draft's card, adds facts with a basis
                           v
                     POST /v1/intake/turn (introlee-agents), one model call
                           |  updates the card, proposes a question and a path
                           v
              code in agents: check quotes, check the question, ready or not
                           |
        question to ask  <-+->  ending: confident, assumed or options
```

`introlee-api` keeps the card and the person's answers on their onboarding draft, so a reload or a step back picks the conversation up where it was. `introlee-agents` stores nothing. The browser never sees the quotes, only each value and how it is known.

A finished conversation can be rewritten. The web shows everything the person wrote in one box, and sends the edited text with `restart: true`. The API drops the stored card and ending and reads the new text as a first message. If nothing changed, the web keeps the ending it has and makes no call.

## The profile card

| Slot | Meaning |
|---|---|
| `situation` | What they do now |
| `goal` | What they want in the next months, in their words |
| `field` | The industry or area |
| `place` | Where they are or want to work |
| `constraints` | Timing or anything else they volunteered |

Only `situation`, `goal` and `field` are always asked about. `place` is also asked about when the path is job seeker, with choices such as remote, hybrid and open to relocating. `constraints` is never asked, only kept when volunteered.

Each filled slot has a value and a basis:

| Basis | Meaning |
|---|---|
| `told` | The person wrote it in this flow, and a quote of their words is stored |
| `verified` | The person confirmed it, or the source is one they connected |
| `likely` | One source with a strict identity match, such as a GitHub account matched by email |
| `guess` | Inferred. Never used to skip a question |

A model may fill a slot only with a quote that appears in the person's newest answer as whole words, ignoring case and spacing. Text in scripts that do not put spaces between words, such as Chinese, Japanese, Thai and Khmer, is matched character by character. Korean is too, because particles attach to words. Code drops any update whose quote is missing. When the person has not said what they do, one job title (their role, or else the latest title on their resume) and their employer stand in for `situation`, if the lookup's basis is `likely` or `verified`.

## What code decides

| Decision | Rule |
|---|---|
| Ready | `situation`, `goal` and `field` are filled with basis `told`, `verified` or `likely` |
| Question limit | 4 questions. The opening message does not count |
| Which question | The model's, when it asks about an open slot not asked before, is at most 140 characters, contains a question mark, has at most 6 choices of 40 characters or fewer, and mentions no banned topic. Otherwise a plain template question for the first open slot |
| Banned topics | Age, health, religion, family, nationality, ethnicity, politics and similar personal traits are never asked. Words that also name an industry, such as health tech or family business, are blocked only when the question is about the person |
| Ending | `confident` when the card is ready and the path confidence is high. `assumed` when the path confidence is medium, or the card is incomplete after the last question. `options` when the input is unclear or the confidence is low: two or three paths, each with a reason, and no default |

The path is one of `job_seeker`, `founder`, `explore`, `meet_people` or `general` (with a short label). The model proposes it, and the person can pick another.

## Model and key

Intake uses its own Gemini key and model, set in `introlee-agents` (`INTAKE_GEMINI_API_KEY`, `INTAKE_GEMINI_MODEL`). It never resolves a user's own key, because the person has not had the chance to add one. With no key configured, the agents route answers 503 and `introlee-api` tells the web to use the fixed questions. See [configuration.md](configuration.md).

## Limits and fallback

| Limit | Setting | Default |
|---|---|---|
| Conversations started per person per 24 hours | `INROAD_INTAKE_SESSIONS_PER_DAY` | 3 |
| Model calls per conversation | `INROAD_INTAKE_MAX_TURNS_PER_SESSION` | 8 |
| Turns per person per hour | policy `ONBOARDING_INTAKE_PER_USER` | 30 |

The route always answers 200 once the request is valid. `fallback: true` means the web shows the two fixed questions. It is set when the flag `INROAD_INTAKE_ENABLED` is off, there is no draft, a limit is reached, or agents is unavailable or returns an error. A finished conversation returns its stored ending without a model call, unless the request says `restart`.

A conversation is counted against the daily limit once, when its first turn starts. Retrying after a failure, or restarting with edited text, does not count again. Restarted turns do count toward the calls per conversation and per hour.

## Data kept

The answers, the card, the pending question and the ending live on `onboarding_drafts` and are deleted with the draft. Answers, cards and quotes are not logged.

Each turn sends agents the card, the new answer, the pending question and a short list of facts with their basis: role, company and location from the draft, plus the latest job title and up to eight skills from the resume. Links and contact details are never sent.

## Where the code is

| Part | Path |
|---|---|
| Card, rules, agent, prompt | `introlee-agents` `app/agents/intake/`, `app/prompts/intake.md` |
| Agents route | `introlee-agents` `app/intake/router.py` |
| Intake model choice | `introlee-agents` `app/llm/intake_choice.py` |
| API route and state | `introlee-api` `app/routers/onboarding.py`, `app/services/onboarding/intake.py`, `intake_state.py`, `basis.py` |
| Web step | `introlee-web` `components/composed/onboarding/StepIntake.tsx`, `lib/onboarding/intake.ts` |
| Benchmark across models | `introlee-agents` `evals/intake/` |
