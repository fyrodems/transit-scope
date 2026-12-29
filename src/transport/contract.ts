import { z } from '@hono/zod-openapi'

export const coordinate = z.tuple([z.number(), z.number()])
export const mode = z.enum(['bus', 'tram', 'metro', 'rail', 'other'])
export const time = z.iso.datetime()
export const vehicle = z.object({
  id: z.string(), number: z.string(), line: z.string(), brigade: z.string(),
  mode: z.enum(['bus', 'tram', 'other']), position: coordinate, observedAt: time,
  delaySeconds: z.number().int().optional(), nextAt: time.optional(), tripId: z.string().optional(), routeId: z.string().optional(), stale: z.boolean().optional(),
})
export const feed = z.object({
  status: z.enum(['available', 'stale', 'unavailable', 'not_configured', 'empty']),
  retrievedAt: time.nullable(), vehicles: z.array(vehicle),
})
export const live = z.object({
  source: z.string().url(), attribution: z.string(),
  bus: feed, tram: feed, other: feed.optional(), alerts: z.array(z.string()).optional(), sourceIssues: z.array(z.string()).optional(), cancelledTrips: z.number().int().nonnegative().optional(),
})
export const stop = z.object({ id: z.string(), name: z.string(), position: coordinate, modes: z.array(mode).optional() })
export const routeSummary = z.object({ id: z.string(), line: z.string(), name: z.string(), mode })
export const routeDetail = routeSummary.extend({
  stopIds: z.array(z.string()), shapes: z.array(z.array(coordinate)),
})
export const network = z.object({
  source: z.string().url(), attribution: z.array(z.string()), retrievedAt: time,
  sourceCreatedAt: time.nullable().optional(), feedVersion: z.string().nullable().optional(),
  sourceTerms: z.string().url().optional(), geometryLicense: z.string().url().optional(),
  busGeometryDownload: z.literal('/transport/bus-shapes.zip').optional(),
  validFrom: z.string().nullable(), validUntil: z.string().nullable(), stops: z.array(stop), routes: z.array(routeSummary),
})
export const networkResult = z.object({
  status: z.enum(['available', 'stale', 'not_configured', 'unavailable']), data: network.nullable(),
})
export type Vehicle = z.infer<typeof vehicle>
export type Feed = z.infer<typeof feed>
export type Live = z.infer<typeof live>
export type Network = z.infer<typeof network>
export type RouteDetail = z.infer<typeof routeDetail>
export type Stop = z.infer<typeof stop>

const departure = z.number().int().nonnegative().nullable()
export const timetable = z.object({ patterns: z.array(z.object({
  dates: z.array(z.string()), direction: z.string(), headsign: z.string(), stopIds: z.array(z.string()),
  departures: z.array(z.array(departure)),
  frequencies: z.array(z.object({ offsets: z.array(z.number().int().nullable()), windows: z.array(z.tuple([z.number(), z.number(), z.number().positive(), z.boolean()])) })),
})) })
export const historySlot = z.object({ at: time, bus: z.number().int().nonnegative().nullable(), tram: z.number().int().nonnegative().nullable(), other: z.number().int().nonnegative().nullable().optional() })
export const history = z.object({ status: z.enum(['available', 'not_configured', 'unavailable']), generatedAt: time, slots: z.array(historySlot) })
export type Timetable = z.infer<typeof timetable>
export type History = z.infer<typeof history>
export type HistorySlot = z.infer<typeof historySlot>
