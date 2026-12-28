import { CHARGES } from './charges'
import { round2, sum } from './job'

/** Service tax on logistics services, since 1 March 2024. Most other services are at 8%. */
export const LOGISTICS_RATE = 6
export const RATES = [0, LOGISTICS_RATE, 8] as const
/** A rate someone chose for a charge, by charge id. Kept with the company, so it counts for everyone. */
export type SstRates = Record<string, number>

/** Duties and taxes are passed on to the customer, and there is no service tax on a tax. */
const PASSED_ON = /\b(customs? duty|duty|cess|sales tax|service tax)\b/i
/** undefined: RAF's sheet doesn't say, so someone has to decide. */
export function usualRate(c: { id: string; label: string; tax?: string }, chosen: SstRates = {}): number | undefined {
  if (chosen[c.id] !== undefined) return chosen[c.id]
  if (PASSED_ON.test(c.label)) return 0
  // SR is standard rated. ZRL, ZRE and Z/S are zero rated. SL and the sheets without codes say nothing.
  return c.tax === 'SR' ? LOGISTICS_RATE : c.tax && c.tax !== 'SL' ? 0 : undefined
}
export const findCharge = (id?: string) => Object.values(CHARGES).flat().find((c) => c.id === id)

export interface Taxed { amount: number; /** In percent. */ rate?: number }
/** Rounded per line, as each line of an e-invoice has its own tax. */
export const sstOn = (l: Taxed) => round2((l.amount * (l.rate ?? 0)) / 100)
export const sstTotal = (lines: Taxed[]) => sum(lines.map(sstOn))
/** The taxed amounts and their tax, a row for each rate. */
export function sstByRate(lines: Taxed[]): { rate: number; amount: number; tax: number }[] {
  return [...new Set(lines.map((l) => l.rate ?? 0))].filter(Boolean).sort((a, b) => a - b).map((rate) => {
    const own = lines.filter((l) => l.rate === rate)
    return { rate, amount: sum(own.map((l) => l.amount)), tax: sstTotal(own) }
  })
}
