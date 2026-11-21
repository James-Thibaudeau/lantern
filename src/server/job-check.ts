import { eq } from 'drizzle-orm'

import { markListed, markUnlisted } from '#/db/jobs'
import { jobs } from '#/db/schema'
import { adapters } from '#/pipeline/adapters'
import { createFilter } from '#/pipeline/filter'
import { createHttpClient } from '#/pipeline/http'
import { findListing } from '#/pipeline/listing'
import { ATS, type Company, type Filter } from '#/pipeline/schema'

import { configStoreForApp, getDb } from './db'

// Server-only: called from the checkJobOpen server function's handler in jobs.ts.

export interface JobCheck {
  /** False when the check couldn't tell (the job is left as it was). */
  ok: boolean
  message: string
  /** The job's dates after the check, to update the page without reloading. */
  closedAt: string | null
  lastSeenAt: string | null
}

export async function checkJob(id: string): Promise<JobCheck> {
  const db = getDb()
  const job = db.select().from(jobs).where(eq(jobs.id, id)).get()
  if (!job) {
    return {
      ok: false,
      message: 'That job is no longer in the database.',
      closedAt: null,
      lastSeenAt: null,
    }
  }
  const unchanged = { closedAt: job.closedAt, lastSeenAt: job.lastSeenAt }

  // The watchlist entry has details the job row doesn't (a Lever board's region, say). If
  // the watchlist can't be read, the job's own source and slug are enough for most boards.
  let company: Company | undefined
  let filters: Filter[] | null = null
  try {
    const config = await (await configStoreForApp()).read()
    company = config.companies.find((c) => c.slug === job.companySlug && c.ats === job.source)
    filters = config.filters
  } catch {
    // Fall through to the job's own details.
  }
  const ats = ATS.find((a) => a === job.source)
  company ??= ats ? { name: job.company, ats, slug: job.companySlug } : undefined
  const adapter = company && adapters[company.ats]
  if (!company || !adapter) {
    return {
      ok: false,
      ...unchanged,
      message: `Lantern can't fetch ${job.source} boards, so check the posting itself.`,
    }
  }

  let found
  try {
    found = await findListing(adapter, company, id, {
      http: createHttpClient({ retries: 1 }),
      searchTerms: [],
      maxDetailCalls: 50,
    })
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err)
    return {
      ok: false,
      ...unchanged,
      message: `Couldn't read ${job.company}'s board: ${why}`,
    }
  }

  const at = new Date().toISOString()
  if (found.listed) {
    markListed(db, id, at)
    const kept = filters ? createFilter(filters)(found.job).keep : true
    return {
      ok: true,
      closedAt: null,
      lastSeenAt: at,
      message: kept
        ? `Still listed on ${job.company}'s board.`
        : `Still listed on ${job.company}'s board, but your filters no longer let it in, so the next run will mark it closed again.`,
    }
  }
  if (!found.complete) {
    return {
      ok: false,
      ...unchanged,
      message: `Not found, but ${job.company}'s board was only partly read, so it may still be open. Check the posting itself.`,
    }
  }
  markUnlisted(db, id, at)
  return {
    ok: true,
    closedAt: job.closedAt ?? at,
    lastSeenAt: job.lastSeenAt,
    message:
      found.total === 0
        ? `${job.company}'s board lists no jobs right now, so this one is marked closed.`
        : `No longer listed on ${job.company}'s board (${found.total} jobs there now), so it's marked closed.`,
  }
}
