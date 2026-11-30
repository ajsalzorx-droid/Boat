import { actionRoute, num, q } from '@/lib/admin-action-route'
import { listOrders, type OrderFilter } from '@/app/admin/actions'

// Admin -> Dashboard: one page of orders (?filter=pending|completed|cancelled|delivery|all), search ?q=
export const GET = actionRoute((p) => listOrders(num(p, 'page'), num(p, 'size', 8), (p.get('filter') ?? 'pending') as OrderFilter, q(p)))
