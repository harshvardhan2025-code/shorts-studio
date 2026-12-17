import { describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { connectionOptions } from './client'

const ca = join(mkdtempSync(join(tmpdir(), 'ca-')), 'ca.pem')
writeFileSync(ca, 'CERT')
const REMOTE = 'postgres://u:p@db.example.aivencloud.com:1234/defaultdb?sslmode=require'

describe('connectionOptions', () => {
  it('verifies a remote server against the CA certificate', () => {
    expect(connectionOptions(REMOTE, ca).ssl).toEqual({ ca: 'CERT', rejectUnauthorized: true })
  })
  it('leaves the local database (dev and tests) alone', () => {
    expect(connectionOptions('postgres://u:p@localhost:5433/shorts_test', ca)).not.toHaveProperty('ssl')
    expect(connectionOptions('postgres://u:p@127.0.0.1:5433/shorts', ca)).not.toHaveProperty('ssl')
  })
  it('follows the URL when no certificate is set', () => {
    expect(connectionOptions(REMOTE, '')).not.toHaveProperty('ssl')
  })
  it('says which file is missing instead of connecting unverified', () => {
    expect(() => connectionOptions(REMOTE, 'nope/ca.pem')).toThrow(/DATABASE_CA_CERT.*nope/)
  })
})
