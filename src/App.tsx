import { useEffect, useLayoutEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Activity, BusFront, ChartNoAxesCombined, CircleHelp, Database, ExternalLink, Layers3, Map, MapPin, Moon, Route, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { copy } from '@/lib/copy'
import { fetchHealth } from '@/lib/api'
import { readPreference, savePreference, type Language, type Theme } from '@/lib/preferences'
import TransportMap from '@/transport/TransportMap'
import { cn } from '@/lib/utils'

const sections = [{ key: 'map', icon: Map }, { key: 'routes', icon: Route }, { key: 'analytics', icon: ChartNoAxesCombined }, { key: 'coverage', icon: Layers3 }, { key: 'about', icon: CircleHelp }] as const
type Section = typeof sections[number]['key']
function currentSection(): Section {
  const hash = window.location.hash.slice(1)
  return sections.find(({ key }) => key === hash)?.key ?? 'map'
}
export default function App() {
  const [language, setLanguage] = useState<Language>(() => readPreference('ts-language', ['en', 'pl'], 'en'))
  const [theme, setTheme] = useState<Theme>(() => readPreference('ts-theme', ['light', 'dark'], window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))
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
  const Icon = sections.find(({ key }) => key === section)!.icon
  return (
    <div className="min-h-dvh bg-background text-foreground md:grid md:grid-cols-[244px_1fr]">
      <a href="#main-content" onClick={(event) => { event.preventDefault(); document.getElementById('main-content')?.focus() }} className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-background focus:p-4">{t.skip}</a>
      <aside className="border-b border-border bg-card px-4 py-4 md:min-h-dvh md:border-r md:border-b-0 md:px-5 md:py-7">
        <a href="#map" className="flex items-center gap-3 rounded-sm focus-visible:outline-2 focus-visible:outline-ring">
          <span className="grid size-10 place-items-center rounded-xl bg-primary text-primary-foreground"><BusFront size={22} aria-hidden="true" /></span>
          <span><span className="block text-lg font-bold tracking-tight">TransitScope</span><span className="block text-xs text-muted-foreground">{t.workspace}</span></span>
        </a>
        <nav aria-label={t.navigation} className="mt-5 flex flex-wrap gap-1 md:mt-12 md:flex-col">
          {sections.map(({ key, icon: NavIcon }) => (
            <a key={key} href={'#' + key} aria-current={section === key ? 'page' : undefined} className={cn('flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring', section === key ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
              <NavIcon size={18} aria-hidden="true" />{t[key]}
            </a>
          ))}
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-5 py-3 md:px-8">
          <span className="flex items-center gap-2 text-sm text-muted-foreground"><MapPin size={16} aria-hidden="true" />{t.workspace}</span>
          <div className="flex gap-2">
            <Button variant="outline" aria-label={(language === 'en' ? 'PL' : 'EN') + ' — ' + t.language} onClick={() => setLanguage(language === 'en' ? 'pl' : 'en')}>{language === 'en' ? 'PL' : 'EN'}</Button>
            <Button variant="outline" size="icon" aria-label={theme === 'light' ? t.theme : t.light} onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>{theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}</Button>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="mx-auto max-w-[1400px] px-5 py-8 outline-none md:px-8 md:py-10">
          <div className="mb-7">
            <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">{t[section + 'Title' as keyof typeof t]}</h1>
            <p className="mt-2 text-sm text-muted-foreground md:text-base">{t[section + 'Description' as keyof typeof t]}</p>
          </div>
          <div className="mb-5 grid gap-3 sm:grid-cols-2">
            <Card className="flex items-center gap-4 p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted"><Activity size={20} aria-hidden="true" /></span>
              <div className="min-w-0 flex-1"><h2 className="text-xs font-medium text-muted-foreground">{t.status}</h2><p role="status" className="mt-1 flex items-center gap-2 text-sm font-semibold"><span aria-hidden="true" className={cn('size-2 rounded-full', health.isSuccess && !health.isError ? 'bg-emerald-500' : 'bg-amber-500')} />{status}</p></div>
              {health.isError && <Button variant="outline" onClick={() => void health.refetch()}>{t.retry}</Button>}
            </Card>
            <Card className="flex items-center gap-4 p-4"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted"><Database size={20} aria-hidden="true" /></span><div><h2 className="text-xs font-medium text-muted-foreground">{t.dataStatus}</h2><p className="mt-1 text-sm font-semibold">{health.data?.dataStatus === 'configured' ? t.configured : t.pending}</p></div></Card>
          </div>
          {section === 'about' ? (
            <Card className="p-6 md:p-8"><h2 className="text-xl font-semibold">{t.sourceHeading}</h2><p className="mt-2 max-w-prose text-muted-foreground">{t.sourceBody}</p>
              <ul className="mt-5 grid gap-3">{[
                [t.sourceCity, 'https://api.um.warszawa.pl'],
                [language === 'pl' ? 'Nowy portal danych' : 'New open data portal', 'https://dane.um.warszawa.pl/pl'],
                [t.sourceZtm, 'https://www.ztm.waw.pl/pliki-do-pobrania/dane-rozkladowe/'],
                [t.contract, '/api/docs'],
                [t.project, 'https://github.com/fyrodems/transit-scope'],
              ].map(([label, url]) => <li key={url}><a className="inline-flex items-center gap-2 rounded-sm font-medium text-link underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring" href={url}>{label}<ExternalLink size={14} aria-hidden="true" /></a></li>)}</ul>
            </Card>
          ) : section === 'map' ? <TransportMap language={language} theme={theme} /> : (
            <Card className="grid min-h-[380px] place-items-center p-8 text-center md:min-h-[470px]">
              <div className="max-w-md"><div className="mx-auto mb-5 grid size-16 place-items-center rounded-2xl bg-accent text-accent-foreground"><Icon size={30} aria-hidden="true" /></div>
                <h2 className="text-xl font-semibold">{t.unavailable}</h2><p className="mt-3 text-sm leading-6 text-muted-foreground">{t.unavailableBody}</p>
                {section === 'coverage' && <p className="mt-3 text-sm text-muted-foreground">{t.coverageNote}</p>}
                {section === 'analytics' && <p className="mt-3 text-sm text-muted-foreground">{t.noHistory}</p>}
              </div>
            </Card>
          )}
        </main>
      </div>
    </div>
  )
}
