import { notFound } from 'next/navigation'
import { listAccounts, sharedDb } from '@shorts/db'
import { ownedAccount } from '@/lib/accounts'
import { Crumb } from '../../../_components/Crumb'
import { AnalyticsView } from '../../../_components/AnalyticsView'

export const dynamic = 'force-dynamic'

export default async function ChannelAnalytics({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { uid, account } = await ownedAccount((await params).id)
  if (!account) notFound()
  return (
    <>
      <Crumb>Analytics · {account.title}</Crumb>
      <div className="ph" style={{ marginBottom: 14 }}><div><h1>Analytics</h1></div></div>
      <AnalyticsView userId={uid} accounts={await listAccounts(sharedDb(), uid)} only={account.id} tab={(await searchParams).tab} />
    </>
  )
}
