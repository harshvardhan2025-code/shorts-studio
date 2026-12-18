import { notFound } from 'next/navigation'
import { listAccounts, sharedDb } from '@shorts/db'
import { ownedAccount } from '@/lib/accounts'
import { Crumb } from '../../../_components/Crumb'
import { CalendarView, type CalendarQuery } from '../../../_components/CalendarView'

export const dynamic = 'force-dynamic'

export default async function ChannelCalendar({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<CalendarQuery> }) {
  const { uid, account } = await ownedAccount((await params).id)
  if (!account) notFound()
  return (
    <>
      <Crumb>{account.title} · Calendar</Crumb>
      <div className="ph" style={{ marginBottom: 8 }}><div><h1>Calendar</h1></div></div>
      <CalendarView userId={uid} accounts={await listAccounts(sharedDb(), uid)} only={account.id} base={`/accounts/${account.id}/calendar`} query={await searchParams} />
    </>
  )
}
