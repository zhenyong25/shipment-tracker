import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { mesh } from 'topojson-client'
import type { GeometryCollection, Topology } from 'topojson-specification'
import land from 'world-atlas/land-50m.json'
import dayUrl from '../assets/earth/day.webp'
import nightUrl from '../assets/earth/night.webp'
import reliefUrl from '../assets/earth/relief.webp'
import { seaRoute, type Point } from './seaRoute'
import { flagUrl } from './flags'
import type { Place } from './ports'
import type { ShipLook, ShipSize } from './ships'
import type { Direction } from './voyage'

export interface GlobeVoyage { id: string; label: string; from: Place; to: Place; fraction: number; direction: Direction; air: boolean; ship?: ShipLook }
/** Pixels at each side that panels cover. The globe is centred in what is left. */
export interface Inset { top: number; right: number; bottom: number; left: number }
interface Drawn { voyage: GlobeVoyage; path: THREE.Vector3[]; lengths: number[]; group: THREE.Group; craft: THREE.Mesh; target: THREE.Mesh; shown: number;
  /** Where it is, and its place in the row when several are at the same spot. */
  at: THREE.Vector3; slot: number }

const COLOR: Record<Direction, string> = { import: '#46d3c2', export: '#ffab5e' }
const FOV = 35
const NEAR = 1.5
const HOME: Point = [104, 12]
const IDLE_FRAME_MS = 33
/** On a tour, how far craft get in a second, in globe radii. Planes are quicker. */
const TOUR_SPEED = { ship: 0.045, plane: 0.09 }
const TAIL = 0.16
/** Craft closer than this, in globe radii, count as being in one place. */
const SAME_SPOT = 0.03
const MOVE_MS = 1400

const RAD = Math.PI / 180
function onGlobe([lon, lat]: Point, radius = 1): THREE.Vector3 {
  const [a, b] = [lon * RAD, lat * RAD]
  return new THREE.Vector3(Math.cos(b) * Math.cos(a), Math.sin(b), -Math.cos(b) * Math.sin(a)).multiplyScalar(radius)
}
/** Points along the shortest way between two points, about half a degree apart. */
function arc(a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3[] {
  const angle = a.angleTo(b)
  if (angle < 1e-6) return [a.clone()]
  const n = Math.max(2, Math.ceil(angle / (0.5 * RAD)))
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n
    return a.clone().multiplyScalar(Math.sin((1 - t) * angle)).addScaledVector(b, Math.sin(t * angle)).divideScalar(Math.sin(angle)).normalize()
  })
}
/** Cuts the corners of a route, so that ships turn gently. */
function smooth(points: THREE.Vector3[]): THREE.Vector3[] {
  if (points.length < 3) return points
  const out = [points[0]!]
  for (let i = 0; i < points.length - 1; i++) {
    out.push(points[i]!.clone().lerp(points[i + 1]!, 0.25).normalize(), points[i]!.clone().lerp(points[i + 1]!, 0.75).normalize())
  }
  return [...out, points.at(-1)!]
}
function pathOf(v: GlobeVoyage): THREE.Vector3[] {
  const [from, to]: [Point, Point] = [[v.from.lon, v.from.lat], [v.to.lon, v.to.lat]]
  if (v.air) {
    const points = arc(onGlobe(from), onGlobe(to))
    const height = Math.min(0.16, points[0]!.angleTo(points.at(-1)!) * 0.12)
    return points.map((p, i) => p.multiplyScalar(1.003 + height * Math.sin((Math.PI * i) / (points.length - 1 || 1))))
  }
  const stops = smooth(smooth(seaRoute(from, to).map((p) => onGlobe(p))))
  return stops.flatMap((p, i) => (i ? arc(stops[i - 1]!, p).slice(1) : [p])).map((p) => p.multiplyScalar(1.003))
}

/** Where the sun is overhead right now, to within a degree or two. */
function sunNow(now = new Date()): THREE.Vector3 {
  const day = (now.getTime() - Date.UTC(now.getUTCFullYear(), 0, 1)) / 86_400_000
  const hours = now.getUTCHours() + now.getUTCMinutes() / 60
  return onGlobe([(12 - hours) * 15, -23.44 * Math.cos(((day + 10) / 365.25) * 2 * Math.PI)])
}

/** Satellite pictures: sunlit on the day side, city lights on the night side. */
function earthMaterial(): THREE.ShaderMaterial {
  const blank = (color: number[]) => {
    const t = new THREE.DataTexture(new Uint8Array([...color, 255]), 1, 1)
    t.needsUpdate = true
    return { value: t as THREE.Texture }
  }
  return new THREE.ShaderMaterial({
    uniforms: { day: blank([14, 48, 78]), night: blank([5, 14, 28]), relief: blank([0, 0, 0]), sun: { value: sunNow() } },
    vertexShader: `
      varying vec2 at; varying vec3 n; varying vec3 eye;
      void main() { at = uv; n = normalize(position); eye = normalize(cameraPosition - position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D day, night, relief; uniform vec3 sun;
      varying vec2 at; varying vec3 n; varying vec3 eye;
      void main() {
        vec3 N = normalize(n), V = normalize(eye);
        vec3 land = texture2D(day, at).rgb;
        float water = smoothstep(0.25, 0.6, (land.b - land.r) / (land.b + land.r + 0.004));
        const float e = 1.0 / 2048.0;
        float dx = texture2D(relief, at + vec2(e, 0.0)).r - texture2D(relief, at - vec2(e, 0.0)).r;
        float dy = texture2D(relief, at + vec2(0.0, e * 2.0)).r - texture2D(relief, at - vec2(0.0, e * 2.0)).r;
        vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), N));
        vec3 bumped = normalize(N - (east * dx + cross(N, east) * dy) * 2.2 * (1.0 - water));
        float isDay = smoothstep(-0.18, 0.28, dot(N, sun));
        vec3 surface = mix(land * 1.25, vec3(0.008, 0.045, 0.095) + land * 0.55, water);
        vec3 lit = surface * (0.45 + 0.95 * max(dot(bumped, sun), 0.0));
        lit += vec3(0.5, 0.62, 0.7) * water * 0.28 * pow(max(dot(bumped, normalize(sun + V)), 0.0), 50.0);
        vec3 dark = texture2D(night, at).rgb * vec3(1.9, 1.7, 1.5) + surface * vec3(0.1, 0.17, 0.26);
        float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        gl_FragColor = vec4(mix(dark, lit, isDay) + vec3(0.12, 0.42, 0.72) * rim * (0.3 + 0.7 * isDay), 1.0);
        #include <colorspace_fragment>
      }`,
  })
}
/** Crisp coastlines, because the pictures get soft up close. */
function coastlines(): THREE.LineSegments {
  const topology = land as unknown as Topology<{ land: GeometryCollection }>
  const points: number[] = []
  for (const line of mesh(topology, topology.objects.land).coordinates) {
    for (let i = 1; i < line.length; i++) points.push(...onGlobe(line[i - 1] as Point, 1.0008).toArray(), ...onGlobe(line[i] as Point, 1.0008).toArray())
  }
  return new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)),
    new THREE.LineBasicMaterial({ color: '#a9dcea', transparent: true, opacity: 0.32 }),
  )
}
function dotPicture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const c = canvas.getContext('2d')!
  c.arc(32, 32, 24, 0, 2 * Math.PI)
  c.fillStyle = '#fff'
  c.fill()
  c.lineWidth = 10
  c.strokeStyle = '#0a2a3c'
  c.stroke()
  const picture = new THREE.CanvasTexture(canvas)
  picture.colorSpace = THREE.SRGBColorSpace
  return picture
}
function stars(): THREE.Points {
  // Spread evenly, then nudged, so the sky is the same on every visit.
  const points = Array.from({ length: 1400 }, (_, i) => {
    const nudge = (k: number) => (Math.sin(i * k) * 43758.5453) % 1
    const y = 1 - (2 * (i + 0.5)) / 1400
    const turn = i * 2.39996 + nudge(12.9898) * 2
    const r = Math.sqrt(1 - y * y)
    return new THREE.Vector3(Math.cos(turn) * r, y + nudge(78.233) * 0.1, Math.sin(turn) * r).normalize().multiplyScalar(40).toArray()
  }).flat()
  return new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)),
    new THREE.PointsMaterial({ color: '#cfe6f2', size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.65 }),
  )
}

/** Joins simple shapes into one, each with its own colour. */
function model(parts: [THREE.BufferGeometry, string][]): THREE.BufferGeometry {
  return mergeGeometries(parts.map(([shape, color]) => {
    const g = shape.index ? shape.toNonIndexed() : shape
    g.deleteAttribute('uv')
    const { r, g: green, b } = new THREE.Color(color)
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position!.count }, () => [r, green, b]).flat(), 3))
    return g
  }))
}
const box = (l: number, h: number, w: number, x: number, y: number, z = 0) => new THREE.BoxGeometry(l, h, w).translate(x, y, z)
function outline(points: [number, number][], height: number, y: number) {
  const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z)))
  return new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y, 0)
}
/** Container ships of three sizes. The bow points to +x and up is +y. `color` is import or export, and the hull is the line's. */
const SHIPS: Record<ShipSize, { long: number; wide: number; bays: number; tiers: number; rows: number }> = {
  feeder: { long: 0.8, wide: 0.17, bays: 3, tiers: 1, rows: 2 },
  standard: { long: 1.02, wide: 0.22, bays: 5, tiers: 3, rows: 3 },
  large: { long: 1.36, wide: 0.28, bays: 8, tiers: 4, rows: 4 },
}
function shipModel(color: string, { size, hull: paint }: ShipLook): THREE.BufferGeometry {
  const { long, wide, bays, tiers, rows } = SHIPS[size]
  const [stern, bow, side] = [-long / 2, long / 2, wide / 2]
  const hull: [number, number][] = [[stern, -side], [bow - 0.22, -side], [bow - 0.09, -side * 0.62], [bow, 0], [bow - 0.09, side * 0.62], [bow - 0.22, side], [stern, side]]
  const parts: [THREE.BufferGeometry, string][] = [[outline(hull, 0.035, 0), '#7c2622'], [outline(hull, 0.085, 0.035), paint], [outline(hull, 0.008, 0.12), '#dfe7ea']]
  const boxes = [color, '#f4f7f8', paint, '#5e8fa3', '#c9803f', color, '#8fa3ad']
  const deck = 0.128
  const house = (x: number, height: number) => {
    parts.push([box(0.075, height, wide * 0.86, x, deck + height / 2), '#ffffff'], [box(0.02, 0.035, wide * 0.92, x + 0.032, deck + height - 0.03), '#173a4a'])
  }
  const funnel = (x: number, height: number) => parts.push([box(0.05, height, 0.055, x, deck + height / 2), color])
  // A large ship has its bridge well forward, and the funnel on its own towards the stern.
  const bridgeAt = size === 'large' ? 5 : -1
  const tall = 0.055 * tiers + 0.09
  let x = stern + 0.05
  if (size === 'large') funnel(x + 0.02, tall * 0.85)
  else {
    house(x + 0.05, tall)
    funnel(x - 0.01, tall * 0.8)
  }
  x += size === 'large' ? 0.06 : 0.1
  const step = (bow - 0.17 - x - (bridgeAt > 0 ? 0.1 : 0)) / bays
  const gap = (wide * 0.9) / rows
  for (let bay = 0; bay < bays; bay++) {
    if (bay === bridgeAt) {
      house(x + 0.05, tall + 0.03)
      x += 0.1
    }
    for (let row = 0; row < rows; row++) {
      const height = 0.055 * Math.max(1, tiers - ((bay * 2 + row) % 3 ? 0 : 1) - (bay === bays - 1 && tiers > 1 ? 1 : 0))
      parts.push([box(step * 0.9, height, gap * 0.92, x + step / 2, deck + height / 2, (row - (rows - 1) / 2) * gap), boxes[(bay * 3 + row * 2) % boxes.length]!])
    }
    x += step
  }
  if (size === 'feeder') {
    // Small ships carry their own cranes.
    for (const at of [-0.1, 0.14]) parts.push([box(0.022, 0.2, 0.022, at, deck + 0.1, side * 0.8), '#e3b23c'], [box(0.17, 0.016, 0.016, at + 0.07, deck + 0.2, side * 0.8), '#e3b23c'])
  }
  return model(parts)
}
function planeModel(color: string): THREE.BufferGeometry {
  return model([
    [new THREE.CapsuleGeometry(0.06, 0.78, 6, 12).rotateZ(Math.PI / 2).translate(0, 0.1, 0), '#ffffff'],
    [outline([[0.12, 0], [-0.12, 0.46], [-0.22, 0.46], [-0.1, 0], [-0.22, -0.46], [-0.12, -0.46]], 0.02, 0.08), color],
    [outline([[-0.3, 0], [-0.42, 0.17], [-0.48, 0.17], [-0.42, 0], [-0.48, -0.17], [-0.42, -0.17]], 0.02, 0.12), color],
    [box(0.1, 0.17, 0.02, -0.41, 0.23), color],
  ])
}

/** An interactive globe. It only draws when something changes, to save battery. */
export class Globe {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 100)
  private controls: OrbitControls
  private drawn = new Map<string, Drawn>()
  private selected: string | null = null
  private hovered: string | null = null
  private flight?: { from: THREE.Vector3; to: THREE.Vector3; fromFar: number; toFar: number; start: number }
  private frame = 0
  private observer: ResizeObserver
  private labels = { from: document.createElement('span'), to: document.createElement('span'), craft: document.createElement('span') }
  private calm = matchMedia('(prefers-reduced-motion: reduce)')
  /** One model for each kind of ship or plane in use. */
  private shapes = new Map<string, THREE.BufferGeometry>()
  private paint = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  private pressed = { x: 0, y: 0 }
  private earth = earthMaterial()
  private ports?: THREE.Points
  private dot = dotPicture()
  private inset: Inset = { top: 0, right: 0, bottom: 0, left: 0 }
  /** How far away the whole globe fits. It depends on the size of the screen. */
  private far = 4
  private touched = false
  /** On a tour, hears how far every craft is, each time they move. */
  onSail?: (id: string, fraction: number) => void
  private tour = false
  private paused = false
  private lastIdle = 0
  private waiting = 0

  constructor(private box: HTMLElement, private onSelect: (id: string) => void, onReady: () => void) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.scene.background = new THREE.Color('#02070e')
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio))
    const canvas = this.renderer.domElement
    canvas.setAttribute('aria-hidden', 'true') // The list beside it says the same in words.
    box.append(canvas, ...Object.values(this.labels))
    for (const [name, label] of Object.entries(this.labels)) label.className = `globe-label ${name}`

    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(1, 128, 64), this.earth), coastlines(), stars())
    this.loadPictures().finally(onReady)
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(1.16, 64, 32), new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { sun: this.earth.uniforms.sun! },
      vertexShader: 'varying vec3 n; varying vec3 v; varying vec3 w; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); w = normalize(position); n = normalize(normalMatrix * normal); v = normalize(p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform vec3 sun; varying vec3 n; varying vec3 v; varying vec3 w; void main() { float edge = pow(clamp(dot(n, v), 0.0, 1.0) * 1.8, 3.2); gl_FragColor = vec4(vec3(0.24, 0.6, 0.95) * edge * (0.3 + 0.5 * smoothstep(-0.4, 0.5, dot(normalize(w), sun))), 1.0); }',
    })))
    // The light comes from over the viewer's shoulder, so that the side in view is never dark.
    const sun = new THREE.DirectionalLight('#ffffff', 2.4)
    sun.position.set(-1.2, 1.4, 1)
    this.camera.add(sun)
    this.scene.add(this.camera, new THREE.AmbientLight('#ffffff', 1.5))

    this.camera.position.copy(onGlobe(HOME, this.far))
    this.controls = new OrbitControls(this.camera, canvas)
    Object.assign(this.controls, { enablePan: false, enableZoom: false, enableDamping: !this.calm.matches, dampingFactor: 0.08, minDistance: NEAR, maxDistance: 12, rotateSpeed: 0.6, autoRotateSpeed: 0.5 })
    canvas.style.touchAction = 'pan-y' // A finger moving up or down still scrolls the page.
    this.controls.addEventListener('start', () => {
      this.flight = undefined
      this.controls.autoRotate = false
      this.touched = true // Someone looking around doesn't want it to turn by itself.
    })
    this.controls.addEventListener('change', () => {
      if (!this.controls.autoRotate) this.draw() // Turning by itself has its own, slower pace.
    })

    canvas.addEventListener('pointerdown', (e) => (this.pressed = { x: e.clientX, y: e.clientY }))
    canvas.addEventListener('pointermove', (e) => {
      if (e.buttons) return
      const id = this.at(e)
      if (id === this.hovered) return
      this.hovered = id
      canvas.style.cursor = id ? 'pointer' : 'grab'
      this.draw()
    })
    canvas.addEventListener('pointerleave', () => {
      this.hovered = null
      this.draw()
    })
    canvas.addEventListener('click', (e) => {
      if (Math.hypot(e.clientX - this.pressed.x, e.clientY - this.pressed.y) > 5) return
      const id = this.at(e)
      if (id) this.onSelect(id)
    })
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(box)
    this.resize()
  }

  private async loadPictures() {
    const loader = new THREE.TextureLoader()
    await Promise.allSettled(Object.entries({ day: dayUrl, night: nightUrl, relief: reliefUrl }).map(async ([name, url]) => {
      const picture = await loader.loadAsync(url)
      if (this.frame < 0) return picture.dispose() // The page has closed.
      if (name !== 'relief') picture.colorSpace = THREE.SRGBColorSpace
      picture.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
      const slot = this.earth.uniforms[name]!
      slot.value.dispose()
      slot.value = picture
      this.draw()
    }))
  }

  /** The shipment under the pointer, unless it's behind the globe. */
  private at(e: MouseEvent): string | null {
    const area = this.renderer.domElement.getBoundingClientRect()
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(((e.clientX - area.left) / area.width) * 2 - 1, 1 - ((e.clientY - area.top) / area.height) * 2), this.camera)
    const hits = [...this.drawn.values()].flatMap((d) => ray.intersectObject(d.target).slice(0, 1).map((h) => ({ d, away: h.distance })))
      .filter(({ d }) => this.inView(d.craft.position))
    return hits.sort((a, b) => a.away - b.away)[0]?.d.voyage.id ?? null
  }
  private inView = (p: THREE.Vector3) => p.clone().normalize().dot(this.camera.position.clone().normalize()) > 1 / this.camera.position.length() - 0.01

  /** A tour shows example routes, with craft that keep sailing along them. */
  setTour(paused: boolean) {
    this.tour = true
    this.paused = paused
    this.lastIdle = performance.now()
    this.draw()
  }
  /** Moves in on where the shipments come together, or back out again. */
  approach(close: boolean) {
    if (close) this.flyTo(onGlobe([101.4, 3]), NEAR)
    else this.look()
    this.draw()
  }

  setInset(inset: Inset) {
    this.inset = inset
    this.resize()
  }
  /** The free part of the screen, as a share of its height. */
  private room() {
    const { clientWidth: w, clientHeight: h } = this.box
    const { top, right, bottom, left } = this.inset
    return Math.max(0.2, Math.min(w - left - right, h - top - bottom) / h)
  }
  private resize() {
    const { clientWidth: w, clientHeight: h } = this.box
    if (!w || !h) return
    const { top, right, bottom, left } = this.inset
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.setViewOffset(w, h, (right - left) / 2, (bottom - top) / 2, w, h)
    const wasFar = Math.abs(this.camera.position.length() - this.far) < 0.01
    this.far = 1 / Math.sin(Math.atan(Math.tan((FOV / 2) * RAD) * this.room() * 0.92))
    if (wasFar) this.camera.position.setLength(this.far)
    this.controls.maxDistance = this.far
    if (this.selected) this.look()
    this.draw()
  }

  private shape({ direction, air, ship = { size: 'standard', hull: '#8c2f2a' } }: GlobeVoyage): THREE.BufferGeometry {
    const key = air ? `plane ${direction}` : `${direction} ${ship.size} ${ship.hull}`
    const made = this.shapes.get(key) ?? (air ? planeModel(COLOR[direction]) : shipModel(COLOR[direction], ship))
    this.shapes.set(key, made)
    return made
  }

  setVoyages(voyages: GlobeVoyage[]) {
    const keep = new Set(voyages.map((v) => v.id))
    for (const id of this.drawn.keys()) if (!keep.has(id)) this.erase(id)
    for (const voyage of voyages) {
      const old = this.drawn.get(voyage.id)
      if (old && JSON.stringify(old.voyage) === JSON.stringify(voyage)) continue
      if (old) this.erase(voyage.id)
      const path = pathOf(voyage)
      const lengths = path.map(() => 0)
      for (let i = 1; i < path.length; i++) lengths[i] = lengths[i - 1]! + path[i]!.distanceTo(path[i - 1]!)
      const craft = new THREE.Mesh(this.shape(voyage), this.paint)
      const target = new THREE.Mesh(new THREE.SphereGeometry(0.75, 8, 6), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }))
      const group = new THREE.Group()
      group.add(craft, target)
      this.scene.add(group)
      this.drawn.set(voyage.id, { voyage, path, lengths, group, craft, target, shown: voyage.fraction, at: new THREE.Vector3(), slot: 0 })
    }
    for (const d of this.drawn.values()) this.place(d)
    this.berth()
    this.markPorts()
    this.draw()
  }
  /** Craft at the same spot, such as one port, lie next to each other instead of inside each other. */
  private berth() {
    const spots: Drawn[][] = []
    for (const d of this.drawn.values()) {
      const spot = this.tour ? undefined : spots.find(([first]) => first!.at.distanceTo(d.at) < SAME_SPOT)
      if (spot) spot.push(d)
      else spots.push([d])
    }
    for (const spot of spots) spot.forEach((d, i) => (d.slot = i - (spot.length - 1) / 2))
  }
  /** A small light at every port in use. */
  private markPorts() {
    if (this.ports) {
      this.ports.geometry.dispose()
      ;(this.ports.material as THREE.Material).dispose()
      this.scene.remove(this.ports)
    }
    const points = [...this.drawn.values()].flatMap(({ voyage: { from, to } }) => [from, to].flatMap((p) => onGlobe([p.lon, p.lat], 1.004).toArray()))
    this.ports = new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)),
      new THREE.PointsMaterial({ map: this.dot, size: 9 * this.renderer.getPixelRatio(), sizeAttenuation: false, transparent: true, depthWrite: false }),
    )
    this.scene.add(this.ports)
  }

  private erase(id: string) {
    const d = this.drawn.get(id)!
    this.clearLines(d)
    d.target.geometry.dispose()
    ;(d.target.material as THREE.Material).dispose()
    this.scene.remove(d.group)
    this.drawn.delete(id)
  }
  private clearLines(d: Drawn) {
    for (const line of d.group.children.filter((x) => x instanceof Line2)) {
      line.geometry.dispose()
      line.material.dispose()
      d.group.remove(line)
    }
  }

  /** Puts the ship where it is on its way, and draws the way behind and ahead of it. */
  private place(d: Drawn) {
    const { here, i } = this.moveCraft(d)
    if (this.tour) return this.tourLines(d)
    this.clearLines(d)
    const chosen = d.voyage.id === this.selected
    const quiet = this.selected ? 0.4 : 0.85
    this.line(d, [...d.path.slice(0, i + 1), here], { width: chosen ? 4 : 2, opacity: chosen ? 1 : quiet })
    this.line(d, [here, ...d.path.slice(i + 1)], { width: chosen ? 3 : 1.5, opacity: chosen ? 0.95 : quiet * 0.7, dash: [0.018, 0.013] })
  }
  private line(d: Drawn, points: THREE.Vector3[], style: { width: number; opacity: number; dash?: [number, number] }) {
    if (points.length < 2) return
    const [dashSize, gapSize] = style.dash ?? [1, 1]
    const material = new LineMaterial({ color: COLOR[d.voyage.direction], linewidth: style.width, transparent: true, opacity: style.opacity, dashed: !!style.dash, dashSize, gapSize, depthWrite: false })
    const drawn = new Line2(new LineGeometry().setPositions(points.flatMap((p) => p.toArray())), material)
    if (style.dash) drawn.computeLineDistances()
    d.group.add(drawn)
    return drawn
  }
  /** The whole route, and over it a bright tail that follows the craft. The tail is one long dash. */
  private tourLines(d: Drawn) {
    this.clearLines(d)
    const chosen = d.voyage.id === this.selected
    this.line(d, d.path, { width: chosen ? 2.5 : 1.5, opacity: chosen ? 0.7 : 0.35 })
    this.line(d, d.path, { width: chosen ? 5 : 3, opacity: 1, dash: [TAIL, d.lengths.at(-1)!] })
    this.moveTail(d)
  }
  private moveTail(d: Drawn) {
    for (const x of d.group.children) if (x instanceof Line2 && x.material.dashed) x.material.dashOffset = TAIL - d.lengths.at(-1)! * d.shown
  }
  private moveCraft(d: Drawn) {
    const total = d.lengths.at(-1)!
    const travelled = total * d.shown
    const i = Math.min(d.path.length - 2, Math.max(0, d.lengths.findIndex((l) => l >= travelled) - 1))
    const [a, b] = [d.path[i]!, d.path[i + 1] ?? d.path[i]!]
    const here = a.clone().lerp(b, Math.min(1, Math.max(0, (travelled - d.lengths[i]!) / (d.lengths[i + 1]! - d.lengths[i]! || 1))))
    const up = here.clone().normalize()
    const forward = b.clone().sub(a)
    forward.addScaledVector(up, -forward.dot(up)).normalize()
    if (forward.lengthSq() > 0.5) d.craft.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(forward, up, forward.clone().cross(up)))
    d.at.copy(here)
    d.craft.position.copy(here)
    d.target.position.copy(here)
    return { here, i }
  }

  /** Flies to a shipment and sails it to where it is now. Null shows the whole globe. */
  select(id: string | null) {
    this.selected = id && this.drawn.has(id) ? id : null
    const d = this.selected ? this.drawn.get(this.selected) : undefined
    if (this.tour) for (const x of this.drawn.values()) this.tourLines(x)
    else for (const other of this.drawn.values()) {
      other.shown = other.voyage.fraction
      if (other !== d || this.calm.matches) this.place(other)
    }
    if (d && !this.tour && !this.calm.matches) {
      d.shown = 0
      this.place(d)
    }
    this.touched = false
    this.look()
    this.draw()
  }
  /** Turns to what is selected, or steps back to show the whole globe. */
  private look() {
    const d = this.selected ? this.drawn.get(this.selected) : undefined
    if (!d) return this.flyTo(this.camera.position.clone().normalize(), this.far)
    const middle = d.path.reduce((s, p) => s.add(p), new THREE.Vector3())
    const to = middle.lengthSq() > 1e-4 ? middle.normalize() : onGlobe(HOME)
    this.flyTo(to, this.distanceFor(Math.max(...d.path.map((p) => p.angleTo(to)))))
  }
  private distanceFor(angle: number) {
    const half = Math.tan((FOV / 2) * RAD) * this.room()
    // Leaves room around the route. Far around the globe, its ends curve away from the viewer.
    const wide = Math.min(1.35, angle * 1.35 + 0.06)
    return THREE.MathUtils.clamp(Math.sin(wide) / half + Math.cos(wide), NEAR, this.far)
  }
  private flyTo(to: THREE.Vector3, toFar: number) {
    if (this.calm.matches) {
      this.camera.position.copy(to).multiplyScalar(toFar)
      this.controls.update()
      return
    }
    this.flight = { from: this.camera.position.clone().normalize(), to, fromFar: this.camera.position.length(), toFar, start: performance.now() }
  }
  zoom(factor: number) {
    const far = THREE.MathUtils.clamp(1 + (this.camera.position.length() - 1) * factor, NEAR, this.far)
    this.flyTo(this.camera.position.clone().normalize(), far)
    this.draw()
  }

  private draw = () => {
    clearTimeout(this.waiting)
    this.waiting = 0
    this.frame ||= requestAnimationFrame(this.render)
  }
  private render = (now: number) => {
    this.frame = 0
    if (this.flight) {
      const { from, to, fromFar, toFar, start } = this.flight
      const t = Math.min(1, Math.max(0, now - start) / MOVE_MS)
      const ease = 1 - (1 - t) ** 3
      const turn = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(from, to), ease)
      this.camera.position.copy(from).applyQuaternion(turn).multiplyScalar(THREE.MathUtils.lerp(fromFar, toFar, ease))
      if (t === 1) this.flight = undefined
      this.draw()
    }
    // The ship sets off with the camera, and keeps going even if someone takes over the camera.
    const d = this.selected ? this.drawn.get(this.selected) : undefined
    if (d && !this.tour && d.shown < d.voyage.fraction) {
      d.shown = Math.min(d.voyage.fraction, d.shown + Math.max(0.004, (d.voyage.fraction - d.shown) * 0.07))
      this.place(d)
      this.draw()
    }
    this.idle(now)
    this.controls.update()
    ;(this.earth.uniforms.sun!.value as THREE.Vector3).copy(sunNow())
    const size = (this.camera.position.length() - 1) * 0.052
    for (const x of this.drawn.values()) {
      // On a tour, craft grow as they set off and shrink as they arrive, so they don't jump back.
      const ends = this.tour ? Math.max(0.001, Math.min(1, x.shown * 14, (1 - x.shown) * 14)) : 1
      const scale = size * (x.voyage.id === this.selected ? 1.25 : 1) * ends
      x.craft.scale.setScalar(scale)
      x.target.scale.setScalar(scale)
      // The row is as wide as the craft are now, so it stays a row at any zoom. A selected one lies on its route.
      const aside = x.slot && x.voyage.id !== this.selected ? x.slot * size * 0.5 : 0
      const row = new THREE.Vector3(0, 1, 0).cross(x.at).normalize()
      for (const part of [x.craft, x.target]) part.position.copy(x.at).addScaledVector(row, aside).setLength(x.at.length())
    }
    this.renderer.render(this.scene, this.camera)
    this.write()
  }

  /** Keeps things gently moving: the way ahead of a selected ship, or else the whole globe. Slower than other motion, to save battery. */
  private idle(now: number) {
    const d = this.selected ? this.drawn.get(this.selected) : undefined
    this.controls.autoRotate = !this.calm.matches && !this.paused && !d && !this.touched && !this.hovered && !this.flight
    const touring = this.tour && !this.paused && !this.calm.matches
    const moving = touring || this.controls.autoRotate || (!this.tour && !!d && !this.calm.matches)
    if (touring) this.sail(Math.min(100, now - this.lastIdle) / 1000)
    else if (d && !this.tour && moving) {
      const step = Math.min(100, now - this.lastIdle) * 0.000012
      for (const line of d.group.children) if (line instanceof Line2 && line.material.dashed) line.material.dashOffset -= step
    }
    this.lastIdle = now
    if (moving && !this.waiting) this.waiting = window.setTimeout(this.draw, IDLE_FRAME_MS)
  }

  private sail(seconds: number) {
    for (const d of this.drawn.values()) {
      if (d.voyage.id === this.hovered) continue // Holds still while someone points at it.
      const speed = TOUR_SPEED[d.voyage.air ? 'plane' : 'ship']
      d.shown = (d.shown + (speed * seconds) / d.lengths.at(-1)!) % 1
      this.onSail?.(d.voyage.id, d.shown)
      this.moveCraft(d)
      this.moveTail(d)
    }
  }

  /** Puts the names next to the ports and the ship. */
  private write() {
    const show = (label: HTMLElement, text: string, at?: THREE.Vector3, country = '') => {
      const visible = !!at && this.inView(at)
      label.hidden = !visible
      if (!visible) return
      const p = at.clone().project(this.camera)
      if (label.textContent !== text) {
        const name = document.createElement('b')
        const flag = flagUrl(country)
        if (flag) name.append(Object.assign(document.createElement('img'), { className: 'flag', src: flag, alt: '', width: 21, height: 14 }))
        name.append(text)
        label.replaceChildren(name)
      }
      const x = ((p.x + 1) / 2) * this.box.clientWidth
      // Near the right edge, the name goes on the other side of its dot.
      const name = label.firstElementChild as HTMLElement
      name.classList.toggle('flip', x + name.offsetWidth + 20 > this.box.clientWidth)
      label.style.transform = `translate(${x}px, ${((1 - p.y) / 2) * this.box.clientHeight}px)`
    }
    const d = this.selected ? this.drawn.get(this.selected) : undefined
    show(this.labels.from, d?.voyage.from.name ?? '', d?.path[0], d?.voyage.from.country)
    show(this.labels.to, d?.voyage.to.name ?? '', d?.path.at(-1), d?.voyage.to.country)
    const h = this.hovered && this.hovered !== this.selected ? this.drawn.get(this.hovered) : undefined
    show(this.labels.craft, h?.voyage.label ?? '', h?.craft.position)
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    clearTimeout(this.waiting)
    this.frame = -1 // Nothing may be drawn after this.
    this.observer.disconnect()
    this.controls.dispose()
    for (const id of [...this.drawn.keys()]) this.erase(id)
    this.scene.traverse((x) => {
      if (!(x instanceof THREE.Mesh || x instanceof THREE.LineSegments || x instanceof THREE.Points)) return
      x.geometry.dispose()
      ;(x.material as THREE.Material).dispose()
    })
    for (const { value } of Object.values(this.earth.uniforms)) if (value instanceof THREE.Texture) value.dispose()
    for (const g of this.shapes.values()) g.dispose()
    this.paint.dispose()
    this.dot.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.box.replaceChildren()
  }
}
