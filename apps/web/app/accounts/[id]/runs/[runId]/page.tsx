import { notFound } from 'next/navigation'
import { ownedAccount } from '@/lib/accounts'
import { library } from '@/lib/library'
import { runView } from '@/lib/runs'
import { runSetup } from '@/lib/setup'
import { AutoRefresh } from '../../../../_components/AutoRefresh'
import { RunScreen } from './RunScreen'

export const dynamic = 'force-dynamic'

export default async function Run({ params }: { params: Promise<{ id: string; runId: string }> }) {
  const { id, runId } = await params
  const { uid, account } = await ownedAccount(id)
  if (!account) notFound()
  const view = await runView(account.id, runId)
  if (!view) notFound()
  const [items, setup] = await Promise.all([library(account), runSetup(uid, account)])
  // A short being remade finishes in the background: keep the page fresh until it does.
  const remaking = view.shorts.some((s) => s.state === 'remaking')
  return <>{remaking && <AutoRefresh />}<RunScreen key={runId} initial={view} items={items.filter((i) => i.runId === runId)} setup={setup} connected={account.status === 'connected'} channel={account.title} /></>
}
