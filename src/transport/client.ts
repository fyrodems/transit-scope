import { live, networkResult, routeDetail } from './contract'
import { getApiTransportLive, getApiTransportNetwork, getApiTransportRoutesById } from './generated/sdk.gen'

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
