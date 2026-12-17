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

  return (
    <>
      <div className="line" style={{ marginBottom: 14 }}>
        <h2 className="grow" style={{ fontSize: 18 }}>{title}</h2>
        <div className="tabs">
          <Link className="tab" aria-current={week ? undefined : 'page'} href={link(anchor, 'month')}>Month</Link>
          <Link className="tab" aria-current={week ? 'page' : undefined} href={link(anchor, 'week')}>Week</Link>
        </div>
        <div className="btns">
          <Link className="btn secondary sm" href={link(prev)}>‹ Prev</Link>
          <Link className="btn secondary sm" href={link(new Date())}>Today</Link>
          <Link className="btn secondary sm" href={link(next)}>Next ›</Link>
        </div>
      </div>
      {!only && accounts.length > 1 && (
        <div className="legend" style={{ marginBottom: 12 }}>{accounts.map((a) => <span key={a.id}><i style={{ background: color(a.id) }} />{a.title}</span>)}</div>)}
      {!anything && (
        <div className="empty" style={{ marginBottom: 14 }}>
          <h3>Nothing scheduled {week ? 'this week' : 'this month'}</h3><p>Scheduled and posted shorts show on their day.</p>
          {accounts[0] && <Link className="btn" href={`/accounts/${only ?? accounts[0].id}/shorts`}>See ready shorts</Link>}
        </div>)}
      <div className="cal">
        {DOW.map((d) => <div key={d} className="dow">{d}</div>)}
        {days.map((d) => {
          const mine = posts.filter((p) => key(p.publishAt) === key(d))
          const out = !week && d.getMonth() !== anchor.getMonth()
          return (
            <div key={key(d)} className={['day', out && 'out', key(d) === today && 'today', !mine.length && 'none'].filter(Boolean).join(' ')}>
              <span className="mute">{d.getDate()}{key(d) === today ? ' · Today' : ''}</span>
              {mine.map((p) => (
                <Link key={p.id} className="ev" style={{ ['--c' as string]: color(p.connectedAccountId) }}
                  href={p.generatedShortId ? `/accounts/${p.connectedAccountId}/shorts/${p.generatedShortId}` : `/accounts/${p.connectedAccountId}/shorts`}>
                  <b>{p.publishAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} · {WORD[p.status]}</b>
                  {p.title}{!only && accounts.length > 1 && <span className="sr">, {p.accountTitle}</span>}
                </Link>))}
            </div>)
        })}
      </div>
    </>
  )
}
