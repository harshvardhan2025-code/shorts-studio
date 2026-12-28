import { isPaidUser, sharedDb } from '@shorts/db'
import { proAvailable } from './video'

/** Whether this user may have Pro shorts: a paid account, on a server that can make video clips. */
export const proFor = async (uid: string) => proAvailable() && await isPaidUser(sharedDb(), uid)
