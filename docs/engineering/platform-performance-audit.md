# Platform performance audit, January 2027

What made Introlee slow, what was changed, what it measured before and after, and what is still open. Measured on 2 January 2027.

**How to read the numbers.** Each table says where it was measured.

- *Local* means one laptop with made-up data: 211,100 companies and 422,200 people over four accounts, with 100, 1,000, 10,000 and 100,000 companies. Good for comparing before and after, not a promise for production.
- *Live* means the real site, opened from Pakistan with a few light requests. No load test was run on production.
- p50 is the middle request, p95 the slow one in twenty.

## A. Summary

| Cause | Effect | Change |
| --- | --- | --- |
| Lists waited for funding labels from sourcing, holding a database connection | The Jobs list took 2.4 to 3.1 s on the live site on a first load, and 0.45 to 0.65 s on reloads | Labels come from the last read and refresh in the background. A list waits at most 0.3 s (api 272) |
| Every screen waited a fixed 300 ms, and the menu, page and panels each asked for the same things | 14 to 27 API calls to open one page | The fixed wait is gone and each thing is read once (web 305) |
| Lists sorted and counted every saved row to show one page | Time grew with the account | Five indexes and no needless counts (api 271) |
| Replies were not compressed | 100 jobs were 172 KB on the wire | Compressed, 11 KB (api 272) |
| Messages in Meet people drew itself again without end | 98% processor use, and menu clicks did nothing | Fixed in the shared paging hook (web 304) |
| The goal report passed one database parameter per person | Error 500 above 32,767 people | One array parameter (api 271) |
| Distance | One round trip from Pakistan to the API is about 140 ms, and a new connection about 430 ms | Not changed, see G |

The 3 second wait fits the time limit of the funding read, and it went away on the reloads that followed, when that answer is kept. That is the likely cause, not a proven one, because the live logs were not read.

## B. API response times

Local, p50 in ms, before and after. Each side ran twice, the better run is shown. "After" includes both API pull requests.

| Endpoint | 1,000 | 10,000 | 100,000 | Queries |
| --- | --- | --- | --- | --- |
| Jobs list, last updated, 100 rows | 7.7 to 9.6 | 13.4 to 8.0 | 79.8 to 11.4 | 3 to 3 |
| Jobs list, best fit, 6 rows | 4.7 to 4.4 | 13.4 to 3.7 | 84.2 to 7.7 | 3 to 3 |
| Jobs list, one stage | 4.3 to 4.9 | 12.5 to 5.5 | 99.0 to 24.4 | 3 to 3 |
| Jobs search | 8.0 to 6.0 | 28.6 to 18.3 | 253.1 to 167.9 | 3 to 3 |
| Jobs list, newest added | 5.0 to 5.8 | 11.8 to 15.3 | 83.0 to 123.1 | 3 to 3 |
| Jobs list, posted date | 5.5 to 7.3 | 17.8 to 17.2 | 116.1 to 163.5 | 3 to 3 |
| Overview counts | 4.2 to 4.1 | 17.1 to 12.1 | 234.3 to 117.6 | 2 to 2 |
| Overview insights | 16.8 to 12.8 | 23.9 to 21.2 | 107.3 to 13.3 | 9 to 8 |
| People list, 100 rows | 15.1 to 12.2 | 38.5 to 23.9 | 517.9 to 280.5 | 5 to 5 |
| Today | 48.4 to 37.0 | 68.4 to 47.7 | 664.8 to 433.5 | 20 to 14 |
| Messages | 10.0 to 10.6 | 47.4 to 34.1 | 158.3 to 136.1 | 2 to 2 |
| Report | 21.1 to 13.5 | 183.2 to 100.8 | error 500 to 1928 | 3 to 3 |

p95 in ms at the larger sizes:

| Endpoint | 10,000 | 100,000 |
| --- | --- | --- |
| Jobs list, last updated, 100 rows | 24.9 to 10.3 | 85.3 to 12.8 |
| Jobs list, best fit, 6 rows | 25.9 to 4.4 | 88.0 to 11.8 |
| People list, 100 rows | 52.7 to 26.7 | 688.6 to 320.0 |
| Overview counts | 207.5 to 15.6 | 293.9 to 180.9 |
| Today | 78.2 to 56.1 | 734.6 to 569.8 |
| Messages | 247.0 to 198.6 | 194.4 to 403.2 |

**What did not improve.** "Newest added" and "posted date" can be about 40 ms slower at 100,000 rows, because Postgres sometimes picks the best fit index for them. Messages did not improve at 100,000, and its p95 was worse in these runs. At 1,000 rows most differences are noise.

**Against the targets.** API p95 under 300 ms is met up to 10,000 rows for every endpoint above, locally. At 100,000 rows, the people list, Today, Messages and the report still miss it. They read every row of the account to work out their answer, so they need a stored summary, not an index.

## C. Indexes

Migration `c6e2f9a41d83` in `introlee-api`. Time is the list query alone, from `EXPLAIN ANALYZE`, in ms at 1,000, 10,000 and 100,000 rows.

| Index | For | Before | After |
| --- | --- | --- | --- |
| Companies by goal and last update | Jobs list, default order | 0.36, 3.0, 44 | 0.03 |
| Companies by goal, stage and last update | One stage | 0.14, 1.5, 9.5 | 0.02 to 0.05 |
| Companies by goal and best fit | Home and best fit order | 0.83, 6.1, 68 | 0.05 |
| People by goal and last update | People list | 2.2, 26.5, 216 | 0.12 |
| People by goal, stage and last update | One stage of people | 0.43, 6.2, 92 | 0.04 |

Writes showed no measurable change. The five take about 103 MB in the test data.

Tried and left out: an index for "newest added", one for notifications, one for drafts, and trigram search. None gained enough to pay for itself. `companies_user_goal_idx`, `people_user_goal_idx` and `companies_user_stage_idx` may no longer be needed. Check their use in production before removing any.

## D. API requests per page

Local, first visit, 1,000 companies, production build, 150 ms of added network delay. Single runs, so small time differences are noise. The number of calls is exact.

| Page | API calls | Everything loaded (ms) | Largest paint (ms) |
| --- | --- | --- | --- |
| Overview | 24 to 13 | 3121 to 2040 | 1916 to 1888 |
| Jobs | 17 to 12 | 2524 to 2028 | 2368 to 1892 |
| Contacts | 22 to 10 | 2366 to 1756 | 1884 to 1596 |
| Messages | 27 to 15 | 2518 to 1932 | 2384 to 1960 |
| Notifications | 15 to 11 | 1907 to 1753 | 1764 to 1604 |
| Applications | 18 to 14 | 1910 to 1757 | 1436 to 1440 |
| Live work | 17 to 13 | 2202 to 2051 | 2052 to 1900 |
| Profile | 14 to 11 | 1901 to 1904 | 1748 to 1752 |

Size on the wire, before and after compression: 100 jobs 172 to 11 KB, messages 627 to 37 KB, 100 people 74 to 10 KB, review 52 to 4.5 KB, Today 14 to 2.2 KB. `/api/auth/` is never compressed, because those replies carry tokens.

## E. Frontend

- Largest paint is under the 2.5 s target on every page measured, before and after.
- Layout shift is over the 0.1 target on Applications (0.195), Overview (0.12 to 0.15) and Notifications (0.11 to 0.12). It was there before and is not fixed.
- Interaction to next paint was not measured. Menu clicks from Messages took 47 to 65 ms.
- Answers are reused for 3 seconds at most, never after a save, a change of pipeline, or for another person.

## F. Migration and release

1. `c6e2f9a41d83` builds its indexes concurrently, so it does not block writes, and it can be run again if it is interrupted. It took about 8 seconds on the test data.
2. The API image has no Alembic. Run `uv run alembic upgrade head` from a source checkout.
3. This index migration can run before or after its code. Others in the same release may not: read the release pull request.
4. To undo it: `uv run alembic downgrade ad31c0f5e7b2`. That drops the five indexes only.

`alembic check` also reports a difference for `outreach_edits` that was there before.

## G. Infrastructure recommendations

Nothing here was changed. Each needs a decision by the maintainers.

| Recommendation | Why |
| --- | --- |
| Run the web functions near the API | The login page is built in Washington (`iad1`) while the API is in Frankfurt. It took 470 to 550 ms to first byte from Pakistan, against about 250 ms for pages served from the nearby cache |
| Check the connection limit | Each process may open 15 database connections. Four services with workers can come close to the Postgres default of 100 |
| Move the heavy sourcing jobs away from the web processes | The team reported the server short of memory in December 2026 |
| Have the health check cover Redis | `/health` says ok while background work cannot be queued |
| Measure job search text search | Sourcing searches posting text with `ILIKE`. Read in the code, not measured |

## H. Still open

- Today, the people list, Messages and the report for very large accounts need a stored summary.
- `/api/review` is read twice on the very first visit in a browser.
- Searches, research and sending were not measured end to end, because they spend provider credits.
- The live site has to be measured again after this release.

## How to watch it

The API request log now has `db_queries` and `db_ms` for each request. A query over 500 ms is logged as a warning with placeholders, never with its values.
