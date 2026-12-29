import distance from '@turf/distance'
import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import MapCanvas from './DeferredMap'
import { FeatureList } from './FeatureList'
import { getLive, getNetwork, getRoute } from './client'
import type { Feed } from './contract'
import type { Language, Theme } from '../lib/preferences'
import { RefreshCw, X, Search } from 'lucide-react'
import { Button } from '../components/ui/button'
import { cities, type CityId } from './cities'
import { copy } from '../lib/copy'

const labels = {
  en: { bus: 'Buses', tram: 'Trams', other: 'Other / unknown', stop: 'Stops', route: 'Route', layers: 'Map layers', all: 'All lines', choose: 'Select a route', search: 'Find vehicle by line or number', stopSearch: 'Find stop', details: 'Details', none: 'Select a vehicle, stop or route', number: 'Vehicle', line: 'Line', brigade: 'Brigade', observed: 'GPS observed', retrieved: 'Retrieved', created: 'Created', terms: 'Source terms', odbl: 'Bus geometry: ODbL', download: 'Download bus geometries', unavailable: 'Unavailable', not_configured: 'Not configured', stale: 'Stale', empty: 'No observations', available: 'Available', map: 'Interactive map of Warsaw', center: 'Center Warsaw', static: 'Static network', noStatic: 'Stops and route geometry are not connected.', noGeometry: 'Route geometry is not available from this source.', nearest: 'Nearest stop (straight-line distance)', routeError: 'Route unavailable', noMatches: 'No matches', date: 'Service dates', attribution: 'Data sources', liveNote: 'GPS observations, not scheduled arrivals. Grey markers are older than 2 minutes or from an interrupted feed.', zoomNote: 'Zoom in for stop detail. Select a route to show its geometry.', loading: 'Loading…', positions: 'vehicles', old: 'Expired schedule' },
  pl: { bus: 'Autobusy', tram: 'Tramwaje', other: 'Inne / nieznane', stop: 'Przystanki', route: 'Trasa', layers: 'Warstwy mapy', all: 'Wszystkie linie', choose: 'Wybierz trasę', search: 'Szukaj pojazdu po linii lub numerze', stopSearch: 'Szukaj przystanku', details: 'Szczegóły', none: 'Wybierz pojazd, przystanek lub trasę', number: 'Pojazd', line: 'Linia', brigade: 'Brygada', observed: 'Czas GPS', retrieved: 'Pobrano', created: 'Wytworzono', terms: 'Warunki źródła', odbl: 'Geometria autobusów: ODbL', download: 'Pobierz geometrie autobusów', unavailable: 'Niedostępne', not_configured: 'Nieskonfigurowane', stale: 'Nieaktualne', empty: 'Brak obserwacji', available: 'Dostępne', map: 'Interaktywna mapa Warszawy', center: 'Wycentruj Warszawę', static: 'Sieć rozkładowa', noStatic: 'Przystanki i geometria tras nie są połączone.', noGeometry: 'Brak geometrii tras w tym źródle.', nearest: 'Najbliższy przystanek (w linii prostej)', routeError: 'Trasa niedostępna', noMatches: 'Brak wyników', date: 'Daty obowiązywania', attribution: 'Źródła danych', liveNote: 'Obserwacje GPS, nie rozkładowe przyjazdy. Szare znaczniki są starsze niż 2 minuty lub pochodzą z przerwanego źródła.', zoomNote: 'Przybliż mapę, by zobaczyć szczegóły przystanków. Wybierz trasę, aby wyświetlić geometrię.', loading: 'Wczytywanie…', positions: 'pojazdów', old: 'Rozkład poza datą obowiązywania' },
}
const noFeed: Feed = { status: 'not_configured', retrievedAt: null, vehicles: [] }
const options = 'w-full rounded-md border border-border bg-card p-2 text-sm focus-visible:outline-2 focus-visible:outline-ring'
export default function TransportMap({ language, theme, city = 'warsaw' }: { language: Language; theme: Theme; city?: CityId }) {
  const t = labels[language], c = copy[language]
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(timer) }, [])
  const [bus, setBus] = useState(true), [tram, setTram] = useState(true), [showStops, setShowStops] = useState(true), [other, setOther] = useState(true), [showDelays, setShowDelays] = useState(false)
  const [query, setQuery] = useState(''), [stopQuery, setStopQuery] = useState(''), [routeId, setRouteId] = useState('')
  const [selected, setSelected] = useState<{ kind: 'vehicle' | 'stop'; id: string }>()
  const live = useQuery({ queryKey: ['live', city], queryFn: ({ signal }) => getLive(signal, city), refetchInterval: city === 'warsaw' ? 120_000 : 60_000, refetchOnWindowFocus: false, retry: false })
  const network = useQuery({ queryKey: ['network', city], queryFn: ({ signal }) => getNetwork(signal, city), staleTime: 300_000, retry: false })
  const route = useQuery({ queryKey: ['route', city, routeId], queryFn: ({ signal }) => getRoute(routeId, signal, city), enabled: !!routeId, staleTime: 300_000, retry: false })
  const busData = live.data?.bus ?? noFeed, tramData = live.data?.tram ?? noFeed, otherData = live.data?.other ?? noFeed
  const allVehicles = useMemo(() => [busData, tramData, otherData].flatMap(feed => feed.retrievedAt && now - Date.parse(feed.retrievedAt) > 15 * 60_000 ? [] : feed.vehicles), [busData, tramData, otherData, now])
  const data = network.data?.data
  const activeRoute = data?.routes.find(r => r.id === routeId)
  const vehicles = useMemo(() => allVehicles.filter(v => (v.mode === 'bus' ? bus : v.mode === 'tram' ? tram : other) && (!activeRoute || (v.routeId ? v.routeId === activeRoute.id : v.mode === activeRoute.mode && v.line.trim().toLowerCase() === activeRoute.line.trim().toLowerCase())) && (!query || (v.line + ' ' + v.number).toLowerCase().includes(query.trim().toLowerCase()))), [allVehicles, bus, tram, other, query, activeRoute])
  const stale = useMemo(() => new Set(allVehicles.filter(v => live.isError || v.stale || (v.mode === 'bus' ? busData.status : v.mode === 'tram' ? tramData.status : otherData.status) === 'stale' || now - Date.parse(v.observedAt) > 120_000).map(v => v.id)), [allVehicles, live.isError, busData, tramData, otherData, now])
  const routeIds = useMemo(() => new Set(route.data?.stopIds ?? []), [route.data])
  const stops = useMemo(() => showStops ? (data?.stops ?? []).filter(s => !routeId || routeIds.has(s.id)) : [], [data, showStops, routeId, routeIds])
  const matchingStops = useMemo(() => stops.filter(s => (s.name + ' ' + s.id).toLowerCase().includes(stopQuery.toLowerCase())), [stops, stopQuery])
  const chosenVehicle = selected?.kind === 'vehicle' ? vehicles.find(v => v.id === selected.id) : undefined
  const chosenStop = selected?.kind === 'stop' ? matchingStops.find(s => s.id === selected.id) : undefined
  const nearest = useMemo(() => {
    if (!chosenVehicle || !data?.stops.length) return undefined
    let best: { name: string; meters: number } | undefined
    for (const stop of data.stops) {
      const meters = distance(chosenVehicle.position, stop.position, { units: 'meters' })
      if (!best || meters < best.meters) best = { name: stop.name, meters }
    }
    return best
  }, [chosenVehicle, data])
  const format = (time: string | null) => time ? new Date(time).toLocaleString(language === 'pl' ? 'pl-PL' : 'en-GB', { timeZone: 'Europe/Warsaw' }) : '—'
  const currentDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date(now))
  const pl = language === 'pl'
  const routeOptions = data?.routes ?? []
  const [routeSearch, setRouteSearch] = useState('')
  const visibleRoutes = routeOptions.filter(r => r.id === routeId || (r.line + ' ' + r.name).toLowerCase().includes(routeSearch.trim().toLowerCase()))
  const effectiveSelection = chosenVehicle || chosenStop ? selected : undefined
  return <section className="live-workbench">
    <div className="feed-strip">
      {([['bus', busData], ['tram', tramData], ...(otherData.vehicles.length ? [['other', otherData] as const] : [])] as const).map(([mode, feed]) => <div key={mode} className="feed-item">
        <p className="feed-title"><span className="status-dot" style={{ background: mode === 'bus' ? '#176ca1' : mode === 'tram' ? '#b54d20' : '#76549a' }} aria-hidden="true" />{t[mode]} <span>· {live.isPending ? t.loading : live.isError ? feed.vehicles.length ? t.stale : t.unavailable : t[feed.status]}</span></p>
        <p className="feed-number">{feed.retrievedAt && now - Date.parse(feed.retrievedAt) <= 15 * 60_000 ? feed.vehicles.length : '—'} <small>{t.positions}</small></p>
        <p className="text-[11px] text-muted-foreground">{t.retrieved}: {format(feed.retrievedAt)}</p>
      </div>)}
      <div className="feed-item"><p className="feed-title">{t.static} · {network.isPending ? t.loading : network.isError ? t.unavailable : data ? network.data?.status === 'stale' || (data.validFrom && data.validUntil && (currentDate < data.validFrom || currentDate > data.validUntil)) ? t.old : t.available : t.noStatic}</p><p className="feed-number">{data ? data.stops.length.toLocaleString(pl ? 'pl-PL' : 'en-GB') : '—'} <small>{t.stop}</small></p>{data && <p className="text-[11px] text-muted-foreground">{data.routes.length} {pl ? 'linii' : 'routes'} · {data.validUntil ?? '—'}</p>}</div>
    </div>
    <div className="map-grid">
      <div className="map-stage">
        <div className="map-toolbar">
          <fieldset>
            <legend className="sr-only">{t.layers}</legend>
            <label><input type="checkbox" checked={bus} onChange={e => setBus(e.target.checked)} /><span className="size-2.5 rounded-full bg-[#176ca1]" aria-hidden="true" />{t.bus}</label>
            <label><input type="checkbox" checked={tram} onChange={e => setTram(e.target.checked)} /><span className="size-2.5 rounded-full bg-[#b54d20]" aria-hidden="true" />{t.tram}</label>
            {otherData.vehicles.length > 0 && <label><input type="checkbox" checked={other} onChange={e => setOther(e.target.checked)} />{t.other}</label>}
            <label><input type="checkbox" checked={showStops} onChange={e => setShowStops(e.target.checked)} /><span className="size-2.5 rounded-full bg-[#344b76]" aria-hidden="true" />{t.stop}</label>
            {city !== 'warsaw' && <label><input type="checkbox" checked={showDelays} onChange={e => setShowDelays(e.target.checked)} />{pl ? 'Kolory opóźnień' : 'Delay colors'}</label>}
          </fieldset>
          <Button variant="ghost" className="h-8 px-2" aria-disabled={live.isFetching || network.isFetching} aria-busy={live.isFetching || network.isFetching} onClick={() => { if (!live.isFetching && !network.isFetching) { void live.refetch(); void network.refetch() } }} aria-label={pl ? 'Odśwież dane mapy' : 'Refresh map data'}><RefreshCw size={15} aria-hidden="true" />{pl ? 'Odśwież' : 'Refresh'}</Button>
        </div>
        {(!live.isPending && (!live.data || (busData.status === 'not_configured' && tramData.status === 'not_configured'))) && <p className="map-tip">{c.unavailable}</p>}
        {!live.isPending && (live.isError || ['unavailable','not_configured','empty'].includes(busData.status) && ['unavailable','not_configured','empty'].includes(tramData.status) && ['unavailable','not_configured','empty'].includes(otherData.status)) && <p className="map-tip" role="note">{pl ? 'Brak aktualnych pozycji GPS. Nadal możesz przeglądać sieć rozkładową.' : 'No current GPS positions. The scheduled network can still be explored.'}</p>}
        {network.isError && <p className="map-tip">{t.noStatic} <Button variant="outline" onClick={() => void network.refetch()} aria-label={pl ? 'Ponów pobieranie sieci' : 'Retry static network'}>{c.retry}</Button></p>}
        <MapCanvas showDelays={showDelays} city={city} vehicles={vehicles} stops={matchingStops} route={route.data} stale={stale} label={city === 'warsaw' ? t.map : (pl ? 'Interaktywna mapa: ' : 'Interactive map of ') + cities[city].name} dark={theme === 'dark'} selected={effectiveSelection} onSelect={setSelected} center={city === 'warsaw' ? t.center : (pl ? 'Wycentruj ' : 'Center ') + cities[city].name} language={language} />
        {(live.data?.cancelledTrips ?? 0) > 0 && <p className="map-tip">{pl ? 'Odwołane kursy w dostępnych źródłach' : 'Cancelled trips in available feeds'}: {live.data?.cancelledTrips}</p>}
        {(live.data?.sourceIssues?.length ?? 0) > 0 && <p className="map-tip" role="note">{pl ? 'Część źródeł niedostępna' : 'Some sources unavailable'}: {live.data?.sourceIssues?.join(', ')}</p>}
        {!!live.data?.alerts?.length && <details className="map-tip"><summary>{pl ? 'Komunikaty' : 'Service alerts'} ({live.data.alerts.length})</summary><ul>{live.data.alerts.map(a => <li key={a}>{a}</li>)}</ul></details>}
        {showDelays && <p className="map-tip">{pl ? 'Czerwony: ponad 3 min opóźnienia; zielony: do 3 min; pozostałe: brak prognozy lub nieaktualny GPS.' : 'Red: over 3 min late; green: up to 3 min; other colors: missing estimate or stale GPS.'}</p>}
        <p className="map-tip">{t.liveNote} {t.zoomNote}</p>
      </div>
      <aside className="map-inspector">
        <h2 className="inspector-title">{pl ? 'Filtry i wyszukiwanie' : 'Explore network'}</h2>
        <label className="inspector-field"><span className="flex items-center gap-1"><Search size={13} aria-hidden="true" />{pl ? 'Szukaj trasy' : 'Find route'}</span><input className={options} value={routeSearch} onChange={e => setRouteSearch(e.target.value)} placeholder={pl ? 'np. 175' : 'e.g. 175'} /></label>
        <label className="inspector-field">{t.route}<select aria-label={t.route} className={options} value={routeId} onChange={e => { setRouteId(e.target.value); setSelected(undefined) }} disabled={!data?.routes.length}><option value="">{t.choose}</option>{visibleRoutes.map(r => <option key={r.id} value={r.id}>{r.line} · {r.name}</option>)}</select></label>
        {routeId && <Button variant="ghost" className="mb-2 h-8 px-2" onClick={() => { setRouteId(''); setRouteSearch(''); setSelected(undefined) }}><X size={14} />{pl ? 'Wyczyść trasę' : 'Clear route'}</Button>}{routeId && route.isPending && <p className="map-tip">{t.loading}</p>}{route.isError && <p>{t.routeError} <Button variant="outline" onClick={() => void route.refetch()}>{c.retry}</Button></p>}
        <label className="inspector-field">{t.search}<input className={options} value={query} onChange={e => setQuery(e.target.value)} /></label>
        <FeatureList key={query + bus + tram + routeId} items={vehicles.map(v => ({ id: v.id, label: v.line + ' · ' + v.number + ' · ' + t[v.mode] + (stale.has(v.id) ? ' · ' + t.stale : '') }))} label={t.number} language={language} value={selected?.kind === 'vehicle' ? selected.id : ''} onSelect={id => setSelected({ kind: 'vehicle', id })} />
        <label className="inspector-field">{t.stopSearch}<input className={options} value={stopQuery} onChange={e => setStopQuery(e.target.value)} disabled={!data} /></label>
        <FeatureList key={stopQuery + routeId + showStops} items={matchingStops.map(s => ({ id: s.id, label: s.name + ' · ' + s.id }))} label={t.stop} language={language} value={selected?.kind === 'stop' ? selected.id : ''} onSelect={id => setSelected({ kind: 'stop', id })} />
        <div className="inspection-panel" aria-live="polite">
          <h2 className="font-semibold">{t.details}</h2>
          {chosenVehicle ? <dl className="mt-2 space-y-1"><dt>{t.line}</dt><dd className="font-bold">{chosenVehicle.line}</dd><dt>{t.number}</dt><dd>{chosenVehicle.number}</dd>{stale.has(chosenVehicle.id) && <dd>{t.stale}</dd>}<dt>{language === "pl" ? "Współrzędne" : "Coordinates"}</dt><dd>{chosenVehicle.position.join(", ")}</dd>{city === 'warsaw' && <><dt>{t.brigade}</dt><dd>{chosenVehicle.brigade}</dd></>}{city !== 'warsaw' && <><dt>{pl ? 'Opóźnienie (prognoza źródła)' : 'Delay (source estimate)'}</dt><dd>{chosenVehicle.delaySeconds === undefined || stale.has(chosenVehicle.id) ? '—' : (chosenVehicle.delaySeconds / 60).toFixed(1) + ' min'}</dd>{chosenVehicle.nextAt && !stale.has(chosenVehicle.id) && <><dt>{pl ? 'Prognoza kolejnego zdarzenia' : 'Predicted next event'}</dt><dd>{format(chosenVehicle.nextAt)}</dd></>}</>}<dt>{t.observed}</dt><dd>{format(chosenVehicle.observedAt)}</dd><dt>{t.retrieved}</dt><dd>{format((chosenVehicle.mode === 'bus' ? busData : chosenVehicle.mode === 'tram' ? tramData : otherData).retrievedAt)}</dd>{nearest && <><dt>{t.nearest}</dt><dd>{nearest.name} · {Math.round(nearest.meters)} m</dd></>}</dl> : chosenStop ? <><p>{chosenStop.name} · {chosenStop.id}</p><p>{chosenStop.position.join(", ")}</p></> : route.data ? <p>{route.data.line} · {route.data.name} · {route.data.stopIds.length} {t.stop}</p> : <p className="mt-1 text-muted-foreground">{t.none}</p>}
        </div>
      </aside>
    </div>
    <p className="map-caption">{t.attribution}: <a className="underline" href={cities[city].source}>{cities[city].attribution}</a> · <a className="underline" href={cities[city].terms}>{t.terms}</a> · {t.retrieved}: {format(busData.retrievedAt)} / {format(tramData.retrievedAt)}{data && <> · <a className="underline" href={data.source}>{data.attribution.join(' · ')}</a> · {t.created}: {format(data.sourceCreatedAt ?? null)} · {t.retrieved}: {format(data.retrievedAt)}{data.sourceTerms && <> · <a className="underline" href={data.sourceTerms}>{t.terms}</a></>}{data.geometryLicense && <> · <a className="underline" href={data.geometryLicense}>{t.odbl}</a></>}{data.busGeometryDownload && <> · <a className="underline" href={data.busGeometryDownload} download>{t.download}</a></>}</>}</p>
  </section>
}
