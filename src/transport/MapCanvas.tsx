import { useEffect, useRef } from 'react'
import Map from 'ol/Map'
import View from 'ol/View'
import TileLayer from 'ol/layer/Tile'
import VectorLayer from 'ol/layer/Vector'
import VectorSource from 'ol/source/Vector'
import OSM from 'ol/source/OSM'
import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import LineString from 'ol/geom/LineString'
import { circular } from 'ol/geom/Polygon'
import { fromLonLat } from 'ol/proj'
import { Circle, Fill, Stroke, Style } from 'ol/style'
import { defaults as controls } from 'ol/control/defaults'
import type { RouteDetail, Stop, Vehicle } from './contract'
import 'ol/ol.css'

const pointStyle = (color: string, radius: number) => new Style({
  image: new Circle({ radius, fill: new Fill({ color }), stroke: new Stroke({ color: '#fff', width: 1.5 }) }),
})
const styles = { bus: pointStyle('#087c71', 5), tram: pointStyle('#a33c13', 6), stop: pointStyle('#344b76', 3), stale: pointStyle('#777777', 5) }
const routeStyle = new Style({ stroke: new Stroke({ color: '#7953d9', width: 4 }) })
type Selection = { kind: 'vehicle' | 'stop'; id: string }
interface Props {
  vehicles: Vehicle[]; stops: Stop[]; route?: RouteDetail; stale: Set<string>
  coverageRadius?: number; label: string; dark: boolean; selected?: Selection; onSelect: (selection: Selection) => void; center: string
}
export default function MapCanvas({ vehicles, stops, route, stale, label, dark, selected, onSelect, center, coverageRadius }: Props) {
  const element = useRef<HTMLDivElement>(null)
  const mapRef = useRef<Map | null>(null)
  const vehicleSource = useRef(new VectorSource())
  const stopSource = useRef(new VectorSource())
  const routeSource = useRef(new VectorSource())
  const coverageSource = useRef(new VectorSource())
  const selectRef = useRef(onSelect)
  useEffect(() => { selectRef.current = onSelect }, [onSelect])
  useEffect(() => {
    if (!element.current || typeof ResizeObserver === 'undefined') return
    const map = new Map({
      target: element.current,
      controls: controls({ attributionOptions: { collapsible: false }, rotate: false }),
      layers: [
        new TileLayer({ source: new OSM({ maxZoom: 19 }) }),
        new VectorLayer({ source: coverageSource.current, style: new Style({ fill: new Fill({ color: 'rgba(0,125,110,0.13)' }), stroke: new Stroke({ color: 'rgba(0,125,110,0.45)', width: 1 }) }) }),
        new VectorLayer({ source: routeSource.current, style: routeStyle }),
        new VectorLayer({ source: stopSource.current, style: styles.stop, minZoom: 12 }),
        new VectorLayer({ source: vehicleSource.current, style: f => f.get('style') }),
      ],
      view: new View({ center: fromLonLat([21.0122, 52.2297]), zoom: 11, minZoom: 8, maxZoom: 19 }),
    })
    mapRef.current = map
    map.on('singleclick', event => {
      map.forEachFeatureAtPixel(event.pixel, feature => {
        const kind = feature.get('kind') as Selection['kind'] | undefined
        const id = feature.getId()
        if (kind && typeof id === 'string') { selectRef.current({ kind, id }); return true }
      }, { hitTolerance: 6 })
    })
    return () => { map.setTarget(undefined); map.dispose(); mapRef.current = null }
  }, [])
  useEffect(() => {
    const source = vehicleSource.current
    source.clear(true)
    source.addFeatures(vehicles.map(v => {
      const feature = new Feature({ geometry: new Point(fromLonLat(v.position)), kind: 'vehicle', style: stale.has(v.id) ? styles.stale : styles[v.mode] })
      feature.setId(v.id)
      return feature
    }))
  }, [vehicles, stale])
  useEffect(() => {
    const source = stopSource.current
    source.clear(true)
    source.addFeatures(stops.map(s => { const f = new Feature({ geometry: new Point(fromLonLat(s.position)), kind: 'stop' }); f.setId(s.id); return f }))
  }, [stops])
  useEffect(() => {
    const source = coverageSource.current
    source.clear(true)
    if (coverageRadius) source.addFeatures(stops.map(s => new Feature(circular(s.position, coverageRadius, 32).transform("EPSG:4326", "EPSG:3857"))))
  }, [stops, coverageRadius])
  useEffect(() => {
    const source = routeSource.current
    source.clear(true)
    if (!route) return
    source.addFeatures(route.shapes.filter(shape => shape.length > 1).map(shape => new Feature(new LineString(shape.map(p => fromLonLat(p))))))
    const extent = source.getExtent()
    if (extent && source.getFeatures().length) mapRef.current?.getView().fit(extent, { padding: [40, 40, 40, 40], maxZoom: 15 })
  }, [route])
  useEffect(() => {
    if (!selected) return
    const feature = (selected.kind === 'vehicle' ? vehicleSource : stopSource).current.getFeatureById(selected.id)
    const geometry = feature?.getGeometry()
    if (geometry instanceof Point) mapRef.current?.getView().animate({ center: geometry.getCoordinates(), zoom: 15, duration: 300 })
  }, [selected])
  return <div className="relative overflow-hidden rounded-lg border border-border">
    <div ref={element} tabIndex={0} role="region" aria-label={label} className={'h-[420px] bg-muted md:h-[580px] ' + (dark ? 'dark-map' : '')} />
    <button className="absolute right-3 top-3 rounded-md border border-border bg-card px-3 py-2 text-sm font-medium shadow focus-visible:outline-2 focus-visible:outline-ring" onClick={() => mapRef.current?.getView().animate({ center: fromLonLat([21.0122, 52.2297]), zoom: 11, duration: 250 })}>{center}</button>
  </div>
}
