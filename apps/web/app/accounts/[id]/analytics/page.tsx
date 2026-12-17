import { notFound } from 'next/navigation'
import { listAccounts, sharedDb } from '@shorts/db'
import { ownedAccount } from '@/lib/accounts'
import { AnalyticsView } from '../../../_components/AnalyticsView'

export const dynamic = 'force-dynamic'

export default async function ChannelAnalytics({ params }: { params: Promise<{ id: string }> }) {
  const { uid, account } = await ownedAccount((await params).id)
  if (!account) notFound()
  return (
    <>
      <div className="ph"><div><h1>Analytics</h1><p>How this channel’s posted shorts are doing.</p></div></div>
      <AnalyticsView userId={uid} accounts={await listAccounts(sharedDb(), uid)} only={account.id} />
    </>
  )
}
