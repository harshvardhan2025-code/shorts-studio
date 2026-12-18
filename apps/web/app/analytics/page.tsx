import { accountsOf, currentUser } from '@/lib/accounts'
import { Crumb } from '../_components/Crumb'
import { AnalyticsView } from '../_components/AnalyticsView'

export const dynamic = 'force-dynamic'

export default async function Analytics({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await currentUser()
  return (
    <main className="wrap">
      <Crumb>Analytics · All channels</Crumb>
      <div className="ph" style={{ marginBottom: 14 }}><div><h1>Analytics</h1></div></div>
      <AnalyticsView userId={user.id} accounts={await accountsOf(user.id)} tab={(await searchParams).tab} />
    </main>
  )
}
