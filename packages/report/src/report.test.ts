import { describe, it, expect } from 'vitest'
import { analyzeChannel, type VideoLike } from '@shorts/core'
import { renderChannelReport } from './pdf'

const NOW = Date.parse('2026-03-01T00:00:00Z')
const vids = (n: number, title = 'Easy budget pasta recipe'): VideoLike[] => Array.from({ length: n }, (_, i) => ({
  id: `v${i}`, title: `${title} ${i + 1}`, publishedAt: new Date(NOW - (i + 1) * 3 * 86400000).toISOString(), durationS: 40,
  views: 100 + i * 37, likes: 9, comments: 2, tags: ['pasta', 'budget'], privacy: 'public',
}))
const isPdf = (b: Buffer) => b.subarray(0, 5).toString() === '%PDF-' && b.subarray(-8).toString().includes('%%EOF')

describe('renderChannelReport', () => {
  it('renders a valid PDF for a channel with no videos', async () => {
    const b = await renderChannelReport(analyzeChannel({ title: 'Brand New', videos: 0, views: 0 }, [], NOW), new Date(NOW))
    expect(isPdf(b)).toBe(true)
  })
  it('renders a valid PDF for a rich channel (charts, tables)', async () => {
    const b = await renderChannelReport(analyzeChannel({ title: 'Busy Channel', handle: '@busy', subscribers: 12500, videos: 40, views: 900000 }, vids(30), NOW), new Date(NOW))
    expect(isPdf(b)).toBe(true)
    expect(b.length).toBeGreaterThan(3000)
  })
  it('does not throw on Hindi, emoji and very long titles', async () => {
    const a = analyzeChannel({ title: 'सस्ता खाना 🍳', videos: 8, views: 1 }, [...vids(7, 'सस्ता खाना बनाएं'), ...vids(1, 'x'.repeat(400))], NOW)
    expect(isPdf(await renderChannelReport(a, new Date(NOW)))).toBe(true)
  })
  it('renders when subscribers are hidden', async () => {
    expect(isPdf(await renderChannelReport(analyzeChannel({ title: 'Hidden', videos: 2, views: 5 }, vids(2), NOW), new Date(NOW)))).toBe(true)
  })
})
