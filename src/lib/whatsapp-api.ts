import 'server-only'
import { randomUUID } from 'node:crypto'
import { orderWords, weighedLine } from '@/lib/deliveries'
import { SIGN_OFF } from '@/lib/message-sign-off'

// Sends WhatsApp messages from the restaurant's own number through Wati (no tap needed):
// booking confirmations (templates) and the assistant's replies (sendText, src/lib/chatbot.ts).
// Set up in Wati, then in .env.local (server only, never NEXT_PUBLIC_):
//   WATI_API_HOST              host only, e.g. https://live-mt-server.wati.io (no tenant id, no /api)
//   WATI_API_TOKEN             Wati -> Connector -> API -> Create API Token (messagetemplatev3:write)
//   WATI_CONFIRM_TEMPLATE      approved template, e.g. booking_confirmed
//   WATI_PREORDER_TEMPLATE     (optional) template with the dishes, e.g. booking_confirmed_preorder
// Messages the restaurant starts must use approved templates, with these exact variable names:
//   booking_confirmed_v2 (sent when admin confirms):
//     Hello {{customer_name}}, your booking at Boat Seafood Restaurant is confirmed!
//     Table: {{table_no}} / Guests: {{guests}} / Date: {{date}} / Time: {{time}}  (one per line)
//     We look forward to welcoming you!
//     Need help? Call or WhatsApp us at +971 50 748 7220.
//   booking_confirmed_preorder: the same, then after Time
//     Your pre-order: {{dishes}}. Total: {{total}}.
// Without the pre-order template, bookings with dishes use booking_confirmed (dish count + total).
//   WATI_RECEIVED_TEMPLATE     (optional) sent as soon as the customer books, e.g. booking_received:
//     Hello {{customer_name}}, thank you for booking with Boat Seafood Restaurant!
//     We have received your booking for {{booking}} on {{date}} at {{time}}.
//     Our team is reviewing it now and will get back to you shortly.
//     Need help? Call or WhatsApp us at +971 50 748 7220.
//   WATI_PREORDER_COOKING_TEMPLATE  (optional) a booking with pre-ordered dishes, confirmed with a
//     cooking time, e.g. booking_confirmed_cooking: booking_confirmed_preorder's variables, then
//     Cooking time: {{cooking_time}}.   (not set, or not sent: the templates above go instead)
// Deliveries (Admin -> Delivery, src/lib/deliveries.ts), each optional (not set = not sent):
//   WATI_DELIVERY_RECEIVED_TEMPLATE  sent as soon as the customer orders, e.g. delivery_received:
//     Hello {{customer_name}}, thank you for ordering from Boat Seafood Restaurant!
//     We have received your delivery order: {{dishes}}. Total: {{total}}.
//     Delivery to: {{location}}. We will confirm it shortly.
//   WATI_DELIVERY_CONFIRM_TEMPLATE   sent when the admin confirms it, e.g. delivery_confirmed:
//     Hello {{customer_name}}, your delivery order from Boat Seafood Restaurant is confirmed!
//     {{dishes}}. Total: {{total}}.
//     Cooking time: {{cooking_time}}. Ready at about {{ready_time}}, then on its way to {{location}}.
//     Need help? Call or WhatsApp us at +971 50 748 7220.

const CONFIRM_PARAMS = ['customer_name', 'table_no', 'guests', 'date', 'time']
const RECEIVED_PARAMS = ['customer_name', 'booking', 'date', 'time']
const PREORDER_PARAMS = [...CONFIRM_PARAMS, 'dishes', 'total']
const PREORDER_COOKING_PARAMS = [...PREORDER_PARAMS, 'cooking_time']

export function whatsappApiReady() {
  return !!(process.env.WATI_API_HOST && process.env.WATI_API_TOKEN && process.env.WATI_CONFIRM_TEMPLATE)
}

export type SendResult = { ok: true } | { ok: false; error: string }

type WatiRecipient = { errors?: unknown[] }
type WatiResponse = { success?: boolean; error?: unknown; message?: unknown; recipients?: WatiRecipient[] }

// Template confirmations also need WATI_CONFIRM_TEMPLATE; plain replies need only these two
export const whatsappChatReady = () => !!(process.env.WATI_API_HOST && process.env.WATI_API_TOKEN)

// While set, the assistant and offer messages reach only these numbers
export const botTestNumbers = () =>
  (process.env.WATI_BOT_TEST_NUMBERS ?? '').split(',').map((n) => n.replace(/\D/g, '')).filter(Boolean)

const errorText = (e: unknown) => (typeof e === 'string' ? e : e ? JSON.stringify(e) : '')

// to = international digits without + (e.g. 971501234567); params = template variables by name
async function sendTemplate(to: string, template: string, params: Record<string, string>): Promise<SendResult> {
  if (!whatsappChatReady() || !template) return { ok: false, error: 'WhatsApp API is not set up.' }
  const host = process.env.WATI_API_HOST!.replace(/\/+$/, '')
  try {
    const res = await fetch(`${host}/api/ext/v3/messageTemplates/send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.WATI_API_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        template_name: template,
        broadcast_name: `${template}-${new Date().toISOString().slice(0, 10)}`,
        recipients: [
          {
            target: to,
            local_message_id: randomUUID(),
            custom_params: Object.entries(params).map(([name, value]) => ({ name, value })),
          },
        ],
      }),
      signal: AbortSignal.timeout(15_000),
    })
    const body = (await res.json().catch(() => null)) as WatiResponse | null
    // HTTP 200 can still carry success=false or recipient errors, so all of these are checked
    const recipient = body?.recipients?.[0]
    const problem =
      !res.ok || !body?.success
        ? errorText(body?.error) || errorText(body?.message) || `WhatsApp error ${res.status}`
        : !recipient
          ? 'WhatsApp did not accept this number.'
          : recipient.errors?.length
            ? errorText(recipient.errors[0])
            : ''
    if (!problem) return { ok: true }
    console.error('WhatsApp send failed:', res.status, JSON.stringify(body))
    return { ok: false, error: problem.slice(0, 200) }
  } catch (e) {
    console.error('WhatsApp send failed:', e)
    return { ok: false, error: 'Could not reach WhatsApp. Please try again.' }
  }
}

// A plain reply inside the 24 hours after the customer's last message (no template needed).
// target = international digits, or a Wati conversation id. Accepted is not yet delivered.
export async function sendText(target: string, text: string): Promise<SendResult> {
  if (!whatsappChatReady()) return { ok: false, error: 'WhatsApp API is not set up.' }
  const host = process.env.WATI_API_HOST!.replace(/\/+$/, '')
  try {
    const res = await fetch(`${host}/api/ext/v3/conversations/messages/text`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.WATI_API_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ target, text }),
      signal: AbortSignal.timeout(15_000),
    })
    // Wati can answer 200 and still refuse the message in the body (most often: WhatsApp's 24-hour
    // window has closed, so only an approved template may go). Read it, so a refused message is a
    // failure (and the template fallback, textThenTemplate, gets its turn)
    const raw = await res.text().catch(() => '')
    let body: Record<string, unknown> | null = null
    try {
      body = raw ? (JSON.parse(raw) as Record<string, unknown>) : null
    } catch {}
    const refused =
      !!body &&
      (body.result === false ||
        body.success === false ||
        body.ok === false ||
        (Array.isArray(body.errors) && body.errors.length > 0) ||
        (typeof body.status === 'string' && /fail|error|expired/i.test(body.status)))
    if (process.env.NODE_ENV !== 'production') console.log(`[whatsapp] text to ${target.slice(-4).padStart(target.length, '•')}: HTTP ${res.status} ${raw.slice(0, 300)}`)
    if (res.ok && !refused) return { ok: true }
    const why =
      errorText(body?.info) || errorText(body?.message) || errorText(Array.isArray(body?.errors) ? body!.errors[0] : body?.error) || raw.slice(0, 200)
    console.error('WhatsApp text not sent:', res.status, raw.slice(0, 500))
    const windowClosed = /expired|24|window|session|re-?engage|131047/i.test(why)
    return {
      ok: false,
      error: windowClosed
        ? 'The customer has not messaged us in the last 24 hours, so WhatsApp only allows an approved template message.'
        : `WhatsApp error ${res.status}: ${why}`.slice(0, 220),
    }
  } catch (e) {
    console.error('WhatsApp send failed:', e)
    return { ok: false, error: 'Could not reach WhatsApp.' }
  }
}

// One template to many people in a single call (Wati takes up to 10,000 recipients).
// accepted = taken by Wati, which isn't yet delivered.
export async function sendTemplateToMany(template: string, broadcast: string, recipients: { target: string; params: Record<string, string> }[]) {
  if (!whatsappChatReady()) return { ok: false as const, error: 'WhatsApp API is not set up.' }
  const host = process.env.WATI_API_HOST!.replace(/\/+$/, '')
  try {
    const res = await fetch(`${host}/api/ext/v3/messageTemplates/send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.WATI_API_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        template_name: template,
        broadcast_name: broadcast,
        recipients: recipients.map((r) => ({
          target: r.target,
          local_message_id: randomUUID(),
          custom_params: Object.entries(r.params).map(([name, value]) => ({ name, value })),
        })),
      }),
      signal: AbortSignal.timeout(60_000),
    })
    const body = (await res.json().catch(() => null)) as WatiResponse | null
    if (!res.ok || !body?.success) {
      console.error('WhatsApp broadcast failed:', res.status, JSON.stringify(body)?.slice(0, 300))
      return { ok: false as const, error: (errorText(body?.error) || errorText(body?.message) || `WhatsApp error ${res.status}`).slice(0, 200) }
    }
    const rejected = (body.recipients ?? []).filter((r) => r.errors?.length).length
    return { ok: true as const, accepted: (body.recipients?.length ?? 0) - rejected, rejected }
  } catch (e) {
    console.error('WhatsApp broadcast failed:', e)
    return { ok: false as const, error: 'Could not reach WhatsApp. Check Wati before sending again.' }
  }
}

// "typing..." in the customer's chat while the reply is prepared; it also marks their message as
// read. Shown until the reply arrives, or 25 seconds. Best effort: a failure changes nothing else.
export async function sendTyping(target: string) {
  if (!whatsappChatReady()) return
  const host = process.env.WATI_API_HOST!.replace(/\/+$/, '')
  try {
    const res = await fetch(`${host}/api/ext/v3/conversations/typingIndicator`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.WATI_API_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ target }),
      signal: AbortSignal.timeout(5_000),
    })
    // Wati can answer 200 with success: false (for example when typing indicators are switched off)
    const body = (await res.json().catch(() => null)) as { success?: boolean; error?: unknown; message?: unknown } | null
    if (!res.ok || body?.success === false) {
      console.error('WhatsApp typing indicator:', res.status, (errorText(body?.error) || errorText(body?.message)).slice(0, 200))
    }
  } catch (e) {
    console.error('WhatsApp typing indicator failed:', e instanceof Error ? e.message : e)
  }
}

const named = (names: string[], values: string[]) => Object.fromEntries(names.map((n, i) => [n, values[i]]))

// "We have your request": sent when the customer books. null = WATI_RECEIVED_TEMPLATE not set (skipped)
// The customer has just proved their number by messaging us ("GET OTP", src/lib/phone-verify.ts),
// so WhatsApp's 24-hour window is open: a plain text goes free, with no template. The template is
// the fallback (the text can't go once the window has closed). Not set up at all: null (skipped).
export async function sendBookingReceived(to: string, parts: string[]): Promise<SendResult | null> {
  if (!whatsappChatReady()) return null
  const [name, booking, date, time] = parts
  const text = `Dear ${name},\n\nThank you for choosing Boat Seafood Restaurant. We have received your booking for ${booking} on ${date} at ${time}.\n\nOur team is kindly reviewing it and will confirm it with you shortly.\n\n${SIGN_OFF}`
  return textThenTemplate(to, text, process.env.WATI_RECEIVED_TEMPLATE?.trim() ?? '', named(RECEIVED_PARAMS, parts))
}

// Catbo Racing: the discount has been taken off the customer's bill (Admin -> Game Claims).
// The customer messaged us for their game code ("GET OTP") within the claim's 24 hours, so a
// plain text usually goes. Optional fallback template, WATI_GAME_CLAIMED_TEMPLATE, e.g.
// game_offer_claimed with {{customer_name}} {{percent}} {{bill_no}} {{bill}} {{discount}} {{paid}}.
// null = WhatsApp is not set up (skipped)
export async function sendGameClaimed(
  to: string,
  p: { customer_name: string; percent: string; bill_no: string; bill: string; discount: string; paid: string }
): Promise<SendResult | null> {
  if (!whatsappChatReady()) return null
  const text =
    `Dear ${p.customer_name},\n\nYour Catbo Racing offer has been claimed! 🎉\n\n` +
    `Bill no: ${p.bill_no}\nBill: AED ${p.bill}\nDiscount (${p.percent}%): − AED ${p.discount}\nYou paid: AED ${p.paid}\n\n` +
    `Thank you for playing. See you again soon!\n\n${SIGN_OFF}`
  return textThenTemplate(to, text, process.env.WATI_GAME_CLAIMED_TEMPLATE?.trim() ?? '', p)
}

// A free text first; when WhatsApp refuses it (the 24-hour window has closed), the template
async function textThenTemplate(to: string, text: string, template: string, params: Record<string, string>): Promise<SendResult> {
  const sent = await sendText(to, text)
  if (sent.ok || !template) return sent
  console.error(`WhatsApp text not sent (${sent.error}); sending the "${template}" template instead`)
  return sendTemplate(to, template, params)
}

// Booking confirmation: with the dishes and total when the pre-order template is set up
// With dishes, the pre-order template is tried first. If Wati can't send it (not created or not
// approved yet: Wati answers 404), the basic template goes instead: it still says how many dishes
// and the total (message.parts), so the customer always gets a confirmation
export async function sendConfirmation(to: string, message: { parts: string[]; preorderParts: string[] | null; text: string }, cookingTime?: string | null) {
  // A free text first, like deliveries: it carries the cooking time without any new template. The
  // customer messaged us to verify their number, so it goes within WhatsApp's 24-hour window; after
  // that WhatsApp refuses it and the approved templates below go instead
  const text = await sendText(to, message.text)
  if (text.ok) return text
  console.error(`Booking confirmation text not sent (${text.error}); sending a template instead`)
  // With a cooking time: the template that says it, when set up (else the ones below)
  const cookingTemplate = process.env.WATI_PREORDER_COOKING_TEMPLATE?.trim()
  if (message.preorderParts && cookingTime && cookingTemplate) {
    const sent = await sendTemplate(to, cookingTemplate, named(PREORDER_COOKING_PARAMS, [...message.preorderParts, cookingTime]))
    if (sent.ok) return sent
    console.error(`Cooking-time template "${cookingTemplate}" not sent (${sent.error}); sending the other confirmation instead`)
  }
  const preorderTemplate = process.env.WATI_PREORDER_TEMPLATE
  if (message.preorderParts && preorderTemplate) {
    const sent = await sendTemplate(to, preorderTemplate, named(PREORDER_PARAMS, message.preorderParts))
    if (sent.ok) return sent
    console.error(`Pre-order template "${preorderTemplate}" not sent (${sent.error}); sending the basic confirmation instead`)
  }
  return sendTemplate(to, process.env.WATI_CONFIRM_TEMPLATE ?? '', named(CONFIRM_PARAMS, message.parts))
}


// ---------- Deliveries ----------

type DeliveryParams = { customer_name: string; dishes: string; total: string; location: string }

const deliveryTemplate = (name: 'WATI_DELIVERY_RECEIVED_TEMPLATE' | 'WATI_DELIVERY_CONFIRM_TEMPLATE') => process.env[name]?.trim() ?? ''

// Confirming a delivery can send its WhatsApp message from the restaurant's number. The customer
// proved their number by messaging us, so a plain text goes free within 24 hours of that; the
// templates are only needed after that
export const deliveryWhatsappReady = () => whatsappChatReady()

// "We have your order": sent when the customer orders (free text, template as the fallback).
// null = WhatsApp not set up (skipped)
// takeaway: a take away the customer collects. The templates speak of a delivery on its way, so a
// take away has the text only (here and in sendDeliveryConfirmation)
export async function sendDeliveryReceived(to: string, params: DeliveryParams, takeaway = false): Promise<SendResult | null> {
  if (!whatsappChatReady()) return null
  const words = orderWords({ takeaway, location: params.location })
  const text = `Dear ${params.customer_name},\n\nThank you very much for your order with Boat Seafood Restaurant.\n\nYour order: ${params.dishes}\nTotal: ${params.total}\n${words.where}\n\nWe will confirm it with you shortly.\n\n${SIGN_OFF}`
  return textThenTemplate(to, text, takeaway ? '' : deliveryTemplate('WATI_DELIVERY_RECEIVED_TEMPLATE'), params)
}

// Confirmed: the order is being prepared (the text gives no ready time; the template's variables stay)
// note: the admin's short note to the customer, typed when confirming (the text only: the template has none)
// weighedAt: a fresh catch order's weighing time, shown under the total (the text only, like the note)
export async function sendDeliveryConfirmation(to: string, params: DeliveryParams & { cooking_time: string; ready_time: string }, note?: string | null, weighedAt?: Date | string | null, takeaway = false): Promise<SendResult> {
  if (!deliveryWhatsappReady()) return { ok: false, error: 'WhatsApp API is not set up.' }
  const words = orderWords({ takeaway, location: params.location })
  const extra = note ? `\n\nNote from Boat: ${note}` : ''
  const text = `Dear ${params.customer_name},\n\nThank you for your patience. We are pleased to confirm your ${words.order}, and it is now being prepared with care in our kitchen.\n\nYour order: ${params.dishes}\nTotal: ${params.total}${weighedLine(weighedAt)}\n${words.where}${extra}\n\n${words.confirmed} If you need anything, please feel free to reply to this message.\n\n${SIGN_OFF}`
  return textThenTemplate(to, text, takeaway ? '' : deliveryTemplate('WATI_DELIVERY_CONFIRM_TEMPLATE'), params)
}
