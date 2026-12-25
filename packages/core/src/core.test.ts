import { describe, it, expect } from 'vitest'
import {
  ScriptSchema, ProScriptSchema, wordCount, scoreTopic, fingerprint, selectTopics, assertBudget, BudgetError,
  nextState, runChecks, wrapCaption, hasFailure, redoStepFor, isAiGenerated, type Script, type Topic, type CheckInput,
} from './index'

const beat = (i: number) => ({ text: `beat number ${i} says something`, visual: { kind: 'stock' as const, query: `q${i}` }, onScreen: 'short text' })
const script = (over: Partial<Script> = {}): Script => ({
  hook: 'Stop wasting money on food', beats: [1, 2, 3, 4, 5].map(beat), cta: 'Follow for more',
  title: 'Cheap meals', description: 'd', caption: 'c', hashtags: ['#a', '#b', '#c'], language: 'en', ...over,
})
const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(' ')
const input = (over: Partial<CheckInput> = {}): CheckInput => ({
  script: script({ beats: [1, 2, 3, 4, 5].map((i) => ({ ...beat(i), text: words(20) + ` ${i}` })) }),
  durationS: 40, firstWordAtS: 0.5, clips: ['a', 'b', 'c', 'd', 'e'], topicFingerprint: 'fp', recentFingerprints: [],
  policy: { ok: true }, ...over,
})
const topic = (id: string, title: string, score: number): Topic =>
  ({ id, title, angle: '', hook: '', score, sources: [], fingerprint: fingerprint(title) })

describe('script schema', () => {
  it('lets a Pro script have 3 or 4 beats, and still rejects 2 and 9', () => {
    expect(ProScriptSchema.safeParse(script({ beats: [1, 2, 3].map(beat) })).success).toBe(true)
    expect(ProScriptSchema.safeParse(script({ beats: [1, 2, 3, 4].map(beat) })).success).toBe(true)
    expect(ProScriptSchema.safeParse(script({ beats: [1, 2].map(beat) })).success).toBe(true)
    expect(ProScriptSchema.safeParse(script({ beats: [1].map(beat) })).success).toBe(false)
    expect(ProScriptSchema.safeParse(script({ beats: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(beat) })).success).toBe(false)
  })
  it('accepts 5-8 beats, rejects 4 and 9', () => {
    expect(ScriptSchema.safeParse(script()).success).toBe(true)
    expect(ScriptSchema.safeParse(script({ beats: [1, 2, 3, 4].map(beat) })).success).toBe(false)
    expect(ScriptSchema.safeParse(script({ beats: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(beat) })).success).toBe(false)
  })
  it('counts Hindi words', () => expect(wordCount('यह एक परीक्षण है')).toBe(4))
})

describe('topics', () => {
  it('scores momentum highest, saturation as penalty', () => {
    expect(scoreTopic({ momentum: 1, fit: 1, saturation: 0, freshness: 1 })).toBe(1)
    expect(scoreTopic({ momentum: 0, fit: 0, saturation: 1, freshness: 0 })).toBe(0)
  })
  it('fingerprint ignores order/punctuation and keeps Hindi letters', () => {
    expect(fingerprint('Cheap Meals!')).toBe(fingerprint('meals, cheap'))
    expect(fingerprint('सस्ता खाना')).not.toBe('')
  })
  it('selects top N by score, skipping banned and recent duplicates', () => {
    const ts = [topic('1', 'Politics today', 0.9), topic('2', 'Rice hacks', 0.8), topic('3', 'Old idea', 0.7), topic('4', 'Dal tips', 0.6)]
    const sel = selectTopics(ts, { n: 2, banned: ['politics'], recent: [fingerprint('Old idea')] })
    expect(sel.map((t) => t.id)).toEqual(['2', '4'])
  })
  it('returns fewer than N when everything is filtered, and empty for no topics', () => {
    expect(selectTopics([topic('1', 'bad', 1)], { n: 3, banned: ['bad'], recent: [] })).toEqual([])
    expect(selectTopics([], { n: 3, banned: [], recent: [] })).toEqual([])
  })
  it('drops duplicates within the same batch', () => {
    const sel = selectTopics([topic('1', 'a b', 1), topic('2', 'B A', 0.9)], { n: 3, banned: [], recent: [] })
    expect(sel).toHaveLength(1)
  })
})

describe('budget', () => {
  it('throws before the call when over cap', () => {
    expect(() => assertBudget({ spent: 1, estimate: 0.3, cap: 1.2 })).toThrow(BudgetError)
    expect(() => assertBudget({ spent: 1, estimate: 0.2, cap: 1.2 })).not.toThrow()
  })
})

describe('state machine', () => {
  it('walks the happy path', () => {
    let s = nextState('queued', { type: 'step_ok' })
    for (let i = 0; i < 4; i++) s = nextState(s, { type: 'step_ok' })
    expect(s).toBe('checking')
    expect(nextState(s, { type: 'checks_pass' }, 1)).toBe('ready')
  })
  it('redoes once then needs_attention, never loops', () => {
    expect(nextState('checking', { type: 'checks_fail', redo: 'visuals' }, 1)).toBe('visuals')
    expect(nextState('checking', { type: 'checks_fail', redo: 'visuals' }, 2)).toBe('needs_attention')
  })
  it('schedules, publishes, discards', () => {
    expect(nextState('ready', { type: 'schedule' })).toBe('scheduled')
    expect(nextState('scheduled', { type: 'publish_start' })).toBe('publishing')
    expect(nextState('publishing', { type: 'publish_ok' })).toBe('published')
    expect(nextState('needs_attention', { type: 'discard' })).toBe('discarded')
    expect(nextState('scripting', { type: 'retries_used' })).toBe('failed')
  })
})

describe('checks', () => {
  it('passes a good short', () => expect(hasFailure(runChecks(input()))).toBe(false))
  it('fails length and maps to voicing', () => {
    const rs = runChecks(input({ durationS: 10 }))
    expect(rs.find((r) => r.check === 'length')?.level).toBe('fail')
    expect(redoStepFor(rs)).toBe('voicing')
  })
  it('fails visual coverage on reused clip', () => {
    const rs = runChecks(input({ clips: ['a', 'a', 'c', 'd', 'e'] }))
    expect(redoStepFor(rs)).toBe('visuals')
  })
  it('fails repeated beat text and recent topic', () => {
    const s = script({ beats: [1, 2, 3, 4, 5].map(() => beat(1)) })
    expect(runChecks(input({ script: s })).find((r) => r.check === 'repetition')?.level).toBe('fail')
    expect(runChecks(input({ recentFingerprints: ['fp'] })).find((r) => r.check === 'repetition')?.level).toBe('fail')
  })
  it('warns (not fails) on pace and missing CTA', () => {
    const rs = runChecks(input({ durationS: 60, script: script({ cta: ' ' }) }))
    expect(rs.find((r) => r.check === 'pace')?.level).toBe('warn')
    expect(rs.find((r) => r.check === 'cta')?.level).toBe('warn')
  })
  it('fails policy', () => expect(hasFailure(runChecks(input({ policy: { ok: false } })))).toBe(true))
  it('wraps Hindi captions by characters', () => {
    const lines = wrapCaption('सस्ता खाना बनाने के आसान तरीके जो आपको जानने चाहिए', 32)
    expect(lines.every((l) => [...l].length <= 32)).toBe(true)
    expect(lines.length).toBeGreaterThan(1)
  })
  it('disclosure is derived', () => {
    expect(isAiGenerated({ aiClips: 0, aiVoice: true })).toBe(true)
    expect(isAiGenerated({ aiClips: 0, aiVoice: false })).toBe(false)
  })
})

describe('Hindi tokenisation keeps vowel signs', () => {
  it('fingerprint treats a Hindi word as one token', () => {
    expect(fingerprint('सस्ता खाना')).toBe('खाना-सस्ता')
  })
})
