// What the restaurant has actually earned, worked out in one place so it can be read and tested.
//
// Revenue is ONLY completed orders. An order is money earned when it has been served, not when it
// was placed: a pending order may still be cancelled, changed or never collected, and a cancelled
// one was never earned at all. Counting pending orders as revenue flatters the day's figure and the
// number drops again whenever an order falls through.
//
// Anything that is not exactly 'completed' is left out, including a status nobody has thought of
// yet: a new status has to be added here on purpose before it can count as money.
export const REVENUE_STATUS = 'completed'

export type StatusTotal = { _id: string; count: number; revenue: number }

// Money, rounded to fils, and how many orders are in each tab
export function orderTotals(byStatus: StatusTotal[], startingCount = 0) {
  const counts = { all: startingCount, pending: 0, completed: 0, cancelled: 0 }
  let revenue = 0
  for (const s of byStatus) {
    const status = String(s._id)
    const n = Number(s.count) || 0
    if (status === 'pending' || status === 'completed' || status === 'cancelled') counts[status] = n
    counts.all += n
    if (status === REVENUE_STATUS) revenue += Number(s.revenue) || 0
  }
  return { counts, revenue: Math.round(revenue * 100) / 100 }
}
