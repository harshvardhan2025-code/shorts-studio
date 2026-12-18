/** Shown at once inside a channel while its data loads (the channel menu stays on screen). */
export default function Loading() {
  return (
    <div aria-busy="true">
      <p className="small mute" role="status" style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="spin" aria-hidden /> Loading…</p>
    </div>
  )
}
