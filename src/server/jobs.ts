import { createServerFn } from '@tanstack/react-start'
import { desc, eq } from 'drizzle-orm'
import { z } from 'zod'

import { listJobs, setJobStatus as updateJobStatus } from '#/db/jobs'
import { ingestRuns, type JobRowDb } from '#/db/schema'
import { latestTailoring, setAppliedResume } from '#/db/tailored'
import {
  EligibilitySchema,
  JobStatusSchema,
  SalarySchema,
  type Eligibility,
  type JobStatus,
  type Salary,
} from '#/pipeline/schema'
import type { JobScore, Reason, ScorableJob } from '#/rank/score'

import { filterLabels, getDb, rankingStatus, runSync, startupSync } from './db'
import { checkJob, type JobCheck } from './job-check'

/** What the jobs page needs per job (everything except the heavy HTML description). */
export interface JobRow {
  id: string
  source: string
  company: string
  companySlug: string
  title: string
  url: string
  applyUrl: string | null
  locationText: string
  eligibility: Eligibility
  salary: Salary | null
  descriptionText: string
  postedAt: string | null
  firstSeenAt: string
  /** When a run (or "Check if still open") last saw the job listed. */
  lastSeenAt: string
  closedAt: string | null
  status: JobStatus
  /** Whether you've tailored a resume for this job. */
  hasTailoring: boolean
  /** Ids of the filters that kept this job (empty for jobs synced before this was recorded). */
  filterIds: string[]
  /** The tailored resume version you applied with, if any. */
  appliedResumeId: number | null
  /** Null when there are no ranking criteria. */
  score: number | null
  reasons: Reason[]
  dealbreaker: string | null
}

const RunTotals = z.object({
  totals: z.object({
    ok: z.number(),
    companies: z.number(),
    fetched: z.number(),
    kept: z.number(),
  }),
})

export interface JobsData {
  jobs: JobRow[]
  lastRun: { runId: string; at: string; totals: z.infer<typeof RunTotals>['totals'] | null } | null
  /** Whether jobs are ranked, and with what criteria (one line for the UI). */
  ranking: { ranked: boolean; ok: boolean; message: string }
  /** Your filters' ids and names, for the filter badge and the Jobs filter. */
  filters: { id: string; label: string }[]
}

const FilterIds = z.array(z.string())

function parseJsonSafe(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function toRow(
  j: JobRowDb,
  score: ((job: ScorableJob) => JobScore) | null,
  tailored: Set<string>,
): JobRow {
  const s = score?.(j)
  const salary = SalarySchema.safeParse({
    min: j.salaryMin,
    max: j.salaryMax,
    currency: j.salaryCurrency,
    period: j.salaryPeriod,
  }).data
  return {
    id: j.id,
    source: j.source,
    company: j.company,
    companySlug: j.companySlug,
    title: j.title,
    url: j.url,
    applyUrl: j.applyUrl,
    locationText: j.locationText,
    eligibility: EligibilitySchema.catch('unknown').parse(j.eligibility),
    salary: salary && (salary.min !== null || salary.max !== null) ? salary : null,
    descriptionText: j.descriptionText,
    postedAt: j.postedAt,
    firstSeenAt: j.firstSeenAt,
    lastSeenAt: j.lastSeenAt,
    closedAt: j.closedAt,
    hasTailoring: tailored.has(j.id),
    appliedResumeId: j.appliedResumeId,
    filterIds: FilterIds.catch([]).parse(parseJsonSafe(j.filterIds)),
    status: JobStatusSchema.catch('new').parse(j.status),
    score: s?.score ?? null,
    reasons: s?.reasons ?? [],
    dealbreaker: s?.dealbreaker ?? null,
  }
}

/**
 * A server function: the handler only runs on the server (so it can use SQLite), and
 * TanStack Start turns calls from the browser into an HTTP request.
 */
export const getJobs = createServerFn({ method: 'GET' })
  .validator((input: unknown) => z.object({ closed: z.boolean() }).parse(input))
  .handler(async ({ data }): Promise<JobsData> => {
    // The first page load after the app starts waits for a sync, so it shows fresh data.
    await startupSync()
    const db = getDb()

    const { rows, tailored } = listJobs(db, data.closed)

    const latest = db
      .select({ runId: ingestRuns.runId, at: ingestRuns.runCreatedAt, report: ingestRuns.report })
      .from(ingestRuns)
      .where(eq(ingestRuns.outcome, 'synced'))
      .orderBy(desc(ingestRuns.runCreatedAt))
      .limit(1)
      .get()
    let totals = null
    try {
      totals = latest?.report
        ? (RunTotals.safeParse(JSON.parse(latest.report)).data?.totals ?? null)
        : null
    } catch {
      totals = null
    }

    const ranking = rankingStatus()
    return {
      jobs: rows.map((j) => toRow(j, ranking.score, tailored)),
      lastRun: latest ? { runId: latest.runId, at: latest.at, totals } : null,
      ranking: { ranked: ranking.score !== null, ok: ranking.ok, message: ranking.message },
      filters: filterLabels(),
    }
  })

/** The Sync button. */
export const syncNow = createServerFn({ method: 'POST' }).handler(() => runSync())

const SetStatusInput = z.object({ id: z.string().min(1), status: JobStatusSchema })

/**
 * Interested / Applied / Dismiss (and back to the inbox). Marking a job Applied also records
 * the latest tailored resume for it, so you know which version you sent.
 */
export const setJobStatus = createServerFn({ method: 'POST' })
  .validator((input: unknown) => SetStatusInput.parse(input))
  .handler(({ data }): { ok: boolean; message: string } => {
    const db = getDb()
    if (!updateJobStatus(db, data.id, data.status)) {
      return { ok: false, message: 'That job is no longer in the database. Try Sync.' }
    }
    if (data.status === 'applied') {
      const latest = latestTailoring(db, data.id)
      if (latest) setAppliedResume(db, data.id, latest.id)
    }
    return { ok: true, message: 'Saved.' }
  })

/**
 * "Check if still open": fetches the job's company board now and opens or closes the job to
 * match. The next sync can still change it (a daily run that lists or drops the job wins).
 */
export const checkJobOpen = createServerFn({ method: 'POST' })
  .validator((input: unknown) => z.object({ id: z.string().min(1) }).parse(input))
  .handler(({ data }): Promise<JobCheck> => checkJob(data.id))
