import type { FetchContext, SourceAdapter } from './adapters'
import type { Company, Job } from './schema'

// "Check if still open": fetch one company's board now and look for one job on it.

export type ListingCheck =
  /** The board lists the job; `job` is how it reads now. */
  | { listed: true; job: Job }
  /**
   * The board doesn't list it. `complete` is false when the fetch stopped early, so the job
   * may be on a page that wasn't read.
   */
  | { listed: false; complete: boolean; total: number }

export async function findListing(
  adapter: SourceAdapter,
  company: Company,
  jobId: string,
  ctx: FetchContext,
): Promise<ListingCheck> {
  const { raw, complete } = await adapter.fetch(company, ctx)
  for (const item of raw) {
    const r = adapter.normalize(item, company)
    if (r.ok && r.job.id === jobId) return { listed: true, job: r.job }
  }
  return { listed: false, complete, total: raw.length }
}
