'use client'
import { Fragment, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

interface Report {
  balanceMicros: number
  spent: { todayMicros: number; d7Micros: number; d30Micros: number }
  byDay: { day: string; step: string; creditsMicros: number }[]
  byModel: { provider: string; model: string; unit: string; unitPriceUsd: number; calls: number; units: number; costMicros: number; creditsMicros: number; failed: number }[]
  byRun: { runId: string; accountId: string | null; accountTitle: string | null; startedAt: string; shorts: number; calls: number; failed: number; creditsMicros: number }[]
}
interface RunLine { shortKey: string | null; shortTitle: string | null; step: string; calls: number; creditsMicros: number; failed: number }
interface Acct { id: string; title: string }

/** 1 credit = $1. Single calls cost fractions of a cent, so show 4 decimals. */
const cr = (micros: number) => (micros / 1e6).toFixed(4)

// Chart groups, in fixed order. Colours: validated categorical slots 1-4 (dark) against the card surface.
const GROUPS = [
  { key: 'writing', label: 'Topics & scripts (Gemini)', color: '#338ced', steps: ['discover', 'script', 'policy'] },
  { key: 'voice', label: 'Voice', color: '#e76624', steps: ['voice'] },
  { key: 'timings', label: 'Caption timings', color: '#00a888', steps: ['timings'] },
  { key: 'image', label: 'Pictures', color: '#d28e05', steps: ['image', 'render'] },
] as const
const groupOf = (step: string) => GROUPS.find((g) => (g.steps as readonly string[]).includes(step)) ?? GROUPS[0]

const STEP_LABEL: Record<string, string> = { discover: 'Topics', script: 'Script', policy: 'Policy check', voice: 'Voice', timings: 'Caption timings', image: 'Pictures', render: 'Assembly' }
const UNIT_LABEL: Record<string, string> = { audio_tokens: 'audio tokens', images: 'images', audio_seconds: 'audio seconds', input_tokens: 'input tokens', output_tokens: 'output tokens' }

function unitPrice(unit: string, usd: number) {
  if (unit.endsWith('_tokens') && usd < 0.001) return `$${+(usd * 1e6).toFixed(4)} / 1M ${UNIT_LABEL[unit] ?? unit}`
  return `$${+usd.toFixed(7)} / ${(UNIT_LABEL[unit] ?? unit).replace(/s$/, '')}`
}

function dayList(days: number): string[] {
  const out: string[] = []
  const d = new Date()
  for (let i = days - 1; i >= 0; i--) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() - i)
    out.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`)
  }
  return out
}
const short = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

function SpendChart({ report, days }: { report: Report; days: number }) {
  const [hover, setHover] = useState<string | null>(null)
  const [asTable, setAsTable] = useState(false)
  const list = dayList(days)
  const per = new Map<string, Record<string, number>>()
  for (const r of report.byDay) {
    const row = per.get(r.day) ?? {}
    const g = groupOf(r.step).key
    row[g] = (row[g] ?? 0) + r.creditsMicros
    per.set(r.day, row)
  }
  const total = (day: string) => Object.values(per.get(day) ?? {}).reduce((a, b) => a + b, 0)
  const max = Math.max(1, ...list.map(total))
  const H = 180
  const labelEvery = days <= 7 ? 1 : days <= 30 ? 5 : 15

  return (
    <>
      <div className="row" style={{ marginBottom: 14 }}>
        <div className="legend">{GROUPS.map((g) => <span key={g.key}><i style={{ background: g.color }} />{g.label}</span>)}</div>
        <button className="btn subtle sm" onClick={() => setAsTable(!asTable)}>{asTable ? 'Show chart' : 'Show as table'}</button>
      </div>
      {asTable ? (
        <div className="tblwrap"><table>
          <thead><tr><th>Day</th>{GROUPS.map((g) => <th key={g.key} className="num">{g.label}</th>)}<th className="num">Total</th></tr></thead>
          <tbody>{list.filter((d) => total(d) > 0).reverse().map((d) => (
            <tr key={d}><td>{short(d)}</td>{GROUPS.map((g) => <td key={g.key} className="num">{cr(per.get(d)?.[g.key] ?? 0)}</td>)}<td className="num"><b>{cr(total(d))}</b></td></tr>))}
          </tbody></table>
          {list.every((d) => total(d) === 0) && <p className="small mute" style={{ padding: 16, margin: 0 }}>No spend in this period.</p>}
        </div>
      ) : (
        <div className="chart" style={{ height: H + 28 }}>
          <div className="yref" style={{ bottom: 28 + H }}><span>{cr(max)}</span></div>
          <div className="yref" style={{ bottom: 28 }}><span>0</span></div>
          <div className="bars" style={{ height: H }}>
            {list.map((d) => {
              const row = per.get(d) ?? {}
              const t = total(d)
              const segs = GROUPS.filter((g) => (row[g.key] ?? 0) > 0)
              return (
                <div key={d} className="col" onMouseEnter={() => setHover(d)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(d)} onBlur={() => setHover(null)} tabIndex={0} aria-label={`${short(d)}: ${cr(t)} credits`}>
                  <div className="stackbar" style={{ height: `${(t / max) * 100}%` }}>
                    {segs.map((g) => <i key={g.key} style={{ background: g.color, flexGrow: row[g.key] }} />)}
                  </div>
                  {hover === d && (
                    <div className="tip">
                      <b>{short(d)} · {cr(t)} credits</b>
                      {t === 0 ? <span className="mute">No spend</span> : GROUPS.map((g) => (row[g.key] ?? 0) > 0 && <span key={g.key}><i style={{ background: g.color }} />{g.label} <em>{cr(row[g.key]!)}</em></span>)}
                    </div>)}
                </div>)
            })}
          </div>
          <div className="xlabels">{list.map((d, i) => <span key={d}>{(list.length - 1 - i) % labelEvery === 0 ? short(d) : ''}</span>)}</div>
        </div>
      )}
    </>
  )
}

export default function UsagePage() {
  const router = useRouter()
  const [days, setDays] = useState(30)
  const [accountId, setAccountId] = useState('')
  const [accounts, setAccounts] = useState<Acct[]>([])
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [lines, setLines] = useState<Record<string, RunLine[]>>({})

  useEffect(() => {
    void (async () => {
      const r = await fetch('/api/accounts', { cache: 'no-store' })
      if (r.ok) setAccounts(((await r.json()) as { accounts: Acct[] }).accounts)
    })()
  }, [])

  async function load() {
    const q = new URLSearchParams({ days: String(days), ...(accountId ? { accountId } : {}) })
    const r = await fetch(`/api/usage?${q}`, { cache: 'no-store' })
    if (r.ok) { setReport(await r.json()); setError(null) } else setError('Could not load usage.')
  }
  useEffect(() => { void load() }, [days, accountId]) // eslint-disable-line react-hooks/exhaustive-deps

  async function addCredits() {
    setAdding(true)
    try { await fetch('/api/usage/credits', { method: 'POST' }); await load(); router.refresh() } finally { setAdding(false) }
  }
  async function toggleRun(runId: string) {
    if (open === runId) { setOpen(null); return }
    setOpen(runId)
    if (!lines[runId]) {
      const r = await fetch(`/api/usage/runs/${encodeURIComponent(runId)}`, { cache: 'no-store' })
      if (r.ok) { const data = (await r.json()) as RunLine[]; setLines((m) => ({ ...m, [runId]: data })) }
    }
  }

  const spent = report?.byModel.reduce((a, m) => a + m.creditsMicros, 0) ?? 0
  const balance = report?.balanceMicros ?? 0

  return (
    <main className="wrap">
      <div className="ph">
        <div><div className="eyebrow">Account</div><h1>Usage</h1>
          <p>Every paid model call is recorded with its price and taken from your credits. 1 credit = $1. Failed shorts still use credits, because the provider charged for those calls.</p></div>
        <button className="btn" onClick={() => void addCredits()} disabled={adding}>{adding && <span className="spin" />}Add 5 test credits</button>
      </div>

      {error && <div className="banner bad"><span>{error}</span></div>}
      {report && balance <= 0 && <div className="banner warn"><span>Your balance is {cr(balance)} credits. Runs that use paid models are blocked until you add credits.</span></div>}

      <div className="row" style={{ marginBottom: 16, justifyContent: 'flex-start' }}>
        <label className="field-sm" style={{ minWidth: 220 }}><span>Channel</span>
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">All channels</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
          </select>
        </label>
        <div className="field-sm"><span>Period</span>
          <div className="tabs">{[7, 30, 90].map((d) => <button key={d} className={'tab ' + (days === d ? 'on' : '')} onClick={() => setDays(d)}>{d} days</button>)}</div>
        </div>
      </div>

      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="tile"><b>{cr(balance)}</b><span>credits left</span></div>
        <div className="tile"><b>{cr(report?.spent.todayMicros ?? 0)}</b><span>used today</span></div>
        <div className="tile"><b>{cr(report?.spent.d7Micros ?? 0)}</b><span>used in 7 days</span></div>
        <div className="tile"><b>{cr(report?.spent.d30Micros ?? 0)}</b><span>used in 30 days</span></div>
      </div>

      <section className="card" style={{ marginBottom: 16 }}>
        <h2 className="sec-t">Credits used per day</h2>
        {report ? <SpendChart report={report} days={days} /> : <p className="mute small">Loading…</p>}
      </section>

      <section className="card" style={{ marginBottom: 16 }}>
        <h2 className="sec-t">By model</h2>
        <p className="small mute" style={{ margin: 0 }}>What each model costs and how much of your spend went to it in the last {days} days.</p>
        {report && report.byModel.length === 0 ? <p className="small mute">No paid calls in this period.</p> : (
          <div className="tblwrap"><table>
            <thead><tr><th>Model</th><th>Price</th><th className="num">Calls</th><th className="num">Units</th><th className="num">Credits</th><th className="num">Share</th><th className="num">Failed</th></tr></thead>
            <tbody>{report?.byModel.map((m) => (
              <tr key={`${m.model}-${m.unit}`}>
                <td><b>{m.model}</b><div className="tiny mute">{m.provider}</div></td>
                <td className="small">{unitPrice(m.unit, m.unitPriceUsd)}</td>
                <td className="num">{m.calls}</td>
                <td className="num">{Math.round(m.units).toLocaleString('en-IN')} <span className="tiny mute">{UNIT_LABEL[m.unit] ?? m.unit}</span></td>
                <td className="num"><b>{cr(m.creditsMicros)}</b></td>
                <td className="num">{spent ? Math.round((m.creditsMicros / spent) * 100) : 0}%</td>
                <td className="num">{m.failed ? <span className="pill bad">{m.failed}</span> : <span className="mute">0</span>}</td>
              </tr>))}
            </tbody></table></div>)}
      </section>

      <section className="card">
        <h2 className="sec-t">By run</h2>
        <p className="small mute" style={{ margin: 0 }}>Click a run to see what each short cost, step by step.</p>
        {report && report.byRun.length === 0 ? <p className="small mute">No runs used paid models in this period.</p> : (
          <div className="tblwrap"><table>
            <thead><tr><th>Run</th><th>Channel</th><th className="num">Shorts</th><th className="num">Calls</th><th className="num">Credits</th><th className="num">Failed</th></tr></thead>
            <tbody>{report?.byRun.map((r) => (
              <Fragment key={r.runId}>
                <tr className={'clickrow ' + (open === r.runId ? 'sel' : '')} onClick={() => void toggleRun(r.runId)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && void toggleRun(r.runId)} aria-expanded={open === r.runId}>
                  <td><b>{new Date(r.startedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</b><span className="chev" aria-hidden>{open === r.runId ? '▴' : '▾'}</span><div className="tiny mute">{r.runId}</div></td>
                  <td>{r.accountTitle ?? <span className="mute">Removed channel</span>}</td>
                  <td className="num">{r.shorts}</td>
                  <td className="num">{r.calls}</td>
                  <td className="num"><b>{cr(r.creditsMicros)}</b></td>
                  <td className="num">{r.failed ? <span className="pill bad">{r.failed}</span> : <span className="mute">0</span>}</td>
                </tr>
                {open === r.runId && (
                  <tr className="detail"><td colSpan={6}>
                    {!lines[r.runId] ? <span className="small mute">Loading…</span> : <RunDetail lines={lines[r.runId]!} />}
                  </td></tr>)}
              </Fragment>))}
            </tbody></table></div>)}
      </section>
    </main>
  )
}

function RunDetail({ lines }: { lines: RunLine[] }) {
  const groups = new Map<string, RunLine[]>()
  for (const l of lines) {
    const k = l.shortKey ?? '__run'
    groups.set(k, [...(groups.get(k) ?? []), l])
  }
  return (
    <div className="rundetail">
      {[...groups.entries()].map(([k, ls]) => (
        <div key={k} className="rd">
          <div className="rdh"><b>{k === '__run' ? 'Finding topics' : ls[0]!.shortTitle ?? k}</b><span className="num"><b>{cr(ls.reduce((a, l) => a + l.creditsMicros, 0))}</b> credits</span></div>
          {ls.map((l) => (
            <div key={l.step} className="rdl small"><span>{STEP_LABEL[l.step] ?? l.step} <span className="mute">· {l.calls} {l.calls === 1 ? 'call' : 'calls'}</span>{l.failed > 0 && <span className="pill bad" style={{ marginLeft: 8 }}>short failed</span>}</span><span className="num">{cr(l.creditsMicros)}</span></div>))}
        </div>))}
    </div>
  )
}
