"use client";

import { useEffect, useState } from "react";
import { AlertCircle, ArrowDown, ArrowUp, Check, Eye, EyeOff, ExternalLink, Pencil, Plus, Trash2, X } from "lucide-react";
import { listDeliveryApps, saveDeliveryApps } from "../actions";
import { actionFailed, confirmDialog, saved } from "../client-helpers";
import { toast } from "../Toaster";
import SearchBox from "../SearchBox";
import { useAbortableFetch, useDebouncedSearch } from "../use-admin-list";
import { deliveryAppProblem, DELIVERY_LIMITS, type DeliveryApp } from "@/lib/delivery";
import { SkeletonList } from "../Skeleton";

// Admin -> Delivery Apps: the apps in the website's "Delivery" menu (top right on a computer, in the
// phone menu), in the order shown here. Every change is saved to the database at once: adding an
// app, Edit -> Save, Delete, Shown/Hidden and moving one up or down. The website shows it right away.

type Row = DeliveryApp & { key: number };
let nextKey = 1;
const withKeys = (apps: DeliveryApp[]): Row[] => apps.map((a) => ({ ...a, key: nextKey++ }));
const withoutKey = (r: Row): DeliveryApp => ({ name: r.name, url: r.url, color: r.color, visible: r.visible });
const clean = (a: DeliveryApp): DeliveryApp => ({ ...a, name: a.name.trim(), url: a.url.trim() });

const field = "w-full border border-gray-200 rounded-lg px-3 py-2 text-sm text-navy focus:outline-none focus:ring-2 focus:ring-ocean/50";
const iconButton = "p-2 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-navy disabled:opacity-30 disabled:hover:bg-transparent";

export default function AdminDeliveryPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<number | null>(null); // the row whose Edit is open

  useEffect(() => {
    listDeliveryApps().then((res) => {
      if (!actionFailed(res) && res.ok && res.data) setRows(withKeys(res.data));
      setLoading(false);
    });
  }, []);

  // Saves the whole list (the database keeps it as one list, in this order). Returns the problem,
  // or null once saved; the page then shows what the database has.
  const persist = async (next: Row[], done: string): Promise<string | null> => {
    const apps = next.map(withoutKey).map(clean);
    const problem = apps.map((a, i) => deliveryAppProblem(a, i + 1)).find(Boolean);
    if (problem) return problem;
    // Shown at once; put back as it was if the server refuses
    const before = rows;
    setRows(next);
    setSaving(true);
    const res = await saved(saveDeliveryApps(apps));
    setSaving(false);
    if (actionFailed(res) || !res.ok) {
      setRows(before);
      return "Could not save. Please try again.";
    }
    // The saved rows keep their keys, so an open Edit stays on its app
    const fresh = res.data ?? apps;
    setRows(fresh.map((a, i) => ({ ...a, key: next[i]?.key ?? nextKey++ })));
    toast(done);
    if (q) found.reload(); // a renamed or new app: search again
    return null;
  };

  const sameName = (name: string, except?: number) => rows.some((r) => r.key !== except && r.name.trim().toLowerCase() === name.trim().toLowerCase());

  const add = async (app: DeliveryApp) => {
    if (sameName(app.name)) return `${app.name.trim()} is already in the list.`;
    const problem = await persist([...rows, { ...app, key: nextKey++ }], `${app.name.trim()} added. The website shows it now.`);
    if (!problem) setAdding(false);
    return problem;
  };

  const saveEdit = async (row: Row, app: DeliveryApp) => {
    if (sameName(app.name, row.key)) return `${app.name.trim()} is already in the list.`;
    const problem = await persist(rows.map((r) => (r.key === row.key ? { ...app, key: r.key } : r)), `${app.name.trim()} saved.`);
    if (!problem) setEditing(null);
    return problem;
  };

  const remove = async (row: Row) => {
    if (!(await confirmDialog({ title: `Delete ${row.name || "this app"}?`, text: "It is removed from the database and leaves the website's Delivery menu.", confirmText: "Delete", danger: true }))) return;
    const problem = await persist(rows.filter((r) => r.key !== row.key), `${row.name || "App"} deleted.`);
    if (problem) toast(problem, "error");
    else if (editing === row.key) setEditing(null);
  };

  const toggle = async (row: Row) => {
    const problem = await persist(rows.map((r) => (r.key === row.key ? { ...r, visible: !r.visible } : r)), row.visible ? `${row.name} hidden on the website.` : `${row.name} shown on the website.`);
    if (problem) toast(problem, "error");
  };

  const move = async (i: number, by: number) => {
    const next = [...rows];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    const problem = await persist(next, "Order saved.");
    if (problem) toast(problem, "error");
  };

  const shown = rows.filter((r) => r.visible);
  // Search on the server (GET /api/admin/delivery-apps?q= gives the names of the matching apps):
  // debounced while typing, a newer search aborts the one still on its way (../use-admin-list.ts); a
  // typo still finds apps starting with its first two letters (src/lib/search-match.ts). The list
  // edited here stays whole. Moving is off while searching (the order is the whole list's).
  const s = useDebouncedSearch();
  const found = useAbortableFetch<string[] | null>(`/api/admin/delivery-apps?${new URLSearchParams({ q: s.query })}`);
  const q = s.query;
  const names = q && found.data ? new Set(found.data.map((n) => n.toLowerCase())) : null;
  const listed = names ? rows.filter((r) => names.has(r.name.trim().toLowerCase())) : rows;

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-end md:flex-row md:justify-between md:items-center gap-3">
        <div className="min-w-0 w-full md:w-auto">
          <h1 className="text-2xl md:text-3xl font-playfair font-bold text-navy mb-1 md:mb-2 leading-tight md:leading-normal">Delivery Apps</h1>
          <p className="text-sm md:text-base text-gray-500">The apps in the website&rsquo;s Delivery menu.</p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {saving && <span aria-live="polite" className="text-sm font-semibold text-gray-500">Saving...</span>}
          <button
            onClick={() => setAdding(true)}
            disabled={loading || adding || rows.length >= DELIVERY_LIMITS.apps}
            className="border border-navy/20 text-navy px-3 py-1.5 text-sm md:px-4 md:py-2 md:text-base rounded-lg font-bold flex items-center gap-1.5 md:gap-2 whitespace-nowrap hover:bg-gray-100 transition-colors disabled:opacity-50"
          >
            <Plus size={18} className="w-4 h-4 md:w-[18px] md:h-[18px]" /> Add App
          </button>
        </div>
      </div>

      {adding && <AppForm title="Add a delivery app" submitLabel="Add app" busy={saving} onSubmit={add} onCancel={() => setAdding(false)} />}

      <div className="bg-blue-50 border border-blue-100 p-4 rounded-xl flex items-start gap-3 text-blue-800">
        <AlertCircle size={20} className="shrink-0 mt-0.5" />
        <p className="text-sm">
          Each app shows with its coloured dot, in this order, and opens its link in a new tab. Paste the link to the restaurant&rsquo;s own page on the app. Hidden apps stay here but are not shown. Every change is saved at once.
        </p>
      </div>

      <SearchBox
        value={s.search}
        onChange={s.setSearch}
        onEnter={s.searchNow}
        onClear={s.clearSearch}
        busy={s.typing || (!!q && found.pending)}
        placeholder="Search apps by name or link"
        label="Search delivery apps"
      />

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 divide-y divide-gray-100">
        {loading ? (
          <SkeletonList rows={3} label="Loading delivery apps" />
        ) : rows.length === 0 ? (
          <p className="p-8 text-center text-gray-400">No apps: the Delivery menu is hidden on the website. Add one!</p>
        ) : listed.length === 0 ? (
          <p className="p-8 text-center text-gray-400">No apps match “{q}”.</p>
        ) : (
          listed.map((row) => {
            const i = rows.indexOf(row);
            return (
            editing === row.key ? (
              <div key={row.key} className="p-3">
                <AppForm
                  title={`Edit ${row.name || "app"}`}
                  submitLabel="Save"
                  initial={withoutKey(row)}
                  busy={saving}
                  onSubmit={(app) => saveEdit(row, app)}
                  onCancel={() => setEditing(null)}
                />
              </div>
            ) : (
              <div key={row.key} className={`p-4 flex flex-col gap-3 md:flex-row md:items-center ${row.visible ? "" : "bg-gray-50/70"}`}>
                <div className="flex items-center gap-3 min-w-0 md:w-56 md:shrink-0">
                  <span className="w-4 h-4 rounded-full shrink-0 border border-black/10" style={{ background: row.color }} aria-hidden />
                  <span className="font-semibold text-navy truncate">{row.name}</span>
                </div>
                <a href={row.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 min-w-0 md:flex-1 text-sm text-ocean hover:underline" title="Open the link">
                  <span className="truncate">{row.url}</span>
                  <ExternalLink size={14} className="shrink-0" aria-hidden />
                </a>
                <div className="flex items-center justify-between gap-1 md:justify-end md:shrink-0">
                  <button
                    type="button"
                    onClick={() => toggle(row)}
                    disabled={saving}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold disabled:opacity-60 ${row.visible ? "bg-green-100 text-green-700" : "bg-gray-200 text-gray-600"}`}
                    title={row.visible ? "Shown on the website: click to hide" : "Hidden: click to show"}
                  >
                    {row.visible ? <Eye size={14} /> : <EyeOff size={14} />} {row.visible ? "Shown" : "Hidden"}
                  </button>
                  <div className="flex items-center">
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0 || saving || !!q} className={iconButton} aria-label={`Move ${row.name} up`} title={q ? "Clear the search to move apps" : "Move up"}>
                      <ArrowUp size={18} />
                    </button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1 || saving || !!q} className={iconButton} aria-label={`Move ${row.name} down`} title={q ? "Clear the search to move apps" : "Move down"}>
                      <ArrowDown size={18} />
                    </button>
                    <button type="button" onClick={() => setEditing(row.key)} disabled={saving} className={`${iconButton} hover:!text-ocean`} aria-label={`Edit ${row.name}`} title="Edit">
                      <Pencil size={18} />
                    </button>
                    <button type="button" onClick={() => remove(row)} disabled={saving} className={`${iconButton} hover:!text-red-600 hover:!bg-red-50`} aria-label={`Delete ${row.name}`} title="Delete">
                      <Trash2 size={18} />
                    </button>
                  </div>
                </div>
              </div>
            ));
          })
        )}
      </div>

      {/* How the menu will look */}
      {!loading && (
        <div>
          <p className="text-sm font-semibold text-gray-500 mb-2">Preview</p>
          {shown.length ? (
            <div className="inline-flex flex-col bg-ink py-1.5 min-w-[180px] rounded shadow-xl">
              {shown.map((a) => (
                <span key={a.key} className="flex items-center gap-2.5 px-3 py-1.5 text-[10px] text-white/80 tracking-[2px] uppercase">
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: a.color }} />
                  {a.name || "…"}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-sm text-gray-400">No app is shown: the website hides the Delivery menu.</p>
          )}
        </div>
      )}
    </div>
  );
}

// An app's details: adding one, or Edit on a row. Checked before saving; the problem shows here.
function AppForm({
  title,
  submitLabel,
  initial,
  busy,
  onSubmit,
  onCancel,
}: {
  title: string;
  submitLabel: string;
  initial?: DeliveryApp;
  busy: boolean;
  onSubmit: (app: DeliveryApp) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [app, setApp] = useState<DeliveryApp>(initial ?? { name: "", url: "https://", color: "#669BBC", visible: true });
  const [error, setError] = useState<string | null>(null);
  const label = "block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1";
  const id = initial ? "edit-app" : "new-app";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = clean(app);
    const problem = deliveryAppProblem(c, 1)?.replace(/^App 1: /, "") ?? (await onSubmit(c));
    setError(problem);
  };

  return (
    <form onSubmit={submit} onKeyDown={(e) => e.key === "Escape" && onCancel()} className="bg-white rounded-xl shadow-sm border border-ocean/40 p-4 md:p-5 flex flex-col gap-4">
      <h2 className="font-playfair text-lg font-bold text-navy">{title}</h2>
      <div className="grid gap-4 md:grid-cols-[auto_1fr_2fr]">
        <div>
          <span className={label}>Dot colour</span>
          <label className="relative block w-10 h-10 rounded-full border border-gray-200 cursor-pointer overflow-hidden" title="Dot colour">
            <span className="absolute inset-0" style={{ background: app.color }} />
            <input type="color" value={app.color} onChange={(e) => setApp((a) => ({ ...a, color: e.target.value.toUpperCase() }))} className="absolute inset-0 opacity-0 cursor-pointer" aria-label="Dot colour" />
          </label>
        </div>
        <div>
          <label htmlFor={`${id}-name`} className={label}>App name *</label>
          <input id={`${id}-name`} autoFocus value={app.name} onChange={(e) => setApp((a) => ({ ...a, name: e.target.value }))} maxLength={DELIVERY_LIMITS.name} placeholder="e.g. Talabat" className={field} />
        </div>
        <div>
          <label htmlFor={`${id}-url`} className={label}>Link to our page on the app *</label>
          <input id={`${id}-url`} value={app.url} onChange={(e) => setApp((a) => ({ ...a, url: e.target.value }))} maxLength={DELIVERY_LIMITS.url} placeholder="https://..." inputMode="url" className={field} />
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm text-navy w-fit cursor-pointer">
        <input type="checkbox" checked={app.visible} onChange={(e) => setApp((a) => ({ ...a, visible: e.target.checked }))} className="h-4 w-4 accent-navy" />
        Show it on the website
      </label>
      {error && <p role="alert" className="text-sm font-semibold text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="px-4 py-2 rounded-lg text-sm font-bold text-gray-600 hover:bg-gray-100 flex items-center gap-1.5">
          <X size={15} aria-hidden /> Cancel
        </button>
        <button type="submit" disabled={busy} className="bg-navy text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-1.5 hover:bg-ocean hover:text-navy transition-colors disabled:opacity-60">
          {initial ? <Check size={16} aria-hidden /> : <Plus size={16} aria-hidden />} {busy ? "Saving..." : submitLabel}
        </button>
      </div>
    </form>
  );
}
