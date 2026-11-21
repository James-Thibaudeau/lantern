import { describe, expect, it } from 'vitest'

import { openDb, type Db } from '../index'
import { inboxCount, listJobs, markListed, markUnlisted, setJobStatus } from '../jobs'
import { jobs } from '../schema'
import { insertTailoring } from '../tailored'

function addJob(db: Db, id: string, closedAt: string | null = null) {
  const at = '2026-11-10T10:00:00.000Z'
  db.insert(jobs)
    .values({
      id,
      dedupeKey: id,
      source: 'ashby',
      sourceJobId: id,
      companySlug: 'acme',
      company: 'Acme',
      title: 'Frontend Engineer',
      url: 'https://example.com/job',
      locationText: 'Remote',
      eligibility: 'remote_canada_ok',
      descriptionHtml: '',
      descriptionText: '',
      contentHash: 'h',
      firstSeenAt: at,
      lastSeenAt: at,
      closedAt,
      lastRunId: 'r1',
    })
    .run()
}

const ids = (db: Db, closed: boolean) =>
  listJobs(db, closed)
    .rows.map((r) => r.id)
    .toSorted()

const get = (db: Db, id: string) =>
  db
    .select()
    .from(jobs)
    .all()
    .find((j) => j.id === id)

describe('job status', () => {
  it('moves jobs out of the inbox, and counts only open inbox jobs', () => {
    const db = openDb(':memory:')
    addJob(db, 'a')
    addJob(db, 'b')
    addJob(db, 'closed', '2026-11-11T10:00:00.000Z')
    expect(inboxCount(db)).toBe(2)

    expect(setJobStatus(db, 'a', 'dismissed')).toBe(true)
    expect(inboxCount(db)).toBe(1)
    expect(setJobStatus(db, 'a', 'new')).toBe(true)
    expect(inboxCount(db)).toBe(2)
  })

  it('reports a job that is not there', () => {
    expect(setJobStatus(openDb(':memory:'), 'missing', 'applied')).toBe(false)
  })
})

describe('listJobs', () => {
  const closedAt = '2026-11-11T10:00:00.000Z'

  it('keeps closed jobs you acted on, hides the rest unless asked', () => {
    const db = openDb(':memory:')
    addJob(db, 'open')
    for (const id of ['new', 'interested', 'applied', 'dismissed', 'tailored', 'tailored-x']) {
      addJob(db, id, closedAt)
    }
    setJobStatus(db, 'interested', 'interested')
    setJobStatus(db, 'applied', 'applied')
    setJobStatus(db, 'dismissed', 'dismissed')
    setJobStatus(db, 'tailored-x', 'dismissed')
    for (const jobId of ['tailored', 'tailored-x']) {
      insertTailoring(db, {
        jobId,
        model: 'm',
        resumeHash: 'r',
        jobHash: 'j',
        tailoring: {},
        checks: [],
      })
    }

    expect(ids(db, false)).toEqual(['applied', 'interested', 'open', 'tailored'])
    expect(ids(db, true)).toHaveLength(7)
    expect([...listJobs(db, false).tailored].toSorted()).toEqual(['tailored', 'tailored-x'])
  })
})

describe('check if still open', () => {
  it('reopens a listed job and notes when it was seen', () => {
    const db = openDb(':memory:')
    addJob(db, 'a', '2026-11-11T10:00:00.000Z')
    markListed(db, 'a', '2026-11-20T10:00:00.000Z')
    expect(get(db, 'a')).toMatchObject({
      closedAt: null,
      lastSeenAt: '2026-11-20T10:00:00.000Z',
    })
  })

  it('closes an unlisted job, keeping an earlier close date', () => {
    const db = openDb(':memory:')
    addJob(db, 'a')
    addJob(db, 'b', '2026-11-11T10:00:00.000Z')
    markUnlisted(db, 'a', '2026-11-20T10:00:00.000Z')
    markUnlisted(db, 'b', '2026-11-20T10:00:00.000Z')
    expect(get(db, 'a')?.closedAt).toBe('2026-11-20T10:00:00.000Z')
    expect(get(db, 'b')?.closedAt).toBe('2026-11-11T10:00:00.000Z')
  })
})
