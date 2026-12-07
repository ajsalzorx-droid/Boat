import { actionRoute, q } from '@/lib/admin-action-route'
import { searchDeliveryApps } from '@/app/admin/actions'

// Admin -> Delivery Apps: the names of the apps matching ?q= (name or link)
export const GET = actionRoute((p) => searchDeliveryApps(q(p)))
