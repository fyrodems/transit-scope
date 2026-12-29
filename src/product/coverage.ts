import { getDistance } from 'ol/sphere'
import type { Stop } from '../transport/contract'

export type CoverageMode = 'heatmap' | 'buffers'
export const coverageCellSize = 200
export const coverageBands = [
  { max: 1, label: '1', color: '#b5dce7' },
  { max: 3, label: '2–3', color: '#65acc9' },
  { max: 7, label: '4–7', color: '#287ca9' },
  { max: 15, label: '8–15', color: '#f5ae50' },
  { max: Infinity, label: '16+', color: '#cf5433' },
] as const
export const coverageColor = (count: number) => coverageBands.find(band => count <= band.max)?.color ?? coverageBands[4].color

type Coordinate = [number, number]
export type CoverageCell = { center: Coordinate; ring: Coordinate[]; count: number }
const earthRadius = 6371008.8

/** Sparse, locally metric grid. Counts are true spherical distances to cell centers;
 * the 200 m cell size is approximate at regional scale. Never infer population or walking access. */
export function coverageCells(stops: readonly Pick<Stop, 'position'>[], radius: number, anchor: Coordinate): CoverageCell[] {
  if (!stops.length || !(radius === 400 || radius === 800)) return []
  const metersPerLat = Math.PI * earthRadius / 180
  const metersPerLon = metersPerLat * Math.cos(anchor[1] * Math.PI / 180)
  const toMeters = ([lon, lat]: Coordinate): Coordinate => [(lon - anchor[0]) * metersPerLon, (lat - anchor[1]) * metersPerLat]
  const toLonLat = (x: number, y: number): Coordinate => [anchor[0] + x / metersPerLon, anchor[1] + y / metersPerLat]
  const step = coverageCellSize
  const cells = new Map<string, { x: number; y: number; count: number }>()
  for (const { position } of stops) {
    if (!position.every(Number.isFinite)) continue
    const [x, y] = toMeters(position)
    // Expand the longitude candidate bound at each stop latitude, then apply exact distance.
    const lonScale = Math.cos(position[1] * Math.PI / 180)
    if (lonScale < 0.1) continue
    const reachX = radius * Math.cos(anchor[1] * Math.PI / 180) / lonScale + step
    const reachY = radius + step
    for (let i = Math.floor((x - reachX) / step); i <= Math.floor((x + reachX) / step); i++) {
      for (let j = Math.floor((y - reachY) / step); j <= Math.floor((y + reachY) / step); j++) {
        const center = toLonLat((i + 0.5) * step, (j + 0.5) * step)
        if (getDistance(position, center) > radius) continue
        const key = i + ':' + j
        const cell = cells.get(key)
        if (cell) cell.count++
        else cells.set(key, { x: i * step, y: j * step, count: 1 })
      }
    }
  }
  return [...cells.values()].map(({ x, y, count }) => ({
    center: toLonLat(x + step / 2, y + step / 2), count,
    ring: [toLonLat(x, y), toLonLat(x + step, y), toLonLat(x + step, y + step), toLonLat(x, y + step), toLonLat(x, y)],
  }))
}
