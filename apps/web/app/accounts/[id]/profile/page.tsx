'use client'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Crumb } from '../../../_components/Crumb'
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
  const help = (f: string, text: string) => <div className="help">{auto.includes(f) ? `From ${platformName(acct.platform)}` : text}</div>
  const ready = profileReady({ name: form.name, niche: form.niche })
  const label = status === 'saving' ? 'Saving…' : status === 'dirty' ? 'Unsaved changes…' : status === 'error' ? errText : 'All changes saved'

  return (
    <>
      <Crumb>{acct.title} · Profile</Crumb>
      <div className="ph">
        <div><h1>Channel profile</h1>
          <p>Filled from your {platformName(acct.platform)} channel. Changes save automatically, or press Save profile.</p></div>
        <div className={'savebar ' + (status === 'saved' ? 'ok' : status === 'error' ? 'bad' : 'busy')} role="status"><span className="d" />{label}</div>
      </div>

      {flash && <div className={'banner ' + (flash.ok ? 'ok' : 'bad')}><span>{flash.text}</span><button className="x" onClick={() => setFlash(null)} aria-label="Dismiss">×</button></div>}

      <div className="pgrid">
        <div className="fcard"><label htmlFor="f-name">Channel name</label><input id="f-name" value={form.name} placeholder="Your channel's name" onChange={(e) => set('name', e.target.value)} />{help('name', 'Shown on the channel card')}</div>
        <div className="fcard"><label htmlFor="f-niche">Niche (required)</label><textarea id="f-niche" rows={1} value={form.niche} placeholder="e.g. budget student cooking" onChange={(e) => set('niche', e.target.value.replace(/\n/g, ' '))} />{help('niche', 'The more specific, the better the topics')}</div>
        <div className="fcard"><label htmlFor="f-lang">Language</label><select id="f-lang" value={form.language} onChange={(e) => set('language', e.target.value)}><option value="en">English</option><option value="hi">Hindi</option></select>{help('language', 'Scripts and voice use this')}</div>
        <div className="fcard"><label htmlFor="f-aud">Audience</label><textarea id="f-aud" rows={1} value={form.audience} placeholder="e.g. college students in India" onChange={(e) => set('audience', e.target.value.replace(/\n/g, ' '))} />{help('audience', 'Who the shorts are for')}</div>
        <div className="fcard"><label htmlFor="f-tone">Tone</label><input id="f-tone" value={form.tone} placeholder="e.g. friendly and funny" onChange={(e) => set('tone', e.target.value)} />{help('tone', 'Friendly is used if left empty')}</div>
        <div className="fcard" style={bad === 'n' ? { borderColor: 'var(--bad)' } : undefined}><label htmlFor="f-n">Shorts per run</label><input id="f-n" type="number" min={1} max={10} value={form.n} onChange={(e) => set('n', e.target.value)} /><div className="help">Allowed: 1 to 10</div></div>
        <div className="fcard" style={bad === 'cadence' ? { borderColor: 'var(--bad)' } : undefined}><label htmlFor="f-cad">Posts per week</label><input id="f-cad" type="number" min={0} max={21} value={form.cadence} placeholder="optional" onChange={(e) => set('cadence', e.target.value)} /><div className="help">Used to suggest posting times</div></div>
        <div className="fcard"><label htmlFor="f-ban">Banned topics</label><textarea id="f-ban" rows={1} value={form.banned} placeholder="e.g. politics, medical advice" onChange={(e) => set('banned', e.target.value.replace(/\n/g, ' '))} /><div className="help">Comma separated. These are never picked</div></div>
        <div className="fcard"><label htmlFor="f-kw">Keywords</label><textarea id="f-kw" rows={1} value={form.keywords} placeholder="comma separated, optional" onChange={(e) => set('keywords', e.target.value.replace(/\n/g, ' '))} />{help('keywords', 'Words to lean on when finding topics')}</div>
      </div>

      <div className="row" style={{ marginTop: 22 }}>
        <span className="btns">
          <button type="button" className="btn" disabled={status === 'saving'} onClick={() => void save(form)}>{status === 'saving' && <span className="spin" />}Save profile</button>
          {acct.platform === 'youtube' && acct.status === 'connected' && <button type="button" className="btn secondary" onClick={() => autofill()} disabled={filling}>{filling && <span className="spin" />}Fill from YouTube again</button>}
        </span>
        <span className="btns">
          <span className="small mute">{ready ? 'Profile is ready to use.' : 'Add a name and niche to continue.'}</span>
          {ready ? <Link className="btn secondary" href={`/accounts/${id}/runs`}>Go to runs</Link> : <button className="btn secondary" disabled>Go to runs</button>}
        </span>
      </div>
    </>
  )
}
