import { actionRoute, q } from '@/lib/admin-action-route'
import { listEvents } from '@/app/admin/actions'

// Admin -> Events: every event, search ?q=
export const GET = actionRoute((p) => listEvents(q(p)))
