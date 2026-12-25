import { describe, expect, it } from 'vitest'
import { decideRun, getRun, setRunMode, startRun, stopRun } from './store'

const profile = { name: 'T', niche: 'tech', audience: 'everyone', tone: 'friendly', language: 'en' as const, bannedTopics: [] }
const until = async (f: () => boolean, ms = 20000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 20)) } }
const start = (mode: 'auto' | 'ask', extra: { timeoutMs?: number } = {}) =>
  startRun({ mode, accountId: `test:store-${Math.random()}`, profile, n: 2, recent: [], onDone: async () => {}, ...extra })

// With ffmpeg installed each short renders a real placeholder mp4, one at a time, which can take several seconds under load.
describe('a run that waits for the user after discovery', { timeout: 30_000 }, () => {
  it('Auto makes the chosen topics without waiting', async () => {
    const rec = start('auto')
    await until(() => rec.status !== 'running')
    expect(rec.status).toBe('done')
    expect(rec.result.shorts).toHaveLength(2)
    expect(rec.steps.map((s) => s.key)).toContain('review')
  })
  it('Ask waits with awaiting set, then makes only the topics the user picks', async () => {
    const rec = start('ask')
    await until(() => rec.awaiting === 'topics')
    expect(rec.result.shorts).toHaveLength(0)
    expect(rec.result.topics.length).toBeGreaterThanOrEqual(2)
    expect(decideRun(rec.id, [rec.result.topics[1]!.id, 'nope'])).toBe(true)
    await until(() => rec.status !== 'running')
    expect(rec.awaiting).toBeUndefined()
    expect(rec.result.shorts.map((s) => s.topic.id)).toEqual([rec.result.topics[1]!.id])
    expect(rec.planned).toBe(1)
    expect(decideRun(rec.id, [])).toBe(false)
  })
  it('switching to Auto while it waits continues with the topics it chose', async () => {
    const rec = start('ask')
    await until(() => rec.awaiting === 'topics')
    expect(setRunMode(rec.id, 'auto')).toBe(true)
    await until(() => rec.status !== 'running')
    expect(rec.result.shorts).toHaveLength(2)
  })
  it('an empty answer stops the run with nothing made, and a forgotten run stops by itself', async () => {
    const a = start('ask')
    await until(() => a.awaiting === 'topics')
    decideRun(a.id, [])
    await until(() => a.status !== 'running')
    expect(a.result.shorts).toHaveLength(0)
    expect(a.result.stopped).toMatch(/stopped the run/)
    const b = start('ask', { timeoutMs: 50 })
    await until(() => b.status !== 'running')
    expect(b.result.shorts).toHaveLength(0)
    expect(getRun(b.id)?.awaiting).toBeUndefined()
  })
  it('Stop ends the run at its next step, and a finished run cannot be stopped', async () => {
    const rec = start('auto')
    expect(stopRun(rec.id)).toBe(true)
    await until(() => rec.status !== 'running')
    expect(rec.result.stoppedKind).toBe('user')
    expect(rec.result.shorts.filter((s) => s.state === 'ready')).toHaveLength(0)
    expect(stopRun(rec.id)).toBe(false)
  })
})
