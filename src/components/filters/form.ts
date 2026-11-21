import { z } from 'zod'

import { ELIGIBILITY, FilterSchema, type Eligibility, type Filter } from '#/pipeline/schema'

// The filters editor's form state, and the pure conversions to and from Filter[]. Phrases are
// kept as the raw text being typed, so a trailing comma doesn't vanish; they're converted (and
// validated with DraftFiltersSchema) on every change.

export interface FilterRow {
  /** Stable React key; never saved. */
  key: string
  /**
   * The saved id, which never changes (it's recorded on jobs). Null for a filter added here and
   * not saved yet: its id is made from the label when saving.
   */
  id: string | null
  /** Empty means no label (the app shows the id). */
  label: string
  enabled: boolean
  /** Comma-separated. */
  include: string
  /** Comma-separated. */
  exclude: string
  allowed: Eligibility[]
}

/** What the draft filters look like before parsing (titleExclude has a default). */
export type FilterInput = z.input<typeof FilterSchema>

/**
 * The same rules filters.json is saved with (FiltersSchema in src/server/config-editing.ts,
 * which is server-only): at least one filter, at least one turned on, unique ids.
 */
export const DraftFiltersSchema = z
  .array(FilterSchema)
  .min(1, 'Add at least one filter')
  .superRefine((filters, ctx) => {
    if (filters.length > 0 && !filters.some((f) => f.enabled)) {
      ctx.addIssue({ code: 'custom', message: 'Turn on at least one filter, or no jobs come in' })
    }
    const seen = new Set<string>()
    for (const [i, f] of filters.entries()) {
      if (seen.has(f.id)) {
        ctx.addIssue({ code: 'custom', path: [i, 'id'], message: `Duplicate id "${f.id}"` })
      }
      seen.add(f.id)
    }
  })

let lastKey = 0
export const newKey = () => `filter-${++lastKey}`

export const DEFAULT_ALLOWED: Eligibility[] = [
  'canada_onsite',
  'canada_hybrid',
  'remote_canada_ok',
  'unknown',
]

export const newFilter = (): FilterRow => ({
  key: newKey(),
  id: null,
  label: 'New filter',
  enabled: true,
  include: '',
  exclude: '',
  allowed: [...DEFAULT_ALLOWED],
})

/** "react, next.js ,, nextjs" → ["react", "next.js", "nextjs"] */
export function parsePhrases(text: string): string[] {
  return text
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p !== '')
}

/** "Frontend / Web Platform!" → "frontend-web-platform"; "filter" when nothing is left. */
export function slugify(label: string): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug || 'filter'
}

/** `base`, or `base-2`, `base-3`… whichever isn't taken yet. */
export function uniqueId(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base
  let n = 2
  while (taken.has(`${base}-${n}`)) n++
  return `${base}-${n}`
}

/** Allowed locations in ELIGIBILITY order, so the order of ticking doesn't matter. */
export function sortedEligibility(allowed: readonly Eligibility[]): Eligibility[] {
  return ELIGIBILITY.filter((e) => allowed.includes(e))
}

export function fromFilters(filters: Filter[]): FilterRow[] {
  return filters.map((f) => ({
    key: newKey(),
    id: f.id,
    label: f.label ?? '',
    enabled: f.enabled,
    include: f.titleInclude.join(', '),
    exclude: f.titleExclude.join(', '),
    allowed: sortedEligibility(f.allowedEligibility),
  }))
}

/**
 * The form as filters, ready for DraftFiltersSchema.safeParse. Existing filters keep their id;
 * new ones get one made from their label, unique among all the others.
 */
export function toFilters(rows: FilterRow[]): FilterInput[] {
  const taken = new Set(rows.flatMap((r) => (r.id === null ? [] : [r.id])))
  return rows.map((r) => {
    let id = r.id
    if (id === null) {
      id = uniqueId(slugify(r.label), taken)
      taken.add(id)
    }
    const label = r.label.trim()
    return {
      id,
      ...(label !== '' && { label }),
      enabled: r.enabled,
      titleInclude: parsePhrases(r.include),
      titleExclude: parsePhrases(r.exclude),
      allowedEligibility: sortedEligibility(r.allowed),
    }
  })
}

/**
 * After a save: the rows that were new take the ids they were saved with, so renaming them
 * later keeps the id. `snapshot` is the rows as they were saved and `saved` what was saved, in
 * the same order; `rows` may have changed since (rows added or removed while saving stay as
 * they are).
 */
export function adoptSavedIds(
  rows: FilterRow[],
  snapshot: FilterRow[],
  saved: readonly { id: string }[],
): FilterRow[] {
  const ids = new Map(snapshot.map((r, i) => [r.key, saved[i]?.id] as const))
  return rows.map((r) => {
    const id = ids.get(r.key)
    return r.id === null && id !== undefined ? { ...r, id } : r
  })
}

/** Only what decides which jobs come in (not ids or labels), to tell whether a check is stale. */
export function matchingJson(filters: readonly FilterInput[]): string {
  return JSON.stringify(
    filters.map((f) => [f.enabled, f.titleInclude, f.titleExclude ?? [], f.allowedEligibility]),
  )
}

const FIELD_NAME: Record<string, string> = {
  id: 'id',
  label: 'label',
  titleInclude: 'include phrases',
  titleExclude: 'exclude phrases',
  allowedEligibility: 'allowed locations',
}

/** "Filter 2 “Frontend”" (or "Filter 2 (frontend)" without a label). */
export function filterName(row: FilterRow | undefined, index: number): string {
  const label = row?.label.trim()
  if (label) return `Filter ${index + 1} “${label}”`
  return row?.id ? `Filter ${index + 1} (${row.id})` : `Filter ${index + 1}`
}

function what(issue: z.ZodError['issues'][number]): string {
  const [, field] = issue.path
  if (field === 'titleInclude') return 'add at least one phrase (separate them with commas)'
  if (field === 'allowedEligibility') return 'tick at least one location'
  if (field === 'label') return 'needs a label'
  return issue.message
}

/** Readable validation messages, e.g. "Filter 2 “Frontend”, include phrases: add at least one…". */
export function describeIssues(error: z.ZodError, rows: FilterRow[]): string[] {
  const messages = error.issues.map((issue) => {
    const [index, field] = issue.path
    if (typeof index !== 'number') return issue.message
    const fieldName = typeof field === 'string' ? (FIELD_NAME[field] ?? field) : undefined
    const where = [filterName(rows[index], index), fieldName].filter(Boolean).join(', ')
    return `${where}: ${what(issue)}`
  })
  return [...new Set(messages)]
}
