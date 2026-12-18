/** Shown at once while the next screen's data loads, so a click never feels stuck. */
export default function Loading() {
  return (
    <main className="wrap" aria-busy="true">
      <p className="small mute" role="status" style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="spin" aria-hidden /> Loading…</p>
    </main>
  )
}
