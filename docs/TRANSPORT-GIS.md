# Transport & GIS — stage 2
Status: implementation in progress; do not mark complete until actual data and geometry, CI and production smoke checks are verified.

## Sources and evidence (2026-12-29)
- Owner approved temporarily using the legacy Warsaw API during new portal unavailability. This supersedes the Foundation recommendation against the legacy endpoint, not the migration requirement.
- Authenticated validation [run 52528092481](https://github.com/fyrodems/transit-scope/actions/runs/52528092481) on 2026-12-29 13:13 UTC: initial 1,275 bus and 303 tram records, final 1,272 bus and 300 tram records. 1,128/1,270 shared buses and 266/299 shared trams moved with newer GPS timestamps. Source fields: Lat, Lon, Time, Lines, Brigade, VehicleNumber; no key or raw authenticated URL logged. [City API GPS documentation](https://bip.piaseczno.eu/attachments/download/27973) specifies WGS84 and ten-second source updates, not a request quota.
- Legacy city terms were recorded in Foundation: attribute Miasto Stołeczne Warszawa, link to source and provide timestamps. Current API terms and exact rate limits could not be independently retrieved; two upstream calls per **120 seconds** maximum across viewers is a conservative temporary limit, not a claim about a published quota. Disable on access rejection or owner request. New portal migration remains mandatory; no assumption the legacy API continues after the owner's reported 14 January 2027 shutdown.
- Official stop coordinates resource (legacy city dbstore_get, ID ab75c33d-3a26-4342-b36a-6e5fef0a3ac3): documented in [Polish API guide, pp. 63, 83](https://hydrascience.org/wp-content/uploads/2025/01/poradnik_api.pdf). First authenticated [CI source probe](https://github.com/fyrodems/transit-scope/actions/runs/52536257160) failed with URLError; bounded retry and sanitized error classification added. Actual stop data not yet confirmed. Static stops include retrieval timestamp; source creation date is not provided. No geometry inferred from stop coordinates.
- [Official ZTM download page](https://www.ztm.waw.pl/pliki-do-pobrania/dane-rozkladowe/) still returns a JavaScript bot-verification screen. No official GTFS archive was sampled. Community [GTFS](https://mkuran.pl/gtfs/) is not enabled without explicit approval and license verification; it declares ZTM terms, derived bus shapes under ODbL and feed attributions. Therefore the production route catalogue is not populated yet. Do not equate observed GPS lines with static route shapes.

## Implementation
- OpenLayers map: OSM base layer with attribution, vehicle and stop layers, selected route geometry, zoom/pan, reset center, PL/EN and dark/light. Separate bus/tram states and colour legend; grey means stale. Search/filter and keyboard-select vehicle, stop or route. Nearest stop is Turf straight-line distance, not matching the vehicle's route.
- Typed REST at /api/transport/live, /api/transport/network, /api/transport/routes/{id}; Swagger and generated SDK from exported OpenAPI (`npm run generate:api`). The client validates payloads with the same Zod schemas.
- Server-only secret WARSAW_API_KEY already used by the validation workflow. GitHub deploy passes it to Wrangler through a temporary JSON file, not frontend assets or command-line URL.
- One SQLite-backed Durable Object caches the latest snapshot; shared refresh lock, 120s attempt throttle persisted across restarts, independent bus/tram fallback, maximum 15-min cached snapshot if upstream fails. No background collector or history database yet. Clients poll once a minute while the map is mounted. Upstream limit is at most 720 refreshes / 1,440 HTTP calls per 24 hours under continuous demand; storage writes approx. 1,440 keys/day. DO Free and Workers Free daily quotas still apply; quota errors degrade to unavailable and do not trigger upgrades. [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [limits](https://developers.cloudflare.com/durable-objects/platform/limits/). Production CPU and actual quota usage still need smoke validation.
- Static stop import is one request per deployment. Missing source is reported explicitly. A verified GTFS ZIP can be normalized offline:
  `python3 scripts/import-gtfs.py /path/to/verified.zip --source https://official-source.example --attribution "Attribution per source terms"` after `npm run build`. The current deployment imports only official legacy stop coordinates. GTFS importer validates mandatory tables/relationships/timestamps and writes route-specific assets; only licensed actual shapes are shown.
- No synthetic production data, no paid resources, no database for 30-day history, no claimed delay computation.

## Acceptance checklist
- [x] GPS source sampled with existing secret in earlier validation workflow.
- [x] Transport contract, generated SDK, map rendering and stale/error states implemented.
- [x] Offline GTFS importer and legacy stop importer tested with isolated synthetic fixtures, never deployed.
- [ ] Official stops source probe and production deployed smoke result.
- [ ] Actual licensed static GTFS and routes verified.
- [ ] GitHub CI, E2E and free deployment verified.
