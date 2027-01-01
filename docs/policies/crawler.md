# IntroLeeSourcingBot

IntroLeeSourcingBot is the web crawler run by `introlee-sourcing`, the public-data service behind IntroLee. It reads the public pages of company websites so that job seekers can learn about a company before they reach out. It identifies itself honestly, obeys `robots.txt`, rate-limits itself per host, and stops if you tell it to. This page is the page its User-Agent points to, and everything here is checked against the crawler's source.

## How to recognise it

Every request carries this header:

```
User-Agent: IntroLeeSourcingBot/1.0 (+https://github.com/IntroLee-Ai/introlee-sourcing#crawling-and-data-policy)
```

The product token is `IntroLeeSourcingBot`. The same constant is used for the HTTP header and for matching `robots.txt` groups, so the bot cannot claim one identity on the wire and another when it reads your rules. It lives in `introlee-sourcing/app/net/identity.py`. The link in the header leads to the "Crawling and data policy" section of the `introlee-sourcing` README, which summarises this page.

The crawler sends `Accept-Encoding: gzip` and `Accept-Language: en-US,en;q=0.9`. It does not log in, submit forms or run your scripts.

## robots.txt behaviour

The crawler follows RFC 9309 and reads `robots.txt` before it reads anything else on a host.

| What the crawler finds | What it does |
| --- | --- |
| `robots.txt` returns a 2xx response | Parses it (user-agent groups, longest-match Allow and Disallow, `*` and `$`) and obeys it |
| `robots.txt` returns a 4xx other than 429 | Treats the site as having no restrictions |
| `robots.txt` returns 5xx or 429, or the request fails | Treats the rules as unknown and does not fetch the site |
| A redirect lands on a different host | Checks the new host's `robots.txt` as well |
| A page is disallowed | Skips it. If the homepage is disallowed, the run ends without fetching it |
| A sitemap on the host is disallowed | Skips it |

A rule written for `User-agent: IntroLeeSourcingBot` takes precedence over `User-agent: *`.

### Crawl-delay

`Crawl-delay` is not part of RFC 9309, but the crawler honours it. When your `robots.txt` sets one for the bot, requests to your host become serial and are spaced by that delay. If you ask for a delay longer than 10 seconds, the crawler does not crawl your site at all, rather than ignoring your request.

### Other signals

Pages that carry `noindex`, `noarchive`, `nosnippet` or `nofollow` in a robots meta tag or an `X-Robots-Tag` header are honoured by the signals collector. Some collection paths are stricter than the default. People collection treats a missing `robots.txt` answer as a full disallow, and the fallback that fetches pages through a rendering service checks `robots.txt` first.

## Politeness

The crawler is designed to be a light visitor.

- It fetches a bounded number of pages per company per visit (a few dozen at most), to a shallow link depth, within a short overall time limit.
- It opens only a small number of parallel connections to any one host.
- Requests have strict connect, read and size limits, and responses are cut off while streaming if they are too large.
- Only transient errors (502, 503, 504) are retried, a small number of times. A refusal is never retried.
- Results are reused for a period instead of being fetched again, so a repeat request from a user does not always mean a repeat visit to your site.
- It runs as a queued job with per-caller quotas, so one user cannot make it hammer a single site.

The exact figures are configuration in `introlee-sourcing/app/domain/website_crawl.py` and are subject to change. We do not publish them as guarantees; the behaviours above are.

## Where it goes

The crawler reads a company's own website, plus the public job-board and open-data endpoints that company is known to use. It does not follow links to arbitrary third-party sites.

- **Company pages:** the homepage, about, products, careers, team, leadership, newsroom, press and blog pages.
- **Sitemaps** listed in `robots.txt`.
- **Job boards:** when a company's site links to a supported applicant-tracking system (for example Greenhouse, Lever, Ashby, Workday or iCIMS), the public listings endpoint of that board, and nothing else on the host. These adapters talk to fixed provider hosts only.
- **Open data** such as public hiring threads and news indexes, through their public APIs. See [third-party services](third-party-services.md).

For pages that only render in a browser, the crawler may ask a rendering service (Olostep) to fetch the page on its behalf. That request is made only for pages your `robots.txt` allows.

### Network safety

All website traffic goes through one fetcher (`app/net/fetcher.py`). Before connecting it resolves the host and refuses private, loopback, link-local, multicast, reserved and cloud-metadata addresses. Redirects are followed manually and each hop is revalidated, and responses are size-capped. This protects third parties from being reached through the crawler as much as it protects IntroLee.

## What it collects

| Category | What is stored | What is not |
| --- | --- | --- |
| Company facts | What the company does, products, locations, open roles, funding and news mentions, each with its source URL | Page contents are not mirrored wholesale |
| People named on your site | A published name and job title, with the page they appeared on | No email addresses are guessed; no profile URLs on other sites are fetched; no LinkedIn or search-engine lookups |
| Technical | The URL fetched, status, size, timing | Your visitors' data, anything behind a login |

People records are kept for a limited time (90 days for observations, a provisional setting) and then refreshed or dropped. A keyed (HMAC) suppression ledger prevents a suppressed person or domain from being collected again. Turning people collection on requires an explicit environment setting and a valid suppression keyring, or the service refuses to start. See [data handling](data-handling.md).

## How to opt out

Add this to `https://your-site/robots.txt`. The bot checks it on every run:

```
User-agent: IntroLeeSourcingBot
Disallow: /
```

Disallowing `*` also stops it. To slow it down instead, set `Crawl-delay` for `IntroLeeSourcingBot`. To allow most of your site but not a section, use a normal `Disallow: /private/` rule.

## Removal requests and problems

If a person's details appear in IntroLee and should not, or if the crawler misbehaves on your site, write to abdulmoiz3140@gmail.com or abdul.moiz@devweekends.com with the domain, the person's name if relevant, and what you saw in your logs (time and path help). Removal is recorded as a one-way keyed fingerprint so the person or domain is not collected again; nothing else about the request is kept.

If you believe the crawler can be made to reach something it should not (for example an internal address), report it privately instead, as described in [reporting](../security/reporting.md).

## Self-hosters

If you run your own IntroLee, the User-Agent still names this project. Do not change the identity to hide the bot, and if you fork it, change the contact link in `identity.py` to a page you control so site owners can reach you and not us.
