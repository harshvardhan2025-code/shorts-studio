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
