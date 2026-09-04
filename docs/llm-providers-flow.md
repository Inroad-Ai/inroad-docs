# LLM providers, engineering flow

Quick-reference for `app/core/llm/`. Every model call in the app goes
through one interface, `BaseLLMProvider.generate_structured(prompt, schema)`,
no matter which of the five providers is actually configured. This doc is
the flow, not the full rationale, see `project-overview.md`'s "The LLM
provider layer" section for the why behind each decision.

## Design patterns actually in play

- **Strategy.** `BaseLLMProvider` is the interface, each of the five
  providers is an interchangeable implementation, and `get_llm_provider()`
  in `provider.py` picks one at runtime based on the `LLM_PROVIDER` setting.
  Callers only ever depend on the interface, never a concrete provider.
- **Factory (function-based, not a class).** `get_llm_provider()` again,
  a plain dict lookup (`_PROVIDERS[settings.llm_provider]`) wrapped in
  `@lru_cache(maxsize=1)`, so the whole app shares one provider instance
  for its lifetime, built lazily on first use, not at import.
- **Template Method.** `ChatCompletionProvider` (shared by Groq, ModelScope,
  and OpenAI) defines the fixed algorithm, retry loop, truncation check,
  validation, error mapping, once, and each subclass only fills in the
  small parts that differ: how to build its client, and its own SDK's
  exception classes (`SdkErrorTypes`).
- **No Command pattern.** Nothing here queues or undoes an action, so it
  doesn't apply, mentioned only because it's a natural pattern to ask
  about for a retry-heavy system, this one just isn't shaped like that.

## Files

| File | Role |
|---|---|
| `base.py` | `BaseLLMProvider` interface, the 5-error taxonomy (`LLMError` and its subclasses) |
| `provider.py` | The factory, `_PROVIDERS` dict + `get_llm_provider()` |
| `chat_completion_provider.py` | Shared Template Method base for Groq, ModelScope, OpenAI + `SdkErrorTypes` |
| `groq_provider.py` | `GroqProvider(ChatCompletionProvider)` |
| `modelscope_provider.py` | `ModelScopeProvider(ChatCompletionProvider)` |
| `openai_provider.py` | `OpenAIProvider(ChatCompletionProvider)` |
| `gemini_provider.py` | `GeminiProvider(BaseLLMProvider)`, standalone |
| `claude_provider.py` | `ClaudeProvider(BaseLLMProvider)`, standalone |

## The request/response/retry flow (all five providers, same shape)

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

## Transient vs non-retryable, at a glance

| Category | Examples | Retried? | Ends up as |
|---|---|---|---|
| Connection / network | dropped connection, DNS failure | Yes | `LLMTimeoutError` / generic `LLMError` if exhausted |
| Timeout | request took too long | Yes | `LLMTimeoutError` |
| Rate limit | 429 | Yes, honoring `Retry-After` | `LLMRateLimitError` |
| Server error | 5xx | Yes | generic `LLMError` |
| Bad sample | malformed JSON, missing required field | Yes (next sample may differ) | `LLMInvalidResponseError` |
| **Truncation** | hit the output token limit | **No**, same limit hits again | `LLMIncompleteResponseError` |
| **Authentication** | bad/missing API key | **No** | `LLMAuthenticationError` (Gemini only maps HTTP 401/403 this way; a Gemini 400 for a bad key falls through as generic `LLMError` instead, since Google isn't consistent about which code it uses) |
| **Bad request** | malformed request, unsupported param | **No** | generic `LLMError` |

Max attempts: 3 total per call, everywhere.

## The provider split, and why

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

## Gotchas worth remembering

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
