import { describe, expect, it } from 'vitest'
import { discoveryEta, etaWords, paceOf, shortEta } from './eta'

const at = (s: number) => new Date(Date.UTC(2026, 11, 23, 10, 0, s)).toISOString()

describe('eta', () => {
  it('words', () => {
    expect(etaWords(3)).toBe('about 5 s')
    expect(etaWords(22)).toBe('about 20 s')
    expect(etaWords(100)).toBe('about 2 min')
  })
  it('pace is 1 until enough steps finished, then clamped', () => {
    expect(paceOf([{ expected: 4, actual: 40 }])).toBe(1)
    expect(paceOf([{ expected: 20, actual: 40 }])).toBe(2)
    expect(paceOf([{ expected: 20, actual: 600 }])).toBe(3)
    expect(paceOf([{ expected: 20, actual: 1 }])).toBe(0.5)
  })
  it('discovery: finished steps are 0, the running one counts down, queued ones use typical time', () => {
    const order = ['terms', 'search', 'names']
    const e = discoveryEta(order, [{ key: 'terms', at: at(0) }, { key: 'search', at: at(5) }], Date.parse(at(9)))
    expect(e.left.terms).toBe(0)
    expect(e.left.search).toBe(4)
    expect(e.left.names).toBe(6)
    expect(e.total).toBe(10)
  })
  it('discovery: a slow run lengthens what is queued', () => {
    const e = discoveryEta(['popular', 'terms', 'search', 'names'], [{ key: 'popular', at: at(0) }, { key: 'terms', at: at(20) }, { key: 'search', at: at(40) }], Date.parse(at(41)))
    expect(e.pace).toBeGreaterThan(1)
    expect(e.left.names).toBeGreaterThan(6)
  })
  it('a short: current step counts down and later steps are added; Pro waits on clips', () => {
    expect(shortEta(false, 'voicing', at(0), Date.parse(at(5)))).toEqual({ step: 15, total: 15 + 25 + 20 + 10 })
    expect(shortEta(true, 'visuals', null, 0)!.step).toBe(200)
    expect(shortEta(false, 'ready', null, 0)).toBeNull()
  })
})
