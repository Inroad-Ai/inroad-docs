<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/introlee-logo-dark.png">
    <img alt="IntroLee" src=".github/assets/introlee-logo-light.png" height="56">
  </picture>
</p>

<h3 align="center">IntroLee documentation</h3>

<p align="center">
  A job search platform that replaces the job board with a pipeline.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" /></a>
  <a href="https://www.devweekends.com/dwosi"><img src="https://img.shields.io/badge/part%20of-DWOSI-f2a91c" alt="Part of DWOSI" /></a>
</p>

<p align="center">
  <img alt="The IntroLee landing page" src=".github/assets/introlee-preview.png" width="900">
</p>

---

Build your profile once. IntroLee matches you to companies that actually fit,
researches each one in depth, and drafts outreach grounded in that
research, not a template with the company name swapped in.

This repository is the documentation for the whole project: what IntroLee is,
how it is built, how to run it, how to contribute, and why the main
decisions were made. It holds no application code.

## Repositories

| Repo | What it is | License |
| --- | --- | --- |
| [`introlee-web`](https://github.com/IntroLee-Ai/introlee-web) | Next.js frontend. Talks only to `introlee-api` | MIT |
| [`introlee-api`](https://github.com/IntroLee-Ai/introlee-api) | FastAPI backend and worker: users, auth, profile, matching, outreach, Gmail. The only API the web calls | FSL-1.1-Apache-2.0 |
| [`introlee-sourcing`](https://github.com/IntroLee-Ai/introlee-sourcing) | Reads the public web: company discovery, crawling, ATS boards, people, signals. Holds no user data | FSL-1.1-Apache-2.0 |
| [`introlee-intelligence`](https://github.com/IntroLee-Ai/introlee-intelligence) | Matching and the opportunity feed | FSL-1.1-Apache-2.0 |
| [`introlee-agents`](https://github.com/IntroLee-Ai/introlee-agents) | The agent system: planner, sub-agents and the conversational concierge | FSL-1.1-Apache-2.0 |
| [`introlee-admin`](https://github.com/IntroLee-Ai/introlee-admin) | Admin panel for maintainers. Early stage | MIT |
| [`introlee-docs`](https://github.com/IntroLee-Ai/introlee-docs) | This repo | MIT |

FSL-1.1-Apache-2.0 is source-available: you can read, run, modify and
contribute, but not use the code for a competing commercial product, and each
release becomes Apache-2.0 after two years. See each repo's `LICENSE`.

## Documentation map

| Section | What you will find |
| --- | --- |
| [Product](docs/product/README.md) | What IntroLee is, who it is for, how it works for a user, features, a glossary |
| [Architecture](docs/architecture/README.md) | The system overview, each service, the data model, service authentication, background jobs, LLM providers and data sources |
| [Design](docs/design/README.md) | The design guideline: foundations, tokens, components, patterns, motion, accessibility, voice and brand assets |
| [Engineering](docs/engineering/README.md) | Getting started, repository map, code standards, testing, CI and releases, migrations, how to add a data source or an agent tool, troubleshooting |
| [Policies](docs/policies/README.md) | The crawler policy, data handling, outreach and consent, third-party services |
| [Security](docs/security/README.md) | The security model, a hardening checklist for self-hosting, how to report a vulnerability |
| [Decisions](docs/decisions/README.md) | Architecture decision records: why the system is built the way it is |

## Where to start

- **Just want to know what this is:** [Product overview](docs/product/overview.md), then [How it works](docs/product/how-it-works.md).
- **Want to run it:** [Getting started](docs/engineering/getting-started.md).
- **Want to contribute:** [CONTRIBUTING.md](CONTRIBUTING.md), then [Contributing workflow](docs/engineering/contributing-workflow.md) and [Code standards](docs/engineering/code-standards.md).
- **Want to understand the design of the system:** [Architecture overview](docs/architecture/overview.md) and the [decision records](docs/decisions/README.md).
- **Building UI:** [Design guideline](docs/design/README.md).
- **Running it yourself in production:** [Hardening checklist](docs/security/hardening-checklist.md).

## Architecture in one picture

The browser talks only to `introlee-api`. When a user researches a company or
runs matching, the API calls `introlee-sourcing` with a short-lived signed
service token, sending only a domain or a minimised request. Sourcing returns
public company data with evidence, and the API ranks it, adds the user's own
context and saves it per user. Each service owns its own tables and
migrations, with no cross-service foreign keys. The full picture, with
diagrams, is in the [architecture overview](docs/architecture/overview.md).

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) and the
[Code of Conduct](CODE_OF_CONDUCT.md) first. Every commit needs a sign-off
(`git commit -s`).

## Security

Report vulnerabilities privately, never in a public issue. See
[SECURITY.md](SECURITY.md) and [docs/security/reporting.md](docs/security/reporting.md).

## License

[MIT](LICENSE).

The IntroLee name and logo are not covered by the license: see [TRADEMARKS.md](TRADEMARKS.md).

---

<p align="center">
  <a href="https://www.devweekends.com/dwosi">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://www.devweekends.com/brand/dw-wordmark-white.png">
      <img alt="Dev Weekends" src="https://www.devweekends.com/brand/dw-wordmark-black.png" height="32">
    </picture>
  </a>
</p>

<p align="center">
  <strong>IntroLee is part of <a href="https://www.devweekends.com/dwosi">DWOSI</a>, the Dev Weekends Open Source Initiative.</strong><br>
  DWOSI is an initiative of <a href="https://devweekends.com/">Dev Weekends</a>. Free and open to every contributor.
</p>

<p align="center">
  <a href="https://introlee.com">introlee.com</a> ·
  <a href="https://devweekends.com/">Website</a> ·
  <a href="https://www.devweekends.com/dwosi">DWOSI</a> ·
  <a href="https://www.linkedin.com/company/devweekends/">LinkedIn</a> ·
  <a href="https://www.instagram.com/devweekends">Instagram</a> ·
  <a href="https://www.youtube.com/@devweekends">YouTube</a> ·
  <a href="https://discord.gg/Cy7Rgkf4Up">Discord</a>
</p>

<p align="center">
  Maintained by <strong>Abdul Moiz</strong> ·
  <a href="https://github.com/Abdul-Moiz31">GitHub</a> ·
  <a href="https://www.linkedin.com/in/im-abdulmoiz/">LinkedIn</a> ·
  <a href="https://medium.com/@iam-abdulmoiz">Medium</a> ·
  <a href="https://iamabdul-moiz.vercel.app/">Portfolio</a><br>
  <a href="mailto:abdul.moiz@devweekends.com">abdul.moiz@devweekends.com</a> ·
  <a href="mailto:abdulmoiz3140@gmail.com">abdulmoiz3140@gmail.com</a>
</p>
