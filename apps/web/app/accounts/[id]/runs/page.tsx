import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ownedAccount } from '@/lib/accounts'
import { library } from '@/lib/library'
import { runLines } from '@/lib/runs'
import { runSetup } from '@/lib/setup'
import { AutoRefresh } from '../../../_components/AutoRefresh'
import { Crumb } from '../../../_components/Crumb'
import { RunSetup } from '../../../_components/RunSetup'
import { plural, when } from '../../../_lib/types'

export const dynamic = 'force-dynamic'

const FIRST = 6

export default async function Runs({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ all?: string }> }) {
  const { uid, account } = await ownedAccount((await params).id)
  const all = (await searchParams).all === '1'
  if (!account) notFound()
  const [items, setup] = await Promise.all([library(account), runSetup(uid, account)])
  const every = await runLines(account.id, items)
  const runs = all ? every : every.slice(0, FIRST)

  return (
    <>
      {setup.runningId && <AutoRefresh />}
      <Crumb>{account.title} · Runs</Crumb>
      <div className="ph" style={{ marginBottom: 14 }}><div><h1>Runs</h1></div></div>
      <div className="ph" style={{ alignItems: 'center' }}>
        <p className="mute small" style={{ margin: 0, maxWidth: 640 }}>Every run makes shorts from your profile. Open a run to see its topics, shorts and checks, or start a new one.</p>
        <RunSetup {...setup} label="Run new flow" />
      </div>
      {setup.blocked && <div className="banner warn">{setup.blocked} <Link href={`/accounts/${account.id}/profile`}>Open profile</Link></div>}
      {every.length === 0 ? (
        <div className="empty"><h3>No runs yet</h3><p>Each run shows here with how many shorts it made and what they are waiting for.</p><RunSetup {...setup} /></div>
      ) : (
        <div className="stack">
          {runs.map((r) => (
            <div key={r.id} className="card line runrow">
              <div className="grow">
                <b>Run {r.number}</b>{r.id === every[0]!.id && <span className="pill dot" style={{ marginLeft: 8, padding: '2px 9px', fontSize: 11 }}>Latest</span>}
                <div className="small mute">{when(r.startedAt)}{r.sample ? ' · sample' : ''}</div>
              </div>
              <span className="small mute">{plural(r.shortCount, 'short')}</span>
              <span className={`pill dot ${r.tone}`}>{r.label}</span>
              <Link className="btn secondary" href={`/accounts/${account.id}/runs/${r.id}`} aria-label={`Open run ${r.number}`}>Open</Link>
            </div>))}
          {every.length > runs.length && <p className="small mute" style={{ margin: '4px 0 0' }}>Showing {runs.length} of {every.length} runs. <Link href="?all=1" style={{ color: 'var(--ink)', textDecoration: 'underline', fontWeight: 600 }}>Show {every.length - runs.length} more</Link></p>}
        </div>)}
    </>
  )
}
