import { redirect } from 'next/navigation'
import { accountsOf, currentUser } from '@/lib/accounts'
import { Crumb } from '../_components/Crumb'
import { AnalyticsView } from '../_components/AnalyticsView'

export const dynamic = 'force-dynamic'

export default async function Analytics({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await currentUser()
  const accounts = await accountsOf(user.id)
  // Nothing to measure before a channel is linked (the link is hidden too).
  if (!accounts.length) redirect('/')
  return (
    <main className="wrap">
      <Crumb>Analytics · All channels</Crumb>
      <div className="ph" style={{ marginBottom: 14 }}><div><h1>Analytics</h1></div></div>
      <AnalyticsView userId={user.id} accounts={accounts} tab={(await searchParams).tab} />
    </main>
  )
}
