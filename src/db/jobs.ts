import { and, count, desc, eq, inArray, isNull, ne, or } from 'drizzle-orm'

import type { JobStatus } from '#/pipeline/schema'

import type { Db } from './index'
import { jobs, tailoredResumes, type JobRowDb } from './schema'

/** Sets your status for a job. Returns false when there's no job with that id. */
export function setJobStatus(db: Db, id: string, status: JobStatus): boolean {
  return db.update(jobs).set({ status }).where(eq(jobs.id, id)).run().changes > 0
}

/** Open jobs still waiting in the inbox (status `new`). */
export function inboxCount(db: Db): number {
  return (
    db
      .select({ n: count() })
      .from(jobs)
      .where(and(eq(jobs.status, 'new'), isNull(jobs.closedAt)))
      .get()?.n ?? 0
  )
}

/** "Check if still open" found the job on its board: open it again and note when. */
export function markListed(db: Db, id: string, at: string): void {
  db.update(jobs).set({ closedAt: null, lastSeenAt: at }).where(eq(jobs.id, id)).run()
}

/** "Check if still open" didn't find the job: close it (keeping an earlier close date). */
export function markUnlisted(db: Db, id: string, at: string): void {
  db.update(jobs)
    .set({ closedAt: at })
    .where(and(eq(jobs.id, id), isNull(jobs.closedAt)))
    .run()
}

/**
 * The jobs page's jobs, newest first, and which have a tailored resume. Without `closed`,
 * closed jobs you've acted on (Interested, Applied, or tailored and not dismissed) still
 * load, so they don't vanish from under you when a posting closes.
 */
export function listJobs(db: Db, closed: boolean): { rows: JobRowDb[]; tailored: Set<string> } {
  const tailoredIds = db.selectDistinct({ id: tailoredResumes.jobId }).from(tailoredResumes)
  const actedOn = and(
    ne(jobs.status, 'dismissed'),
    or(inArray(jobs.status, ['interested', 'applied']), inArray(jobs.id, tailoredIds)),
  )
  const rows = db
    .select()
    .from(jobs)
    .where(closed ? undefined : or(isNull(jobs.closedAt), actedOn))
    .orderBy(desc(jobs.firstSeenAt), desc(jobs.postedAt))
    .all()
  return { rows, tailored: new Set(tailoredIds.all().map((r) => r.id)) }
}
