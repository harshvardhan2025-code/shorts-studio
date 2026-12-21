import { describe, it, expect } from 'vitest'
import { ScriptSchema, type Script } from '@shorts/core'
import { charactersIn, picturePromptOf, scenesOf } from './pipeline'

const MOUSE = 'a small brown mouse with big round ears and a red scarf'
const LION = 'a huge golden lion with a thick orange mane and a scarred left ear'
const base = (over: Partial<Script> = {}): Script => ScriptSchema.parse({
  hook: 'A tiny mouse saved a lion', cta: 'Follow', title: 'T', description: '', caption: '', hashtags: [], language: 'en',
  characters: [{ name: 'Mimi', look: MOUSE }, { name: 'Raja', look: LION }],
  beats: [
    { text: 'Mimi lived by the river.', visual: { kind: 'ai', query: 'river', prompt: 'a sunny riverbank at dawn' }, characters: ['Mimi'], shot: { framing: 'wide', camera: 'pull_out', focus: { x: 0.3, y: 0.6 } } },
    { text: 'Raja roared.', visual: { kind: 'ai', query: 'net', prompt: 'a hunter\'s net in the grass' }, characters: ['Raja'], impact: true },
    { text: 'They met.', visual: { kind: 'ai', query: 'meet', prompt: 'two friends under a banyan tree' }, characters: ['Mimi', 'Raja'], shot: { framing: 'close', camera: 'push_in', focus: { x: 0.5, y: 0.4 } } },
    { text: 'Mimi nibbled.', visual: { kind: 'ai', query: 'a' } }, { text: 'Free!', visual: { kind: 'ai', query: 'b' } },
  ],
  ...over,
})

describe('picture prompts keep every character looking the same', () => {
  it('copies each listed character\'s look word for word, only for the beats they are in', () => {
    const s = base()
    const [a, b, c] = scenesOf(s)
    expect(a!.prompt).toContain(`Mimi: ${MOUSE}`)
    expect(a!.prompt).not.toContain('lion')
    expect(b!.prompt).toContain(`Raja: ${LION}`)
    expect(b!.prompt).not.toContain('mouse')
    expect(c!.prompt).toContain(`Mimi: ${MOUSE}`)
    expect(c!.prompt).toContain(`Raja: ${LION}`)
  })

  it('puts the framing first and the scene last', () => {
    const p = scenesOf(base())[0]!.prompt
    expect(p.startsWith('wide establishing shot')).toBe(true)
    expect(p.endsWith('a sunny riverbank at dawn')).toBe(true)
  })

  it('finds a character by name when the model left the beat list out', () => {
    const s = base()
    const beat = s.beats[3]!
    expect(charactersIn(s, { ...beat, text: 'Raja looked down at Mimi.' }).map((c) => c.name)).toEqual(['Mimi', 'Raja'])
  })

  it('shows the only character when a script has one and the beat names nobody', () => {
    const s = base({ characters: [{ name: 'Mimi', look: MOUSE }] })
    expect(charactersIn(s, s.beats[3]!).map((c) => c.name)).toEqual(['Mimi'])
  })

  it('leaves a script without characters exactly as before', () => {
    const s = base({ characters: undefined })
    expect(picturePromptOf(s, s.beats[3]!)).toBe('a')
    expect(scenesOf(s)[3]!.prompt).toBe('a')
  })

  it('passes the camera plan and the impact moment on', () => {
    const sc = scenesOf(base())
    expect(sc[0]!.shot).toMatchObject({ camera: 'pull_out' })
    expect(sc[1]!.impact).toBe(true)
  })

  it('accepts an older script and gives unknown shot values a safe default', () => {
    expect(() => ScriptSchema.parse({ ...base(), characters: undefined, beats: base().beats.map((b) => ({ text: b.text, visual: b.visual })) })).not.toThrow()
    const odd = ScriptSchema.parse({ ...base(), beats: base().beats.map((b, i) => (i === 0 ? { ...b, shot: { framing: 'dramatic', camera: 'spin', focus: { x: 9, y: 'left' } } } : b)) })
    expect(odd.beats[0]!.shot).toEqual({ framing: 'medium', camera: 'push_in', focus: { x: 0.5, y: 0.5 } })
  })
})
