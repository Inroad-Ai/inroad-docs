# System overview

IntroLee is a set of cooperating services. A web app talks to one API. The API owns user data and calls three internal services: sourcing (public company data), intelligence (opportunity matching) and agents (planning and chat). This page shows how they connect, who may call whom, and how the three main journeys flow through them.

## System context

```mermaid
flowchart LR
    user(["Person using IntroLee<br/>(browser)"])

    subgraph web["introlee-web :3000"]
        ui["Next.js pages<br/>typed API client"]
    end

    subgraph api["introlee-api :8000"]
        routers["Routers"]
        services["Services and pipelines"]
        apiworker["API worker (arq)"]
    end

    subgraph src["introlee-sourcing :8001"]
        srcapi["Research, discovery,<br/>people, signals, search"]
        srcworker["Sourcing worker (arq)<br/>and scheduled intakes"]
    end

    subgraph intel["introlee-intelligence :8002"]
        intelapi["Profiles, matches,<br/>ratings, queries"]
        intelworker["Intelligence worker (arq)"]
    end

    subgraph agents["introlee-agents :8003"]
        agentsapi["Plans, conversations,<br/>projects, reviews"]
        agentsworker["Agents worker (arq)"]
    end

    pg[("PostgreSQL")]
    redis[("Redis")]

    subgraph ext["External services"]
        sites["Company sites and<br/>public ATS boards"]
        search["Search and render provider"]
        llm["LLM providers"]
        gmail["Gmail API<br/>(the user's own account)"]
        enrich["Enrichment providers<br/>(the user's own keys)"]
    end

    user --> ui
    ui -->|"HTTPS, user token"| routers
    routers --> services
    services --> apiworker
    services -->|"service token"| srcapi
    services -->|"service token"| intelapi
    services -->|"service token"| agentsapi
    agentsworker -->|"service token + capability"| routers
    agentsworker -->|"service token"| srcapi
    intelworker -->|"service token"| srcapi
    srcworker --> sites
    srcworker --> search
    srcworker --> llm
    services --> llm
    agentsworker --> llm
    services --> gmail
    services --> enrich
    api --- pg
    src --- pg
    intel --- pg
    agents --- pg
    api --- redis
    src --- redis
    intel --- redis
    agents --- redis
```

## Services and ports

Ports are the local defaults. Each service has an HTTP process and, where noted, a separate worker process.

The product was renamed from Inroad to IntroLee on 1 January 2027. Names the running services must agree on still start with `inroad`: service token issuers and callers, settings, cookies, request headers, containers and databases. Changing one on one side only breaks sign-in or the calls between services.

| Service | Default port | Processes | Queue name | Owns |
|---|---|---|---|---|
| introlee-web | 3000 | Next.js server | none | Screens, session cookies |
| introlee-api | 8000 | `uvicorn app.main:app`, `arq app.jobs.worker.WorkerSettings` | `arq:queue` | Accounts, profiles, resumes, goals, saved companies, people, outreach, connections, settings, match runs |
| introlee-sourcing | 8001 | uvicorn, arq worker | `arq:sourcing` | Crawled pages, extracted facts with evidence, ATS boards and postings, public people, company signals, discovery and intake data |
| introlee-intelligence | 8002 | uvicorn, arq worker | `arq:intelligence` | Profile snapshots of opted-in users, imported opportunities, matches, ratings-based preferences |
| introlee-agents | 8003 | uvicorn, arq worker | `arq:agents` | Plans, missions, conversations and checkpoints, remembered facts, projects, review items |

The API keeps arq's default queue name so jobs already queued survive upgrades. The other three refuse to start with the shared default, so a worker on a shared Redis never takes another service's jobs.

## Who talks to whom

| Caller | Callee | Why |
|---|---|---|
| Browser | Web | Pages and assets |
| Web | API | Every data call, using the user's access token |
| API | Sourcing | Company research, match discovery, people and signal runs, customer and people searches |
| API | Intelligence | Send opted-in profile snapshots and ratings, read opportunity matches |
| API | Agents | Hand off goal runs, relay Ask IntroLee chat, tailoring, projects, industry and founder briefs |
| Agents | API | User-scoped tools under `/internal/v1` (read context, save matches, draft outreach, and so on) |
| Agents | Sourcing | Read-only catalogue search (companies, jobs, funding) |
| Intelligence | Sourcing | Read the signal feed |

Not allowed: the web calling anything except the API; sourcing calling the API or holding a user identifier; intelligence or sourcing calling agents. Agents has a configuration slot and client stub for intelligence, but no code path calls it today.

## Trust boundaries

```mermaid
flowchart TB
    subgraph untrusted["Untrusted"]
        browser["Browser"]
        webcontent["Public web content"]
    end
    subgraph edge["User-facing"]
        web["introlee-web"]
        apiedge["introlee-api public routes<br/>/api/*"]
    end
    subgraph internal["Service-to-service only"]
        internalroutes["introlee-api /internal/v1"]
        sourcing["introlee-sourcing /v1/*"]
        intelligence["introlee-intelligence"]
        agentsvc["introlee-agents /v1/*"]
    end

    browser -->|"user JWT"| apiedge
    browser --> web
    webcontent -->|"fetched by sourcing only"| sourcing
    apiedge -->|"Ed25519 service token"| sourcing
    apiedge -->|"Ed25519 service token"| intelligence
    apiedge -->|"Ed25519 service token"| agentsvc
    agentsvc -->|"service token + user capability"| internalroutes
```

1. **Browser to API.** A user signs in and receives a short-lived access token and a rotating refresh token. Every user-data query in the API is filtered by the authenticated user id.
2. **API to internal services.** The API signs each call with a short-lived Ed25519 service token whose audience names the callee. Each callee holds only the public keys of the issuers it trusts and an allow-list of caller names and scopes. With no keys configured, authenticated routes answer 503. There is no environment switch that disables the check. See [service-auth.md](service-auth.md).
3. **Agents to API.** The API's `/internal/v1` routes require both a valid service token and a per-user capability. A capability is a random token bound to one user, minted by the API when a chat turn or run starts, and held in Redis with an expiry. A service token alone acts for nobody.
4. **Sourcing and the open web.** Sourcing is the only service that fetches arbitrary site content. Its outbound fetcher checks for private addresses on every redirect hop, honours `robots.txt`, and never sends user data. Extracted facts keep a quote from the source page.
5. **Provider keys.** A user's own provider keys (Gmail OAuth tokens, enrichment keys, LLM keys) are encrypted at rest with a Fernet key in the API and are write-only through the API.

### What may cross from the API to sourcing

Only generic, non-personal inputs: a company domain and request id for research; and for discovery a small number of target role titles, a few generic skill terms, a city and a remote flag. Anything shaped like an email, URL, profile link or phone number is removed before the call, and sourcing refuses it again on arrival. The API removes the user's already-saved companies from discovery results after they come back, so saved companies are never sent.

### What the API sends to intelligence

Only for users who opt in: roles, skills, location, work preference, saved company domains, years worked and excluded countries. Never resume text, name or contact details.

## What each service owns

```mermaid
flowchart LR
    subgraph private["Private to introlee-api"]
        a1["Accounts and tokens"]
        a2["Profile and parsed resume"]
        a3["Goals and run history"]
        a4["Saved companies, people, notes"]
        a5["Outreach drafts, sends, replies"]
        a6["Connections and encrypted keys"]
        a7["Per-user ranking of candidates"]
    end
    subgraph public["Public data in introlee-sourcing"]
        s1["Crawled pages and evidence"]
        s2["Company facts and dossier"]
        s3["ATS boards and postings"]
        s4["Public people on company pages"]
        s5["Signals and news"]
        s6["Intake of public registers and directories"]
    end
    subgraph derived["Derived in other services"]
        i1["intelligence: opportunity matches"]
        g1["agents: plans, memory, conversations"]
    end
    private -->|"domain, generic roles and skills"| public
    public -->|"dossier, candidates, people, signals"| private
    private -->|"opt-in snapshots, ratings"| i1
    private -->|"goal hand-off, chat turns"| g1
```

## Request flows

### Research a company

The person asks for research on a company by domain. The API queues a job and streams progress to the browser. The job asks sourcing for a dossier, adds the person's own enrichment, and saves the result.

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as API
    participant R as Redis
    participant W as API worker
    participant S as Sourcing
    participant SW as Sourcing worker
    participant P as Postgres

    B->>A: POST /api/companies/research/stream (user token)
    A->>R: enqueue complete_company_research
    A-->>B: open event stream, replay from Redis list
    W->>R: take job
    W->>S: POST /v1/company-research (domain, request id)
    S->>SW: enqueue research run
    SW->>SW: crawl, extract facts with evidence
    SW->>S: write dossier to sourcing schema
    loop until terminal state
        W->>S: GET run status
        W->>R: append progress event
        R-->>A: new events
        A-->>B: progress
    end
    W->>S: GET dossier
    W->>S: start people and signal runs
    W->>P: save company, apply user enrichment overlay
    W->>R: append terminal event
    A-->>B: complete
```

Progress is a per-user list in Redis with an expiry. If the API restarts or the connection drops, the browser reconnects and the stream replays from the start. Shared public research younger than a configured age is reused instead of fetched again, unless the person asks for a fresh run.

### Run matching

A match run finds companies for a goal. In the job-seeker journey the API builds search queries from the goal, asks sourcing for candidates, ranks them with deterministic rules, saves the best, and researches each saved company. When agents is enabled, the run is handed off instead and agents plans and executes it.

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as API
    participant W as API worker
    participant S as Sourcing
    participant G as Agents

    B->>A: POST /api/goals/{id}/job-seeker/match
    A->>A: create pipeline run (pending)
    A-->>B: run id
    Note over A,W: a dispatcher cron starts it when the person has a free slot
    alt agents disabled (default)
        W->>S: discover candidates (generic roles, skills, city)
        W->>W: rank, drop saved companies, save matches
        W->>S: research each saved company
    else agents enabled
        W->>A: mint capability for the user
        W->>G: start plan (run id, goal, capability)
        G->>S: search companies and jobs
        G->>A: /internal/v1 save matches, finish run
    end
    loop poll
        B->>A: GET /api/goals/{id}/job-seeker/match/{run}
        A-->>B: status and results
    end
```

### Send outreach

A draft is written from evidence, checked, and then sent only after the person approves it (or, if they opted in and the rules allow, automatically). Sending goes through the person's own Gmail account.

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as API
    participant W as API worker
    participant L as LLM provider
    participant M as Gmail

    B->>A: POST /api/people/{id}/outreach/0
    A->>W: enqueue draft_outreach_job
    W->>W: build evidence pack, choose angle
    W->>L: ask for one structured answer
    W->>W: check answer, repair up to a limit, or refuse
    W->>A: save draft
    B->>A: POST .../send/0/schedule (or send now)
    A->>A: send guard checks (trust, caps, do-not-contact)
    loop every minute
        W->>A: find drafts that are due
        W->>M: send from the user's account
    end
    loop every 30 minutes
        W->>M: read message headers for replies and bounces
        W->>A: stop follow-ups, mark replied or bounced
    end
```

The full rules are in [outreach.md](outreach.md).

## Failure behaviour

- A worker that dies mid-run does not lose work. Runs are rows in Postgres with a status; recovery jobs re-offer or fail runs that have gone quiet.
- A model or provider outage degrades a feature rather than breaking a goal: the agents planner falls back to a fixed default plan, and the API's fixed pipelines run when agents is disabled.
- Missing data is shown as unknown, never as a negative fact.
- Optional collectors in sourcing are off unless their flag is set. A disabled collector returns "not collected" and the API passes that through.
