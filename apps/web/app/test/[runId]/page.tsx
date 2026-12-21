import { notFound } from 'next/navigation'
import { currentUser, youtubeConfig } from '@/lib/accounts'
import { testRunView } from '@/lib/test-runs'
import { testSetup } from '@/lib/test-runs'
import { TestRunScreen } from './TestRunScreen'

export const dynamic = 'force-dynamic'

/** A test run: shorts made from today's trends before any channel is linked. Watch and download only. */
export default async function TestRun({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params
  const user = await currentUser()
  const view = await testRunView(user.id, runId)
  if (!view) notFound()
  return <TestRunScreen key={runId} view={view} setup={await testSetup(user.id)} canConnect={!!youtubeConfig()} />
}
