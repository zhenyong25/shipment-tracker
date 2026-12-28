import type { Company } from './company'
import type { Bill, Customer } from './customers'
import { round2, sum, type Job } from './job'
import { plain } from './money'
import type { Line } from './outgoing'
import { sstOn } from './sst'

/** What the tax office wants to know about a company or person. */
export interface TaxParty {
  tin?: string; idType?: 'BRN' | 'NRIC' | 'PASSPORT' | 'ARMY'; idNo?: string; sstNo?: string
  line1?: string; line2?: string; postcode?: string; city?: string; state?: string; /** Three letters. Malaysia when empty. */ country?: string
  phone?: string; email?: string
}
export const ID_TYPES = { BRN: 'Company registration', NRIC: 'MyKad', PASSPORT: 'Passport', ARMY: 'MyTentera' } as const
export const STATES: Record<string, string> = {
  '01': 'Johor', '02': 'Kedah', '03': 'Kelantan', '04': 'Melaka', '05': 'Negeri Sembilan', '06': 'Pahang', '07': 'Pulau Pinang', '08': 'Perak', '09': 'Perlis',
  10: 'Selangor', 11: 'Terengganu', 12: 'Sabah', 13: 'Sarawak', 14: 'Kuala Lumpur', 15: 'Labuan', 16: 'Putrajaya',
}
const HOME = 'MYS'
/** Kinds of business, by MSIC code. Those of a forwarder. */
export const BUSINESS: Record<string, string> = { 52291: 'Forwarding of freight', 52292: 'Brokerage for ship and aircraft space', 52299: 'Other transportation support activities n.e.c.' }
export const USUAL_BUSINESS = '52291'

export interface EInvoice {
  /** False for a test, which has no legal meaning. */
  live: boolean
  no: string; amount: number
  /** Sending: we don't know yet whether it arrived. The others are LHDN's own words. */
  status: 'Sending' | 'Submitted' | 'Valid' | 'Invalid' | 'Cancelled'
  sentAt: string
  submission?: string; uuid?: string; longId?: string; validatedAt?: string; reason?: string; errors?: string[]
}
/** Sent, and not refused or cancelled. */
export const isActive = (e?: EInvoice) => !!e && !['Invalid', 'Cancelled'].includes(e.status)
/** A real one must be cancelled first. A test only stands in the way of the same test. */
export const maySend = (job: Job, live: boolean) => !!job.bill && (!isActive(job.einvoice) || (!job.einvoice!.live && (live || job.einvoice!.no !== job.bill.no || job.einvoice!.amount !== job.bill.amount)))
/** The invoice of a job can't be replaced while LHDN has it. */
export const isLocked = (job: Job) => !!job.einvoice?.live && isActive(job.einvoice)
export const CANCEL_HOURS = 72
export const cancelUntil = (e: EInvoice) => new Date(+new Date(e.validatedAt ?? e.sentAt) + CANCEL_HOURS * 3_600_000)
/** The public page of LHDN about this e-invoice. The QR code points to it. */
export const publicLink = (e?: EInvoice) => (e?.status === 'Valid' && e.uuid && e.longId ? `https://${e.live ? '' : 'preprod.'}myinvois.hasil.gov.my/${e.uuid}/share/${e.longId}` : '')

const tidyNo = (s = '') => s.replace(/\s/g, '').toUpperCase()
const tidyPhone = (s = '') => s.replace(/[^\d+]/g, '')
const abroad = (p: TaxParty) => !!p.country && p.country !== HOME
function partyProblems(p: TaxParty = {}): string[] {
  return [
    !/^[A-Z]{1,2}\d{9,12}$/.test(tidyNo(p.tin)) && (p.tin ? 'a proper TIN, such as C1234567890' : 'the TIN'),
    !p.idNo?.trim() && 'the registration number',
    !p.line1?.trim() && 'the address',
    !p.city?.trim() && 'the city',
    !abroad(p) && !STATES[p.state ?? ''] && 'the state',
    !abroad(p) && p.postcode?.trim() && !/^\d{5}$/.test(p.postcode.trim()) && 'a postcode of 5 digits',
    !/^\+?\d{8,20}$/.test(tidyPhone(p.phone)) && (p.phone ? 'a complete phone number' : 'the phone number'),
    p.email?.trim() && !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(p.email.trim()) && 'one proper email address',
  ].filter((x) => typeof x === 'string' && x !== '') as string[]
}
/** What still has to be filled in before LHDN would accept it. */
export function missing(bill: Bill, us: Company, customer: Customer | undefined): { company: string[]; customer: string[]; invoice: string[] } {
  const lines = bill.draft?.lines ?? []
  const to = bill.draft?.to.split('\n')[0]?.trim() ?? ''
  return {
    company: partyProblems(us.tax),
    customer: partyProblems(customer?.tax),
    invoice: !lines.length ? ['This invoice was saved before e-invoicing. Make and save it again.'] : ([
      customer && plain(to) !== plain(customer.name) && `The invoice is made out to “${to}”, but the customer of this job is “${customer.name}”.`,
      bill.no.length > 50 && 'The invoice number is longer than 50 characters.',
      lines.some((l) => !(l.amount > 0)) && 'Every charge has to be more than zero. LHDN wants discounts and refunds in another way.',
      lines.some((l) => l.rate) && !us.sstNo?.trim() && 'There is SST on it, but no SST registration number under Letterhead.',
    ].filter(Boolean) as string[]),
  }
}

const v = (x: string | number | boolean, more: object = {}) => [{ _: x, ...more }]
const rm = (x: number) => v(round2(x), { currencyID: 'MYR' })
const address = (p: TaxParty) => [{
  CityName: v(p.city!.trim().slice(0, 50)),
  ...(p.postcode?.trim() && { PostalZone: v(p.postcode.trim()) }),
  CountrySubentityCode: v(abroad(p) ? '17' : p.state!),
  AddressLine: [p.line1, p.line2].map((l) => l?.trim()).filter((l) => !!l).map((l) => ({ Line: v(l!.slice(0, 150)) })),
  Country: [{ IdentificationCode: v(p.country || HOME, { listID: 'ISO3166-1', listAgencyID: '6' }) }],
}]
const party = (name: string, p: TaxParty, sstNo: string | undefined, more: object = {}) => [{
  Party: [{
    ...more,
    PartyIdentification: [[tidyNo(p.tin), 'TIN'], [tidyNo(p.idNo), p.idType ?? 'BRN'], [tidyNo(sstNo) || 'NA', 'SST'], ['NA', 'TTX']].map(([id, schemeID]) => ({ ID: v(id!, { schemeID }) })),
    PostalAddress: address(p),
    PartyLegalEntity: [{ RegistrationName: v(name.trim().slice(0, 300)) }],
    Contact: [{ Telephone: v(tidyPhone(p.phone)), ...(p.email?.trim() && { ElectronicMail: v(p.email.trim()) }) }],
  }],
}]
const SERVICE_TAX = '02'
const NO_TAX = '06'
const OTHERS = '022'
const taxType = (l: Line) => (l.rate ? SERVICE_TAX : NO_TAX)
const category = (id: string) => [{ ID: v(id), TaxScheme: [{ ID: v('OTH', { schemeID: 'UN/ECE 5153', schemeAgencyID: '6' }) }] }]

/** The invoice in the form LHDN wants: UBL 2.1 as JSON, invoice version 1.0, which has no digital signature. */
export function buildInvoice(bill: Bill, us: Company, customer: Customer, now: Date) {
  const { lines } = bill.draft!
  const at = now.toISOString()
  const [net, tax] = [sum(lines.map((l) => l.amount)), sum(lines.map(sstOn))]
  const msic = us.msic || USUAL_BUSINESS
  return {
    _D: 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2',
    _A: 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',
    _B: 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
    Invoice: [{
      ID: v(bill.no),
      // LHDN wants the moment of sending, in UTC, whatever date is on the printed invoice.
      IssueDate: v(at.slice(0, 10)), IssueTime: v(`${at.slice(11, 19)}Z`),
      InvoiceTypeCode: v('01', { listVersionID: '1.0' }),
      DocumentCurrencyCode: v('MYR'), TaxCurrencyCode: v('MYR'),
      AccountingSupplierParty: party(us.name, us.tax!, us.sstNo, { IndustryClassificationCode: v(msic, { name: BUSINESS[msic] ?? BUSINESS[USUAL_BUSINESS] }) }),
      AccountingCustomerParty: party(customer.name, customer.tax!, customer.tax!.sstNo),
      TaxTotal: [{
        TaxAmount: rm(tax),
        TaxSubtotal: [SERVICE_TAX, NO_TAX].map((type) => ({ type, own: lines.filter((l) => taxType(l) === type) })).filter(({ own }) => own.length)
          .map(({ type, own }) => ({ TaxableAmount: rm(sum(own.map((l) => l.amount))), TaxAmount: rm(sum(own.map(sstOn))), TaxCategory: category(type) })),
      }],
      LegalMonetaryTotal: [{ LineExtensionAmount: rm(net), TaxExclusiveAmount: rm(net), TaxInclusiveAmount: rm(net + tax), PayableAmount: rm(net + tax) }],
      InvoiceLine: lines.map((l, i) => ({
        ID: v(String(i + 1)),
        InvoicedQuantity: v(1, { unitCode: 'C62' }),
        LineExtensionAmount: rm(l.amount),
        TaxTotal: [{ TaxAmount: rm(sstOn(l)), TaxSubtotal: [{ TaxableAmount: rm(l.amount), TaxAmount: rm(sstOn(l)), Percent: v(l.rate ?? 0), TaxCategory: category(taxType(l)) }] }],
        Item: [{ CommodityClassification: [{ ItemClassificationCode: v(OTHERS, { listID: 'CLASS' }) }], Description: v(l.text.slice(0, 300)) }],
        Price: [{ PriceAmount: rm(l.amount) }],
        ItemPriceExtension: [{ Amount: rm(l.amount) }],
      })),
    }],
  }
}
