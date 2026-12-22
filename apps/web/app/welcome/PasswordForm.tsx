'use client'
import { useState } from 'react'

/** Email + password sign-up and log-in, under the Google buttons. The name is optional. */
export function PasswordForm() {
  const [mode, setMode] = useState<'signup' | 'login'>('signup')
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [name, setName] = useState('')
  const [error, setError] = useState(''), [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const r = await fetch('/api/auth/password', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode, email, password, name: name || undefined }) })
      const body = await r.json().catch(() => ({}))
      if (!r.ok) { setError(body.error ?? 'Something went wrong. Try again.'); return }
      window.location.href = body.next ?? '/'
    } catch {
      setError('Could not reach the server. Try again.')
    } finally { setBusy(false) }
  }

  return (
    <form onSubmit={submit} style={{ marginTop: 28, maxWidth: 380, display: 'grid', gap: 12 }}>
      <p className="small" style={{ margin: 0 }}>Or {mode === 'signup' ? 'create an account' : 'log in'} with email</p>
      {error && <div className="banner bad" role="alert">{error}</div>}
      {mode === 'signup' && (
        <div className="field"><label htmlFor="pw-name">Name <span className="tiny">(optional)</span></label>
          <input id="pw-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></div>
      )}
      <div className="field"><label htmlFor="pw-email">Email</label>
        <input id="pw-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <div className="field"><label htmlFor="pw-pass">Password</label>
        <input id="pw-pass" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required minLength={mode === 'signup' ? 8 : undefined} value={password} onChange={(e) => setPassword(e.target.value)} />
        {mode === 'signup' && <div className="help">At least 8 characters.</div>}</div>
      <div className="btns">
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Log in'}</button>
        <button className="btn secondary" type="button" onClick={() => { setMode(mode === 'signup' ? 'login' : 'signup'); setError('') }}>
          {mode === 'signup' ? 'I already have an account' : 'Create an account'}
        </button>
      </div>
    </form>
  )
}
