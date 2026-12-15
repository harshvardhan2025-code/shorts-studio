'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

export function AccountActions({ id, title, platform, status }: { id: string; title: string; platform: string; status: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function call(url: string, confirmText: string, after: () => void) {
    if (!confirm(confirmText)) return
    setBusy(true); setErr('')
    const res = await fetch(url, { method: 'DELETE' })
    setBusy(false)
    if (!res.ok) { setErr('Something went wrong. Please try again.'); return }
    after()
  }

  return (
    <div className="stack">
      <div className="row">
        <div><b>Disconnect</b><div className="small mute">Stops access and wipes the saved tokens. Your profile is kept, so you can reconnect later.</div></div>
        {status === 'connected'
          ? <button className="btn secondary" disabled={busy} onClick={() => call(`/api/accounts/${id}`, `Disconnect "${title}"? Your profile for it is kept.`, () => router.refresh())}>Disconnect</button>
          : platform === 'youtube' ? <a className="btn yt" href="/api/oauth/youtube/start">Reconnect</a> : null}
      </div>
      <div className="row">
        <div><b>Remove account</b><div className="small mute">Permanently deletes this account, its profile and its topic history.</div></div>
        <button className="btn danger" disabled={busy} onClick={() => call(`/api/accounts/${id}?delete=1`, `Permanently delete "${title}", its profile and topic history? This cannot be undone.`, () => { router.push('/'); router.refresh() })}>Remove</button>
      </div>
      {err && <div className="small" style={{ color: 'var(--bad)' }}>{err}</div>}
    </div>
  )
}
