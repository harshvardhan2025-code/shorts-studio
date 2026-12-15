import type { ChannelInfo } from './youtube'

export interface StoredAccount {
  id: string
  userId: string
  platform: 'youtube' | 'instagram'
  externalId: string
  handle?: string | null
  title: string
  /** null after the user disconnects: tokens are wiped, the account row (and its profile) stay. */
  accessTokenEnc: string | null
  refreshTokenEnc: string | null
  expiresAt: number | null
  scopes: string[]
  status: 'connected' | 'reconnect_needed' | 'disconnected'
  info: ChannelInfo
  linkedAt: string
}
export type NewAccount = Omit<StoredAccount, 'id' | 'linkedAt' | 'status'>

/** Where accounts live. The app uses Postgres; tests use the in-memory one below. */
export interface AccountStore {
  get(id: string): Promise<StoredAccount | undefined>
  find(userId: string, platform: StoredAccount['platform'], externalId: string): Promise<StoredAccount | undefined>
  /** Insert or relink by (userId, platform, externalId). A relink resets status to connected. */
  upsert(a: NewAccount): Promise<StoredAccount>
  updateTokens(id: string, t: { accessTokenEnc: string; expiresAt: number }): Promise<void>
  setStatus(id: string, status: StoredAccount['status']): Promise<void>
  updateInfo(id: string, p: { info: ChannelInfo; title: string; handle?: string | null }): Promise<void>
  /** Wipe tokens and mark disconnected. */
  disconnect(id: string): Promise<void>
}

export class MemoryAccountStore implements AccountStore {
  rows = new Map<string, StoredAccount>()
  private n = 0
  async get(id: string) { return this.rows.get(id) }
  async find(userId: string, platform: StoredAccount['platform'], externalId: string) {
    return [...this.rows.values()].find((a) => a.userId === userId && a.platform === platform && a.externalId === externalId)
  }
  async upsert(a: NewAccount) {
    const cur = await this.find(a.userId, a.platform, a.externalId)
    const row: StoredAccount = { ...a, id: cur?.id ?? `acct-${++this.n}`, status: 'connected', linkedAt: cur?.linkedAt ?? new Date().toISOString() }
    this.rows.set(row.id, row)
    return row
  }
  async updateTokens(id: string, t: { accessTokenEnc: string; expiresAt: number }) { Object.assign(this.rows.get(id)!, t) }
  async setStatus(id: string, status: StoredAccount['status']) { this.rows.get(id)!.status = status }
  async updateInfo(id: string, p: { info: ChannelInfo; title: string; handle?: string | null }) { Object.assign(this.rows.get(id)!, p) }
  async disconnect(id: string) { Object.assign(this.rows.get(id)!, { status: 'disconnected', accessTokenEnc: null, refreshTokenEnc: null, expiresAt: null }) }
}
