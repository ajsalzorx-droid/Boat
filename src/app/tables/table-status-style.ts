import type { ShownTableStatus } from "@/lib/bookings";

// A table's colours and wording at a chosen moment, the same on Our Tables (/tables) and on the
// staff's view of the tables (/admin/table-view, /reception/table-view)
export const STATUS_STYLE: Record<ShownTableStatus, { card: string; dot: string; label: string }> = {
  available: { card: "border-green-200 bg-white", dot: "bg-green-500", label: "Free" },
  booked: { card: "border-amber-200 bg-amber-50/60", dot: "bg-amber-500", label: "Booked" },
  reserved: { card: "border-amber-200 bg-amber-50/60", dot: "bg-amber-500", label: "Reserved" },
  occupied: { card: "border-red-200 bg-red-50/60", dot: "bg-red-500", label: "Occupied" },
  unavailable: { card: "border-gray-200 bg-gray-100/70", dot: "bg-gray-400", label: "Not available" },
};
