import { actionRoute, q } from '@/lib/admin-action-route'
import { listOffers } from '@/app/admin/actions'

// Admin -> Offers: the offers (and the dishes for the picker), search ?q=
export const GET = actionRoute((p) => listOffers(q(p)))
