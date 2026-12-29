import { describe, expect, it, vi } from 'vitest'
import app from './index'

describe('Foundation API', () => {
  it('reports health without implying live data', async () => {
    const response = await app.request('/api/health')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ service: 'transit-scope', status: 'ok', dataStatus: 'not_configured' })
    expect(response.headers.get('cache-control')).toBe('no-store')
  })
  it('exposes an OpenAPI contract and Swagger UI', async () => {
    const response = await app.request('/api/openapi.json')
    expect((await response.json()).paths['/api/health'].get.responses['200']).toBeDefined()
    expect((await app.request('/api/docs')).status).toBe(200)
  })
  it('returns a JSON 404 for unknown endpoints', async () => {
    const response = await app.request('/api/unknown')
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'not_found' })
  })
})

describe('Transport API contract', () => {
  it('does not imply real data when bindings are missing', async () => {
    const response = await app.request('/api/transport/live')
    const payload = await response.json()
    expect(payload.bus.status).toBe('not_configured')
    expect(payload.tram.vehicles).toEqual([])
    expect((await (await app.request('/api/transport/network')).json()).data).toBeNull()
    expect((await app.request('/api/transport/routes/aaaaaaaaaaaaaaaaaaaaaaaa')).status).toBe(404)
    expect((await app.request('/api/transport/routes/invalid')).status).toBe(400)
  })
  it('documents all transport endpoints', async () => {
    const { paths } = await (await app.request('/api/openapi.json')).json()
    expect(paths['/api/transport/live'].get.responses['200']).toBeDefined()
    expect(paths['/api/transport/network'].get.responses['200']).toBeDefined()
    expect(paths['/api/transport/routes/{id}'].get.responses['404']).toBeDefined()
    expect(paths['/api/transport/timetables/{id}'].get.responses['200']).toBeDefined()
    expect(paths['/api/transport/history'].get.responses['200']).toBeDefined()
  })
})

it('schedules a shared collector without exposing a public write endpoint', async () => {
  const fetch = vi.fn(async () => new Response(null, { status: 204 }))
  await app.scheduled({}, { WARSAW_API_KEY: 'test', LIVE: { idFromName: () => 'warsaw', get: () => ({ fetch }) } })
  expect(fetch).toHaveBeenCalledWith('https://internal/collect')
  expect((await app.request('/api/transport/collect')).status).toBe(404)
  expect((await (await app.request('/api/transport/history')).json()).status).toBe('not_configured')
})

it('denies public mutations and sets defensive response headers', async () => {
  for (const path of ['/api/health', '/api/unknown', '/api/transport/live']) {
    const response = await app.request(path)
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('x-frame-options')).toBe('DENY')
    expect(response.headers.get('referrer-policy')).toBe('no-referrer')
    expect(response.headers.get('cache-control')).toBe('no-store')
  }
  expect((await app.request('/api/transport/collect', { method: 'POST' })).status).toBe(404)
  expect((await app.request('/api/transport/routes/not-a-valid-id')).status).toBe(400)
})
