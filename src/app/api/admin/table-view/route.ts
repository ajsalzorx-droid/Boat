import { actionRoute } from '@/lib/admin-action-route'
import { tableView } from '@/app/admin/actions'

// Table Booking -> View tables: the tables at ?date=2026-12-25&time=16:00 (neither: right now)
export const GET = actionRoute((p) => tableView(p.get('date') ?? '', p.get('time') ?? ''))
