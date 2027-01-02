# Policies

These pages describe how Introlee behaves toward the sites it reads, the people whose data it handles, the people who receive outreach, and the third-party services it depends on. Each page is written from the code in the repositories, not from intent, and each names the place in the code where the behaviour lives so you can check it.

Introlee does not claim any compliance certification. These pages describe implemented behaviour, and they list the gaps we know about so that nobody has to guess.

## Index

| Page | Read it if you are | What it covers |
| --- | --- | --- |
| [Crawler](crawler.md) | a site owner who found `IntroleeSourcingBot` in your logs | User-Agent, robots.txt handling, politeness, what is collected, how to opt out |
| [Data handling](data-handling.md) | a user, or an operator deciding what to store | What personal data is stored, what leaves each service, retention and deletion |
| [Outreach and consent](outreach-and-consent.md) | a user sending email through Introlee, or a recipient | Do-not-contact, send limits, reply and bounce handling, user review |
| [Third-party services](third-party-services.md) | a self-hoster or reviewer | Every external service the code calls, and what each one receives |

Security topics (threat model, hardening, vulnerability reporting) live in [the security section](../security/README.md).

## How the system is split

Introlee is several services. The split matters for privacy, because each service is only given the data it needs.

| Service | Role | Personal data it holds |
| --- | --- | --- |
| `introlee-web` | Browser application | Session cookies in the user's own browser |
| `introlee-api` | Accounts, profiles, outreach, orchestration | Accounts, profiles, parsed resumes, drafts, send history, encrypted provider keys |
| `introlee-sourcing` | Reads public company websites and open data | Public company facts; people named on company sites, with retention and suppression |
| `introlee-intelligence` | Scores public signals against opted-in profile snapshots | A minimal snapshot per opted-in user |
| `introlee-agents` | Agent runtime behind goals and Ask Introlee | Plans and their results, remembered facts, and Ask Introlee chats with the text read from attached files. Calls back into `introlee-api` for everything else |
| `introlee-admin` | Operator interface | Whatever an operator is permitted to view |

## Contact

For questions about any policy, or to ask that a person or domain be removed from collection, write to abdulmoiz3140@gmail.com or abdul.moiz@devweekends.com. To report a vulnerability, use the private process in [reporting](../security/reporting.md) instead.
