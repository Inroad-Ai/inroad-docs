# InroadSourcingBot (draft for https://inroad.ai/bot)

> Draft, 2026-10-24. Publish at the URL in the crawler's User-Agent
> (`app/net/identity.py`: `InroadSourcingBot/1.0 (+https://inroad.ai/bot)`)
> before company signals or people collection is enabled anywhere other than
> local development. Replace `<removal contact>` with a monitored address.

## What this crawler is

InroadSourcingBot reads the public pages of company websites so that job seekers using Inroad can learn about a company before they reach out. For example: what the company does, what it is hiring for, and who leads it.

It identifies itself as:

```
User-Agent: InroadSourcingBot/1.0 (+https://inroad.ai/bot)
```

## What it reads

The crawler reads a company's own website, and no other site except the public job-board feeds that site links to:

- **Company pages:** the homepage, about/company, products, careers, team, leadership, and the company's own newsroom, press and blog pages.
- **Robots files:** `robots.txt` and the sitemaps it lists.
- **Job boards:** when the company's own site links to a Greenhouse, Lever or Ashby job board, the public listings API for that board, and nothing else on those hosts.

It does not log in, submit forms, run scripts on your site, or follow links to other websites.

## How it behaves

- **Robots rules:** it honours `robots.txt` for the `InroadSourcingBot` user-agent token, and re-checks it when a redirect lands on another host. If you disallow it, it stops.
- **Volume:** it fetches a few dozen pages at most per company per visit, with a small number of parallel requests to your site and strict timeouts.
- **Frequency:** results are reused for at least an hour, so repeat requests do not mean repeat visits.
- **Rendering service:** for a page that only renders in a browser, we may ask a rendering service (Olostep) to fetch it on our behalf. Only pages your `robots.txt` allows are ever sent there.

## Blocking it

Add this to your `robots.txt`:

```
User-agent: InroadSourcingBot
Disallow: /
```

## People named on your site

If your team or leadership page lists people, Inroad may record their published name and job title, together with the page they appeared on.

- **No guessing:** we do not guess email addresses from these pages.
- **Retention:** records are kept for 90 days and then refreshed or dropped.
- **Removal:** to have a person's details removed and kept out of future collection, write to `<removal contact>` with the name and company. We keep a one-way fingerprint of the request so the person is not collected again, and we keep nothing else.

## Contact

Questions or problems: `<removal contact>`.
