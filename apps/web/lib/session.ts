import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { SESSION_DAYS, sessionUser, sharedDb, type User } from '@shorts/db'
import { dbReady } from './ready'

export const SESSION_COOKIE = 'ss_session'
export const sessionCookie = { httpOnly: true, sameSite: 'lax' as const, path: '/', maxAge: SESSION_DAYS * 86400, secure: process.env.NODE_ENV === 'production' && !process.env.INSECURE_COOKIES }

export async function sessionToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value
}

/**
 * The signed-in user, or undefined. Cached for the length of one page render: the layout and the page both ask, and
 * each database round trip costs about 100 ms.
 */
export const findUser = cache(async (): Promise<User | undefined> => {
  const token = await sessionToken()
  if (!token) return undefined
  const hit = recent.get(token)
  if (hit && hit.until > Date.now()) return hit.user
  await dbReady()
  const user = await sessionUser(sharedDb(), token)
  if (recent.size > 500) recent.clear()
  if (user) recent.set(token, { user, until: Date.now() + REMEMBER_MS })
  return user
})

/**
 * A session found in the last few seconds is trusted without asking the database again, which takes one round trip
 * (about 100 ms) off every click. Signing out forgets it at once; a session ended elsewhere stops working within
 * these seconds.
 */
const REMEMBER_MS = 15_000
const recent = new Map<string, { user: User; until: number }>()
export const forgetSession = (token: string) => void recent.delete(token)

/** The signed-in user. Anyone else is sent to the landing page. */
export async function currentUser(): Promise<User> {
  return (await findUser()) ?? redirect('/welcome')
}

/** Every query is scoped by this id. */
export const currentUserId = async (): Promise<string> => (await currentUser()).id
