export class BudgetError extends Error {}

export function assertBudget(o: { spent: number; estimate: number; cap: number; label?: string }): void {
  if (o.spent + o.estimate > o.cap) {
    throw new BudgetError(`${o.label ?? 'budget'} exceeded: ${o.spent}+${o.estimate} > ${o.cap}`)
  }
}
