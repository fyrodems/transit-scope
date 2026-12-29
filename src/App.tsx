import { useEffect, useLayoutEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BusFront, ChartNoAxesCombined, CircleHelp, ExternalLink, Layers3, Map, MapPin, Moon, Route, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { copy } from '@/lib/copy'
import { fetchHealth } from '@/lib/api'
import { readPreference, savePreference, type Language, type Theme } from '@/lib/preferences'
import TransportMap from '@/transport/TransportMap'
import { Analytics, Coverage, RouteExplorer } from '@/product/ProductViews'
import { cn } from '@/lib/utils'
import { cities, cityIds, DEFAULT_CITY, type CityId } from '@/transport/cities'

const sections = [{ key: 'map', icon: Map }, { key: 'routes', icon: Route }, { key: 'analytics', icon: ChartNoAxesCombined }, { key: 'coverage', icon: Layers3 }, { key: 'about', icon: CircleHelp }] as const
type Section = typeof sections[number]['key']
function currentSection(): Section {
  const hash = window.location.hash.slice(1)
  return sections.find(({ key }) => key === hash)?.key ?? 'map'
}
export default function App() {
  const [language, setLanguage] = useState<Language>(() => readPreference('ts-language', ['en', 'pl'], 'en'))
  const [theme, setTheme] = useState<Theme>(() => readPreference('ts-theme', ['light', 'dark'], window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))
  const [city, setCity] = useState<CityId>(() => readPreference('ts-city', cityIds, DEFAULT_CITY))
  useEffect(() => savePreference('ts-city', city), [city])
  const [section, setSection] = useState(currentSection)
  const t = copy[language]
  useEffect(() => { document.documentElement.lang = language; savePreference('ts-language', language) }, [language])
  useLayoutEffect(() => { document.documentElement.classList.toggle('dark', theme === 'dark'); savePreference('ts-theme', theme) }, [theme])
  useEffect(() => {
    const sync = () => setSection(currentSection())
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  const health = useQuery({ queryKey: ['health'], queryFn: ({ signal }) => fetchHealth(signal), retry: false, staleTime: 60_000, refetchOnWindowFocus: false })
  const status = health.isPending ? t.checking : health.isError ? t.offline : t.online
  return (
    <div className="app-shell">
      <a href="#main-content" onClick={(event) => { event.preventDefault(); document.getElementById('main-content')?.focus() }} className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-background focus:p-4">{t.skip}</a>
      <header className="app-header">
        <a href="#map" className="brand">
          <span className="brand-mark"><BusFront size={21} aria-hidden="true" /></span>
          <span>Transit<span className="brand-accent">Scope</span></span>
        </a>
        <nav aria-label={t.navigation} className="app-nav">
          {sections.map(({ key, icon: NavIcon }) => (
            <a key={key} href={'#' + key} aria-current={section === key ? 'page' : undefined} className={cn('nav-entry', section === key && 'nav-active')}>
              <NavIcon size={17} aria-hidden="true" />{t[key]}
            </a>
          ))}
        </nav>
        <div className="header-controls">
          <span className="city-label"><MapPin size={15} aria-hidden="true" /><select aria-label={language === 'pl' ? 'Miasto' : 'City'} value={city} onChange={e => setCity(e.target.value as CityId)} className="city-select">{cityIds.map(id => <option key={id} value={id}>{cities[id].name}</option>)}</select></span>
          <Button variant="ghost" aria-label={(language === 'en' ? 'PL' : 'EN') + ' — ' + t.language} onClick={() => setLanguage(language === 'en' ? 'pl' : 'en')}>{language === 'en' ? 'PL' : 'EN'}</Button>
          <Button variant="ghost" size="icon" aria-label={theme === 'light' ? t.theme : t.light} onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>{theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}</Button>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className={cn('workspace outline-none', section === 'map' && 'map-workspace')}>
          <div className="workspace-heading">
            <div>
              <h1>{t[section + 'Title' as keyof typeof t]}</h1>
              {section !== 'map' && <p className="mt-1 text-sm text-muted-foreground">{t[section + 'Description' as keyof typeof t]}</p>}
            </div>
            <div className="api-indicator">
              <span className={cn('status-dot', health.isSuccess && !health.isError ? 'status-good' : 'status-warn')} aria-hidden="true" />
              <span>{t.status}:</span> <span role="status">{status}</span>
              {health.isError && <Button variant="outline" onClick={() => void health.refetch()}>{t.retry}</Button>}
            </div>
          </div>
          {section === 'about' ? (
            <Card className="p-6 md:p-8"><h2 className="text-xl font-semibold">{t.sourceHeading}</h2><p className="mt-2 max-w-prose text-muted-foreground">{t.sourceBody}</p>
              <ul className="mt-5 grid gap-3">{[
                ...cityIds.map(id => [cities[id].name + ' · ' + cities[id].attribution, cities[id].source]),
                [language === 'pl' ? 'Warunki wykorzystania danych' : 'Data terms', cities[city].terms],
                [t.contract, '/api/docs'],
                [t.project, 'https://github.com/fyrodems/transit-scope'],
              ].map(([label, url]) => <li key={url}><a className="inline-flex items-center gap-2 rounded-sm font-medium text-link underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring" href={url}>{label}<ExternalLink size={14} aria-hidden="true" /></a></li>)}</ul>
            </Card>
          ) : section === 'map' ? <TransportMap key={city} city={city} language={language} theme={theme} /> : section === 'routes' ? <RouteExplorer key={city} city={city} language={language} theme={theme} /> : section === 'coverage' ? <Coverage key={city} city={city} language={language} theme={theme} /> : <Analytics key={city} city={city} language={language} />}
      </main>
    </div>
  )
}
