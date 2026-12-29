import { assetRoot, cities, type CityId, type RealtimeFeed } from '../transport/cities'
import type { Feed, Live, Vehicle } from '../transport/contract'
import { freshness } from './freshness'

type Field = [number, number | Uint8Array]
const decoder = new TextDecoder()
/** Bounded, subset GTFS-RT protobuf reader. Unknown fields are skipped by wire type. */
export function* fields(data: Uint8Array): Generator<Field> {
  let i = 0
  function uint() {
    let v = 0, m = 1, low = 0
    for (let j = 0; j < 10 && i < data.length; j++) {
      const b = data[i++]; v += (b & 127) * m
      if (j < 5) low |= (b & 127) << (j * 7)
      if (!(b & 128)) return j >= 8 ? low >>> 0 : v
      m *= 128
    }
    throw new Error('Invalid protobuf varint')
  }
  while (i < data.length) {
    const tag = uint(), n = tag >>> 3, wire = tag & 7
    if (!n) throw new Error('Invalid protobuf tag')
    if (wire === 0) { yield [n, uint()]; continue }
    const size = wire === 2 ? uint() : wire === 5 ? 4 : wire === 1 ? 8 : -1
    if (size < 0 || !Number.isSafeInteger(size) || i + size > data.length) throw new Error('Invalid protobuf length')
    yield [n, data.subarray(i, i + size)]
    i += size
  }
}
function record(bytes?: Uint8Array) { return new Map(bytes ? fields(bytes) : []) }
const bytes = (v: unknown) => v instanceof Uint8Array ? v : undefined
const str = (v: unknown) => v instanceof Uint8Array ? decoder.decode(v).slice(0, 256) : ''
const num = (v: unknown) => typeof v === 'number' ? v : undefined
const float = (v: unknown) => v instanceof Uint8Array && v.length === 4 ? new DataView(v.buffer, v.byteOffset, 4).getFloat32(0, true) : NaN
const int32 = (v: unknown) => typeof v === 'number' ? v | 0 : undefined
type RouteLookup = Record<string, [string, string, string]>
type Lookup = { routes: RouteLookup; trips: Record<string, string> }
const safeGet = <T>(map: Record<string, T>, key: string): T | undefined => Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined
type Trip = { delay?: number; nextAt?: string; cancelled?: boolean }
function parseTrip(data: Uint8Array, now: number): [string, Trip] {
  const t = record(data), desc = record(bytes(t.get(1)))
  let delay = int32(t.get(5)), nextAt: string | undefined
  // Prefer upcoming departure when supplied, never call a scheduled or missing time a measured delay.
  for (const [k, item] of fields(data)) {
    if (k !== 2 || !(item instanceof Uint8Array)) continue
    const st = record(item), event = record(bytes(st.get(3) ?? st.get(2)))
    const seconds = num(event.get(2))
    if (seconds && seconds * 1000 >= now - 60_000 && seconds * 1000 < now + 86400_000) {
      nextAt = new Date(seconds * 1000).toISOString()
      delay ??= int32(event.get(1))
      break
    }
    delay ??= int32(event.get(1))
    if (delay !== undefined && !seconds) break
  }
  return [str(desc.get(1)), { delay, nextAt, cancelled: num(desc.get(4)) === 3 }]
}
export function decodeFeed(data: Uint8Array, config: RealtimeFeed, lookup: Lookup, now: number) {
  const vehicles: Vehicle[] = [], trips = new Map<string, Trip>(), alerts: string[] = []
  let timestamp = 0, count = 0, positionCount = 0
  for (const [k, item] of fields(data)) {
    if (!(item instanceof Uint8Array)) continue
    if (k === 1) { const header = record(item); if (!str(header.get(1))) throw new Error('Missing header version'); timestamp = (num(header.get(3)) ?? 0) * 1000; if (num(header.get(2)) === 1) throw new Error('Differential feed unsupported'); continue }
    if (k !== 2) continue
    if (++count > 15000) throw new Error('Too many entities')
    const entity = record(item), raw = bytes(entity.get(4)), update = bytes(entity.get(3)), alert = bytes(entity.get(5))
    if (update) { const [id, trip] = parseTrip(update, now); if (id) trips.set(id, trip) }
    if (alert) {
      const translated = bytes(record(alert).get(10))
      const translations = translated ? [...fields(translated)].filter(([k, v]) => k === 1 && v instanceof Uint8Array).map(([,v]) => record(bytes(v))) : []
      const title = str((translations.find(t => str(t.get(2)).toLowerCase().startsWith('pl')) ?? translations[0])?.get(1))
      if (title && alerts.length < 50) alerts.push(title)
    }
    if (!raw) continue
    positionCount++
    const v = record(raw), trip = record(bytes(v.get(1))), pos = record(bytes(v.get(2))), identity = record(bytes(v.get(8)))
    const lat = float(pos.get(1)), lon = float(pos.get(2)), observed = (num(v.get(5)) ?? 0) * 1000
    const id = str(identity.get(1)) || str(entity.get(1))
    if (!id || !(lat > 48 && lat < 56 && lon > 13 && lon < 25) || !observed || observed > now + 30_000 || now - observed > 900_000) continue
    const tripId = str(trip.get(1))
    const route = str(trip.get(5)) || safeGet(lookup.trips, tripId) || ''
    const routeInfo = safeGet(lookup.routes, route)
    const mode = config.mode ?? (routeInfo?.[1] === 'bus' || routeInfo?.[1] === 'tram' ? routeInfo[1] : 'other')
    vehicles.push({ id: config.id + ':' + id, number: str(identity.get(2)) || id, line: routeInfo?.[0] || route || '—', brigade: '—', mode, position: [lon, lat], observedAt: new Date(observed).toISOString(), tripId, routeId: routeInfo?.[2] })
  }
  if (!timestamp || timestamp > now + 30_000 || now - timestamp > 900_000) throw new Error('Stale or invalid feed header')
  if (positionCount && !vehicles.length) throw new Error('No valid positions')
  return { vehicles: [...new Map(vehicles.map(v => [v.id, v])).values()], trips, alerts, timestamp }
}
async function fetchBinary(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12_000), redirect: 'follow' })
  if (!response.ok || !response.body) throw new Error('Upstream status')
  const reader = response.body.getReader(), chunks: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.length
      if (length > 4 * 1024 * 1024) { await reader.cancel(); throw new Error('Feed exceeds limit') }
      chunks.push(value)
    }
  } finally { reader.releaseLock() }
  const combined = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) { combined.set(chunk, offset); offset += chunk.length }
  return combined
}
export function emptyCityLive(city: CityId, status: Feed['status']): Live {
  const blank = (): Feed => ({ status, retrievedAt: null, vehicles: [] })
  return { source: cities[city].source, attribution: cities[city].attribution, bus: blank(), tram: blank(), other: blank(), alerts: [], sourceIssues: [] }
}
type Assets = { fetch(request: Request): Promise<Response> }
export async function refreshCity(city: CityId, previous: Live, assets?: Assets): Promise<Live> {
  const now = Date.now(), config = cities[city], issues: string[] = [], notices: string[] = []
  let cancelled = 0, tripSources = 0
  const allPrevious = [previous.bus, previous.tram, previous.other].flatMap(f => f?.vehicles ?? [])
  const results = await Promise.all(config.feeds.map(async feed => {
    let lookup: Lookup = { routes: {}, trips: {} }
    try {
      const res = await assets?.fetch(new Request('https://internal' + assetRoot(city) + '/lookup-' + feed.id + '.json'))
      if (res?.ok && res.headers.get('content-type')?.includes('json')) {
        const body = await res.json() as Lookup
        if (body.routes && body.trips) lookup = body
      }
    } catch { /* mode stays unknown when no official static match */ }
    const read = async (url: string) => decodeFeed(await fetchBinary(url), feed, lookup, Date.now())
    const [positions, trips, alerts] = await Promise.allSettled([read(feed.vehicles), read(feed.trips), feed.alerts ? read(feed.alerts) : Promise.resolve(null)])
    if (alerts.status === 'fulfilled' && alerts.value) notices.push(...alerts.value.alerts)
    if (trips.status === 'rejected' || now - trips.value.timestamp > 120_000) issues.push(feed.id + ':trip_updates')
    else { tripSources++; cancelled += [...trips.value.trips.values()].filter(t => t.cancelled).length }
    if (alerts.status === 'rejected') issues.push(feed.id + ':alerts')
    if (positions.status === 'rejected') {
      issues.push(feed.id + ':vehicle_positions')
      return allPrevious.filter(v => v.id.startsWith(feed.id + ':') && now - Date.parse(v.observedAt) <= 900_000).map(v => ({ ...v, stale: true, delaySeconds: undefined, nextAt: undefined }))
    }
    return positions.value.vehicles.map(v => {
      const trip = trips.status === 'fulfilled' && now - trips.value.timestamp <= 120_000 ? trips.value.trips.get(v.tripId ?? '') : undefined
      return { ...v, delaySeconds: trip?.delay, nextAt: trip?.nextAt }
    })
  }))
  const data = results.flat()
  const retrievedAt = new Date().toISOString()
  const group = (mode: Vehicle['mode']): Feed => {
    const vehicles = data.filter(v => v.mode === mode)
    if (!vehicles.length && issues.some(i => i.endsWith(':vehicle_positions'))) return { status: 'unavailable', retrievedAt: null, vehicles: [] }
    return freshness({ status: vehicles.length && vehicles.every(v => v.stale) ? 'stale' : 'available', retrievedAt, vehicles }, Date.now())
  }
  return { ...emptyCityLive(city, 'empty'), bus: group('bus'), tram: group('tram'), other: group('other'), alerts: [...new Set(notices)], sourceIssues: issues, cancelledTrips: tripSources ? cancelled : undefined }
}
