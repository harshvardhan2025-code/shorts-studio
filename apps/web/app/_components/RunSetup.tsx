'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { api, Dialog, Spin } from './ui'
import { plural } from '../_lib/types'

export interface RunSetupProps {
  accountId: string
  /** The channel the run is for, shown in the dialog. */
  channel?: string
  defaultN: number
  /** Credits in dollars. */
  balance: number
  /** Cost of one Basic short; 0 when shorts are free placeholders. */
  perShort: number
  runningId: string | null
  /** Why a run cannot start at all, e.g. the profile is empty or the channel is not connected. */
  blocked?: string
  label?: string
  /** Outlined instead of filled, when another button on the page is the main action. */
  quiet?: boolean
}

export function RunSetup({ accountId, channel, defaultN, balance, perShort, runningId, blocked, label = 'Run flow', quiet }: RunSetupProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [info, setInfo] = useState(false)
  const [n, setN] = useState(Math.min(10, Math.max(1, defaultN)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [short, setShort] = useState<{ needed: number; balance: number } | null>(null)

  async function start() {
    setBusy(true); setError('')
    const r = await api('POST', '/api/runs', { accountId, n })
    setBusy(false)
    if (r.ok) { setOpen(false); router.push(`/accounts/${accountId}/runs/${r.data.id}`); router.refresh(); return }
    if (r.status === 402) setShort({ needed: Number(r.data.needed), balance: Number(r.data.balance) })
    else setError(String(r.data.error ?? 'Could not start the run.'))
  }
  const close = () => { setOpen(false); setShort(null); setError('') }
  const estimate = n * perShort

  if (runningId) return <button type="button" className="btn" disabled>{label}: a run is in progress</button>
  return (
    <>
      <button type="button" className={quiet ? 'btn secondary' : 'btn'} onClick={() => setOpen(true)} disabled={!!blocked} title={blocked}>{label}</button>
      <Dialog open={open} onClose={close} title={short ? 'Not enough credits' : <><span className="eb">New run{channel ? ` · ${channel}` : ''}</span>Set up this run</>}>
        {short ? (
          <>
            <p>The run was not started and nothing was charged.</p>
            <dl className="kv sub">
              <dt>This run</dt><dd>about {short.needed.toFixed(2)} credits</dd>
              <dt>Balance</dt><dd>{short.balance.toFixed(2)} credits</dd>
              <dt>Missing</dt><dd>{Math.max(0, short.needed - short.balance).toFixed(2)} credits</dd>
            </dl>
            <div className="btns"><Link className="btn" href="/usage?add=1">Add credits</Link><Link className="btn secondary" href="/usage">See usage</Link></div>
          </>
        ) : (
          <>
            <p className="small mute" style={{ margin: '0 0 16px' }}>Pick how many shorts to make and how many of them are Pro. You see the cost before anything starts.</p>
            <div className="line" style={{ marginBottom: 16 }}>
              <div className="grow"><b>Shorts in this run</b><div className="tiny mute">Your profile default is {defaultN}. Up to 10.</div></div>
              <span className="stepper-n">
                <button type="button" className="btn secondary sm" onClick={() => setN(Math.max(1, n - 1))} disabled={n <= 1} aria-label="One short fewer">−</button>
                <output>{n}</output>
                <button type="button" className="btn secondary sm" onClick={() => setN(Math.min(10, n + 1))} disabled={n >= 10} aria-label="One short more">+</button>
              </span>
            </div>
            <div style={{ marginBottom: 16 }}>
              <div className="line" style={{ gap: 8 }}><b>How many are Pro?</b>
                <button type="button" className="pill" style={{ cursor: 'pointer' }} onClick={() => setInfo(true)}>ⓘ Basic vs Pro</button><span className="pill plain">Coming soon</span>
                <span className="grow" style={{ textAlign: 'right', fontWeight: 700 }}>{n} Basic · 0 Pro</span></div>
              <div className="tiny mute">Pro is not available yet, so every short is Basic. The slider turns on when Pro launches.</div>
              <input type="range" min={0} max={n} value={0} disabled aria-label="Number of Pro shorts (coming soon)" />
            </div>
            <div className="estbox">
              <div><span>{perShort > 0 ? `${plural(n, 'Basic short')} × about ${perShort.toFixed(3)}` : 'Sample shorts, free'}</span><b>{estimate.toFixed(2)}</b></div>
              <div><span>0 Pro shorts × 2 to 20 · coming soon</span><b>0</b></div>
              <div className="tot"><b>Estimated cost</b><b className="gtext">about {estimate.toFixed(2)} credits</b></div>
              <div><span>Your balance</span><span>{balance.toFixed(2)} credits</span></div>
            </div>
            <p className="small" style={{ margin: '14px 0', padding: '10px 14px', borderRadius: 12, background: 'var(--sel)' }}>You pay only for what is made. When Pro launches, Basic shorts are made first, and a Pro short waits if credits run out.</p>
            {error && <div className="banner bad">{error}</div>}
            <div className="btns">
              <button type="button" className="btn secondary" onClick={close}>Cancel</button>
              <button type="button" className="btn" onClick={() => void start()} disabled={busy}><Spin on={busy} />Run flow · {plural(n, 'short')}</button>
            </div>
          </>)}
      </Dialog>
      <Dialog open={info} onClose={() => setInfo(false)} title="Basic vs Pro">
        <div className="tblwrap"><table>
          <thead><tr><th /><th>Basic (default)</th><th>Pro (coming soon)</th></tr></thead>
          <tbody>
            <tr><td>What you get</td><td>AI voice, one AI picture per scene with a slow zoom, word-by-word captions</td><td>Real AI video clips in every scene, with movement and camera shots</td></tr>
            <tr><td>Best for</td><td>Daily posts, tips, lists, explainers</td><td>Stories, characters, trends where motion matters</td></tr>
            <tr><td>Cost</td><td>About 0.027 credits a short</td><td>2 to 20 credits a short</td></tr>
            <tr><td>Time to make</td><td>About 2 minutes</td><td>About 10 minutes</td></tr>
          </tbody></table></div>
      </Dialog>
    </>
  )
}
