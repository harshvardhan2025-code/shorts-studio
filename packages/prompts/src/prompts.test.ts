import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { DISCOVERY, FORMAT_SCRIPT_RULES, KIND_MEANING, SCRIPT_RULES, CLARITY_RULES, NICHE_BRIEFS, lengthOverride, proLengthOverride, scriptRequest, topicBrief, clarityRewrite, scriptSystem, policyPrompt, POLICY_SYSTEM } from './index'
import { REGISTRY } from './registry'
import { flowFilePath, renderFlow, renderReadme } from './docs'
import { FLOW } from './flow'

describe('prompt files', () => {
  it('README.md matches the registry (run `pnpm --filter @shorts/prompts docs`)', () => {
    const file = readFileSync(fileURLToPath(new URL('../README.md', import.meta.url)), 'utf8')
    expect(file).toBe(renderReadme())
  })
  it('docs/prompt-flow.md matches the flow (run `pnpm --filter @shorts/prompts docs`)', () => {
    expect(readFileSync(flowFilePath(), 'utf8')).toBe(renderFlow())
  })
  it('every prompt in the registry appears in the flow, and every flow step names real prompts', () => {
    const used = new Set(FLOW.flatMap((p) => p.steps.flatMap((s) => s.prompts)))
    const missing = REGISTRY.map((e) => e.id).filter((id) => !used.has(id))
    expect(missing).toEqual([])
    expect(() => renderFlow()).not.toThrow()
  })
  it('every registry id is unique and no prompt text is empty', () => {
    expect(new Set(REGISTRY.map((e) => e.id)).size).toBe(REGISTRY.length)
    for (const e of REGISTRY) expect(e.text.trim().length, e.id).toBeGreaterThan(10)
  })
  it('every format has a meaning and a script rule', () => {
    expect(Object.keys(KIND_MEANING).sort()).toEqual(Object.keys(FORMAT_SCRIPT_RULES).sort())
  })
  it('factual formats forbid invented characters and jokes; story and comedy do not', () => {
    for (const k of ['news', 'explainer', 'tips', 'review'] as const) expect(FORMAT_SCRIPT_RULES[k]).toMatch(/No invented characters, no jokes/)
    expect(FORMAT_SCRIPT_RULES.story).toMatch(/own characters/)
  })
  it('the script request holds the system line, the rules, the pattern and the topic', () => {
    const r = scriptRequest({ system: 'SYS', pattern: 'PATTERN', topic: 'TOPIC' })
    expect(r.startsWith('SYS ')).toBe(true)
    expect(r).toContain(SCRIPT_RULES)
    expect(r).toContain('Follow this structure, learned from popular Shorts in the same format:\nPATTERN')
    expect(r.endsWith('Topic: TOPIC')).toBe(true)
    expect(scriptRequest({ system: 'SYS', pattern: null, topic: 'T' })).not.toContain('storytelling')
    expect(SCRIPT_RULES).toContain(CLARITY_RULES)
  })
  it('the language is named in words, not as a code', () => {
    expect(scriptSystem({ language: 'hi', tone: 'warm', audience: 'students' })).toMatch(/Hindi/)
    expect(scriptSystem({ language: 'en', tone: 'warm', audience: 'students' })).not.toMatch(/ en /)
  })
  it('the topic brief adds notes, length and My voice only when given', () => {
    const base = { title: 'T', angle: 'A', hook: 'H', formatRule: 'Format: news.' }
    expect(topicBrief(base)).toBe('T. Angle: A. Hook idea: H\nFormat: news.')
    const full = topicBrief({ ...base, lengthOverride: proLengthOverride(20), notes: 'shorter', ownVoiceWhere: ' the intro ' })
    expect(full).toContain('LENGTH OVERRIDE')
    expect(full).toContain('at most 20 seconds')
    expect(full).toContain('Change this compared with the last version: shorter')
    expect(full).toContain('where: "the intro"')
    expect(lengthOverride({ seconds: 30, beats: 8, wordsMin: 60, wordsMax: 69 })).toMatch(/about 30 seconds.*exactly 8 beats, 60 to 69 spoken words/)
  })
  it('the clarity rewrite names the problems and keeps the draft', () => {
    const t = clarityRewrite({ problems: ['no example', 'long line'], draft: 'LINE ONE' })
    expect(t).toContain('hard to follow: no example; long line')
    expect(t).toContain('LINE ONE')
  })
  it('the policy prompt adds banned topics only when there are some, and lets general explanation through', () => {
    expect(policyPrompt({ system: POLICY_SYSTEM, banned: '', script: '{}' })).not.toContain('Also reject')
    expect(policyPrompt({ system: POLICY_SYSTEM, banned: 'gambling', script: '{}' })).toContain('Also reject: gambling.')
    expect(POLICY_SYSTEM).toMatch(/general how something works/)
  })
  it('discovery prompts keep their format and niche rules', () => {
    expect(DISCOVERY.group).toMatch(/only when "meme" is in allowedFormats/)
    expect(DISCOVERY.terms).toMatch(/allowedFormats/)
    expect(NICHE_BRIEFS.Tech).toMatch(/^Tech \(/)
  })
})

describe('the writer chooses the picture look', () => {
  it('the script rules ask for a style, and code adds only the fixed parts', async () => {
    const { imageLook, videoLook, IMAGE_FIXED, VIDEO_FIXED } = await import('./media')
    expect(SCRIPT_RULES).toMatch(/style: the look of every picture/)
    expect(SCRIPT_RULES).toMatch(/Do not write about text, subtitles or the picture shape/)
    expect(imageLook('clean realistic photo, soft light.')).toBe(`clean realistic photo, soft light, ${IMAGE_FIXED}`)
    expect(videoLook(' storybook illustration ')).toBe(`storybook illustration, ${VIDEO_FIXED}`)
    expect(imageLook(undefined)).toBeUndefined()
    expect(imageLook('   ')).toBeUndefined()
  })
})
