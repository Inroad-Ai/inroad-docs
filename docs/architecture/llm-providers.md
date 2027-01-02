# LLM providers

Model calls happen in three services: `introlee-sourcing`, `introlee-api` and `introlee-agents`. Each has its own provider layer, and there is no runtime import between them. This document explains where models are used, how a provider is chosen, how users can bring their own key, how failures are handled and how budgets bound the cost of a run.

Related documents: [service authentication](service-auth.md), [sourcing](services/sourcing.md), [API service](services/api.md), [agents service](services/agents.md), [configuration](configuration.md).

## Where models are called

| Service | Interface | Providers | Used for |
|---|---|---|---|
| `introlee-sourcing` | `StructuredLLMProvider` (`app/domain/llm.py`), adapters in `app/llm/` | Anthropic, Gemini, OpenAI, Groq, ModelScope | Research extraction (company profile, products, leadership, engineering, hiring) with a verified quote for every fact. Also the founder and people-search pipelines |
| `introlee-api` | `BaseLLMProvider` (`app/core/llm/`) | ModelScope, Groq, OpenAI, Gemini, Claude, Grok (xAI) | Resume and career-history parsing, outreach drafts, onboarding lookups, suggestion chips, and the legacy in-API research and matching-discovery paths |
| `introlee-agents` | LangChain chat models built per call (`app/llm/factory.py`) | OpenAI, Gemini, Grok (xAI), Claude, Groq, ModelScope | The concierge, planner, writer and reader agent roles |
| `introlee-intelligence` | none | none | Matching is deterministic. No model is called |
| `introlee-web` | none | none | Never calls a provider |

With the default sourcing backends, `introlee-api` makes no model call for company research or discovery. Ranking in the API is deterministic.

```mermaid
flowchart LR
    subgraph src["introlee-sourcing"]
        s1["research extraction"] --> sp["StructuredLLMProvider"]
        sp --> sf["failover chain"]
    end
    subgraph api["introlee-api"]
        a1["resume parsing"] --> bp["BaseLLMProvider"]
        a2["outreach drafts"] --> res["resolver:<br/>user key or platform"]
        res --> bp
    end
    subgraph ag["introlee-agents"]
        g1["agent roles"] --> mc["ModelChoice<br/>(per call)"]
    end
    mc -. "fetch user key<br/>(llm:keys scope)" .-> api
    bp --> ext(["Provider APIs"])
    sf --> ext
    mc --> ext
```

## introlee-sourcing: research extraction

### Provider selection

- `LLM_PROVIDER` selects the primary provider: `anthropic` (default), `gemini`, `groq`, `modelscope` or `openai`. Only the selected provider needs a key.
- `LLM_FALLBACK_PROVIDER` optionally names a second provider. Research moves to it only while the first is unavailable. If the fallback has no usable key or model, research runs on the first alone. A missing fallback never fails a run.
- Features that take the global model settings (for example the founder and people-search pipelines) build a chain of every provider that has a key and model, in the order: the selected one, the configured fallback, then the rest in a fixed order.
- Gemini, Groq and ModelScope need a model name set (`GEMINI_MODEL`, `GROQ_MODEL`, `MODELSCOPE_MODEL`). There is no default, so a model is always one the operator confirmed the key can use. Anthropic uses `ANTHROPIC_MODEL`. OpenAI uses `OPENAI_MODEL`.
- Gemini accepts at most one thinking control: `GEMINI_THINKING_LEVEL` or `GEMINI_THINKING_BUDGET`.

### Failover

Failover moves to the next provider only for "provider unavailable" errors: rate limit, timeout, provider error or a rejected key. These are not outages and do not fail over: a model that answered badly (truncated, invalid, blocked), an input that is too large, or a spent budget. After the primary fails, it is skipped for a short cooldown so a run does not spend a call per document rediscovering the outage. All providers in a chain share the run's call budget, so failover never raises the cap.

### Budgets and limits

- One call budget per run, shared by every extraction task. A slot is reserved **before** each request, retries included, so every billable request counts and a refused call is never sent. When the budget is spent, calls fail with a budget error.
- The maximum number of calls comes from the run's limits, derived from the extraction policy (documents, chunks, tasks and attempts per task are all bounded).
- Every request has output and input token caps (`LLM_MAX_OUTPUT_TOKENS`, `LLM_MAX_INPUT_TOKENS`). Input is checked before sending where the provider supports counting, and an oversized request is never sent.
- A provider response that reports usage above the caps stops the run's budget so no further calls are made.
- Per-run accounting (calls, retries, tokens, tasks succeeded and not sent) is stored with the run's extraction summary.

### Retries

- tenacity is the only retry layer. Provider SDK retries are turned off, so one logical attempt is one request.
- Attempts per task are capped. Truncation is never retried, because the same limit would hit again. A blocked prompt or answer is not retried either.

### Prompt boundary

`generate_structured(system_prompt, source_data, schema)` keeps untrusted page text in the user turn only, never in the system role. No tools are exposed to the model. Evidence verification confirms a quote is present in its source chunk, and nothing more. See [sourcing](services/sourcing.md#what-evidence-verification-does-and-does-not-prove).

## introlee-api: `BaseLLMProvider`

Every model call in the API goes through `BaseLLMProvider.generate_structured(prompt, schema)`. Callers never touch a provider SDK.

| Class | Role |
|---|---|
| `ChatCompletionProvider` | Shared template for providers with the OpenAI chat-completions shape. Defines retry, truncation check, validation and error mapping once |
| `OpenAIProvider`, `GroqProvider`, `ModelScopeProvider`, `XaiProvider` | Subclasses that supply only client construction and SDK exception types |
| `GeminiProvider`, `ClaudeProvider` | Standalone, because their response or error shapes differ |

`LLM_PROVIDER` selects the platform default. `RESUME_PARSE_LLM_PROVIDER` selects the provider for resume and career-history parsing. Platform providers are built lazily on first use and shared for the life of the process. A missing key fails the call that needed a model, not application start.

### Request flow

```mermaid
flowchart TD
    A["Caller: service or pipeline node"] -->|"generate_structured(prompt, schema)"| B["Build request"]
    B --> C["Send to provider"]
    C --> D{"Result"}
    D -->|"exception"| E{"Transient?"}
    E -->|"yes: network, timeout, 429, 5xx"| F["Wait, then retry"]
    E -->|"no: bad key, bad request"| G["Map to LLMError subtype, raise"]
    D -->|"response"| H{"Truncated?"}
    H -->|"yes"| I["LLMIncompleteResponseError, never retried"]
    H -->|"no"| J{"Valid against schema?"}
    J -->|"no or empty"| K["Retry"]
    J -->|"yes"| M["Return validated object"]
    F --> N{"Attempts left?"}
    K --> N
    N -->|"yes"| C
    N -->|"no"| G
```

| Category | Retried | Surfaces as |
|---|---|---|
| Connection error, timeout | Yes | timeout error, or a generic error when exhausted |
| Rate limit (429) | Yes, honouring `Retry-After` up to a short cap | rate-limit error |
| Server error (5xx) | Yes | generic error |
| Malformed or empty output | Yes | invalid-response error |
| Truncation (output limit) | No | incomplete-response error |
| Authentication failure | No | authentication error |
| Bad request, unknown model | No | bad-request error |

- Attempts per call are capped at three.
- Without `Retry-After`, the wait is exponential backoff.
- Truncation is checked before parsing. A cut-off answer can still be valid JSON that validates, so the stop reason is read first, every time.
- SDK retries are disabled on every SDK that retries by default, so tenacity is the only retry layer.
- Gemini automatic function calling is turned off explicitly. No tools are ever passed.
- Output limit and timeout are configurable (`LLM_MAX_OUTPUT_TOKENS`, `LLM_TIMEOUT_SECONDS`).

### Which provider a call uses

| Caller | Provider | Key |
|---|---|---|
| Resume parsing | `RESUME_PARSE_LLM_PROVIDER` | Platform key, always. Never routed to a user's key |
| Outreach drafts | The user's assignment, else `LLM_PROVIDER` | The user's own key when assigned and connected, else the platform key |
| Other API features (onboarding lookups, suggestion chips, legacy paths) | `LLM_PROVIDER` | Platform key |

## Bring your own key (BYOK)

Users can assign their own provider key and model to a set of purposes. Today these are `outreach_draft`, `agent_concierge`, `agent_planner`, `agent_writer` and `agent_reader`. The set is fixed by a database `CHECK` constraint, so adding one needs a code change and a migration.

Providers a user may bring a key for: OpenAI, Gemini, Groq, ModelScope, Grok (xAI) and Claude. Grok is made by xAI and uses the name `xai` in settings. Groq is a different company.

### Storing a key

1. The user submits a key in Integrations. The API validates it against the provider.
2. The key is encrypted with Fernet (`FERNET_KEY`) and stored in `connections.encrypted_api_key`. `FERNET_KEY` is independent from `JWT_SECRET`.
3. The key is write-only. No API route returns it to the browser.
4. `llm_assignments` maps a user and a purpose to a provider and model. If the user names no model, the platform's model for that provider is used.
5. A user can delete the key at any time. An assignment whose key was deleted falls back to the platform default.

### Resolving a key per request

```mermaid
flowchart TD
    R["resolve(user, purpose)"] --> A{"Assignment exists?"}
    A -->|no| P["Platform default"]
    A -->|yes| C{"Connection exists?"}
    C -->|"no (deleted)"| P
    C -->|yes| K{"Key usable?"}
    K -->|"marked invalid"| X["Fail: llm_user_key_rejected"]
    K -->|yes| U["Build provider for this request with the user's key"]
```

- A provider built from a user key is created per request and never cached. It is closed when the request ends, so a user secret does not outlive the request.
- The platform default is a shared singleton and is never closed by the request.
- User-key failures never retry on the platform key. This keeps platform cost from being charged for a user's failing key.

| Failure on a user key | Code | Key marked invalid |
|---|---|---|
| Authentication (401 or 403) | `llm_user_key_rejected` | Yes. Later calls fail the same way until the user fixes it |
| Rate limit or quota (429) | `llm_user_key_rate_limited` | No |
| Request refused, for example a model the key cannot use | `llm_user_request_rejected` | No |

### BYOK in `introlee-agents`

Agents do not store keys. For each call, `introlee-agents` asks `introlee-api` for the user's choice for the role (`llm:keys` scope). The answer is either `platform` or `user` with a provider, model and key. The key lives only in memory for that call, and the API logs that a key was read, for which user and purpose, and never the key. If the provider rejects a user key, agents tell the API, which marks the connection invalid.

If the answer is `platform`, agents use the platform provider and model from their own settings (`PLATFORM_LLM_PROVIDER`, `PLATFORM_LLM_MODEL`, optional per-role model settings). Agent chat models are built with a timeout.

#### When the platform provider fails

- The call moves to the next provider that has a key in the agents settings. The order after the selected one is OpenAI, Gemini, Grok, Claude, Groq, ModelScope. Each runs its own model (`OPENAI_MODEL`, `GEMINI_MODEL` and so on).
- Any failed call moves on: no credits, a limit, a refused key, a refused request, a timeout or an outage. An answer that does not fit its schema does not.
- In a streamed answer, a provider counts as answering once it has sent words or a tool call. After that, a failure ends the turn, so an answer is never started twice.
- A provider with another behind it is not retried. The last one keeps a bounded retry count.
- If the selected provider has no key, the first of the others takes its place.
- Each failure is logged as `llm.call_failed` with the provider and model. The finished turn reports the model that answered.
- `PLATFORM_LLM_FALLBACK=false` turns this off. A user's own key never falls back to a platform key.

One Ask Introlee question is about 10,000 tokens. Groq's free plan accepts 8,000 a minute (measured 31 December 2026), so a free Groq key cannot answer one and needs another provider behind it.

Shared sourcing research never holds a user key.

## Encryption at rest

- Stored credentials (model keys, OAuth tokens, enrichment keys) are encrypted with Fernet before they are written. Decryption happens in process at the moment of use.
- If a stored value cannot be decrypted, the call fails with a decryption error and nothing is leaked.
- The Fernet key is a separate secret from the user-token signing secret and from every service signing key. See [service authentication](service-auth.md).
- Keys and secrets are held as secret types in settings, so they are not printed in logs or validation errors.

## Resume handling

The resume file is never written to storage. Text is extracted in process, parsed by the platform provider into a validated structure, and the file and raw text are discarded. Only the structured result is saved. Parsing uses the platform key only, so a user's file is never sent under a user-supplied key.

## Adding a provider

1. Implement the interface in the service that needs it. In `introlee-api` that is a `BaseLLMProvider` subclass (or a `ChatCompletionProvider` subclass if the API is OpenAI-compatible). In `introlee-sourcing` it is a `StructuredLLMProvider` adapter.
2. Disable SDK retries. Map the SDK's errors to the shared error types so retry and failover behave the same.
3. Register it in the service's factory and add its key and model settings.
4. Add tests for truncation, rate limits, authentication failures and bad requests.
5. For BYOK, add it to the user-key provider list, validate keys on save, and update the settings schema.
6. Name the new variables in [configuration](configuration.md).

## Configuration summary (names only)

| Service | Variables |
|---|---|
| `introlee-sourcing` | `LLM_PROVIDER`, `LLM_FALLBACK_PROVIDER`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_THINKING_LEVEL`, `GEMINI_THINKING_BUDGET`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `GROQ_API_KEY`, `GROQ_MODEL`, `MODELSCOPE_API_KEY`, `MODELSCOPE_MODEL`, `MODELSCOPE_BASE_URL`, `LLM_MAX_OUTPUT_TOKENS`, `LLM_MAX_INPUT_TOKENS`, `LLM_TIMEOUT_SECONDS` |
| `introlee-api` | `LLM_PROVIDER`, `RESUME_PARSE_LLM_PROVIDER`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `CLAUDE_API_KEY`, `MODELSCOPE_API_KEY`, `GROQ_API_KEY`, `XAI_API_KEY`, matching `*_MODEL` variables, `LLM_MAX_OUTPUT_TOKENS`, `LLM_TIMEOUT_SECONDS`, `FERNET_KEY` |
| `introlee-agents` | `PLATFORM_LLM_PROVIDER`, `PLATFORM_LLM_MODEL`, `PLATFORM_LLM_FALLBACK`, `PLATFORM_MODEL_CONCIERGE`, `PLATFORM_MODEL_PLANNER`, `PLATFORM_MODEL_WRITER`, `PLATFORM_MODEL_READER`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `MODELSCOPE_API_KEY`, `XAI_API_KEY`, `CLAUDE_API_KEY`, matching `*_MODEL` variables, `LLM_TIMEOUT_SECONDS` |

Only the providers you select need keys.
