import 'server-only'
import { createHash, randomInt, timingSafeEqual } from 'node:crypto'
import type { Collection } from 'mongodb'
import { getDb } from '@/lib/mongodb'
import { hit, hits, windowEnd } from '@/lib/rate-limit'
import { sendText, whatsappChatReady } from '@/lib/whatsapp-api'
import { rememberOwnMessage, type WatiEvent } from '@/lib/chatbot'
import { isOtpKey } from '@/lib/game-claims'
export { OTP_REQUEST_TEXT } from '@/lib/game-claims'

// The code that proves a phone number for Catbo Racing discounts (and the booking and delivery
// forms), asked for by the customer: the website's WhatsApp button opens the restaurant's WhatsApp
// with "GET OTP" and a one-time key typed ("GET OTP K7P2QX"), and the reply in that chat is a
// 6-digit code, which they type on the website (claims.ts, verifyClaimCode; phone-actions.ts).
//
// Why this way round: WhatsApp itself proves who sent a message, the code only ever goes back to
// that same number, and a reply to a customer's own message is free (no template, no approval).
// Nobody can have codes sent to someone else's number, and a forged webhook call gets the forger
// nothing: the code still goes to the real owner of the number.
//
// "game_otp": one code per number, stored only as a hash, removed by MongoDB when it expires.

export const OTP_DIGITS = 6
export const OTP_VALID_MS = 60_000 // a code works for 1 minute; the page counts it down and offers a new one
export const OTP_MAX_TRIES = 5 // wrong codes before a new one must be asked for
// The limits count only codes SENT: a "GET OTP" that gets "Sorry, we can't send you an OTP…" (typed
// by hand, sent twice, too old) costs the customer nothing. Those replies have their own limit
// (OTP_REFUSALS), which only stops a flood of them
const OTP_PER_NUMBER = 5 // codes per number per OTP_WINDOW_MS (codes last a minute, so a few resends are normal)
const OTP_PER_NUMBER_DAY = 12
const OTP_SITE = 300 // codes for the whole site per OTP_WINDOW_MS
const OTP_REFUSALS = 10 // "no OTP" replies per number per OTP_WINDOW_MS; more get no reply
const OTP_WINDOW_MS = 15 * 60_000
const DAY_MS = 24 * 60 * 60_000
const MAX_MESSAGE_AGE_S = 10 * 60 // an old message delivered late gets no code

export type OtpDoc = {
  _id: string // the phone number, international digits
  hash: string
  tries: number
  sent_at: Date
  expires_at: Date
}

let otpIndex: Promise<unknown> | null = null
export async function otpCodes(): Promise<Collection<OtpDoc>> {
  const col = (await getDb()).collection<OtpDoc>('game_otp')
  otpIndex ??= col.createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 }).catch((e) => {
    otpIndex = null
    console.error('game_otp index:', e)
  })
  return col
}

// A code is sent only for a request from the website: the customer typed their number in the game
// or the booking / delivery form, and the page noted a one-time key for that number
// (requestPhoneCode, src/lib/phone-actions.ts) and opened WhatsApp with "GET OTP <key>" typed. Only
// that message, from that same number, gets a code: "GET OTP" typed by hand gets none, even from a
// number that asked on the website a moment ago, and so does an old request sent again later.
// Each key gets ONE code: sending the same "GET OTP <key>" again gets none (used_at). The website
// makes a new key once a code arrives (PhoneVerify, the game), so "Get a new code" and the QR code
// always carry an unused one. An unused key waits OTP_REQUEST_MS; each tap starts the wait again.
export const OTP_REQUEST_MS = 15 * 60_000
const USED_KEPT_MS = DAY_MS // a used key is kept a day, so sending it again is told "already used"
type RequestDoc = { _id: string; phone: string; key: string; expires_at: Date; used_at?: Date | null }

let requestIndex: Promise<unknown> | null = null
async function otpRequests(): Promise<Collection<RequestDoc>> {
  const col = (await getDb()).collection<RequestDoc>('game_otp_requests')
  requestIndex ??= col.createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 }).catch((e) => {
    requestIndex = null
    console.error('game_otp_requests index:', e)
  })
  return col
}

export async function noteCodeRequest(phone: string, key: string) {
  try {
    // Only while the key is unused: noting a used key again (the page's "Open WhatsApp again")
    // must not make it work a second time
    await (await otpRequests()).updateOne(
      { _id: `${phone}:${key}`, used_at: null },
      { $set: { phone, key, expires_at: new Date(Date.now() + OTP_REQUEST_MS) } },
      { upsert: true }
    )
  } catch (e) {
    // 11000 (duplicate key): this key was already used, so the filter missed it; it stays used
    if ((e as { code?: unknown })?.code !== 11000) throw e
  }
}

// The request this message's key belongs to: 'ok' (this number noted it and it is unused: when
// take, it is used up now, in one step, so two copies of the message can't both get a code),
// 'used' (it already got its code), 'other' (noted for another number: often a phone with two
// WhatsApps sent it from the other one), 'none' (never noted, or too old)
type RequestState = 'ok' | 'used' | 'other' | 'none'
async function codeRequest(phone: string, key: string, take: boolean): Promise<RequestState> {
  const col = await otpRequests()
  const now = new Date()
  const id = `${phone}:${key}`
  const unused = { _id: id, used_at: null, expires_at: { $gt: now } }
  const ok = take
    ? await col.findOneAndUpdate(unused, { $set: { used_at: now, expires_at: new Date(now.getTime() + USED_KEPT_MS) } }, { projection: { _id: 1 } })
    : await col.findOne(unused, { projection: { _id: 1 } })
  if (ok) return 'ok'
  if (await col.findOne({ _id: id, used_at: { $ne: null } }, { projection: { _id: 1 } })) return 'used'
  return (await col.findOne({ key, expires_at: { $gt: now } }, { projection: { _id: 1 } })) ? 'other' : 'none'
}

// The code could not be sent on WhatsApp: the key works again (the customer did nothing wrong)
async function giveBackCodeRequest(phone: string, key: string) {
  await (await otpRequests()).updateOne({ _id: `${phone}:${key}` }, { $set: { used_at: null, expires_at: new Date(Date.now() + OTP_REQUEST_MS) } })
}

// Over a limit for a few minutes: the unused key keeps working until after the wait (its own 15
// minutes might end first), so "send the same message again" works
async function keepCodeRequest(phone: string, key: string, until: number) {
  await (await otpRequests()).updateOne({ _id: `${phone}:${key}`, used_at: null }, { $set: { expires_at: new Date(until + OTP_REQUEST_MS) } })
}

// The reply over a limit, with the real wait:
//   number: this number's codes in these 15 minutes; the minutes left until they start again
//   site:   the whole site's codes in these 15 minutes; the same
//   day:    this number's codes today; the day's count starts again at midnight UTC (4:00 AM UAE)
export type OtpLimit = 'number' | 'day' | 'site'
export function waitText(limit: OtpLimit, now = Date.now()) {
  if (limit === 'day') {
    const at = new Date(windowEnd(DAY_MS, now)).toLocaleTimeString('en-US', { timeZone: 'Asia/Dubai', hour: 'numeric', minute: '2-digit' }).replace(/\u202f/g, ' ') // Node writes a narrow space before AM
    return (
      `Thank you for your patience. You have had ${OTP_PER_NUMBER_DAY} OTPs today, the most we can send to one number in a day.` +
      `\n\nFor a new OTP, tap the WhatsApp button on our website again after ${at} (UAE time).`
    )
  }
  const min = Math.max(1, Math.ceil((windowEnd(OTP_WINDOW_MS, now) - now) / 60_000))
  const wait = `${min} ${min === 1 ? 'minute' : 'minutes'}`
  if (limit === 'site') return `Thank you for your patience. We are sending many OTPs just now, so kindly wait ${wait} and send the same message again.`
  return `Thank you for your patience. You have had several OTPs just now, so kindly wait ${wait} and send the same message again.`
}

// The reply to a code request that gets no OTP. It says so first, plainly, then why and how to get one:
//   typed:   "GET OTP" typed by hand (OTPs go only to requests from the website)
//   other:   the website's request was for another number (often a phone with two WhatsApps)
//   expired: the website's request is too old, or its key was never made by our website
//   used:    this request already got its OTP (each one gets one)
export const NO_OTP = "Sorry, we can't send you an OTP for this message."
const HOW_TO_ASK =
  'To get an OTP, type your number on our website (Play & Win, table booking or delivery) and tap the WhatsApp button there: it opens this chat with your request ready, just send it.'
export function noOtpText(why: 'typed' | 'other' | 'expired' | 'used', phone: string) {
  if (why === 'used')
    return (
      `${NO_OTP} This request was already used: each request gets one OTP.` +
      '\n\nFor a new OTP, tap the WhatsApp button on our website again (or scan its QR code): it opens this chat with a new request.'
    )
  if (why === 'other')
    return (
      `${NO_OTP} It came from +${phone}, but the request on our website was for another number.` +
      '\n\nTwo WhatsApps on your phone (WhatsApp and WhatsApp Business)? Send it from the one with the number you typed on the website.'
    )
  if (why === 'expired') return `${NO_OTP} This request has expired.\n\n${HOW_TO_ASK}`
  return `${NO_OTP} We send OTPs only for a request from our website.\n\n${HOW_TO_ASK}`
}

const otpHash = (phone: string, code: string) => createHash('sha256').update(`${phone}:${code}`).digest('hex')

// A new code for this number (the last one stops working)
export async function issueOtp(phone: string) {
  const code = String(randomInt(0, 10 ** OTP_DIGITS)).padStart(OTP_DIGITS, '0')
  const now = new Date()
  await (await otpCodes()).replaceOne(
    { _id: phone },
    { hash: otpHash(phone, code), tries: 0, sent_at: now, expires_at: new Date(now.getTime() + OTP_VALID_MS) },
    { upsert: true }
  )
  return code
}

export type OtpCheck = { ok: true } | { ok: false; error: string }

// Seconds the waiting code for this number still works (sent: when it was sent, so the page can
// tell a new code from the old one), or null when there is none
export async function otpTimeLeft(phone: string): Promise<{ left: number; sent: number } | null> {
  const otp = await (await otpCodes()).findOne({ _id: phone }, { projection: { sent_at: 1, expires_at: 1 } })
  if (!otp) return null
  return { left: Math.max(0, Math.ceil((otp.expires_at.getTime() - Date.now()) / 1000)), sent: otp.sent_at.getTime() }
}

// The code typed in the game. Each try is counted before the check, so guessing stops after
// OTP_MAX_TRIES; a right code works once
export async function checkOtp(phone: string, typed: string): Promise<OtpCheck> {
  const col = await otpCodes()
  const otp = await col.findOneAndUpdate({ _id: phone, expires_at: { $gt: new Date() } }, { $inc: { tries: 1 } }, { returnDocument: 'after' })
  if (!otp) return { ok: false, error: `No working code for +${phone}. Codes work for 1 minute: tap the WhatsApp button and send the message for a new one. If you sent it from another number, check the country code is right.` }
  if (otp.tries > OTP_MAX_TRIES) {
    await col.deleteOne({ _id: phone })
    return { ok: false, error: 'Too many wrong codes. Tap the WhatsApp button and send the message for a new one.' }
  }
  if (!timingSafeEqual(Buffer.from(otpHash(phone, typed)), Buffer.from(otp.hash))) {
    const left = OTP_MAX_TRIES - otp.tries
    return { ok: false, error: `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.` }
  }
  await col.deleteOne({ _id: phone })
  return { ok: true }
}

// "GET OTP K7P2QX": the website's request, with its key. "GET OTP" with anything else after it, and
// the ways people may type it by hand ("get otp", "OTP", "share my otp", "get code"): a request
// without a key (no code, only how to get one). null = not a code request (left to the chatbot)
const ASKS = new Set(['GETOTP', 'OTP', 'SHAREMYOTP', 'SENDOTP', 'GETCODE', 'GAMECODE', 'MYOTP'])
const OTP_REQUEST_WORDS = 'GETOTP'
export function parseCodeRequest(text: string): { key: string | null } | null {
  const upper = text.toUpperCase()
  const words = upper.replace(/[^A-Z0-9]/g, '')
  if (words.startsWith(OTP_REQUEST_WORDS)) {
    const key = words.slice(OTP_REQUEST_WORDS.length)
    return { key: isOtpKey(key) ? key : null }
  }
  return ASKS.has(upper.replace(/[^A-Z]/g, '')) ? { key: null } : null
}

// Only the 6 digits, so the customer can copy it straight into the game
const replyText = (code: string) => code

// A WhatsApp message from Wati's webhook. true = it asked for a game code and was answered here
// (the chatbot then leaves it alone). Works for every number, whatever the chatbot's own settings.
export async function handleOtpRequest(event: WatiEvent): Promise<boolean> {
  if (!whatsappChatReady()) return false
  const customer = ['message', 'messageReceived', 'message_bsuid'].includes(String(event.eventType ?? '')) && event.owner !== true
  const ask = customer ? parseCodeRequest(String(event.text ?? '')) : null
  if (!ask) return false

  const phone = String(event.waId ?? '').replace(/\D/g, '')
  const messageId = event.whatsappMessageId || event.id
  const age = Date.now() / 1000 - Number(event.timestamp)
  if (!phone || !messageId || !(age <= MAX_MESSAGE_AGE_S)) return true // not answered, and not for the chatbot either

  // Wati may deliver the same message twice: only the first is answered
  if (await hit(`otp-msg:${messageId}`, 1, DAY_MS)) return true
  const target = event.channelPhoneNumber ? `${event.channelPhoneNumber}:${event.waId}` : phone
  // Noted first, so the chatbot knows the reply is ours when Wati reports it back (not staff
  // taking over the chat, which would silence the chatbot there for hours)
  const reply = async (text: string) => {
    await rememberOwnMessage(event, text).catch((e) => console.error('Game code: chat note failed:', e))
    return sendText(target, text)
  }
  // Not the website's request for this number (typed by hand, too old, for another number, or
  // already used): no code, only why and how to get one. Not counted towards the code limits
  const refuse = async (request: Exclude<RequestState, 'ok'>) => {
    if (await hit(`otp-refused:${phone}`, OTP_REFUSALS, OTP_WINDOW_MS)) return true // a flood: no more replies for now
    await reply(noOtpText(!ask.key ? 'typed' : request === 'none' ? 'expired' : request, phone))
    return true
  }
  if (!ask.key) return refuse('none')
  const key = ask.key
  const request = await codeRequest(phone, key, false) // only looked at: used up below, if a code goes
  if (request !== 'ok') return refuse(request)

  // The limits count codes sent (counted below, once it is sent). Over one, the key is not used up:
  // the same message works after the wait, which the reply gives
  const [perNumber, perDay, site] = await Promise.all([
    hits(`otp-code:${phone}`, OTP_WINDOW_MS),
    hits(`otp-code-day:${phone}`, DAY_MS),
    hits('otp-code-site', OTP_WINDOW_MS),
  ])
  const limit: OtpLimit | null = perDay >= OTP_PER_NUMBER_DAY ? 'day' : perNumber >= OTP_PER_NUMBER ? 'number' : site >= OTP_SITE ? 'site' : null
  if (limit) {
    if (limit !== 'day') await keepCodeRequest(phone, key, windowEnd(OTP_WINDOW_MS)).catch((e) => console.error('Game code: key not kept:', e))
    await reply(waitText(limit))
    return true
  }

  // Used up now, in one step: of two messages with this key at the same moment, one gets the code
  const taken = await codeRequest(phone, key, true)
  if (taken !== 'ok') return refuse(taken)
  const code = await issueOtp(phone)
  const sent = await reply(replyText(code))
  if (!sent.ok) {
    console.error('Game code reply failed:', sent.error)
    await (await otpCodes()).deleteOne({ _id: phone })
    await giveBackCodeRequest(phone, key).catch((e) => console.error('Game code: key not given back:', e))
    return true
  }
  await Promise.all([
    hit(`otp-code:${phone}`, OTP_PER_NUMBER, OTP_WINDOW_MS),
    hit(`otp-code-day:${phone}`, OTP_PER_NUMBER_DAY, DAY_MS),
    hit('otp-code-site', OTP_SITE, OTP_WINDOW_MS),
  ])
  return true
}
