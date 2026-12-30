import { useEffect, useId, useRef, useState } from 'react'
import OLMap from 'ol/Map'
import View from 'ol/View'
import TileLayer from 'ol/layer/Tile'
import VectorLayer from 'ol/layer/Vector'
import VectorSource from 'ol/source/Vector'
import OSM from 'ol/source/OSM'
import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import LineString from 'ol/geom/LineString'
import Polygon, { circular } from 'ol/geom/Polygon'
import { fromLonLat } from 'ol/proj'
import { Circle, Fill, Stroke, Style, Text } from 'ol/style'
import { defaults as controls } from 'ol/control/defaults'
import type { RouteDetail, Stop, Vehicle } from './contract'
import 'ol/ol.css'
import { cities, type CityId } from './cities'
import type { Language } from '../lib/preferences'
import { coverageCells, coverageColor, type CoverageMode } from '../product/coverage'

const pointStyle = (color: string, radius: number) => new Style({
  image: new Circle({ radius, fill: new Fill({ color }), stroke: new Stroke({ color: '#fff', width: 1.5 }) }),
})
const styles = { bus: pointStyle('#176ca1', 5), tram: pointStyle('#b54d20', 6), other: pointStyle('#76549a', 5), stop: pointStyle('#344b76', 3), stale: pointStyle('#777777', 5) }
const heatStyles = new Map<string, Style>()
const bufferStyle = new Style({ fill: new Fill({ color: 'rgba(0,125,110,0.13)' }), stroke: new Stroke({ color: 'rgba(0,125,110,0.45)', width: 1 }) })
function densityStyle(count: number) {
  const color = coverageColor(count)
  let style = heatStyles.get(color)
  if (!style) { style = new Style({ fill: new Fill({ color }) }); heatStyles.set(color, style) }
  return style
}
const distantStop = pointStyle('rgba(52,75,118,0.65)', 1.6)
const routeStyle = [new Style({ stroke: new Stroke({ color: '#ffffff', width: 7 }) }), new Style({ stroke: new Stroke({ color: '#3765b3', width: 4 }) })]
const selectedStyle = new Style({ image: new Circle({ radius: 11, fill: new Fill({ color: 'rgba(255,255,255,0.2)' }), stroke: new Stroke({ color: '#172c48', width: 3 }) }), zIndex: 100 })
const lineStyles = new Map<string, Style>()
const delayedStyle = pointStyle('#c12f49', 6)
const onTimeStyle = pointStyle('#00826c', 5)
function vehicleStyle(v: Vehicle, isStale: boolean, resolution: number, delays: boolean) {
  const basic = isStale ? styles.stale : delays && v.delaySeconds !== undefined ? v.delaySeconds > 180 ? delayedStyle : onTimeStyle : styles[v.mode]
  if (resolution > 12) return basic
  const key = v.mode + ':' + v.line + ':' + isStale + ':' + (delays ? v.delaySeconds === undefined ? 'unknown' : v.delaySeconds > 180 ? 'late' : 'on-time' : 'mode')
  let style = lineStyles.get(key)
  if (!style) {
    if (lineStyles.size > 2000) lineStyles.clear()
    style = new Style({ image: basic.getImage()!, text: new Text({ text: v.line, offsetY: -12, font: 'bold 11px sans-serif', fill: new Fill({ color: '#172c48' }), stroke: new Stroke({ color: '#fff', width: 3 }) }) })
    lineStyles.set(key, style)
  }
  return style
}
type Selection = { kind: 'vehicle' | 'stop'; id: string }
interface Props {
  vehicles: Vehicle[]; stops: Stop[]; route?: RouteDetail; stale: Set<string>
  showDelays?: boolean; city?: CityId; language: Language; coverageRadius?: number; coverageMode?: CoverageMode; coverageOpacity?: number; label: string; dark: boolean; selected?: Selection; onSelect: (selection: Selection) => void; center: string
}
export default function MapCanvas({ vehicles, stops, route, stale, label, dark, selected, onSelect, center, coverageRadius, coverageMode = 'buffers', coverageOpacity = 55, language, city = 'warsaw', showDelays = false }: Props) {
  const element = useRef<HTMLDivElement>(null)
  const mapRef = useRef<OLMap | null>(null)
  const [tileError, setTileError] = useState(false)
  const [vehicleSource] = useState(() => new VectorSource())
  const [stopSource] = useState(() => new VectorSource())
  const [routeSource] = useState(() => new VectorSource())
  const [coverageSource] = useState(() => new VectorSource())
  const [coverageLayer] = useState(() => new VectorLayer({ source: coverageSource, className: 'ol-layer transit-coverage-layer', style: f => typeof f.get('count') === 'number' ? densityStyle(f.get('count')) : bufferStyle }))
  useEffect(() => { coverageLayer.setOpacity(coverageMode === 'heatmap' ? coverageOpacity / 100 : 1) }, [coverageLayer, coverageMode, coverageOpacity])
  const coverageCache = useRef<{ stops: Stop[]; city: CityId; features: Map<string, Feature<Polygon>[]> } | null>(null)
  const instructions = useId()
  const selectRef = useRef(onSelect)
  const delayRef = useRef(showDelays)
  const coverageModeRef = useRef(coverageMode)
  useEffect(() => { coverageModeRef.current = coverageMode; stopSource.changed() }, [coverageMode, stopSource])
  useEffect(() => { delayRef.current = showDelays; vehicleSource.changed() }, [showDelays, vehicleSource])
  useEffect(() => { selectRef.current = onSelect }, [onSelect])
  useEffect(() => {
    if (!element.current || typeof ResizeObserver === 'undefined') return
    const tiles = new OSM({ maxZoom: 19 })
    tiles.on('tileloaderror', () => setTileError(true))
    tiles.on('tileloadend', () => setTileError(false))
    const map = new OLMap({
      target: element.current,
      controls: controls({ attributionOptions: { collapsible: false }, rotate: false }),
      layers: [
        new TileLayer({ source: tiles, className: 'ol-layer transit-basemap' }),
        coverageLayer,
        new VectorLayer({ source: routeSource, style: routeStyle }),
        new VectorLayer({ source: stopSource, style: (f, resolution) => f.get('selected') ? [styles.stop, selectedStyle] : coverageModeRef.current === 'heatmap' && resolution > 8 ? undefined : resolution > 45 ? distantStop : styles.stop }),
        new VectorLayer({ source: vehicleSource, style: (f, resolution) => { const v = f.get('vehicle') as Vehicle; const style = vehicleStyle(v, f.get('stale'), resolution, delayRef.current); return f.get('selected') ? [style, selectedStyle] : style } }),
      ],
      view: new View({ center: fromLonLat(cities[city].center), zoom: cities[city].zoom, minZoom: 8, maxZoom: 19 }),
    })
    mapRef.current = map
    map.on('singleclick', event => {
      map.forEachFeatureAtPixel(event.pixel, feature => {
        const kind = feature.get('kind') as Selection['kind'] | undefined
        const id = feature.getId()
        if (kind && typeof id === 'string') { selectRef.current({ kind, id }); return true }
      }, { hitTolerance: 6 })
    })
    map.on('pointermove', event => { const target = map.getTargetElement(); if (!event.dragging && target) target.style.cursor = map.hasFeatureAtPixel(event.pixel, { hitTolerance: 4, layerFilter: layer => layer === map.getLayers().item(3) || layer === map.getLayers().item(4) }) ? 'pointer' : '' })
    return () => { map.setTarget(undefined); map.dispose(); mapRef.current = null }
  }, [vehicleSource, stopSource, routeSource, coverageLayer, city])
  useEffect(() => {
    const source = vehicleSource
    const ids = new Set(vehicles.map(v => v.id))
    for (const feature of source.getFeatures()) {
      if (!ids.has(String(feature.getId()))) source.removeFeature(feature)
    }
    const additions: Feature<Point>[] = []
    for (const v of vehicles) {
      const isStale = stale.has(v.id)
      const existing = source.getFeatureById(v.id)
      if (existing && !Array.isArray(existing)) {
        const point = existing.getGeometry()
        const position = fromLonLat(v.position)
        if (point instanceof Point && point.getCoordinates().some((coord, i) => coord !== position[i])) point.setCoordinates(position)
        if (existing.get('vehicle') !== v) existing.set('vehicle', v)
        if (existing.get('stale') !== isStale) existing.set('stale', isStale)
        existing.set('selected', selected?.kind === 'vehicle' && selected.id === v.id)
        continue
      }
      const feature = new Feature({ geometry: new Point(fromLonLat(v.position)), kind: 'vehicle', vehicle: v, stale: isStale, selected: selected?.kind === 'vehicle' && selected.id === v.id })
      feature.setId(v.id)
      additions.push(feature)
    }
    source.addFeatures(additions)
  }, [vehicles, stale, vehicleSource, selected])
  useEffect(() => {
    const source = stopSource
    source.clear(true)
    source.addFeatures(stops.map(s => { const f = new Feature({ geometry: new Point(fromLonLat(s.position)), kind: 'stop' }); f.setId(s.id); return f }))
  }, [stops, stopSource])
  useEffect(() => {
    const source = coverageSource
    source.clear(true)
    if (!coverageRadius) { coverageCache.current = null; return }
    if (coverageCache.current?.stops !== stops || coverageCache.current?.city !== city) coverageCache.current = { stops, city, features: new Map() }
    const cache = coverageCache.current.features
    const key = coverageMode + '-' + coverageRadius
    let features = cache.get(key)
    if (!features) {
      features = coverageMode === 'heatmap'
        ? coverageCells(stops, coverageRadius, cities[city].center).map(cell => new Feature({ geometry: new Polygon([cell.ring.map(p => fromLonLat(p))]), count: cell.count }))
        : stops.map(s => new Feature(circular(s.position, coverageRadius, 32).transform("EPSG:4326", "EPSG:3857")))
      if (cache.size >= 4) cache.clear()
      cache.set(key, features)
    }
    source.addFeatures(features)
  }, [stops, coverageRadius, coverageMode, coverageSource, city])
  useEffect(() => {
    const source = routeSource
    source.clear(true)
    if (!route) return
    source.addFeatures(route.shapes.filter(shape => shape.length > 1).map(shape => new Feature(new LineString(shape.map(p => fromLonLat(p))))))
    const extent = source.getExtent()
    if (extent && source.getFeatures().length) mapRef.current?.getView().fit(extent, { padding: [40, 40, 40, 40], maxZoom: 15 })
  }, [route, routeSource])
  useEffect(() => {
    for (const feature of stopSource.getFeatures()) { const active = selected?.kind === 'stop' && selected.id === feature.getId(); if (feature.get('selected') !== active) feature.set('selected', active) }
    if (!selected) return
    const feature = (selected.kind === 'vehicle' ? vehicleSource : stopSource).getFeatureById(selected.id)
    const geometry = feature?.getGeometry()
    if (geometry instanceof Point) mapRef.current?.getView().animate({ center: geometry.getCoordinates(), zoom: 15, duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 300 })
  }, [selected, vehicleSource, stopSource])
  return <div>
    <p id={instructions} className="sr-only">{language === 'pl' ? 'Po ustawieniu fokusu na mapie użyj strzałek, + i −. Tab przechodzi do następnej kontrolki. Obiekty można wybrać także z listy poza mapą.' : 'Focus the map to pan with arrow keys and zoom with + or −. Tab moves to the next control. Select features from the list outside the map instead.'}</p>
    <div className="map-frame">
    <div ref={element} tabIndex={0} role="region" aria-label={label} data-coverage-mode={coverageRadius ? coverageMode : undefined} aria-describedby={instructions} className={'map-canvas ' + (dark ? 'dark-map' : '')} />
    {tileError && <p className="absolute bottom-8 left-2 right-2 bg-card border border-border p-2 text-xs" role="note">{language === 'pl' ? 'Nie udało się wczytać podkładu mapy. Dane transportowe mogą być nadal widoczne.' : 'Basemap tiles unavailable. Transport features may still be visible.'}</p>}
    <button className="map-reset" onClick={() => mapRef.current?.getView().animate({ center: fromLonLat(cities[city].center), zoom: cities[city].zoom, duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 250 })}>{center}</button>
    </div>
  </div>
}

