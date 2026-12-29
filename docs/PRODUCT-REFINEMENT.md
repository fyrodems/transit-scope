# Product refinement & stabilization — stage 4.5

Portfolio release is gated by owner acceptance of the redesigned, deployed product. This stage preserves the free Workers deployment, real data only, PL/EN and both themes.

## Audit and changes
- Production pre-change probe: static catalogue available (7,271 stops, 322 routes, valid through 2027-01-28); both legacy GPS modes unavailable; history endpoint available with one non-null recorded slot. Upstream availability is independent of API health.
- Map-first cartographic workspace: compact top navigation, edge-to-edge map, actual feed status and a separate inspector, compact line catalogue, departure-frequency chart, coverage controls beside the map, and activity chart with missing samples distinguished. No synthetic data or stock decorative images.
- Route selection now filters GPS by matching mode and line as well as stops; the matching line is not a trip or direction match. Stop search affects the map; selected markers are highlighted; line labels appear at close zoom; stops remain visible at overview scale. Manual refresh shares existing global server throttle. Tile failures are explicitly marked. Cached observations disappear after the existing 15-minute safety window.
- The previous engineering-quality stage remains a prerequisite; all existing CI checks retained and route filtering regression added. The 120-second global GPS throttle remains unchanged to respect the free infrastructure and unverified upstream quota. No new services or paid resources.

## Release gate and limitations
- All CI checks (including bilingual axe, browser flows, 320px reflow) and deployment smoke must pass. The deployment smoke still requires a valid live API response and retries upstream once; external GPS outage is a warning rather than rejecting an otherwise usable static-network deployment. This does not satisfy the portfolio live-source gate. Real GPS is externally controlled; unavailable/empty/stale states are not presented as live. The legacy portal migration remains unresolved until a verified replacement is accessible. Do not claim delays, walking accessibility, or 30 days of historical data before actual collection.
- Owner should review the deployed UI before final Portfolio Release, and manually verify screen readers and touch. Automated checks supplement, not replace, subjective design acceptance.

## Deployment and acceptance evidence — 2026-12-29
Status: **implementation merged and deployed; owner visual approval and stable live-source verification remain open**.
- [PR #7](https://github.com/fyrodems/transit-scope/pull/7) passed PR CI; initial main/deploy revealed a transient mobile axe contrast failure on the loading refresh button. [PR #8](https://github.com/fyrodems/transit-scope/pull/8) corrected the loading state without relaxing the tests.
- Local typecheck, lint, 18 Vitest tests, 2 Python tests and build passed. [Final main CI](https://github.com/fyrodems/transit-scope/actions/runs/52595848660) passed all checks including 5 browser tests and axe. [Final deployment](https://github.com/fyrodems/transit-scope/actions/runs/52595848513) passed; Worker version 48d7fc5f-a614-4a57-a136-b977a3a97678, commit 37948d2ccb9452879312877b00db42c58a247232.
- Production browser verification: new UI and map tiles rendered; route 175 search/selection displayed its real geometry and filtered to 8 matching vehicles, route explorer displayed 51 stops and 93 scheduled departures for the selected stop/service day; analytics displayed one valid bus sample and explicit gaps, coverage displayed 6,980 served stops. Browser verified desktop; responsive and bilingual checks are automated in CI. No full manual assistive-technology or touchscreen assessment.
- Live GPS was independently available prior to deployment (1,119 buses / 250 trams), but final smoke returned stale 1,122 bus and 247 tram observations after retry; static and other API endpoints passed. Legacy source instability remains a release blocker. No fake live observations, no paid resources, and no claim that the final portfolio release is ready.
- Live: https://transit-scope.fyrodems.workers.dev/
