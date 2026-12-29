import { describe, expect, it, vi } from 'vitest'
import { decodeFeed, emptyCityLive, refreshCity } from './gtfs-rt'
import { cities } from '../transport/cities'
import app from './index'

const now = Date.now(), sec = Math.floor(now / 1000)
function varint(value: number | bigint) {
  let n = BigInt.asUintN(64, BigInt(value)), out: number[] = []
  while (n > 127n) { out.push(Number(n & 127n) | 128); n >>= 7n }
  return [...out, Number(n)]
}
const scalar = (id: number, x: number | bigint) => [...varint(id * 8), ...varint(x)]
const msg = (id: number, data: number[]) => [...varint(id * 8 + 2), ...varint(data.length), ...data]
const str = (id: number, s: string) => msg(id, [...new TextEncoder().encode(s)])
function float(id: number, x: number) {
  const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, x, true)
  return [id * 8 + 5, ...b]
}
const header = (stamp = sec) => msg(1, [...str(1, '2.0'), ...scalar(3, stamp)])
const trip = [...str(1, 'trip1'), ...str(5, 'route1')]
const position = (id: string, stamp = sec) => msg(2, [...str(1, id), ...msg(4, [
  ...msg(1, trip), ...msg(2, [...float(1, 50.06), ...float(2, 19.94)]), ...scalar(5, stamp), ...msg(8, str(1, id)),
])])
const update = msg(2, [...str(1, 'update1'), ...msg(3, [...msg(1, trip), ...msg(2, msg(3, [...scalar(1, -60), ...scalar(2, sec + 120)]))])])
const lookup = { routes: { route1: ['15', 'tram', 'a'.repeat(24)] as [string,string,string] }, trips: { trip1: 'route1' } }
const emptyLookup = { routes: {}, trips: {} }
const feed = cities.szczecin.feeds[0]
describe('GTFS-RT normalization', () => {
  it('uses official route metadata; keeps unknown mode explicit and signed delays', () => {
    const data = Uint8Array.from([...header(), ...position('v1'), ...update])
    const result = decodeFeed(data, feed, lookup, now)
    expect(result.vehicles[0]).toMatchObject({ number: 'v1', line: '15', mode: 'tram', tripId: 'trip1', routeId: 'a'.repeat(24) })
    expect(result.trips.get('trip1')?.delay).toBe(-60)
    expect(result.trips.get('trip1')?.nextAt).toBe(new Date((sec+120)*1000).toISOString())
    expect(decodeFeed(data, feed, emptyLookup, now).vehicles[0].mode).toBe('other')
  })
  it('rejects invalid protobuf, expired headers and positions', () => {
    expect(() => decodeFeed(Uint8Array.from([0xff]), feed, emptyLookup, now)).toThrow()
    expect(() => decodeFeed(Uint8Array.from([...header(sec-1000), ...position('v1')]), feed, emptyLookup, now)).toThrow()
    expect(() => decodeFeed(Uint8Array.from([...header(), ...position('v1', sec-1000)]), feed, emptyLookup, now)).toThrow()
  })
  it('joins live trip updates, retains failed GPS only as stale and reports outage', async () => {
    const fetch = vi.fn(async (url: string) => new Response(Uint8Array.from(url === feed.vehicles ? [...header(), ...position('v1')] : url === feed.trips ? [...header(), ...update] : header())))
    vi.stubGlobal('fetch', fetch)
    const assets = { fetch: async () => Response.json(lookup) }
    const result = await refreshCity('szczecin', emptyCityLive('szczecin', 'unavailable'), assets)
    expect(result.tram.vehicles[0]).toMatchObject({ delaySeconds: -60 })
    expect(result.tram.status).toBe('available')
    vi.stubGlobal('fetch', async () => new Response(null, {status:503}))
    const failed = await refreshCity('szczecin', result, assets)
    expect(failed.tram.status).toBe('stale')
    expect(failed.tram.vehicles[0]).toMatchObject({ stale: true, delaySeconds: undefined })
    expect(failed.sourceIssues).toContain('main:vehicle_positions')
    vi.unstubAllGlobals()
  })
  it('isolates city bindings and accepts only known IDs', async () => {
    const get = vi.fn(() => ({ fetch: async () => Response.json(emptyCityLive('krakow','empty')) }))
    const idFromName = vi.fn((name: string) => name)
    const env = { LIVE: { idFromName, get } }
    expect((await app.request('/api/transport/live?city=krakow', {}, env)).status).toBe(200)
    expect(idFromName).toHaveBeenCalledWith('krakow')
    expect((await app.request('/api/transport/live?city=unknown', {}, env)).status).toBe(400)
    expect((await app.request('/api/transport/live?city=szczecin', {}, env)).status).toBe(200)
    expect(idFromName).toHaveBeenCalledWith('szczecin')
  })
})
