# Engineering quality — stage 4
Status: implementation merged; PR checks and benchmark passed. Production deployment/smoke in progress.

## Accessibility audit (WCAG 2.2 AA scope, not a conformance claim)
- 1.1.1, 1.3.1, 1.4.1: live vehicles and stops have searchable paginated native listboxes, text coordinates, timestamps and stale state; route explorer has stop selector/timetable and coverage has served-stop list, coordinates and radius. Analytics uses a real table with headers/caption; colors are supplementary.
- 2.1.1/2.1.2: map keyboard pan/zoom instructions, Tab escape, skip link, native controls and pagination; all results reachable beyond 100. 2.4.7: global visible focus indicator. 2.5.8: map control target at least 28px. Reduced motion preference suppresses selection/reset animations.
- Automated axe checks exercise all five views with populated fixtures in EN/light and PL/dark plus 320px reflow and keyboard navigation. Existing tests cover locale/theme persistence, outage, filters, route details, coverage and history gaps. Unit test covers full pagination.
- Remaining manual verification: NVDA/Firefox and VoiceOver/Safari, 200% zoom, 400% reflow, touch, color/contrast of external OSM map tiles and real data. Canvas geospatial relationships cannot be conveyed completely in text; lists expose underlying features, not an equivalent spatial experience. Automated tests alone cannot establish WCAG AA compliance.

## Performance
- Before: Vite production entry 746.12 kB minified / 224.11 kB gzip. After: entry 433.82 kB / 133.18 kB gzip (42% smaller minified, 41% gzip); map chunk separately 316.88 kB / 92.99 kB gzip. Map-free views do not request OpenLayers; total map JS is not claimed to shrink.
- Stable source instances; reconcile vehicles by ID and update only changed position/style instead of rebuilding on every freshness tick. Cache up to two coverage-radius geometries for current stop set; invalidate on filter change. Tradeoff: additional bounded memory for repeated radius switching.
- Reproducible browser benchmark: scripts/benchmark-map.mjs, 7,271 synthetic stops modeling current feed scale, five fresh contexts, same viewport and Chromium, tiles blocked, measure navigation-to-map and select-to-two-animation-frames; not a production FPS or Core Web Vitals result. CI map-benchmark job builds PR base and head on same runner and publishes raw JSON. Local Chromium binary is unavailable; browser measurements completed in CI (see evidence below).
- Run locally after npm run build and npm run preview:node: node scripts/benchmark-map.mjs (install Playwright Chromium first).

## Security and cost
- No authentication or personal data; all public endpoints read-only. Validate route IDs, fixed upstream endpoint, reject redirects, 12s timeout, streamed 4 MiB decompressed response cap, <=10,000 rows and bounded identifiers; oversized/failed source preserves explicit stale/unavailable status. API/static defensive response headers; no broad CORS permission or client-side keys. Local npm audit --omit=dev --audit-level=high returned zero known production vulnerabilities; Swagger external dependencies and a penetration test remain outside that result.
- Existing one global DO attempt per 120s per two modes remains: <=1,440 upstream calls/day in continuous worst case. Client visible live polling reduced from 60s to 120s (30/hour/tab); analytics 12/hour/tab and no refetch on focus. History DO caches serialized results <=60s, invalidates on collection, expires at slot boundary. 96 scheduled attempts/day; at most 31 history day keys. No change to scheduling or free infrastructure. No guarantee that unlimited public traffic fits free plan: worker/DO request, CPU, bandwidth, row and storage quotas still apply; Cloudflare free rejection/outages must degrade gracefully.
- Operational check: owner opens Cloudflare Workers & Pages -> transit-scope -> Metrics / Observability and Durable Objects usage; verify free plan, requests, errors/CPU-limit events, DO requests, SQL rows/storage and cron success. Check daily and after traffic increases, investigate at 70% of any free allowance, disable scheduled trigger or revert if approaching allowance; never enable paid upgrades. No access to account-private usage metrics in this run. Check GitHub Actions minutes/artifact capacity and OSM tile policy; no bulk tile prefetch, tests block external tiles. Legacy API migration still depends on an independently verified real replacement; retain explicit source status, do not fabricate observations.

## Verification evidence (2026-12-29)
- [PR #6](https://github.com/fyrodems/transit-scope/pull/6), merged as `aa74e1f6e5579e5064d4b70434ed80b6c079230c`. [CI run](https://github.com/fyrodems/transit-scope/actions/runs/52585260880): typecheck, lint, generated contract diff, 18 Vitest, 2 Python tests, build, Playwright and axe checks all passed. [Benchmark raw JSON artifact](https://github.com/fyrodems/transit-scope/actions/runs/52585260880/artifacts/18172866436).
- Same-runner medians (5 cold browser contexts, timings in ms, 7,271 fixture stops):

| Measure | Before | After |
|---|---:|---:|
| JS loaded by About (bytes, uncompressed) | 746129 | 433827 |
| About → first coverage canvas | 341 | 828 |
| First change to 800 m | 222 | 200 |
| Return to 400 m | 179 | 100 |
| Return to 800 m | 183 | 99 |

Cold map navigation is slower because code is deferred; the first map transition is a measured regression, accepted here in exchange for less initial JS on non-map pages and approximately 44–46% faster repeat radius changes. Do not equate these measurements with production network conditions.
- Official [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) checked 2026-12-29: Workers Free 100,000 requests/day and 10 ms CPU per HTTP request; DO Free 100,000 requests/day, 13,000 GB-s/day, 5 million rows read/day, 100,000 rows written/day, 5 GB storage. Account-wide, not reserved capacity. One continuously visible map tab can poll up to 720 times/day; 70,000 Worker requests/day corresponds to at most ~97 such tabs before health/static/other traffic or account use (illustration, not capacity guarantee). History cache can limit steady warm-object list reads to about 1,440 scans/day × <=31 day keys = ~44,640 day-key reads/day, plus collection and startup; this is not a measured billing estimate. Actual CPU/duration/usage cannot be verified without dashboard metrics; preexisting free account remains unchanged.
- Production before stage 4 deploy: history returned available, 12 persisted slots, latest 18:15 UTC, all bus/tram counts null; live endpoint returned unavailable for both modes. Scheduled writes are verified, usable live history is not. External live-source migration remains an operational priority.
- [Deployment run](https://github.com/fyrodems/transit-scope/actions/runs/52585613951), pending final result.
