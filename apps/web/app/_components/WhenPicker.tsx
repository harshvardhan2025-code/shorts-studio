'use client'

/** Every 15 minutes of the day, as { value: "18:00", label: "6:00 PM" }. */
const SLOTS = Array.from({ length: 96 }, (_, i) => {
  const h = Math.floor(i / 4), m = (i % 4) * 15
  return { value: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`, label: `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }
})
const label12 = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return `${h! % 12 === 0 ? 12 : h! % 12}:${String(m).padStart(2, '0')} ${h! < 12 ? 'AM' : 'PM'}`
}

/**
 * Date + time of day for a publish time. `value` and `onChange` use local "YYYY-MM-DDTHH:mm".
 * Two labelled fields instead of the browser's combined picker, whose time columns have no headings.
 */
export function WhenPicker({ value, onChange, min }: { value: string; onChange: (v: string) => void; min?: string }) {
  const date = value.slice(0, 10)
  const time = value.slice(11, 16) || '18:00'
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  const slots = SLOTS.some((s) => s.value === time) ? SLOTS : [...SLOTS, { value: time, label: label12(time) }].sort((a, b) => a.value.localeCompare(b.value))
  const set = (d: string, t: string) => d && onChange(`${d}T${t}`)

  return (
    <div>
      <div className="when2">
        <label className="field-sm"><span>Date</span>
          <input type="date" value={date} min={min?.slice(0, 10)} onChange={(e) => set(e.target.value, time)} /></label>
        <label className="field-sm"><span>Time</span>
          <select value={time} onChange={(e) => set(date || min?.slice(0, 10) || '', e.target.value)}>
            {slots.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select></label>
      </div>
      <div className="small mute" style={{ marginTop: 6 }}>Your local time ({tz})</div>
    </div>
  )
}
