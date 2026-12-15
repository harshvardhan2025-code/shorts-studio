'use client'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { platformName, profileReady, type AccountView, type Profile } from '../../../_lib/types'

interface Form { name: string; niche: string; audience: string; tone: string; language: string; keywords: string; banned: string; n: string; cadence: string }
type Status = 'loading' | 'saved' | 'dirty' | 'saving' | 'error'

/** Comma separated text to a list. Quotes and brackets are dropped so a pasted JSON array works too. */
const list = (s: string) => s.split(',').map((x) => x.replace(/^[\s[\]"'“”]+|[\s[\]"'“”]+$/g, '')).filter(Boolean)
const toForm = (p: Profile): Form => ({
  name: p.name, niche: p.niche, audience: p.audience, tone: p.tone, language: p.language, keywords: p.keywords.join(', '),
  banned: p.bannedTopics.join(', '), n: String(p.shortsPerRun), cadence: p.schedule.cadencePerWeek === undefined ? '' : String(p.schedule.cadencePerWeek),
})

/** Client-side check so we never autosave a half-typed number. Returns the field name and a message, or null. */
function problem(f: Form): { field: keyof Form; text: string } | null {
  const n = Number(f.n)
  if (!Number.isInteger(n) || n < 1 || n > 10) return { field: 'n', text: 'Shorts per run must be a whole number from 1 to 10.' }
  if (f.cadence.trim() !== '') { const c = Number(f.cadence); if (!Number.isFinite(c) || c < 0 || c > 21) return { field: 'cadence', text: 'Posts per week must be between 0 and 21.' } }
  return null
}
const payload = (f: Form) => ({
  name: f.name, niche: f.niche, audience: f.audience, tone: f.tone, language: f.language, keywords: list(f.keywords), bannedTopics: list(f.banned),
  shortsPerRun: Number(f.n), schedule: f.cadence.trim() === '' ? {} : { cadencePerWeek: Number(f.cadence) },
})

export default function ProfilePage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const [acct, setAcct] = useState<AccountView | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [saved, setSaved] = useState('')
  const [auto, setAuto] = useState<string[]>([])
  const [status, setStatus] = useState<Status>('loading')
  const [errText, setErrText] = useState('')
  const [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null)
  const [filling, setFilling] = useState(false)
  const latest = useRef<{ form: Form | null; saved: string }>({ form: null, saved: '' })
  latest.current = { form, saved }

  useEffect(() => {
    let live = true
    void (async () => {
      const d: { accounts: AccountView[] } = await (await fetch('/api/accounts', { cache: 'no-store' })).json()
      const a = d.accounts.find((x) => x.id === id)
      if (!live || !a) return
      const f = toForm(a.profile)
      setAcct(a); setForm(f); setSaved(JSON.stringify(f)); setAuto(a.profile.autofilledFields); setStatus('saved')
      if (new URLSearchParams(window.location.search).get('connected') === '1') {
        window.history.replaceState({}, '', `/accounts/${id}/profile`)
        if (live) await autofill(true)
      }
    })()
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const save = useCallback(async (f: Form, keepalive = false): Promise<void> => {
    const p = problem(f)
    if (p) { setStatus('error'); setErrText(p.text); return }
    setStatus('saving')
    try {
      const res = await fetch(`/api/accounts/${id}/profile`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload(f)), keepalive })
      const j = await res.json()
      if (!res.ok) { setStatus('error'); setErrText((j.issues ?? [j.error ?? 'Could not save.']).join('; ')); return }
      setSaved(JSON.stringify(f)); setAuto(j.autofilledFields); setStatus('saved'); setErrText('')
      router.refresh() // updates the "profile incomplete" dot in the sidebar
    } catch { setStatus('error'); setErrText('Could not reach the server. Your changes are not saved yet.') }
  }, [id, router])

  // Autosave 700 ms after the user stops typing.
  useEffect(() => {
    if (!form || status === 'loading') return
    if (JSON.stringify(form) === saved) return
    const p = problem(form)
    if (p) { setStatus('error'); setErrText(p.text); return }
    setStatus('dirty')
    const t = setTimeout(() => void save(form), 700)
    return () => clearTimeout(t)
  }, [form, saved, save]) // eslint-disable-line react-hooks/exhaustive-deps

  // Don't lose edits when leaving the page.
  useEffect(() => () => {
    const { form: f, saved: s } = latest.current
    if (f && JSON.stringify(f) !== s && !problem(f)) void fetch(`/api/accounts/${id}/profile`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload(f)), keepalive: true })
  }, [id])

  async function autofill(fromConnect = false) {
    setFilling(true)
    const res = await fetch(`/api/accounts/${id}/autofill`, { method: 'POST' })
    const j = await res.json()
    setFilling(false)
    if (!res.ok) { setFlash({ ok: false, text: j.error ?? 'Could not read the channel.' }); return }
    const f = toForm(j.profile)
    setForm(f); setSaved(JSON.stringify(f)); setAuto(j.profile.autofilledFields); setStatus('saved')
    const filled = (j.profile.autofilledFields as string[]).filter((x) => x !== 'name')
    setFlash({
      ok: true,
      text: (fromConnect ? 'Channel connected. ' : '') + (filled.length ? `Filled from your channel: ${filled.join(', ')}. ` : 'Your channel is new, so only its name could be filled in. ') + (filled.length ? '' : (j.note ?? '')),
    })
    router.refresh()
  }

  if (!acct || !form) return <div className="mute">Loading…</div>
  const set = (k: keyof Form, v: string) => setForm({ ...form, [k]: v })
  const bad = problem(form)?.field
  const tag = (f: string) => auto.includes(f) ? <span className="pill ai" style={{ padding: '0 8px', fontSize: 11 }}>from {acct.platform}</span> : null
  const ready = profileReady({ name: form.name, niche: form.niche })
  const label = status === 'saving' ? 'Saving…' : status === 'dirty' ? 'Unsaved changes…' : status === 'error' ? errText : 'All changes saved'

  return (
    <>
      <div className="ph">
        <div><div className="eyebrow">Step 1</div><h1>Profile</h1>
          <p>What this {platformName(acct.platform)} {acct.platform === 'youtube' ? 'channel' : 'account'} is about. It is saved only for this account, so your other accounts can have a different niche, audience and language.</p></div>
        <div className={'savebar ' + (status === 'saved' ? 'ok' : status === 'error' ? 'bad' : 'busy')} role="status"><span className="d" />{label}</div>
      </div>

      {flash && <div className={'banner ' + (flash.ok ? 'info' : 'bad')}><span>{flash.text}</span><button onClick={() => setFlash(null)} aria-label="Dismiss">×</button></div>}

      {acct.platform === 'youtube' && acct.status === 'connected' && (
        <div className="card row" style={{ marginBottom: 16 }}>
          <div><b>Fill in what your channel already says</b><div className="small mute">Reads your channel description and video titles. It only fills empty fields and never overwrites what you typed.</div></div>
          <button className="btn secondary" onClick={() => autofill()} disabled={filling}>{filling && <span className="spin" />}Fill from YouTube</button>
        </div>)}

      <div className="stack">
        <div className="card">
          <div className="sec-t">About the channel</div>
          <div className="grid g2">
            <div className="field"><label>Channel name {tag('name')}</label><input value={form.name} placeholder="Your channel's name" onChange={(e) => set('name', e.target.value)} /></div>
            <div className="field"><label>Niche {tag('niche')}</label><textarea rows={2} value={form.niche} placeholder="e.g. budget student cooking" onChange={(e) => set('niche', e.target.value.replace(/\n/g, ' '))} /><div className="help">Required. The more specific, the better the topics.</div></div>
            <div className="field"><label>Audience {tag('audience')}</label><textarea rows={2} value={form.audience} placeholder="e.g. college students in India" onChange={(e) => set('audience', e.target.value.replace(/\n/g, ' '))} /></div>
            <div className="field"><label>Tone {tag('tone')}</label><input value={form.tone} placeholder="e.g. friendly and funny" onChange={(e) => set('tone', e.target.value)} /><div className="help">Friendly is used if left empty.</div></div>
            <div className="field"><label>Language {tag('language')}</label><select value={form.language} onChange={(e) => set('language', e.target.value)}><option value="en">English</option><option value="hi">Hindi</option></select></div>
            <div className="field"><label>Keywords {tag('keywords')}</label><textarea rows={2} value={form.keywords} placeholder="comma separated, optional" onChange={(e) => set('keywords', e.target.value.replace(/\n/g, ' '))} /></div>
          </div>
        </div>

        <div className="card">
          <div className="sec-t">Production</div>
          <div className="grid g2">
            <div className="field"><label>Shorts per run</label><input type="number" min={1} max={10} value={form.n} style={bad === 'n' ? { borderColor: 'var(--bad)' } : undefined} onChange={(e) => set('n', e.target.value)} /><div className="help">How many shorts each run makes (1 to 10).</div></div>
            <div className="field"><label>Posts per week</label><input type="number" min={0} max={21} value={form.cadence} placeholder="optional" style={bad === 'cadence' ? { borderColor: 'var(--bad)' } : undefined} onChange={(e) => set('cadence', e.target.value)} /><div className="help">Used to suggest posting slots later.</div></div>
          </div>
          <div className="field" style={{ marginTop: 16 }}><label>Banned topics</label><textarea rows={2} value={form.banned} placeholder="e.g. politics, medical advice" onChange={(e) => set('banned', e.target.value.replace(/\n/g, ' '))} /><div className="help">Comma separated. These are never picked.</div></div>
        </div>

        <div className="row">
          <span className="small mute">{ready ? 'Profile is ready to use.' : 'Add a name and niche to continue.'}</span>
          {ready ? <Link className="btn" href={`/accounts/${id}/pipeline`}>Next: Run the pipeline →</Link> : <button className="btn" disabled>Next: Run the pipeline →</button>}
        </div>
      </div>
    </>
  )
}
