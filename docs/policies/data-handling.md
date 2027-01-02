# Data handling

This page explains what personal data Introlee stores, which service holds it, what is sent to other services and third parties, and how long it is kept. It describes what the code does, and it says plainly where the code does not do something (for example, there is no self-service data export yet). Introlee makes no compliance certification claims.

## Principles

1. **Each service gets only what it needs.** The public-data service never receives user data. The matching service receives a small, derived snapshot, and only for users who opted in.
2. **Secrets are encrypted at rest.** User-supplied provider keys and OAuth tokens are encrypted with a key that is independent of the login-signing secret. See [security overview](../security/overview.md).
3. **Uploads are processed in memory.** A resume file is parsed and discarded; the parsed fields are kept, not the file. A file attached in Ask Introlee is read and discarded the same way, but the text read from it is kept with the chat, so later questions can use it.
4. **Everything a user owns is filtered by user.** Every query against a user-data table filters by the signed-in user. The application is the only enforcement point, as there is no database row-level security, so this is treated as the highest-severity class of bug.

## What `introlee-api` stores about a user

| Data | Where | Notes |
| --- | --- | --- |
| Email, name, password hash | `users` | Passwords are hashed with bcrypt. Email addresses are verified by a single-use link |
| Session records | `refresh_tokens`, `auth_tokens` | Only a SHA-256 hash of each token is stored, never the token itself |
| Profile and parsed resume | `profiles` | Target roles, skills, work history, location, preferences, summary, projects, certificates, languages. The original file is not stored |
| Goals, saved companies, people, contact status | goal, company, person tables | Created by the user's own searches and actions |
| Outreach drafts, edits, send log | outreach tables | Draft text, the user's edits, timestamps, recipient address, delivery outcome |
| Do-not-contact list | `do_not_contact` | Addresses and domains the user never wants to email |
| Provider connections | `connections` | Encrypted API keys and OAuth access and refresh tokens (Gmail, Apollo, Hunter and others). See below |
| Pages found by searching for the user's name | `profile_name_matches` | Address and title of each page, and the user's answer. For a page they refuse, only a hash of its address |
| Settings and LLM assignments | settings tables | Preferences, and which model provider is used for which purpose |
| Match ratings, notifications | rating and notification tables | The user's feedback on matches, used to tune matching |

All of these tables reference the user with a cascading foreign key, so removing a user row removes the dependent rows.

### Provider connections

A user can connect their own Gmail account and their own enrichment and language-model keys. Keys and tokens are encrypted with Fernet before they are written. The API never returns a stored key or token to the browser; it is decrypted only inside the service that makes the provider call. Gmail access requests two scopes: `gmail.compose` (to create drafts and send the messages the user approved) and `gmail.metadata` (message headers only, to detect replies and bounces; message bodies are never read). Sign-in with Google requests only `openid email profile`.

Disconnecting a provider deletes the stored credential.

## What leaves `introlee-api`

| Destination | What is sent | What is not |
| --- | --- | --- |
| `introlee-sourcing` (company discovery) | A structured, minimised request: target roles, a few generic skill terms, a city-level location and a remote flag | Resume text, work history, summary, name, anything identifying |
| `introlee-sourcing` (company research) | A company domain or name | Any user identifier, profile, saved company list or enrichment result |
| `introlee-intelligence` | For opted-in users only: target roles, skills, location, work preference, saved company domains, a computed years-of-experience number and excluded countries | The work history itself, the resume, the name, the email address. When a user opts out or is deleted, the copy is deleted from intelligence |
| Language-model providers | The text a feature needs to do its job (for example the resume text when parsing a resume, company facts when drafting, or the parts of an attached file a question is about). A picture attached in Ask Introlee is sent once, to be read | Passwords, tokens, other users' data |
| Gmail | The message the user approved, to the recipient the user chose | Nothing is sent without a connected Gmail and an approved or rule-approved draft |
| Enrichment providers | A person's name and company domain, when the user asks to find a contact, using the user's own key | Anything else |
| Tavily | The user's own name and their company or city, only when they press the button to search for their name. Off by default | The email address, the resume, the rest of the profile |

See [third-party services](third-party-services.md) for the full list. A caller that uses its own key controls that provider's terms of service with it.

Resume parsing always runs on the platform's model key and not on a user's own key, so a user's resume text goes to the platform operator's configured model provider. A self-hoster chooses that provider in settings.

### Signup lookup

When a user verifies an email address, an optional lookup can pre-fill the profile from public facts: Gravatar is queried by a hash of the address, and GitHub is queried for a public email match. Anything found is held as an unconfirmed draft that is deleted after a short time (a configurable window of hours) if the user does not confirm it, and a periodic job removes expired drafts. The lookup can be turned off in configuration. A link a user pastes during onboarding is read through GitHub's API or as a personal-site description. LinkedIn pages are not fetched for this.

## What `introlee-sourcing` stores

`introlee-sourcing` holds public information about companies, with the page each fact came from. It receives no user data (this is a documented boundary, see [security overview](../security/overview.md)).

When people collection is enabled, it records people a company's own site publishes: a name and job title, and the page they appeared on. It does not guess email addresses, fetch profile pages on other sites, or use LinkedIn, search engines or enrichment vendors for this.

| Control | Behaviour |
| --- | --- |
| Retention | Observations are kept for a limited window (90 days as a provisional setting) and then refreshed or dropped |
| Suppression | A keyed (HMAC) ledger stores a one-way fingerprint of a suppressed person or domain so they are not collected again. The ledger holds no readable name |
| Erasure | Implemented as database functions in `app/db/people_privacy.py` and invoked by an operator |
| Start-up guard | Turning on any people flag requires an explicit environment value and a valid suppression keyring, or the process refuses to start |

To ask for removal, see the [crawler page](crawler.md#removal-requests-and-problems).

## Retention and deletion as implemented

| Data | Retention |
| --- | --- |
| Access token | 15 minutes |
| Refresh token | 7 days, and revoked on logout, on password change and on password reset |
| Email verification link | 24 hours |
| Password reset link | 1 hour |
| Unconfirmed signup lookup | Deleted after the configured window, 24 hours by default |
| Pages found by name | Deleted after 30 days without an answer. A refused page keeps only a hash of its address |
| Rate-limit counters (Redis) | Expire with their window; keys are hashed so Redis never holds a plain email address or IP |
| Shared public research | Reused for a short period, then refreshed |
| Reply watching | Threads older than 45 days are no longer checked |
| Uploaded resume file | Not stored |
| File attached in Ask Introlee | The file is not stored. What was read from it waits up to 2 hours in Redis, then stays with the chat it was sent in |
| Ask Introlee chats and the text of their files | Until the person deletes the chat or the account, or after 30 days without use |
| Service logs | Request logs are written by the deployment; retention is the operator's choice |

### Deleting an account

Settings has "Delete account" (`POST /api/auth/delete-account`). The person types their email and, when they have one, their password. `introlee-agents` is erased first; if it cannot be, nothing is deleted. The database then removes every row that belongs to the user. The opportunity sync removes their copy in `introlee-intelligence` on its next run. Shared public research stays. Access granted to Google is not revoked at Google; the person can remove it from their Google account.

Product events already sent to PostHog are not deleted with the account. A person who wants them removed writes to a contact address below before deleting the account, because the account ID is what finds them. The steps are in [ADR 0020](../decisions/0020-product-analytics-from-the-browser.md).

### What is not implemented

- There is no self-service "export my data" endpoint. Users who want a copy of their data should write to abdulmoiz3140@gmail.com or abdul.moiz@devweekends.com.
- Retention windows for people records are provisional and may change.
- Self-hosters are the controller of their own deployment's data and are responsible for backups and for any legal obligations that apply to them.

## Logs and analytics

The API logs requests with a request ID and the authenticated user ID. Rate-limit and send-guard events are logged by limit name, not by address. A refused request is logged with its error code and path, never with what was sent. Errors from providers are logged without echoing stored credentials. The web app includes no advertising code. When configured, it sends ten named product events to PostHog, with the account ID or a random ID and no names, emails or text (see [ADR 0020](../decisions/0020-product-analytics-from-the-browser.md)). It also counts page views with Vercel Web Analytics, without the query or fragment of the address. The project's privacy page states that user information is not sold and is not used for advertising, and nothing in the code contradicts that: there is no integration that exports user data to a data buyer or ad network.

## Contact

Questions about data handling: abdulmoiz3140@gmail.com or abdul.moiz@devweekends.com.
