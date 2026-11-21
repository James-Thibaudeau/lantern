import { describe, expect, it } from 'vitest'

import { compareFilters } from '../filter-preview'
import type { Filter, Job } from '../schema'

const job = (title: string, company = 'Acme'): Job =>
  ({ title, company, locationText: 'Remote', eligibility: 'remote_canada_ok' }) as Job

const filter = (over: Partial<Filter> = {}): Filter => ({
  id: 'fe',
  enabled: true,
  titleInclude: ['frontend'],
  titleExclude: [],
  allowedEligibility: ['remote_canada_ok'],
  ...over,
})

const jobs = [
  job('Frontend Engineer'),
  job('Staff Frontend Engineer'),
  job('Backend Engineer', 'Beta'),
  job('Engineering Manager'),
]

describe('compareFilters', () => {
  it('counts what each set keeps and lists the difference', () => {
    const r = compareFilters(
      jobs,
      [filter()],
      [filter({ titleInclude: ['engineer'], titleExclude: ['staff'] })],
    )
    expect(r).toMatchObject({ total: 4, before: 2, after: 2, addedCount: 1, droppedCount: 1 })
    expect(r.added).toEqual([
      { title: 'Backend Engineer', company: 'Beta', locationText: 'Remote' },
    ])
    expect(r.dropped.map((j) => j.title)).toEqual(['Staff Frontend Engineer'])
  })

  it('ignores disabled filters and caps the examples', () => {
    const r = compareFilters(
      jobs,
      [filter({ enabled: false })],
      [filter({ titleInclude: ['engineer'] })],
      1,
    )
    expect(r).toMatchObject({ before: 0, after: 3, addedCount: 3 })
    expect(r.added).toHaveLength(1)
  })
})
