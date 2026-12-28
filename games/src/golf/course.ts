import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DodecahedronGeometry,
  Euler,
  Float32BufferAttribute,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Quaternion,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three'
import { BEFORE, dice, PAST, WIDTH, type Hole } from './land'
import type { Shot } from './rules'

/** Rows of pixels in the picture. The page stretches it, which gives the game its look. */
const ROWS = 270
const UP = new Vector3(0, 1, 0)

const flat = (color: string) => new MeshLambertMaterial({ color, flatShading: true })
const ease = (t: number) => t * t * (3 - 2 * t)

export interface Other {
  color: string
  at: number
}

export type Course = ReturnType<typeof createCourse>

/** The course in 3D: one hole at a time, seen from behind the ball. */
export function createCourse(canvas: HTMLCanvasElement, still: boolean) {
  const renderer = new WebGLRenderer({ canvas, antialias: false })
  renderer.outputColorSpace = SRGBColorSpace
  const camera = new PerspectiveCamera(52, 1, 0.3, 1400)
  const scene = new Scene()
  const sky = new HemisphereLight('#ffffff', '#8a7a55', 2.1)
  const sun = new DirectionalLight('#fff1cf', 2.2)
  sun.position.set(-60, 90, 40)
  scene.add(sky, sun)

  let hole: Hole | null = null
  let land = new Group()
  const ball = new Mesh(new SphereGeometry(1, 8, 6), new MeshLambertMaterial({ color: '#ffffff', emissive: '#777777' }))
  const shadow = new Mesh(new CylinderGeometry(1, 1, 0.02, 10), new MeshBasicMaterial({ color: '#15240f', transparent: true, opacity: 0.45 }))
  const golfer = makeGolfer()
  const others = new Group()
  scene.add(land, ball, shadow, golfer.body, others)

  const burst = new Points(
    new BufferGeometry(),
    new PointsMaterial({ size: 1.1, transparent: true, depthWrite: false, blending: AdditiveBlending }),
  )
  burst.visible = false
  scene.add(burst)
  let sparks: Vector3[] = []

  /** Where the ball is, in yards from the tee, and how high. */
  let ballAt = 0
  let ballUp = 0
  const eye = new Vector3()
  const look = new Vector3()

  // One move at a time: the opening view of the hole, or a shot.
  let move: { start: number; length: number; frame: (t: number) => void; done: () => void } | null = null
  const run = (length: number, frame: (t: number) => void) =>
    new Promise<void>((done) => {
      move?.done()
      if (still || length === 0) {
        frame(1)
        done()
        return
      }
      move = { start: performance.now(), length, frame, done }
    })
  const finish = () => {
    if (!move) return
    const { frame, done } = move
    move = null
    frame(1)
    done()
  }

  const spot = (at: number, up = 0, side = 0) => new Vector3(hole!.bend(at) + side, up, -at)

  /** Behind the ball, facing the pin. */
  function behind(at: number, toEye: Vector3, toLook: Vector3) {
    const from = spot(at)
    const pin = spot(hole!.length)
    const way = pin.clone().sub(from).setY(0)
    const left = way.length()
    if (left < 0.5) way.set(0, 0, -1)
    way.normalize()
    // Narrow screens stand further back, to keep the golfer and the pin in view.
    const back = (left < 30 ? 7.5 : 9) * (camera.aspect < 0.8 ? 1.25 : 1)
    toEye.copy(from).addScaledVector(way, -back).setY(left < 30 ? 4.6 : 4.1)
    toLook.copy(from).addScaledVector(way, Math.min(40, Math.max(6, left * 0.5))).setY(camera.aspect < 0.8 ? 0.6 : 1.4)
  }

  function place() {
    const at = spot(ballAt, ballUp)
    const far = camera.position.distanceTo(at)
    const size = Math.max(0.17, far * 0.011)
    ball.scale.setScalar(size)
    ball.position.copy(at).setY(ballUp + size)
    shadow.scale.set(size * 1.2, 1, size * 1.2)
    shadow.position.copy(at).setY(0.05)
  }

  function stand() {
    behind(ballAt, eye, look)
    camera.position.copy(eye)
    const from = spot(ballAt)
    const way = look.clone().sub(from).setY(0).normalize()
    const right = new Vector3().crossVectors(way, UP)
    golfer.body.visible = true
    golfer.body.position.copy(from).addScaledVector(right, -1.45).addScaledVector(way, -0.1)
    golfer.body.rotation.y = Math.atan2(-way.x, -way.z)
    golfer.swing(0)
  }

  function spray(at: Vector3, colors: string[]) {
    const roll = Math.random
    sparks = Array.from({ length: 46 }, () => new Vector3((roll() - 0.5) * 16, 6 + roll() * 15, (roll() - 0.5) * 16))
    const color = new Color()
    burst.geometry.setAttribute('position', new Float32BufferAttribute(sparks.flatMap(() => [0, 0, 0]), 3))
    burst.geometry.setAttribute(
      'color',
      new Float32BufferAttribute(sparks.flatMap((_, i) => color.set(colors[i % colors.length]).toArray()), 3),
    )
    ;(burst.material as PointsMaterial).vertexColors = true
    ;(burst.material as PointsMaterial).needsUpdate = true
    burst.position.copy(at)
    burst.userData.start = performance.now()
    burst.visible = !still
  }

  function draw(now: number) {
    if (hole) {
      if (move) {
        const t = Math.min(1, (now - move.start) / move.length)
        if (t >= 1) finish()
        else move.frame(t)
      }
      if (burst.visible) {
        const t = (now - burst.userData.start) / 1000
        const position = burst.geometry.getAttribute('position')
        sparks.forEach((v, i) => position.setXYZ(i, v.x * t, Math.max(0, v.y * t - 13 * t * t), v.z * t))
        position.needsUpdate = true
        if (t > 1.4) burst.visible = false
      }
      const flag = land.getObjectByName('flag')
      if (flag && !still) flag.rotation.y = Math.sin(now / 420) * 0.22
      camera.lookAt(look)
      place()
      const pin = land.getObjectByName('pin')
      if (pin) {
        // Far away the pin grows, or it would be thinner than a pixel.
        const far = camera.position.distanceTo(pin.position)
        const wide = Math.max(1, far / 26)
        pin.scale.set(wide, Math.max(1, far / 80), wide)
      }
      others.children.forEach((o) => o.scale.setScalar(Math.max(0.2, camera.position.distanceTo(o.position) * 0.01)))
      renderer.render(scene, camera)
    }
    timer = requestAnimationFrame(draw)
  }
  let timer = requestAnimationFrame(draw)

  function clear() {
    land.traverse((o) => {
      if (!(o instanceof Mesh)) return
      o.geometry.dispose()
      for (const m of [o.material].flat()) {
        ;(m as MeshBasicMaterial).map?.dispose()
        m.dispose()
      }
    })
    scene.remove(land)
  }

  return {
    setHole(next: Hole, ground: HTMLCanvasElement, at: number) {
      finish()
      clear()
      hole = next
      land = buildLand(next, ground)
      scene.add(land)
      scene.background = skyTexture(next.region.sky)
      scene.fog = new Fog(next.region.sky[1], 260, 1150)
      ballAt = at
      ballUp = 0
      stand()
    },
    /** Flies over the hole, from the green back to the tee. */
    intro() {
      const h = hole!
      const start = spot(h.length + 30, 34, 46)
      const startLook = spot(h.length)
      const endEye = eye.clone()
      const endLook = look.clone()
      golfer.body.visible = false
      return run(4200, (t) => {
        const k = ease(Math.max(0, (t - 0.18) / 0.82))
        const over = Math.sin(k * Math.PI) * 26
        camera.position.lerpVectors(start, endEye, k)
        camera.position.y += over
        look.lerpVectors(startLook, endLook, k)
        golfer.body.visible = k > 0.9
        if (t === 1) stand()
      })
    },
    skip: finish,
    /** Plays a shot. For a penalty the ball comes back to where it was. */
    async fly(shot: Shot) {
      const h = hole!
      if (shot.outcome === 'clock') {
        await run(700, (t) => golfer.swing(Math.sin(t * Math.PI) * 0.35))
        return
      }
      const { from, to, outcome } = shot
      const distance = Math.abs(to - from)
      const putt = Math.abs(h.length - from) <= 25
      const top = putt ? 0 : Math.min(58, 3 + distance * 0.2)
      const startEye = camera.position.clone()
      const startLook = look.clone()
      const endEye = new Vector3()
      const endLook = new Vector3()
      const target = Math.min(to, h.length + 90)
      behind(Math.min(target, h.length + 20), endEye, endLook)
      if (outcome === 'water') endLook.copy(spot(target))
      endEye.y += putt ? 0 : 3
      await run(420, (t) => golfer.swing(t < 0.62 ? -ease(t / 0.62) : -1 + ((t - 0.62) / 0.38) * 1.2))
      await run(putt ? 900 : 1100 + distance * 4.5, (t) => {
        golfer.swing(0.2 + Math.min(1, t * 6) * 0.8)
        // The ball lands a little short and rolls to its place.
        const air = putt ? 0 : 0.8
        const landing = 0.94
        const along = putt ? 1 - (1 - t) ** 2 : t < air ? (t / air) * landing : landing + (1 - (1 - (t - air) / (1 - air)) ** 2) * (1 - landing)
        ballAt = from + (target - from) * along
        const inAir = air ? Math.min(1, t / air) : 1
        ballUp = 4 * top * inAir * (1 - inAir)
        const bounce = air && t > air ? (t - air) / (1 - air) : 0
        if (bounce && outcome !== 'water') ballUp = Math.abs(Math.sin(bounce * Math.PI * 2)) * (1 - bounce) * 1.6
        const k = ease(Math.min(1, Math.max(0, (t - 0.12) / 0.8)))
        camera.position.lerpVectors(startEye, endEye, k)
        camera.position.y += Math.sin(k * Math.PI) * top * 0.45
        const follow = Math.sin(Math.min(1, t * 1.1) * Math.PI)
        look.lerpVectors(startLook, endLook, k).lerp(spot(ballAt, ballUp), follow * 0.75)
        if (t > 0.3) golfer.body.visible = false
      })
      ballUp = 0
      if (outcome === 'water') {
        spray(spot(target, 0.3), ['#dff4ff', '#8fd3f0', '#ffffff'])
        ball.visible = shadow.visible = false
      } else if (outcome === 'holed') {
        spray(spot(h.length, 0.4), ['#ffe27a', '#ff7a7a', '#7be0ff', '#a4f07b'])
        ball.visible = shadow.visible = false
      }
      await run(outcome === 'holed' ? 700 : 500, () => {})
      ball.visible = shadow.visible = true
    },
    /** Sets the ball down and stands behind it. */
    aim(at: number) {
      const oldEye = camera.position.clone()
      const oldLook = look.clone()
      ballAt = at
      ballUp = 0
      stand()
      const newEye = camera.position.clone()
      const newLook = look.clone()
      if (oldEye.distanceTo(newEye) < 0.5) return Promise.resolve()
      return run(450, (t) => {
        camera.position.lerpVectors(oldEye, newEye, ease(t))
        look.lerpVectors(oldLook, newLook, ease(t))
      })
    },
    setOthers(list: Other[]) {
      others.children.forEach((o) => ((o as Mesh).geometry.dispose(), ((o as Mesh).material as MeshBasicMaterial).dispose()))
      others.clear()
      list.forEach(({ color, at }, i) => {
        const dot = new Mesh(new SphereGeometry(1, 8, 6), new MeshBasicMaterial({ color }))
        dot.position.copy(spot(at, 0.25, 1.2 + i * 0.9))
        others.add(dot)
      })
    },
    /** Where the pin's top is on the screen, as parts of its width and height. */
    pinOnScreen(): { x: number; y: number } | null {
      const pin = land.getObjectByName('pin')
      if (!pin) return null
      const p = pin.position.clone().setY(3.6 * pin.scale.y)
      const deep = p.clone().applyMatrix4(camera.matrixWorldInverse).z
      p.project(camera)
      return deep < 0 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1 ? { x: (p.x + 1) / 2, y: (1 - p.y) / 2 } : null
    },
    resize(width: number, height: number) {
      const rows = Math.min(ROWS, Math.round(height))
      renderer.setSize(Math.max(1, Math.round((rows * width) / Math.max(1, height))), Math.max(1, rows), false)
      camera.aspect = width / Math.max(1, height)
      camera.fov = camera.aspect < 0.8 ? 62 : 52
      camera.updateProjectionMatrix()
      if (hole && !move) stand()
    },
    dispose() {
      cancelAnimationFrame(timer)
      move = null
      clear()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

function skyTexture([top, bottom]: [string, string]) {
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const [a, b, mixed] = [new Color(top), new Color(bottom), new Color()]
  // A few flat bands instead of a smooth blend.
  for (let y = 0; y < 64; y++) {
    ctx.fillStyle = `#${mixed.lerpColors(a, b, Math.min(1, Math.floor(y / 4) / 9)).getHexString()}`
    ctx.fillRect(0, y, 1, 1)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.magFilter = texture.minFilter = NearestFilter
  return texture
}

function buildLand(hole: Hole, picture: HTMLCanvasElement): Group {
  const { region, length, bend } = hole
  const group = new Group()
  const depth = BEFORE + length + PAST

  const texture = new CanvasTexture(picture)
  texture.colorSpace = SRGBColorSpace
  texture.magFilter = NearestFilter
  texture.generateMipmaps = true
  const ground = new Mesh(new PlaneGeometry(WIDTH, depth), new MeshBasicMaterial({ map: texture }))
  ground.rotation.x = -Math.PI / 2
  ground.position.set(0, 0, BEFORE - depth / 2)
  group.add(ground)

  // The land goes on to the horizon under the drawn part, with water past the hole and on the open side.
  const base = new Mesh(new PlaneGeometry(2600, 2600), new MeshBasicMaterial({ color: region.rough[0] }))
  base.rotation.x = -Math.PI / 2
  base.position.y = -0.12
  group.add(base)
  const lake = new Mesh(new PlaneGeometry(region.sea ? 1500 : 420, 260), new MeshBasicMaterial({ color: region.water }))
  lake.rotation.x = -Math.PI / 2
  lake.position.set(region.sea * 600, -0.06, -(length + PAST + 40))
  group.add(lake)
  if (region.sea) {
    const sea = new Mesh(new PlaneGeometry(1300, 2600), new MeshBasicMaterial({ color: region.water }))
    sea.rotation.x = -Math.PI / 2
    sea.position.set(region.sea * (650 + 84), -0.05, -300)
    group.add(sea)
  }

  const roll = dice(`${hole.round}/${hole.hole}/plants`)
  region.hills.forEach(({ color, height, flat: top }, row) => {
    const material = flat(color)
    const away = length + 330 + row * 190
    for (let i = 0; i < 15; i++) {
      const size = height * (0.6 + roll() * 0.6)
      const wide = size * (1.7 + roll())
      const hill = new Mesh(new CylinderGeometry(wide * (0.05 + top * 0.8), wide, size, 7, 1), material)
      hill.position.set((i - 7) * 95 + roll() * 50, size / 2 - 2, -away - roll() * 70)
      hill.rotation.y = roll() * 6
      group.add(hill)
    }
  })

  // Every kind of plant is drawn once and copied to all its places.
  for (const [kind, count] of region.plants) {
    const places: Matrix4[] = []
    for (let tries = 0; tries < count * 6 && places.length < count; tries++) {
      const at = -20 + roll() * (length + 75)
      const side = roll() < 0.5 ? -1 : 1
      const x = bend(at) + side * (31 + roll() ** 1.6 * 105)
      if (at > length + 36 || (region.sea && x * region.sea > 60)) continue
      if (hole.bunkers.some((b) => Math.hypot(b.x - x, b.at - at) < b.r + 4)) continue
      const size = 0.75 + roll() * 0.7
      places.push(
        new Matrix4().compose(
          new Vector3(x, 0, -at),
          new Quaternion().setFromEuler(new Euler(0, roll() * 6.3, 0)),
          new Vector3(size, size * (0.85 + roll() * 0.3), size),
        ),
      )
    }
    for (const { geometry, color } of PARTS[kind]()) {
      const mesh = new InstancedMesh(geometry, flat(color), places.length)
      places.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
      mesh.frustumCulled = false
      group.add(mesh)
    }
  }

  const pin = new Group()
  pin.name = 'pin'
  const pole = new Mesh(new CylinderGeometry(0.06, 0.06, 3.4, 5), new MeshBasicMaterial({ color: '#fffbe9' }))
  pole.position.y = 1.7
  const cloth = new Group()
  cloth.name = 'flag'
  cloth.position.y = 2.9
  const sheet = new BufferGeometry()
  sheet.setAttribute('position', new Float32BufferAttribute([0, 0.5, 0, 0, -0.45, 0, 0.8, 0.02, 0], 3))
  const red = new MeshBasicMaterial({ color: '#f0443e', side: 2 })
  cloth.add(new Mesh(sheet, red))
  const cup = new Mesh(new CylinderGeometry(0.42, 0.42, 0.03, 12), new MeshBasicMaterial({ color: '#1c2b14' }))
  cup.position.y = 0.03
  pin.add(pole, cloth, cup)
  pin.position.set(bend(length), 0, -length)
  group.add(pin)
  for (const side of [-1, 1]) {
    const marker = new Mesh(new SphereGeometry(0.28, 6, 5), new MeshBasicMaterial({ color: '#f0443e' }))
    marker.position.set(side * 4.6, 0.28, -1.5)
    group.add(marker)
  }
  return group
}

const moved = (geometry: BufferGeometry, x: number, y: number, z = 0) => geometry.translate(x, y, z)
const PARTS: Record<Hole['region']['plants'][number][0], () => { geometry: BufferGeometry; color: string }[]> = {
  cypress: () => [
    { geometry: moved(new ConeGeometry(1.5, 12, 6), 0, 7), color: '#2f5a35' },
    { geometry: moved(new CylinderGeometry(0.3, 0.3, 2, 5), 0, 1), color: '#6a4b32' },
  ],
  pine: () => [
    { geometry: moved(new CylinderGeometry(0.35, 0.5, 6, 5), 0, 3), color: '#7a5337' },
    { geometry: moved(new IcosahedronGeometry(3.6, 0).scale(1.2, 0.62, 1.2), 0, 7.4), color: '#3f7340' },
    { geometry: moved(new IcosahedronGeometry(2.3, 0).scale(1.1, 0.6, 1.1), 1.2, 9.4), color: '#4d8449' },
  ],
  palm: () => [
    { geometry: moved(new CylinderGeometry(0.28, 0.46, 9, 5), 0, 4.5), color: '#8a6640' },
    ...[0, 1, 2].map((i) => ({
      geometry: moved(new BoxGeometry(8.4, 0.28, 0.9).rotateY((i * Math.PI) / 3), 0, 9.1),
      color: '#4c8a3c',
    })),
    { geometry: moved(new ConeGeometry(2.3, 1.7, 6), 0, 9.5), color: '#5da047' },
  ],
  olive: () => [
    { geometry: moved(new CylinderGeometry(0.45, 0.6, 2.4, 5), 0, 1.2), color: '#6d5a45' },
    { geometry: moved(new IcosahedronGeometry(2.7, 0).scale(1.15, 0.8, 1.15), 0, 3.8), color: '#7f9668' },
  ],
  acacia: () => [
    { geometry: moved(new CylinderGeometry(0.25, 0.4, 4.4, 5), 0, 2.2), color: '#69492f' },
    { geometry: moved(new CylinderGeometry(4.6, 2.6, 1.2, 7), 0, 5), color: '#6f8a3f' },
  ],
  bush: () => [{ geometry: moved(new IcosahedronGeometry(1.2, 0).scale(1.3, 0.8, 1.2), 0, 0.7), color: '#6f8f48' }],
  rock: () => [{ geometry: moved(new DodecahedronGeometry(1.1, 0).scale(1.3, 0.75, 1), 0, 0.4), color: '#c2ab88' }],
  house: () => [
    { geometry: moved(new BoxGeometry(8, 5, 6), 0, 2.5), color: '#ecdcbb' },
    { geometry: moved(new ConeGeometry(6, 2.6, 4).rotateY(Math.PI / 4), 0, 6.3), color: '#c4583c' },
    { geometry: moved(new BoxGeometry(1.4, 1.6, 6.2), 2, 3), color: '#4a6a80' },
  ],
}

/** The player from behind, made of blocks. */
function makeGolfer() {
  const body = new Group()
  const box = (w: number, h: number, d: number, color: string, x: number, y: number, z = 0, parent: Object3D = body) => {
    const mesh = new Mesh(new BoxGeometry(w, h, d), flat(color))
    mesh.position.set(x, y, z)
    parent.add(mesh)
  }
  box(0.26, 0.85, 0.3, '#e9e2d0', -0.2, 0.46)
  box(0.26, 0.85, 0.3, '#e9e2d0', 0.2, 0.46)
  box(0.3, 0.12, 0.42, '#7a3f2a', -0.2, 0.06)
  box(0.3, 0.12, 0.42, '#7a3f2a', 0.2, 0.06)
  const chest = new Group()
  chest.position.y = 0.9
  body.add(chest)
  box(0.72, 0.8, 0.4, '#1d9c94', 0, 0.38, 0, chest)
  box(0.36, 0.36, 0.36, '#d8a379', 0, 0.98, 0, chest)
  box(0.42, 0.16, 0.42, '#f4f1ea', 0, 1.2, 0, chest)
  box(0.3, 0.06, 0.3, '#f4f1ea', 0.24, 1.14, 0, chest)
  const arms = new Group()
  arms.position.set(0, 0.66, 0)
  chest.add(arms)
  box(0.16, 0.74, 0.18, '#d8a379', 0.2, -0.3, -0.24, arms)
  box(0.16, 0.74, 0.18, '#d8a379', 0.34, -0.3, 0.02, arms)
  box(0.07, 1.25, 0.07, '#33383d', 0.5, -1.05, -0.1, arms)
  box(0.32, 0.14, 0.16, '#c9d2d6', 0.64, -1.62, -0.1, arms)
  arms.rotation.z = 0.32
  return {
    body,
    /** -1 is the top of the backswing, 0 is at the ball and 1 is after the hit. */
    swing(t: number) {
      arms.rotation.x = t * 2.5
      arms.rotation.z = 0.32 + Math.abs(t) * 0.2
      chest.rotation.y = t * 0.8
    },
  }
}
