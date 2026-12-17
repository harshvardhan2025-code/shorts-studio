import { describe, expect, it } from 'vitest'
import { makeProviders } from '@shorts/providers'
import { startRun, type RunRecord } from './store'

const profile = { name: 'n', niche: 'animals', audience: 'all', tone: 'friendly', language: 'en' as const, bannedTopics: [] }

describe('saving a run while it is still going', () => {
  it('checkpoints from the start, with topics and finished shorts, before the run ends', async () => {
    const seen: { status: string; topics: number; ready: number }[] = []
    const order: string[] = []
    await new Promise<void>((done) => {
      startRun({
        accountId: 'a1', profile, n: 2, recent: [],
        // Keep the test off ffmpeg and the disk.
        wrap: (base) => ({ ...base, renderer: makeProviders('fake').renderer, storage: makeProviders('fake').storage }),
        onCheckpoint: async (r: RunRecord) => {
          await new Promise((res) => setTimeout(res, 2)) // a slow database must not reorder or outlive the final save
          seen.push({ status: r.status, topics: r.result.topics.length, ready: r.result.shorts.filter((s) => s.state === 'ready').length })
          order.push('checkpoint')
        },
        onDone: async () => { order.push('done') },
        onFinish: async () => { order.push('finish'); done() },
      })
    })
    expect(seen[0]).toEqual({ status: 'running', topics: 0, ready: 0 })
    expect(seen.some((s) => s.topics > 0 && s.ready === 0)).toBe(true)
    expect(seen.some((s) => s.status === 'running' && s.ready === 1)).toBe(true)
    expect(order.slice(-2)).toEqual(['done', 'finish'])
  })
})
