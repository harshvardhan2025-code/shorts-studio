import { describe, expect, it } from 'vitest'
import { scriptLint } from './lint'

const script = (hook: string, beats: string[], language: 'en' | 'hi' = 'en') => ({
  hook, language, beats: beats.map((text) => ({ text, visual: { kind: 'ai' as const, query: 'q' } })),
})

describe('scriptLint', () => {
  it('passes plain, short sentences', () => {
    expect(scriptLint(script('Mina fed a sparrow', ['She left three crumbs. It took one and flew off.', 'Next day it came back.']))).toEqual([])
  })
  it('flags a sentence of more than 16 words and quotes how it starts', () => {
    const long = 'That is the trick: a roast makes one feature memorable while quietly choosing the scoreboard for everyone else watching'
    const out = scriptLint(script('Phones argue', [long]))
    expect(out).toHaveLength(1)
    expect(out[0]).toMatch(/That is the trick: a roast…/)
    expect(out[0]).toMatch(/19 words long/)
  })
  it('counts sentences, not beats: two short sentences in one beat are fine', () => {
    const beat = 'one two three four five six seven eight. one two three four five six seven eight nine ten.'
    expect(scriptLint(script('Short hook', [beat]))).toEqual([])
  })
  it('splits on the Hindi danda too', () => {
    const beat = Array.from({ length: 9 }, () => 'शब्द').join(' ') + '। ' + Array.from({ length: 9 }, () => 'बात').join(' ') + '।'
    expect(scriptLint(script('छोटी बात', [beat], 'hi'))).toEqual([])
  })
  it('flags a hook of more than 12 words', () => {
    const hook = 'one two three four five six seven eight nine ten eleven twelve thirteen'
    expect(scriptLint(script(hook, ['ok']))[0]).toMatch(/hook is 13 words/)
  })
  it('flags a hook that teases a secret, in English and Hindi', () => {
    expect(scriptLint(script('A tiny bird came back carrying a secret', ['ok']))[0]).toMatch(/teases a secret or a surprise/)
    expect(scriptLint(script("You won't believe this", ['ok']))[0]).toMatch(/teases/)
    expect(scriptLint(script('चिड़िया का राज़', ['ok'], 'hi'))[0]).toMatch(/teases/)
  })
  it('flags a written word, and puts the worst problem first, at most 4', () => {
    const out = scriptLint(script('A secret about phones', ['We shall utilize it.', 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen']))
    expect(out[0]).toMatch(/teases/)
    expect(out.some((x) => /utilize/.test(x))).toBe(true)
    expect(out.length).toBeLessThanOrEqual(4)
    expect(scriptLint(script('Hindi', ['उसके तत्पश्चात वह घर गया।'], 'hi')).join(' ')).toMatch(/तत्पश्चात/)
  })
})

describe('fragment beats', () => {
  it('flags 2 or more beats that are headings, in English and Hindi, but lets one short beat pass', async () => {
    const { tooFragmented } = await import('./lint')
    const full = 'Buying a home adds stamp duty and repairs.'
    expect(tooFragmented(script('Rent or buy?', ['Stamp duty, repairs.', 'Rent may add fees.', full]))).toBe(true)
    expect(tooFragmented(script('किराया या खरीद?', ['खरीद के खर्च।', 'स्टाम्प ड्यूटी, रखरखाव।', full], 'hi'))).toBe(true)
    expect(tooFragmented(script('Rent or buy?', ['Do the math.', full, full]))).toBe(false)
    expect(scriptLint(script('Rent or buy?', ['Stamp duty, repairs.', 'Rent may add fees.', full]))[0]).toMatch(/2 beats are headings/)
  })
})
