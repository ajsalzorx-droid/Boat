// ഈ file: WhatsApp ബോട്ടിന് കൊടുക്കുന്ന RESTAURANT DATA (src/lib/chatbot-knowledge.ts)
// ശരിയായി ഉണ്ടാകുന്നുണ്ടോ എന്ന് നോക്കുന്നു.
//
// രണ്ട് കാര്യമാണ് ഇവിടെ ഉറപ്പാക്കുന്നത്:
//   1. ഫോൺ നമ്പർ "Contact:" എന്ന പേരിലാണ് ബോട്ടിന് കിട്ടുന്നത്, ഒപ്പം വിലാസവും.
//      ലൊക്കേഷൻ ചോദിക്കുമ്പോൾ ബോട്ട് ഇത് രണ്ടും കൊടുക്കണം (നിയമം src/lib/chatbot.ts-ൽ).
//   2. നമ്പർ മാറിയാൽ knowledge-ന്റെ version മാറും. version ആണ് bot_cache-ന്റെ
//      key-യിൽ ഇരിക്കുന്നത് (src/lib/chatbot.ts), അതുകൊണ്ട് പഴയ ഉത്തരങ്ങൾ തനിയെ ഒഴിവാകും.
//
// എങ്ങനെ run ചെയ്യാം: npm test

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_BUSINESS } from '@/lib/seo'

// ഡാറ്റാബേസും env-ഉം ഇവിടെ വേണ്ട: അവ മാത്രം mock ചെയ്യുന്നു.
vi.mock('server-only', () => ({}))
vi.mock('@/lib/whatsapp', () => ({ WHATSAPP_DISPLAY: '+971 50 298 1902' }))

const business = { ...DEFAULT_BUSINESS }

vi.mock('@/lib/seo-data', () => ({ getBusinessInfo: async () => business }))
vi.mock('@/lib/menu-data', () => ({
  getActiveMenuItems: async () => [{ id: '1', name: 'Grilled Hamour', price: 75, category: 'Seafood', description: 'Fresh from the market.' }],
  getLiveOffers: async () => [],
  withOffers: (menu: unknown[]) => menu,
}))

import { restaurantKnowledge } from './chatbot-knowledge'

beforeEach(() => {
  Object.assign(business, DEFAULT_BUSINESS)
})

describe('ബോട്ടിന് കൊടുക്കുന്ന RESTAURANT DATA', () => {
  it('ഫോൺ നമ്പർ "Contact:" എന്ന പേരിൽ കൊടുക്കുന്നു', async () => {
    business.phone = '+971 50 748 7220'
    const { text } = await restaurantKnowledge()
    expect(text).toContain('Contact: +971 50 748 7220')
    expect(text).not.toContain('Phone: ') // പഴയ "Phone:" എന്ന പേര് ഇനി ഇല്ല
  })

  it('ലൊക്കേഷൻ ഉത്തരത്തിന് വേണ്ട വിലാസവും നമ്പറും രണ്ടും ഉണ്ട്', async () => {
    const { text } = await restaurantKnowledge()
    expect(text).toContain('Address: Waterfront Market, Al Khaleej Rd, Deira, Dubai')
    expect(text).toContain(`Contact: ${DEFAULT_BUSINESS.phone}`)
  })

  it('ബോട്ടിന്റെ സ്വന്തം WhatsApp നമ്പർ ബോട്ട് ആർക്കും കൊടുക്കില്ല', async () => {
    business.phone = '+971 50 748 7220'
    const { text } = await restaurantKnowledge()
    expect(text).not.toContain('+971 50 298 1902')
    expect(text).not.toContain('WhatsApp:')
  })

  it('നമ്പർ മാറിയാൽ version മാറും, അങ്ങനെ പഴയ cached ഉത്തരങ്ങൾ ഒഴിവാകും', async () => {
    business.phone = '+971 4 324 7998'
    const before = await restaurantKnowledge()
    business.phone = '+971 50 748 7220'
    const after = await restaurantKnowledge()
    expect(after.version).not.toBe(before.version)
  })
})
