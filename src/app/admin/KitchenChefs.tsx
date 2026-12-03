"use client";

import { useEffect, useRef, useState } from "react";
import { ChefHat, Pencil, Plus, Trash2, X } from "lucide-react";
import { addChef, removeChef, renameChef } from "./actions";
import { actionFailed, confirmDialog, saved } from "./client-helpers";
import { toast } from "./Toaster";
import { CHEF_NAME_MAX, type Chef } from "@/lib/kitchen";
import { SkeletonList } from "./Skeleton";
import SearchBox from "./SearchBox";
import { isPending, pendingId, PENDING_ROW, useAbortableFetch, useDebouncedSearch } from "./use-admin-list";

// Admin -> Chefs: the chefs the kitchen screen lists on "Start processing" (the one who picks their
// name takes the order; no other chef can). "Add Chef" and Edit open a form; Delete asks first. A
// deleted or renamed chef keeps the name they had on the orders they already took.
// The search runs on the server (GET /api/admin/chefs?q=): debounced while typing, a newer search
// aborts the one still on its way, and one that hangs is aborted after 15 s (src/app/admin/use-admin-list.ts).
export default function KitchenChefs() {
  const s = useDebouncedSearch();
  const f = useAbortableFetch<Chef[]>(`/api/admin/chefs?${new URLSearchParams({ q: s.query })}`);
  const chefs = f.data ?? [];
  const searching = !!s.query;
  // The form: a new chef (id null) or renaming one
  const [form, setForm] = useState<{ id: string | null; name: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const name = form.name.trim();
    if (!name) return;
    // Shown at once; the server saves it meanwhile. Refused: the list goes back and the form
    // opens again as it was.
    const typed = form;
    setSaving(true);
    setForm(null);
    f.mutate((list) => (typed.id ? list.map((c) => (c.id === typed.id ? { ...c, name } : c)) : [...list, { id: pendingId(), name } as Chef]));
    const res = typed.id ? await saved(renameChef(typed.id, name)) : await saved(addChef(name));
    setSaving(false);
    if (actionFailed(res)) {
      f.reload();
      setForm(typed);
      return;
    }
    toast(typed.id ? `Saved: ${name}` : `${name} added`);
    f.reload();
  };

  const remove = async (chef: Chef) => {
    if (!(await confirmDialog({ title: `Delete ${chef.name}?`, text: "They won't be listed on the kitchen screen any more. Orders they already took keep their name.", confirmText: "Delete", danger: true }))) return;
    f.mutate((list) => list.filter((c) => c.id !== chef.id)); // gone at once; back if refused
    if (actionFailed(await saved(removeChef(chef.id)))) return f.reload();
    toast(`${chef.name} deleted`);
    f.reload();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-end md:flex-row md:justify-between md:items-center gap-3">
        <div className="min-w-0 w-full md:w-auto">
          <h1 className="text-2xl md:text-3xl font-playfair font-bold text-navy mb-1 md:mb-2 leading-tight md:leading-normal">Chefs</h1>
          <p className="text-sm md:text-base text-gray-500">The kitchen screen lists these names: the chef who starts an order picks theirs from the list.</p>
        </div>
        <button
          onClick={() => setForm({ id: null, name: "" })}
          className="bg-ocean text-navy px-3 py-1.5 text-sm md:px-4 md:py-2 md:text-base rounded-lg font-bold flex items-center gap-1.5 md:gap-2 whitespace-nowrap shrink-0 hover:bg-ocean-light transition-colors"
        >
          <Plus size={18} className="w-4 h-4 md:w-[18px] md:h-[18px]" /> Add Chef
        </button>
      </div>

      <div className="flex flex-col md:flex-row md:items-center gap-2 md:gap-4">
        <SearchBox
          value={s.search}
          onChange={s.setSearch}
          onEnter={s.searchNow}
          onClear={s.clearSearch}
          busy={s.typing || (f.pending && !f.loading)}
          placeholder="Search chefs"
          label="Search chefs"
        />
        {searching && !f.pending && (
          <p className="text-sm text-gray-500">
            {chefs.length} {chefs.length === 1 ? "chef" : "chefs"} found
          </p>
        )}
      </div>

      {/* Dimmed while new results are on their way; the old rows stay until then */}
      <section
        aria-labelledby="chef-list"
        aria-busy={f.pending}
        className={`bg-white rounded-xl shadow-sm border border-gray-100 transition-opacity duration-150 ${f.pending && !f.loading ? "opacity-60" : ""}`}
      >
        <h2 id="chef-list" className="flex items-center gap-2 border-b border-gray-100 px-4 md:px-5 py-3 text-xs font-bold uppercase tracking-wider text-gray-500">
          <ChefHat size={15} aria-hidden /> {f.loading ? "Chefs" : `${chefs.length} ${chefs.length === 1 ? "chef" : "chefs"}${searching ? " found" : ""}`}
        </h2>
        <ul className="divide-y divide-gray-100">
          {f.loading ? (
            <SkeletonList as="li" rows={3} label="Loading chefs" />
          ) : chefs.length === 0 ? (
            <li className="p-6 text-center text-sm text-gray-400 italic">
              {searching ? `No chefs match "${s.query}".` : "No chefs yet: press Add Chef, so the kitchen can start orders."}
            </li>
          ) : (
            chefs.map((chef) => (
              <li key={chef.id} className={`flex items-center justify-between gap-3 px-4 md:px-5 py-3 ${isPending(chef.id) ? PENDING_ROW : ""}`}>
                <span className="flex min-w-0 items-center gap-2.5 font-semibold text-navy">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ocean/15 text-navy"><ChefHat size={16} aria-hidden /></span>
                  <span className="truncate">{chef.name}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <button onClick={() => setForm({ id: chef.id, name: chef.name })} aria-label={`Edit ${chef.name}`} title="Edit" className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-ocean">
                    <Pencil size={16} />
                  </button>
                  <button onClick={() => remove(chef)} aria-label={`Delete ${chef.name}`} title="Delete" className="p-2 rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-600">
                    <Trash2 size={16} />
                  </button>
                </span>
              </li>
            ))
          )}
        </ul>
      </section>

      {form && <ChefForm form={form} saving={saving} onChange={(name) => setForm({ ...form, name })} onSave={save} onClose={() => setForm(null)} />}
    </div>
  );
}

// The Add / Edit form, over the page. Esc, the X, Cancel or a click outside closes it.
function ChefForm({
  form,
  saving,
  onChange,
  onSave,
  onClose,
}: {
  form: { id: string | null; name: string };
  saving: boolean;
  onChange: (name: string) => void;
  onSave: (e: React.FormEvent) => void;
  onClose: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const editing = !!form.id;

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="chef-form-title" className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md">
        <div className="flex justify-between items-center px-6 py-4 border-b border-gray-100">
          <h2 id="chef-form-title" className="flex items-center gap-2 text-xl font-bold text-navy">
            <ChefHat size={20} className="text-ocean" aria-hidden /> {editing ? "Edit Chef" : "Add Chef"}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600">
            <X size={22} />
          </button>
        </div>
        <form onSubmit={onSave} className="p-6 space-y-4">
          <div>
            <label htmlFor="chef-name" className="block text-sm font-medium text-gray-700 mb-1">Chef name *</label>
            <input
              ref={input}
              id="chef-name"
              required
              type="text"
              value={form.name}
              maxLength={CHEF_NAME_MAX}
              onChange={(e) => onChange(e.target.value)}
              placeholder="e.g. Ram"
              className="w-full border border-gray-200 rounded-lg px-4 py-2 focus:ring-2 focus:ring-ocean focus:border-ocean outline-none"
            />
            <p className="mt-1 flex justify-between gap-3 text-xs text-gray-400">
              <span>{editing ? "Orders they already took keep the old name." : "Shown on the kitchen screen when a chef starts an order."}</span>
              <span className="shrink-0">{form.name.length}/{CHEF_NAME_MAX}</span>
            </p>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="px-5 py-2 text-gray-600 hover:bg-gray-100 rounded-lg font-medium transition-colors">Cancel</button>
            <button type="submit" disabled={saving || !form.name.trim()} className="px-5 py-2 bg-navy text-white rounded-lg font-medium hover:bg-navy-light transition-colors disabled:opacity-50">
              {saving ? "Saving..." : editing ? "Save Changes" : "Add Chef"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
