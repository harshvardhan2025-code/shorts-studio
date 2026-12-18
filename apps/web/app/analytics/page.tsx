import { accountsOf, currentUser } from '@/lib/accounts'
import { AnalyticsView } from '../_components/AnalyticsView'

export const dynamic = 'force-dynamic'

export default async function Analytics() {
  const user = await currentUser()
  return (
    <main className="wrap">
      <div className="ph"><div><h1>Analytics</h1><p>How your posted shorts are doing, across all channels.</p></div></div>
      <AnalyticsView userId={user.id} accounts={await accountsOf(user.id)} />
    </main>
  )
}
