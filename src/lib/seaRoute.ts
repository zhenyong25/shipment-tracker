// The lanes come from searoute-js (MIT), which uses the marine network of Oak Ridge National Laboratory and Eurostat.
// Each line is a flat list of longitude, latitude, … in hundredths of a degree.
import lanes from '../assets/sea-lanes.json'

/** Longitude and latitude, in degrees. */
export type Point = [lon: number, lat: number]
interface Node { at: Point; next: { to: number; km: number }[] }

const RAD = Math.PI / 180
export function distanceKm([lonA, latA]: Point, [lonB, latB]: Point): number {
  const h = Math.sin(((latB - latA) * RAD) / 2) ** 2 + Math.cos(latA * RAD) * Math.cos(latB * RAD) * Math.sin(((lonB - lonA) * RAD) / 2) ** 2
  return 12_742 * Math.asin(Math.min(1, Math.sqrt(h)))
}

const MAX_STRETCH_KM = 80
let network: Node[] | undefined
function load(): Node[] {
  const nodes: Node[] = []
  const ids = new Map<string, number>()
  const idOf = (x: number, y: number) => {
    // 180° east and 180° west are the same line.
    const key = `${x === -18000 ? 18000 : x},${y}`
    let id = ids.get(key)
    if (id === undefined) {
      ids.set(key, (id = nodes.length))
      nodes.push({ at: [x / 100, y / 100], next: [] })
    }
    return id
  }
  for (const line of lanes as number[][]) {
    for (let i = 2; i < line.length; i += 2) {
      const [x1, y1, x2, y2] = line.slice(i - 2, i + 2) as [number, number, number, number]
      // Long stretches get points in between, so that a port can join the lane at the nearest one.
      const parts = Math.ceil(distanceKm([x1 / 100, y1 / 100], [x2 / 100, y2 / 100]) / MAX_STRETCH_KM) || 1
      let a = idOf(x1, y1)
      for (let part = 1; part <= parts; part++) {
        const b = idOf(Math.round(x1 + ((x2 - x1) * part) / parts), Math.round(y1 + ((y2 - y1) * part) / parts))
        const km = distanceKm(nodes[a]!.at, nodes[b]!.at)
        nodes[a]!.next.push({ to: b, km })
        nodes[b]!.next.push({ to: a, km })
        a = b
      }
    }
  }
  return nodes
}

/** The shortest way by sea along the usual shipping lanes. It's a likely route, not the one a ship really took. */
export function seaRoute(from: Point, to: Point): Point[] {
  const nodes = (network ??= load())
  const nearest = (p: Point) => nodes.reduce((best, n, i) => (distanceKm(p, n.at) < distanceKm(p, nodes[best]!.at) ? i : best), 0)
  const [start, end] = [nearest(from), nearest(to)]

  const km = new Array<number>(nodes.length).fill(Infinity)
  const back = new Array<number>(nodes.length).fill(-1)
  const open = new Set([start])
  km[start] = 0
  while (open.size) {
    let at = -1
    for (const i of open) if (at < 0 || km[i]! < km[at]!) at = i
    if (at === end) break
    open.delete(at)
    for (const { to: n, km: step } of nodes[at]!.next) {
      if (km[at]! + step < km[n]!) {
        km[n] = km[at]! + step
        back[n] = at
        open.add(n)
      }
    }
  }
  if (km[end] === Infinity) return [from, to]
  const path: Point[] = []
  for (let i = end; i >= 0; i = back[i]!) path.unshift(nodes[i]!.at)
  return [from, ...path, to]
}
