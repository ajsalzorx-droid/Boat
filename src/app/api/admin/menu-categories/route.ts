import { actionRoute, q } from '@/lib/admin-action-route'
import { listMenuCategories } from '@/app/admin/actions'

// Admin -> Categories: the menu categories (with their dish counts), search ?q= (part of the name)
export const GET = actionRoute((p) => listMenuCategories(q(p)))
