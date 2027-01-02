# Architecture

This section describes how Introlee is built: the services, what each one owns, how they talk to each other, and how the main user journeys move through them. It is written for engineers who want to run, review or contribute to the code. Every page describes what exists in the repositories today.

Introlee is split into five long-running services and one scaffold. Each service is its own repository with its own database schema and its own queue.

| Service | Repository | Role |
|---|---|---|
| Web | `introlee-web` | Next.js app. The only thing a browser talks to. |
| API | `introlee-api` | FastAPI app and arq worker. Owns users and all personal data. The only public API. |
| Sourcing | `introlee-sourcing` | Reads the public web and builds company data. Holds no user data. |
| Intelligence | `introlee-intelligence` | Matches public opportunities to opted-in profiles. |
| Agents | `introlee-agents` | Planner, sub-agents and the Ask Introlee chat. |
| Admin | `introlee-admin` | Maintainer panel. Currently a scaffold, see [services/admin.md](services/admin.md). |

## Reading order

Start with the overview, then read the pages for the services you will touch.

1. [overview.md](overview.md): system context, services and ports, trust boundaries, and the three main request flows.
2. [service-auth.md](service-auth.md): how services prove who they are to each other.
3. [data-model.md](data-model.md): what is stored where.
4. [configuration.md](configuration.md): how settings and feature flags work.
5. [async-jobs.md](async-jobs.md): workers, queues and scheduled jobs.
6. Service pages:
   - [services/api.md](services/api.md)
   - [services/web.md](services/web.md)
   - [services/sourcing.md](services/sourcing.md)
   - [services/intelligence.md](services/intelligence.md)
   - [services/agents.md](services/agents.md)
   - [services/admin.md](services/admin.md)
7. [onboarding-intake.md](onboarding-intake.md): the adaptive first screen and how it decides.
8. [outreach.md](outreach.md): drafting, scheduling and sending outreach, and the safety rules around it.
9. [industry-explore.md](industry-explore.md): how Explore defines, builds, copies and shows industries.
10. [job-seeker-matching.md](job-seeker-matching.md): hiring evidence, profile readiness and career fields in a job search.

## Related documents

- [LLM providers flow](llm-providers.md): where model calls happen and which provider interface each service uses.
- [Code standards](../engineering/code-standards.md) and [design tokens](../design/tokens.md): rules for contributors.

## Design rules that run through every page

- The browser talks to the API only. No other service is exposed to it.
- Sourcing never receives user data. It gets a company domain, or a small generic search request, and returns public data.
- Services call each other with short-lived signed service tokens. A service token alone never acts for a user.
- Long work runs in a worker, never inside a web request.
- Anything that could send mail or spend paid provider quota is gated, capped and logged.
