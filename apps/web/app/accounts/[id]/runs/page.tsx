import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ownedAccount } from '@/lib/accounts'
import { library } from '@/lib/library'
import { runLines } from '@/lib/runs'
import { runSetup } from '@/lib/setup'
import { AutoRefresh } from '../../../_components/AutoRefresh'
import { RunSetup } from '../../../_components/RunSetup'
import { plural, when } from '../../../_lib/types'

export const dynamic = 'force-dynamic'

export default async function Runs({ params }: { params: Promise<{ id: string }> }) {
  const { uid, account } = await ownedAccount((await params).id)
  if (!account) notFound()
  const [items, setup] = await Promise.all([library(account), runSetup(uid, account)])
  const runs = await runLines(account.id, items)

  return (
    <>
      {setup.runningId && <AutoRefresh />}
      <div className="ph">
        <div><h1>Runs</h1><p>A run finds topics, makes the shorts, checks them, then waits for you to schedule.</p></div>
        <RunSetup {...setup} label="Run new flow" />
      </div>
      {setup.blocked && <div className="banner warn">{setup.blocked} <Link href={`/accounts/${account.id}/profile`}>Open profile</Link></div>}
      {runs.length === 0 ? (
        <div className="empty"><h3>No runs yet</h3><p>Each run shows here with how many shorts it made and what they are waiting for.</p><RunSetup {...setup} /></div>
      ) : (
        <div className="stack">
          {runs.map((r) => (
            <div key={r.id} className="card line">
              <div className="grow">
                <b>Run {r.number}</b>
                <div className="small mute">{when(r.startedAt)} · {plural(r.shortCount, 'short')}{r.sample ? ' · sample' : ''}</div>
              </div>
              <span className={`pill ${r.tone}`}>{r.label}</span>
              <Link className="btn secondary" href={`/accounts/${account.id}/runs/${r.id}`}>Open run {r.number}</Link>
            </div>))}
        </div>)}
    </>
  )
}
