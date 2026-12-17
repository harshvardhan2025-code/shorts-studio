import { describe, expect, it } from 'vitest'
import { makePollinationsText } from './pollinations'

const reply = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 4 } }))

describe('pollinations text client', () => {
  it('returns the JSON and reports the tokens used', async () => {
    const t = makePollinationsText({ apiKey: 'k', fetch: async () => reply('```json\n{"a":1}\n```') })
    expect(await t.json('p', {})).toEqual({ a: 1 })
    expect(t.drainUsage!()).toEqual([{ provider: 'pollinations', model: 'openai/gpt-6-luna', inputTokens: 10, outputTokens: 4 }])
  })

  it('moves to the next model on a failure or a reply that is not JSON', async () => {
    const answers = [new Response('{"error":{"message":"gone"}}', { status: 404 }), reply('not json'), reply('{"b":2}')]
    const t = makePollinationsText({ apiKey: 'k', fetch: async () => answers.shift()!, log: () => {} })
    expect(await t.json('p', {})).toEqual({ b: 2 })
  })

  it('stops at once on a bad key, and refuses videos', async () => {
    let calls = 0
    const t = makePollinationsText({ apiKey: 'k', fetch: async () => { calls++; return new Response('{}', { status: 401 }) } })
    await expect(t.json('p', {})).rejects.toThrow('Pollinations request failed')
    await expect(t.json('p', {}, ['https://youtu.be/x'])).rejects.toThrow('cannot watch videos')
    expect(calls).toBe(1)
  })
})
