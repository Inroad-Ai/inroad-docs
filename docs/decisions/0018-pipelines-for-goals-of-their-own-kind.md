# ADR 0018: Pipelines for goals of their own kind

Status: Accepted

## Context

A `general` goal fits none of the four journeys: freelance clients, a pilot partner, a buyer for a business, choosing a degree. It ran one generic company search and some research sessions. Nobody was looked for, nothing could be written, and a goal Introlee does not serve, such as filing a visa application or finding where someone lives, was researched as if it did.

The four journeys each have a pipeline written in code. A general goal has no such pipeline, because what it needs is only known when it is read.

## Decision

- **The model describes the goal, and code builds the plan.** One structured call (`app/planner/journey.py`, `general_journey.md` in `introlee-agents`) returns the kind of help needed, what counts as a good result, up to two kinds of company to search, who to write to, and research objectives. Code turns that into a plan of catalogued agents with the stages the other journeys have: search, judge, save, find people, write.
- **What Introlee does not do is a list in code.** The model names the kind of help from a fixed set. `app/journeys/limits.py` decides whether it is served and holds the words shown. A goal that is not served gets research sessions only, which may list a firm or an adviser a public page names. No company or people search runs and no message is written. A goal about a private person, or meant to harm, gets no plan at all.
- **Each goal that is not served is counted.** The log line `journey.unserved` carries the kind of help and the plan id, never the goal's words.
- **People come from the meet people search.** `introlee-agents` opens a meet people run on the general goal with the words it wrote. The people are scored, checked and looked up like anyone met, so the same rules decide who can be written to.
- **Every message on a general goal waits for the person,** also when their sending mode is automatic. The journey's spec sets `always_ask`.
- **A failed model call runs the default plan:** research in the goal's own words, with no people search.

## Consequences

- A new kind of goal needs no code. A new kind of help is served by taking its line out of the list.
- The quality of the plan depends on one model call. `introlee-agents/evals/journeys/` runs 17 invented people through it and checks what each gets.
- A goal's people search depends on live web search. Without it the run reports that the people search did not finish and keeps the rest.
- A person with no public address is listed but not written to until their address is looked up.
- Merge order: `introlee-api`, `introlee-agents`, `introlee-web`, `introlee-docs`.

## Alternatives

- **Let the model write the plan.** The planner already does this for the four journeys, starting from a tested default. With no default to start from, the model has to choose agents, order and briefs at once. A description is easier to check, and a wrong one still gives a valid plan.
- **Generate a new journey per kind of goal.** Each would need its own screens, settings and tests before anyone knows whether people want it. The counts of general goals show which ones deserve that.
- **Let the model say whether we serve a goal.** Rejected: the answer would change between runs, and it is a product decision.
- **Follow the person's sending mode.** Rejected for now: the words a general goal is written from are the model's reading of it, so a person checks each message.
