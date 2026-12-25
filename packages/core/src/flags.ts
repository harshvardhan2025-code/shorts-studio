/**
 * Human (Ask me) mode is locked for now: the only place a user gives input is the Input step, and every run is Auto.
 * The pause after topics, the decision API and the switches are all still in the code; set `NEXT_PUBLIC_HUMAN_MODE=on`
 * (in `apps/web/.env.local`, then restart) to unlock them again. See docs/DEFERRED.md.
 */
export const HUMAN_MODE: boolean = process.env.NEXT_PUBLIC_HUMAN_MODE === 'on'
