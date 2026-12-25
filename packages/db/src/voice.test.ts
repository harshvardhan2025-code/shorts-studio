import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { sql } from 'drizzle-orm'
import { deleteUser, deleteVoiceSample, ensureUser, getVoiceSample, listVoiceInfo, makeDb, runMigrations, saveVoiceSample, updateVoice, USE_WHERE_MAX } from './index'
import { ensureDatabase, testUrl } from './testing'

const URL_ = testUrl('_voice')
const { db, sql: pg } = makeDb(URL_)
beforeAll(async () => { await ensureDatabase(URL_); await runMigrations(URL_) })
afterAll(async () => { await pg.end() })
beforeEach(async () => { await db.execute(sql`TRUNCATE users RESTART IDENTITY CASCADE`) })

const sample = (bytes = [1, 2, 3, 250, 0]) => ({ audio: new Uint8Array(bytes), mime: 'audio/mpeg', seconds: 7.5, lang: 'hi' as const, source: 'recorded' as const, consentAt: new Date() })

describe('my voice storage', () => {
  it('saves a sample and reads the same bytes back, switched on with an empty note', async () => {
    const u = await ensureUser(db, 'a@x.com')
    await saveVoiceSample(db, u.id, sample())
    const v = await getVoiceSample(db, u.id, 'hi')
    expect([...v!.audio]).toEqual([1, 2, 3, 250, 0])
    expect(v).toMatchObject({ seconds: 7.5, lang: 'hi', source: 'recorded', enabled: true, useWhere: '' })
    expect(await getVoiceSample(db, u.id, 'en')).toBeUndefined()
  })
  it('the info for the Settings screen has no audio', async () => {
    const u = await ensureUser(db, 'a@x.com')
    await saveVoiceSample(db, u.id, sample())
    const [info] = await listVoiceInfo(db, u.id)
    expect(info).not.toHaveProperty('audio')
    expect(info).toMatchObject({ lang: 'hi' })
  })
  it('keeps one voice per language, and a second language shares the switch and the note', async () => {
    const u = await ensureUser(db, 'a@x.com')
    await saveVoiceSample(db, u.id, sample())
    await updateVoice(db, u.id, { enabled: false, useWhere: 'only the intro' })
    await saveVoiceSample(db, u.id, { ...sample([5, 5]), lang: 'en' })
    expect((await listVoiceInfo(db, u.id)).map((v) => [v.lang, v.enabled, v.useWhere])).toEqual([['en', false, 'only the intro'], ['hi', false, 'only the intro']])
    expect([...(await getVoiceSample(db, u.id, 'en'))!.audio]).toEqual([5, 5])
  })
  it('replacing the voice of a language keeps the switch and the note', async () => {
    const u = await ensureUser(db, 'a@x.com')
    await saveVoiceSample(db, u.id, sample())
    await updateVoice(db, u.id, { enabled: false, useWhere: 'the summary' })
    await saveVoiceSample(db, u.id, { ...sample([9, 9]), source: 'uploaded' })
    expect(await getVoiceSample(db, u.id, 'hi')).toMatchObject({ source: 'uploaded', enabled: false, useWhere: 'the summary' })
    expect((await db.execute(sql`select count(*)::int as n from voice_samples`))[0]!.n).toBe(1)
  })
  it('the "where" note is trimmed and cut to its limit, and the switch changes alone', async () => {
    const u = await ensureUser(db, 'a@x.com')
    await saveVoiceSample(db, u.id, sample())
    await updateVoice(db, u.id, { useWhere: '  the intro and the summary  ' })
    expect((await listVoiceInfo(db, u.id))[0]!.useWhere).toBe('the intro and the summary')
    await updateVoice(db, u.id, { useWhere: 'x'.repeat(USE_WHERE_MAX + 50) })
    expect((await listVoiceInfo(db, u.id))[0]!.useWhere).toHaveLength(USE_WHERE_MAX)
    await updateVoice(db, u.id, { enabled: false })
    expect((await listVoiceInfo(db, u.id))[0]).toMatchObject({ enabled: false })
  })
  it('updating is false when the user has no voice', async () => {
    const u = await ensureUser(db, 'a@x.com')
    expect(await updateVoice(db, u.id, { enabled: true })).toBe(false)
    expect(await updateVoice(db, u.id, {})).toBe(false)
  })
  it('keeps voices apart per user, and deletes one language or all', async () => {
    const a = await ensureUser(db, 'a@x.com'); const b = await ensureUser(db, 'b@x.com')
    await saveVoiceSample(db, a.id, sample()); await saveVoiceSample(db, a.id, { ...sample(), lang: 'en' })
    expect(await getVoiceSample(db, b.id, 'hi')).toBeUndefined()
    await deleteVoiceSample(db, b.id)
    expect(await listVoiceInfo(db, a.id)).toHaveLength(2)
    await deleteVoiceSample(db, a.id, 'en')
    expect((await listVoiceInfo(db, a.id)).map((v) => v.lang)).toEqual(['hi'])
    await deleteVoiceSample(db, a.id)
    expect(await listVoiceInfo(db, a.id)).toEqual([])
  })
  it('is removed when the user is deleted', async () => {
    const u = await ensureUser(db, 'a@x.com')
    await saveVoiceSample(db, u.id, sample())
    await deleteUser(db, u.id)
    expect((await db.execute(sql`select count(*)::int as n from voice_samples`))[0]!.n).toBe(0)
  })
})
