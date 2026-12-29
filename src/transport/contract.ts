import { z } from '@hono/zod-openapi'

export const coordinate = z.tuple([z.number(), z.number()])
export const mode = z.enum(['bus', 'tram', 'metro', 'rail', 'other'])
export const time = z.iso.datetime()
export const vehicle = z.object({
  id: z.string(), number: z.string(), line: z.string(), brigade: z.string(),
  mode: z.enum(['bus', 'tram']), position: coordinate, observedAt: time,
})
export const feed = z.object({
  status: z.enum(['available', 'stale', 'unavailable', 'not_configured', 'empty']),
  retrievedAt: time.nullable(), vehicles: z.array(vehicle),
})
export const live = z.object({
  source: z.literal('https://api.um.warszawa.pl'), attribution: z.literal('Miasto Stołeczne Warszawa'),
  bus: feed, tram: feed,
})
export const stop = z.object({ id: z.string(), name: z.string(), position: coordinate })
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
