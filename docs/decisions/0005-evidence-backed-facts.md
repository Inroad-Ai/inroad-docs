# ADR 0005: Every extracted claim carries verified evidence

Status: Accepted

## Context

IntroLee shows people a dossier about a company: what it does, its products,
leaders, engineering stack, and hiring. Much of that is produced by a language
model reading crawled pages. Models invent plausible details. A user who
writes to a founder based on an invented fact is worse off than one who had
no dossier.

## Decision

A fact is stored only with evidence, and the evidence is checked by code, not
by the model.

- The extraction schemas require evidence quotes for each fact, product,
  and leader (`app/extraction/schemas.py` in `introlee-sourcing`).
- A deterministic verifier (`app/domain/evidence.py`) checks that each
  quote is a verbatim substring of the specific source chunk, after
  whitespace and Unicode normalization and nothing more aggressive. A quote
  that is not present is rejected, and a fact left without verified evidence
  is not persisted.
- Facts and their excerpts are written atomically with the run's completion.
  Each excerpt records the source document, chunk, and character offsets, so
  the interface can show the quote and link back to the page.
- The verifier proves presence, not meaning. A quote that exists but does not
  support the claim would pass. The design says so explicitly and relies on
  defense in depth: separate roles for trusted instructions and untrusted page
  text, untrusted-content framing in the prompts, and a model call with no
  tools to act on injected text.
- Each run has a call budget for model requests, reserved before each call,
  so a refused call is never sent.
- Missing data is shown as unknown ("Not researched", "Could not tell"),
  never as a negative claim. Coverage is reported per category.
- The same principle applies downstream: outreach drafts only use stored,
  sourced facts, and refuse to draft when there is none (ADR 0012).

## Consequences

- Positive: invented quotes cannot become stored facts.
- Positive: users can check every claim against its source.
- Positive: unknown is a first-class state, so the interface never presents
  absence of evidence as evidence of absence.
- Negative: recall drops. Facts the model paraphrases rather than quotes may
  be discarded.
- Negative: verbatim matching can reject quotes broken by page formatting.
  Normalization is kept minimal on purpose, since looser matching weakens the
  guarantee.
- Negative: a semantic check is not provided. Presence verification does not
  stop a misleading but real quote.

## Alternatives considered

- **Trust the model's output with a confidence score.** Scores from the model
  are not calibrated against the source text and do not catch invented
  quotes.
- **A second model as verifier.** Adds cost and latency and shares failure
  modes with the first model. Left out in favor of a mechanical check.
- **Show unverified facts with a warning label.** Users tend to ignore labels,
  and downstream features such as drafting would still consume the claim.
