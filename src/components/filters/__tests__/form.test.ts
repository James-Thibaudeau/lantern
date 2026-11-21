import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { FilterSchema, type Filter } from '#/pipeline/schema'

import {
  DEFAULT_ALLOWED,
  DraftFiltersSchema,
  adoptSavedIds,
  describeIssues,
  fromFilters,
  matchingJson,
  newFilter,
  parsePhrases,
  slugify,
  toFilters,
  uniqueId,
  type FilterRow,
} from '../form'

const example: Filter[] = FilterSchema.array().parse(
  JSON.parse(
    readFileSync(join(process.cwd(), 'runner-template/config/filters.example.json'), 'utf8'),
  ),
)

function issuesFor(rows: FilterRow[]): string[] {
  const parsed = DraftFiltersSchema.safeParse(toFilters(rows))
  return parsed.success ? [] : describeIssues(parsed.error, rows)
}

describe('parsePhrases', () => {
  it('splits on commas, trims and drops empties', () => {
    expect(parsePhrases(' frontend, full stack ,, co-op, ')).toEqual([
      'frontend',
      'full stack',
      'co-op',
    ])
    expect(parsePhrases('  ')).toEqual([])
  })
})

describe('fromFilters / toFilters', () => {
  it('round-trips the example filters', () => {
    expect(example.length).toBeGreaterThan(0)
    expect(DraftFiltersSchema.parse(toFilters(fromFilters(example)))).toEqual(example)
  })

  it('round-trips a label, and drops an emptied one', () => {
    const rows = fromFilters([{ ...example[0], label: 'Software' }])
    expect(rows[0].label).toBe('Software')
    expect(toFilters(rows)[0].label).toBe('Software')
    rows[0].label = '  '
    expect(toFilters(rows)[0]).not.toHaveProperty('label')
  })

  it('saves allowed locations in the usual order, however they were ticked', () => {
    const rows = fromFilters(example)
    rows[0].allowed = ['unknown', 'canada_onsite']
    expect(toFilters(rows)[0].allowedEligibility).toEqual(['canada_onsite', 'unknown'])
  })
})

describe('ids', () => {
  it('slugifies labels', () => {
    expect(slugify('Frontend / Web Platform!')).toBe('frontend-web-platform')
    expect(slugify('  --Staff Eng--  ')).toBe('staff-eng')
    expect(slugify('***')).toBe('filter')
  })

  it('appends -2, -3… to make an id unique', () => {
    expect(uniqueId('a', new Set())).toBe('a')
    expect(uniqueId('a', new Set(['a']))).toBe('a-2')
    expect(uniqueId('a', new Set(['a', 'a-2']))).toBe('a-3')
  })

  it('makes a new filter’s id from its label, unique among the others', () => {
    const rows = [
      ...fromFilters(example),
      { ...newFilter(), label: 'Software Engineer', include: 'staff' },
      { ...newFilter(), label: 'Software engineer!', include: 'principal' },
      { ...newFilter(), include: 'web' },
    ]
    const ids = toFilters(rows).map((f) => f.id)
    expect(ids).toEqual([
      'software-engineer',
      'software-engineer-2',
      'software-engineer-3',
      'new-filter',
    ])
  })

  it('keeps an existing filter’s id when its label changes', () => {
    const rows = fromFilters(example)
    rows[0].label = 'Something else entirely'
    expect(toFilters(rows)[0].id).toBe(example[0].id)
  })

  it('a new id taken by an existing filter later in the list is still avoided', () => {
    const rows = [{ ...newFilter(), label: 'Software engineer' }, ...fromFilters(example)]
    expect(toFilters(rows).map((f) => f.id)).toEqual(['software-engineer-2', 'software-engineer'])
  })

  it('after saving, a new filter keeps the id it was saved with when renamed', () => {
    const rows = [...fromFilters(example), { ...newFilter(), label: 'Data', include: 'data' }]
    const saved = DraftFiltersSchema.parse(toFilters(rows))
    const adopted = adoptSavedIds(rows, rows, saved)
    expect(adopted[1].id).toBe('data')
    adopted[1].label = 'Data platform'
    expect(toFilters(adopted)[1].id).toBe('data')
  })
})

describe('newFilter', () => {
  it('starts on, empty, with the Canada-friendly locations', () => {
    const f = newFilter()
    expect(f).toMatchObject({
      id: null,
      label: 'New filter',
      enabled: true,
      include: '',
      exclude: '',
    })
    expect(f.allowed).toEqual(DEFAULT_ALLOWED)
  })
})

describe('validation', () => {
  it('accepts the example', () => {
    expect(issuesFor(fromFilters(example))).toEqual([])
  })

  it('needs at least one filter turned on', () => {
    const rows = fromFilters(example)
    for (const r of rows) r.enabled = false
    expect(issuesFor(rows)).toEqual(['Turn on at least one filter, or no jobs come in'])
  })

  it('needs at least one filter', () => {
    expect(issuesFor([])).toEqual(['Add at least one filter'])
  })

  it('needs an include phrase', () => {
    const rows = [...fromFilters(example), { ...newFilter(), label: 'Web', include: ' , ' }]
    expect(issuesFor(rows)).toEqual([
      'Filter 2 “Web”, include phrases: add at least one phrase (separate them with commas)',
    ])
  })

  it('needs at least one location', () => {
    const rows = fromFilters(example)
    rows[0].allowed = []
    expect(issuesFor(rows)).toEqual([
      `Filter 1 (${example[0].id}), allowed locations: tick at least one location`,
    ])
  })

  it('reports duplicate ids', () => {
    const rows = fromFilters([example[0], example[0]])
    expect(issuesFor(rows)).toEqual([
      `Filter 2 (${example[0].id}), id: Duplicate id "${example[0].id}"`,
    ])
  })
})

describe('matchingJson', () => {
  it('ignores labels and ids but not phrases or locations', () => {
    const rows = fromFilters(example)
    const before = matchingJson(toFilters(rows))
    rows[0].label = 'Renamed'
    expect(matchingJson(toFilters(rows))).toBe(before)
    rows[0].exclude += ', staff'
    expect(matchingJson(toFilters(rows))).not.toBe(before)
  })
})
