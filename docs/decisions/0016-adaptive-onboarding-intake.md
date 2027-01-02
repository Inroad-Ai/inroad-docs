# ADR 0016: Adaptive onboarding intake

Status: Accepted

## Context

Onboarding asked two fixed questions and sorted each person into one of four journeys. A person who wrote something unclear, or whose goal fits none of the four, was sorted into a wrong path or given no way forward. The lookup that runs on signup finds little for people without a GitHub account or a work address, and it gave no signal of how sure it was.

## Decision

- **A short conversation replaces the fixed questions.** A model reads each answer into a profile card and proposes the next question. Code decides everything else: whether the card is ready, which question may be asked, when to stop, and how it ends.
- **A value is kept only with a quote.** A slot is filled only when a quote of the person's own words, found in their newest answer, supports it. Facts from the lookup carry a basis (`told`, `verified`, `likely`, `guess`), and a `guess` never skips a question.
- **At most four questions.** A question must target an open slot not asked before, stay short, and avoid personal topics. Otherwise a plain template question is used.
- **No silent default.** An unsure ending lists two or three paths with a reason each. The unclear case in the path screen no longer falls back to Job seeker.
- **Intake has its own Gemini key and model.** It never resolves a user's key, so its spend and quota are separate. Without the key, or on any error or limit, the web shows the two fixed questions. Onboarding never blocks on it.
- **The API owns the card.** `introlee-api` stores the card on the onboarding draft, enforces the per-person limits and answers `fallback` instead of an error. `introlee-agents` is stateless for this route.
- **The model is to be chosen by a benchmark.** `introlee-agents/evals/intake/` runs invented people through the real loop on several models and scores the path, the card, the question count and how often a template question had to replace the model's own. The benchmark has not been completed, so the default model is not yet backed by results.

The detail is in [onboarding-intake.md](../architecture/onboarding-intake.md).

## Consequences

- A person with no public footprint gets the same conversation as anyone else.
- One model call per answer, two to four calls per person, on a platform-paid key. The per-person limits bound the spend.
- The first screen depends on a model, so the fixed questions stay as a permanent fallback.
- Merge order: `introlee-agents`, `introlee-api`, `introlee-web`, `introlee-docs`.

## Alternatives

- **A fixed decision tree.** Cheaper and predictable, but it fails for goals nobody planned for, which is the case this decision exists for.
- **Let the model decide when to stop.** Rejected: models ask too many or too few questions, and the limit has to hold.
- **Use the user's own key.** Rejected: the person has not added one yet at this point in onboarding.
