'use server'

import { checkOtp, issueOtp, noteCodeRequest, OTP_DIGITS, otpTimeLeft } from '@/lib/game-otp'
import { whatsappDigits } from '@/lib/bookings'
import { isOtpKey } from '@/lib/game-claims'
import { rememberPhone, verifiedPhone } from '@/lib/phone-verify'
import { clientIp, hit } from '@/lib/rate-limit'

// The "verify your WhatsApp number" step of the delivery and booking forms (src/components/PhoneVerify.tsx).
// The code comes from the game's WhatsApp code system (src/lib/game-otp.ts).

const VERIFY_PER_IP = 10 // code tries per visitor per window
const VERIFY_SITE = 300 // for the whole site per window
const WINDOW_MS = 15 * 60_000

// Has this device already proved this number? (asked before WhatsApp opens, so a returning
// customer isn't sent there for nothing)
export async function isPhoneVerified(phoneTyped: string): Promise<boolean> {
  const phone = whatsappDigits(String(phoneTyped ?? '').trim())
  if (phone.length < 7) return false
  try {
    return (await verifiedPhone()) === phone
  } catch (e) {
    console.error('isPhoneVerified failed:', e)
    return false
  }
}

const REQUESTS_PER_IP = 30 // numbers asked for per visitor per window (the game tablet serves many)
const REQUESTS_SITE = 1000

// The WhatsApp button (game, booking, delivery): notes the page's one-time key for this number, so
// only "GET OTP <key>" sent from this number gets a code (src/lib/game-otp.ts); "GET OTP" typed by
// hand gets none. Asks nothing of WhatsApp itself, so it can't be used to message anyone.
export async function requestPhoneCode(phoneTyped: string, key: string): Promise<{ ok: boolean }> {
  const phone = whatsappDigits(String(phoneTyped ?? '').trim())
  if (phone.length < 7 || phone.length > 15 || !isOtpKey(key)) return { ok: false }
  try {
    const [overIp, overSite] = await Promise.all([
      hit(`otp-request-ip:${await clientIp()}`, REQUESTS_PER_IP, WINDOW_MS),
      hit('otp-request-site', REQUESTS_SITE, WINDOW_MS),
    ])
    if (overIp || overSite) return { ok: false }
    await noteCodeRequest(phone, key)
    return { ok: true }
  } catch (e) {
    console.error('requestPhoneCode failed:', e)
    return { ok: false }
  }
}

const TIME_LEFT_PER_IP = 60 // checks per visitor per minute (the page asks every few seconds)

// How long the code for this number still works, for the countdown on the "verify" step (the
// page asks every few seconds while it waits). Says nothing about the code itself
export type CodeTime = { left: number; sent: number } | null
export async function codeTimeLeft(phoneTyped: string): Promise<CodeTime> {
  const phone = whatsappDigits(String(phoneTyped ?? '').trim())
  if (phone.length < 7 || phone.length > 15) return null
  try {
    if (await hit(`code-time-ip:${await clientIp()}`, TIME_LEFT_PER_IP, 60_000)) return null
    return await otpTimeLeft(phone)
  } catch (e) {
    console.error('codeTimeLeft failed:', e)
    return null
  }
}

export type VerifyResult = { ok: true } | { ok: false; error: string }

// The code the customer typed, for the number they typed
export async function verifyPhoneCode(phoneTyped: string, code: string): Promise<VerifyResult> {
  const phone = whatsappDigits(String(phoneTyped ?? '').trim())
  if (phone.length < 7 || phone.length > 15) return { ok: false, error: 'Please enter a valid phone number.' }
  const typed = String(code ?? '').replace(/\D/g, '')
  if (typed.length !== OTP_DIGITS) return { ok: false, error: `Please enter the ${OTP_DIGITS}-digit code.` }
  try {
    const overIp = await hit(`phone-verify-ip:${await clientIp()}`, VERIFY_PER_IP, WINDOW_MS)
    // The whole-site limit counts only numbers with a code waiting: a bot typing made-up numbers can't
    // use it up for everyone else
    if (overIp || ((await otpTimeLeft(phone))?.left && (await hit('phone-verify-site', VERIFY_SITE, WINDOW_MS)))) return { ok: false, error: 'Too many tries right now. Please wait a few minutes.' }
    const check = await checkOtp(phone, typed)
    if (!check.ok) return check
    await rememberPhone(phone)
    return { ok: true }
  } catch (e) {
    console.error('verifyPhoneCode failed:', e)
    return { ok: false, error: 'Could not check the code. Please try again.' }
  }
}

// Development only (the WhatsApp webhook can't reach a computer): makes a code as if "GET OTP" had
// been sent, and prints it in the server's terminal
export async function devPhoneCode(phoneTyped: string): Promise<{ ok: boolean }> {
  if (process.env.NODE_ENV === 'production') return { ok: false }
  const phone = whatsappDigits(String(phoneTyped ?? '').trim())
  if (phone.length < 7) return { ok: false }
  console.log(`[verify] Code for ${phone}: ${await issueOtp(phone)} (development: on the live site it comes on WhatsApp)`)
  return { ok: true }
}
