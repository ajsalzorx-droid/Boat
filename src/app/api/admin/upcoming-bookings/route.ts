import { actionRoute, num, q } from '@/lib/admin-action-route'
import { listUpcomingBookings } from '@/app/admin/actions'

// Admin -> Dashboard -> Table Bookings: upcoming bookings, search ?q=
export const GET = actionRoute((p) => listUpcomingBookings(num(p, 'page'), num(p, 'size', 8), q(p)))
