import type { District, LatLon } from './geo'
import type { Globe } from './globe'

export interface Mark {
  place: LatLon
  guess: LatLon
  label: string
}

export interface GroupGuess {
  guess: LatLon
  name: string
  color: string
}

export interface OverlayState {
  /** Everyone's pins in a room, around the place they looked for. */
  group?: { place: LatLon; district: District | null; guesses: GroupGuess[] } | null
  /** Finished rounds, shown as small dots. */
  past: Mark[]
  /** The round being revealed. */
  current: { mark: Mark; km: string; district: District | null } | null
  /** A pin that waits to be confirmed. */
  pending: LatLon | null
  pendingColor?: string
}

const NS = 'http://www.w3.org/2000/svg'

/** Draws pins, lines and the lit district over the globe, and follows the camera. */
export class Overlay {
  private state: OverlayState = { past: [], current: null, pending: null }
  private svg = document.createElementNS(NS, 'svg')

  constructor(
    private globe: Globe,
    private root: HTMLElement,
    private card: () => HTMLElement | null,
  ) {
    this.svg.setAttribute('class', 'marks')
    this.svg.setAttribute('aria-hidden', 'true')
    root.append(this.svg)
  }

  set(state: OverlayState) {
    this.state = state
    this.svg.replaceChildren()
    const { past, current, pending, group } = state
    if (current?.district || group?.district) {
      this.add('path', 'district')
    }
    for (const _ of past) {
      this.add('path', 'past-line')
      this.add('circle', 'past-guess', { r: 3.5 })
      this.add('circle', 'past-place', { r: 5 })
      this.add('text', 'past-label')
    }
    if (current) {
      this.add('path', 'line-back')
      this.add('path', 'line')
      this.add('circle', 'guess', { r: 6 })
      this.add('circle', 'ring', { r: 14 })
      this.add('circle', 'place', { r: 4 })
      this.add('text', 'km').textContent = current.km
    }
    if (group) {
      for (const { color, name } of group.guesses) {
        this.add('path', 'rival-line').style.stroke = color
        this.add('circle', 'rival', { r: 6.5 }).style.fill = color
        this.add('text', 'rival-name').textContent = name
      }
      this.add('circle', 'ring', { r: 14 })
      this.add('circle', 'place', { r: 4 })
    }
    if (pending) {
      const pin = this.add('path', 'pin', { d: 'M0 0C-3-9-11-14-11-22a11 11 0 1 1 22 0C11-14 3-9 0 0Z' })
      if (state.pendingColor) pin.style.fill = state.pendingColor
    }
    this.update()
  }

  destroy() {
    this.svg.remove()
  }

  update() {
    const { globe, svg, state } = this
    const pick = (name: string) => [...svg.querySelectorAll<SVGElement>(`.${name}`)]
    const place = (element: SVGElement | undefined, p: { x: number; y: number }) =>
      element?.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`)

    const labels = pick('past-label')
    const lines = pick('past-line')
    const guesses = pick('past-guess')
    const places = pick('past-place')
    state.past.forEach((mark, i) => {
      const a = globe.project(mark.guess)
      const b = globe.project(mark.place)
      lines[i].setAttribute('d', `M${a.x} ${a.y}L${b.x} ${b.y}`)
      place(guesses[i], a)
      place(places[i], b)
      place(labels[i], { x: b.x, y: b.y - 11 })
      labels[i].textContent = mark.label
    })

    if (state.pending) place(pick('pin')[0], globe.project(state.pending))

    const { current, group } = state
    const lit = current?.district ?? group?.district
    const district = pick('district')[0]
    if (district && lit) {
      const d = lit.rings
        .map((ring) => {
          const points = ring.map(([lon, lat]) => {
            const p = globe.project({ lat, lon })
            return `${p.x.toFixed(1)} ${p.y.toFixed(1)}`
          })
          return `M${points.join('L')}Z`
        })
        .join('')
      district.setAttribute('d', d)
    }
    if (group) {
      const target = globe.project(group.place)
      const rivalLines = pick('rival-line')
      const rivals = pick('rival')
      const names = pick('rival-name')
      group.guesses.forEach(({ guess }, i) => {
        const p = globe.project(guess)
        rivalLines[i].setAttribute('d', `M${p.x} ${p.y}L${target.x} ${target.y}`)
        place(rivals[i], p)
        // Names stand on the far side of the pin, away from the place.
        place(names[i], { x: p.x, y: p.y + (p.y > target.y ? 24 : -13) })
      })
      place(pick('ring')[0], target)
      place(pick('place')[0], target)
    }
    if (!current) return
    const a = globe.project(current.mark.guess)
    const b = globe.project(current.mark.place)
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const bend = Math.min(60, length * 0.14)
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - bend }
    const path = `M${a.x} ${a.y}Q${mid.x} ${mid.y} ${b.x} ${b.y}`
    pick('line')[0].setAttribute('d', path)
    pick('line-back')[0].setAttribute('d', path)
    place(pick('guess')[0], a)
    place(pick('ring')[0], b)
    place(pick('place')[0], b)
    const km = pick('km')[0]
    km.style.display = length > 70 ? '' : 'none'
    place(km, { x: mid.x, y: mid.y + bend / 2 - 10 })
    this.placeCard(a, b)
  }

  /** Puts the result beside the target, on the side away from the guess. */
  private placeCard(guess: { x: number; y: number }, target: { x: number; y: number }) {
    const card = this.card()
    if (!card) return
    const { clientWidth: w, clientHeight: h } = this.root
    const { offsetWidth: cw, offsetHeight: ch } = card
    const edge = 14
    let x: number
    let y: number
    if (w < 720) {
      // Phones: the card stays at the bottom, and the map leaves room for it.
      x = (w - cw) / 2
      y = h - ch - edge
    } else {
      x = guess.x <= target.x ? target.x + 44 : target.x - cw - 44
      y = target.y - ch / 2
    }
    const low = w >= 720 && h <= 520
    // Beside the prompt there is less room at the top. On a low screen the card stays on the other side.
    if (low) x = edge
    const top = low ? 52 : w >= 720 && x + cw > w - 560 ? 200 : 72
    x = Math.min(w - cw - edge, Math.max(edge, x))
    y = Math.min(h - ch - edge, Math.max(top, y))
    card.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
  }

  private add(tag: string, className: string, attributes: Record<string, string | number> = {}) {
    const element = document.createElementNS(NS, tag) as SVGElement
    element.setAttribute('class', className)
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value))
    this.svg.append(element)
    return element
  }
}
