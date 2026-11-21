import { useId } from 'react'

import { Field, RowActions } from '#/components/ranking/Field'
import { inputClass } from '#/components/ui'
import { ELIGIBILITY, ELIGIBILITY_LABEL, type Eligibility } from '#/pipeline/schema'

import { filterName, type FilterRow } from './form'

function Locations({
  allowed,
  onChange,
}: {
  allowed: Eligibility[]
  onChange: (allowed: Eligibility[]) => void
}) {
  return (
    <fieldset className="mt-3 min-w-0">
      <legend className="mb-1 block text-xs font-medium text-muted">Allowed locations</legend>
      <div className="grid gap-x-4 gap-y-1 @sm:grid-cols-2 @2xl:grid-cols-3">
        {ELIGIBILITY.map((e) => (
          <label key={e} className="flex min-w-0 items-center gap-2 py-0.5 text-sm">
            <input
              type="checkbox"
              checked={allowed.includes(e)}
              onChange={(ev) =>
                onChange(ev.target.checked ? [...allowed, e] : allowed.filter((a) => a !== e))
              }
              className="size-4 shrink-0 accent-accent-600"
            />
            <span className="min-w-0">{ELIGIBILITY_LABEL[e]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function FilterCard({
  row,
  index,
  savedAs,
  move,
  onChange,
  onDelete,
}: {
  row: FilterRow
  index: number
  /** The id this filter will be saved with (made from the label while it's new). */
  savedAs: string
  move: { up: (() => void) | null; down: (() => void) | null }
  onChange: (patch: Partial<FilterRow>) => void
  onDelete: () => void
}) {
  const switchId = useId()
  const name = filterName(row, index)

  return (
    <li
      className={`@container rounded-xl border border-line p-4 ${row.enabled ? 'bg-surface' : 'bg-sunken'}`}
    >
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <Field label="Label" className="flex-1 basis-48">
          {(id) => (
            <input
              id={id}
              value={row.label}
              placeholder={row.id ?? 'New filter'}
              onChange={(e) => onChange({ label: e.target.value })}
              className={`${inputClass} w-full`}
            />
          )}
        </Field>
        <div className="flex h-8 items-center gap-2">
          <input
            id={switchId}
            type="checkbox"
            role="switch"
            aria-checked={row.enabled}
            checked={row.enabled}
            onChange={(e) => onChange({ enabled: e.target.checked })}
            className="size-4 accent-accent-600"
          />
          <label htmlFor={switchId} className="text-sm">
            On
          </label>
        </div>
      </div>
      <p className="mt-1 text-xs break-all text-muted">
        {row.id === null ? <>New · saved with id {savedAs}</> : <>id {row.id}</>}
        {!row.enabled && ' · off: lets nothing in'}
      </p>

      <div className="mt-3 grid gap-3 @lg:grid-cols-2">
        <Field label="Include phrases, separated by commas">
          {(id) => (
            <input
              id={id}
              value={row.include}
              placeholder="software engineer, frontend"
              onChange={(e) => onChange({ include: e.target.value })}
              className={`${inputClass} w-full`}
            />
          )}
        </Field>
        <Field label="Exclude phrases, separated by commas">
          {(id) => (
            <input
              id={id}
              value={row.exclude}
              placeholder="intern, manager"
              onChange={(e) => onChange({ exclude: e.target.value })}
              className={`${inputClass} w-full`}
            />
          )}
        </Field>
      </div>

      <Locations allowed={row.allowed} onChange={(allowed) => onChange({ allowed })} />

      <div className="mt-3 border-t border-line pt-3">
        <RowActions name={name} move={move} onDelete={onDelete} />
      </div>
    </li>
  )
}
