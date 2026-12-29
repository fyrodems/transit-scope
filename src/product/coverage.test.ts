import { describe, expect, it } from 'vitest'
import { getDistance } from 'ol/sphere'
import { coverageCells, coverageColor, coverageBands } from './coverage'

const anchor: [number, number] = [19.94, 50.06]
const stop = { position: anchor }

describe('coverage density grid', () => {
  it('counts stop records at fixed cell centers using the selected radius', () => {
    const near = coverageCells([stop], 400, anchor)
    const wide = coverageCells([stop], 800, anchor)
    expect(near.length).toBeGreaterThan(0)
    expect(wide.length).toBeGreaterThan(near.length)
    expect(near.every(c => c.count === 1 && getDistance(c.center, stop.position) <= 400)).toBe(true)
    const doubled = coverageCells([stop, stop], 400, anchor)
    expect(doubled.map(c => c.center)).toEqual(near.map(c => c.center))
    expect(doubled.every(c => c.count === 2)).toBe(true)
    expect(coverageCells([], 800, anchor)).toEqual([])
    expect(coverageCells([stop], 0, anchor)).toEqual([])
  })
  it('handles separated stops without filling uncovered space', () => {
    const far = { position: [20.10, 50.06] as [number, number] }
    const cells = coverageCells([stop, far], 400, anchor)
    expect(cells.every(c => c.count === 1)).toBe(true)
    expect(cells.every(c => Math.min(getDistance(c.center, anchor), getDistance(c.center, far.position)) <= 400)).toBe(true)
  })
  it('keeps consistent absolute legend bands', () => {
    expect([1, 2, 4, 8, 16, 200].map(coverageColor)).toEqual([...coverageBands.map(b => b.color), coverageBands[4].color])
  })
})
