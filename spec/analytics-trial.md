# Analytics trial: Cloudflare next to Simple Analytics

Status: concluded 2026-11-30. The trial ran from 2026-11-06 (PR #770, merge
`f8769df2`) with Simple Analytics (SA), the Cloudflare Web Analytics beacon and
Workers Analytics Engine (AE) side by side in production. On 2026-11-30 the
user chose Cloudflare for good: AE for page views and events, the beacon for
the Web Analytics dashboard. SA was removed from the code in PR #903 (merge
`f685d46b`, 2026-11-30): its Worker proxy, `SIMPLE_ANALYTICS_HOSTNAME`, the
client hints in `public/_headers`, the script plugin, `sa_event`, the probe's
ignored paths and the docs. Don't add SA back or use it as a baseline. No
comparison figures were recorded in this file.

## Why AE and not the beacon alone

Web Analytics, the free product, has page views and visits but no custom
events ("Not yet", in its FAQ), so events go to AE through our Worker
(`POST /ingest`). Page views are reported to management, so they have to be
accurate: AE is the reporting source because the beacon is blockable and AE's
route isn't. On the day the trial started, in Brave and in Chrome with uBlock
Origin Lite, `/ingest` got through while the beacon was blocked.

| Source            | Measures                   | Route                              | Blockable                    |
| ----------------- | -------------------------- | ---------------------------------- | ---------------------------- |
| Cloudflare beacon | page views, visits         | `cloudflareinsights.com`, directly | Yes: EasyPrivacy, Peter Lowe |
| AE                | page views, visits, events | `POST /ingest`, on the Worker      | Not by the lists checked     |

The beacon stays on Cloudflare's domain. It has an undocumented `send.to` setting,
but the FAQ says "We do not support custom integrations directly with the
endpoint", and `/cdn-cgi/rum` is blocked on any domain by EasyPrivacy anyway. Its
script isn't version-pinned, so a proxy could break silently, and forwarding
without the visitor's IP may skew the country data.

The route is named `/ingest` because `/events`, `/track`, `/collect`, `/pageview`
and `/stats` all have path rules in those lists. The lists change, so check it on
real blockers.

## What AE stores

The event's name, the route's pattern (`/scripts/:id`, never the path), and the
event's fields: `lib/analytics-events.ts` has the columns, and
`spec/product-analytics-events.md` the rules for adding events. No IP, user
agent, country, cookie or identifier, so it counts events, not people.

- `visit` follows SA's documented rule: the document's first view, not a reload
  or back/forward, with no referrer or another site's. Cloudflare's "Visits" is
  similar, but its docs don't say how it treats reloads.
- `automated` is `navigator.webdriver`: e2e, the status page's probe, QA. The
  report leaves it out of `people`; the beacon may count that traffic, so a
  small gap on a quiet day can come from this.
- `/ingest` accepts only the configured site's `Origin`. That keeps other
  hostnames and preview URLs out, but it isn't authentication: a script can send
  any `Origin` and spam the route with valid events.

## Reports

`pnpm analytics:report [days]` in `apps/web` prints AE's daily counts, in UTC. It
needs `ANALYTICS_ACCOUNT_ID` and `ANALYTICS_API_TOKEN` (Account Analytics Read) in
`apps/web/.env.local`. Cloudflare's dashboard figures can be sampled.

Open, as part of the switch: a report for management on AE's SQL API (there's
no events dashboard) and a scheduled export, since AE keeps data for three
months. Neither is in the repo (2026-12-04).

## How the trial was judged

Thresholds set before seeing any data, as judgement calls: AE's events within
about 5% of SA's (both went through our domain from the same `trackEvent`
call, so a larger gap meant a bug), AE's page views within about 10% of SA's,
and the beacon's page views within about 10% of AE's to keep it as a free
dashboard with Web Vitals. Under about 100 of an event was too few to judge.
SA stayed until the final read because removing it, the baseline, couldn't be
undone.

## Testing locally

`vite build --mode development && wrangler dev --port 3000 --var ANALYTICS_HOSTNAME:miden-playground.walnut.dev`.
The hostname isn't a typo: `wrangler dev` rewrites a local `Origin` to the route in
`wrangler.jsonc`, so `localhost` gets a 403. Production doesn't do this. That build
has no beacon, whose token is only in `.env.production`.
