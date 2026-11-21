import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'

import { CriteriaEditor } from '#/components/ranking/CriteriaEditor'
import { Callout, PageHeader } from '#/components/ui'
import { getCriteriaForEdit } from '#/server/config-editor'

export const Route = createFileRoute('/ranking')({
  loader: () => getCriteriaForEdit(),
  // The editor keeps its own draft; Reload fetches the file itself.
  staleTime: Infinity,
  shouldReload: false,
  head: () => ({ meta: [{ title: 'Ranking · Lantern' }] }),
  component: RankingPage,
})

function RankingPage() {
  const first = Route.useLoaderData()
  // Reload (after a conflict) reads the file again and starts the editor over from it.
  const [{ data, generation }, setState] = useState({ data: first, generation: 0 })

  async function reload() {
    const fresh = await getCriteriaForEdit()
    setState((s) => ({ data: fresh, generation: s.generation + 1 }))
  }

  if (!data.ok) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-8">
        <PageHeader title="Ranking" subtitle="How jobs are scored" />
        <Callout tone="error">
          <p className="whitespace-pre-line">{data.message}</p>
        </Callout>
      </div>
    )
  }
  return <CriteriaEditor key={generation} loaded={data} onReload={reload} />
}
