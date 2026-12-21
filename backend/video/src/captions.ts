import { wrapCaption } from '@shorts/core'
import type { WordTiming } from '@shorts/providers'
import type { HeardWord } from './pollinations'

/**
 * Captions show the script's own words (Whisper may spell them differently) at Whisper's times.
 * If Whisper heard a different number of words, or none, the script's words are spread over the speech by length.
 */
export function alignWords(text: string, heard: HeardWord[], durationS: number): { words: WordTiming[]; how: 'whisper' | 'estimated' } {
  const words = text.split(/\s+/).filter(Boolean)
  if (heard.length === words.length && words.length > 0) {
    return { words: words.map((word, i) => ({ word, startS: heard[i]!.start, endS: heard[i]!.end })), how: 'whisper' }
  }
  const start = heard[0]?.start ?? Math.min(0.05, durationS)
  const end = Math.max(start, heard.at(-1)?.end ?? durationS - 0.15)
  const total = words.reduce((n, w) => n + [...w].length, 0) || 1
  let t = start
  const r2 = (n: number) => Math.round(n * 1000) / 1000
  return {
    words: words.map((word) => {
      const d = ((end - start) * [...word].length) / total
      const w = { word, startS: r2(t), endS: r2(t + d) }
      t += d
      return w
    }),
    how: 'estimated',
  }
}

const assTime = (t: number) => {
  const cs = Math.max(0, Math.round(t * 100))
  const h = Math.floor(cs / 360000), m = Math.floor(cs / 6000) % 60, s = Math.floor(cs / 100) % 60
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`
}

/** Words on screen at once. */
const GROUP = 4
const HIGHLIGHT = '{\\c&H00FFFF&}' // yellow (ASS colours are BGR)
const NORMAL = '{\\c&HFFFFFF&}'

/**
 * ASS subtitle file burned in by ffmpeg: up to 4 words at a time, the spoken word in yellow, white text with a black
 * outline in the lower third. One line per word; `words` are times in the final video.
 */
export function buildAss(words: WordTiming[], o: { font: string; width: number; height: number; hook?: { text: string; untilS: number } }): string {
  const lines: string[] = []
  // The hook as big text near the top for the first moments, so the first frame already says what the short is about.
  if (o.hook?.text.trim()) {
    const text = wrapCaption(o.hook.text.replace(/[{}\\]/g, ' '), 18).slice(0, 3).join('\\N')
    lines.push(`Dialogue: 1,${assTime(0)},${assTime(Math.max(0.5, o.hook.untilS))},Hook,,0,0,0,,{\\fad(150,300)}${text}`)
  }
  for (let g = 0; g < words.length; g += GROUP) {
    const group = words.slice(g, g + GROUP)
    group.forEach((cur, k) => {
      const end = k < group.length - 1 ? group[k + 1]!.startS : cur.endS
      const text = group.map((w) => (w === cur ? `${HIGHLIGHT}${w.word}${NORMAL}` : w.word)).join(' ')
      lines.push(`Dialogue: 0,${assTime(cur.startS)},${assTime(end)},Cap,,0,0,0,,${text}`)
    })
  }
  return `[Script Info]
ScriptType: v4.00+
PlayResX: ${o.width}
PlayResY: ${o.height}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,${o.font},84,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,6,2,2,60,60,420,1
Style: Hook,${o.font},100,&H0000F0FF,&H0000F0FF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,8,3,8,70,70,330,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${lines.join('\n')}
`
}
