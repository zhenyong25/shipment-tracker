import { expect, it } from 'vitest'
import { FEATURED, passed, stage, TOUR } from './tour'

const find = (id: string) => TOUR.find((v) => v.id === id)!
it('knows every example route', () => {
  expect(TOUR).toHaveLength(11)
  expect(FEATURED.every(find)).toBe(true)
})
it('says where a craft is', () => {
  expect([0.01, 0.5, 0.9, 0.99].map((f) => stage(find('shanghai'), f))).toEqual(['Departing', 'At sea', 'Arriving', 'Arrived'])
  expect(stage(find('tokyo'), 0.5)).toBe('In the air')
})
it('tells each event once', () => {
  const v = find('shanghai')
  expect(passed(v, 0.39, 0.4)).toBe('Notice of arrival received')
  expect(passed(v, 0.4, 0.41)).toBeUndefined()
  expect(passed(v, 0.96, 0.98)).toBe('Arrived at Port Klang')
  expect(passed(v, 0.99, 0.01)).toBeUndefined() // Starts over.
})
