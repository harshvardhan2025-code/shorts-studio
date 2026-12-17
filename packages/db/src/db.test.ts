import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { usageItem } from '@shorts/core'
import {
  applyAutofill, channelProfiles, saveRun, listRunSummaries, getRunRow, purgeOldResearch, saveRunShorts, listShorts, getShort, deleteShort, spentSince, createPost, deletePost, getPost, listPosts, updatePost, deleteAccount, disconnectAccount, ensureUser, getOwnedAccount, listAccounts, makeDb, recentFingerprints,
  recordTopics, runMigrations, addCredits, creditBalance, recordUsage, runUsage, usageReport, type UsageRecord, setAccountStatus, setEmbedding, updateProfile, upsertAccount, type AccountInput,
} from './index'

// Real Postgres (docker compose up -d db). Fails loudly if it is not running, never silently skips.
const URL = process.env.DATABASE_URL_TEST ?? 'postgres://shorts:shorts_dev_only@localhost:5433/shorts_test'
const { db, sql: pg } = makeDb(URL)

const acct = (userId: string, over: Partial<AccountInput> = {}): AccountInput => ({
  userId, platform: 'youtube', externalId: 'UC1', handle: '@one', title: 'Channel One',
  accessTokenEnc: 'enc-a', refreshTokenEnc: 'enc-r', expiresAt: new Date(Date.now() + 3600_000), scopes: ['s'], info: { subscribers: 5 }, ...over,
})

let userId: string
beforeAll(async () => { await runMigrations(URL) })
afterAll(async () => { await pg.end() })
beforeEach(async () => {
  await db.execute(sql`TRUNCATE users, connected_accounts, channel_profiles, past_topics, scheduled_posts, generated_shorts, pipeline_runs, sessions, free_credit_grants, notifications, post_metrics RESTART IDENTITY CASCADE`)
  userId = (await ensureUser(db, 'a@test.dev')).id
})

describe('accounts and profiles', () => {
  it('creates exactly one profile per account, named after the channel', async () => {
    const a = await upsertAccount(db, acct(userId))
    expect(a.profile.connectedAccountId).toBe(a.id)
    expect(a.profile.name).toBe('Channel One')
    expect(a.profile.niche).toBe('')
    expect(a.profile.autofilledFields).toEqual(['name'])
  })

  it('a user can have a different profile for YouTube and Instagram, and several channels on one platform', async () => {
    const yt = await upsertAccount(db, acct(userId))
    const ig = await upsertAccount(db, acct(userId, { platform: 'instagram', externalId: 'IG1', title: 'my.insta' }))
    const yt2 = await upsertAccount(db, acct(userId, { externalId: 'UC2', title: 'Second Channel' }))
    await updateProfile(db, yt.id, { niche: 'cooking', language: 'en' })
    await updateProfile(db, ig.id, { niche: 'fitness', language: 'hi', tone: 'energetic' })
    const all = await listAccounts(db, userId)
    expect(all).toHaveLength(3)
    const byId = Object.fromEntries(all.map((x) => [x.id, x.profile]))
    expect(byId[yt.id]).toMatchObject({ niche: 'cooking', language: 'en', tone: '' })
    expect(byId[ig.id]).toMatchObject({ niche: 'fitness', language: 'hi', tone: 'energetic' })
    expect(byId[yt2.id]!.niche).toBe('')
  })

  it('the database itself refuses a second profile for one account', async () => {
    const a = await upsertAccount(db, acct(userId))
    await expect(db.insert(channelProfiles).values({ connectedAccountId: a.id })).rejects.toThrow()
  })

  it('relinking the same channel keeps the profile and refreshes tokens', async () => {
    const first = await upsertAccount(db, acct(userId))
    await updateProfile(db, first.id, { niche: 'cooking' })
    const again = await upsertAccount(db, acct(userId, { accessTokenEnc: 'new-a', title: 'Renamed' }))
    expect(again.id).toBe(first.id)
    expect(again.accessTokenEnc).toBe('new-a')
    expect(again.profile.niche).toBe('cooking')
    expect(await listAccounts(db, userId)).toHaveLength(1)
  })

  it('the same channel linked by two users stays separate', async () => {
    const other = (await ensureUser(db, 'b@test.dev')).id
    const mine = await upsertAccount(db, acct(userId))
    const theirs = await upsertAccount(db, acct(other))
    expect(theirs.id).not.toBe(mine.id)
    expect(await getOwnedAccount(db, userId, theirs.id)).toBeUndefined()
    expect((await getOwnedAccount(db, other, theirs.id))?.id).toBe(theirs.id)
    expect(await getOwnedAccount(db, userId, 'not-a-uuid')).toBeUndefined()
  })

  it('disconnect wipes tokens but keeps the profile; relinking restores it', async () => {
    const a = await upsertAccount(db, acct(userId))
    await updateProfile(db, a.id, { niche: 'cooking' })
    await disconnectAccount(db, a.id)
    const d = (await getOwnedAccount(db, userId, a.id))!
    expect(d).toMatchObject({ status: 'disconnected', accessTokenEnc: null, refreshTokenEnc: null, expiresAt: null })
    expect(d.profile.niche).toBe('cooking')
    const back = await upsertAccount(db, acct(userId))
    expect(back).toMatchObject({ id: a.id, status: 'connected' })
    expect(back.profile.niche).toBe('cooking')
  })

  it('reconnect_needed status round-trips', async () => {
    const a = await upsertAccount(db, acct(userId))
    await setAccountStatus(db, a.id, 'reconnect_needed')
    expect((await getOwnedAccount(db, userId, a.id))!.status).toBe('reconnect_needed')
  })

  it('deleting an account cascades to its profile and topics; deleting a user removes everything', async () => {
    const a = await upsertAccount(db, acct(userId))
    await recordTopics(db, a.profile.id, [{ title: 'T', fingerprint: 'f' }])
    await deleteAccount(db, a.id)
    const left = await db.execute(sql`select (select count(*) from channel_profiles) p, (select count(*) from past_topics) t`)
    expect(left[0]).toMatchObject({ p: '0', t: '0' })
    const b = await upsertAccount(db, acct(userId))
    await db.execute(sql`delete from users where id = ${userId}`)
    expect(await getOwnedAccount(db, userId, b.id)).toBeUndefined()
  })
})

describe('profile editing', () => {
  it('validates input', async () => {
    const a = await upsertAccount(db, acct(userId))
    await expect(updateProfile(db, a.id, { language: 'fr' })).rejects.toThrow()
    await expect(updateProfile(db, a.id, { shortsPerRun: 11 })).rejects.toThrow()
    await expect(updateProfile(db, a.id, { shortsPerRun: 0 })).rejects.toThrow()
    await expect(updateProfile(db, a.id, { nope: 1 })).rejects.toThrow() // unknown keys are rejected, not ignored
    await expect(updateProfile(db, a.id, { niche: 'x'.repeat(201) })).rejects.toThrow()
  })

  it('trims text and stores keywords, banned topics and schedule', async () => {
    const a = await upsertAccount(db, acct(userId))
    const p = await updateProfile(db, a.id, {
      niche: '  budget cooking  ', keywords: ['pasta', 'rice'], bannedTopics: ['politics'],
      schedule: { cadencePerWeek: 4, slots: [{ day: 1, hour: 18 }], tz: 'Asia/Kolkata' },
    })
    expect(p.niche).toBe('budget cooking')
    expect(p.keywords).toEqual(['pasta', 'rice'])
    expect(p.schedule).toEqual({ cadencePerWeek: 4, slots: [{ day: 1, hour: 18 }], tz: 'Asia/Kolkata' })
  })

  it('stores unicode text (Hindi) intact', async () => {
    const a = await upsertAccount(db, acct(userId))
    expect((await updateProfile(db, a.id, { niche: 'सस्ता खाना', language: 'hi' })).niche).toBe('सस्ता खाना')
  })

  it('stores and reads back a 1536-dimension embedding; rejects other sizes', async () => {
    const a = await upsertAccount(db, acct(userId))
    await setEmbedding(db, a.profile.id, Array.from({ length: 1536 }, (_, i) => i / 1536))
    const [row] = await db.execute(sql`select vector_dims(embedding) d from channel_profiles where id = ${a.profile.id}`)
    expect(row).toMatchObject({ d: 1536 })
    await expect(setEmbedding(db, a.profile.id, [1, 2, 3])).rejects.toThrow(/1536/)
  })
})

describe('autofill from the platform', () => {
  it('fills only empty fields and never overwrites what the user typed', async () => {
    const a = await upsertAccount(db, acct(userId))
    await updateProfile(db, a.id, { niche: 'my own niche' })
    const p = await applyAutofill(db, a.id, { name: 'Should Not Win', niche: 'detected', audience: 'students', keywords: ['a', 'b'] })
    expect(p.niche).toBe('my own niche')
    expect(p.name).toBe('Channel One') // already set at link time
    expect(p.audience).toBe('students')
    expect(p.keywords).toEqual(['a', 'b'])
    expect(p.autofilledFields.sort()).toEqual(['audience', 'keywords', 'name'])
  })

  it('ignores blank suggestions and leaves the profile untouched', async () => {
    const a = await upsertAccount(db, acct(userId))
    const p = await applyAutofill(db, a.id, { niche: '   ', audience: '', keywords: [] })
    expect(p.autofilledFields).toEqual(['name']) // only the name copied at link time
    expect(p.niche).toBe('')
  })

  it('autofills language once, then respects a user choice', async () => {
    const a = await upsertAccount(db, acct(userId))
    expect((await applyAutofill(db, a.id, { language: 'hi' })).language).toBe('hi')
    await updateProfile(db, a.id, { language: 'en' })
    expect((await applyAutofill(db, a.id, { language: 'hi' })).language).toBe('en')
  })

  it('stops calling a field autofilled once the user edits it', async () => {
    const a = await upsertAccount(db, acct(userId))
    await applyAutofill(db, a.id, { audience: 'students', tone: 'calm' })
    const p = await updateProfile(db, a.id, { audience: 'teachers' })
    expect(p.autofilledFields.sort()).toEqual(['name', 'tone'])
  })
})

describe('past topics', () => {
  it('records once per fingerprint and only returns the recent window', async () => {
    const a = await upsertAccount(db, acct(userId))
    await recordTopics(db, a.profile.id, [{ title: 'A', fingerprint: 'fa' }, { title: 'B', fingerprint: 'fb' }])
    await recordTopics(db, a.profile.id, [{ title: 'A again', fingerprint: 'fa' }]) // duplicate ignored
    await recordTopics(db, a.profile.id, [])
    await db.execute(sql`update past_topics set created_at = now() - interval '40 days' where fingerprint = 'fb'`)
    expect(await recentFingerprints(db, a.profile.id, 30)).toEqual(['fa'])
    expect((await recentFingerprints(db, a.profile.id, 60)).sort()).toEqual(['fa', 'fb'])
  })

  it('keeps topics separate per profile', async () => {
    const yt = await upsertAccount(db, acct(userId))
    const ig = await upsertAccount(db, acct(userId, { platform: 'instagram', externalId: 'IG1' }))
    await recordTopics(db, yt.profile.id, [{ title: 'A', fingerprint: 'fa' }])
    expect(await recentFingerprints(db, ig.profile.id)).toEqual([])
  })
})

describe('scheduled posts', () => {
  const base = { title: 'T', description: 'D', hashtags: ['#a'], aiGenerated: true, videoFile: 'run-1-short-t1-v1.mp4', publishAt: new Date('2030-01-02T10:00:00Z') }

  it('stores a post, lists soonest first, and follows status changes', async () => {
    const a = await upsertAccount(db, acct(userId))
    const late = await createPost(db, { ...base, connectedAccountId: a.id, publishAt: new Date('2030-02-01T00:00:00Z') })
    const soon = await createPost(db, { ...base, connectedAccountId: a.id })
    expect(soon.status).toBe('uploading')
    expect((await listPosts(db, a.id)).map((p) => p.id)).toEqual([soon.id, late.id])
    await updatePost(db, soon.id, { status: 'scheduled', platformVideoId: 'VID1' })
    expect((await getPost(db, a.id, soon.id))?.platformVideoId).toBe('VID1')
  })

  it("never returns another account's post", async () => {
    const a = await upsertAccount(db, acct(userId))
    const b = await upsertAccount(db, acct(userId, { externalId: 'UC2' }))
    const p = await createPost(db, { ...base, connectedAccountId: a.id })
    expect(await getPost(db, b.id, p.id)).toBeUndefined()
    expect(await listPosts(db, b.id)).toEqual([])
  })

  it('is removed with its account and can be deleted alone', async () => {
    const a = await upsertAccount(db, acct(userId))
    const p = await createPost(db, { ...base, connectedAccountId: a.id })
    await deletePost(db, p.id)
    expect(await listPosts(db, a.id)).toEqual([])
    await createPost(db, { ...base, connectedAccountId: a.id })
    await deleteAccount(db, a.id)
    expect(await db.execute(sql`select count(*)::int as n from scheduled_posts`)).toEqual([{ n: 0 }])
  })
})

describe('generated shorts (library)', () => {
  const sh = (n: number, over: Partial<Parameters<typeof saveRunShorts>[4][number]> = {}) => ({
    title: `Short ${n}`, topicTitle: `Topic ${n}`, state: 'ready', hook: 'h', description: 'd', hashtags: ['#a'], aiGenerated: true, durationS: 30, costUsd: 0.5, checks: [], videoFile: `run-1-short-t${n}-v1.mp4`, ...over,
  })
  const post = (accountId: string, generatedShortId: string, over = {}) => createPost(db, { connectedAccountId: accountId, generatedShortId, title: 'T', description: '', hashtags: [], aiGenerated: true, videoFile: 'f.mp4', publishAt: new Date('2030-01-01T10:00:00Z'), ...over })

  it('filters by schedule state, and a failed or deleted post returns the short to "not scheduled"', async () => {
    const a = await upsertAccount(db, acct(userId))
    await saveRunShorts(db, a.id, 'run-1', false, [sh(1), sh(2), sh(3), sh(4), sh(5, { state: 'needs_attention', videoFile: undefined })])
    const all = await listShorts(db, a.id)
    expect(all).toHaveLength(5)
    const by = (t: string) => all.find((s) => s.title === t)!
    const p2 = await post(a.id, by('Short 2').id); await updatePost(db, p2.id, { status: 'scheduled', platformVideoId: 'V' })
    const p3 = await post(a.id, by('Short 3').id); await updatePost(db, p3.id, { status: 'published' })
    const p4 = await post(a.id, by('Short 4').id); await updatePost(db, p4.id, { status: 'failed' })
    const titles = async (f: Parameters<typeof listShorts>[2] = {}) => (await listShorts(db, a.id, f)).map((s) => s.title).sort()
    expect(await titles({ filter: 'unscheduled' })).toEqual(['Short 1', 'Short 4'])
    expect(await titles({ filter: 'scheduled' })).toEqual(['Short 2'])
    expect(await titles({ filter: 'published' })).toEqual(['Short 3'])
    expect(await titles({ filter: 'attention' })).toEqual(['Short 5'])
    await updatePost(db, p2.id, { status: 'deleted_on_platform' })
    expect(await titles({ filter: 'unscheduled' })).toEqual(['Short 1', 'Short 2', 'Short 4'])
  })

  it('separates runs and accounts', async () => {
    const a = await upsertAccount(db, acct(userId))
    const b = await upsertAccount(db, acct(userId, { externalId: 'UC2' }))
    await saveRunShorts(db, a.id, 'run-1', false, [sh(1)])
    await saveRunShorts(db, a.id, 'run-2', false, [sh(2)])
    await saveRunShorts(db, b.id, 'run-3', false, [sh(3)])
    expect((await listShorts(db, a.id, { runId: 'run-2' })).map((s) => s.title)).toEqual(['Short 2'])
    expect(await listShorts(db, a.id)).toHaveLength(2)
    const mine = (await listShorts(db, a.id))[0]!
    expect(await getShort(db, b.id, mine.id)).toBeUndefined()
  })

  it('sums real spend only, since a time, and deleting a short does not lower it', async () => {
    const a = await upsertAccount(db, acct(userId))
    const at = new Date()
    const run = (id: string, sample: boolean, costUsd: number) => ({
      id, accountId: a.id, sample, status: 'done' as const, profile: {}, result: {}, topicCount: 1, readyCount: 1, shortCount: 1, costUsd, startedAt: at, finishedAt: at,
    })
    await saveRunShorts(db, a.id, 'run-1', false, [sh(1)])
    await saveRun(db, run('run-1', false, 1))
    await saveRun(db, run('run-2', true, 9))
    await deleteShort(db, a.id, (await listShorts(db, a.id))[0]!.id)
    expect(await spentSince(db, a.id, new Date(Date.now() - 3600_000))).toBeCloseTo(1.0)
    expect(await spentSince(db, a.id, new Date(Date.now() + 3600_000))).toBe(0)
  })

  it('keeps a post (and its record) when the short row is removed', async () => {
    const a = await upsertAccount(db, acct(userId))
    await saveRunShorts(db, a.id, 'run-1', false, [sh(1)])
    const s = (await listShorts(db, a.id))[0]!
    const p = await post(a.id, s.id)
    await db.execute(sql`delete from generated_shorts where id = ${s.id}`)
    expect((await getPost(db, a.id, p.id))?.generatedShortId).toBeNull()
  })
})

describe('deleting a short', () => {
  const sh = { title: 'T', topicTitle: 'T', state: 'ready', hook: '', description: '', hashtags: [], aiGenerated: true, costUsd: 0, checks: [], videoFile: 'v.mp4' }
  const setup = async () => {
    const a = await upsertAccount(db, acct(userId))
    await saveRunShorts(db, a.id, 'run-1', false, [sh])
    const s = (await listShorts(db, a.id))[0]!
    const post = (status: 'uploading' | 'scheduled' | 'failed') => createPost(db, { connectedAccountId: a.id, generatedShortId: s.id, title: 'T', description: '', hashtags: [], aiGenerated: true, videoFile: 'v.mp4', publishAt: new Date(Date.now() + 86400000) }).then(async (p) => { await updatePost(db, p.id, { status }); return p })
    return { a, s, post }
  }

  it('removes the short and its failed posts, and returns the video file', async () => {
    const { a, s, post } = await setup()
    await post('failed')
    expect(await deleteShort(db, a.id, s.id)).toEqual({ ok: true, videoFile: 'v.mp4' })
    expect(await listShorts(db, a.id)).toEqual([])
    expect(await listPosts(db, a.id)).toEqual([])
  })

  it('keeps the record of a video that is already on YouTube', async () => {
    const { a, s, post } = await setup()
    await post('scheduled')
    expect(await deleteShort(db, a.id, s.id)).toMatchObject({ ok: true })
    expect(await listPosts(db, a.id)).toMatchObject([{ status: 'scheduled', generatedShortId: null }])
  })

  it('refuses while the short is uploading', async () => {
    const { a, s, post } = await setup()
    await post('uploading')
    expect(await deleteShort(db, a.id, s.id)).toEqual({ ok: false, reason: 'uploading' })
    expect(await listShorts(db, a.id)).toHaveLength(1)
  })

  it('cannot delete through another account, or with a bad id', async () => {
    const { a, s } = await setup()
    const b = await upsertAccount(db, acct(userId, { externalId: 'UC2' }))
    expect(await deleteShort(db, b.id, s.id)).toEqual({ ok: false, reason: 'not_found' })
    expect(await deleteShort(db, a.id, 'nope')).toEqual({ ok: false, reason: 'not_found' })
    expect(await listShorts(db, a.id)).toHaveLength(1)
  })
})

describe('pipeline run history', () => {
  it('updates the same row as a run progresses, and never another account’s', async () => {
    const a = await upsertAccount(db, acct(userId))
    const b = await upsertAccount(db, acct(userId, { externalId: 'UC2' }))
    const at = new Date()
    const row = { id: 'run-p', accountId: a.id, sample: true, status: 'running' as const, profile: {}, result: { topics: [] }, topicCount: 0, readyCount: 0, shortCount: 0, costUsd: 0, startedAt: at, finishedAt: at }
    await saveRun(db, row)
    await saveRun(db, { ...row, status: 'done', result: { topics: [{ id: 't1' }] }, topicCount: 1 })
    await saveRun(db, { ...row, accountId: b.id, topicCount: 9 })
    expect(await getRunRow(db, a.id, 'run-p')).toMatchObject({ status: 'done', topicCount: 1, result: { topics: [{ id: 't1' }] } })
    expect(await getRunRow(db, b.id, 'run-p')).toBeUndefined()
  })

  const run = (accountId: string, id: string, startedAt: string, over = {}) => ({
    id, accountId, sample: true, status: 'done' as const, profile: { niche: 'n' }, result: { topics: [{ id: 't1' }] },
    topicCount: 3, readyCount: 3, shortCount: 3, costUsd: 0.8, startedAt: new Date(startedAt), finishedAt: new Date(startedAt), ...over,
  })

  it('drops saved Explore evidence older than 30 days and keeps the rest of the run', async () => {
    const a = await upsertAccount(db, acct(userId))
    const result = { topics: [], research: { terms: ['x'] } }
    await saveRun(db, run(a.id, 'run-old', '2020-01-01T10:00:00Z', { result, finishedAt: new Date('2020-01-01T10:05:00Z') }))
    await saveRun(db, run(a.id, 'run-new', '2030-01-01T10:00:00Z', { result, finishedAt: new Date('2030-01-01T10:05:00Z') }))
    await purgeOldResearch(db)
    expect((await getRunRow(db, a.id, 'run-old'))!.result).toEqual({ topics: [] })
    expect((await getRunRow(db, a.id, 'run-new'))!.result).toEqual(result)
  })

  it('keeps every run, newest first, and returns the full result for one', async () => {
    const a = await upsertAccount(db, acct(userId))
    await saveRun(db, run(a.id, 'run-a', '2030-01-01T10:00:00Z'))
    await saveRun(db, run(a.id, 'run-b', '2030-01-02T10:00:00Z', { status: 'failed', error: 'boom' }))
    const list = await listRunSummaries(db, a.id)
    expect(list.map((r) => r.id)).toEqual(['run-b', 'run-a'])
    expect(list[0]!.error).toBe('boom')
    expect('result' in list[0]!).toBe(false) // summaries stay small
    expect((await getRunRow(db, a.id, 'run-a'))?.result).toEqual({ topics: [{ id: 't1' }] })
  })

  it("never shows another account's run, and saving the same run twice is harmless", async () => {
    const a = await upsertAccount(db, acct(userId))
    const b = await upsertAccount(db, acct(userId, { externalId: 'UC2' }))
    await saveRun(db, run(a.id, 'run-a', '2030-01-01T10:00:00Z'))
    await saveRun(db, run(a.id, 'run-a', '2030-01-01T10:00:00Z'))
    expect(await listRunSummaries(db, a.id)).toHaveLength(1)
    expect(await getRunRow(db, b.id, 'run-a')).toBeUndefined()
    expect(await listRunSummaries(db, b.id)).toEqual([])
  })
})

describe('credits and usage', () => {
  const item = (over: Partial<UsageRecord> = {}): UsageRecord => ({
    ...usageItem('image', 'pollinations', 'black-forest-labs/flux.1-schnell', 'images', 1), ok: true, shortKey: 'short-t1', shortTitle: 'Lion and mouse', ...over,
  })

  it('charges each paid call once, however often the run is saved', async () => {
    const a = await upsertAccount(db, acct(userId))
    await addCredits(db, userId, 5_000_000)
    const calls = [item(), item({ ...usageItem('voice', 'pollinations', 'microsoft/mai-voice-2.1', 'audio_tokens', 100), ok: true })]
    expect(await recordUsage(db, userId, { accountId: a.id, runId: 'run-1' }, calls)).toBe(2000 + 1650)
    expect(await recordUsage(db, userId, { accountId: a.id, runId: 'run-1' }, calls)).toBe(0)
    expect(await creditBalance(db, userId)).toBe(5_000_000 - 3650)
  })

  it('applies the multiplier to credits but keeps the real cost', async () => {
    await recordUsage(db, userId, {}, [item()], 2)
    const r = await usageReport(db, userId, { days: 30 })
    expect(r.byModel[0]).toMatchObject({ model: 'black-forest-labs/flux.1-schnell', calls: 1, costMicros: 2000, creditsMicros: 4000 })
    expect(r.balanceMicros).toBe(-4000)
  })

  it('marks a call failed later without charging again', async () => {
    const it1 = item()
    await recordUsage(db, userId, { runId: 'run-1' }, [it1])
    await recordUsage(db, userId, { runId: 'run-1' }, [{ ...it1, ok: false }])
    const r = await usageReport(db, userId, { days: 30 })
    expect(r.byModel[0]).toMatchObject({ calls: 1, failed: 1, creditsMicros: 2000 })
  })

  it('reports spend by day and step, by model, and by run with per-short detail', async () => {
    const a = await upsertAccount(db, acct(userId))
    await recordUsage(db, userId, { accountId: a.id, runId: 'run-1' }, [item(), item(), item({ ...usageItem('script', 'gemini', 'gemini-3.8-flash', 'input_tokens', 1000), ok: true })])
    await recordUsage(db, userId, { accountId: a.id, runId: 'run-1' }, [item({ shortKey: 'short-t2', shortTitle: 'Second' })])
    const r = await usageReport(db, userId, { days: 7 })
    expect(r.spent.todayMicros).toBe(6000 + 750)
    expect(r.byDay.find((d) => d.step === 'image')?.creditsMicros).toBe(6000)
    expect(r.byModel.map((m) => m.model)).toEqual(['black-forest-labs/flux.1-schnell', 'gemini-3.8-flash'])
    expect(r.byRun).toEqual([expect.objectContaining({ runId: 'run-1', accountTitle: 'Channel One', shorts: 2, creditsMicros: 6750 })])
    const detail = await runUsage(db, userId, 'run-1')
    expect(detail.find((d) => d.shortKey === 'short-t1' && d.step === 'image')).toMatchObject({ calls: 2, creditsMicros: 4000 })
  })

  it("never shows another user's usage, and filters by channel", async () => {
    const other = (await ensureUser(db, 'b@test.dev')).id
    const a = await upsertAccount(db, acct(userId))
    await recordUsage(db, other, { runId: 'run-x' }, [item()])
    await recordUsage(db, userId, { accountId: a.id, runId: 'run-1' }, [item()])
    await recordUsage(db, userId, { runId: 'run-2' }, [item()])
    expect((await usageReport(db, userId, { days: 30 })).byRun.map((r) => r.runId).sort()).toEqual(['run-1', 'run-2'])
    expect((await usageReport(db, userId, { days: 30, accountId: a.id })).byRun.map((r) => r.runId)).toEqual(['run-1'])
    expect(await runUsage(db, userId, 'run-x')).toEqual([])
    expect(await creditBalance(db, other)).toBe(-2000)
  })
})
