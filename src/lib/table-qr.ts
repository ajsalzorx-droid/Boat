// Reading the QR code on a restaurant table from inside the site (My Orders -> "Scan table QR").
// Safe in client components.
import { tableIds, tableLabel } from '@/lib/bookings'

// What a scanned code says, for a booking of these tables ("in-3" or "in-3,in-4"):
//   { table } = one of the booking's own tables, { other } = another table's code (its name),
//   null = not a table code of ours. Only the table is read from the code: its address is never opened.
// Older codes have only a number ("?table=3"): it is the booking's table with that number.
export function scannedTable(text: string, booked: string | null): { table: string } | { other: string } | null {
  let url: URL
  try {
    url = new URL(text.trim())
  } catch {
    return null
  }
  const code = url.searchParams.get('table')?.trim().toLowerCase()
  if (url.pathname.replace(/\/$/, '') !== '/menu' || !code || !/^[a-z0-9 -]{1,12}$/.test(code)) return null
  const own = tableIds(booked).find((id) => id === code || tableLabel(id).toLowerCase() === code || id.split('-')[1] === code)
  return own ? { table: own } : { other: tableLabel(code) }
}
