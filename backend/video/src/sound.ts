/**
 * Sound for stills: a whoosh on every cut, a hit on the story's big moment, and a quiet music bed that ducks under the
 * voice. All of it is synthesised by ffmpeg, so there are no files to license or ship and it costs nothing.
 */
export interface Cue { atS: number; kind: 'whoosh' | 'hit' }

const RATE = 44100
const MONO = `aformat=sample_rates=${RATE}:channel_layouts=mono`

/** A rushing noise swell, about half a second. */
export const WHOOSH = `anoisesrc=d=0.55:c=pink:r=${RATE}:a=0.9,highpass=f=350,bandpass=f=1800:width_type=q:w=0.6,afade=t=in:st=0:d=0.3,afade=t=out:st=0.3:d=0.25,${MONO}`
/** A low thump that falls in pitch and dies away. */
export const HIT = `aevalsrc='sin(2*PI*t*(95-70*t))*exp(-7*t)':d=0.7:s=${RATE},${MONO}`

/** Four chords, four seconds each: C, Am, F, G. Soft sine pads with a slow swell. */
const CHORDS = [[130.81, 196, 261.63, 329.63], [110, 164.81, 220, 261.63], [87.31, 130.81, 174.61, 261.63], [98, 146.83, 196, 293.66]]
export function musicBed(totalS: number): string {
  const body = CHORDS.map((c, k) => {
    const tones = c.map((f, j) => `${(0.9 - j * 0.12).toFixed(2)}*sin(2*PI*${f}*t)`).join('+')
    return `between(mod(t,16),${k * 4},${k * 4 + 4})*(${tones})`
  }).join('+')
  const d = (totalS + 1).toFixed(2)
  return `aevalsrc='0.22*(0.8+0.2*sin(2*PI*0.2*t))*(${body})':d=${d}:s=${RATE},afade=t=in:st=0:d=1.5,afade=t=out:st=${Math.max(0, totalS - 1.5).toFixed(2)}:d=1.5,${MONO}`
}

/** A whoosh just before each cut after the first picture, and a hit at the start of the impact scene. */
export function cuesFor(scenes: { durationS: number; impact?: boolean }[]): Cue[] {
  const cues: Cue[] = []
  let at = 0
  scenes.forEach((s, i) => {
    if (i > 0) cues.push({ atS: Math.max(0, +(at - 0.1).toFixed(3)), kind: 'whoosh' })
    if (s.impact) cues.push({ atS: +at.toFixed(3), kind: 'hit' })
    at += s.durationS
  })
  return cues
}

export interface Mix {
  /** Extra ffmpeg inputs, each a lavfi source. Input 0 (the scenes) comes before them. */
  sources: string[]
  /** Filter graph fragment that takes `[0:a]` and ends in the label `[mix]`. */
  graph: string
}

export interface Levels { whoosh: number; hit: number; music: number }
// Set by measuring a render against the voice: the bed sits about 15 dB under speech in the gaps and is pulled
// lower while someone speaks; the hit is a little under the voice, the whoosh well under it.
export const LEVELS: Levels = { whoosh: 0.3, hit: 0.5, music: 2.0 }

/**
 * Voice (input 0) plus effects and music. The music is compressed whenever the voice is speaking, so it sits under the
 * narration. Returns `null` when there is nothing to add.
 */
export function buildMix(o: { cues: Cue[]; totalS: number; music: boolean; levels?: Levels }): Mix | null {
  const lv = o.levels ?? LEVELS
  const whooshes = o.cues.filter((c) => c.kind === 'whoosh')
  const hits = o.cues.filter((c) => c.kind === 'hit')
  const sources: string[] = []
  const steps: string[] = []
  const layers: string[] = ['[vmain]']
  const next = () => sources.length + 1

  if (!whooshes.length && !hits.length && !o.music) return null
  steps.push(`[0:a]${o.music ? 'asplit=2[vmain][vsc]' : 'anull[vmain]'}`)

  if (whooshes.length) {
    const idx = next(); sources.push(WHOOSH)
    steps.push(whooshes.length === 1 ? `[${idx}:a]anull[wsrc0]` : `[${idx}:a]asplit=${whooshes.length}${whooshes.map((_, k) => `[wsrc${k}]`).join('')}`)
    whooshes.forEach((c, k) => { const ms = Math.round(c.atS * 1000); steps.push(`[wsrc${k}]adelay=${ms}|${ms},volume=${lv.whoosh}[w${k}]`); layers.push(`[w${k}]`) })
  }
  if (hits.length) {
    const idx = next(); sources.push(HIT)
    steps.push(hits.length === 1 ? `[${idx}:a]anull[hsrc0]` : `[${idx}:a]asplit=${hits.length}${hits.map((_, k) => `[hsrc${k}]`).join('')}`)
    hits.forEach((c, k) => { const ms = Math.round(c.atS * 1000); steps.push(`[hsrc${k}]adelay=${ms}|${ms},volume=${lv.hit}[h${k}]`); layers.push(`[h${k}]`) })
  }
  if (o.music) {
    const idx = next(); sources.push(musicBed(o.totalS))
    steps.push(`[${idx}:a]volume=${lv.music}[mraw]`)
    steps.push('[mraw][vsc]sidechaincompress=threshold=0.015:ratio=12:attack=20:release=400:makeup=1[mduck]')
    layers.push('[mduck]')
  }
  steps.push(`${layers.join('')}amix=inputs=${layers.length}:normalize=0:duration=first[mix]`)
  return { sources, graph: steps.join(';') }
}
