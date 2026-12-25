import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { deleteUser, ensureUser, getChannelDefaults, getLastSettings, makeDb, readSettings, runMigrations, saveLastSettings, setChannelDefaults, upsertAccount } from './index'
import { ensureDatabase, testUrl } from './testing'

// Its own database, so it can run beside the other db tests.
const URL_ = testUrl('_settings')
const { db, sql: pg } = makeDb(URL_)

beforeAll(async () => { await ensureDatabase(URL_); await runMigrations(URL_) })
afterAll(async () => { await pg.end() })
beforeEach(async () => { await db.execute(sql`TRUNCATE users RESTART IDENTITY CASCADE`) })

const channel = (userId: string, externalId = 'UC1') => upsertAccount(db, {
  userId, platform: 'youtube', externalId, title: 'Chan', accessTokenEnc: 'a', refreshTokenEnc: 'r', expiresAt: new Date(), scopes: [], info: {},
})

describe('settings storage', () => {
  it('readSettings keeps valid fields and drops the rest', () => {
    expect(readSettings({ tone: 'calm', n: 99, language: 'fr', extra: 1 })).toEqual({ tone: 'calm' })
    expect(readSettings(null)).toEqual({})
    expect(readSettings('x')).toEqual({})
  })
  it('a channel starts with no defaults, and saves and replaces them', async () => {
    const u = await ensureUser(db, 'a@x.com'); const a = await channel(u.id)
    expect(await getChannelDefaults(db, u.id, a.id)).toEqual({})
    expect(await setChannelDefaults(db, u.id, a.id, { tone: 'calm', n: 4 })).toBe(true)
    expect(await getChannelDefaults(db, u.id, a.id)).toEqual({ tone: 'calm', n: 4 })
    await setChannelDefaults(db, u.id, a.id, { language: 'hi' })
    expect(await getChannelDefaults(db, u.id, a.id)).toEqual({ language: 'hi' })
  })
  it('rejects invalid settings instead of saving them', async () => {
    const u = await ensureUser(db, 'a@x.com'); const a = await channel(u.id)
    await expect(setChannelDefaults(db, u.id, a.id, { n: 50 })).rejects.toThrow()
    expect(await getChannelDefaults(db, u.id, a.id)).toEqual({})
  })
  it("never reads or writes another user's channel", async () => {
    const a = await ensureUser(db, 'a@x.com'); const b = await ensureUser(db, 'b@x.com')
    const chan = await channel(a.id)
    expect(await getChannelDefaults(db, b.id, chan.id)).toBeUndefined()
    expect(await setChannelDefaults(db, b.id, chan.id, { tone: 'rude' })).toBe(false)
    expect(await getChannelDefaults(db, a.id, chan.id)).toEqual({})
  })
  it('remembers the last settings per user, one row each', async () => {
    const a = await ensureUser(db, 'a@x.com'); const b = await ensureUser(db, 'b@x.com')
    expect(await getLastSettings(db, a.id)).toEqual({})
    await saveLastSettings(db, a.id, { tone: 'calm', n: 2 })
    await saveLastSettings(db, a.id, { tone: 'funny' })
    expect(await getLastSettings(db, a.id)).toEqual({ tone: 'funny' })
    expect(await getLastSettings(db, b.id)).toEqual({})
    expect((await db.execute(sql`select count(*)::int as n from user_settings`))[0]).toMatchObject({ n: 1 })
  })
  it('is removed with the user', async () => {
    const a = await ensureUser(db, 'a@x.com')
    await saveLastSettings(db, a.id, { tone: 'calm' })
    await deleteUser(db, a.id)
    expect((await db.execute(sql`select count(*)::int as n from user_settings`))[0]).toMatchObject({ n: 0 })
  })
})
