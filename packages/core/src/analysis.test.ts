import { describe, it, expect } from 'vitest'
import { analyzeChannel, type VideoLike } from './analysis'

const ch = { title: 'Test', videos: 0, views: 0 }
// 2026-01-05 is a Monday (UTC).
const v = (id: string, o: Partial<VideoLike> = {}): VideoLike => ({
  id, title: `Video ${id}`, publishedAt: '2026-01-05T12:00:00Z', durationS: 30, views: 100, likes: 10, comments: 2, tags: [], privacy: 'public', ...o,
})
const NOW = Date.parse('2026-03-01T00:00:00Z')

describe('analyzeChannel', () => {
  it('handles a channel with no videos without inventing anything', () => {
    const a = analyzeChannel(ch, [], NOW)
    expect(a.sample).toBe(0)
    expect(a.enoughForPatterns).toBe(false)
    expect(a.topVideos).toEqual([])
    expect(a.avgViews).toBeUndefined()
    expect(a.recommendations.join(' ')).toMatch(/first|no videos/i)
  })

  it('computes average, median, engagement and the shorts split', () => {
    const vids = [v('a', { views: 100, durationS: 30 }), v('b', { views: 300, durationS: 59 }), v('c', { views: 1000, durationS: 300 })]
    const a = analyzeChannel(ch, vids, NOW)
    expect(a.sample).toBe(3)
    expect(a.avgViews).toBe(467)
    expect(a.medianViews).toBe(300)
    expect(a.shorts).toBe(2)
    expect(a.longForm).toBe(1)
    expect(a.engagementRate).toBeCloseTo((3 * 12) / 1400, 5)
  })

  it('ignores non-public videos and ranks the top ones', () => {
    const vids = [v('a', { views: 10 }), v('b', { views: 900, privacy: 'private' }), v('c', { views: 50 })]
    const a = analyzeChannel(ch, vids, NOW)
    expect(a.sample).toBe(2)
    expect(a.topVideos.map((x) => x.id)).toEqual(['c', 'a'])
  })

  it('does not report best day/hour or title patterns on a tiny sample', () => {
    const a = analyzeChannel(ch, [v('a'), v('b'), v('c')], NOW)
    expect(a.enoughForPatterns).toBe(false)
    expect(a.byWeekday).toBeUndefined()
    expect(a.titles).toBeUndefined()
  })

  const many = (n: number, f: (i: number) => Partial<VideoLike>) => Array.from({ length: n }, (_, i) => v(`v${i}`, f(i)))

  it('finds the best weekday by average views, in IST', () => {
    // Mondays 12:00 UTC (Mon IST) get 100 views; Wednesdays get 500.
    const vids = [
      ...many(4, (i) => ({ publishedAt: `2026-01-${String(5 + i * 7).padStart(2, '0')}T12:00:00Z`, views: 100 })),
      ...many(4, (i) => ({ publishedAt: `2026-01-${String(7 + i * 7).padStart(2, '0')}T12:00:00Z`, views: 500 })),
    ]
    const a = analyzeChannel(ch, vids, NOW)
    expect(a.enoughForPatterns).toBe(true)
    expect(a.bestWeekday).toBe('Wednesday')
    expect(a.byWeekday!.find((d) => d.day === 'Monday')!.avgViews).toBe(100)
  })

  it('uses IST so a late-evening UTC post lands on the next day', () => {
    const vids = many(6, () => ({ publishedAt: '2026-01-05T20:00:00Z', views: 10 })) // Mon 20:00 UTC = Tue 01:30 IST
    expect(analyzeChannel(ch, vids, NOW).byWeekday!.find((d) => d.day === 'Tuesday')!.count).toBe(6)
  })

  it('measures upload cadence over the last 90 days only', () => {
    const vids = many(6, (i) => ({ publishedAt: new Date(NOW - (i + 1) * 7 * 86400000).toISOString() })) // weekly
    const a = analyzeChannel(ch, [...vids, v('old', { publishedAt: '2025-01-01T00:00:00Z' })], NOW)
    expect(a.uploadsPerWeek).toBeCloseTo(6 / (90 / 7), 1)
  })

  it('describes title habits', () => {
    const vids = [
      ...many(3, (i) => ({ title: `${i + 3} cheap meals?` })),
      ...many(3, () => ({ title: 'Plain title here' })),
    ]
    const t = analyzeChannel(ch, vids, NOW).titles!
    expect(t.pctWithNumber).toBe(50)
    expect(t.pctQuestion).toBe(50)
    expect(t.avgLength).toBeGreaterThan(10)
  })

  it('lists frequent tags and title keywords, skipping stopwords', () => {
    const vids = many(6, () => ({ title: 'The best pasta recipe', tags: ['Pasta', 'quick'] }))
    const a = analyzeChannel(ch, vids, NOW)
    expect(a.topTags[0]).toEqual({ term: 'pasta', count: 6 })
    expect(a.topKeywords.map((k) => k.term)).toContain('pasta')
    expect(a.topKeywords.map((k) => k.term)).not.toContain('the')
  })

  it('handles zero-view videos without dividing by zero', () => {
    const a = analyzeChannel(ch, [v('a', { views: 0, likes: 0, comments: 0 })], NOW)
    expect(a.engagementRate).toBeUndefined()
    expect(a.avgViews).toBe(0)
  })

  it('handles Hindi titles for keywords', () => {
    const vids = many(6, () => ({ title: 'सस्ता खाना बनाएं' }))
    expect(analyzeChannel(ch, vids, NOW).topKeywords[0]!.term).toBeTruthy()
  })
})
