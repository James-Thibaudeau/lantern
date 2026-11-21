import { createFilter } from './filter'
import type { Filter, Job } from './schema'

// What a change to the filters would do to the jobs that come in, for the Filters page's
// "Check against live boards". Both sets of filters judge the same fetched jobs.

export interface PreviewJob {
  title: string
  company: string
  locationText: string
}

export interface FilterComparison {
  /** Jobs the boards list right now (normalized). */
  total: number
  before: number
  after: number
  /** Jobs the new filters would let in that the saved ones don't (up to `limit`). */
  added: PreviewJob[]
  dropped: PreviewJob[]
  addedCount: number
  droppedCount: number
}

const brief = (j: Job): PreviewJob => ({
  title: j.title,
  company: j.company,
  locationText: j.locationText,
})

const order = (a: PreviewJob, b: PreviewJob) =>
  a.company.localeCompare(b.company) || a.title.localeCompare(b.title)

export function compareFilters(
  jobs: Job[],
  saved: Filter[],
  draft: Filter[],
  limit = 20,
): FilterComparison {
  const keepBefore = createFilter(saved)
  const keepAfter = createFilter(draft)
  const added: PreviewJob[] = []
  const dropped: PreviewJob[] = []
  let before = 0
  let after = 0
  for (const job of jobs) {
    const b = keepBefore(job).keep
    const a = keepAfter(job).keep
    if (b) before++
    if (a) after++
    if (a && !b) added.push(brief(job))
    if (b && !a) dropped.push(brief(job))
  }
  return {
    total: jobs.length,
    before,
    after,
    added: added.toSorted(order).slice(0, limit),
    dropped: dropped.toSorted(order).slice(0, limit),
    addedCount: added.length,
    droppedCount: dropped.length,
  }
}
