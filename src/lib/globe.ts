import { geoEquirectangular, geoGraticule10, geoPath } from 'd3-geo'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { feature } from 'topojson-client'
import type { GeometryCollection, Topology } from 'topojson-specification'
import land from 'world-atlas/land-50m.json'
import { seaRoute, type Point } from './seaRoute'
import type { Place } from './ports'
import type { Direction } from './voyage'

export interface GlobeVoyage { id: string; label: string; from: Place; to: Place; fraction: number; direction: Direction; air: boolean }
interface Drawn { voyage: GlobeVoyage; path: THREE.Vector3[]; lengths: number[]; group: THREE.Group; craft: THREE.Mesh; target: THREE.Mesh; shown: number }

const COLOR: Record<Direction, string> = { import: '#46d3c2', export: '#ffab5e' }
const FOV = 35
const FAR = 3.75
const NEAR = 1.45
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

/** The map, drawn flat and then wrapped around the globe. */
function mapTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 4096
  canvas.height = 2048
  const c = canvas.getContext('2d')!
  const path = geoPath(geoEquirectangular().scale(4096 / (2 * Math.PI)).translate([2048, 1024]).precision(0.1), c)
  c.fillStyle = '#0d3142'
  c.fillRect(0, 0, 4096, 2048)
  c.strokeStyle = 'rgb(140 200 215 / .13)'
  c.lineWidth = 1.5
  c.beginPath()
  path(geoGraticule10())
  c.stroke()
  const topology = land as unknown as Topology<{ land: GeometryCollection }>
  c.fillStyle = '#2b6470'
  c.strokeStyle = '#7fb9bd'
  c.lineWidth = 1.4
  c.beginPath()
  path(feature(topology, topology.objects.land))
  c.fill()
  c.stroke()
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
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
/** A container ship, about 1 long. The bow points to +x and up is +y. */
function shipModel(color: string): THREE.BufferGeometry {
  const hull: [number, number][] = [[-0.5, -0.11], [0.3, -0.11], [0.42, -0.07], [0.52, 0], [0.42, 0.07], [0.3, 0.11], [-0.5, 0.11]]
  const parts: [THREE.BufferGeometry, string][] = [[outline(hull, 0.05, 0), '#8c2f2a'], [outline(hull, 0.07, 0.05), '#e9f0f2']]
  const paint = [color, '#f4f7f8', color, '#5e8fa3']
  for (let bay = 0; bay < 5; bay++) {
    for (const [i, z] of [-0.066, 0, 0.066].entries()) {
      const height = 0.06 * (1 + ((bay * 2 + i) % 3 ? 1 : 0) + (bay > 0 && bay < 4 ? 1 : 0))
      parts.push([box(0.115, height, 0.06, 0.27 - bay * 0.125, 0.12 + height / 2, z), paint[(bay + i) % 4]!])
    }
  }
  parts.push([box(0.09, 0.27, 0.19, -0.385, 0.255), '#ffffff'], [box(0.02, 0.04, 0.17, -0.338, 0.345), '#173a4a'], [box(0.05, 0.1, 0.06, -0.455, 0.2), color])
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
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 20)
  private controls: OrbitControls
  private drawn = new Map<string, Drawn>()
  private selected: string | null = null
  private hovered: string | null = null
  private flight?: { from: THREE.Vector3; to: THREE.Vector3; fromFar: number; toFar: number; start: number }
  private frame = 0
  private observer: ResizeObserver
  private labels = { from: document.createElement('span'), to: document.createElement('span'), craft: document.createElement('span') }
  private calm = matchMedia('(prefers-reduced-motion: reduce)')
  private shapes = {
    import: { ship: shipModel(COLOR.import), plane: planeModel(COLOR.import) },
    export: { ship: shipModel(COLOR.export), plane: planeModel(COLOR.export) },
  }
  private paint = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  private pressed = { x: 0, y: 0 }

  constructor(private box: HTMLElement, private onSelect: (id: string) => void) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio))
    const canvas = this.renderer.domElement
    canvas.setAttribute('aria-hidden', 'true') // The list beside it says the same in words.
    box.append(canvas, ...Object.values(this.labels))
    for (const [name, label] of Object.entries(this.labels)) label.className = `globe-label ${name}`

    const map = mapTexture()
    map.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(1, 128, 64), new THREE.MeshLambertMaterial({ map })))
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(1.14, 64, 32), new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false,
      vertexShader: 'varying vec3 n; varying vec3 v; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalize(normalMatrix * normal); v = normalize(p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying vec3 n; varying vec3 v; void main() { float edge = pow(clamp(dot(n, v), 0.0, 1.0) * 1.9, 3.0); gl_FragColor = vec4(0.36, 0.78, 0.85, edge * 0.42); }',
    })))
    // The light comes from over the viewer's shoulder, so that the side in view is never dark.
    const sun = new THREE.DirectionalLight('#ffffff', 2.4)
    sun.position.set(-1.2, 1.4, 1)
    this.camera.add(sun)
    this.scene.add(this.camera, new THREE.AmbientLight('#ffffff', 1.5))

    this.camera.position.copy(onGlobe([108, 14], FAR))
    this.controls = new OrbitControls(this.camera, canvas)
    Object.assign(this.controls, { enablePan: false, enableZoom: false, enableDamping: !this.calm.matches, dampingFactor: 0.08, minDistance: NEAR, maxDistance: FAR })
    canvas.style.touchAction = 'pan-y' // A finger moving up or down still scrolls the page.
    this.controls.addEventListener('start', () => (this.flight = undefined))
    this.controls.addEventListener('change', this.draw)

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

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.box
    if (!w || !h) return
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.draw()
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
      const craft = new THREE.Mesh(this.shapes[voyage.direction][voyage.air ? 'plane' : 'ship'], this.paint)
      const target = new THREE.Mesh(new THREE.SphereGeometry(0.75, 8, 6), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }))
      const group = new THREE.Group()
      group.add(craft, target)
      this.scene.add(group)
      this.drawn.set(voyage.id, { voyage, path, lengths, group, craft, target, shown: voyage.fraction })
    }
    for (const d of this.drawn.values()) this.place(d)
    this.draw()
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
    const total = d.lengths.at(-1)!
    const travelled = total * d.shown
    const i = Math.min(d.path.length - 2, Math.max(0, d.lengths.findIndex((l) => l >= travelled) - 1))
    const [a, b] = [d.path[i]!, d.path[i + 1] ?? d.path[i]!]
    const here = a.clone().lerp(b, Math.min(1, Math.max(0, (travelled - d.lengths[i]!) / (d.lengths[i + 1]! - d.lengths[i]! || 1))))
    const up = here.clone().normalize()
    const forward = b.clone().sub(a)
    forward.addScaledVector(up, -forward.dot(up)).normalize()
    if (forward.lengthSq() > 0.5) d.craft.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(forward, up, forward.clone().cross(up)))
    d.craft.position.copy(here)
    d.target.position.copy(here)

    this.clearLines(d)
    const chosen = d.voyage.id === this.selected
    const line = (points: THREE.Vector3[], style: { width: number; opacity: number; dashed?: boolean }) => {
      if (points.length < 2) return
      const material = new LineMaterial({ color: COLOR[d.voyage.direction], linewidth: style.width, transparent: true, opacity: style.opacity, dashed: !!style.dashed, dashSize: 0.018, gapSize: 0.013, depthWrite: false })
      const drawn = new Line2(new LineGeometry().setPositions(points.flatMap((p) => p.toArray())), material)
      if (style.dashed) drawn.computeLineDistances()
      d.group.add(drawn)
    }
    const quiet = this.selected ? 0.28 : 0.75
    line([...d.path.slice(0, i + 1), here], { width: chosen ? 3.5 : 2, opacity: chosen ? 1 : quiet })
    line([here, ...d.path.slice(i + 1)], { width: chosen ? 2.5 : 1.5, opacity: chosen ? 0.85 : quiet * 0.7, dashed: true })
  }

  /** Flies to a shipment and sails it to where it is now. Null shows the whole globe. */
  select(id: string | null) {
    this.selected = id && this.drawn.has(id) ? id : null
    const d = this.selected ? this.drawn.get(this.selected) : undefined
    for (const other of this.drawn.values()) {
      other.shown = other.voyage.fraction
      if (other !== d || this.calm.matches) this.place(other)
    }
    if (d && !this.calm.matches) {
      d.shown = 0
      this.place(d)
    }
    const seen = d ? d.path : [...this.drawn.values()].flatMap((x) => x.path)
    if (seen.length) {
      const middle = seen.reduce((s, p) => s.add(p), new THREE.Vector3())
      const to = middle.lengthSq() > 1e-4 ? middle.normalize() : onGlobe([108, 14])
      const widest = Math.max(...seen.map((p) => p.angleTo(to)))
      this.flyTo(to, d ? this.distanceFor(widest) : FAR)
    }
    this.draw()
  }
  private distanceFor(angle: number) {
    const half = Math.tan((FOV / 2) * RAD) * Math.min(1, this.camera.aspect)
    // Leaves room around the route. Far around the globe, its ends curve away from the viewer.
    const wide = Math.min(1.35, angle * 1.35 + 0.06)
    return THREE.MathUtils.clamp(Math.sin(wide) / half + Math.cos(wide), NEAR, FAR)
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
    const far = THREE.MathUtils.clamp(1 + (this.camera.position.length() - 1) * factor, NEAR, FAR)
    this.flyTo(this.camera.position.clone().normalize(), far)
    this.draw()
  }

  private draw = () => {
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
    if (d && d.shown < d.voyage.fraction) {
      d.shown = Math.min(d.voyage.fraction, d.shown + Math.max(0.004, (d.voyage.fraction - d.shown) * 0.07))
      this.place(d)
      this.draw()
    }
    this.controls.update()
    const size = (this.camera.position.length() - 1) * 0.052
    for (const x of this.drawn.values()) {
      const scale = size * (x.voyage.id === this.selected ? 1.5 : 1)
      x.craft.scale.setScalar(scale)
      x.target.scale.setScalar(scale)
    }
    this.renderer.render(this.scene, this.camera)
    this.write()
  }

  /** Puts the names next to the ports and the ship. */
  private write() {
    const show = (label: HTMLElement, text: string, at?: THREE.Vector3) => {
      const visible = !!at && this.inView(at)
      label.hidden = !visible
      if (!visible) return
      const p = at.clone().project(this.camera)
      if (label.textContent !== text) label.replaceChildren(Object.assign(document.createElement('b'), { textContent: text }))
      const x = ((p.x + 1) / 2) * this.box.clientWidth
      // Near the right edge, the name goes on the other side of its dot.
      const name = label.firstElementChild as HTMLElement
      name.classList.toggle('flip', x + name.offsetWidth + 20 > this.box.clientWidth)
      label.style.transform = `translate(${x}px, ${((1 - p.y) / 2) * this.box.clientHeight}px)`
    }
    const d = this.selected ? this.drawn.get(this.selected) : undefined
    show(this.labels.from, d?.voyage.from.name ?? '', d?.path[0])
    show(this.labels.to, d?.voyage.to.name ?? '', d?.path.at(-1))
    const h = this.hovered && this.hovered !== this.selected ? this.drawn.get(this.hovered) : undefined
    show(this.labels.craft, h?.voyage.label ?? '', h?.craft.position)
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    this.frame = -1 // Nothing may be drawn after this.
    this.observer.disconnect()
    this.controls.dispose()
    for (const id of [...this.drawn.keys()]) this.erase(id)
    this.scene.traverse((x) => {
      if (!(x instanceof THREE.Mesh)) return
      x.geometry.dispose()
      const material = x.material as THREE.MeshLambertMaterial
      material.map?.dispose()
      material.dispose()
    })
    for (const s of Object.values(this.shapes)) for (const g of Object.values(s)) g.dispose()
    this.paint.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.box.replaceChildren()
  }
}
