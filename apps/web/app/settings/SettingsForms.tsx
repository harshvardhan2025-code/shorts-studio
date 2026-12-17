'use client'
import { useState } from 'react'
import { api, Dialog, Spin, useAction } from '../_components/ui'
import { plural } from '../_lib/types'

export function NotifyToggles(initial: { ready: boolean; posted: boolean }) {
  const [prefs, setPrefs] = useState(initial)
  const { run, error } = useAction()
  function set(key: 'ready' | 'posted', value: boolean) {
    const next = { ready: prefs.ready, posted: prefs.posted, [key]: value }
    setPrefs(next)
    void run('PUT', '/api/settings', next)
  }
  return (
    <>
      {([['ready', 'Shorts are ready to watch'], ['posted', 'A short was posted']] as const).map(([k, label]) => (
        <label key={k} className="line sub"><span className="grow">{label}<span className="small mute" style={{ display: 'block' }}>In the app. Email and push: coming soon.</span></span>
          <input type="checkbox" checked={prefs[k]} onChange={(e) => set(k, e.target.checked)} /><span className="small">{prefs[k] ? 'On' : 'Off'}</span></label>))}
      <p className="small mute" style={{ marginBottom: 0 }}>Needs attention and access problems are always shown.</p>
      {error && <div className="banner bad">{error}</div>}
    </>
  )
}

export function AccountDanger({ channels, waiting, credits }: { channels: string[]; waiting: number; credits: number }) {
  const [ask, setAsk] = useState<'out' | 'delete' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function go(method: string, url: string) {
    setBusy(true); setError('')
    const r = await api(method, url)
    if (r.ok) window.location.assign('/welcome')
    else { setBusy(false); setError(String(r.data.error ?? 'That did not work.')) }
  }
  return (
    <div className="btns">
      <button type="button" className="btn secondary" onClick={() => setAsk('out')}>Log out</button>
      <button type="button" className="btn danger" onClick={() => setAsk('delete')}>Delete account</button>
      <Dialog open={ask === 'out'} onClose={() => setAsk(null)} title="Log out">
        <p>You will be signed out on this device. Scheduled shorts keep going out on their own while the app is running.</p>
        <div className="btns"><button type="button" className="btn" disabled={busy} onClick={() => void go('POST', '/api/auth/logout')}>Log out</button>
          <button type="button" className="btn secondary" onClick={() => setAsk(null)}>Cancel</button></div>
      </Dialog>
      <Dialog open={ask === 'delete'} onClose={() => setAsk(null)} title="Delete your account?">
        <p>This removes, for good:</p>
        <ul>
          <li>{channels.length ? `Channels: ${channels.join(', ')}` : 'No channels are linked'}</li>
          <li>{plural(waiting, 'scheduled short')} cancelled</li>
          <li>{credits.toFixed(2)} credits, not refunded</li>
        </ul>
        <p className="small mute">Videos already on YouTube stay there.</p>
        {error && <div className="banner bad">{error}</div>}
        <div className="btns"><button type="button" className="btn secondary" onClick={() => setAsk(null)}>Keep my account</button>
          <button type="button" className="btn danger" disabled={busy} onClick={() => void go('DELETE', '/api/account')}><Spin on={busy} />Yes, delete my account</button></div>
      </Dialog>
    </div>
  )
}
