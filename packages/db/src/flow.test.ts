import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import {
  cancelPost, claimPost, claimRemake, createPost, getShort, createSession, creditBalance, deleteUser, destroySession, duePosts, ensureUser, grantFreeCredit, listNotifications,
  listPosts, listShorts, listRunSummaries, listTestRunSummaries, listTestShorts, getTestRunRow, grantSignupCredit, isPaidUser, adoptTestWork, spentSinceByUser, saveRun, makeDb, markAllRead, notify, ownsVideo, reschedulePost, runMigrations, saveRunShorts, sessionUser, setNotifyPrefs, signInGoogle, signInPassword, signUpPassword, unreadCount, updatePost, upsertAccount,
users,
} from './index'
import { ensureDatabase, testUrl } from './testing'

// Its own database, so it can run beside db.test.ts.
const URL_ = testUrl('_flow')
const { db, sql: pg } = makeDb(URL_)

beforeAll(async () => {
  await ensureDatabase(URL_)
  await runMigrations(URL_)
})
afterAll(async () => { await pg.end() })
beforeEach(async () => { await db.execute(sql`TRUNCATE users, free_credit_grants RESTART IDENTITY CASCADE`) })

const channel = (userId: string, externalId = 'UC1') => upsertAccount(db, {
  userId, platform: 'youtube', externalId, title: 'Chan', accessTokenEnc: 'a', refreshTokenEnc: 'r', expiresAt: new Date(), scopes: [], info: {},
})

describe('email and password', () => {
  it('signs up with an optional name, then logs in; wrong password and duplicate email fail', async () => {
    const a = await signUpPassword(db, { email: ' Me@X.com ', password: 'longenough1' })
    expect(a.ok && a.user.email).toBe('me@x.com')
    expect(a.ok && a.user.name).toBe('')
    const named = await signUpPassword(db, { email: 'n@x.com', password: 'longenough1', name: ' Nia ' })
    expect(named.ok && named.user.name).toBe('Nia')
    expect((await signInPassword(db, { email: 'ME@x.com', password: 'longenough1' })).ok).toBe(true)
    expect((await signInPassword(db, { email: 'me@x.com', password: 'nope' })).ok).toBe(false)
    expect((await signInPassword(db, { email: 'ghost@x.com', password: 'longenough1' })).ok).toBe(false)
    expect((await signUpPassword(db, { email: 'me@x.com', password: 'longenough1' })).ok).toBe(false)
    expect((await signUpPassword(db, { email: 'bad', password: 'longenough1' })).ok).toBe(false)
    expect((await signUpPassword(db, { email: 'q@x.com', password: 'short' })).ok).toBe(false)
  })
  it('Google sign-in on the same email drops a password set before it', async () => {
    await signUpPassword(db, { email: 'v@x.com', password: 'attacker-pass1' })
    await signInGoogle(db, { sub: 'gv', email: 'v@x.com', name: 'V' })
    expect((await signInPassword(db, { email: 'v@x.com', password: 'attacker-pass1' })).ok).toBe(false)
  })
})

describe('sign-in', () => {
  it('adopts the local user on the first Google sign-in only', async () => {
    const local = await ensureUser(db, 'local@dev')
    const first = await signInGoogle(db, { sub: 'g1', email: 'me@x.com', name: 'Me' }, 'local@dev')
    expect(first.id).toBe(local.id)
    const other = await signInGoogle(db, { sub: 'g2', email: 'other@x.com', name: 'O' }, 'local@dev')
    expect(other.id).not.toBe(local.id)
    expect((await signInGoogle(db, { sub: 'g1', email: 'me@x.com', name: 'Me' })).id).toBe(local.id)
  })
  it('accepts a session until it expires or is destroyed', async () => {
    const u = await ensureUser(db, 'a@x.com')
    const token = await createSession(db, u.id)
    expect((await sessionUser(db, token))?.id).toBe(u.id)
    expect(await sessionUser(db, token, new Date(Date.now() + 31 * 86400_000))).toBeUndefined()
    await destroySession(db, token)
    expect(await sessionUser(db, token)).toBeUndefined()
  })
})

describe('paid plan', () => {
  it('is off for a new account and on only when the plan is paid', async () => {
    const u = await ensureUser(db, 'a@x.com')
    expect(await isPaidUser(db, u.id)).toBe(false)
    await db.update(users).set({ plan: 'paid' }).where(sql`id = ${u.id}`)
    expect(await isPaidUser(db, u.id)).toBe(true)
    expect(await isPaidUser(db, '00000000-0000-0000-0000-000000000000')).toBe(false)
  })
})

describe('free credit', () => {
  it('is given once per user and once per channel, even after the user is deleted', async () => {
    const a = await ensureUser(db, 'a@x.com')
    expect(await grantFreeCredit(db, a.id, 'youtube', 'UC1')).toBe(true)
    expect(await grantFreeCredit(db, a.id, 'youtube', 'UC2')).toBe(false)
    expect(await creditBalance(db, a.id)).toBe(1_000_000)
    await deleteUser(db, a.id)
    const b = await ensureUser(db, 'b@x.com')
    expect(await grantFreeCredit(db, b.id, 'youtube', 'UC1')).toBe(false)
    expect(await creditBalance(db, b.id)).toBe(0)
  })
})

describe('sign-up credit and test runs (no channel yet)', () => {
  const short = (n: number, file?: string) => ({ title: `t${n}`, topicTitle: `topic ${n}`, state: 'ready', hook: '', description: '', hashtags: [], aiGenerated: true, costUsd: 0.1, checks: [], videoFile: file })
  const run = (id: string, userId: string, usd = 0.2) => ({
    id, accountId: null, userId, sample: false, status: 'done' as const, profile: {}, result: {}, topicCount: 1, readyCount: 1, shortCount: 1, costUsd: usd,
    startedAt: new Date(), finishedAt: new Date(),
  })
  it('gives 1 credit at sign-up once, and then no second one for a linked channel', async () => {
    const u = await ensureUser(db, 'a@x.com')
    expect(await grantSignupCredit(db, u.id, 'g-sub-1')).toBe(true)
    expect(await grantSignupCredit(db, u.id, 'g-sub-1')).toBe(false)
    expect(await grantFreeCredit(db, u.id, 'youtube', 'UC1')).toBe(false)
    expect(await creditBalance(db, u.id)).toBe(1_000_000)
    // The same Google account cannot claim it again after deleting the user.
    await deleteUser(db, u.id)
    const again = await ensureUser(db, 'a2@x.com')
    expect(await grantSignupCredit(db, again.id, 'g-sub-1')).toBe(false)
  })
  it('keeps test runs and shorts per user, serves their video only to them, and counts their spend', async () => {
    const a = await ensureUser(db, 'a@x.com'), b = await ensureUser(db, 'b@x.com')
    await saveRunShorts(db, { userId: a.id }, 'run-t1', false, [short(1, 'a1.mp4'), short(2)])
    await saveRun(db, run('run-t1', a.id, 0.3))
    await saveRun(db, run('run-t1', a.id, 0.4)) // saved again as the run progresses
    expect((await listTestShorts(db, a.id)).map((s) => s.title).sort()).toEqual(['t1', 't2'])
    expect(await listTestShorts(db, b.id)).toEqual([])
    expect(await listTestShorts(db, a.id, { runId: 'other' })).toEqual([])
    expect(await listTestRunSummaries(db, a.id)).toHaveLength(1)
    expect(await getTestRunRow(db, b.id, 'run-t1')).toBeUndefined()
    expect(await ownsVideo(db, a.id, 'a1.mp4')).toBe(true)
    expect(await ownsVideo(db, b.id, 'a1.mp4')).toBe(false)
    expect(await spentSinceByUser(db, a.id, new Date(Date.now() - 3600_000))).toBeCloseTo(0.4)
    expect(await spentSinceByUser(db, b.id, new Date(Date.now() - 3600_000))).toBe(0)
  })
  it('refuses a run with neither a channel nor a user', async () => {
    await expect(saveRun(db, { ...run('run-x', 'x'), userId: undefined })).rejects.toThrow(/channel or a user/)
  })
  it('moves every test run and short to the first linked channel, and only that user\'s', async () => {
    const a = await ensureUser(db, 'a@x.com'), b = await ensureUser(db, 'b@x.com')
    await saveRunShorts(db, { userId: a.id }, 'run-t1', false, [short(1, 'a1.mp4'), short(2)])
    await saveRun(db, run('run-t1', a.id))
    await saveRunShorts(db, { userId: b.id }, 'run-t2', false, [short(3)])
    const acct = await channel(a.id)
    expect(await adoptTestWork(db, a.id, acct.id)).toEqual({ shorts: 2, runs: 1 })
    expect(await listTestShorts(db, a.id)).toEqual([])
    expect((await listShorts(db, acct.id)).map((s) => s.title).sort()).toEqual(['t1', 't2'])
    expect((await listRunSummaries(db, acct.id)).map((r) => r.id)).toEqual(['run-t1'])
    expect(await listTestShorts(db, b.id)).toHaveLength(1) // another user's test work stays
    expect(await ownsVideo(db, a.id, 'a1.mp4')).toBe(true) // now through the channel
    expect(await adoptTestWork(db, a.id, acct.id)).toEqual({ shorts: 0, runs: 0 })
  })
})

describe('publishing queue', () => {
  const setup = async () => {
    const u = await ensureUser(db, 'a@x.com')
    const acct = await channel(u.id)
    const queued = async (minutes: number) => {
      const p = await createPost(db, { connectedAccountId: acct.id, title: 't', description: '', hashtags: [], aiGenerated: true, videoFile: 'v.mp4', publishAt: new Date(Date.now() + minutes * 60_000) })
      await updatePost(db, p.id, { status: 'queued' })
      return p
    }
    return { u, acct, queued }
  }
  it('moves and cancels only while more than the upload lead time away', async () => {
    const { acct, queued } = await setup()
    const far = await queued(60), near = await queued(5)
    expect(await reschedulePost(db, acct.id, far.id, new Date(Date.now() + 2 * 3600_000))).toBe(true)
    expect(await reschedulePost(db, acct.id, near.id, new Date(Date.now() + 2 * 3600_000))).toBe(false)
    expect(await cancelPost(db, acct.id, near.id)).toBe(false)
    expect(await cancelPost(db, acct.id, far.id)).toBe(true)
    expect(await listPosts(db, acct.id)).toHaveLength(1)
  })
  it('hands a due post to one uploader only', async () => {
    const { queued } = await setup()
    await queued(60)
    const near = await queued(5)
    expect((await duePosts(db)).map((p) => p.id)).toEqual([near.id])
    expect(await claimPost(db, near.id)).toBe(true)
    expect(await claimPost(db, near.id)).toBe(false)
  })
  it('lets only the owner read a video file and only one remake start', async () => {
    const { u, acct } = await setup()
    await saveRunShorts(db, acct.id, 'run-1', false, [{ title: 't', topicTitle: 't', state: 'needs_attention', hook: '', description: '', hashtags: [], aiGenerated: true, costUsd: 0, checks: [], videoFile: 'x.mp4' }])
    const [s] = await listShorts(db, acct.id)
    const other = await ensureUser(db, 'z@x.com')
    expect(await ownsVideo(db, u.id, 'x.mp4')).toBe(true)
    expect(await ownsVideo(db, other.id, 'x.mp4')).toBe(false)
    expect(await claimRemake(db, acct.id, s!.id)).toBe(true)
    expect(await claimRemake(db, acct.id, s!.id)).toBe(false)
  })
  it('lets the owner of a test short, and only them, retry it', async () => {
    const u = await ensureUser(db, 'test-owner@x.com')
    const other = await ensureUser(db, 'test-other@x.com')
    await saveRunShorts(db, { userId: u.id }, 'run-t', false, [{ title: 't', topicTitle: 't', state: 'failed', hook: '', description: '', hashtags: [], aiGenerated: true, costUsd: 0, checks: [] }])
    const [s] = await listTestShorts(db, u.id)
    expect(await getShort(db, { userId: other.id }, s!.id)).toBeUndefined()
    expect(await claimRemake(db, { userId: other.id }, s!.id)).toBe(false)
    expect((await getShort(db, { userId: u.id }, s!.id))?.id).toBe(s!.id)
    expect(await claimRemake(db, { userId: u.id }, s!.id)).toBe(true)
    expect(await claimRemake(db, { userId: u.id }, s!.id)).toBe(false)
  })
})

describe('notifications', () => {
  it('stores one per event and respects the choice for optional ones', async () => {
    const u = await ensureUser(db, 'a@x.com')
    const n = { kind: 'ready' as const, title: '3 shorts are ready', actionLabel: 'Watch', href: '/', dedupeKey: 'run:1:ready' }
    await notify(db, u.id, n)
    await notify(db, u.id, n)
    expect(await unreadCount(db, u.id)).toBe(1)
    await markAllRead(db, u.id)
    expect(await unreadCount(db, u.id)).toBe(0)
    await setNotifyPrefs(db, u.id, { ready: false })
    await notify(db, u.id, { ...n, dedupeKey: 'run:2:ready' })
    await notify(db, u.id, { ...n, kind: 'access', dedupeKey: 'access:1' })
    expect((await listNotifications(db, u.id)).map((x) => x.kind).sort()).toEqual(['access', 'ready'])
  })
})
