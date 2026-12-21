import { assertBudget, type UsageItem } from '@shorts/core'

export interface AuditRow { provider: string; usd: number; at: string }

/**
 * Tracks spend per short; every provider call goes through `call`, which checks budget first.
 * Paid providers also report `usage` (model, units, price); those items are what credits are charged from.
 */
export class Meter {
  spent = 0
  audit: AuditRow[] = []
  usage: UsageItem[] = []
  constructor(public capUsd: number) {}
  async call<T extends { usd?: number; usage?: UsageItem[] }>(provider: string, estimateUsd: number, fn: () => Promise<T>): Promise<T> {
    assertBudget({ spent: this.spent, estimate: estimateUsd, cap: this.capUsd, label: `${provider} cap` })
    const res = await fn()
    const usd = res.usd ?? 0
    this.spent += usd
    this.audit.push({ provider, usd, at: new Date().toISOString() })
    if (res.usage?.length) this.usage.push(...res.usage)
    return res
  }
}

/** Starting estimates (USD) used only for the pre-call check; real spend comes from the response. */
export const ESTIMATE = { llm: 0.02, tts: 0.1, videoGen: 0.3, image: 0.01, sceneClip: 0.4, research: 0.01, render: 0 } as const
