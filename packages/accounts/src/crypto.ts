import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from 'node:crypto'

/** AES-256-GCM. Output: base64(iv[12] | tag[16] | ciphertext). Key: 32 bytes, base64. */
function keyBytes(keyB64: string): Buffer {
  const k = Buffer.from(keyB64, 'base64')
  if (k.length !== 32) throw new Error('TOKEN_ENC_KEY must be 32 bytes, base64 encoded')
  return k
}

export function encrypt(plain: string, keyB64: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', keyBytes(keyB64), iv)
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64')
}

export function decrypt(enc: string, keyB64: string): string {
  const raw = Buffer.from(enc, 'base64')
  const d = createDecipheriv('aes-256-gcm', keyBytes(keyB64), raw.subarray(0, 12))
  d.setAuthTag(raw.subarray(12, 28))
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8')
}

export const newKey = (): string => randomBytes(32).toString('base64')
export const newState = (): string => randomBytes(24).toString('base64url')

export function sameState(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false
  const x = Buffer.from(a), y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}
