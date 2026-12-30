import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Card } from '../components/ui/card'
import { Button } from '../components/ui/button'
import { readPreference, savePreference, type Language, type Theme } from '../lib/preferences'
import { copy } from '../lib/copy'
import { cities, cityIds, type CityId } from '../transport/cities'
import { getHistory, getLive, getNetwork, getRoute, getTimetable } from '../transport/client'
import MapCanvas from '../transport/DeferredMap'
import { FeatureList } from '../transport/FeatureList'
import type { Network, Stop, Vehicle } from '../transport/contract'
import { clock, dailyActivity, departuresFor, warsawDate } from './metrics'
import { coverageBands, coverageCellSize, type CoverageMode } from './coverage'

const input = 'mt-1 w-full min-h-10 rounded border border-border bg-card p-2 text-sm focus-visible:outline-2 focus-visible:outline-ring'
const modes = ['bus', 'tram', 'metro', 'rail', 'other'] as const
const labels = {
  en: { all: 'All modes', bus: 'Bus', tram: 'Tram', metro: 'Metro', rail: 'Rail', other: 'Other', search: 'Search lines', choose: 'Select route', mode: 'Mode', stop: 'Stop', direction: 'Direction', both: 'All directions', date: 'Service date (Warsaw)', noData: 'No data available', loading: 'Loading…', noDepartures: 'No scheduled departures for this selection.', scheduled: 'Scheduled departures', windows: 'Frequency-based service (approximate)', perHour: 'Scheduled departures per hour', headsign: 'Destination', time: 'Departure', headway: 'Headway', stopCount: 'Served stops', scheduleNote: 'GTFS service-day times can exceed 24:00. Scheduled times are not live predictions. Frequency windows without exact times are shown separately.', source: 'Source', stale: 'Selected date outside available timetable validity.', map: 'Route and stops', center: 'Center Warsaw', radius: 'Distance', coverageMap: 'Stop coverage map', coverageInfo: 'Geodesic buffers around served stop points; overlapping areas are not counted as separate covered areas. No city-area or population percentage is inferred.', days: 'Window', day: 'days', samples: 'Valid samples / expected', mean: 'Mean observed vehicles', peak: 'Peak observed vehicles', historyNote: 'UTC, one sample every 15 minutes. Missing or stale GPS is not zero. Counts are fresh observations, not fleet size, delays or punctuality.', gap: 'No valid observations', updated: 'Updated', selected: 'Selected stop', observed: 'Observed activity', noMatches: 'No matching routes' },
  pl: { all: 'Wszystkie środki', bus: 'Autobus', tram: 'Tramwaj', metro: 'Metro', rail: 'Kolej', other: 'Inne', search: 'Szukaj linii', choose: 'Wybierz trasę', mode: 'Środek transportu', stop: 'Przystanek', direction: 'Kierunek', both: 'Wszystkie kierunki', date: 'Dzień kursowania (Warszawa)', noData: 'Brak dostępnych danych', loading: 'Wczytywanie…', noDepartures: 'Brak rozkładowych odjazdów dla wybranych filtrów.', scheduled: 'Rozkładowe odjazdy', windows: 'Kursowanie wg częstotliwości (orientacyjne)', perHour: 'Rozkładowe odjazdy na godzinę', headsign: 'Kierunek docelowy', time: 'Odjazd', headway: 'Odstęp', stopCount: 'Obsługiwane przystanki', scheduleNote: 'Czas doby rozkładowej GTFS może przekraczać 24:00. Rozkład nie jest prognozą live. Okna kursowania bez dokładnej godziny pokazujemy osobno.', source: 'Źródło', stale: 'Wybrana data poza okresem obowiązywania rozkładu.', map: 'Trasa i przystanki', center: 'Wycentruj Warszawę', radius: 'Odległość', coverageMap: 'Mapa pokrycia przystanków', coverageInfo: 'Bufory geodezyjne wokół obsługiwanych przystanków; obszary nakładają się. Nie wyliczamy udziału powierzchni miasta ani populacji.', days: 'Okno', day: 'dni', samples: 'Poprawne próbki / oczekiwane', mean: 'Średnia obserwowanych pojazdów', peak: 'Maksimum obserwowanych pojazdów', historyNote: 'UTC, jedna próbka co 15 minut. Brak lub nieaktualny GPS to nie zero. Liczby oznaczają świeże obserwacje, nie wielkość floty, opóźnienia ani punktualność.', gap: 'Brak poprawnych obserwacji', updated: 'Aktualizacja', selected: 'Wybrany przystanek', observed: 'Obserwowana aktywność', noMatches: 'Brak pasujących tras' },
}
const noVehicles: Vehicle[] = []
const noStops: Stop[] = []
const noStale = new Set<string>()
function useNetwork(city: CityId) {
  return useQuery({ queryKey: ['network', city], queryFn: ({ signal }) => getNetwork(signal, city), staleTime: 300_000, retry: false })
}
function Source({ data, language }: { data: Network; language: Language }) {
  return <p className="mt-3 text-xs text-muted-foreground">{labels[language].source}: <a className="underline" href={data.source}>{data.attribution.join(' · ')}</a> · {data.validFrom ?? '—'} – {data.validUntil ?? '—'} · {data.sourceCreatedAt ?? data.retrievedAt}{data.sourceTerms && <> · <a className="underline" href={data.sourceTerms}>{language === 'pl' ? 'Warunki źródła' : 'Source terms'}</a></>}{data.busGeometryDownload && <> · <a className="underline" href={data.busGeometryDownload}>ODbL</a></>}</p>
}
export function RouteExplorer({ language, theme, city = 'warsaw' }: { language: Language; theme: Theme; city?: CityId }) {
  const t = labels[language], c = copy[language]
  const network = useNetwork(city), data = network.data?.data
  const [mode, setMode] = useState('all'), [search, setSearch] = useState(''), [routeId, setRoute] = useState('')
  const [stopId, setStop] = useState(''), [direction, setDirection] = useState('all'), [date, setDate] = useState(warsawDate)
  const routes = data?.routes.filter(r => (mode === 'all' || r.mode === mode) && (r.line + ' ' + r.name).toLowerCase().includes(search.toLowerCase())) ?? []
  const active = routes.some(r => r.id === routeId) ? routeId : ''
  const route = useQuery({ queryKey: ['route', city, active], queryFn: ({ signal }) => getRoute(active, signal, city), enabled: !!active, retry: false })
  const schedule = useQuery({ queryKey: ['timetable', city, active], queryFn: ({ signal }) => getTimetable(active, signal, city), enabled: !!active, retry: false })
  const stops = useMemo(() => { const ids = new Set(route.data?.stopIds); return data?.stops.filter(s => ids.has(s.id)) ?? noStops }, [data, route.data])
  const chosen = stops.find(s => s.id === stopId)?.id ?? stops[0]?.id ?? ''
  const selectedStop = useMemo(() => stopId ? { kind: 'stop' as const, id: stopId } : undefined, [stopId])
  const valid = !!data?.validFrom && !!data.validUntil && date >= data.validFrom && date <= data.validUntil
  const patterns = schedule.data?.patterns ?? []
  const directions = [...new Set(patterns.map(p => p.direction))]
  const result = valid ? departuresFor(patterns, date, chosen, direction) : { times: [], windows: [] }
  const hours = new Map<number, number>()
  for (const d of result.times) { const hour = Math.floor(d.time / 3600); hours.set(hour, (hours.get(hour) ?? 0) + 1) }
  return <Card className="p-4 space-y-4 product-panel">
    <div className="grid gap-3 sm:grid-cols-3">
      <label>{t.mode}<select className={input} value={mode} onChange={e => setMode(e.target.value)}><option value="all">{t.all}</option>{modes.map(m => <option key={m} value={m}>{t[m]}</option>)}</select></label>
      <label>{t.search}<input className={input} value={search} onChange={e => setSearch(e.target.value)} /></label>
      <label>{t.choose}<select className={input} value={active} onChange={e => { setRoute(e.target.value); setStop(''); setDirection('all') }}><option value="">{t.choose}</option>{routes.map(r => <option key={r.id} value={r.id}>{r.line} · {r.name}</option>)}</select></label>
    </div>
    {!data && <p role="status">{network.isPending ? t.loading : t.noData} {!network.isPending && <Button variant="outline" onClick={() => void network.refetch()}>{c.retry}</Button>}</p>}
    {data && !routes.length && <p>{t.noMatches}</p>}
    {!active && data && routes.length > 0 && <div className="route-catalog"><h2 className="text-sm font-semibold">{language === 'pl' ? 'Wybierz linię z katalogu' : 'Choose a line from the catalogue'}</h2><div className="route-catalog-grid">{routes.map(r => <button key={r.id} className="route-catalog-item" onClick={() => { setRoute(r.id); setStop(''); setDirection('all') }}><span className={'line-number line-'+r.mode}>{r.line}</span><span className="min-w-0 text-left"><strong className="block text-sm">{t[r.mode]}</strong><span className="block text-xs text-muted-foreground truncate">{r.name}</span></span></button>)}</div></div>}
    {active && <><div className="route-map-panel"><MapCanvas city={city} vehicles={noVehicles} stops={stops} route={route.data} stale={noStale} label={t.map} dark={theme === 'dark'} onSelect={s => setStop(s.id)} center={city === 'warsaw' ? t.center : (language === 'pl' ? 'Wycentruj ' : 'Center ') + cities[city].name} language={language} selected={selectedStop} /></div>
      {route.isError || schedule.isError ? <p role="status">{t.noData} <Button variant="outline" onClick={() => { void route.refetch(); void schedule.refetch() }}>{c.retry}</Button></p> : null}
      <p className="text-sm">{t.stopCount}: {stops.length}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label>{t.stop}<select className={input} value={chosen} onChange={e => setStop(e.target.value)}>{stops.map(s => <option key={s.id} value={s.id}>{s.name} · {s.id}</option>)}</select></label>
        <label>{t.direction}<select className={input} value={direction} onChange={e => setDirection(e.target.value)}><option value="all">{t.both}</option>{directions.map(d => <option key={d} value={d}>{d === '' ? '—' : d}</option>)}</select></label>
        <label>{t.date}<input className={input} type="date" min={data?.validFrom ?? undefined} max={data?.validUntil ?? undefined} value={date} onChange={e => setDate(e.target.value)} /></label>
      </div>
      <p className="text-sm text-muted-foreground">{t.scheduleNote}</p>
      {schedule.isPending ? <p>{t.loading}</p> : !valid ? <p role="status">{t.stale}</p> : schedule.data && <>
        {!result.times.length && !result.windows.length && <p role="status">{t.noDepartures}</p>}
        {!!hours.size && <div><h2 className="font-semibold">{t.perHour}</h2><div className="frequency-chart">{[...hours].sort((a,b) => a[0]-b[0]).map(([h, count]) => <div key={h} className="frequency-column"><strong>{count}</strong><div className="frequency-track"><div style={{height: (count / Math.max(...hours.values()) * 100) + "%"}} /></div><span>{clock(h * 3600)}</span></div>)}</div></div>}
        {!!result.times.length && <div><h2 className="font-semibold">{t.scheduled} ({result.times.length})</h2><div className="max-h-80 overflow-auto"><table className="w-full text-left text-sm"><caption className="sr-only">{t.scheduled}</caption><thead><tr><th scope="col" className="p-2">{t.time}</th><th scope="col">{t.headsign}</th></tr></thead><tbody>{result.times.map((d, i) => <tr key={i} className="border-t border-border"><td className="p-2 tabular-nums">{clock(d.time)}</td><td>{d.headsign || '—'}</td></tr>)}</tbody></table></div></div>}
        {!!result.windows.length && <div><h2 className="font-semibold">{t.windows}</h2><ul className="mt-2 space-y-1 text-sm">{result.windows.map((w, i) => <li key={i}>{clock(w.start)}–{clock(w.end)} · {t.headway}: {Math.round(w.headway / 60 * 10) / 10} min · {w.headsign}</li>)}</ul></div>}
      </>}
    </>}
    {data && <Source data={data} language={language} />}
  </Card>
}
export function Coverage({ language, theme, city = 'warsaw' }: { language: Language; theme: Theme; city?: CityId }) {
  const t = labels[language], c = copy[language], network = useNetwork(city), data = network.data?.data
  const [view, setView] = useState<CoverageMode>(() => readPreference('ts-coverage-view', ['heatmap', 'buffers'], 'heatmap'))
  const [opacity, setOpacity] = useState(() => Number(readPreference('ts-coverage-opacity', Array.from({ length: 17 }, (_, i) => String(20 + i * 5)), '55')))
  function changeOpacity(next: number) { setOpacity(next); savePreference('ts-coverage-opacity', String(next)) }
  function changeView(next: CoverageMode) { setView(next); savePreference('ts-coverage-view', next) }
  const pl = language === 'pl'
  const viewLabel = pl ? 'Widok mapy' : 'Map view'
  const heatLabel = pl ? 'Heatmapa' : 'Heatmap'
  const bufferLabel = pl ? 'Bufory przystanków' : 'Stop buffers'
  const [radius, setRadius] = useState(400), [mode, setMode] = useState('all'), [selected, setSelected] = useState(''), [search, setSearch] = useState('')
  const selection = useMemo(() => selected ? { kind: 'stop' as const, id: selected } : undefined, [selected])
  const stops = useMemo(() => data?.stops.filter(s => mode === 'all' ? !!s.modes?.length : s.modes?.some(m => m === mode)) ?? noStops, [data, mode])
  return <Card className="p-4 space-y-3 product-panel">
    <div className="coverage-toolbar">
      <fieldset className="min-w-0">
        <legend className="text-sm font-medium">{viewLabel}</legend>
        <div className="coverage-switch" role="group" aria-label={viewLabel}>
          <button type="button" aria-pressed={view === 'heatmap'} onClick={() => changeView('heatmap')}>{heatLabel}</button>
          <button type="button" aria-pressed={view === 'buffers'} onClick={() => changeView('buffers')}>{bufferLabel}</button>
        </div>
      </fieldset><label>{t.radius}<select className={input} value={radius} onChange={e => setRadius(Number(e.target.value))}><option value={400}>400 m</option><option value={800}>800 m</option></select></label>
      <label>{t.mode}<select className={input} value={mode} onChange={e => { setMode(e.target.value); setSelected('') }}><option value="all">{t.all}</option>{modes.map(m => <option key={m} value={m}>{t[m]}</option>)}</select></label></div>
    {!data ? <p role="status">{network.isPending ? t.loading : t.noData} {!network.isPending && <Button variant="outline" onClick={() => void network.refetch()}>{c.retry}</Button>}</p> : <>
      <div className="coverage-summary"><p className="font-semibold">{t.stopCount}: {stops.length}</p>
      {view === 'heatmap' && <label className="coverage-opacity-control"><span>{pl ? 'Krycie heatmapy' : 'Heatmap opacity'}</span><input aria-label={pl ? 'Krycie heatmapy' : 'Heatmap opacity'} type="range" min={20} max={100} step={5} value={opacity} onChange={e => changeOpacity(Number(e.target.value))} /><output className="tabular-nums">{opacity}%</output></label>}
      </div>
      {!stops.length && <p>{t.noData}</p>}
      <div className="coverage-grid"><div className="route-map-panel"><MapCanvas city={city} vehicles={noVehicles} stops={stops} stale={noStale} coverageRadius={radius} coverageMode={view} coverageOpacity={opacity} selected={selection} label={t.coverageMap} dark={theme === 'dark'} onSelect={s => setSelected(s.id)} center={city === 'warsaw' ? t.center : (language === 'pl' ? 'Wycentruj ' : 'Center ') + cities[city].name} language={language} />
      {view === 'heatmap' ? <div className="coverage-legend" role="group" aria-label={pl ? 'Legenda heatmapy' : 'Heatmap legend'}>
        <strong className="text-sm">{pl ? 'Przystanki w promieniu' : 'Stops within radius'} {radius} m</strong>
        <div className="coverage-bands">{coverageBands.map(band => <div key={band.label}><div className="coverage-swatch" aria-hidden="true"><span className="coverage-swatch-preview" style={{ backgroundColor: band.color, opacity: opacity / 100 }} /><span className="coverage-swatch-solid" style={{ backgroundColor: band.color }} /></div><span>{band.label}</span></div>)}</div>
        <p className="text-xs text-muted-foreground">{pl ? 'Próbki: po lewej aktualne krycie na neutralnym tle, po prawej kolor bazowy. Odcień na mapie zależy od podkładu.' : 'Swatches: current opacity on a neutral background (left), base color (right). The basemap affects the blended color.'}</p>
        <p className="text-xs text-muted-foreground">{pl ? `Siatka ok. ${coverageCellSize} m. Liczba rekordów przystanków od środka komórki, bez zmiany skali kolorów po przybliżeniu. Brak koloru oznacza brak przystanków danego typu w zasięgu według dostępnych danych.` : `Approx. ${coverageCellSize} m grid. Counts of stop records within range of each cell center; colors stay fixed when zooming. Uncolored areas have no matching stops in range in the available data.`}</p>
      </div> : <div className="coverage-legend"><strong className="text-sm">{bufferLabel} · {radius} m</strong><p className="text-xs text-muted-foreground">{t.coverageInfo}</p></div>}
      </div><div className="coverage-inspector">
      <label>{language === 'pl' ? 'Szukaj przystanku' : 'Find stop'}<input className={input} value={search} onChange={e => setSearch(e.target.value)} /></label>
      <FeatureList key={mode + search} items={stops.filter(s => (s.name + ' ' + s.id).toLowerCase().includes(search.toLowerCase())).map(s => ({ id: s.id, label: s.name + ' · ' + s.id }))} label={t.stop} language={language} value={selected} onSelect={setSelected} />
      {selected && <p aria-live="polite">{t.selected}: {stops.find(s => s.id === selected)?.name} · {stops.find(s => s.id === selected)?.position.join(', ')} · {radius} m</p>}
      </div></div>{network.data?.status === 'stale' && <p role="status">{pl ? 'Sieć przystanków może być nieaktualna.' : 'The stop network may be out of date.'}</p>}
      <Source data={data} language={language} />
    </>}
    <p className="text-xs text-muted-foreground">{c.coverageNote}</p>
  </Card>
}
export function Analytics({ language, city = 'warsaw' }: { language: Language; city?: CityId }) {
  const t = labels[language], c = copy[language]
  const [mode, setMode] = useState<'bus' | 'tram' | 'other'>('bus'), [days, setDays] = useState(7)
  const history = useQuery({ queryKey: ['history', city], queryFn: ({ signal }) => getHistory(signal, city), retry: false, refetchInterval: 300_000, refetchOnWindowFocus: false, staleTime: 60_000 })
  const rows = history.data ? dailyActivity(history.data.slots, Date.parse(history.data.generatedAt), days, mode) : []
  const valid = rows.reduce((a, r) => a + r.samples, 0), expected = rows.reduce((a, r) => a + r.expected, 0)
  const max = Math.max(1, ...rows.map(r => r.peak ?? 0))
  return <Card className="p-4 space-y-4 product-panel">
    <CityComparison language={language} />
    <p className="text-sm text-muted-foreground">{t.historyNote}</p>
    <div className="grid gap-3 sm:grid-cols-2"><label>{t.mode}<select className={input} value={mode} onChange={e => setMode(e.target.value as 'bus' | 'tram' | 'other')}><option value="bus">{t.bus}</option><option value="tram">{t.tram}</option>{city !== 'warsaw' && <option value="other">{t.other}</option>}</select></label>
      <label>{t.days}<select className={input} value={days} onChange={e => setDays(Number(e.target.value))}>{[1, 7, 30].map(d => <option key={d} value={d}>{d} {t.day}</option>)}</select></label></div>
    {history.isPending ? <p>{t.loading}</p> : history.isError || history.data?.status !== 'available' ? <p role="status">{t.noData} <Button variant="outline" onClick={() => void history.refetch()}>{c.retry}</Button></p> : <>
      <div className="analytics-summary"><p className="text-sm">{t.samples}</p><p className="text-2xl font-bold">{valid} / {expected} · {expected ? Math.round(valid / expected * 1000) / 10 : 0}%</p></div>
      {!valid && <p role="status">{t.gap}. {c.noHistory}</p>}
      {valid > 0 && <div className="activity-chart" aria-hidden="true">{rows.slice().reverse().map(r => <div className="activity-column" key={r.date}><div className="activity-track">{r.samples ? <div className="activity-bar" style={{height: (r.total/r.samples/max*100)+'%'}} /> : <div className="activity-gap" />}</div><span>{r.date.slice(5)}</span></div>)}</div>}
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><caption className="sr-only">{t.observed}</caption><thead><tr><th scope="col" className="p-2">UTC</th><th scope="col" className="p-2">{t.samples}</th><th scope="col" className="p-2">{t.mean}</th><th scope="col" className="p-2">{t.peak}</th></tr></thead><tbody>{rows.map(r => <tr className="border-t border-border" key={r.date}><td className="p-2 whitespace-nowrap">{r.date}</td><td className="p-2">{r.samples}/{r.expected}</td><td className="p-2">{r.samples ? <><div className="h-2 rounded bg-muted" aria-hidden="true"><div className="h-2 rounded bg-primary" style={{ width: (r.total / r.samples / max * 100) + '%' }} /></div>{Math.round(r.total / r.samples)}</> : '—'}</td><td className="p-2">{r.peak ?? '—'}</td></tr>)}</tbody></table></div>
      <p className="text-xs text-muted-foreground">{t.updated}: {history.data?.generatedAt} · <a className="underline" href={cities[city].source}>{cities[city].attribution}</a></p>
    </>}
  </Card>
}

function CityComparison({ language }: { language: Language }) {
  const pl = language === 'pl'
  const comparison = useQuery({ queryKey: ['city-comparison'], queryFn: async ({signal}) => Promise.all(cityIds.map(async id => {
    try {
      const live = await getLive(signal, id), now = Date.now()
      const feeds = [live.bus, live.tram, live.other].filter(f => f !== undefined)
      const vehicles = feeds.filter(f => f.status === 'available').flatMap(f => f.vehicles).filter(v => !v.stale && now - Date.parse(v.observedAt) <= 120_000)
      const delays = vehicles.flatMap(v => v.delaySeconds === undefined ? [] : [v.delaySeconds])
      return {id, count: vehicles.length || null, delaySamples: delays.length, late: delays.length ? Math.round(delays.filter(d => d > 180).length / delays.length * 100) : null, partial: !!live.sourceIssues?.length || feeds.some(f=> f.status==='unavailable' || f.status==='stale')}
    } catch { return {id, count:null, delaySamples:0, late:null, partial:true} }
  })), enabled:false, retry:false, staleTime:120_000, refetchOnWindowFocus:false })
  return <div className="space-y-2 border-b border-border pb-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{pl ? 'Porównanie miast · teraz' : 'City comparison · now'}</h2><Button variant="outline" aria-disabled={comparison.isFetching} onClick={() => { if (!comparison.isFetching) void comparison.refetch() }}>{comparison.isFetching ? (pl ? 'Pobieranie…' : 'Loading…') : (pl ? 'Porównaj miasta' : 'Compare cities')}</Button></div>
    <p className="text-xs text-muted-foreground">{pl ? 'Liczba świeżych obserwacji i udział prognoz ponad 3 min. To nie jest punktualność całej sieci.' : 'Fresh observations and share of estimates over 3 min late, not whole-network punctuality.'}</p>
    {comparison.data && <div className="overflow-auto"><table className="w-full text-left text-sm"><thead><tr><th scope="col">{pl ? 'Miasto' : 'City'}</th><th scope="col">{pl ? 'GPS' : 'GPS'}</th><th scope="col">{pl ? 'Próbki opóźnień' : 'Delay samples'}</th><th scope="col">{pl ? '> 3 min' : '> 3 min'}</th></tr></thead><tbody>{comparison.data.map(row => <tr key={row.id} className="border-t border-border"><td className="p-2">{cities[row.id].name}{row.partial ? ' *' : ''}</td><td>{row.count ?? '—'}</td><td>{row.delaySamples || '—'}</td><td>{row.late === null ? '—' : row.late+'%'}</td></tr>)}</tbody></table><p className="text-xs text-muted-foreground">* {pl ? 'Źródło częściowe lub niedostępne' : 'Partial or unavailable source'}</p></div>}
  </div>
}

