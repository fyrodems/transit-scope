import { expect, it } from 'vitest'
import { dailyActivity, departuresFor, clock } from './metrics'
import { retained, mergeSlot, INTERVAL, RETENTION } from '../api/history'

it('respects service date, loop stop positions, pickup exclusions and non-exact frequency windows', () => {
  const pattern = { dates: ['2026-12-29'], direction: '0', headsign: 'Center', stopIds: ['a', 'b', 'a'],
    departures: [[3600, null, 90000]], frequencies: [{ offsets: [0, null, 600], windows: [[7200, 9000, 600, true], [10000, 12000, 300, false]] as [number, number, number, boolean][] }] }
  const result = departuresFor([pattern], '2026-12-29', 'a', '0')
  expect(result.times).toHaveLength(8)
  expect(result.windows).toHaveLength(2)
  expect(clock(result.times.at(-1)!.time)).toBe('25:00')
  expect(departuresFor([pattern], '2026-12-30', 'a', 'all').times).toEqual([])
  expect(departuresFor([pattern], '2026-12-29', 'b', 'all').times).toEqual([])
})
it('keeps only 30 days, deduplicates slots and counts gaps independently per mode', () => {
  const now = Date.parse('2026-12-29T12:00:00Z')
  const s = { at: new Date(now).toISOString(), bus: 10, tram: null }
  expect(retained([{ ...s, at: new Date(now - RETENTION).toISOString() }, s], now)).toEqual([s])
  expect(retained([{ ...s, at: new Date(now - RETENTION + INTERVAL).toISOString() }], now)).toHaveLength(1)
  expect(mergeSlot([s], { ...s, bus: 12 })).toHaveLength(1)
  const bus = dailyActivity([s], now, 1, 'bus')
  expect(bus.reduce((sum, d) => sum + d.expected, 0)).toBe(96)
  expect(bus.reduce((sum, d) => sum + d.samples, 0)).toBe(1)
  expect(dailyActivity([s], now, 1, 'tram').every(d => d.samples === 0)).toBe(true)
})
