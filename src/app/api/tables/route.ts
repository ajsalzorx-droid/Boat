import { NextResponse } from 'next/server'
import { getTables } from '@/lib/tables-data'

// The tables and their status right now (Admin -> Tables), for the pages that show them live:
// Our Tables (/tables) and the booking form ask every few seconds (src/lib/use-live-tables.ts),
// so a status the admin changes shows within seconds. Public facts only (no booking details).
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const tables = (await getTables()).map(({ id, area, number, seats, status }) => ({ id, area, number, seats: seats ?? null, status }))
    return NextResponse.json({ tables }, { headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } })
  } catch (e) {
    console.error('Tables feed failed:', e)
    return NextResponse.json({ error: 'Could not load the tables.' }, { status: 500, headers: { 'Cache-Control': 'no-store' } })
  }
}
