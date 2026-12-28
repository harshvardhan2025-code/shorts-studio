import { creditBalance, isPaidUser, sharedDb, type AccountWithProfile } from '@shorts/db'
import { exploreOn } from './explore'
import { runningRunId } from './runs'
import { basicEstimateUsd, basicWrapper, proAvailable, proEstimateUsd } from './video'
import type { RunSetupProps } from '@/app/_components/RunSetup'

/** What the "Set up this run" dialog needs to show the cost before anything starts. */
export async function runSetup(uid: string, account: AccountWithProfile): Promise<RunSetupProps> {
  const basic = !!(await basicWrapper(exploreOn()))
  const p = account.profile
  const paid = await isPaidUser(sharedDb(), uid)
  return {
    accountId: account.id, channel: account.title, defaultN: p.shortsPerRun, balance: (await creditBalance(sharedDb(), uid)) / 1e6,
    perShort: basic ? basicEstimateUsd() : 0, paid, perPro: paid && basic && proAvailable() ? proEstimateUsd() : 0, runningId: runningRunId(account.id),
    blocked: account.status !== 'connected' ? 'Reconnect this channel first.' : !p.name.trim() || !p.niche.trim() ? 'Set up the channel profile first.' : undefined,
  }
}
