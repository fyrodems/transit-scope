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
