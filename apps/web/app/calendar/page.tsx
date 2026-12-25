import { redirect } from 'next/navigation'
import { accountsOf, currentUser } from '@/lib/accounts'
import { Crumb } from '../_components/Crumb'
import { CalendarView, type CalendarQuery } from '../_components/CalendarView'

export const dynamic = 'force-dynamic'

export default async function Calendar({ searchParams }: { searchParams: Promise<CalendarQuery> }) {
  const user = await currentUser()
  const accounts = await accountsOf(user.id)
  // Posts belong to channels: nothing to show before one is linked (the link is hidden too).
  if (!accounts.length) redirect('/')
  return (
    <main className="wrap">
      <Crumb>All channels</Crumb>
      <div className="ph" style={{ marginBottom: 8 }}><div><h1>Calendar</h1></div></div>
      <CalendarView userId={user.id} accounts={accounts} base="/calendar" query={await searchParams} />
    </main>
  )
}
