import { existsSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { claimRemake, creditBalance, getShort, notify, recordUsage, sharedDb, updateShort, type AccountWithProfile } from '@shorts/db'
import { remakeShort, type Short } from '@shorts/pipeline'
import { diskStorage, ffmpegAvailable, makeProviders, sampleRenderer, videoDir } from '@shorts/providers'
import { resolveSettings, type ShortSettingsInput, type Topic } from '@shorts/core'
import { exploreTestWrapper, exploreWrapper, testExploreOn } from './explore'
import { clearRemakeStep, noteRemakeStep } from './remake-progress'
import { limitRenders } from './render-limit'
import { channelSettings, withSettings } from './settings'
import { shortRow } from './shorts'
import { basicEstimateUsd, basicWrapper, concurrency, creditMultiplier, premiumVoiceAvailable, premiumVoiceExtraUsd, proAvailable, proEstimateUsd, shortCapUsd } from './video'

/** `settings`: what to change for this remake (tone, audience, language); anything left out keeps the channel's or the default. */
export interface RemakeRequest { chips: string[]; notes: string; settings?: ShortSettingsInput }
export type RemakeResult = { ok: true } | { error: string; status: number; code?: 'credits'; needed?: number; balance?: number }

const CHIP_NOTES: Record<string, string> = {
  'Louder voice': '', // loudness is normalised on every render
  'Slower voice': 'Use short sentences that can be spoken slowly.',
  'Change the pictures': 'Describe different pictures for every scene.',
  'Stronger first line': 'Make the first line a much stronger hook.',
  'Shorter': 'Make it shorter, about 25 seconds.',
}

/**
 * Make a short again from the topic it already has, with what the checks found and what the user asked for. Topic
 * discovery is not repeated. Runs in the background. A test short has no channel (`account` is undefined): it belongs
 * to the user.
 */
export async function beginRemake(uid: string, account: AccountWithProfile | undefined, shortId: string, req: RemakeRequest): Promise<RemakeResult> {
  const db = sharedDb()
  const owner = account ? account.id : { userId: uid }
  const row = await getShort(db, owner, shortId)
  if (!row) return { status: 404, error: 'That short no longer exists.' }
  const topic = row.topic as unknown as Topic | null
  if (!topic) return { status: 409, error: 'This short was made before remake was added. Discard it and run again.' }

  // A test short keeps the language it was written in unless the request says otherwise.
  const wrote = (row.script as { language?: string } | null)?.language === 'hi' ? 'hi' : 'en'
  const s = account ? channelSettings(account, req.settings) : resolveSettings({ language: wrote }, req.settings)
  const run = account ? withSettings(account, s) : undefined
  const wrap = run ? exploreWrapper(run, []) : testExploreOn() ? exploreTestWrapper({ niche: '', language: s.language, tone: s.tone, audience: s.audience }, []) : undefined
  const slower = req.chips.includes('Slower voice')
  if (s.premiumVoice && !premiumVoiceAvailable()) return { status: 400, error: 'Premium voices need POLLINATIONS_API_KEY_2 (a key allowed to spend paid balance). Switch them off or add the key.' }
  const media = await basicWrapper(!!wrap, slower ? 0.9 : undefined, s.premiumVoice, { owner: uid, language: s.language })
  const wasPro = !!(row.topic as { pro?: boolean } | null)?.pro && proAvailable()
  const need = media ? (wasPro ? proEstimateUsd() : basicEstimateUsd()) + (s.premiumVoice ? premiumVoiceExtraUsd() : 0) : 0
  if (need > 0) {
    const balance = (await creditBalance(db, uid)) / 1e6
    if (balance < need) return { status: 402, code: 'credits', needed: need, balance, error: 'Not enough credits to remake this short.' }
  }
  if (!(await claimRemake(db, owner, shortId))) return { status: 409, error: 'This short is not waiting for a remake.' }

  const found = row.checks.filter((c) => c.level === 'fail').map((c) => `${c.check}: ${c.detail}`)
  const notes = [
    ...(found.length ? [`Fix what the checks found: ${found.join('; ')}.`] : []),
    ...req.chips.map((c) => CHIP_NOTES[c] ?? '').filter(Boolean),
    req.notes.trim(),
  ].filter(Boolean).join(' ')

  void (async () => {
    const p = run ? run.profile : { name: 'Test run', niche: 'whatever is trending today', audience: s.audience, tone: s.tone, language: s.language, bannedTopics: [] as string[] }
    const attempt = `remake-${Date.now().toString(36)}`
    try {
      const base = makeProviders()
      if (await ffmpegAvailable()) {
        base.renderer = sampleRenderer
        base.storage = diskStorage
      }
      // Every file of a remake gets its own name, so the old video is never overwritten half way.
      const store = base.storage
      base.storage = { put: (key, body) => store.put(`${attempt}-${key}`, body) }
      const explored = wrap ? wrap(base, () => {}) : base
      const providers = limitRenders(media ? media(explored) : explored)
      const short: Short = await remakeShort(
        { name: p.name, niche: p.niche, audience: p.audience, tone: p.tone, language: s.language, bannedTopics: p.bannedTopics },
        topic, providers,
        { settings: s, myVoice: media?.myVoice, concurrency: concurrency(), capUsdPerShort: shortCapUsd(wasPro), pro: wasPro ? 1 : 0, recentFingerprints: [], notes, seedSalt: req.chips.includes('Change the pictures') ? attempt : undefined, log: (m) => noteRemakeStep(shortId, m) },
      )
      await recordUsage(db, uid, { accountId: account?.id, runId: row.runId },
        short.usage.map((u) => ({ ...u, shortKey: short.id, shortTitle: short.topic.title, ok: short.state === 'ready' })), creditMultiplier())
      const file = short.videoKey ? `${attempt}-${short.videoKey}` : undefined
      const { topicTitle: _t, topic: _topic, ...patch } = shortRow(short, file)
      const made = !!patch.videoFile
      // If the remake produced no video, keep the old one and its script so the user can still see and retry it.
      await updateShort(db, owner, shortId, made
        ? { ...patch, error: patch.error ?? null, costUsd: row.costUsd + short.costUsd }
        : { state: 'failed', error: short.error ?? 'The short could not be made.', costUsd: row.costUsd + short.costUsd })
      if (made && row.videoFile && row.videoFile !== file) {
        const old = join(videoDir(), basename(row.videoFile))
        if (existsSync(old)) await rm(old, { force: true })
      }
      const ok = short.state === 'ready'
      await notify(db, uid, {
        kind: ok ? 'ready' : 'attention', title: ok ? '1 short is ready to watch' : '1 short needs attention', detail: patch.title,
        actionLabel: ok ? 'Watch and choose' : 'Open short', href: account ? `/accounts/${account.id}/shorts/${shortId}` : `/test/shorts/${shortId}`, dedupeKey: `remake:${attempt}`,
      })
    } catch (e) {
      console.error('remake failed', e)
      await updateShort(db, owner, shortId, { state: row.state, error: e instanceof Error ? e.message : String(e) })
    } finally {
      clearRemakeStep(shortId)
    }
  })()
  return { ok: true }
}
