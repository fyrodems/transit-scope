import type { Feed, Live, Vehicle, HistorySlot } from '../transport/contract'

import { freshness } from './freshness'
export { freshness } from './freshness'
import { emptyCityLive, refreshCity } from './gtfs-rt'
import { isCity, type CityId } from '../transport/cities'
import { dayKey, freshCount, mergeSlot, retained, RETENTION, slotTime } from './history'

const SOURCE = 'https://api.um.warszawa.pl' as const
const ENDPOINT = SOURCE + '/api/action/busestrams_get/'
const REFRESH = 120_000
const MAX_ROWS = 10_000
const MAX_BYTES = 4 * 1024 * 1024

// EU DST rules: Warsaw local time is UTC+1 or UTC+2. Select the most
// plausible instant on the repeated autumn hour; reject spring-gap times.
function lastSunday(year: number, month: number) {
  const end = new Date(Date.UTC(year, month + 1, 0, 1))
  return end.getTime() - end.getUTCDay() * 86_400_000
}
export function normalizeTime(raw: string, now: number): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(raw)
  if (!match) {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(raw)) return null
    const stamp = Date.parse(raw)
    return Number.isFinite(stamp) && stamp <= now + 30_000 ? new Date(stamp).toISOString() : null
  }
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number)
  const local = Date.UTC(year, month - 1, day, hour, minute, second)
  const check = new Date(local)
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day || check.getUTCHours() !== hour || check.getUTCMinutes() !== minute || check.getUTCSeconds() !== second) return null
  const spring = lastSunday(year, 2), autumn = lastSunday(year, 9)
  const candidates = [local - 3_600_000, local - 7_200_000].filter((stamp, i) =>
    (i === 1) === (stamp >= spring && stamp < autumn) && stamp <= now + 30_000)
  return candidates.length ? new Date(Math.max(...candidates)).toISOString() : null
}
export function normalize(raw: unknown, mode: Vehicle['mode'], now: number): Vehicle[] {
  if (!raw || typeof raw !== 'object' || !('result' in raw) || !Array.isArray(raw.result)) throw new Error('invalid feed')
  if (raw.result.length > MAX_ROWS) throw new Error('feed too large')
  const rows = new Map<string, Vehicle>()
  for (const row of raw.result) {
    if (!row || typeof row !== 'object') continue
    const { Lat, Lon, Time, Lines, VehicleNumber, Brigade } = row
    if (typeof Time !== 'string' || typeof Lines !== 'string' || !Lines.trim() ||
        !['number', 'string'].includes(typeof VehicleNumber) || !['number', 'string'].includes(typeof Brigade) ||
        !['number', 'string'].includes(typeof Lat) || !['number', 'string'].includes(typeof Lon)) continue
    if (Lines.length > 32 || String(VehicleNumber).length > 64 || String(Brigade).length > 64) continue
    const lat = Number(Lat), lon = Number(Lon)
    if (!(lat > 51.8 && lat < 53 && lon > 20.4 && lon < 21.8)) continue
    const observedAt = normalizeTime(Time, now)
    if (!observedAt) continue
    const id = mode + ':' + String(VehicleNumber)
    const previous = rows.get(id)
    if (!previous || previous.observedAt < observedAt) rows.set(id, { id, number: String(VehicleNumber), line: Lines, brigade: String(Brigade), mode, position: [lon, lat], observedAt })
  }
  if (raw.result.length && !rows.size) throw new Error('no valid records')
  return [...rows.values()]
}
const blank = (status: Feed['status']): Feed => ({ status, retrievedAt: null, vehicles: [] })
export function emptyLive(status: Feed['status']): Live {
  return { source: SOURCE, attribution: 'Miasto Stołeczne Warszawa', bus: blank(status), tram: blank(status) }
}
// Bound decompressed response size instead of trusting Content-Length.
export async function boundedJson(response: Response): Promise<unknown> {
  if (!response.body) throw new Error('empty response')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let bytes = 0, text = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > MAX_BYTES) { await reader.cancel(); throw new Error('feed too large') }
      text += decoder.decode(value, { stream: true })
    }
    return JSON.parse(text + decoder.decode())
  } finally { reader.releaseLock() }
}
async function fetchMode(key: string, mode: Vehicle['mode'], previous: Feed): Promise<Feed> {
  const url = new URL(ENDPOINT)
  url.search = new URLSearchParams({ resource_id: 'f2e5503e927d-4ad3-9500-4ab9e55deb59', type: mode === 'bus' ? '1' : '2', apikey: key }).toString()
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(12_000), redirect: 'error' })
    if (!res.ok) throw new Error('upstream failure')
    const raw: unknown = await boundedJson(res)
    const now = Date.now()
    const vehicles = normalize(raw, mode, now)
    return freshness({ status: 'available', retrievedAt: new Date(now).toISOString(), vehicles }, now)
  } catch {
    return previous.vehicles.length ? freshness({ ...previous, status: 'stale' }, Date.now()) : blank('unavailable')
  }
}

// One global Durable Object, not a per-viewer upstream request.
// Storage is limited to one latest snapshot and one attempt timestamp.
interface Storage {
  get<T>(key: string): Promise<T | undefined>
  put(entries: Record<string, unknown>): Promise<void>
  list<T>(options: { prefix: string }): Promise<Map<string, T>>
  delete(keys: string[]): Promise<number>
}
export class WarsawLive {
  private snapshot?: Live
  private lastAttempt = 0
  private pending?: Promise<Live>
  constructor(private state: { storage: Storage; blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T> }, private env: { WARSAW_API_KEY?: string; ASSETS?: { fetch(request: Request): Promise<Response> } }) {
    void state.blockConcurrencyWhile(async () => {
      this.snapshot = await state.storage.get<Live>('snapshot')
      this.lastAttempt = await state.storage.get<number>('attempt') ?? 0
    })
  }
  private async refresh(key: string, city: CityId) {
    const now = Date.now()
    this.lastAttempt = now
    await this.state.storage.put({ attempt: now })
    const last = this.snapshot ?? (city === 'warsaw' ? emptyLive('unavailable') : emptyCityLive(city, 'unavailable'))
    if (city !== 'warsaw') {
      this.snapshot = await refreshCity(city, last, this.env.ASSETS)
      await this.state.storage.put({ snapshot: this.snapshot })
      return this.snapshot
    }
    const [bus, tram] = await Promise.all([fetchMode(key, 'bus', last.bus), fetchMode(key, 'tram', last.tram)])
    this.snapshot = { ...last, bus, tram }
    await this.state.storage.put({ snapshot: this.snapshot })
    return this.snapshot
  }
  private historyCache?: { expires: number; body: string }
  private collection?: Promise<void>
  private async collect(now: number, city: CityId) {
    const at = slotTime(now), key = dayKey(at)
    const day = await this.state.storage.get<HistorySlot[]>(key) ?? []
    if (!day.some(s => s.at === new Date(at).toISOString())) {
      const sample = await (await this.liveResponse(city)).json() as Live
      const measured = Date.now()
      const slot = { at: new Date(at).toISOString(), bus: freshCount(sample.bus, measured), tram: freshCount(sample.tram, measured), ...(sample.other ? { other: freshCount(sample.other, measured) } : {}) }
      await this.state.storage.put({ [key]: mergeSlot(day, slot) })
      this.historyCache = undefined
    }
    const days = await this.state.storage.list<HistorySlot[]>({ prefix: "history:" })
    const expired = [...days.keys()].filter(k => k < dayKey(at - RETENTION))
    if (expired.length) await this.state.storage.delete(expired)
    const boundary = dayKey(at - RETENTION)
    if (days.has(boundary)) {
      const remaining = retained(days.get(boundary)!, now)
      if (remaining.length) await this.state.storage.put({ [boundary]: remaining })
      else await this.state.storage.delete([boundary])
    }
  }
  async fetch(request?: Request) {
    const url = new URL(request?.url ?? "https://internal/live")
    const path = url.pathname
    const candidate = url.searchParams.get("city") ?? "warsaw"
    if (!isCity(candidate)) return new Response(null, { status: 404 })
    const city = candidate
    if (path === "/history") {
      const now = Date.now()
      if (this.historyCache && this.historyCache.expires > now) return new Response(this.historyCache.body, { headers: { "Content-Type": "application/json" } })
      const days = await this.state.storage.list<HistorySlot[]>({ prefix: "history:" })
      const body = JSON.stringify({ status: (city !== "warsaw" || this.env.WARSAW_API_KEY) ? "available" : "not_configured", generatedAt: new Date(now).toISOString(), slots: retained([...days.values()].flat(), now).sort((a, b) => a.at.localeCompare(b.at)) })
      this.historyCache = { expires: Math.min(now + 60_000, slotTime(now) + 900_000), body }
      return new Response(body, { headers: { "Content-Type": "application/json" } })
    }
    if (path === "/collect") {
      if (!this.collection) this.collection = this.collect(Date.now(), city).finally(() => { this.collection = undefined })
      await this.collection
      return new Response(null, { status: 204 })
    }
    if (path !== "/live") return new Response(null, { status: 404 })
    return this.liveResponse(city)
  }
  private async liveResponse(city: CityId) {
    const key = this.env.WARSAW_API_KEY
    if (!key && city === 'warsaw') return Response.json(emptyLive('not_configured'))
    if (this.pending) await this.pending
    else if (Date.now() - this.lastAttempt >= (city === "warsaw" ? REFRESH : 60_000)) {
      this.pending = this.refresh(key ?? "", city)
      try { await this.pending } finally { this.pending = undefined }
    }
    const value = this.snapshot ?? (city === 'warsaw' ? emptyLive('unavailable') : emptyCityLive(city, 'unavailable'))
    const now = Date.now()
    return Response.json({ ...value, bus: freshness(value.bus, now), tram: freshness(value.tram, now), ...(value.other ? { other: freshness(value.other, now) } : {}) })
  }
}
