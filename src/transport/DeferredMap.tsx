import { lazy, Suspense, type ComponentProps } from 'react'
import type MapComponent from './MapCanvas'
const MapCanvas = lazy(() => import('./MapCanvas'))
export default function DeferredMap(props: ComponentProps<typeof MapComponent>) {
  return <Suspense fallback={<p className="h-[420px] rounded-lg bg-muted p-4" aria-live="polite">{props.language === 'pl' ? 'Wczytywanie mapy…' : 'Loading map…'}</p>}>
    <MapCanvas {...props} />
  </Suspense>
}
