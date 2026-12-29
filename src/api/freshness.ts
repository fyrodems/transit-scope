import type { Feed } from '../transport/contract'
export function freshness(feed: Feed, now: number): Feed {
  if (!feed.retrievedAt) return feed
  if (now - Date.parse(feed.retrievedAt) > 900_000) return { status: 'unavailable', retrievedAt: null, vehicles: [] }
  if (feed.status === 'unavailable' || feed.status === 'not_configured') return feed
  const vehicles = feed.vehicles.filter(v => now - Date.parse(v.observedAt) <= 900_000)
  if (feed.status === 'stale') return vehicles.length ? { ...feed, vehicles } : { status: 'unavailable', retrievedAt: null, vehicles: [] }
  const fresh = vehicles.some(v => !v.stale && now - Date.parse(v.observedAt) <= 120_000)
  return { ...feed, vehicles, status: !vehicles.length ? 'empty' : fresh ? 'available' : 'stale' }
}
