import { describe, expect, it } from 'vitest'
import { youtubeSource } from './youtube'

/** Answers search with no videos, so only the first request is made. */
const fake = () => {
  const seen: { url: string; headers?: HeadersInit }[] = []
  const fetch = (async (url: string, init?: RequestInit) => {
    seen.push({ url, headers: init?.headers })
    return new Response(JSON.stringify({ items: [] }), { headers: { 'content-type': 'application/json' } })
  }) as unknown as typeof globalThis.fetch
  return { seen, fetch }
}

describe('YouTube source', () => {
  it('uses a plain API key, without a channel token, for test runs', async () => {
    const { seen, fetch } = fake()
    await youtubeSource({ apiKey: 'AIza-test', language: 'en', fetch }).search('api-key term')
    const u = new URL(seen[0]!.url)
    expect(u.pathname).toBe('/youtube/v3/search')
    expect(u.searchParams.get('key')).toBe('AIza-test')
    expect(seen[0]!.headers).toBeUndefined()
  })
  it('uses the channel token as a Bearer header otherwise', async () => {
    const { seen, fetch } = fake()
    await youtubeSource({ token: async () => 'tok', language: 'en', fetch }).search('token term')
    expect(new URL(seen[0]!.url).searchParams.has('key')).toBe(false)
    expect(seen[0]!.headers).toEqual({ authorization: 'Bearer tok' })
  })
})

describe('YouTube most viewed Shorts with no keyword', () => {
  const item = (id: string, seconds: number) => ({
    id, snippet: { title: id, channelId: 'c1', channelTitle: 'c1', publishedAt: new Date(Date.now() - 864e5).toISOString() },
    statistics: { viewCount: '1000' }, contentDetails: { duration: `PT${seconds}S` },
  })
  const aiItem = (id: string) => ({ ...item(id, 30), snippet: { ...item(id, 30).snippet, title: 'Jungle story #aicartoon', description: '' } })
  it('searches with no q, newest week, by views, for the region; keeps only Shorts and adds channel sizes', async () => {
    const urls: string[] = []
    const fetch = (async (url: string) => {
      urls.push(url)
      const path = new URL(url).pathname
      const body = path.endsWith('/search') ? { items: [{ id: { videoId: 'short' } }, { id: { videoId: 'long' } }] }
        : path.endsWith('/channels') ? { items: [{ id: 'c1', statistics: { subscriberCount: '500' } }] }
        : { items: [item('short', 30), item('long', 900)] }
      return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
    }) as unknown as typeof globalThis.fetch
    const out = await youtubeSource({ apiKey: 'k', language: 'hi', region: 'ZZ', fetch }).popular!(7)
    const q = new URL(urls[0]!).searchParams
    expect(q.has('q')).toBe(false)
    expect(q.get('order')).toBe('viewCount')
    expect(q.get('regionCode')).toBe('ZZ')
    expect(q.get('videoDuration')).toBe('short')
    expect(Date.now() - Date.parse(q.get('publishedAfter')!)).toBeLessThan(7.1 * 864e5)
    expect(out.map((v) => v.id)).toEqual(['short'])
    expect(out[0]!.subs).toBe(500)
  })

  it('looks back as far as it is told, and marks videos that say they are AI-made', async () => {
    const urls: string[] = []
    const fetch = (async (url: string) => {
      urls.push(url)
      const path = new URL(url).pathname
      const body = path.endsWith('/search') ? { items: [{ id: { videoId: 'ai' } }, { id: { videoId: 'plain' } }] }
        : path.endsWith('/channels') ? { items: [{ id: 'c1', statistics: { subscriberCount: '500' } }] }
        : { items: [aiItem('ai'), item('plain', 30)] }
      return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
    }) as unknown as typeof globalThis.fetch
    const src = youtubeSource({ apiKey: 'k', language: 'hi', region: 'ZZ', fetch })
    const day = await src.popular!(1)
    expect(Date.now() - Date.parse(new URL(urls[0]!).searchParams.get('publishedAfter')!)).toBeLessThan(1.1 * 864e5)
    expect(day.map((v) => [v.id, v.ai])).toEqual([['ai', true], ['plain', false]])
    // A different window is a different search, not a cache hit on the first.
    const before = urls.length
    await src.popular!(30)
    expect(urls.length).toBeGreaterThan(before)
  })
})
