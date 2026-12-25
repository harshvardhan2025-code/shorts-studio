import type { Article } from '@shorts/core'
import type { WebSource } from './types'

/** LangSearch web search: POST /v1/web-search with a Bearer key. Free plan, metered in tokens per day. */
export const LANGSEARCH_URL = 'https://api.langsearch.com/v1/web-search'

interface Result { name?: string | null; url?: string; displayUrl?: string | null; snippet?: string | null; datePublished?: string | null }

/** The site a result is from, from its display URL or URL: "business-standard.com". */
export function siteOf(r: { url?: string; displayUrl?: string | null }): string {
  try { return new URL(r.url ?? '').hostname.replace(/^www\./, '') } catch { return (r.displayUrl ?? '').split('/')[0]!.replace(/^www\./, '') }
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
/**
 * A publish date written in the article text, when the search gave none: "Posted: December 04, 2026", "First Published: Dec 07
 * 2026 | 11:04 AM IST", "Updated: 7 December 2026". Only after one of those words, so a date the article merely mentions is
 * not taken as its own. Null when there is none.
 */
export function dateFromText(text: string): string | null {
  const m = text.match(/(?:posted|published|updated|last updated)\s*(?:on)?\s*:?\s*(?:(\d{1,2})\s+([a-z]{3,9})\.?,?\s+(\d{4})|([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4}))/i)
  if (!m) return null
  const [day, mon, year] = m[1] ? [m[1], m[2]!, m[3]!] : [m[5]!, m[4]!, m[6]!]
  const k = MONTHS.indexOf(mon.slice(0, 3).toLowerCase())
  if (k < 0 || +day < 1 || +day > 31) return null
  return `${year}-${String(k + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** Characters of each article's text kept for the model: LangSearch returns the article text, typically about 2,300 characters. */
export const ARTICLE_CHARS = 1500

/**
 * Web search for researching the user's idea. Returns up to `count` results as articles (title, site, url, date, snippet),
 * without ids: the caller numbers them. Throws on an error status, with LangSearch's own message when it gives one.
 */
export function langSearch(o: { apiKey: string; count?: number; fetch?: typeof fetch }): WebSource {
  const f = o.fetch ?? fetch
  return {
    async search(query, freshness) {
      const res = await f(LANGSEARCH_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${o.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, freshness, count: Math.min(50, o.count ?? 10) }),
        signal: AbortSignal.timeout(20_000),
      })
      const body = (await res.json().catch(() => ({}))) as { message?: string; msg?: string; data?: { webPages?: { value?: Result[] } } }
      if (!res.ok) throw new Error(`LangSearch ${res.status}: ${body.message ?? body.msg ?? res.statusText}`)
      // The time filter is not a publish date: undated results of a past-week search were months old. So the date is only
      // LangSearch's own, or one read from the text; otherwise it stays unknown.
      return (body.data?.webPages?.value ?? []).filter((r) => r.url && r.name).map((r): Omit<Article, 'id'> => {
        const text = (r.snippet ?? '').replace(/\s+/g, ' ').trim()
        return { title: r.name!.trim(), url: r.url!, site: siteOf(r), date: r.datePublished ? r.datePublished.slice(0, 10) : dateFromText(text), snippet: text.slice(0, ARTICLE_CHARS), from: 'web' }
      })
    },
  }
}
