import { notFound } from 'next/navigation'
import { currentUser, youtubeConfig } from '@/lib/accounts'
import { runView } from '@/lib/runs'
import { testLibrary, testSetup } from '@/lib/test-runs'
import { AutoRefresh } from '../../_components/AutoRefresh'
import { RunScreen } from '../../accounts/[id]/runs/[runId]/RunScreen'
import { DiscoveryScreen } from './DiscoveryScreen'

export const dynamic = 'force-dynamic'

/** A test run: the same screen as a channel's run, without the schedule step. Shorts are watched and downloaded. */
export default async function TestRun({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params
  const user = await currentUser()
  const view = await runView({ userId: user.id }, runId)
  if (!view) notFound()
  // Until the first short starts, the two-panel discovery screen shows the agent's work and the topics; then the run screen.
  const inDiscovery = view.status === 'running' && !!view.discovery && (view.discovery.awaiting || view.shorts.every((s) => s.state === 'queued' || s.state === 'not_made'))
  if (inDiscovery) return <main className="wrap"><DiscoveryScreen key={runId} initial={view} /></main>
  const [items, setup] = await Promise.all([testLibrary(user.id), testSetup(user.id)])
  const remaking = view.shorts.some((s) => s.state === 'remaking')
  return <main className="wrap">{remaking && <AutoRefresh />}<RunScreen key={runId} initial={view} items={items.filter((i) => i.runId === runId)} setup={setup} connected={false} channel="" canConnect={!!youtubeConfig()} /></main>
}
