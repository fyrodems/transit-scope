import type { CityId } from './cities'
import { live, networkResult, routeDetail, timetable, history } from './contract'
import { getApiTransportLive, getApiTransportNetwork, getApiTransportRoutesById, getApiTransportTimetablesById, getApiTransportHistory } from './generated/sdk.gen'

const settings = (signal?: AbortSignal, city: CityId = 'warsaw') => ({
  signal, baseUrl: window.location.origin, fetch: globalThis.fetch, throwOnError: true as const,
  ...(city === 'warsaw' ? {} : { query: { city } }),
})
export async function getLive(signal?: AbortSignal, city: CityId = 'warsaw') {
  return live.parse((await getApiTransportLive(settings(signal, city))).data)
}
export async function getNetwork(signal?: AbortSignal, city: CityId = 'warsaw') {
  return networkResult.parse((await getApiTransportNetwork(settings(signal, city))).data)
}
export async function getRoute(id: string, signal?: AbortSignal, city: CityId = 'warsaw') {
  return routeDetail.parse((await getApiTransportRoutesById({ ...settings(signal, city), path: { id } })).data)
}
export async function getTimetable(id: string, signal?: AbortSignal, city: CityId = 'warsaw') {
  return timetable.parse((await getApiTransportTimetablesById({ ...settings(signal, city), path: { id } })).data)
}
export async function getHistory(signal?: AbortSignal, city: CityId = 'warsaw') {
  return history.parse((await getApiTransportHistory(settings(signal, city))).data)
}
