import { describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { connectionOptions, makeDb } from './client'

const ca = join(mkdtempSync(join(tmpdir(), 'ca-')), 'ca.pem')
writeFileSync(ca, 'CERT')
const REMOTE = 'postgres://u:p@db.example.aivencloud.com:1234/defaultdb?sslmode=require'

describe('connectionOptions', () => {
  it('verifies a remote server against the CA certificate', () => {
    expect(connectionOptions(REMOTE, ca).ssl).toEqual({ ca: 'CERT', rejectUnauthorized: true })
  })
  it('accepts the certificate text itself, for hosts without files', () => {
    const pem = '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----'
    expect(connectionOptions(REMOTE, pem).ssl).toEqual({ ca: pem, rejectUnauthorized: true })
  })
  it('turns a written \\n in the certificate text into a line break', () => {
    expect(connectionOptions(REMOTE, '-----BEGIN CERTIFICATE-----\\nabc\\n-----END CERTIFICATE-----').ssl).toMatchObject({ ca: '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----' })
  })
  it('refuses to connect without a database address', () => {
    const was = process.env.DATABASE_URL
    delete process.env.DATABASE_URL
    try { expect(() => makeDb()).toThrow(/DATABASE_URL is not set/) } finally { if (was) process.env.DATABASE_URL = was }
  })
  it('follows the URL when no certificate is set', () => {
    expect(connectionOptions(REMOTE, '')).not.toHaveProperty('ssl')
  })
  it('says which file is missing instead of connecting unverified', () => {
    expect(() => connectionOptions(REMOTE, 'nope/ca.pem')).toThrow(/DATABASE_CA_CERT.*nope/)
  })
})
