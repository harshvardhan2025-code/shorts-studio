import { describe, it, expect } from 'vitest'
import { ScriptSchema, type Script } from '@shorts/core'
import { charactersIn, ownVoiceScenes, scenesOf, voiceOf } from './pipeline'

const script = (): Script => ScriptSchema.parse({
  hook: 'A tiny mouse saved a lion', cta: 'Follow', title: 'T', description: '', caption: '', hashtags: [], language: 'en',
  characters: [
    { name: 'Mimi', look: 'a small brown mouse', voice: { gender: 'female', age: 'child', tone: 'playful, high' } },
    { name: 'Raja', look: 'a huge golden lion', voice: { gender: 'banana', age: 'adult' } },
    { name: 'Crow', look: 'a black crow' },
  ],
  beats: [
    { text: 'Mimi lived by the river.', speaker: 'Mimi', visual: { kind: 'ai', query: 'river' } },
    { text: 'I am small, but I will help you.', speaker: ' mimi ', visual: { kind: 'ai', query: 'a' } },
    { text: 'Roar!', speaker: 'Raja', visual: { kind: 'ai', query: 'b' } },
    { text: 'The net fell.', visual: { kind: 'ai', query: 'c' } },
    { text: 'Free!', speaker: 'Nobody', visual: { kind: 'ai', query: 'd' } },
  ],
})

describe('who speaks a scene', () => {
  it('scene 1 (hook + beat 1) is always the narrator, others follow beat.speaker', () => {
    expect(scenesOf(script()).map((s) => s.speaker)).toEqual([undefined, 'mimi', 'Raja', undefined, 'Nobody'])
  })
  it('in dialogue or mixed a character can say scene 1 (hook + beat 1); in narrated, or with no delivery, still the narrator', () => {
    for (const delivery of ['dialogue', 'mixed'] as const) {
      expect(scenesOf({ ...script(), delivery }).map((s) => s.speaker)).toEqual(['Mimi', 'mimi', 'Raja', undefined, 'Nobody'])
    }
    for (const delivery of ['narrated', undefined] as const) {
      expect(scenesOf({ ...script(), delivery })[0]!.speaker).toBeUndefined()
    }
  })
  it('a character who speaks a beat is in its picture even when the writer forgot to list them', () => {
    const sc = script()
    const beat = { ...sc.beats[2]!, characters: ['Crow'] }
    expect(charactersIn(sc, beat).map((c) => c.name).sort()).toEqual(['Crow', 'Raja'])
  })
  it('a speaker is matched to a character ignoring case and spaces, and carries that character\'s voice', () => {
    expect(voiceOf(script(), 'mimi')).toEqual({ id: 'Mimi', voice: { gender: 'female', age: 'child', tone: 'playful, high' } })
  })
  it('the narrator, an unknown speaker and a character without a voice get no voice spec', () => {
    expect(voiceOf(script())).toEqual({ id: 'narrator' })
    expect(voiceOf(script(), 'Nobody')).toEqual({ id: 'narrator' })
    expect(voiceOf(script(), 'Crow').voice).toBeUndefined()
  })
  it('a voice value we do not know gets a safe default instead of failing the script', () => {
    expect(voiceOf(script(), 'Raja').voice).toEqual({ gender: 'male', age: 'adult' })
  })
})

describe('where the user\'s own voice is used', () => {
  const withMarks = (marks: (boolean | undefined)[]) => {
    const s = script()
    s.beats.forEach((b, i) => { b.ownVoice = marks[i] })
    return s
  }
  it('is nowhere when the user\'s voice is off', () => {
    expect(ownVoiceScenes(script(), undefined)).toEqual([false, false, false, false, false])
  })
  it('with no note it reads every narrated scene and leaves characters their own voices', () => {
    // scenes: 1 hook+beat 1 (narrator), 2 Mimi, 3 Raja, 4 no speaker, 5 unknown speaker (narrator)
    expect(ownVoiceScenes(script(), { where: '' })).toEqual([true, false, false, true, true])
    expect(ownVoiceScenes(script(), { where: '   ' })).toEqual([true, false, false, true, true])
  })
  it('with a note it reads only the beats the script marked, and never a character\'s lines', () => {
    expect(ownVoiceScenes(withMarks([true, undefined, undefined, undefined, true]), { where: 'intro and end' })).toEqual([true, false, false, false, true])
    expect(ownVoiceScenes(withMarks([undefined, true, undefined, undefined, undefined]), { where: 'when mimi talks' })).toEqual([true, false, false, true, true])
  })
  it('with a note but no marked beat it falls back to every narrated scene', () => {
    expect(ownVoiceScenes(withMarks([]), { where: 'the intro' })).toEqual([true, false, false, true, true])
  })
})
