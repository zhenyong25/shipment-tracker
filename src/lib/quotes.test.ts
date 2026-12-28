import { describe, expect, it } from 'vitest'
import { workOut } from './cargo'
import { newJob } from './job'
import { addMarkup, applyRate, lineTotal, newQuote, nextQuoteNo, quoteDraft, quoteProblem, quoteState, quoteToJob, quoteTotals, ratesFor, type Quote, type Rate } from './quotes'

const now = new Date(2030, 0, 10)
const quote = (more: Partial<Quote> = {}): Quote => ({ ...newQuote([], now), customer: 'Example Trading', pol: 'Port Klang', pod: 'Hamburg', cargo: { c20: 2, weight: 9000 }, fxRate: 4, ...more })
const rate = (more: Partial<Rate> = {}): Rate => ({
  id: 'r', type: 'sea_export', carrier: 'Line A', pol: 'Port Klang', pod: 'Hamburg', transit: '28 days', validUntil: '2030-02-01',
  lines: [{ id: 'a', chargeId: '1-SE-00001', unit: 'c20', cost: 100, currency: 'USD' }, { id: 'b', chargeId: '2-SE-00002', unit: 'shipment', cost: 50, currency: 'RM' }], ...more,
})

it('numbers quotations by month', () => {
  expect(nextQuoteNo([], now)).toBe('QT-3001-001')
  expect(nextQuoteNo([quote({ no: 'QT-3001-009' }), quote({ no: 'QT-2912-050' })], now)).toBe('QT-3001-010')
})

it('expires only while it waits for an answer', () => {
  const old = { validUntil: '2030-01-09' }
  expect(quoteState(quote({ ...old, status: 'sent' }), now)).toBe('expired')
  expect(quoteState(quote({ ...old, status: 'accepted' }), now)).toBe('accepted')
})

describe('prices', () => {
  it('offers rates that fit, cheapest first', () => {
    const dear = rate({ id: 'x', carrier: 'Line B', lines: [{ id: 'a', chargeId: '1-SE-00001', unit: 'c20', cost: 200, currency: 'USD' }] })
    const list = [dear, rate(), rate({ id: 'old', validUntil: '2030-01-01' }), rate({ id: 'other', pod: 'Rotterdam' }), rate({ id: 'air', type: 'air_export' })]
    expect(ratesFor(quote(), list).map((o) => [o.rate.id, o.cost])).toEqual([['r', 850], ['x', 1600]])
  })
  it('adds a markup to the cost', () => {
    const q = quote()
    applyRate(q, rate())
    expect(quoteProblem(q)).toMatch(/selling price/)
    addMarkup(q, 10)
    expect(quoteTotals(q)).toEqual({ cost: 850, sell: 935, profit: 85, noCost: 0 })
    expect(quoteProblem(q)).toBe('')
    applyRate(q, rate())
    expect(q.lines).toHaveLength(2)
  })
  it("isn't worked out without the cargo or the USD rate", () => {
    const l = rate().lines[0]!
    expect(lineTotal({ cargo: {}, fxRate: 4 }, l, 'cost')).toBeUndefined()
    expect(lineTotal({ cargo: { c20: 1 } }, l, 'cost')).toBeUndefined()
  })
})

it('never shows a cost to the customer', () => {
  const q = quote()
  applyRate(q, rate({ lines: [{ id: 'a', chargeId: '1-SE-00001', unit: 'c20', cost: 123.45, currency: 'USD' }], notes: 'secret' }))
  q.lines[0]!.sell = 200
  const text = JSON.stringify(quoteDraft(q))
  expect(text).toContain('2 x USD 200.00')
  expect(text).not.toMatch(/123|987|secret/)
})

it('becomes a job with the same totals', () => {
  const q = quote({ description: 'Test panels' })
  applyRate(q, rate())
  addMarkup(q, 10)
  const j = newJob(q.type, 'SE-1')
  quoteToJob(q, j)
  workOut(j)
  expect(j.fields).toMatchObject({ billTo: 'Example Trading', pol: 'Port Klang', pod: 'Hamburg', carrier: 'Line A' })
  const entries = Object.values(j.charges)
  expect(entries.reduce((n, e) => n + (e.planned ?? 0), 0)).toBe(850)
  expect(entries.reduce((n, e) => n + (e.amount ?? 0) + (e.amountUsd ?? 0) * 4, 0)).toBe(935)
  expect(j.quoteNo).toBe(q.no)
})

it('keeps the total of a charge that is on two lines', () => {
  const lines: Quote['lines'] = [{ id: 'a', chargeId: '2-SE-00002', unit: 'c20', cost: 10, sell: 20, currency: 'RM' }, { id: 'b', chargeId: '2-SE-00002', unit: 'shipment', cost: 5, sell: 7, currency: 'RM' }]
  const j = newJob('sea_export', 'SE-1')
  quoteToJob(quote({ lines }), j)
  workOut(j)
  expect(j.charges['2-SE-00002']).toMatchObject({ planned: 25, amount: 47 })
})
