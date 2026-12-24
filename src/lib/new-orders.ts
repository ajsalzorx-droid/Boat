// Which orders are new since the last check (the kitchen and weight taker screens' notification).
// Told apart by id, not by how many there are: one order leaving while another comes in is still
// news. seen = every order this screen has already had (null = the first load: what is there when
// the screen opens is not news). An id stays in seen, so an order never notifies twice.
export function newOrders<T>(seen: Set<string> | null, waiting: T[], idOf: (o: T) => string): { fresh: T[]; seen: Set<string> } {
  const fresh = seen ? waiting.filter((o) => !seen.has(idOf(o))) : []
  return { fresh, seen: new Set([...(seen ?? []), ...waiting.map(idOf)]) }
}
