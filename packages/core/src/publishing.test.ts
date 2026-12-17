import { describe, expect, it } from 'vitest'
import { checkColumns, isLocked, suggestSlots, UPLOAD_LEAD_MS } from './publishing'

const now = new Date(2026, 11, 17, 12, 0)

describe('publishing rules', () => {
  it('locks a queued short only within the upload lead time', () => {
    expect(isLocked('queued', new Date(now.getTime() + UPLOAD_LEAD_MS + 1000), now)).toBe(false)
    expect(isLocked('queued', new Date(now.getTime() + UPLOAD_LEAD_MS), now)).toBe(true)
    expect(isLocked('scheduled', new Date(now.getTime() + 86400_000), now)).toBe(true)
  })
  it('suggests 18:00 slots spread by posts per week, after booked ones', () => {
    const free = suggestSlots(2, 7, [], now)
    expect(free.map((d) => [d.getDate(), d.getHours()])).toEqual([[18, 18], [19, 18]])
    expect(suggestSlots(1, 7, [new Date(2026, 11, 20, 18)], now)[0]!.getDate()).toBe(21)
  })
  it('splits checks into the five columns and other failures', () => {
    const r = checkColumns([{ check: 'length', level: 'pass' }, { check: 'policy', level: 'fail' }, { check: 'pace', level: 'warn' }])
    expect(r.columns[0]!.result?.level).toBe('pass')
    expect(r.columns[1]!.result).toBeUndefined()
    expect(r.others.map((c) => c.check)).toEqual(['policy'])
  })
})
