/** Rules for scheduling and publishing. Kept pure so the server and the screens agree. */

/** A queued short is uploaded this long before its time. Until then it can be cancelled or moved. */
export const UPLOAD_LEAD_MS = 10 * 60_000
/** The earliest time a short may be scheduled for, leaving a window to change your mind. */
export const MIN_AHEAD_MS = 15 * 60_000
/** A queued short that missed its time by more than this (the app was off) is not posted on its own. */
export const LATE_LIMIT_MS = 24 * 3600_000

export function isLocked(status: string, publishAt: Date, now = new Date()): boolean {
  return status !== 'queued' || publishAt.getTime() - now.getTime() <= UPLOAD_LEAD_MS
}

/** Free slots at 18:00 local time, spread by posts per week, after anything already booked. */
export function suggestSlots(count: number, perWeek: number | undefined, taken: Date[], now = new Date()): Date[] {
  const stepDays = perWeek && perWeek > 0 ? Math.max(1, Math.round(7 / perWeek)) : 2
  const next = new Date(now)
  next.setDate(next.getDate() + 1)
  next.setHours(18, 0, 0, 0)
  const last = Math.max(0, ...taken.map((d) => d.getTime()))
  if (last >= next.getTime()) {
    next.setTime(last)
    next.setDate(next.getDate() + stepDays)
    next.setHours(18, 0, 0, 0)
  }
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(next)
    d.setDate(d.getDate() + i * stepDays)
    return d
  })
}

/** Rough cost of one short in credits, shown before a run. Real spend is recorded per call. */
export const BASIC_SHORT_CREDITS = 0.027
export const PRO_SHORT_CREDITS = { min: 0.3, max: 0.6 } as const
/** A Pro short is at most this long (seconds): its script is written for it and the length check enforces it. */
export const PRO_MAX_SECONDS = 20
/** The voice sets the real length, so the check allows a little over. */
export const PRO_CHECK_MAX_SECONDS = 22

export const CHECK_COLUMNS = [
  { key: 'length', label: 'Length' }, { key: 'format', label: 'Format 9:16' }, { key: 'audio', label: 'Audio' },
  { key: 'caption_lines', label: 'Captions' }, { key: 'file', label: 'File' },
] as const

/** The five checks shown as columns, and whatever else (policy, repeats...) blocked the short. */
export function checkColumns<T extends { check: string; level: string }>(checks: T[]) {
  const byName = new Map(checks.map((c) => [c.check, c]))
  const shown = new Set<string>(CHECK_COLUMNS.map((c) => c.key))
  return {
    columns: CHECK_COLUMNS.map((c) => ({ ...c, result: byName.get(c.key) })),
    others: checks.filter((c) => !shown.has(c.check) && c.level === 'fail'),
  }
}
