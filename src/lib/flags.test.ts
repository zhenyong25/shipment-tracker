import { expect, it } from 'vitest'
import { countryOf, flagUrl } from './flags'
import { allPlaces } from './ports'

it('has a flag for every place on the map', () => {
  for (const p of allPlaces()) expect(flagUrl(p.country), `${p.name} ${p.country}`).toBeTruthy()
})
it.each([
  ['PORT KLANG (WESTPORT)', 'MY'], ['CNSHA', 'CN'], ['Hamburg, Germany', 'DE'], ['Jebel Ali', 'AE'], ['Bandung, Indonesia', 'ID'], ['QUY NHON, VIET NAM', 'VN'], ['Lae, Papua New Guinea', 'PG'], ['TAMPA, U.S.A.', 'US'], ["Abidjan, Côte d'Ivoire", 'CI'], ['CONAKRY, GUINEA', 'GN'],
])('knows where %s is', (text, code) => expect(countryOf(text)).toBe(code))
it('uses airport codes for flights', () => expect([countryOf('NRT', true), countryOf('KUL', true)]).toEqual(['JP', 'MY']))
it('shows nothing rather than a guess', () => {
  for (const text of ['', undefined, 'TBA', 'Shah Alam warehouse', 'Port of Spain', 'China Shipping yard']) expect(countryOf(text), text).toBe('')
})
