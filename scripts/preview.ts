import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import api from '../src/api/index.ts'

// Local-only fallback where workerd cannot start. CI uses actual workerd.
const app = new Hono()
app.all('/api/*', (c) => api.fetch(c.req.raw))
app.all('/api', (c) => api.fetch(c.req.raw))
app.use('*', serveStatic({ root: './dist' }))
app.get('*', serveStatic({ path: './dist/index.html' }))
serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 8787 })
