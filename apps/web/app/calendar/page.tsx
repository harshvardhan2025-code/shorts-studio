import { listAccounts, sharedDb } from '@shorts/db'
import { currentUser } from '@/lib/accounts'
import { CalendarView, type CalendarQuery } from '../_components/CalendarView'

export const dynamic = 'force-dynamic'

export default async function Calendar({ searchParams }: { searchParams: Promise<CalendarQuery> }) {
  const user = await currentUser()
  return (
    <main className="wrap">
      <div className="ph"><div><h1>Calendar</h1><p>What is going out and what has been posted, across all channels.</p></div></div>
      <CalendarView userId={user.id} accounts={await listAccounts(sharedDb(), user.id)} base="/calendar" query={await searchParams} />
    </main>
  )
}
