import type { Trend } from './types'

const decode = (s: string) => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').trim()
const tag = (xml: string, name: string) => decode(xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1] ?? '')

export function parseTrends(rss: string): Trend[] {
  return rss.split('<item>').slice(1).map((item) => ({ term: tag(item, 'title'), headline: tag(item, 'ht:news_item_title') })).filter((t) => t.term)
}

/** Google's public "Trending now" feed. No key needed. */
export async function fetchTrends(geo = 'IN', f: typeof fetch = fetch): Promise<Trend[]> {
  const res = await f(`https://trends.google.com/trending/rss?geo=${geo}`, { signal: AbortSignal.timeout(15000) })
  if (!res.ok) throw new Error(`Google Trends feed returned ${res.status}`)
  return parseTrends(await res.text())
}
