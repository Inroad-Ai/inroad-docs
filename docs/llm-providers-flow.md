# LLM providers, engineering flow

Model calls happen in two services, each with its own provider interface and
no runtime import between them. This doc is the flow, not the full
rationale, see `project-overview.md`'s "The LLM provider layer" section for
the why behind each decision, and `architecture/system-architecture.md` for
where each service sits.

## Where LLM calls happen

| Service | Interface | Providers | Used for |
|---|---|---|---|
| `inroad-sourcing` | `StructuredLLMProvider` (`app/domain/llm.py`), implemented in `app/llm/` | Anthropic, Gemini, Groq, ModelScope | Research extraction: company profile, products, leadership, engineering, hiring, every fact backed by a quote verified against the page |
| `inroad-api` | `BaseLLMProvider` (`app/core/llm/`) | ModelScope, Groq, OpenAI, Gemini, Claude | Resume parsing (always Gemini, platform key), outreach drafts (platform default or the user's own key), and the legacy research and match-discovery paths (`INROAD_RESEARCH_BACKEND=legacy`, `INROAD_MATCH_DISCOVERY_BACKEND=legacy`) only |

On the default sourcing backends, `inroad-api` makes no model call for
research or matching: it does not even build a provider for them
(`get_research_llm_provider()` in `routers/companies.py`,
`_provider_if_needed()` in `jobs/match_companies.py`). Matching Stage B
ranking is deterministic, no LLM.

## inroad-sourcing: research extraction

- **Selection.** `LLM_PROVIDER=gemini|anthropic` (code default `anthropic`;
  tests pin `anthropic` and blank both keys). Gemini needs `GEMINI_MODEL`
  set (no default; use a model the key is confirmed to work with) and
  optionally one thinking control, `GEMINI_THINKING_LEVEL` or
  `GEMINI_THINKING_BUDGET`. Anthropic uses `ANTHROPIC_MODEL`. Only the
  selected provider is built, so only its key is needed
  (`_extraction_provider()` in `app/jobs/research_company.py`).
- **Budget.** One `LLMCallBudget` per run, shared by every extraction task.
  `reserve()` runs before every request, retries included, so every billable
  request counts and a refused call is never sent. `max_calls` comes from
  the run's `ResearchLimits` (default: every task the extraction policy could
  make times its max attempts). Past the ceiling, calls fail with
  `LLMBudgetExceededError`.
- **Per-request token caps.** `LLM_MAX_OUTPUT_TOKENS` (default 4096) on
  every request; Gemini counts thinking tokens against it.
  `LLM_MAX_INPUT_TOKENS` (default 8192) is checked by the Gemini provider
  before sending (`LLMInputTooLargeError`, never sent, never billed); the
  Anthropic provider bounds input by extraction chunk size only. A Gemini
  response whose reported counts exceed either cap stops the run's budget,
  so the run makes no further calls.
- **Retries.** tenacity is the only retry layer (SDK retries off), at most
  `ExtractionPolicy.max_attempts` (3) per task. Truncation is never retried,
  and neither is a Gemini blocked prompt or answer
  (`LLMBlockedResponseError`).
- **Prompt boundary.** `generate_structured(system_prompt=, source_data=,
  schema=)`: untrusted page text goes only into the user turn, never the
  system role.
- **Accounting.** The run's stored `llm_calls` and token counts come from the
  budget (every billed request), with `llm_retries`, `llm_tasks_succeeded`,
  `llm_tasks_not_sent` and `usage_source=provider_budget`. See
  `architecture/sourcing-migration.md` section 6.
- Known gap: the budget is per claim attempt, not per run (section 13 of
  `sourcing-migration.md`).

## inroad-api: `BaseLLMProvider`

Quick-reference for `inroad-api`'s `app/core/llm/`. Every model call in the
API goes through one interface,
`BaseLLMProvider.generate_structured(prompt, schema)`, no matter which of
the five providers is configured (`LLM_PROVIDER`, default `modelscope`).
The rest of this doc covers this interface.

### Which provider a call uses

| Caller | Provider | Key |
|---|---|---|
| Resume parsing (`routers/resume.py`) | `get_resume_parse_llm_provider()`, `RESUME_PARSE_LLM_PROVIDER` (default `gemini`) | Platform, always |
| Outreach drafts (`routers/outreach.py`) | `require_llm_provider("outreach_draft")` (`services/llm_resolver.py`) | The user's own when assigned and connected, else the platform default (`LLM_PROVIDER`) |
| Legacy research and match discovery | `get_llm_provider()`, `LLM_PROVIDER` | Platform |

On the user-key path the resolver builds a fresh provider per request with
`build_llm_provider(provider=, api_key=, model=)` and closes it when the
request ends. It wraps the provider so failures name the user's key, and
never retries on the platform key:

| Provider failure on a user key | Error code | Key marked invalid? |
|---|---|---|
| 401/403 (`LLMAuthenticationError`) | `llm_user_key_rejected` (400) | Yes; later calls fail the same way until the user fixes it |
| 429 (`LLMRateLimitError`) | `llm_user_key_rate_limited` (429) | No |
| Refused request, e.g. a model the key can't reach (`LLMBadRequestError`) | `llm_user_request_rejected` (400) | No |

Rationale: `project-overview.md`, "The LLM provider layer", user-supplied
keys.

### Design patterns actually in play

- **Strategy.** `BaseLLMProvider` is the interface, each of the five
  providers is an interchangeable implementation, and `get_llm_provider()`
  in `provider.py` picks one at runtime based on the `LLM_PROVIDER` setting.
  Callers only ever depend on the interface, never a concrete provider.
- **Factory (function-based, not a class).** `_platform_provider(name)`, a
  plain dict lookup (`_PROVIDERS[name]`) wrapped in `@cache`, so each
  platform provider is one shared instance for the app's lifetime, built
  lazily on first use, not at import. `get_llm_provider()` and
  `get_resume_parse_llm_provider()` call it with `LLM_PROVIDER` and
  `RESUME_PARSE_LLM_PROVIDER`. `build_llm_provider()` is the uncached
  per-user variant.
- **Template Method.** `ChatCompletionProvider` (shared by Groq, ModelScope,
  and OpenAI) defines the fixed algorithm, retry loop, truncation check,
  validation, error mapping, once, and each subclass only fills in the
  small parts that differ: how to build its client, and its own SDK's
  exception classes (`SdkErrorTypes`).
- **No Command pattern.** Nothing here queues or undoes an action, so it
  doesn't apply, mentioned only because it's a natural pattern to ask
  about for a retry-heavy system, this one just isn't shaped like that.

### Files

| File | Role |
|---|---|
| `base.py` | `BaseLLMProvider` interface, the error taxonomy (`LLMError` and its subclasses, including `LLMBadRequestError` and the three user-key errors) |
| `provider.py` | The factories: `get_llm_provider()`, `get_resume_parse_llm_provider()`, `build_llm_provider()` (per-user key), `default_model_for()` |
| `chat_completion_provider.py` | Shared Template Method base for Groq, ModelScope, OpenAI + `SdkErrorTypes` |
| `groq_provider.py` | `GroqProvider(ChatCompletionProvider)` |
| `modelscope_provider.py` | `ModelScopeProvider(ChatCompletionProvider)` |
| `openai_provider.py` | `OpenAIProvider(ChatCompletionProvider)` |
| `gemini_provider.py` | `GeminiProvider(BaseLLMProvider)`, standalone |
| `claude_provider.py` | `ClaudeProvider(BaseLLMProvider)`, standalone |

### The request/response/retry flow (all five providers, same shape)

```mermaid
flowchart TD
    A[Caller: service or pipeline node] -->|"generate_structured(prompt, schema)"| B[Build the request]
    B --> C[Send to provider API]
    C --> D{Response or exception?}

    D -->|exception raised| E{Transient?}
    E -->|"yes: connection drop, timeout,\n429 rate limit, 5xx server error"| F[Wait, then retry]
    E -->|"no: bad key, bad request (4xx)"| G[Map to LLMError subtype, raise]

    D -->|response received| H{"Truncated?\n(finish/stop reason == limit-hit)"}
    H -->|yes| I["raise LLMIncompleteResponseError\nNEVER retried - same limit, same result"]
    H -->|no| J{Content present?}
    J -->|empty| K["raise LLMInvalidResponseError\n(retried - next sample may be fine)"]
    J -->|present| L[Validate against Pydantic schema]
    L -->|ValidationError| K
    L -->|valid| M[Return the validated object]
    K --> N

    F --> N{Attempts left? max 3 total}
    N -->|yes| C
    N -->|no, exhausted| G
```

**Wait strategy (F above):** if the error carries a real `Retry-After`
value (a 429 usually does), wait exactly that long, capped at 8 seconds
since this blocks a live request. Otherwise exponential backoff (~0.5s,
~1s, ~2s...).

### Transient vs non-retryable, at a glance

| Category | Examples | Retried? | Ends up as |
|---|---|---|---|
| Connection / network | dropped connection, DNS failure | Yes | `LLMTimeoutError` / generic `LLMError` if exhausted |
| Timeout | request took too long | Yes | `LLMTimeoutError` |
| Rate limit | 429 | Yes, honoring `Retry-After` | `LLMRateLimitError` |
| Server error | 5xx | Yes | generic `LLMError` |
| Bad sample | malformed JSON, missing required field | Yes (next sample may differ) | `LLMInvalidResponseError` |
| **Truncation** | hit the output token limit | **No**, same limit hits again | `LLMIncompleteResponseError` |
| **Authentication** | bad/missing API key | **No** | `LLMAuthenticationError` (Gemini only maps HTTP 401/403 this way; a Gemini 400 for a bad key falls through as generic `LLMError` instead, since Google isn't consistent about which code it uses) |
| **Bad request** | malformed request, unsupported param, unknown model | **No** | `LLMBadRequestError` (same code and status as `LLMError`) |

Max attempts: 3 total per call, everywhere.

### The provider split, and why

```mermaid
flowchart LR
    Base["BaseLLMProvider\n(the one interface)"]
    Base --> Shared["ChatCompletionProvider\n(shared Template Method)"]
    Base --> Gemini["GeminiProvider\n(standalone)"]
    Base --> Claude["ClaudeProvider\n(standalone)"]
    Shared --> Groq["GroqProvider"]
    Shared --> ModelScope["ModelScopeProvider"]
    Shared --> OpenAI["OpenAIProvider"]
```

| Provider | Response shape | Error shape | SDK retries by default? | Needed its own file because |
|---|---|---|---|---|
| Groq | `choices[0].message` / `finish_reason` | distinct exception class per failure kind | Yes, disabled (`max_retries=0`) | shares `ChatCompletionProvider`, no split needed |
| ModelScope | same as Groq (OpenAI-compatible endpoint) | same as Groq | Yes, disabled | shares `ChatCompletionProvider`, no split needed |
| OpenAI | same as Groq | same as Groq | Yes, disabled | shares `ChatCompletionProvider`, no split needed |
| Gemini | `candidates[0].content.parts[].text` / enum `finish_reason` | **one** exception class, HTTP code as an int attribute | No (opposite of the others) | both response *and* error shape differ |
| Claude | `content` = list of blocks, `stop_reason` on the message directly | distinct exception class per kind, **same shape as Groq/OpenAI** | Yes, disabled | only response shape differs, errors already matched |

Groq/ModelScope/OpenAI all speak the exact same shape underneath (same SDK
generator, Stainless), so one shared file removes real duplication. Gemini
differs on both fronts, response and errors, so sharing would mean the
shared code growing branches to handle a structurally different case.
Claude only differs on response shape, its errors are identical in shape
to Groq/OpenAI's, but that's not a split `ChatCompletionProvider` was built
to express, and only one provider needed it, not the three repeats the
project's own standards call for before generalizing something.

### Gotchas worth remembering

- **Hidden double-retry.** The Groq, ModelScope, OpenAI, and Anthropic SDKs
  retry internally by default, invisibly, underneath the tenacity
  retry each provider already wraps calls in. Left on, one tenacity attempt
  silently becomes up to 3 real requests. Fixed everywhere by passing
  `max_retries=0` when building the client. Gemini's SDK doesn't retry on
  its own at all, so this fix doesn't apply there.
- **Gemini's automatic function calling** is on by default even though no
  tools are ever passed, and logs about it every call. Turned off
  explicitly in `gemini_provider.py` rather than relying on the accident
  that it has nothing to do.
- **Truncation is checked before parsing**, not after. Every extraction
  schema is optional-field-heavy, so a cut-off response can still be
  syntactically valid JSON that validates cleanly, silently wrong instead
  of obviously broken. The finish/stop reason is read first, every time.
