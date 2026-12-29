import {
  AttributionControl,
  Map as MapLibre,
  Marker,
  addProtocol,
  setWorkerUrl,
  type GeoJSONSource,
  type GeoJSONSourceSpecification,
  type LayerSpecification,
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { PMTiles, Protocol, type RangeResponse, type Source } from 'pmtiles'
import type { LatLon } from '../map/geo'
import sea from './sea.json'

setWorkerUrl(workerUrl)

/** For hosts that refuse files of an unknown type: the map as a JSON list of base64 pieces (see README). */
const AS_TEXT = import.meta.env.VITE_MAP_AS_TEXT === 'yes'

async function readText(url: string) {
  const answer = await fetch(url)
  if (!answer.ok) throw new Error(`Map file: ${answer.status}`)
  const pieces: string[] = await answer.json()
  const parts = pieces.map((piece) => Uint8Array.from(atob(piece), (letter) => letter.charCodeAt(0)))
  return new Blob(parts).arrayBuffer()
}

/** Reads parts of the map file. Where a server only sends whole files, it is read once and kept. */
class MapFile implements Source {
  private whole: Promise<ArrayBuffer> | null = null
  constructor(private url: string) {}

  getKey = () => this.url

  async getBytes(offset: number, length: number, signal?: AbortSignal): Promise<RangeResponse> {
    if (AS_TEXT) this.whole ??= readText(this.url)
    if (!this.whole) {
      const answer = await fetch(this.url, { signal, headers: { range: `bytes=${offset}-${offset + length - 1}` } })
      if (!answer.ok) throw new Error(`Map file: ${answer.status}`)
      if (answer.status === 206) return { data: await answer.arrayBuffer() }
      this.whole ??= answer.arrayBuffer()
    }
    return { data: (await this.whole).slice(offset, offset + length) }
  }
}

const FILE = new URL(AS_TEXT ? './map/israel.json' : './map/israel.pmtiles', document.baseURI).href
const protocol = new Protocol()
protocol.add(new PMTiles(new MapFile(FILE)))
addProtocol('pmtiles', protocol.tile)

const FONT = ['Rubik Variable', 'sans-serif']
const line = (id: string, kinds: string[], color: string, widths: number[], extra = {}): LayerSpecification => ({
  id,
  type: 'line',
  source: 'israel',
  'source-layer': 'road',
  filter: ['in', ['get', 'kind'], ['literal', kinds]],
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: {
    'line-color': color,
    'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 7, widths[0], 11, widths[1], 16, widths[2]],
  },
  ...extra,
})
const town = (id: string, ranks: [number, number], size: number[], color: string): LayerSpecification => ({
  id,
  type: 'symbol',
  source: 'israel',
  'source-layer': 'town',
  filter: ['all', ['>=', ['get', 'rank'], ranks[0]], ['<=', ['get', 'rank'], ranks[1]]],
  layout: {
    'text-field': ['get', 'name'],
    'text-font': FONT,
    'text-size': ['interpolate', ['linear'], ['zoom'], 6, size[0], 13, size[1]],
    'text-max-width': 8,
    'text-padding': 4,
    // Large towns win the space.
    'symbol-sort-key': ['-', ['*', ['get', 'rank'], 1_000_000], ['get', 'people']],
  },
  paint: { 'text-color': color, 'text-halo-color': '#fbf8f1', 'text-halo-width': 1.6 },
})

const LAYERS: LayerSpecification[] = [
  { id: 'land', type: 'background', paint: { 'background-color': '#f5f0e4' } },
  {
    id: 'built',
    type: 'fill',
    source: 'israel',
    'source-layer': 'ground',
    filter: ['==', ['get', 'kind'], 'built'],
    paint: { 'fill-color': '#e9e0cf' },
  },
  {
    id: 'green',
    type: 'fill',
    source: 'israel',
    'source-layer': 'ground',
    filter: ['==', ['get', 'kind'], 'green'],
    paint: { 'fill-color': '#d5e3bd' },
  },
  { id: 'far-sea', type: 'fill', source: 'far-sea', paint: { 'fill-color': '#a9cfe0' } },
  { id: 'water', type: 'fill', source: 'israel', 'source-layer': 'water', paint: { 'fill-color': '#a9cfe0' } },
  {
    id: 'river',
    type: 'line',
    source: 'israel',
    'source-layer': 'river',
    paint: { 'line-color': '#a9cfe0', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.8, 14, 3] },
  },
  line('street', ['street'], '#ffffff', [0, 0.5, 9], { minzoom: 12 }),
  line('tertiary', ['tertiary', 'secondary'], '#ffffff', [0, 1.6, 13], { minzoom: 9 }),
  line('main-edge', ['motorway', 'trunk', 'primary'], '#c9a65a', [1, 3.8, 20]),
  line('main', ['motorway', 'trunk', 'primary'], '#fbdc93', [0.5, 2.4, 17]),
  {
    id: 'border',
    type: 'line',
    source: 'israel',
    'source-layer': 'border',
    paint: { 'line-color': '#8d8597', 'line-width': 1.2, 'line-dasharray': [4, 3] },
  },
  {
    id: 'street-name',
    type: 'symbol',
    source: 'israel',
    'source-layer': 'road',
    minzoom: 13.5,
    filter: ['has', 'name'],
    layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 12 },
    paint: { 'text-color': '#5b5648', 'text-halo-color': '#fff', 'text-halo-width': 1.4 },
  },
  {
    id: 'water-name',
    type: 'symbol',
    source: 'israel',
    'source-layer': 'water',
    filter: ['has', 'name'],
    minzoom: 8,
    layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 13, 'text-max-width': 7 },
    paint: { 'text-color': '#35687f', 'text-halo-color': '#d9ecf3', 'text-halo-width': 1.2 },
  },
  town('quarter', [6, 6], [11, 13], '#6d6757'),
  town('village', [2, 5], [11, 15], '#4a4538'),
  town('city', [0, 1], [13, 20], '#26221a'),
]

/** Edges of the country: west, south, east, north. */
const HOME: [number, number, number, number] = [34.2, 29.45, 35.95, 33.4]

export interface Pin extends LatLon {
  color: string
  label?: string
}

export interface Marks {
  /** The pin that can still move. */
  pin?: Pin | null
  /** Guesses joined to the places they looked for. */
  pairs?: { guess: Pin; answer: LatLon }[]
}

export interface Padding {
  top: number
  right: number
  bottom: number
  left: number
}

function pinElement({ color, label }: Pin): HTMLElement {
  const root = document.createElement('div')
  root.className = 'street-pin'
  root.innerHTML =
    '<svg width="26" height="36" viewBox="-13 -34 26 36" aria-hidden="true"><path d="M0 0C-3-9-11-14-11-22a11 11 0 1 1 22 0C11-14 3-9 0 0Z"/><circle cy="-22" r="4"/></svg>'
  root.querySelector('path')!.style.fill = color
  if (label) {
    const name = document.createElement('span')
    name.textContent = label
    root.append(name)
  }
  return root
}

function answerElement(): HTMLElement {
  const root = document.createElement('div')
  root.className = 'street-answer'
  return root
}

/** The street map: one pin while guessing, and guesses joined to answers afterwards. */
export class Streets {
  onTap: (at: LatLon) => void = () => {}
  private map: MapLibre
  private markers: Marker[] = []
  private ready: Promise<void>

  constructor(root: HTMLElement) {
    this.map = new MapLibre({
      container: root,
      style: {
        version: 8,
        sources: {
          israel: { type: 'vector', url: `pmtiles://${FILE}` },
          // The map file covers only the country, so the sea around it comes from Natural Earth.
          'far-sea': { type: 'geojson', data: sea as GeoJSONSourceSpecification['data'] },
          pairs: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
        },
        layers: [
          ...LAYERS,
          {
            id: 'pairs',
            type: 'line',
            source: 'pairs',
            layout: { 'line-cap': 'round' },
            paint: { 'line-color': '#1d2436', 'line-width': 2.5, 'line-dasharray': [1.5, 1.8] },
          },
        ],
      },
      bounds: HOME,
      fitBoundsOptions: { padding: 10 },
      maxBounds: [32.2, 28.2, 38, 34.6],
      minZoom: 5,
      maxZoom: 17,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: false,
    })
    this.map.addControl(new AttributionControl({ compact: true }), 'bottom-right')
    this.map.touchZoomRotate.disableRotation()
    this.map.keyboard.disableRotation()
    this.map.on('click', (e) => this.onTap({ lat: e.lngLat.lat, lon: e.lngLat.lng }))
    this.ready = new Promise((resolve) => this.map.once('load', () => resolve()))
  }

  get center(): LatLon {
    const { lat, lng } = this.map.getCenter()
    return { lat, lon: lng }
  }

  resize() {
    this.map.resize()
  }

  home(padding: Padding, smooth = true) {
    this.map.fitBounds(HOME, { padding, animate: smooth, duration: 700 })
  }

  async show({ pin, pairs = [] }: Marks) {
    this.markers.forEach((marker) => marker.remove())
    const put = (element: HTMLElement, at: LatLon, anchor: 'bottom' | 'center') =>
      new Marker({ element, anchor }).setLngLat([at.lon, at.lat]).addTo(this.map)
    this.markers = [
      ...pairs.map(({ answer }) => put(answerElement(), answer, 'center')),
      ...pairs.map(({ guess }) => put(pinElement(guess), guess, 'bottom')),
      ...(pin ? [put(pinElement(pin), pin, 'bottom')] : []),
    ]
    await this.ready
    this.map.getSource<GeoJSONSource>('pairs')?.setData({
      type: 'FeatureCollection',
      features: pairs.map(({ guess, answer }) => ({
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: [
            [guess.lon, guess.lat],
            [answer.lon, answer.lat],
          ],
        },
      })),
    })
  }

  frame(points: LatLon[], padding: Padding) {
    if (!points.length) return
    const lats = points.map((p) => p.lat)
    const lons = points.map((p) => p.lon)
    this.map.fitBounds([Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)], {
      padding,
      maxZoom: 14,
      duration: 900,
    })
  }

  zoom(step: number) {
    this.map.zoomTo(this.map.getZoom() + step)
  }

  dispose() {
    this.map.remove()
  }
}
