import type { Feed, Live, Vehicle } from '../transport/contract'

const SOURCE = 'https://api.um.warszawa.pl' as const
const ENDPOINT = SOURCE + '/api/action/busestrams_get/'
const REFRESH = 120_000
const MAX_STALE = 15 * 60_000
const FRESH = 120_000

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
  const rows = new Map<string, Vehicle>()
  for (const row of raw.result) {
    if (!row || typeof row !== 'object') continue
    const { Lat, Lon, Time, Lines, VehicleNumber, Brigade } = row
    if (typeof Time !== 'string' || typeof Lines !== 'string' || !Lines.trim() ||
        !['number', 'string'].includes(typeof VehicleNumber) || !['number', 'string'].includes(typeof Brigade) ||
        !['number', 'string'].includes(typeof Lat) || !['number', 'string'].includes(typeof Lon)) continue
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
export function freshness(feed: Feed, now: number): Feed {
  if (!feed.retrievedAt) return feed
  if (now - Date.parse(feed.retrievedAt) > MAX_STALE) return blank('unavailable')
  if (feed.status === 'stale') return feed
  const fresh = feed.vehicles.some(v => now - Date.parse(v.observedAt) <= FRESH)
  return { ...feed, status: !feed.vehicles.length ? 'empty' : fresh ? 'available' : 'stale' }
}
async function fetchMode(key: string, mode: Vehicle['mode'], previous: Feed): Promise<Feed> {
  const url = new URL(ENDPOINT)
  url.search = new URLSearchParams({ resource_id: 'f2e5503e927d-4ad3-9500-4ab9e55deb59', type: mode === 'bus' ? '1' : '2', apikey: key }).toString()
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(12_000), redirect: 'error' })
    if (!res.ok) throw new Error('upstream failure')
    const raw: unknown = await res.json()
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
}
export class WarsawLive {
  private snapshot?: Live
  private lastAttempt = 0
  private pending?: Promise<Live>
  constructor(private state: { storage: Storage; blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T> }, private env: { WARSAW_API_KEY?: string }) {
    void state.blockConcurrencyWhile(async () => {
      this.snapshot = await state.storage.get<Live>('snapshot')
      this.lastAttempt = await state.storage.get<number>('attempt') ?? 0
    })
  }
  private async refresh(key: string) {
    const now = Date.now()
    this.lastAttempt = now
    await this.state.storage.put({ attempt: now })
    const last = this.snapshot ?? emptyLive('unavailable')
    const [bus, tram] = await Promise.all([fetchMode(key, 'bus', last.bus), fetchMode(key, 'tram', last.tram)])
    this.snapshot = { ...last, bus, tram }
    await this.state.storage.put({ snapshot: this.snapshot })
    return this.snapshot
  }
  async fetch() {
    const key = this.env.WARSAW_API_KEY
    if (!key) return Response.json(emptyLive('not_configured'))
    if (this.pending) await this.pending
    else if (Date.now() - this.lastAttempt >= REFRESH) {
      this.pending = this.refresh(key)
      try { await this.pending } finally { this.pending = undefined }
    }
    const value = this.snapshot ?? emptyLive('unavailable')
    const now = Date.now()
    return Response.json({ ...value, bus: freshness(value.bus, now), tram: freshness(value.tram, now) })
  }
}
