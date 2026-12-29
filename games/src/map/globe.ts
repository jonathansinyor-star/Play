import * as THREE from 'three'
import type { LatLon } from './geo'

const RAD = Math.PI / 180
const EARTH_KM = 6371
const FOV = 35
const MIN_ALT = 45
const MAX_ALT = 14_000
/** Area covered by the detailed satellite image. */
const PATCH = { west: 33.6, south: 28.9, east: 36.4, north: 33.8 }
/** Area of the picture of the countries around. */
const REGION = { west: 26, south: 22, east: 45, north: 41 }
const HOME = { west: 34.2, south: 29.45, east: 35.95, north: 33.42 }

export interface Padding {
  top: number
  right: number
  bottom: number
  left: number
}

export interface View extends LatLon {
  /** Camera height in km. */
  alt: number
}

export interface ScreenPoint {
  x: number
  y: number
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)

function toVector({ lat, lon }: LatLon, radius = 1): THREE.Vector3 {
  const c = Math.cos(lat * RAD) * radius
  return new THREE.Vector3(c * Math.sin(lon * RAD), Math.sin(lat * RAD) * radius, c * Math.cos(lon * RAD))
}

/** Piece of a sphere between two longitudes and latitudes, with a flat map stretched over it. */
function sphereGrid(b: typeof PATCH, columns: number, rows: number, radius: number) {
  const position: number[] = []
  const uv: number[] = []
  const index: number[] = []
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= columns; c++) {
      const u = c / columns
      const v = r / rows
      const p = toVector({ lat: b.south + (b.north - b.south) * v, lon: b.west + (b.east - b.west) * u }, radius)
      position.push(p.x, p.y, p.z)
      uv.push(u, v)
      if (r < rows && c < columns) {
        const i = r * (columns + 1) + c
        index.push(i, i + 1, i + columns + 1, i + 1, i + columns + 2, i + columns + 1)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  return geometry
}

export class Globe {
  onTap: (point: LatLon) => void = () => {}
  onMove: () => void = () => {}
  onFrame: () => void = () => {}

  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.001, 10)
  private view: View = { lat: 24, lon: 20, alt: MAX_ALT }
  private padding: Padding = { top: 0, right: 0, bottom: 0, left: 0 }
  private width = 1
  private height = 1
  private frame = 0
  /** Hidden until the Earth itself is there. */
  private glow!: THREE.Mesh
  private flight: { from: View; to: View; start: number; ms: number; done: () => void } | null = null
  private glide = { lat: 0, lon: 0 }
  private pointers = new Map<number, ScreenPoint>()
  private gesture = { moved: 0, multi: false, lastTime: 0, downAt: 0 }
  private cleanup = new AbortController()
  private observer: ResizeObserver

  constructor(private element: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.setClearColor(0x05070f)
    element.append(this.renderer.domElement)
    this.addSky()
    this.listen()
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(element)
    this.resize()
  }

  /** Loads the pictures of the Earth, the countries around Israel, and Israel. */
  async load(folder: string): Promise<void> {
    const loader = new THREE.TextureLoader()
    const [earth, region, israel] = await Promise.all(
      ['earth', 'region', 'israel'].map((name) => loader.loadAsync(`${folder}${name}.webp`)),
    )
    for (const texture of [earth, region, israel]) {
      texture.colorSpace = THREE.SRGBColorSpace
      texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
    }
    const world = { west: -180, south: -90, east: 180, north: 90 }
    this.scene.add(
      new THREE.Mesh(sphereGrid(world, 256, 128, 0.9994), new THREE.MeshBasicMaterial({ map: earth })),
    )
    for (const [i, [map, area]] of ([[region, REGION], [israel, PATCH]] as const).entries()) {
      const mesh = new THREE.Mesh(
        sphereGrid(area, 48, 48, 1),
        new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false }),
      )
      mesh.renderOrder = 1 + i
      this.scene.add(mesh)
    }
    this.glow.visible = true
    this.requestFrame()
  }

  dispose() {
    this.cleanup.abort()
    this.observer.disconnect()
    cancelAnimationFrame(this.frame)
    this.flight?.done()
    this.scene.traverse((node) => {
      if (node instanceof THREE.Mesh || node instanceof THREE.Points) {
        node.geometry.dispose()
        node.material.map?.dispose()
        node.material.dispose()
      }
    })
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  /** Space taken by the interface, so that the map is centred in what is left. */
  setPadding(padding: Padding) {
    this.padding = padding
    this.resize()
  }

  /** View that shows all of Israel in the free part of the screen. */
  home(): View {
    return this.viewOf(
      [
        { lat: HOME.south, lon: HOME.west },
        { lat: HOME.north, lon: HOME.east },
      ],
      1.04,
    )
  }

  /** View that holds all the points, with room around them. */
  viewOf(points: LatLon[], margin = 1.5, minAlt = 170): View {
    const lats = points.map((p) => p.lat)
    const lons = points.map((p) => p.lon)
    const lat = (Math.min(...lats) + Math.max(...lats)) / 2
    const lon = (Math.min(...lons) + Math.max(...lons)) / 2
    const tall = (Math.max(...lats) - Math.min(...lats)) * RAD * EARTH_KM
    const wide = (Math.max(...lons) - Math.min(...lons)) * RAD * EARTH_KM * Math.cos(lat * RAD)
    const { top, right, bottom, left } = this.padding
    const freeH = Math.max(120, this.height - top - bottom)
    const freeW = Math.max(120, this.width - left - right)
    const kmPerPixel = Math.max(tall / freeH, wide / freeW) * margin
    return { lat, lon, alt: Math.max(minAlt, (kmPerPixel * this.height) / (2 * Math.tan((FOV / 2) * RAD))) }
  }

  /** Moves the camera. Touching the map stops the flight where it is. */
  fly(to: View, ms = 1200): Promise<void> {
    this.flight?.done()
    this.glide = { lat: 0, lon: 0 }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) ms = 0
    if (ms === 0) {
      this.flight = null
      this.view = { ...to }
      this.requestFrame()
      return Promise.resolve()
    }
    return new Promise((resolve) => {
      this.flight = { from: { ...this.view }, to, start: performance.now(), ms, done: resolve }
      this.requestFrame()
    })
  }

  jump(to: View) {
    void this.fly(to, 0)
  }

  /** Keyboard control: steps are parts of the visible height. */
  nudge(right: number, up: number, zoom = 1) {
    this.stopFlight()
    const step = (this.view.alt / EARTH_KM / RAD) * 0.63
    this.view.lat += up * step
    this.view.lon += (right * step) / Math.cos(this.view.lat * RAD)
    this.view.alt *= zoom
    this.onMove()
    this.requestFrame()
  }

  get center(): LatLon {
    return { lat: this.view.lat, lon: this.view.lon }
  }

  get centerOnScreen(): ScreenPoint {
    const { top, right, bottom, left } = this.padding
    return { x: (this.width + left - right) / 2, y: (this.height + top - bottom) / 2 }
  }

  project(point: LatLon): ScreenPoint {
    const v = toVector(point).project(this.camera)
    return { x: ((v.x + 1) / 2) * this.width, y: ((1 - v.y) / 2) * this.height }
  }

  private unproject({ x, y }: ScreenPoint): LatLon | null {
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2((x / this.width) * 2 - 1, 1 - (y / this.height) * 2), this.camera)
    const hit = ray.ray.intersectSphere(new THREE.Sphere(new THREE.Vector3(), 1), new THREE.Vector3())
    if (!hit) return null
    return { lat: Math.asin(clamp(hit.y, -1, 1)) / RAD, lon: Math.atan2(hit.x, hit.z) / RAD }
  }

  private addSky() {
    this.glow = new THREE.Mesh(
      new THREE.SphereGeometry(1.06, 96, 64),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader:
          'varying vec3 n; varying vec3 e; void main(){ vec4 p = modelViewMatrix * vec4(position,1.); n = normalize(normalMatrix * normal); e = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
        fragmentShader:
          'varying vec3 n; varying vec3 e; void main(){ float a = pow(clamp(-dot(n,e)*2.2,0.,1.),2.2); gl_FragColor = vec4(.25,.55,.95,a*.55); }',
      }),
    )
    this.glow.visible = false
    const stars: number[] = []
    for (let i = 0; i < 700; i++) {
      // Even spread over a sphere, the same every time.
      const y = 1 - (2 * (i + 0.5)) / 700
      const a = i * 2.39996 + Math.sin(i * 12.9898) * 3
      const r = Math.sqrt(1 - y * y)
      stars.push(8 * r * Math.cos(a), 8 * y, 8 * r * Math.sin(a))
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3))
    this.scene.add(
      this.glow,
      new THREE.Points(
        geometry,
        new THREE.PointsMaterial({ color: 0xaebfdc, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.6 }),
      ),
    )
  }

  private resize() {
    this.width = Math.max(1, this.element.clientWidth)
    this.height = Math.max(1, this.element.clientHeight)
    this.renderer.setSize(this.width, this.height)
    this.draw()
  }

  private stopFlight() {
    const flight = this.flight
    this.flight = null
    this.glide = { lat: 0, lon: 0 }
    flight?.done()
  }

  private requestFrame() {
    if (!this.frame) this.frame = requestAnimationFrame((now) => this.tick(now))
  }

  private tick(now: number) {
    this.frame = 0
    let more = false
    if (this.flight) {
      const { from, to, start, ms, done } = this.flight
      const t = clamp((now - start) / ms, 0, 1)
      const e = ease(t)
      this.view = {
        lat: from.lat + (to.lat - from.lat) * e,
        lon: from.lon + (to.lon - from.lon) * e,
        alt: Math.exp(Math.log(from.alt) + (Math.log(to.alt) - Math.log(from.alt)) * e),
      }
      if (t === 1) {
        this.flight = null
        done()
      } else more = true
    } else if (!this.pointers.size && Math.hypot(this.glide.lat, this.glide.lon) * EARTH_KM * RAD > this.view.alt / 4000) {
      this.view.lat += this.glide.lat
      this.view.lon += this.glide.lon
      this.glide.lat *= 0.92
      this.glide.lon *= 0.92
      more = true
    }
    this.draw()
    if (more) this.requestFrame()
  }

  private draw() {
    const view = this.view
    if (!this.flight) {
      view.alt = clamp(view.alt, MIN_ALT, MAX_ALT)
      // Close up, stay around Israel. Far out, the whole globe can turn.
      const free = clamp((view.alt - 1500) / 5000, 0, 1)
      view.lat = clamp(view.lat, 29.2 - free * 100, 33.6 + free * 50)
      view.lat = clamp(view.lat, -80, 80)
      if (free < 1) view.lon = clamp(view.lon, 33.9 - free * 180, 36.1 + free * 180)
    }
    const { width, height, camera } = this
    const { top, right, bottom, left } = this.padding
    const altitude = view.alt / EARTH_KM
    camera.aspect = width / height
    camera.near = altitude * 0.4
    camera.far = altitude + 12
    camera.setViewOffset(width, height, (right - left) / 2, (bottom - top) / 2, width, height)
    camera.position.copy(toVector(view, 1 + altitude))
    camera.up.copy(toVector({ lat: view.lat + 90, lon: view.lon }))
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    this.renderer.render(this.scene, camera)
    this.onFrame()
  }

  private listen() {
    const canvas = this.renderer.domElement
    const signal = this.cleanup.signal
    const at = (e: PointerEvent | WheelEvent): ScreenPoint => {
      const box = canvas.getBoundingClientRect()
      return { x: e.clientX - box.left, y: e.clientY - box.top }
    }

    canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (e.button !== 0) return
        canvas.setPointerCapture(e.pointerId)
        this.stopFlight()
        this.pointers.set(e.pointerId, at(e))
        if (this.pointers.size === 1) this.gesture = { moved: 0, multi: false, lastTime: e.timeStamp, downAt: e.timeStamp }
        else this.gesture.multi = true
      },
      { signal },
    )

    canvas.addEventListener(
      'pointermove',
      (e) => {
        const previous = this.pointers.get(e.pointerId)
        if (!previous) return
        const point = at(e)
        this.gesture.moved += Math.hypot(point.x - previous.x, point.y - previous.y)
        const others = [...this.pointers].filter(([id]) => id !== e.pointerId).map(([, p]) => p)
        const other = others[0]
        // A finger is never perfectly still, so small moves do not drag the map yet.
        if (!other && this.gesture.moved < 6) return
        const mid = (p: ScreenPoint) => (other ? { x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 } : p)
        if (other) {
          const before = Math.hypot(previous.x - other.x, previous.y - other.y)
          const after = Math.hypot(point.x - other.x, point.y - other.y)
          this.zoomAt(mid(previous), before / Math.max(1, after))
        }
        this.drag(mid(previous), mid(point), e.timeStamp)
        this.pointers.set(e.pointerId, point)
        this.onMove()
      },
      { signal },
    )

    const release = (e: PointerEvent) => {
      if (!this.pointers.delete(e.pointerId)) return
      if (this.pointers.size) return
      const { moved, multi, lastTime, downAt } = this.gesture
      if (e.timeStamp - lastTime > 60) this.glide = { lat: 0, lon: 0 }
      if (e.type === 'pointerup' && !multi && moved < 6 && e.timeStamp - downAt < 700) {
        const point = this.unproject(at(e))
        if (point) this.onTap(point)
      } else this.requestFrame()
    }
    canvas.addEventListener('pointerup', release, { signal })
    canvas.addEventListener('pointercancel', release, { signal })

    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        this.stopFlight()
        const lines = e.deltaMode === 1 ? 16 : 1
        this.zoomAt(at(e), Math.exp(clamp(e.deltaY * lines, -120, 120) * 0.0022))
        this.onMove()
      },
      { signal, passive: false },
    )
  }

  private drag(from: ScreenPoint, to: ScreenPoint, time: number) {
    const a = this.unproject(from)
    const b = this.unproject(to)
    let lat: number
    let lon: number
    if (a && b) {
      lat = a.lat - b.lat
      lon = ((a.lon - b.lon + 540) % 360) - 180
    } else {
      const degrees = 180 / this.height
      lat = (to.y - from.y) * degrees
      lon = (from.x - to.x) * degrees
    }
    this.view.lat += lat
    this.view.lon += lon
    const frames = Math.max(1, (time - this.gesture.lastTime) / 16)
    this.glide = { lat: lat / frames, lon: lon / frames }
    this.gesture.lastTime = time
    this.draw()
  }

  /** Zooms while the place under the finger or mouse stays there. */
  private zoomAt(point: ScreenPoint, factor: number) {
    const before = this.unproject(point)
    this.view.alt *= factor
    this.draw()
    const after = this.unproject(point)
    if (before && after && this.view.alt < 5000) {
      this.view.lat += before.lat - after.lat
      this.view.lon += before.lon - after.lon
    }
    this.requestFrame()
  }
}
