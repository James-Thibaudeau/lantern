import { useBlocker, useRouter } from '@tanstack/react-router'
import { useMemo, useState } from 'react'

import { moved } from '#/components/ranking/Field'
import { Button, Callout, EmptyState, Notice, PageHeader } from '#/components/ui'
import type { Filter } from '#/pipeline/schema'
import { saveFiltersFn } from '#/server/config-editor'

import { FilterCard } from './FilterCard'
import {
  DraftFiltersSchema,
  adoptSavedIds,
  describeIssues,
  fromFilters,
  matchingJson,
  newFilter,
  toFilters,
  type FilterRow,
} from './form'
import { PreviewPanel } from './PreviewPanel'

type SaveState =
  | { kind: 'saved'; message: string }
  | { kind: 'failed'; conflict: boolean; message: string; issues?: string[] }

/** The filters as the form would save them, so an untouched form isn't "changed". */
function canonicalJson(value: Filter[]): string {
  const parsed = DraftFiltersSchema.safeParse(toFilters(fromFilters(value)))
  return JSON.stringify(parsed.success ? parsed.data : value)
}

export function FiltersEditor({
  loaded,
  onReload,
}: {
  loaded: { value: Filter[]; version: string | null; where: string }
  /** Refetches the saved filters and remounts the editor with them. */
  onReload: () => Promise<void>
}) {
  const router = useRouter()
  const [draft, setDraft] = useState(() => fromFilters(loaded.value))
  const [version, setVersion] = useState(loaded.version)
  const [saved, setSaved] = useState(loaded.value)
  const [savedJson, setSavedJson] = useState(() => canonicalJson(loaded.value))
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<SaveState | null>(null)

  const filters = useMemo(() => toFilters(draft), [draft])
  const parsed = useMemo(() => DraftFiltersSchema.safeParse(filters), [filters])
  const json = parsed.success ? JSON.stringify(parsed.data) : null
  const issues = parsed.success ? [] : describeIssues(parsed.error, draft)
  const dirty = json !== savedJson
  // Read from profiles.json: saving creates filters.json, even without edits.
  const canSave = json !== null && (dirty || version === null) && !saving

  useBlocker({
    shouldBlockFn: () => dirty && !window.confirm('Discard unsaved changes to your filters?'),
    enableBeforeUnload: () => dirty,
  })

  function edit(next: (rows: FilterRow[]) => FilterRow[]) {
    setDraft(next)
    if (result?.kind === 'saved') setResult(null)
  }

  const update = (key: string, patch: Partial<FilterRow>) =>
    edit((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  function discard() {
    setDraft(fromFilters(saved))
    setResult(null)
  }

  async function save() {
    if (!parsed.success || json === null) return
    const snapshot = draft
    const value = parsed.data
    setSaving(true)
    setResult(null)
    try {
      const r = await saveFiltersFn({ data: { value, version } })
      if (r.ok) {
        setVersion(r.version)
        setSaved(value)
        setSavedJson(json)
        setDraft((rows) => adoptSavedIds(rows, snapshot, value))
        setResult({ kind: 'saved', message: r.message })
        await router.invalidate()
      } else {
        setResult({ kind: 'failed', conflict: r.conflict, message: r.message, issues: r.issues })
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setResult({ kind: 'failed', conflict: false, message: `Not saved: ${message}` })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-8">
      <PageHeader
        title="Filters"
        subtitle={`Which jobs come in · saved to ${loaded.where}`}
        actions={
          <>
            {dirty && (
              <Button variant="ghost" disabled={saving} onClick={discard}>
                Discard
              </Button>
            )}
            <Button variant="primary" disabled={!canSave} onClick={() => void save()}>
              {saving ? 'Saving…' : dirty || version === null ? 'Save' : 'Saved'}
            </Button>
          </>
        }
      />

      <p className="mb-4 max-w-3xl text-sm text-muted">
        A job comes in when any enabled filter keeps it: its title has an include phrase and none of
        that filter’s exclude phrases, and its location is one the filter allows. Phrases are whole
        words, ignoring case.
      </p>

      {version === null && (
        <p className="mb-4 text-sm text-muted">
          Read from profiles.json (the old name). Saving creates filters.json; profiles.json is left
          as it is.
        </p>
      )}
      {result?.kind === 'saved' && (
        <div className="mb-4">
          <Notice ok>{result.message}</Notice>
        </div>
      )}
      {result?.kind === 'failed' && result.conflict && (
        <Callout tone="warning">
          <p className="whitespace-pre-line">{result.message}</p>
          <p className="mt-2 flex flex-wrap items-center gap-2">
            Reload to get the latest version (your changes here will be lost).
            <Button size="sm" onClick={() => void onReload()}>
              Reload
            </Button>
          </p>
        </Callout>
      )}
      {result?.kind === 'failed' && !result.conflict && (
        <Callout tone="error">
          <p className="whitespace-pre-line">{result.message}</p>
          {result.issues && result.issues.length > 0 && (
            <ul className="mt-1 list-disc pl-5">
              {result.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          )}
        </Callout>
      )}
      {issues.length > 0 && (
        <Callout tone="warning">
          <p>Fix these before saving:</p>
          <ul className="mt-1 list-disc pl-5">
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </Callout>
      )}

      <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_24rem] xl:gap-8">
        <div className="min-w-0">
          {draft.length === 0 ? (
            <EmptyState title="No filters">Add one, or no jobs come in.</EmptyState>
          ) : (
            <ol className="space-y-4">
              {draft.map((row, i) => (
                <FilterCard
                  key={row.key}
                  row={row}
                  index={i}
                  savedAs={filters[i]?.id ?? ''}
                  move={{
                    up: i > 0 ? () => edit((rows) => moved(rows, i, -1)) : null,
                    down: i < draft.length - 1 ? () => edit((rows) => moved(rows, i, 1)) : null,
                  }}
                  onChange={(patch) => update(row.key, patch)}
                  onDelete={() => edit((rows) => rows.filter((r) => r.key !== row.key))}
                />
              ))}
            </ol>
          )}
          <div className="mt-4">
            <Button onClick={() => edit((rows) => [...rows, newFilter()])}>Add filter</Button>
          </div>
        </div>
        <aside className="mt-8 self-start xl:sticky xl:top-6 xl:mt-0 xl:max-h-[calc(100dvh-3rem)] xl:overflow-y-auto">
          <PreviewPanel
            value={parsed.success ? parsed.data : null}
            matching={parsed.success ? matchingJson(parsed.data) : null}
            issues={issues}
          />
        </aside>
      </div>
    </div>
  )
}
