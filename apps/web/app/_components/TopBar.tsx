'use client'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api, Dialog } from './ui'
import { when } from '../_lib/types'

interface Note { id: string; title: string; detail: string; actionLabel: string; href: string; readAt: string | null; createdAt: string }

export interface TopBarProps {
  user: { name: string; email: string } | null
  /** Credits in dollars, or null before a channel is linked. */
  balance: number | null
  linked: boolean
  unread: number
  sample: boolean
}

export function TopBar({ user, balance, linked, unread, sample }: TopBarProps) {
  const path = usePathname()
  const router = useRouter()
  const [menu, setMenu] = useState(false)
  const [panel, setPanel] = useState(false)
  const [notes, setNotes] = useState<Note[] | null>(null)
  useEffect(() => { setMenu(false); setPanel(false) }, [path])

  async function openPanel() {
    setPanel(true)
    const r = await api('GET', '/api/notifications')
    if (r.ok) setNotes(r.data.items as Note[])
  }
  async function markRead() {
    await api('POST', '/api/notifications')
    setNotes((n) => n?.map((x) => ({ ...x, readAt: x.readAt ?? new Date().toISOString() })) ?? null)
    router.refresh()
  }
  async function logout() {
    await api('POST', '/api/auth/logout')
    window.location.assign('/welcome')
  }

  const on = (href: string) => (href === '/' ? path === '/' || path.startsWith('/accounts') || path.startsWith('/calendar') : href === '/settings' ? path.startsWith('/settings') || path.startsWith('/usage') : path.startsWith(href)) ? 'on' : ''
  return (
    <header className="top"><div className="in">
      <Link href={user ? '/' : '/welcome'} className="brand">Shorts Studio</Link>
      {user && (
        <nav className="toplinks" aria-label="Main">
          <Link href="/" className={on('/')}>Home</Link>
          <Link href="/analytics" className={on('/analytics')}>Analytics</Link>
          <Link href="/settings" className={on('/settings')}>Settings</Link>
        </nav>)}
      <span className="sp" />
      {sample && <span className="mode" title="No AI or video keys are connected, so topics and shorts are placeholders">Sample data mode</span>}
      {user && (
        <>
          {linked && <button type="button" className="chip" onClick={() => void openPanel()}>Notifications{unread > 0 && <span className="n">{unread}</span>}</button>}
          {balance === null
            ? <Link href="/" className="chip"><span className="dot" />Link a channel, get 1 free credit</Link>
            : <Link href="/usage" className="chip credits"><span className="dot" />{balance.toFixed(2)} credits</Link>}
          <div className="menu">
            <button type="button" className="avbtn" aria-label="Account menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>{(user.name || user.email)[0]!.toUpperCase()}</button>
            {menu && (
              <div className="pop">
                <div className="who"><b>{user.name || 'Signed in'}</b><div className="tiny mute">{user.email}</div></div>
                <Link href="/calendar">Calendar, all channels</Link>
                <Link href="/settings">Settings</Link>
                <Link href="/usage">Credits and usage</Link>
                <button type="button" className="btn subtle sm" onClick={() => void logout()}>Log out</button>
              </div>)}
          </div>
        </>)}
      {!user && <a className="chip" href="/api/auth/google/start">Log in</a>}
    </div>
      <Dialog open={panel} onClose={() => setPanel(false)} title="Notifications" side>
        {notes === null ? <p className="mute">Loading…</p> : notes.length === 0 ? <p className="mute">Nothing yet. You will be told here when shorts are ready or something needs you.</p> : (
          <>
            <button type="button" className="btn secondary sm" onClick={() => void markRead()} style={{ marginBottom: 12 }}>Mark all read</button>
            {notes.map((n) => (
              <div key={n.id} className="nrow">
                <span className={'ndot' + (n.readAt ? ' off' : '')} role={n.readAt ? undefined : 'img'} aria-label={n.readAt ? undefined : 'New'} />
                <div>
                  <b>{n.title}</b>
                  {n.detail && <div className="small mute">{n.detail}</div>}
                  <div className="tiny mute" style={{ marginTop: 2 }}>{when(n.createdAt)}</div>
                  {/* API links (reconnect) need a full page load. */}
                  <a className="btn secondary sm" href={n.href} style={{ marginTop: 8 }}>{n.actionLabel}</a>
                </div>
              </div>))}
          </>)}
      </Dialog>
    </header>
  )
}
