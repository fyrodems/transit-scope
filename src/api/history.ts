import type { Feed, HistorySlot } from '../transport/contract'
export const INTERVAL = 15 * 60_000
export const RETENTION = 30 * 24 * 60 * 60_000
export const dayKey = (at: number) => 'history:' + new Date(at).toISOString().slice(0, 10)
export const slotTime = (at: number) => Math.floor(at / INTERVAL) * INTERVAL
export function freshCount(feed: Feed, now: number): number | null {
  if (feed.status !== 'available' || !feed.retrievedAt || now - Date.parse(feed.retrievedAt) > 120_000) return null
  const count = feed.vehicles.filter(v => !v.stale && now - Date.parse(v.observedAt) <= 120_000).length
  return count || null
}
export function retained(slots: HistorySlot[], now: number) {
  return slots.filter(s => Date.parse(s.at) >= slotTime(now) - RETENTION + INTERVAL && Date.parse(s.at) <= slotTime(now))
}
export function mergeSlot(slots: HistorySlot[], slot: HistorySlot) {
  return [...slots.filter(s => s.at !== slot.at), slot].sort((a, b) => a.at.localeCompare(b.at))
}
