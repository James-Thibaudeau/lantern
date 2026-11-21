import { describe, expect, it } from 'vitest'

import type { SourceAdapter } from '../adapters'
import type { HttpClient } from '../http'
import { findListing } from '../listing'
import type { Company, Job } from '../schema'

const company: Company = { name: 'Acme', ats: 'ashby', slug: 'acme' }
const http = {} as HttpClient
const ctx = { http, searchTerms: [], maxDetailCalls: 50 }

function adapter(ids: string[], complete = true): SourceAdapter {
  return {
    id: 'ashby',
    fetch: () => Promise.resolve({ raw: ids, complete }),
    normalize: (raw) =>
      raw === 'bad'
        ? { ok: false, error: 'bad posting' }
        : { ok: true, job: { id: raw as string, title: `Job ${String(raw)}` } as Job },
  }
}

describe('findListing', () => {
  it('finds the job on the board', async () => {
    const r = await findListing(adapter(['bad', 'a', 'b']), company, 'b', ctx)
    expect(r).toMatchObject({ listed: true, job: { id: 'b', title: 'Job b' } })
  })

  it('reports a missing job, and whether the whole board was read', async () => {
    expect(await findListing(adapter(['a', 'bad']), company, 'z', ctx)).toEqual({
      listed: false,
      complete: true,
      total: 2,
    })
    expect(await findListing(adapter(['a'], false), company, 'z', ctx)).toMatchObject({
      listed: false,
      complete: false,
    })
  })

  it('lets fetch errors through', async () => {
    const failing: SourceAdapter = {
      ...adapter([]),
      fetch: () => Promise.reject(new Error('HTTP 503')),
    }
    await expect(findListing(failing, company, 'a', ctx)).rejects.toThrow('HTTP 503')
  })
})
