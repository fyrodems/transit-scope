import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi'
import type { TypedResponse } from 'hono'
import { swaggerUI } from '@hono/swagger-ui'
import { live, networkResult, routeDetail, timetable, history } from '../transport/contract.ts'
import { emptyLive, WarsawLive } from './legacy.ts'
import { emptyCityLive } from './gtfs-rt'
import { assetRoot, cities, cityIds, isCity, type CityId } from '../transport/cities'
import type { Context } from 'hono'
export { WarsawLive }

type Bindings = {
  WARSAW_API_KEY?: string
  LIVE?: { idFromName(name: string): unknown; get(id: unknown): { fetch(url: string): Promise<Response> } }
  ASSETS?: { fetch(request: Request): Promise<Response> }
}
// The DO and offline importer already normalize payloads. Stream them through
// the CPU-limited edge without re-parsing thousands of features.
function streamJson<T>(res: Response) {
  return new Response(res.body, { headers: { 'Content-Type': 'application/json' } }) as Response & TypedResponse<T, 200, 'json'>
}
const selectedCity = (c: Context) => (c.req.query('city') ?? 'warsaw') as CityId
const query = z.object({ city: z.enum(cityIds as [CityId, ...CityId[]]).optional() })
const innerUrl = (city: CityId, path: string) => 'https://internal/' + path + (city === 'warsaw' ? '' : '?city=' + city)
const app = new OpenAPIHono<{ Bindings: Bindings }>()
const healthSchema = z.object({
  service: z.literal('transit-scope'), status: z.literal('ok'),
  dataStatus: z.enum(['not_configured', 'configured']),
})
const response = <T extends z.ZodType>(schema: T, description: string) => ({ description, content: { 'application/json': { schema } } })
const route = createRoute({
  method: 'get', path: '/api/health', summary: 'Service health (not transport data freshness)',
  responses: { 200: response(healthSchema, 'API is reachable; configuration does not imply fresh data.') },
})
app.use('/api/*', async (c, next) => {
  const city = c.req.query('city')
  if (city && !isCity(city)) c.res = c.json({ error: 'unknown_city' }, 400)
  else await next()
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('Cache-Control', 'no-store')
  c.header('Referrer-Policy', 'no-referrer')
  c.header('X-Frame-Options', 'DENY')
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
})
app.openapi(route, (c) => c.json({ service: 'transit-scope', status: 'ok', dataStatus: c.env?.WARSAW_API_KEY ? 'configured' : 'not_configured' }, 200))
app.openapi(createRoute({ method: 'get', path: '/api/transport/live', summary: 'Latest GPS snapshots by city', request: { query }, responses: { 200: response(live, 'Independent source status per mode') } }), async (c) => {
  const city = selectedCity(c)
  if (!c.env?.LIVE || (city === 'warsaw' && !c.env.WARSAW_API_KEY)) return c.json(city === 'warsaw' ? emptyLive('not_configured') : emptyCityLive(city, 'not_configured'), 200)
  try {
    const res = await c.env.LIVE.get(c.env.LIVE.idFromName(city)).fetch(innerUrl(city, 'live'))
    if (!res.ok) throw new Error('snapshot unavailable')
    return streamJson<z.infer<typeof live>>(res)
  } catch { return c.json(city === 'warsaw' ? emptyLive('unavailable') : emptyCityLive(city, 'unavailable'), 200) }
})
// Static GTFS is prepared outside the CPU-constrained Worker; serve normalized
// assets without fake geometry. The importer produces deterministic route IDs.
app.openapi(createRoute({ method: 'get', path: '/api/transport/network', summary: 'Static network metadata, stops and route catalogue', request: { query }, responses: { 200: response(networkResult, 'Network availability and source') } }), async (c) => {
  if (!c.env?.ASSETS) return c.json({ status: 'not_configured' as const, data: null }, 200)
  try {
    const res = await c.env.ASSETS.fetch(new Request(new URL(assetRoot(selectedCity(c)) + '/network.json', c.req.url)))
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) return c.json({ status: 'not_configured' as const, data: null }, 200)
    return streamJson<z.infer<typeof networkResult>>(res)
  } catch { return c.json({ status: 'unavailable' as const, data: null }, 200) }
})
const error = z.object({ error: z.string() })
app.openapi(createRoute({ method: 'get', path: '/api/transport/routes/{id}', summary: 'Route geometry and stops', request: { query, params: z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) }) }, responses: { 200: response(routeDetail, 'Route detail'), 400: { description: 'Invalid route identifier' }, 404: response(error, 'No route data') } }), async (c) => {
  const id = c.req.valid('param').id
  const res = await c.env?.ASSETS?.fetch(new Request(new URL(assetRoot(selectedCity(c)) + '/routes/' + id + '.json', c.req.url)))
  if (!res?.ok || !res.headers.get('content-type')?.includes('json')) return c.json({ error: 'not_found' }, 404)
  return streamJson<z.infer<typeof routeDetail>>(res)
})
app.openapi(createRoute({ method: 'get', path: '/api/transport/timetables/{id}', summary: 'Service-day timetables and frequency windows', request: { query, params: z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) }) }, responses: { 200: response(timetable, 'GTFS scheduled departures'), 400: { description: 'Invalid route identifier' }, 404: response(error, 'No timetable') } }), async (c) => {
  const res = await c.env?.ASSETS?.fetch(new Request(new URL(assetRoot(selectedCity(c)) + '/timetables/' + c.req.valid('param').id + '.json', c.req.url)))
  if (!res?.ok || !res.headers.get('content-type')?.includes('json')) return c.json({ error: 'not_found' }, 404)
  return streamJson<z.infer<typeof timetable>>(res)
})
app.openapi(createRoute({ method: 'get', path: '/api/transport/history', summary: 'Rolling 30-day observed GPS activity, 15-minute slots (UTC)', request: { query }, responses: { 200: response(history, 'Observed vehicle counts, null for missing or stale data') } }), async (c) => {
  const empty = { generatedAt: new Date().toISOString(), slots: [] }
  const city = selectedCity(c)
  if (!c.env?.LIVE || (city === 'warsaw' && !c.env.WARSAW_API_KEY)) return c.json({ ...empty, status: 'not_configured' as const }, 200)
  try {
    const res = await c.env.LIVE.get(c.env.LIVE.idFromName(city)).fetch(innerUrl(city, 'history'))
    if (!res.ok) throw new Error('history unavailable')
    return streamJson<z.infer<typeof history>>(res)
  } catch { return c.json({ ...empty, status: 'unavailable' as const }, 200) }
})
app.get('/api/cities', c => c.json(cityIds.map(id => ({ id, name: cities[id].name, source: cities[id].source }))))
app.doc('/api/openapi.json', { openapi: '3.0.0', info: { title: 'TransitScope API', version: '0.2.0' } })
app.get('/api/docs', swaggerUI({ url: '/api/openapi.json' }))
app.notFound((c) => c.json({ error: 'not_found' }, 404))
app.onError((_error, c) => c.json({ error: 'internal_error' }, 500))
export default Object.assign(app, {
  async scheduled(_event: unknown, env: Bindings) {
    if (!env.LIVE) return
    const binding = env.LIVE
    const results = await Promise.allSettled(cityIds.filter(city => city !== 'warsaw' || env.WARSAW_API_KEY).map(async city => {
      const response = await binding.get(binding.idFromName(city)).fetch(innerUrl(city, 'collect'))
      if (!response.ok) throw new Error('Scheduled collection failed: ' + city)
    }))
    if (results.some(r => r.status === 'rejected')) throw new Error('One or more city collections failed')
  },
})
