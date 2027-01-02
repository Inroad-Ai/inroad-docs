# Third-party services

Introlee calls a number of external services. This page lists each one, what Introlee sends it, and which part of the system makes the call. It is grounded in the integration code in each repository. A self-hoster can leave most of these switched off by not configuring their credentials; the table says which ones are required and which are optional.

## Summary

| Service | Used by | Purpose | Required |
| --- | --- | --- | --- |
| Google (sign-in and Gmail) | `introlee-api` | Sign in with Google, send and draft email from the user's mailbox, detect replies | Optional |
| Apollo, Hunter, Prospeo | `introlee-api` | Contact enrichment with the user's own account or key | Optional, user supplied |
| Language-model providers | `introlee-api`, `introlee-sourcing`, `introlee-agents` | Resume parsing, extraction, drafting, agent reasoning | One is needed for AI features |
| Olostep | `introlee-api`, `introlee-sourcing` | Fetching and searching pages that only render in a browser | Optional |
| Gravatar, GitHub | `introlee-api` | Optional signup pre-fill | Optional |
| Tavily | `introlee-api` | Search by name on the profile page | Optional, off by default |
| Applicant-tracking systems | `introlee-sourcing` | Public job listings | Part of the public-data service |
| Open data (Hacker News, GDELT, Bluesky, Wikidata, news RSS) | `introlee-api`, `introlee-sourcing` | Hiring and news signals | Optional per source |
| Google public DNS | `introlee-api` | Checking a sender domain's mail setup | Optional |
| PostHog | `introlee-web` | Counting product events | Optional |

Nothing here is a statement that a provider endorses Introlee. Each provider's own terms govern its API. Users who connect their own account or key accept that provider's terms directly.

## Google (sign-in and Gmail)

| Flow | Scopes | What is sent and stored |
| --- | --- | --- |
| Sign in with Google | `openid email profile` | Google returns the user's verified email and name. The OAuth `state` is a signed, short-lived token. The client secret never reaches the browser, because the code exchange happens on the API |
| Connect Gmail | `gmail.compose`, `gmail.metadata` | The user authorises their own mailbox. Introlee stores the access and refresh tokens encrypted. It sends the message the user approved to the recipient the user chose, and it reads message headers (not bodies) to see replies and bounces |
| Account email | `gmail.send` on a dedicated sender account | Verification and password-reset emails are sent from a configured sender address, with a refresh token held by the operator |

Gmail data is used only to run the user's own outreach. It is not used for advertising or to train models, and it is not shared with other users. See [outreach and consent](outreach-and-consent.md).

## Enrichment providers

Apollo (OAuth) and Hunter and Prospeo (API key) let a user find a professional email address for a person at a company. The user connects their own account, so the lookups run on the user's credentials, are counted against a per-user monthly cap, and are subject to that provider's terms.

Sent: a person's name together with a company domain or organisation name. Received: an email address and a confidence status that Introlee uses for its send guards. Introlee stores the result with the person record. If a provider reports that the person has opted out of its data, the result is not used.

## Language-model providers

The code supports OpenAI, Anthropic (Claude), Google Gemini, xAI (Grok), Groq and ModelScope. Which provider is used is configuration:

- A platform default set by the operator, in each service's environment. In `introlee-agents`, a failed call can move to any other provider whose key is in that service's environment, so each of those providers may receive the question.
- Optional per-user keys (bring your own key), which users can assign to different purposes. A key is validated against the provider when saved, then stored encrypted.
- Resume parsing always runs on the platform's configured provider and never on a user's own key.

What a model receives depends on the feature:

| Feature | Sent to the model |
| --- | --- |
| Resume parsing | The text extracted from the uploaded resume |
| Matching and fit | Company facts and the profile fields needed to judge fit |
| Drafting outreach | The user's relevant profile facts and public facts about the company and person |
| Public-data extraction (`introlee-sourcing`) | Text from public company pages. No user data |
| Agents and Ask Introlee | The user's question and the context tools return, scoped to that user. This includes text from files the user attached. A picture or scan is sent once so its text can be read, without its location data |

Providers retain and use API data under their own terms, which a deployer should read before choosing one. Passwords, tokens and keys are never put in a prompt.

## Olostep

Olostep is a scraping and search API used when a page cannot be fetched with plain HTTP, or when a gap in public data needs filling. In `introlee-sourcing` the client may contact only the configured Olostep host over HTTPS, with no redirects, and each call is counted against a per-run call budget, and only pages the site's `robots.txt` allows are sent. Sent: a public URL or a search query about a company or role. Not sent: user data.

The older research path in `introlee-api` also uses Olostep, including for sources that block plain HTTP. Operators should check that their use of any page through such a service complies with that site's terms before enabling it.

## Signup pre-fill: Gravatar and GitHub

When enabled, a verified address is looked up on Gravatar by hash, and on GitHub for a public email match. A GitHub profile link the user pastes is read through GitHub's API. Results are held as an unconfirmed draft and deleted after a short window. LinkedIn is not fetched.

## Search by name: Tavily

A person can press a button on their profile to search the web for pages about themselves. `introlee-api` then calls Tavily's search API directly. This search does not go through `introlee-sourcing`, which receives no user data ([ADR 0007](../decisions/0007-minimal-data-across-service-boundary.md)).

Sent: the person's name and their company, or their city when there is no company. Not sent: the email address, the resume or anything else on the profile. The screen names the exact values and Tavily before the button is pressed.

Tavily's terms, read on 31 December 2026, allow use inside a product. They also let Tavily keep a search, use it to improve its services and pass it to search index providers, and they forbid building person-level datasets and using results to judge someone's eligibility for work, housing or credit. Introlee uses the results only to ask the person "Is this you?". Pages are not opened, and people-search sites and pages about crime, health or family matters are left out.

It is off unless the operator sets `INROAD_PROFILE_NAME_SEARCH_ENABLED=true` and `INROAD_TAVILY_API_KEY`. Each search spends 2 Tavily credits. One person can search 3 times a day, and `INROAD_PROFILE_NAME_SEARCH_DAILY_CAP` (default 15) limits everyone together.

## Applicant-tracking systems

`introlee-sourcing` has adapters for the public listing endpoints of Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee, Workday and iCIMS. Each adapter contacts fixed provider hosts only, over HTTPS, through the same SSRF-protected fetcher as the crawler. Only public job postings are read.

## Open data sources

| Source | What is read | Notes |
| --- | --- | --- |
| Hacker News (public API and search) | Hiring posts | Public posts |
| GDELT | Article metadata (headline, URL, publisher, time) | An index, not the articles. No URL in a record is fetched |
| Bluesky Jetstream | Public posts about hiring | Only the text, time and links are kept. The author is dropped on purpose |
| Wikidata | Company identifiers | Public data |
| News RSS | Headlines about a company | Public feeds |

These sources are queried with a company name or domain, never with user data. Source terms apply, and operators remain responsible for respecting each source's rate limits and license.

## Google public DNS

The sender-domain check looks up SPF, DMARC and DKIM records for the user's own sending domain through Google's DNS-over-HTTPS service. Only the domain name is sent.

## PostHog

When a project key is set, the browser sends ten named product events, such as a sign-in or a finished setup, to PostHog in the United States. Sent: the event name, a fixed label such as the journey, the environment, and the account ID or a random ID. PostHog also receives the browser's internet address and browser type. Not sent: names, emails, resume content, typed text and page addresses. See [ADR 0020](../decisions/0020-product-analytics-from-the-browser.md).

## Logos and trademarks

Company, provider and product logos shown in the interface, for example on the Integrations screen and next to company names, belong to their owners and are used only to identify those services. Their use does not imply affiliation, endorsement or sponsorship. If you own a logo and want it removed, write to abdulmoiz3140@gmail.com or abdul.moiz@devweekends.com and it will be taken down. The Introlee name and logo are covered separately in each repository's `TRADEMARKS.md`.

## Checking the list

To audit outbound calls yourself, search the code for the host names above. In `introlee-sourcing`, all discovery traffic goes through `app/net/fetcher.py`, and in `introlee-api` the HTTP clients live in `app/services/connectors/` and `app/utils/http_client.py`. If you find a service that is not listed here, that is a documentation bug; please report it as a normal issue.
