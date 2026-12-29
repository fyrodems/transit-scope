import { live, networkResult, routeDetail, timetable, history } from './contract'
import { getApiTransportLive, getApiTransportNetwork, getApiTransportRoutesById, getApiTransportTimetablesById, getApiTransportHistory } from './generated/sdk.gen'

const settings = (signal?: AbortSignal) => ({
  signal, baseUrl: window.location.origin, fetch: globalThis.fetch, throwOnError: true as const,
})
export async function getLive(signal?: AbortSignal) {
  return live.parse((await getApiTransportLive(settings(signal))).data)
}
export async function getNetwork(signal?: AbortSignal) {
  return networkResult.parse((await getApiTransportNetwork(settings(signal))).data)
}
export async function getRoute(id: string, signal?: AbortSignal) {
  return routeDetail.parse((await getApiTransportRoutesById({ ...settings(signal), path: { id } })).data)
}

export async function getTimetable(id: string, signal?: AbortSignal) {
  return timetable.parse((await getApiTransportTimetablesById({ ...settings(signal), path: { id } })).data)
}
export async function getHistory(signal?: AbortSignal) {
  return history.parse((await getApiTransportHistory(settings(signal))).data)
}
