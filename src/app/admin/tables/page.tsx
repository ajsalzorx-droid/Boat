"use client";

import { useEffect, useState } from "react";
import { Armchair, CalendarClock, ExternalLink, Pencil, Plus, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { createTable, deleteTable, listTables, setTableStatus, updateTable } from "../actions";
import { actionFailed, confirmDialog, saved } from "../client-helpers";
import { toast } from "../Toaster";
import SearchBox from "../SearchBox";
import { ADMIN_UPDATE_EVENT, useAbortableFetch, useDebouncedSearch } from "../use-admin-list";
import { formatDate, formatTime, MAX_TABLE_NUMBER, MAX_TABLE_SEATS, TABLE_AREAS, TABLE_STATUSES, tableLabel, visitDate, type Table, type TableArea, type TableStatus } from "@/lib/bookings";
import { SkeletonCards } from "../Skeleton";
import AddButton from "../AddButton";

// Admin -> Tables: the restaurant's tables (restaurant_tables). "Create Table" adds one (area, table
// number, capacity); each table's status can be changed: only an available table can be booked on
// the website (/book). Customers see the list, with capacity and status, at /tables.
// "Edit" changes a table's area, number and capacity. A customer booking an available table
// reserves it by itself (its card then says for whom); cancelling that booking frees it again.
// The search runs on the server (GET /api/admin/tables?q= gives the matching tables): debounced while
// typing, a newer search aborts the one still on its way (../use-admin-list.ts). A typo still finds
// tables starting with its first two letters (src/lib/search-match.ts).

const STATUS_STYLE: Record<TableStatus, string> = {
  available: "bg-green-50 text-green-700 border-green-200",
  reserved: "bg-amber-50 text-amber-800 border-amber-200",
  occupied: "bg-red-50 text-red-700 border-red-200",
  unavailable: "bg-gray-100 text-gray-600 border-gray-200",
};

type AreaFilter = "all" | TableArea;

export default function AdminTablesPage() {
  const [tables, setTables] = useState<Table[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false); // the list could not be loaded (not the same as "no tables")
  // The form at the top: a new table ("new") or the table being edited
  const [form, setForm] = useState<"new" | Table | null>(null);
  const [busy, setBusy] = useState<string | null>(null); // the table being changed
  const [area, setArea] = useState<AreaFilter>("all");
  const s = useDebouncedSearch();
  // The ids of the tables matching the search (null: no search)
  const found = useAbortableFetch<string[] | null>(`/api/admin/tables?${new URLSearchParams({ q: s.query })}`);
  const searching = !!s.query;
  const matches = searching && found.data ? new Set(found.data) : null;

  const load = async () => {
    const res = await listTables().catch(() => ({ ok: false as const, error: "Could not load the tables. Please check the connection." }));
    const ok = !actionFailed(res) && res.ok;
    if (ok) setTables(res.data!);
    setFailed(!ok);
    setLoading(false);
  };
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first load of the list
    load();
  }, []);
  // Live: a booking made, confirmed or cancelled changes a table; the list follows by itself. Quietly:
  // a check that fails keeps the tables on screen
  useEffect(() => {
    const again = async () => {
      const res = await listTables().catch(() => null);
      if (!res?.ok || !res.data) return;
      setTables(res.data);
      setFailed(false);
    };
    window.addEventListener(ADMIN_UPDATE_EVENT, again);
    return () => window.removeEventListener(ADMIN_UPDATE_EVENT, again);
  }, []);

  const changeStatus = async (t: Table, status: TableStatus) => {
    // Shown at once (set by hand: no longer tied to a booking); put back if the server refuses
    setTables((list) => list.map((x) => (x.id === t.id ? { ...x, status, reserved_by: null, reserved_for: null } : x)));
    setBusy(t.id);
    const res = await saved(setTableStatus(t.id, status));
    setBusy(null);
    if (actionFailed(res)) {
      setTables((list) => list.map((x) => (x.id === t.id ? t : x)));
      return;
    }
    toast(`${tableLabel(t.id)}: ${TABLE_STATUSES.find((s) => s.value === status)!.label}`);
    if (searching) found.reload(); // a search by status may now match it or not
  };

  const byPlace = (a: Table, b: Table) => (a.area === b.area ? a.number - b.number : a.area === "inside" ? -1 : 1);
  const editTable = (t: Table) => {
    setForm(t);
    window.scrollTo({ top: 0, behavior: "smooth" }); // the form opens at the top
  };

  const remove = async (t: Table) => {
    if (!(await confirmDialog({ title: `Delete ${tableLabel(t.id)}?`, text: "It is removed from the booking form and the tables page. Bookings that chose it keep its name.", confirmText: "Delete", danger: true }))) return;
    setTables((list) => list.filter((x) => x.id !== t.id)); // gone at once; back if refused
    if (actionFailed(await saved(deleteTable(t.id)))) return load();
    if (searching) found.reload();
    toast(`${tableLabel(t.id)} deleted`);
  };

  // The whole list stays here (counts, the form); the search's answer picks what is shown
  const shown = tables.filter((t) => (area === "all" || t.area === area) && (!matches || matches.has(t.id)));
  const count = (s: TableStatus) => tables.filter((t) => t.status === s).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start md:flex-row md:justify-between md:items-center gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl md:text-3xl font-playfair font-bold text-navy mb-1 md:mb-2 leading-tight md:leading-normal">Add Table</h1>
          <p className="text-sm md:text-base text-gray-500">
            The restaurant&rsquo;s tables. Only available tables can be booked on the website.{" "}
            <Link href="/tables" target="_blank" className="inline-flex items-center gap-1 font-semibold text-ocean hover:underline">
              Customers&rsquo; view <ExternalLink size={13} aria-hidden />
            </Link>
          </p>
        </div>
        <AddButton onClick={() => setForm("new")} disabled={loading || form !== null}>Create Table</AddButton>
      </div>

      {form && (
        <TableForm
          key={form === "new" ? "new" : form.id}
          table={form === "new" ? null : form}
          tables={tables}
          onCancel={() => setForm(null)}
          onSaved={(t, oldId) => {
            setForm(null);
            setTables((list) => [...list.filter((x) => x.id !== (oldId ?? t.id)), t].sort(byPlace));
            if (searching) found.reload();
          }}
        />
      )}

      {/* How many tables are in each status */}
      {!loading && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {TABLE_STATUSES.map((s) => (
            <div key={s.value} className={`rounded-xl border px-4 py-3 ${STATUS_STYLE[s.value]}`}>
              <p className="text-[11px] font-bold uppercase tracking-wider">{s.label}</p>
              <p className="text-2xl font-bold">{count(s.value)}</p>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <SearchBox
          value={s.search}
          onChange={s.setSearch}
          onEnter={s.searchNow}
          onClear={s.clearSearch}
          busy={s.typing || (searching && found.pending)}
          placeholder="Search table number, area or status"
          label="Search tables"
        />
        <div role="tablist" aria-label="Area" className="flex gap-1 p-1 bg-gray-100 rounded-lg w-full sm:w-fit">
          {(["all", ...TABLE_AREAS.map((a) => a.area)] as AreaFilter[]).map((a) => (
            <button
              key={a}
              role="tab"
              aria-selected={area === a}
              onClick={() => setArea(a)}
              className={`flex-1 sm:flex-none px-4 py-2 rounded-md text-xs font-bold uppercase tracking-wider whitespace-nowrap transition-all ${area === a ? "bg-white text-navy shadow-sm" : "text-gray-500 hover:text-navy"}`}
            >
              {a === "all" ? "All" : TABLE_AREAS.find((x) => x.area === a)!.label}
              <span className="ml-1.5 text-[10px] opacity-60">{a === "all" ? tables.length : tables.filter((t) => t.area === a).length}</span>
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <SkeletonCards count={8} lines={1} className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4" label="Loading tables" />
      ) : failed && tables.length === 0 ? (
        <div role="alert" className="p-10 text-center bg-white rounded-xl border border-gray-100">
          <p className="text-gray-500">Could not load the tables.</p>
          <button type="button" onClick={load} className="mt-4 px-5 py-2.5 bg-navy text-white rounded-lg text-sm font-medium hover:bg-navy-light transition-colors">Try again</button>
        </div>
      ) : shown.length === 0 ? (
        <p className="p-10 text-center text-gray-400 bg-white rounded-xl border border-gray-100">{searching ? `No tables match “${s.query}”.` : "No tables yet. Create one!"}</p>
      ) : (
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {shown.map((t) => (
            <article key={t.id} className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{TABLE_AREAS.find((a) => a.area === t.area)!.label}</p>
                  <p className="font-playfair text-2xl font-bold text-navy leading-tight">Table {t.number}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button onClick={() => editTable(t)} aria-label={`Edit ${tableLabel(t.id)}`} title="Edit table" className="p-2 rounded-lg text-gray-400 hover:bg-blue-50 hover:text-blue-600">
                    <Pencil size={16} />
                  </button>
                  <button onClick={() => remove(t)} aria-label={`Delete ${tableLabel(t.id)}`} title="Delete" className="p-2 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600">
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>

              <p className="flex items-center gap-2 rounded-lg bg-gray-50 px-3 py-2 text-sm text-navy">
                <Users size={15} className="text-gray-400" aria-hidden /> {t.seats ? `${t.seats} ${t.seats === 1 ? "guest" : "guests"}` : "Any group size"}
              </p>

              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Status</span>
                <select
                  value={t.status}
                  disabled={busy === t.id}
                  onChange={(e) => changeStatus(t, e.target.value as TableStatus)}
                  aria-label={`${tableLabel(t.id)} status`}
                  className={`w-full rounded-lg border px-3 py-2 text-sm font-semibold outline-none focus:ring-2 focus:ring-ocean disabled:opacity-60 ${STATUS_STYLE[t.status]}`}
                >
                  {TABLE_STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </label>
              {/* Reserved by itself: a customer booked it on the website */}
              {t.status === "reserved" && t.reserved_by && (
                <Link href="/admin/bookings" className="flex items-start gap-1.5 rounded-lg bg-amber-50/60 px-3 py-2 text-[12px] leading-snug text-amber-900 hover:bg-amber-50">
                  <CalendarClock size={14} className="mt-0.5 shrink-0" aria-hidden />
                  <span>
                    Booked online
                    {t.reserved_for ? (
                      <>
                        {" "}by <b className="font-semibold">{t.reserved_for.name || "a guest"}</b>, {formatDate(visitDate(t.reserved_for.date, t.reserved_for.time))} at {formatTime(t.reserved_for.time)}
                      </>
                    ) : null}
                    . Cancelling the booking frees it.
                  </span>
                </Link>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

// "Create Table" and "Edit": area, table number and capacity. A new number gives the table a new id;
// the server moves its bookings along with it.
// tables: every table, for "Last table: 10" in the chosen area. A new table starts with the next
// number (last + 1); it follows the area until a number is typed.
function TableForm({ table, tables, onSaved, onCancel }: { table: Table | null; tables: Table[]; onSaved: (t: Table, oldId?: string) => void; onCancel: () => void }) {
  const lastIn = (area: TableArea) => tables.filter((t) => t.area === area && t.id !== table?.id).reduce((n, t) => Math.max(n, t.number), 0);
  const nextIn = (area: TableArea) => Math.min(lastIn(area) + 1, MAX_TABLE_NUMBER);
  const [form, setForm] = useState({
    area: (table?.area ?? "inside") as TableArea,
    number: table ? String(table.number) : String(nextIn("inside")),
    seats: table?.seats ? String(table.seats) : "",
  });
  const [typed, setTyped] = useState(!!table); // the number was typed (or is the table's own): kept when the area changes
  const last = lastIn(form.area);
  const areaName = TABLE_AREAS.find((a) => a.area === form.area)!.label;
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const field = "w-full border border-gray-200 rounded-lg px-3 py-2 text-sm text-navy focus:outline-none focus:ring-2 focus:ring-ocean/50";
  const label = "block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const number = Number(form.number);
    if (!Number.isInteger(number) || number < 1 || number > MAX_TABLE_NUMBER) return setError(`Enter a table number from 1 to ${MAX_TABLE_NUMBER}.`);
    const seats = form.seats.trim() ? Number(form.seats) : null;
    if (seats !== null && (!Number.isInteger(seats) || seats < 1 || seats > MAX_TABLE_SEATS)) return setError(`Capacity must be 1 to ${MAX_TABLE_SEATS} guests (or leave it empty).`);
    setSaving(true);
    const res = table ? await updateTable(table.id, { area: form.area, number, seats }) : await createTable({ area: form.area, number, seats });
    setSaving(false);
    if (!res.ok) return setError(res.error);
    const id = res.data!.id;
    toast(table ? `${tableLabel(id)} saved` : `${tableLabel(id)} created`);
    onSaved(table ? { ...table, id, area: form.area, number, seats } : { id, area: form.area, number, seats, status: "available" }, table?.id);
  };

  return (
    <form onSubmit={submit} onKeyDown={(e) => e.key === "Escape" && onCancel()} className="bg-white rounded-xl shadow-sm border border-ocean/40 p-4 md:p-5 flex flex-col gap-4">
      <h2 className="flex items-center gap-2 font-playfair text-lg font-bold text-navy">
        <Armchair size={20} className="text-ocean" aria-hidden /> {table ? `Edit ${tableLabel(table.id)}` : "Create a table"}
      </h2>
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="t-area" className={label}>Area</label>
          <select
            id="t-area"
            value={form.area}
            onChange={(e) => {
              const area = e.target.value as TableArea;
              setForm((f) => ({ ...f, area, number: typed ? f.number : String(nextIn(area)) }));
            }}
            className={field}
          >
            {TABLE_AREAS.map((a) => (
              <option key={a.area} value={a.area}>{a.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="t-number" className={label}>Table no. *</label>
          <input
            id="t-number"
            type="number"
            min={1}
            max={MAX_TABLE_NUMBER}
            autoFocus
            value={form.number}
            onChange={(e) => {
              setTyped(true);
              setForm((f) => ({ ...f, number: e.target.value }));
            }}
            placeholder={`e.g. ${last + 1}`}
            aria-describedby="t-number-last"
            className={field}
          />
          {/* The last table in this area, so the next number is easy to pick */}
          <p id="t-number-last" className="mt-1 text-xs text-gray-500">
            {last ? (
              <>
                Last {areaName.toLowerCase()} table: <b className="font-semibold text-navy">{last}</b>
                {!table && Number(form.number) === last + 1 && <span className="text-gray-400"> · next is {last + 1}</span>}
              </>
            ) : (
              `No ${areaName.toLowerCase()} tables yet`
            )}
          </p>
        </div>
        <div>
          <label htmlFor="t-seats" className={label}>Capacity (guests)</label>
          <input id="t-seats" type="number" min={1} max={MAX_TABLE_SEATS} value={form.seats} onChange={(e) => setForm((f) => ({ ...f, seats: e.target.value }))} placeholder="e.g. 4 (empty = any)" className={field} />
        </div>
      </div>
      {table && <p className="text-xs text-gray-500">Changing the area or number also updates the bookings that chose this table.</p>}
      {error && <p role="alert" className="text-sm font-semibold text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="px-4 py-2 rounded-lg text-sm font-bold text-gray-600 hover:bg-gray-100">Cancel</button>
        <button type="submit" disabled={saving} className="bg-navy text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-1.5 hover:bg-ocean hover:text-navy transition-colors disabled:opacity-60">
          {table ? <Pencil size={15} aria-hidden /> : <Plus size={16} aria-hidden />} {saving ? "Saving..." : table ? "Save changes" : "Create table"}
        </button>
      </div>
    </form>
  );
}
