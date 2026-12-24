'use server'

import { createHash, randomBytes } from 'node:crypto'
import { cookies, headers } from 'next/headers'
import { clientIp, giveBackHit, hit } from '@/lib/rate-limit'
import { getDb } from '@/lib/mongodb'
import {
  createSession,
  deleteSession,
  hashPassword,
  ROLE_HOME,
  SESSION_COOKIES,
  SESSION_DAYS,
  verifyPassword,
  type Role,
} from '@/lib/session'

// known_devices: hashes of the tokens in the KNOWN_DEVICE cookie of browsers that signed in before
type AdminUser = { email: string; password_hash: string; role: Role; known_devices?: string[] }

export type LoginResult = { ok: true; role: Role; home: string } | { ok: false; error: string }

const WRONG = 'Wrong email or password.'

// Limits, counted in the database so they hold on every server. Only a FAILED login counts in the end:
// each try is counted BEFORE the password is checked (so many guesses sent at the same moment can't
// all slip past the limit) and given back when the password was right. A member of staff who signs in
// correctly never uses up the allowance, so a busy shift can not lock the restaurant out.
//
// The whole restaurant shares one internet connection, so reception, the kitchen, the weight taker
// and the admin all come from a single IP: that limit has to hold a whole day's sign-ins, not one
// person's. The limit that really stops someone guessing a password is the one per account below,
// and it can not be dodged by changing or faking the IP.
const WINDOW_MS = 5 * 60_000
const MAX_FAILS_PER_IP = 60
const MAX_FAILS_PER_ACCOUNT = 10
const TOO_MANY = 'Too many attempts. Please wait 5 minutes and try again.'

// A browser that signed in to an account before keeps its own count of wrong passwords, so a
// stranger who types wrong passwords for an account (to lock it) does not lock out its owner
const KNOWN_DEVICE = 'boat_known_device'
const MAX_KNOWN_DEVICES = 10 // per account, the newest kept
const tokenHash = (t: string) => createHash('sha256').update(t).digest('hex')

// Compared against when the email is unknown, so a wrong email takes as long as a wrong password
let dummyHash: Promise<string> | null = null

// only: the kitchen, reception and weight taker login pages (/kitchen/login, /reception/login,
// /weight-taker/login) accept only their own accounts; checked after the password, so it never
// tells a stranger what an account is
const ONLY_LABEL: Partial<Record<Role, string>> = { kitchen: 'kitchen', reception: 'reception', weight_taker: 'weight taker' }

export async function login(email: string, password: string, only?: Role): Promise<LoginResult> {
  const h = await headers()
  const ip = await clientIp()
  const cleanEmail = String(email ?? '').trim().toLowerCase().slice(0, 200)
  const pass = String(password ?? '')
  const jar = await cookies()
  const deviceToken = jar.get(KNOWN_DEVICE)?.value?.slice(0, 64)
  const deviceHash = deviceToken ? tokenHash(deviceToken) : null

  if (!cleanEmail || !pass || pass.length > 200) return { ok: false, error: WRONG }

  try {
    const db = await getDb()
    // Together, not one after another: every database trip adds to the wait at login
    const ipKey = `login-ip:${ip}`
    const [ipOver, user] = await Promise.all([
      hit(ipKey, MAX_FAILS_PER_IP, WINDOW_MS),
      db.collection<AdminUser>('admin_users').findOne({ email: cleanEmail }),
    ])
    const known = !!deviceHash && !!user?.known_devices?.includes(deviceHash)
    const failKey = known ? `login-fail:${cleanEmail}:${deviceHash}` : `login-fail:${cleanEmail}`
    // The network is over its limit: refused without counting against the account
    if (ipOver || (await hit(failKey, MAX_FAILS_PER_ACCOUNT, WINDOW_MS))) return { ok: false, error: TOO_MANY }

    // As typed first (a password set earlier may really have a space at its end), then without the spaces
    // before and after it, which a phone keyboard or a copy and paste adds
    const saved = user?.password_hash ?? (await (dummyHash ??= hashPassword('not-a-real-password')))
    const trimmed = pass.trim()
    const valid = (await verifyPassword(pass, saved)) || (!!trimmed && trimmed !== pass && (await verifyPassword(trimmed, saved)))
    if (!user || !valid) return { ok: false, error: WRONG } // already counted above
    await Promise.all([giveBackHit(failKey, WINDOW_MS), giveBackHit(ipKey, WINDOW_MS)])
    const role = user.role
    if (only && ONLY_LABEL[only] && role !== only)
      return { ok: false, error: `This is not a ${ONLY_LABEL[only]} login. Please use the ${ONLY_LABEL[only]} username and password.` }

    // Each role has its own cookie: logging in here leaves the other area's session alone
    const cookieName = SESSION_COOKIES[role]
    const [sid] = await Promise.all([
      createSession(user.email, role, ip, h.get('user-agent')),
      deleteSession(jar.get(cookieName)?.value), // a new session id on every login
    ])
    // This browser is now known to the account (see KNOWN_DEVICE)
    // (one token per browser, shared by the accounts signed in on it)
    let newDevice: string | null = null
    if (!known) {
      newDevice = deviceToken ?? randomBytes(32).toString('base64url')
      if (!deviceToken) jar.set(KNOWN_DEVICE, newDevice, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 365 * 24 * 60 * 60 })
    }
    // Only a record: the visitor doesn't wait for it
    void db
      .collection<AdminUser>('admin_users')
      .updateOne(
        { email: cleanEmail },
        newDevice
          ? { $set: { last_login_at: new Date() }, $push: { known_devices: { $each: [tokenHash(newDevice)], $slice: -MAX_KNOWN_DEVICES } } }
          : { $set: { last_login_at: new Date() } }
      )
      .catch((e) => console.error('last_login_at:', e))

    // The cookie holds only the random session id; the session lives on the server
    jar.set(cookieName, sid, {
      httpOnly: true, // not readable by page scripts
      secure: process.env.NODE_ENV === 'production', // HTTPS only on the live site
      sameSite: 'lax', // not sent with requests started by other sites
      path: '/',
      maxAge: SESSION_DAYS * 24 * 60 * 60,
    })
    return { ok: true, role, home: ROLE_HOME[role] }
  } catch (e) {
    console.error('Login failed:', e)
    return { ok: false, error: 'Could not sign in right now. Please try again.' }
  }
}

// Ends this area's session only (the admin, SEO, kitchen, reception and weight taker logins are separate)
export async function logout(role: Role) {
  if (!(Object.keys(SESSION_COOKIES) as Role[]).includes(role)) return
  const jar = await cookies()
  await deleteSession(jar.get(SESSION_COOKIES[role])?.value).catch((e) => console.error('Logout:', e))
  jar.delete(SESSION_COOKIES[role])
}
