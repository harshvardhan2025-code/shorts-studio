import { NextResponse } from 'next/server'
import { sharedDb, usageReport } from '@shorts/db'
import { ownedAccount, currentUserId } from '@/lib/accounts'

export const dynamic = 'force-dynamic'

const TZ = () => process.env.REPORT_TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

/** Credit balance and spend for the Usage page. Optional filters: accountId (one channel), days (7, 30 or 90). */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams
  const days = [7, 30, 90].includes(Number(q.get('days'))) ? Number(q.get('days')) : 30
  const accountId = q.get('accountId')
  let uid: string
  if (accountId) {
    const owned = await ownedAccount(accountId)
    if (!owned.account) return NextResponse.json({ error: 'Account not found' }, { status: 404 })
    uid = owned.uid
  } else uid = await currentUserId()
  const report = await usageReport(sharedDb(), uid, { days, accountId: accountId ?? undefined, tz: TZ() })
  return NextResponse.json({ ...report, testCredits: process.env.NODE_ENV !== 'production' || process.env.TEST_CREDITS === 'on' })
}
