import Link from 'next/link'
import type { AccountWithProfile } from '@shorts/db'
import { listUserPosts, sharedDb } from '@shorts/db'

const COLORS = ['#8762ec', '#dd4f8f', '#2f9fd8', '#14a39c', '#d28e05']
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const monday = (d: Date) => addDays(d, -((d.getDay() + 6) % 7))

export interface CalendarQuery { view?: string; date?: string }

const WORD: Record<string, string> = { queued: 'Scheduled', uploading: 'Uploading', scheduled: 'Scheduled', published: 'Posted', failed: 'Needs attention', deleted_on_platform: 'Removed on YouTube' }

/** Month or week of posts, one colour per channel and every entry's state in words. */
export async function CalendarView({ userId, accounts, only, base, query }: {
  userId: string; accounts: AccountWithProfile[]; only?: string; base: string; query: CalendarQuery
}) {
  const week = query.view === 'week'
  const asked = /^\d{4}-\d{2}-\d{2}$/.test(query.date ?? '') ? new Date(`${query.date}T12:00:00`) : new Date()
  const anchor = Number.isNaN(asked.getTime()) ? new Date() : asked
  const first = week ? monday(anchor) : new Date(anchor.getFullYear(), anchor.getMonth(), 1)
  const start = monday(first)
  const length = week ? 7 : Math.ceil((((first.getDay() + 6) % 7) + new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate()) / 7) * 7
  const days = Array.from({ length }, (_, i) => addDays(start, i))
  const posts = (await listUserPosts(sharedDb(), userId)).filter((p) => !only || p.connectedAccountId === only)
  const color = (id: string) => COLORS[accounts.findIndex((a) => a.id === id) % COLORS.length] ?? COLORS[0]!

  const link = (d: Date, view = week ? 'week' : 'month') => `${base}?view=${view}&date=${key(d)}`
  const prev = week ? addDays(first, -7) : new Date(anchor.getFullYear(), anchor.getMonth() - 1, 1)
  const next = week ? addDays(first, 7) : new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1)
  const title = week
    ? `${days[0]!.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} to ${days[6]!.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
    : anchor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
  const today = key(new Date())
  const anything = posts.some((p) => days.some((d) => key(d) === key(p.publishAt)))

  const clock = (d: Date) => `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'AM' : 'PM'}`
  const tone = (st: string) => (st === 'published' ? 'ok' : st === 'failed' || st === 'deleted_on_platform' ? 'bad' : 'sch')

  return (
    <>
      <div className="line calhead">
        <h2 style={{ fontSize: 24 }}>{title}</h2>
        <div className="btns">
          <Link className="btn secondary sm" href={link(prev)}>‹ Prev</Link>
          <Link className="btn secondary sm" href={link(next)}>Next ›</Link>
          <Link className="btn secondary sm" href={link(new Date())}>Today</Link>
        </div>
        <span className="grow" />
        <div className="seg" role="group" aria-label="View">
          <Link aria-current={week ? undefined : 'page'} href={link(anchor, 'month')}>Month</Link>
          <Link aria-current={week ? 'page' : undefined} href={link(anchor, 'week')}>Week</Link>
        </div>
      </div>
      <div className="line" style={{ marginBottom: 14 }}>
        <div className="legend grow">{!only && accounts.length > 1 && accounts.map((a) => <span key={a.id}><i style={{ background: color(a.id) }} />{a.title}</span>)}</div>
        <div className="btns" style={{ gap: 8 }}>
          <span className="pill sky plain-chip">Posted</span><span className="pill plain-chip">Scheduled</span><span className="pill bad plain-chip">Needs attention</span>
        </div>
      </div>
      {!anything && <p className="small mute" style={{ margin: '0 0 12px' }}>Nothing scheduled {week ? 'this week' : 'this month'}. Scheduled and posted shorts show on their day. {accounts[0] && <Link href={`/accounts/${only ?? accounts[0].id}/shorts`}>See ready shorts</Link>}</p>}
      <div className="cal">
        {DOW.map((d) => <div key={d} className="dow">{d}</div>)}
        {days.map((d) => {
          const mine = posts.filter((p) => key(p.publishAt) === key(d))
          const out = !week && d.getMonth() !== anchor.getMonth()
          const isToday = key(d) === today
          return (
            <div key={key(d)} className={['day', out && 'out', isToday && 'today', !mine.length && 'none'].filter(Boolean).join(' ')}>
              {!out && <span className="dn">{isToday ? <span className="now" aria-label={`${d.getDate()}, today`}>{d.getDate()}</span> : d.getDate()}</span>}
              {mine.map((p) => (
                <Link key={p.id} className={`ev ${tone(p.status)}`} style={{ ['--c' as string]: color(p.connectedAccountId) }}
                  href={p.generatedShortId ? `/accounts/${p.connectedAccountId}/shorts/${p.generatedShortId}` : `/accounts/${p.connectedAccountId}/shorts`}>
                  <small>{WORD[p.status]}</small>
                  <b>{clock(p.publishAt)}</b> {only ? p.title : p.accountTitle}
                </Link>))}
            </div>)
        })}
      </div>
    </>
  )
}
