# Adding a data source

This guide shows how to add a new public data source to `introlee-sourcing`. A source here means something that finds companies or hiring evidence on the open web or in an open dataset: a company register, a startup directory, a jobs feed. The guide follows the two patterns the service already uses, names the real files to copy, and lists every place a new source must be registered. Read the [crawling and data policy](https://github.com/IntroLee-Ai/introlee-sourcing#crawling-and-data-policy) in the sourcing README first. It is binding for every source.

## Decide what kind of source it is

| Kind | Use when | Pattern to copy |
| --- | --- | --- |
| Open data feed | A keyless, documented API or file download that returns many rows. A register, a grant list, a jobs feed | The `OpenSource` spec: `app/discovery/open_sources/registers.py` |
| Single-site intake | One website with its own page shape and extra requests, such as following redirects | The dedicated intake: `app/jobs/betalist_intake.py`, `app/services/betalist_intake.py`, `app/discovery/betalist.py` |
| ATS job board | A new applicant tracking system whose public board lists a company's jobs | An adapter under `app/ats/` (`greenhouse.py`, `lever.py`). Different rules. See the end of this page |
| Company signal provider | A feed of news or funding signals about known companies | `app/signals/` and `app/jobs/collect_company_signals.py` |

Most new sources are the first or second kind. Both end the same way: rows land in `register_discoveries` as raw leads (`RegisterEntry`). A later job (`register_processing`) resolves each lead to a company domain and starts research. A source never writes company records itself.

## Rules every source must follow

1. Only public data. No login, no paywall bypass, no scraping behind a form.
2. Respect `robots.txt` and the provider's terms. If a site's robots file disallows the path you need, do not fetch it. Leave the flag off and note the reason in a comment, as the Israel source does in `app/jobs/open_source_intakes.py`.
3. All traffic goes through `SafeFetcher` (`app/net/fetcher.py`). It blocks private and metadata addresses, revalidates every redirect hop, caps response size and sends the sourcing bot's identity. Never import `httpx` in a source.
4. A source may call only its own fixed host. The generic service refuses any other host.
5. Respect published rate limits and quotas. Space requests and cap the pages per run.
6. Public company facts only. No personal data about people, unless the company's own page names them under the people rules in `docs/people/DESIGN.md` of the sourcing repo.
7. Off by default. The source is gated by a settings flag that defaults to `false`.
8. Record the dataset licence in the spec (`licence="NLOD 2.0"`).
9. A layout change must fail loudly. The parser raises on a body that is not what the source normally returns, instead of returning an empty list.

## Pattern A: an open data feed

You write one pure module and register it in four places. No new job code, no new service.

### 1. Add the source name

Add a member to `RegisterSource` in `app/domain/register_discovery.py`:

```python
EXAMPLE_REGISTER = "example_register"
```

The value is what is stored in `register_discoveries.source` (a text column, so no migration is needed) and it also names the settings flag.

### 2. Write the spec

Create or extend a module under `app/discovery/open_sources/`. Copy the shape of `registers.py` (Norway). It needs three things:

| Piece | Job |
| --- | --- |
| `<name>_pages(today) -> list[Page]` | Builds the requests for one run. A `Page` has a `url`, an optional `query` group, an optional `page_size` and an optional `json_body`. After a page with fewer rows than `page_size`, the rest of that query is skipped |
| `<name>_parse(body, today) -> ParsedPage` | Pure. Turns one response body into `RegisterEntry` objects and reports the raw row count (which drives paging). Raises `OpenSourceParseError` for an unexpected body |
| `OpenSource(source=..., host=..., licence=..., pages=..., parse=...)` | The spec. Optional `quotas` (the provider's published allowances, counted before each request) and `min_interval_seconds` (default 1.0) |

Parser rules:

- Fill `RegisterEntry.domain` only when the source itself publishes the company's website. Normalize it with `company_host`. Never guess a domain from a name.
- Keep active companies only, and keep a cheap relevance filter if the register has no industry code (`looks_like_tech`).
- Use the helpers in `app/discovery/open_sources/_common.py` (`load_json`, `dig`, `text`, `site`, `parse_day`, `within`, `zip_csv`).
- Keep the parser free of I/O. It receives bytes and a date.

Then add the spec to `ALL_SOURCES` in `app/discovery/open_sources/__init__.py` and import it there.

### 3. Add the settings flag and the env template entry

In `app/core/settings.py`, add a boolean named exactly `<source>_intake_enabled`, default `False`:

```python
example_register_intake_enabled: bool = False
```

The cron table looks the flag up by that name, so a different name will not work. Add the matching line and a one-line comment to `.env.example`:

```text
# Example register new companies (keyless; weekly).
EXAMPLE_REGISTER_INTAKE_ENABLED=false
```

A keyed source adds its key as a `SecretStr` setting and passes a `headers` callable in the schedule (see `FRANCE_INSEE`). With no key the run is skipped with a warning.

### 4. Add a schedule

Add a `Schedule` to `SCHEDULES` in `app/jobs/open_source_intakes.py`:

```python
Schedule(
    open_sources.EXAMPLE_REGISTER,
    "example-register-intake",     # fixed job id: one run at a time across workers
    600,                            # timeout in seconds
    {"weekday": {2}, "hour": {3}, "minute": {10}},   # arq cron fields, worker timezone
),
```

Pick a time that does not collide with the existing intakes (see the module docstring). Use `BULK_POLICY` for large downloads. The job checks the flag on every run, so turning the flag off stops it without a restart of the schedule. The worker already registers `open_source_cron_jobs()` in `app/jobs/worker.py`, so no change is needed there.

## Pattern B: a dedicated single-site intake

Use this when one site needs custom requests. The BetaList intake is the smallest complete example. It has four files.

| File | Job |
| --- | --- |
| `app/discovery/betalist.py` | Pure parser. Takes bytes, returns dataclasses, raises `BetalistParseError` when the page has none of the expected shelves |
| `app/services/betalist_intake.py` | The run. Receives a `SafeFetcher`, a policy, a `store` callable and a `known` callable. Reads the listing, skips what is already stored, caps visits, spaces requests, and returns an `IntakeOutcome` |
| `app/jobs/betalist_intake.py` | The arq cron job. Returns at once unless the flag is on. Builds the fetcher, calls the service, closes the fetcher, logs the outcome. Exposes `cron_job()` |
| `app/jobs/worker.py` | Imports `cron_job` and adds it to the cron list |

Steps:

1. Add the `RegisterSource` member, the settings flag and the `.env.example` line, as in pattern A.
2. Write the pure parser with a recorded sample page in `tests/fixtures/`.
3. Write the service with injected dependencies, so tests pass a mock transport and an in-memory store.
4. Write the job. Copy `app/jobs/betalist_intake.py`: a `JOB_ID`, a `JOB_TIMEOUT_SECONDS`, the flag check, `try/finally` around the fetcher, `log_outcome`, and a `cron_job()` that sets `unique=True`, `run_at_startup=False` and the job id.
5. Import the cron in `app/jobs/worker.py` and add it to the list, with a comment saying it does nothing unless the flag is on.

Shared pieces to reuse, not rewrite: `API_POLICY`, `store_entries` and `log_outcome` in `app/jobs/register_common.py`, `IntakeOutcome` and `REQUEST_DELAY_SECONDS` in `app/services/register_intake.py`, `JobBoardBudget` in `app/domain/budget.py`.

## Tests

Tests live in `tests/`. Copy `tests/test_betalist_intake.py` (pattern B) or `tests/test_open_source_intakes.py` (pattern A). Cover at least:

| Test | Why |
| --- | --- |
| Parser on a small inline sample shaped like the live response | The core behavior |
| Parser on a recorded real page in `tests/fixtures/` | Catches drift in the real shape |
| Parser on a page without the expected markers raises the parse error | A layout change must fail loudly |
| Empty but valid result is an empty list, not an error | Distinguishes "nothing new" from "broken" |
| Service with a mock transport and a fake site that asserts the request host | Proves the source calls only its own host |
| Paging stops on a short page, duplicates are removed, one failed page does not stop the rest | Run behavior |
| A disabled flag does nothing | The default is off |
| The schedule exists, has its own job id and flag (pattern A: the existing parametrized tests already check every entry in `ALL_SOURCES`) | Registration |
| A source-provided domain is stored with the lead (uses `db_session`) | Storage |

Use `StreamingMockTransport` and `streaming_response` from `tests/mock_transport.py`. The test suite refuses non-loopback connections, so a missing mock fails. Run:

```bash
uv run pytest tests/test_<your_source>.py
uv run ruff check . && uv run ruff format --check . && uv run mypy app
uv run pytest
```

## Try it locally

1. Set your flag to `true` in `introlee-sourcing/.env` (or in the environment of your sourcing worker).
2. Run the bounded dev worker, which keeps limits low and refuses unsafe flags: `uv run python scripts/run_dev_worker.py --profile dev --extraction stub --mock-olostep`.
3. Some intakes have a one-shot runner in `scripts/` (for example `run_hn_intake_once.py`, `run_portfolio_intake_once.py`). Copy one if you want to run your source once without waiting for its cron.
4. Check the rows: `select source, external_id, company_name, domain from sourcing.register_discoveries where source = 'example_register' limit 20;`

## Review checklist

- The flag defaults to `false` and is documented in `.env.example`.
- The only network access is `SafeFetcher` to one fixed host.
- The parser is pure, raises on an unexpected body, and does not guess domains.
- Rate limits and per-run caps are set and tested.
- The licence is recorded and the robots rules were checked.
- The cron has a fixed job id, `unique=True` and does not collide with other schedules.
- Tests cover the parser, the service, the flag and the registration.
- No new table. If you need one, see [Database migrations](database-migrations.md).

## Other kinds of source

**ATS adapters.** A new ATS provider is a subclass of the template in `app/ats/base.py`. The adapter says which hosts it may talk to, how to collect the raw listing, and how to identify and normalize one entry. The base class owns fetching, error mapping, JSON parsing, entry accounting and the completeness verdict. Adapters never open sockets or import an HTTP client. Register the adapter in `app/ats/registry.py` and declare its limits in `app/ats/capabilities.py`. Copy a small adapter such as `app/ats/lever.py` and its tests in `tests/test_ats_adapters.py`.

**Signals.** News, funding and hiring signals flow through `app/signals/` (pure classifiers and parsers) and `app/jobs/collect_company_signals.py`. Read the signal sections of the sourcing README and `tests/signal_helpers.py` before adding a provider.

For how the pieces fit into the wider system, see the [architecture overview](../architecture/overview.md).
