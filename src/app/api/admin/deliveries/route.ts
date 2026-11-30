import { actionRoute, num, q } from '@/lib/admin-action-route'
import { listDeliveries, type DeliveryStatusFilter } from '@/app/admin/actions'

// Admin -> Delivery: one page of deliveries (?status=new|confirmed|cancelled|all), search ?q=
export const GET = actionRoute((p) => listDeliveries(num(p, 'page'), num(p, 'size', 9), (p.get('status') ?? 'new') as DeliveryStatusFilter, q(p)))
