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
  await dbReady()
  return sessionUser(sharedDb(), token)
})

/** The signed-in user. Anyone else is sent to the landing page. */
export async function currentUser(): Promise<User> {
  return (await findUser()) ?? redirect('/welcome')
}

/** Every query is scoped by this id. */
export const currentUserId = async (): Promise<string> => (await currentUser()).id
