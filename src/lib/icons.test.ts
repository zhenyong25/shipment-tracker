import { expect, it } from 'vitest'
import { BadgeCheck, Box } from '@lucide/vue'
import { groupIcon, stepIcon } from './icons'
import { JOB_TYPES } from './jobTypes'

it('has an icon for every step and every group of fields', () => {
  for (const { steps, groups } of Object.values(JOB_TYPES)) {
    for (const s of steps) expect(stepIcon(s.id), s.id).not.toBe(BadgeCheck)
    for (const g of groups) expect(groupIcon(g.title), g.title).not.toBe(Box)
  }
})
