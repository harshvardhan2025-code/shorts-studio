import { type Script, wordCount } from './script'

export type Level = 'pass' | 'warn' | 'fail'
export interface CheckResult { check: string; level: Level; detail: string }

export interface CheckInput {
  script: Script
  durationS: number
  /** Allowed length in seconds; 20 to 60 unless set (Pro shorts are shorter). */
  durationLimits?: { minS: number; maxS: number }
  firstWordAtS: number
  /** one clip id per beat (undefined if missing) */
  clips: (string | undefined)[]
  topicFingerprint: string
  recentFingerprints: string[]
  policy: { ok: boolean; reason?: string }
  loudnessLufs?: number
  /** Picture size of the finished video, when the renderer reports it. */
  width?: number
  height?: number
  fileBytes?: number
}

/** Split into lines of at most `max` characters (code points, so Devanagari is safe). */
export function wrapCaption(text: string, max = 32): string[] {
  const lines: string[] = []
  let cur = ''
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${word}` : word
    if ([...next].length <= max) cur = next
    else { if (cur) lines.push(cur); cur = word }
  }
  if (cur) lines.push(cur)
  return lines
}

const r = (check: string, ok: boolean, detail: string, miss: Level = 'fail'): CheckResult =>
  ({ check, level: ok ? 'pass' : miss, detail: ok ? 'ok' : detail })

export function runChecks(i: CheckInput): CheckResult[] {
  const s = i.script
  const spoken = [s.hook, ...s.beats.map((b) => b.text)].join(' ')
  const wpm = (wordCount(spoken) / Math.max(i.durationS, 1)) * 60
  const badCaption = s.beats.filter((b) => b.onScreen && wrapCaption(b.onScreen).length > 2)
  const texts = s.beats.map((b) => b.text.trim().toLowerCase())
  const clips = i.clips.filter(Boolean) as string[]
  const out: CheckResult[] = [
    r('length', i.durationS >= (i.durationLimits?.minS ?? 20) && i.durationS <= (i.durationLimits?.maxS ?? 60), `duration ${i.durationS}s not in ${i.durationLimits?.minS ?? 20}-${i.durationLimits?.maxS ?? 60}`),
    r('hook_timing', i.firstWordAtS <= 1.5 && wordCount(s.hook) <= 12,
      `first word at ${i.firstWordAtS}s, hook ${wordCount(s.hook)} words (max 12, by 1.5s)`),
    r('pace', wpm >= 130 && wpm <= 190, `${Math.round(wpm)} wpm not in 130-190`, 'warn'),
    r('caption_lines', badCaption.length === 0, `${badCaption.length} on-screen text(s) exceed 2 lines of 32 chars`),
    r('title', s.title.length > 0 && s.title.length <= 100, `title length ${s.title.length}`),
    r('instagram_caption', s.caption.length <= 2200 && s.hashtags.length >= 3 && s.hashtags.length <= 8,
      `caption ${s.caption.length} chars, ${s.hashtags.length} hashtags`),
    r('cta', s.cta.trim().length > 0, 'no call to action', 'warn'),
    r('repetition', new Set(texts).size === texts.length && !i.recentFingerprints.includes(i.topicFingerprint),
      'repeated beat text or topic used in last 30 days'),
    r('visual_coverage', clips.length === s.beats.length && new Set(clips).size === clips.length,
      'a beat has no clip or a clip is reused'),
    r('policy', i.policy.ok, i.policy.reason ?? 'policy check failed'),
  ]
  if (i.loudnessLufs !== undefined) {
    out.push(r('audio', Math.abs(i.loudnessLufs + 14) <= 3, i.loudnessLufs < -14 ? 'Quiet audio' : 'Audio too loud'))
  }
  if (i.width !== undefined && i.height !== undefined) out.push(r('format', i.width * 16 === i.height * 9, `${i.width}x${i.height} is not 9:16`))
  if (i.fileBytes !== undefined) out.push(r('file', i.fileBytes > 0, 'the video file is empty'))
  return out
}

export const hasFailure = (rs: CheckResult[]): boolean => rs.some((x) => x.level === 'fail')

/** Maps the first failing check to the step to redo. */
export function redoStepFor(rs: CheckResult[]): 'scripting' | 'voicing' | 'visuals' {
  const f = rs.find((x) => x.level === 'fail')?.check
  if (f === 'visual_coverage') return 'visuals'
  if (f === 'length' || f === 'hook_timing' || f === 'audio') return 'voicing'
  return 'scripting'
}

/** AI disclosure is derived, never chosen by the user. */
export const isAiGenerated = (a: { aiClips: number; aiVoice: boolean }): boolean => a.aiClips > 0 || a.aiVoice
