import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi'
import { swaggerUI } from '@hono/swagger-ui'

const app = new OpenAPIHono()
const healthSchema = z.object({
  service: z.literal('transit-scope'),
  status: z.literal('ok'),
  dataStatus: z.literal('not_configured'),
})
const route = createRoute({
  method: 'get', path: '/api/health', summary: 'Service health (not transport data freshness)',
  responses: { 200: { description: 'API is reachable; data ingestion is not configured in Foundation.', content: { 'application/json': { schema: healthSchema } } } },
})
app.use('/api/*', async (c, next) => {
  await next()
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('Cache-Control', 'no-store')
})
app.openapi(route, (c) => c.json({ service: 'transit-scope', status: 'ok', dataStatus: 'not_configured' }, 200))
app.doc('/api/openapi.json', { openapi: '3.0.0', info: { title: 'TransitScope API', version: '0.1.0' } })
app.get('/api/docs', swaggerUI({ url: '/api/openapi.json' }))
app.notFound((c) => c.json({ error: 'not_found' }, 404))
app.onError((_error, c) => c.json({ error: 'internal_error' }, 500))
export default app
