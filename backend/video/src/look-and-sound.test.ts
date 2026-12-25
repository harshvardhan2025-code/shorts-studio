import { describe, it, expect } from 'vitest'
import { buildAss } from './captions'
import { basicConfig } from './config'
import { zoompanFor } from './motion'
import { buildMix, cuesFor, musicBed } from './sound'

const size = { width: 1080, height: 1920, fps: 30 }
const words = [{ word: 'Once', startS: 0.2, endS: 0.5 }, { word: 'upon', startS: 0.5, endS: 0.9 }]

describe('camera moves', () => {
  it('eases, stays inside the picture and aims at the focus point', () => {
    const z = zoompanFor({ framing: 'medium', camera: 'push_in', focus: { x: 0.25, y: 0.7 } }, 0, 240, size)
    expect(z).toContain('(on/240)*(on/240)*(3-2*on/240)') // smoothstep, not a straight line
    expect(z).toContain('0.25')
    expect(z).toContain('max(0,min(iw-iw/zoom')
    expect(z).toContain('d=240:s=1080x1920:fps=30')
  })
  it('has a different move for every camera', () => {
    const moves = (['push_in', 'pull_out', 'pan_left', 'pan_right'] as const).map((camera) => zoompanFor({ framing: 'wide', camera, focus: { x: 0.5, y: 0.5 } }, 0, 90, size))
    expect(new Set(moves).size).toBe(4)
  })
  it('falls back to push in then pull out when there is no shot plan', () => {
    expect(zoompanFor(undefined, 0, 90, size)).toContain('z=\'1+0.12*')
    expect(zoompanFor(undefined, 1, 90, size)).toContain('z=\'1.12-0.12*')
  })
})

describe('hook on the first frame', () => {
  it('adds the hook as big top text for the first moments', () => {
    const ass = buildAss(words, { font: 'F', width: 1080, height: 1920, hook: { text: 'A tiny mouse saved the mighty lion', untilS: 2.4 } })
    expect(ass).toMatch(/Style: Hook,F,100/)
    expect(ass).toMatch(/Dialogue: 1,0:00:00\.00,0:00:02\.40,Hook,,0,0,0,,\{\\fad\(150,300\)\}A tiny mouse saved\\Nthe mighty lion/)
  })
  it('adds nothing without a hook, and strips characters that would break the file', () => {
    expect(buildAss(words, { font: 'F', width: 1080, height: 1920 })).not.toContain('Dialogue: 1,')
    expect(buildAss(words, { font: 'F', width: 1080, height: 1920, hook: { text: 'Hi {\\b1}there', untilS: 1 } })).not.toContain('{\\b1}')
  })
})

describe('sound', () => {
  const scenes = [{ durationS: 4 }, { durationS: 5 }, { durationS: 3, impact: true }, { durationS: 6 }]
  it('puts a whoosh just before each cut and a hit on the impact scene', () => {
    expect(cuesFor(scenes)).toEqual([
      { atS: 3.9, kind: 'whoosh' }, { atS: 8.9, kind: 'whoosh' }, { atS: 9, kind: 'hit' }, { atS: 11.9, kind: 'whoosh' },
    ])
  })
  it('builds a mix that ends in [mix], ducks the music and uses one input per source', () => {
    const m = buildMix({ cues: cuesFor(scenes), totalS: 18, music: true })!
    expect(m.sources).toHaveLength(3) // whoosh, hit, music
    expect(m.graph).toContain('asplit=3') // three whooshes from one source
    expect(m.graph).toContain('adelay=3900|3900')
    expect(m.graph).toContain('sidechaincompress')
    expect(m.graph).toMatch(/\[mix\]$/)
  })
  it('works with only music, only effects, and returns null for nothing', () => {
    expect(buildMix({ cues: [], totalS: 10, music: true })!.sources).toHaveLength(1)
    const sfx = buildMix({ cues: cuesFor(scenes), totalS: 18, music: false })!
    expect(sfx.graph).not.toContain('sidechaincompress')
    expect(sfx.graph).toContain('[0:a]anull[vmain]')
    expect(buildMix({ cues: [], totalS: 10, music: false })).toBeNull()
  })
  it('makes music that covers the whole video and fades out at the end', () => {
    expect(musicBed(30)).toContain('d=31.00')
    expect(musicBed(30)).toContain('afade=t=out:st=28.50')
  })
})

describe('config', () => {
  it('uses the cloned base voice, ElevenLabs for premium, and both sound layers by default, and obeys the off switches', () => {
    const c = basicConfig({})
    expect(c.voice.base.model).toBe('zyphra/zonos3-mini')
    expect(c.voice.premium.model).toBe('elevenlabs/eleven-v4')
    expect(c.sound).toEqual({ sfx: true, music: true })
    expect(basicConfig({ SFX: 'off', MUSIC: 'off' }).sound).toEqual({ sfx: false, music: false })
  })
})
