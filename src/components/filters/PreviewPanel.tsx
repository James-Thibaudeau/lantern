import { useState } from 'react'

import { Badge, Button, Notice, SectionTitle } from '#/components/ui'
import type { FilterComparison } from '#/pipeline/filter-preview'
import { previewFiltersFn } from '#/server/config-editor'

// "Check against live boards": an explicit button, because it fetches every watchlist board
// (about 30 seconds). The result remembers which draft it was for, so edits mark it stale.

type PreviewReply = Awaited<ReturnType<typeof previewFiltersFn>>
type CheckState = { for: string } & ({ reply: PreviewReply } | { error: string })
type PreviewJob = FilterComparison['added'][number]

const UP = 'text-emerald-700 dark:text-emerald-400'
const DOWN = 'text-red-700 dark:text-red-400'

function IssueList({ issues }: { issues: string[] }) {
  return (
    <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-red-700 dark:text-red-400">
      {issues.map((issue) => (
        <li key={issue}>{issue}</li>
      ))}
    </ul>
  )
}

function JobList({
  title,
  jobs,
  count,
  tone,
}: {
  title: string
  jobs: PreviewJob[]
  count: number
  tone: string
}) {
  return (
    <section className="mt-4">
      <h3 className={`text-xs font-medium tracking-wide uppercase ${tone}`}>{title}</h3>
      {count === 0 ? (
        <p className="mt-1 text-sm text-muted">None.</p>
      ) : (
        <ul className="divide-y divide-line">
          {jobs.map((j, i) => (
            // A fixed list from one reply, and two postings can share title, company and place.
            // oxlint-disable-next-line react/no-array-index-key
            <li key={i} className="py-1.5 text-sm break-words">
              <span className="font-medium">{j.title}</span>
              <span className="text-muted">
                {' '}
                · {j.company}
                {j.locationText && ` · ${j.locationText}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {count > jobs.length && (
        <p className="mt-1 text-sm text-muted">and {count - jobs.length} more</p>
      )}
    </section>
  )
}

function Comparison({ comparison: c }: { comparison: FilterComparison }) {
  return (
    <>
      <p className="text-2xl font-semibold tabular-nums">
        {c.before} → {c.after} jobs
      </p>
      <p className="text-sm text-muted">
        of {c.total} on your watchlist’s boards now (saved filters → these)
      </p>
      {c.addedCount === 0 && c.droppedCount === 0 ? (
        <p className="mt-4 text-sm text-muted">No change: the same jobs come in.</p>
      ) : (
        <>
          <JobList
            title={`Would come in (+${c.addedCount})`}
            jobs={c.added}
            count={c.addedCount}
            tone={UP}
          />
          <JobList
            title={`Would drop (−${c.droppedCount})`}
            jobs={c.dropped}
            count={c.droppedCount}
            tone={DOWN}
          />
        </>
      )}
    </>
  )
}

function Result({ state }: { state: CheckState }) {
  if ('error' in state) return <Notice ok={false}>Couldn’t check: {state.error}</Notice>
  const { reply } = state
  if (reply.ok) return <Comparison comparison={reply.comparison} />
  return (
    <>
      <Notice ok={false}>{reply.message}</Notice>
      {reply.issues && reply.issues.length > 0 && <IssueList issues={reply.issues} />}
    </>
  )
}

/**
 * `value` is the valid draft (null while `issues` lists what's wrong); `matching` identifies
 * what in it decides which jobs come in, so a result for a different draft shows as stale.
 */
export function PreviewPanel({
  value,
  matching,
  issues,
}: {
  value: unknown
  matching: string | null
  issues: string[]
}) {
  const [state, setState] = useState<CheckState | null>(null)
  const [running, setRunning] = useState(false)
  const stale = state !== null && state.for !== matching

  async function check() {
    if (matching === null) return
    const forDraft = matching
    setRunning(true)
    try {
      const reply = await previewFiltersFn({ data: { value } })
      setState({ for: forDraft, reply })
    } catch (err) {
      setState({ for: forDraft, error: err instanceof Error ? err.message : String(err) })
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <SectionTitle>Check against live boards</SectionTitle>
      <p className="-mt-1 text-sm text-muted">
        Fetches your watchlist’s boards now (about 30 seconds). Nothing is saved.
      </p>
      <div className="mt-3">
        <Button disabled={matching === null || running} onClick={() => void check()}>
          {running ? 'Checking…' : 'Check'}
        </Button>
      </div>

      {matching === null ? (
        <div className="mt-4">
          <p className="text-sm text-muted">Fix these to check the filters:</p>
          <IssueList issues={issues} />
        </div>
      ) : (
        state && (
          <div className="mt-4">
            {stale && (
              <p className="mb-2">
                <Badge tone="warning">Out of date — check again</Badge>
              </p>
            )}
            <div className={`transition-opacity ${stale || running ? 'opacity-60' : ''}`}>
              <Result state={state} />
            </div>
          </div>
        )
      )}
    </div>
  )
}
