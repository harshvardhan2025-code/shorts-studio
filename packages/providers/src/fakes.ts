import { fingerprint } from '@shorts/core'
import type { Providers, WordTiming } from './types'

export interface FakeOptions {
  /** 'always' makes every script violate a check (title too long); 'first' only the first attempt. */
  failScripts?: 'always' | 'first'
}

const enc = (s: string) => new TextEncoder().encode(s)

function timings(text: string): WordTiming[] {
  let t = 0.3
  return text.split(/\s+/).filter(Boolean).map((word) => {
    const w = { word, startS: +t.toFixed(2), endS: +(t + 0.37).toFixed(2) }
    t += 0.37
    return w
  })
}

export function makeFakeProviders(opts: FakeOptions = {}): Providers {
  return {
    llm: {
      async json({ task, schema, prompt, attempt = 1 }) {
        let data: unknown
        if (task === 'fill') {
          data = { name: 'Fake Channel', niche: 'budget cooking', audience: 'students', tone: 'friendly', language: 'en' }
        } else if (task === 'enrich') {
          data = { keywords: ['budget meals', 'student recipes'], competitors: ['Fake Kitchen'], pillars: ['cheap', 'fast'] }
        } else if (task === 'policy') {
          data = { ok: true }
        } else if (task === 'clarity') {
          data = { clear: true, problems: [] }
        } else if (task === 'summary') {
          data = { summary: 'A short about the topic.', hookAnswered: true }
        } else if (task === 'match') {
          data = { match: true, gap: '' }
        } else {
          const bad = opts.failScripts === 'always' || (opts.failScripts === 'first' && attempt === 1)
          const beats = [1, 2, 3, 4, 5, 6].map((i) => ({
            text: Array.from({ length: 17 }, (_, k) => (k === 7 ? `word${i}x${k}.` : `word${i}x${k}`)).join(' '),
            visual: i === 2 ? { kind: 'ai' as const, query: `hero ${i}`, prompt: `cinematic shot ${i}` } : { kind: 'stock' as const, query: `food ${i}` },
            onScreen: bad && i === 3 ? 'this overlay text is far too long to fit in two short lines of thirty two characters' : `step ${i}`,
          }))
          data = {
            hook: 'Cheap meals any student can cook', beats, cta: 'Follow for more',
            title: `[Sample] ${prompt.replace(/^\[Sample\]\s*/, '').slice(0, 40)}`, description: 'desc', caption: 'caption',
            hashtags: ['#a', '#b', '#c'], language: 'en',
          }
        }
        return { data: schema.parse(data), usd: 0.01 }
      },
    },
    tts: {
      async speak(text) {
        return { audio: enc(`VOICE:${text}`), words: timings(text), usd: 0.01 }
      },
    },
    stock: {
      async search(q) {
        return [1, 2, 3].map((n) => ({ id: `stock-${fingerprint(q)}-${n}`, url: `fake://stock/${q}/${n}` }))
      },
    },
    videoGen: { async generate(prompt) { return { file: enc(`AICLIP:${prompt}`), usd: 0.2 } } },
    research: {
      async discover(keywords, _niche, count = 10) {
        const topics = Array.from({ length: count }, (_, i) => ({
          title: `[Sample] ${keywords[0] ?? 'topic'} idea ${i + 1}`, angle: 'angle', hook: 'hook', sources: [`https://example.com/${i}`],
          momentum: 1 - i * 0.08, fit: 0.8, saturation: 0.3, freshness: 0.7,
        }))
        return { topics, usd: 0.01 }
      },
    },
    renderer: {
      async render({ words, clips }) {
        const last = words[words.length - 1]?.endS ?? 0
        return { file: enc(`MP4(${clips.length} clips)`), thumb: enc('JPG'), durationS: +last.toFixed(2), firstWordAtS: words[0]?.startS ?? 0, usd: 0 }
      },
    },
    storage: { async put() {} },
  }
}
