import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import {
  cancelPost, claimPost, claimRemake, createPost, createSession, creditBalance, deleteUser, destroySession, duePosts, ensureUser, grantFreeCredit, listNotifications,
  listPosts, listShorts, makeDb, markAllRead, notify, ownsVideo, reschedulePost, runMigrations, saveRunShorts, sessionUser, setNotifyPrefs, signInGoogle, unreadCount, updatePost, upsertAccount,
} from './index'

// Its own database, so it can run beside db.test.ts.
const BASE = process.env.DATABASE_URL_TEST ?? 'postgres://shorts:shorts_dev_only@localhost:5433/shorts_test'
const URL_ = `${BASE}_flow`
const { db, sql: pg } = makeDb(URL_)

beforeAll(async () => {
  const admin = makeDb(BASE)
  const name = new URL(URL_).pathname.slice(1)
  if (!(await admin.sql`select 1 from pg_database where datname = ${name}`).length) await admin.sql.unsafe(`create database "${name}"`)
  await admin.sql.end()
  await runMigrations(URL_)
})
afterAll(async () => { await pg.end() })
beforeEach(async () => { await db.execute(sql`TRUNCATE users, free_credit_grants RESTART IDENTITY CASCADE`) })

const channel = (userId: string, externalId = 'UC1') => upsertAccount(db, {
  userId, platform: 'youtube', externalId, title: 'Chan', accessTokenEnc: 'a', refreshTokenEnc: 'r', expiresAt: new Date(), scopes: [], info: {},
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
