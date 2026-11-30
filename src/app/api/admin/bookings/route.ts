import { actionRoute, num, q } from '@/lib/admin-action-route'
import { listBookings, type BookingStatusFilter, type BookingTypeFilter } from '@/app/admin/actions'

// Admin -> Table Booking: one page of bookings (?type=all|table|fish&status=...), search ?q=
export const GET = actionRoute((p) =>
  listBookings(num(p, 'page'), num(p, 'size', 9), (p.get('type') ?? 'all') as BookingTypeFilter, (p.get('status') ?? 'new') as BookingStatusFilter, q(p))
)
