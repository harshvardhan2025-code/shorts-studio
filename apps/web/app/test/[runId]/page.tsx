import { notFound } from 'next/navigation'
import { currentUser, youtubeConfig } from '@/lib/accounts'
import { runView } from '@/lib/runs'
import { testLibrary, testSetup } from '@/lib/test-runs'
import { AutoRefresh } from '../../_components/AutoRefresh'
import { RunScreen } from '../../accounts/[id]/runs/[runId]/RunScreen'

export const dynamic = 'force-dynamic'

/** A test run: the same screen as a channel's run, without the schedule step. Shorts are watched and downloaded. */
export default async function TestRun({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params
  const user = await currentUser()
  const view = await runView({ userId: user.id }, runId)
  if (!view) notFound()
  const [items, setup] = await Promise.all([testLibrary(user.id), testSetup(user.id)])
  const remaking = view.shorts.some((s) => s.state === 'remaking')
  return <main className="wrap">{remaking && <AutoRefresh />}<RunScreen key={runId} initial={view} items={items.filter((i) => i.runId === runId)} setup={setup} connected={false} channel="" canConnect={!!youtubeConfig()} /></main>
}
