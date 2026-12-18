import { notFound } from 'next/navigation'
import { ownedAccount } from '@/lib/accounts'
import { library } from '@/lib/library'
import { runView } from '@/lib/runs'
import { runSetup } from '@/lib/setup'
import { RunScreen } from './RunScreen'

export const dynamic = 'force-dynamic'

export default async function Run({ params }: { params: Promise<{ id: string; runId: string }> }) {
  const { id, runId } = await params
  const { uid, account } = await ownedAccount(id)
  if (!account) notFound()
  const view = await runView(account.id, runId)
  if (!view) notFound()
  const [items, setup] = await Promise.all([library(account), runSetup(uid, account)])
  return <RunScreen key={runId} initial={view} items={items.filter((i) => i.runId === runId)} setup={setup} connected={account.status === 'connected'} channel={account.title} />
}
