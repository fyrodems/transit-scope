# Foundation — decisions and feasibility gate

Checked 2026-12-29. Status: implementation shell; production and upstream verification are separate gates, not implied by API health.

## Decisions

- React, TypeScript, Vite, Tailwind and shadcn-compatible New York Button/Card primitives; TanStack Query for API state. No live map or analytics implementation in this stage. OpenLayers/Turf come with GIS in PR 2.
- Hono + Zod OpenAPI rather than NestJS: a small fetch-native API avoids framework/runtime overhead on the 10 ms Worker Free CPU budget. OpenAPI is served by the runtime. Generated client is deferred to PR 2, when the transport contract is defined.
- Use Workers static assets plus Hono API rather than separate Pages/Workers: same zero-cost intent, one deployment and origin, no CORS or duplicated configuration. Static requests bypass Worker invocation. [Cloudflare Hono guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/more-web-frameworks/hono/), [static asset billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/), [limits](https://developers.cloudflare.com/workers/platform/limits/). Free account: 100,000 API requests/day, 10 ms CPU, 50 subrequests, 5 cron schedules per account. No paid upgrade.
- Neon Free remains the planned PostgreSQL provider, not required for a shell without persistence. [Plan limits](https://neon.com/docs/introduction/plans): 100 CU-hours, 1 GB per project, 5 GB egress, 20 GB aggregate storage. Do not rely on unlimited compute or keepalive. Verify the actual account is Free and PostGIS availability before provisioning.

## Source feasibility

| Source | Evidence | Gate before ingestion |
| --- | --- | --- |
| Official ZTM static GTFS/JSON | [ZTM download page](https://www.ztm.waw.pl/pliki-do-pobrania/dane-rozkladowe/) and [Poland ITS report 2025, Warsaw section](https://transport.ec.europa.eu/document/download/bd79ecfc-5049-4d3d-8404-307c0da8a1c8_en?filename=pl_its_progress_report_2025.pdf) confirm modernization to GTFS/JSON. | Download current official archive; verify access terms, license, agency, routes, trips, stops, stop_times, shapes, calendar and timezone. Official page returned JS verification during research. Direct request returned HTTP 403. No authenticated feed was sampled. |
| City bus/tram positions | [Official technical documentation mirrored by Piaseczno BIP](https://bip.piaseczno.eu/attachments/download/27973) describes `busestrams_get`, key, resource ID, vehicle type, WGS84 latitude/longitude, time, line and brigade; source refresh documented as 10 s. | Obtain key from [city API portal](https://api.um.warszawa.pl/), current resource IDs, check actual response samples and error payloads, terms and current rate limits. Direct HTTPS checks reached the portal (HTTP 200); source frequency is not an allowed request rate. A request without an API key returned JSON with result `"false"` and unauthorized-access error. No successful position payload was captured. |
| Community GTFS | [Transitland](https://www.transit.land/data/feeds/f-u3q-warszawski~transport~publiczny) recorded successful fetch and import for Dec 28, 2026, service Dec 28–Jan 27. [Producer](https://mkuran.pl/gtfs/) describes a derived feed and ODbL bus shapes. | Not official and not an approved replacement. Confirm terms, attribution and permission before adopting. |
| Trip updates/delays | Positions alone do not prove actual stop arrival or matched trip. Community RT is not proof of official GTFS-RT. | No delay analytics until reliable schedule matching and validated actual observations. Report activity instead; missing is not zero. |

The [official city data terms](https://api.um.warszawa.pl/warunki.php) were retrieved directly: credit Miasto Stołeczne Warszawa, link the portal when possible, and show both creation and retrieval dates. Reuse is at the user’s risk. No successful data payload was captured and no rate-limit assumptions authorize ingestion. Treat the above as documented feasibility, not verified feed connectivity. Before PR 2: obtain credentials and official artifact, record source URL, retrieval time, redacted response/schema, constraints and error behavior. Confirm any source-specific conditions (including ZTM and derived shapes); implement the city attribution with creation and retrieval timestamps. Never log or commit keys. Preserve source observation timestamps and Europe/Warsaw local-time interpretation; store normalized UTC instants.

## Quota and history strategy (proposed, to benchmark)

- Fetch shared upstream data server-side once per collection interval, not per viewer. Start conservatively only after rate-limit validation; no automatic ingestion is enabled now.
- Start at 15-minute aggregate cadence (96 samples/day, 2,880 intervals/30 days). If 300 line/mode aggregates per interval at an illustrative 128 bytes/row, raw payload ~111 MB excluding indexes, PostgreSQL overhead and static GTFS. Measure actual table size; lower cadence or dimensionality at 60% of free storage. Stop collection before 80%. Never silently buy more.
- Compute may dominate: even a 5-minute active period every 15 minutes is 240 hours/month × 0.25 CU = 60 CU-hours before reads. Batch writes, cap reads, measure real usage; reduce frequency or suspend at 80 CU-hours. Avoid client polling/database keepalive.
- Worker CPU 10 ms may be too small for large ZIP parsing or hundreds of geospatial features. Benchmark real payload; use GitHub Actions for bounded static import/aggregation if necessary; never move CPU-heavy work to a paid plan without approval.
- Retain 30 days; display missing intervals and count/coverage, never seed fabricated history. Coverage is 400/800 m straight-line, not walking accessibility.
- [OpenStreetMap raster tile policy](https://operations.osmfoundation.org/policies/tiles/): attribution visible, correct URL, no bulk/offline prefetch, respect cache and referrer. No SLA; use an approved alternative if traffic exceeds acceptable use. No tiles requested in Foundation.

## Acceptance

- Shell and health endpoint, PL/EN and light/dark, accessible navigation and explicit unavailable data states.
- Local check suite and GitHub CI must pass before merge.
- Public URL and smoke check require Cloudflare Free setup; until verified, Foundation is not fully complete.
- Source response sampling, confirmed terms and rate limits must finish before actual ingestion. No paid services or fabricated data.

## Verification performed locally

- Typecheck, lint, six Vitest tests and production build passed. Wrangler deployment dry run packaged assets and API without uploading.
- Local workerd failed on environment network-interface enumeration; Playwright system Chromium binary was missing and its download was blocked. CI runs E2E against real workerd rather than marking it passed locally.
