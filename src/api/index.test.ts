import { describe, expect, it } from 'vitest'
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
