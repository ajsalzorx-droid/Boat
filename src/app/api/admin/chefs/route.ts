import { actionRoute, q } from '@/lib/admin-action-route'
import { listChefs } from '@/app/admin/actions'

// Admin -> Chefs: the chefs, search ?q= (part of a name)
export const GET = actionRoute((p) => listChefs(q(p)))
