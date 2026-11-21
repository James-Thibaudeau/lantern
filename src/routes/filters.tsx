import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'

import { FiltersEditor } from '#/components/filters/FiltersEditor'
import { Callout, PageHeader } from '#/components/ui'
import { getFiltersForEdit } from '#/server/config-editor'

export const Route = createFileRoute('/filters')({
  loader: () => getFiltersForEdit(),
  // The editor keeps its own draft; Reload fetches the file itself.
  staleTime: Infinity,
  shouldReload: false,
  head: () => ({ meta: [{ title: 'Filters · Lantern' }] }),
  component: FiltersPage,
})

function FiltersPage() {
  const first = Route.useLoaderData()
  // Reload (after a conflict) reads the file again and starts the editor over from it.
  const [{ data, generation }, setState] = useState({ data: first, generation: 0 })

  async function reload() {
    const fresh = await getFiltersForEdit()
    setState((s) => ({ data: fresh, generation: s.generation + 1 }))
  }

  if (!data.ok) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-8">
        <PageHeader title="Filters" subtitle="Which jobs come in" />
        <Callout tone="error">
          <p className="whitespace-pre-line">{data.message}</p>
        </Callout>
      </div>
    )
  }
  return <FiltersEditor key={generation} loaded={data} onReload={reload} />
}
