import { actionRoute, q } from '@/lib/admin-action-route'
import { searchTables } from '@/app/admin/actions'

// Admin -> Tables: the ids of the tables matching ?q= (name, area, status or number)
export const GET = actionRoute((p) => searchTables(q(p)))
