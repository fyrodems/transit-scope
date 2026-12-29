import registry from './cities.json'
export type CityId = keyof typeof registry
export type RealtimeFeed = { id: string; mode?: 'bus' | 'tram'; static: string; vehicles: string; trips: string; alerts?: string }
export type City = { name: string; center: [number, number]; zoom: number; source: string; attribution: string; terms: string; feeds: RealtimeFeed[] }
export const cities = registry as unknown as Record<CityId, City>
export const cityIds = Object.keys(cities) as CityId[]
export const isCity = (value: string): value is CityId => Object.prototype.hasOwnProperty.call(cities, value)
export const DEFAULT_CITY: CityId = 'krakow'
export const assetRoot = (city: CityId) => city === 'warsaw' ? '/transport' : '/transport/' + city
