import type { Job } from './job'
import { round2 } from './round'

/** One row of the packing list. Boxes that aren't filled in are missing. */
export interface CargoLine {
  id: string
  description?: string
  packages?: number
  /** Such as pallets or cartons. */
  packing?: string
  /** The size of one package, in cm. */
  length?: number; width?: number; height?: number
  /** Gross, for all packages of this row, in kg. */
  weight?: number
  /** Typed in, for when the sizes aren't known. */
  cbm?: number
}
export const PACKINGS = ['Pallets', 'Cartons', 'Crates', 'Drums', 'Bags', 'Rolls', 'Bundles', 'Pieces']
export const CONTAINER_SIZES = ['20GP', '40GP', '40HC', '45HC', '20RF', '40RF', '20OT', '40OT', '20FR', '40FR', '20TK']

const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000
/** The volume of a row: from the sizes when all are known, or else as typed. */
export function lineCbm(l: CargoLine): number | undefined {
  const { packages, length, width, height } = l
  return packages && length && width && height ? round3((packages * length * width * height) / 1_000_000) : l.cbm
}

export interface Cargo { packages?: number; weight?: number; cbm?: number }
export interface CargoTotals extends Cargo {
  /** Air: the higher of the gross weight and the volume weight, in kg, rounded up to the next half. */
  chargeable?: number
  /** Air: 6,000 cubic cm count as 1 kg. */
  volumeWeight?: number
  /** Sea LCL: the higher of tonnes and CBM. */
  revenueTons?: number
}
const AIR_DIVISOR = 6000

export function withChargeable(c: Cargo): CargoTotals {
  const { weight, cbm } = c
  const volumeWeight = cbm === undefined ? undefined : round2((cbm * 1_000_000) / AIR_DIVISOR)
  const heavier = Math.max(weight ?? 0, volumeWeight ?? 0)
  return {
    ...c, volumeWeight,
    chargeable: heavier ? Math.ceil(round3(heavier * 2)) / 2 : undefined,
    revenueTons: weight || cbm ? round3(Math.max((weight ?? 0) / 1000, cbm ?? 0)) : undefined,
  }
}

const numberIn = (text = '') => {
  const found = text.match(/\d[\d,]*(\.\d+)?/)?.[0]
  return found ? Number(found.replace(/,/g, '')) : undefined
}
/** Reads what is on the job sheet, such as "12,500 KGS". */
function fromSheet({ fields }: Job): Cargo {
  const weight = numberIn(fields.weight)
  const tonnes = /\d\s*(MT|T|TONS?|TONNES?)\b/i.test(fields.weight ?? '')
  return { packages: numberIn(fields.packages), weight: weight && tonnes ? round2(weight * 1000) : weight, cbm: numberIn(fields.measurement) }
}
export function cargoTotals(j: Job): CargoTotals {
  const lines = j.cargo ?? []
  const add = (of: (l: CargoLine) => number | undefined) => {
    const known = lines.map(of).filter((n) => n !== undefined)
    return known.length ? round3(known.reduce((a, b) => a + b, 0)) : undefined
  }
  const sheet = fromSheet(j)
  return withChargeable({ packages: add((l) => l.packages) ?? sheet.packages, weight: add((l) => l.weight) ?? sheet.weight, cbm: add(lineCbm) ?? sheet.cbm })
}

/** Copies the totals to the job sheet, which the documents we send are filled from. */
export function cargoToSheet(j: Job) {
  if (!j.cargo?.length) return
  const known = (of: (l: CargoLine) => number | undefined) => j.cargo!.some((l) => of(l) !== undefined)
  const t = cargoTotals(j)
  const show = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 3 })
  const packings = [...new Set(j.cargo.map((l) => l.packing).filter(Boolean))]
  if (known((l) => l.packages)) j.fields.packages = `${show(t.packages!)} ${packings.length === 1 ? packings[0]!.toUpperCase() : 'PACKAGES'}`
  if (known((l) => l.weight)) j.fields.weight = `${show(t.weight!)} KGS`
  if (known(lineCbm)) j.fields.measurement = `${show(t.cbm!)} CBM`
}

// --- What a price can be per ---

export type Unit = 'shipment' | 'container' | 'c20' | 'c40' | 'cbm' | 'wm' | 'kg' | 'ckg' | 'package'
export const UNITS: Record<Unit, { label: string; short: string }> = {
  shipment: { label: 'Shipment', short: 'shipment' }, container: { label: 'Container', short: 'container' }, c20: { label: "20' container", short: "20'" }, c40: { label: "40' or 45' container", short: "40'" },
  cbm: { label: 'CBM', short: 'CBM' }, wm: { label: 'W/M (tonne or CBM)', short: 'W/M' }, kg: { label: 'Gross kg', short: 'kg' }, ckg: { label: 'Chargeable kg (air)', short: 'chargeable kg' }, package: { label: 'Package', short: 'package' },
}
export const UNIT_IDS = Object.keys(UNITS) as Unit[]

export interface Containers { all?: number; c20?: number; c40?: number }
/** From the container list, or from the job sheet, such as "2 x 40HC". */
export function containerCounts(j: Job): Containers {
  const sheet = [...(j.fields.volume ?? '').matchAll(/(\d+)\s*[xX×]\s*(20|40|45)/g)].map((m) => ({ n: Number(m[1]), big: m[2] !== '20' }))
  const written = (big: boolean) => sheet.filter((x) => x.big === big).reduce((n, x) => n + x.n, 0)
  const all = j.containers.length
  const sized = j.containers.filter((c) => c.size)
  if (all && sized.length === all) return { all, c20: sized.filter((c) => c.size!.startsWith('2')).length, c40: sized.filter((c) => !c.size!.startsWith('2')).length }
  const agrees = sheet.length && (!all || written(false) + written(true) === all)
  return { all: all || (sheet.length ? written(false) + written(true) : undefined), ...(agrees ? { c20: written(false), c40: written(true) } : {}) }
}
/** How many there are to charge for, or undefined while that isn't known. */
export function quantityOf(unit: Unit, cargo: CargoTotals, containers: Containers): number | undefined {
  switch (unit) {
    case 'shipment': return 1
    case 'container': return containers.all
    case 'c20': return containers.c20
    case 'c40': return containers.c40
    case 'cbm': return cargo.cbm
    case 'wm': return cargo.revenueTons
    case 'kg': return cargo.weight
    case 'ckg': return cargo.chargeable
    case 'package': return cargo.packages
  }
}

/** A price per unit on the costing sheet. The amounts beside it follow from it. */
export interface PerUnit { unit: Unit; /** Expected cost of one, in RM. */ plan?: number; /** Selling price of one. */ sell?: number; /** The selling price is in USD. */ usd?: boolean }

/** Works out every amount that has a price per unit. Runs with each change, so that they always follow the cargo. */
export function workOut(j: Job) {
  const entries = Object.entries(j.charges).filter(([, e]) => e.per)
  if (!entries.length || j.completed) return
  const [cargo, containers] = [cargoTotals(j), containerCounts(j)]
  for (const [, e] of entries) {
    const { unit, plan, sell, usd } = e.per!
    const n = quantityOf(unit, cargo, containers)
    const set = (key: 'planned' | 'amount' | 'amountUsd', price: number | undefined) => {
      if (price === undefined || n === undefined) delete e[key]
      else e[key] = round2(price * n)
    }
    if (plan !== undefined) set('planned', plan)
    if (sell !== undefined) {
      set(usd ? 'amountUsd' : 'amount', sell)
      delete e[usd ? 'amount' : 'amountUsd']
    }
  }
}
