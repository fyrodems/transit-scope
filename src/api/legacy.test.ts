import { describe, expect, it, vi } from 'vitest'
import { normalizeTime, normalize, freshness, emptyLive, WarsawLive } from './legacy'

const now = Date.parse('2026-12-29T13:13:00Z')
const row = { Lat: 52.22, Lon: 21.01, Time: '2026-12-29 14:12:53', Lines: '127', VehicleNumber: '1000', Brigade: '1' }
describe('Warsaw legacy normalization', () => {
  it('uses Warsaw local time in winter and summer', () => {
    expect(normalizeTime(row.Time, now)).toBe('2026-12-29T13:12:53.000Z')
    expect(normalizeTime('2026-07-01 14:00:00', now)).toBe('2026-07-01T12:00:00.000Z')
    expect(normalizeTime('2026-03-29 02:15:00', now)).toBeNull()
    expect(normalizeTime('2026-10-25 02:15:00', Date.parse('2026-10-25T00:30:00Z'))).toBe('2026-10-25T00:15:00.000Z')
  })
  it('normalizes lng/lat, rejects bad rows and retains newest duplicate', () => {
    const rows = normalize({ result: [row, {...row, Lat: 0}, {...row, Time: '2026-12-29 14:12:04'}] }, 'bus', now)
    expect(rows).toEqual([{ id: 'bus:1000', number: '1000', line: '127', brigade: '1', mode: 'bus', position: [21.01, 52.22], observedAt: '2026-12-29T13:12:53.000Z' }])
    expect(() => normalize({ result: 'unauthorized' }, 'bus', now)).toThrow()
    expect(() => normalize({ result: [{...row, Lat: 0}] }, 'bus', now)).toThrow()
    expect(normalize({ result: [] }, 'tram', now)).toEqual([])
  })
  it('marks old GPS stale and drops expired cache', () => {
    const feed = { status: 'available' as const, retrievedAt: new Date(now).toISOString(), vehicles: normalize({ result: [row] }, 'bus', now) }
    expect(freshness(feed, now).status).toBe('available')
    expect(freshness(feed, now + 121_000).status).toBe('stale')
    expect(freshness(feed, now + 901_000).vehicles).toEqual([])
  })
  it('shares and throttles upstream attempts; independent failure per mode', async () => {
    const cache = new Map<string, unknown>()
    const storage = { list: async <T>({ prefix }: { prefix: string }) => new Map([...cache].filter(([k]) => k.startsWith(prefix))) as Map<string, T>, delete: async (keys: string[]) => keys.filter(k => cache.delete(k)).length, get: async <T>(key: string) => cache.get(key) as T, put: async (entries: Record<string, unknown>) => { for (const [k,v] of Object.entries(entries)) cache.set(k,v) } }
    let ready: Promise<unknown> | undefined
    const state = { storage, blockConcurrencyWhile<T>(fn: () => Promise<T>) { const p = fn(); ready = p; return p } }
    const obj = new WarsawLive(state, { WARSAW_API_KEY: 'test-key-not-real' })
    await ready
    const stamp = new Date().toISOString()
    const upstream = vi.fn(async (url: URL) => url.searchParams.get('type') === '1' ? Response.json({ result: [{...row, Time: stamp}] }) : new Response('', { status: 503 }))
    vi.stubGlobal('fetch', upstream)
    const result = await Promise.all([obj.fetch(), obj.fetch(), obj.fetch()])
    expect(upstream).toHaveBeenCalledTimes(2)
    expect((await result[0].json()).bus.vehicles).toHaveLength(1)
    expect((await result[1].json()).tram.status).toBe('unavailable')
    expect(JSON.stringify(await (await obj.fetch()).json())).not.toContain('test-key-not-real')
    expect(upstream).toHaveBeenCalledTimes(2)
    expect(emptyLive('not_configured').bus.vehicles).toEqual([])
    cache.set('history:2000-01-01', [{ at: '2000-01-01T00:00:00.000Z', bus: 50, tram: 50 }])
    const collect = () => obj.fetch(new Request('https://internal/collect'))
    await Promise.all([collect(), collect()])
    await collect()
    const history = await (await obj.fetch(new Request('https://internal/history'))).json()
    expect(history.slots).toEqual([{ at: new Date(Math.floor(Date.now() / 900000) * 900000).toISOString(), bus: 1, tram: null }])
    expect(cache.has('history:2000-01-01')).toBe(false)
    expect(upstream).toHaveBeenCalledTimes(2)
  })
})

it('rejects oversized upstream payloads and invalid internal routes', async () => {
  const { boundedJson } = await import('./legacy')
  expect(await boundedJson(Response.json({ result: [] }))).toEqual({ result: [] })
  await expect(boundedJson(new Response('x'.repeat(4 * 1024 * 1024 + 1)))).rejects.toThrow('feed too large')
  expect(() => normalize({ result: Array(10001).fill(row) }, 'bus', now)).toThrow('feed too large')
})
