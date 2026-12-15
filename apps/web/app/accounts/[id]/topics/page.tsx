'use client'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useLatestRun } from '../../../_lib/useLatestRun'

export default function TopicsPage() {
  const { id } = useParams<{ id: string }>()
  const { run, loading } = useLatestRun(id)
  const topics = run?.result.topics ?? []

  return (
    <>
      <div className="ph">
        <div><div className="eyebrow">Step 3</div><h1>Topics</h1>
          <p>Ideas found for this account, ranked by score. The highest scores are picked automatically, so there is nothing to approve here.</p></div>
        {run && <span className="pill">{topics.length} found · {run.result.selected.length} selected</span>}
      </div>

      {run?.sample && <div className="banner warn"><span><b>Sample data.</b> These topics are placeholders, not real trends from your niche.</span></div>}

      {!loading && topics.length === 0 ? (
        <div className="empty"><h3>No topics yet</h3><p style={{ margin: 0 }}>Topics appear after you run the pipeline.</p><Link className="btn" href={`/accounts/${id}/pipeline`}>Go to pipeline</Link></div>
      ) : (
        <div className="card flat"><table>
          <thead><tr><th>Topic</th><th style={{ width: 120 }}>Score</th><th style={{ width: 90 }}>Sources</th><th style={{ width: 110 }} /></tr></thead>
          <tbody>{topics.map((t) => {
            const sel = run!.result.selected.some((s) => s.id === t.id)
            return (
              <tr key={t.id} className={sel ? 'sel' : ''}>
                <td>{t.title}</td>
                <td><div className="num" style={{ marginBottom: 4 }}>{t.score.toFixed(2)}</div><div className="bar"><i style={{ width: `${Math.round(t.score * 100)}%` }} /></div></td>
                <td>{t.sources.map((u, i) => <a key={u} href={u} target="_blank" rel="noreferrer">[{i + 1}] </a>)}</td>
                <td>{sel && <span className="pill ok">selected</span>}</td>
              </tr>)
          })}</tbody>
        </table></div>)}
    </>
  )
}
