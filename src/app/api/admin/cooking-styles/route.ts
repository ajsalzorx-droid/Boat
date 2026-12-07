import { actionRoute, q } from '@/lib/admin-action-route'
import { listCookingStyles } from '@/app/admin/actions'

// Admin -> Cooking Styles: the styles, search ?q= (part of the name or the description)
export const GET = actionRoute((p) => listCookingStyles(q(p)))
