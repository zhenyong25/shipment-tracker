import { expect, it } from 'vitest'
import { newJob } from './job'
import { JOB_TYPE_IDS } from './jobTypes'
import { KINDS, pickKind, typesOf } from './jobKinds'

const [imp, exp, transport] = [newJob('sea_import', 'A'), newJob('air_export', 'B'), newJob('transport', 'C')]

it('puts every job type in exactly one kind', () => {
  expect(KINDS.flatMap(typesOf).sort()).toEqual([...JOB_TYPE_IDS].sort())
  expect(typesOf('other')).toEqual(['transport', 'warehouse'])
})

it('picks the kind to show', () => {
  expect(pickKind({ show: 'export' }, 'import', [imp])).toBe('export')
  expect(pickKind({ next: 'im_k1' }, 'export', [imp, exp])).toBe('import')
  expect(pickKind({ type: 'air_export' }, null, [imp, exp])).toBe('export')
  expect(pickKind({}, 'export', [imp, exp])).toBe('export')
  expect(pickKind({}, 'export', [imp])).toBe('import')
  expect(pickKind({ show: 'nonsense', next: 'completed' }, null, [transport])).toBe('other')
})
