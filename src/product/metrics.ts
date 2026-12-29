import type { HistorySlot, Timetable } from '../transport/contract'
import { INTERVAL, RETENTION, slotTime } from '../api/history'

export const warsawDate = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date())
export const clock = (seconds: number) => [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60].map(n => String(n).padStart(2, '0')).join(':')
export function departuresFor(patterns: Timetable['patterns'], date: string, stopId: string, direction: string) {
  const times: { time: number; headsign: string }[] = []
  const windows: { start: number; end: number; headway: number; headsign: string }[] = []
  for (const p of patterns) {
    if (!p.dates.includes(date) || (direction !== 'all' && p.direction !== direction)) continue
    for (const [i, id] of p.stopIds.entries()) {
      if (id !== stopId) continue
      for (const d of p.departures) if (d[i] != null) times.push({ time: d[i]!, headsign: p.headsign })
      for (const f of p.frequencies) {
        const offset = f.offsets[i]
        if (offset == null) continue
        for (const [start, end, headway, exact] of f.windows) {
          if (exact) {
            for (let t = start; t < end; t += headway) times.push({ time: t + offset, headsign: p.headsign })
          } else windows.push({ start: start + offset, end: end + offset, headway, headsign: p.headsign })
        }
      }
    }
  }
  return { times: times.sort((a, b) => a.time - b.time), windows: windows.sort((a, b) => a.start - b.start) }
}
export function dailyActivity(slots: HistorySlot[], now: number, days: number, mode: 'bus' | 'tram' | 'other') {
  const end = slotTime(now), start = Math.max(end - RETENTION + INTERVAL, end - days * 86_400_000 + INTERVAL)
  const byTime = new Map(slots.map(s => [Date.parse(s.at), s[mode]]))
  const daily = new Map<string, { date: string; expected: number; samples: number; total: number; peak: number | null }>()
  for (let t = start; t <= end; t += INTERVAL) {
    const date = new Date(t).toISOString().slice(0, 10)
    const row = daily.get(date) ?? { date, expected: 0, samples: 0, total: 0, peak: null }
    row.expected++
    const value = byTime.get(t)
    if (value != null) { row.samples++; row.total += value; row.peak = Math.max(row.peak ?? 0, value) }
    daily.set(date, row)
  }
  return [...daily.values()].reverse()
}
