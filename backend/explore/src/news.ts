import type { Article } from '@shorts/core'
import type { NewsSource } from './types'

/**
 * Google News search as RSS: public, no key, India edition. Not an official API (Google does not document it), so a change
 * on their side shows up as a failed search, which callers turn into a note. Each item has a real publish date.
 */
export const GOOGLE_NEWS_URL = 'https://news.google.com/rss/search'

const decode = (s: string) =>
  s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").trim()
const tag = (block: string, name: string) => decode(block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? '')

/** The items of a Google News RSS feed, newest first. Titles end with " - Source", which is removed (the source is kept apart). */
export function parseNews(xml: string): Omit<Article, 'id'>[] {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, b]) => {
    const site = tag(b!, 'source')
    const raw = tag(b!, 'title')
    const title = site && raw.endsWith(` - ${site}`) ? raw.slice(0, -(site.length + 3)).trim() : raw
    const t = Date.parse(tag(b!, 'pubDate'))
    return { title, site, url: tag(b!, 'link'), date: Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10), snippet: '', from: 'news' as const }
  })
  return items.filter((x) => x.title && x.url).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
}

export function googleNews(o: { language: 'en' | 'hi'; count?: number; fetch?: typeof fetch }): NewsSource {
  const f = o.fetch ?? fetch
  const edition = o.language === 'hi' ? 'hl=hi&gl=IN&ceid=IN:hi' : 'hl=en-IN&gl=IN&ceid=IN:en'
  return {
    async search(query, days) {
      const res = await f(`${GOOGLE_NEWS_URL}?q=${encodeURIComponent(`${query} when:${days}d`)}&${edition}`, { headers: { 'User-Agent': 'Mozilla/5.0 (shorts-studio)' }, signal: AbortSignal.timeout(15_000) })
      if (!res.ok) throw new Error(`Google News ${res.status}`)
      return parseNews(await res.text()).slice(0, o.count ?? 10)
    },
  }
}
