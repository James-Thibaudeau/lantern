import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { loadFilters, saveFilters } from '../config-editing'

// Saving filters to a local config folder (LANTERN_CONFIG_DIR).

const companies = '[\n  { "name": "Acme", "ats": "ashby", "slug": "acme" }\n]\n'
const filter = {
  id: 'fe',
  enabled: true,
  titleInclude: ['frontend'],
  titleExclude: [],
  allowedEligibility: ['remote_canada_ok'],
}

describe('filters', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'lantern-filters-'))
    process.env.LANTERN_CONFIG_DIR = dir
    await writeFile(join(dir, 'companies.json'), companies)
  })
  afterEach(async () => {
    delete process.env.LANTERN_CONFIG_DIR
    await rm(dir, { recursive: true, force: true })
  })

  it('edits the old profiles.json, and saving creates filters.json beside it', async () => {
    await writeFile(join(dir, 'profiles.json'), JSON.stringify([filter]))
    const loaded = await loadFilters()
    expect(loaded).toMatchObject({ ok: true, version: null, value: [filter] })

    const saved = await saveFilters([{ ...filter, label: 'Frontend' }], null)
    expect(saved.ok).toBe(true)
    const written = JSON.parse(await readFile(join(dir, 'filters.json'), 'utf8')) as unknown
    expect(written).toEqual([{ ...filter, label: 'Frontend' }])
    // profiles.json is left alone, for runners still on the old code.
    expect(JSON.parse(await readFile(join(dir, 'profiles.json'), 'utf8'))).toEqual([filter])
    expect(await loadFilters()).toMatchObject({ ok: true, value: [{ label: 'Frontend' }] })
  })

  it('rejects filters that would let nothing in, or that repeat an id', async () => {
    const off = await saveFilters([{ ...filter, enabled: false }], null)
    expect(off).toMatchObject({
      ok: false,
      issues: [expect.stringContaining('Turn on at least one')],
    })
    const dup = await saveFilters([filter, filter], null)
    expect(dup).toMatchObject({ ok: false, issues: [expect.stringContaining('Duplicate id')] })
    const empty = await saveFilters([{ ...filter, titleInclude: [] }], null)
    expect(empty.ok).toBe(false)
  })
})
