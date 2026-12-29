# TransitScope

Warsaw public transport analysis workspace for transport analysts and urban planners. A bilingual (English/Polish), light/dark React application.

Foundation is the first of five delivery stages. The UI and health API are a working shell; there is no live transport data, timetable or historical dataset yet. See [approved discovery](docs/PROJECT.md) and [Foundation feasibility](docs/FOUNDATION.md).

## Local development

Use Node.js 24 and npm. Install locked dependencies with `npm ci`.

- `npm run build` — build the frontend.
- `npm run preview:worker` — serve the built app and API locally at http://127.0.0.1:8787.
- For hot reload, first build once; run `npm run dev:api` in one terminal and `npm run dev` in another.
- `npm run typecheck`, `npm run lint`, `npm test` — quality checks.
- `npx playwright install chromium`, then `npm run test:e2e` — browser integration tests against the built local Worker.

If local workerd is unavailable, `npm run preview:node` is an alternative local-only preview; `NODE_PREVIEW=1 npm run test:e2e` targets it. CI always uses workerd.

API: `/api/health`, `/api/openapi.json`, `/api/docs` (Swagger UI).

## Deployment

The intended target is Cloudflare Workers Free with static assets. No paid plan, database or credentials are provisioned by this stage. See [deployment instructions](docs/DEPLOYMENT.md). Public Foundation shell: [TransitScope](https://transit-scope.fyrodems.workers.dev). Homepage, health, OpenAPI and Swagger UI were checked independently after deployment.
