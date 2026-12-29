# TransitScope

A public transport intelligence workspace for Polish cities, built for transport analysts and urban planners.

**[Open the live application](https://transit-scope.fyrodems.workers.dev)** · [API documentation](https://transit-scope.fyrodems.workers.dev/api/docs) · [Data sources and methodology](docs/MULTI-CITY.md)

## Product

- Live vehicle map for Kraków (default), GZM, Szczecin, Poznań, Gdańsk, Łódź and Warsaw.
- Source freshness, vehicle details, predicted delay coloring, service alerts where published, route and stop filters.
- Route explorer with official GTFS timetables and scheduled frequency.
- Spatial coverage using clearly labeled straight-line distance buffers.
- On-demand comparison of current observations and available delay estimates; 30-day rolling aggregate history with visible gaps.
- English and Polish, light/dark modes, keyboard-friendly alternatives.

No synthetic live positions, no fabricated history. Availability depends on external municipal sources. Coverage buffers are not walking isochrones and real-time delay estimates are not completed-trip punctuality.

## Architecture

React · TypeScript · Vite · Tailwind/shadcn · OpenLayers · Turf · TanStack Query · Hono/OpenAPI · Cloudflare Workers and SQLite Durable Objects.

The edge API streams normalized static assets and routes each city to an independent Durable Object. A shared bounded GTFS-Realtime adapter joins trip and route data; each object throttles and caches observations, marks stale results and collects compact historic samples. Static GTFS is prepared at build/deploy time rather than parsed in the CPU-limited edge handler. The legacy Warsaw endpoint remains supported. No paid services are required.

## Local development

Use Node.js 24 and Python 3.

```sh
npm ci
npm run build
python3 scripts/fetch-city-gtfs.py
npm run preview:worker
```

Open http://127.0.0.1:8787. Optional Warsaw static import: `bash scripts/fetch-warsaw-gtfs.sh`. Warsaw live requires a server-side credential; other city feeds do not require a key. For hot reload, after a build run `npm run dev:api` and `npm run dev` in separate terminals.

```sh
npm run typecheck
npm run lint
npm test
python3 -m unittest discover -s scripts/tests
npx playwright install chromium
npm run test:e2e
```

If workerd is unavailable, `npm run preview:node` is a local shell preview without production bindings. `NODE_PREVIEW=1 npm run test:e2e` targets that shell; GitHub CI uses workerd.

## Deployment and documentation

GitHub Actions runs checks before Cloudflare Workers Free deployment and verifies public API responses. See [deployment setup](docs/DEPLOYMENT.md), [project scope](docs/PROJECT.md) and [multi-city source and data-quality notes](docs/MULTI-CITY.md). Free quota limits and external-source availability apply; no availability SLA is implied.
