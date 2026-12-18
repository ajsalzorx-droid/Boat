"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Edit, Plus, Tags, Trash2, X } from "lucide-react";
import { addMenuCategory, deleteMenuCategory, moveMenuCategory, saveMenuCategory, type MenuCategoryRow, type SubCategoryEdit } from "../actions";
import { actionFailed, confirmDialog, saved } from "../client-helpers";
import { toast } from "../Toaster";
import { SkeletonRows } from "../Skeleton";
import SearchBox from "../SearchBox";
import { useAbortableFetch, useDebouncedSearch, isPending, pendingId, PENDING_ROW, usePaged } from "../use-admin-list";
import Pagination from "../Pagination";
import AddButton from "../AddButton";

const NAME_MAX = 60;
const SUB_MAX = 60;
const SUBS_MAX = 30;
const PAGE_SIZE = 8;

// The form: a new category (id null) or one being edited; subs: its sub categories, each with the
// name it had (from: null = new), so a renamed one takes its dishes along
type SubRow = SubCategoryEdit & { key: string };
type Form = { id: string | null; name: string; subs: SubRow[] };
let subKey = 0;
// The sub category rows that repeat a name above them (any case, spaces ignored): shown in red and
// Save stays off until they are changed (the server refuses them too)
const repeatedSubs = (subs: SubRow[]) => {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const r of subs) {
    const name = r.name.trim().replace(/\s+/g, " ").toLowerCase();
    if (!name) continue;
    if (seen.has(name)) repeated.add(r.key);
    seen.add(name);
  }
  return repeated;
};
const subRow = (name: string, from: string | null): SubRow => ({ key: `sub-${++subKey}`, name, from });

// The list with rows i and j changed places (a category moved up or down)
const swap = <T,>(list: T[], i: number, j: number) => {
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
};

// Admin -> Categories: the menu's sections (menu page tabs, the dish form's Category dropdown),
// stored in the database (menu_categories). "Add Category" (and Edit) open a form. The search runs
// on the server (GET /api/admin/menu-categories?q=): debounced while typing, and a newer search
// aborts the one still on its way; one that hangs is aborted after 15 s (src/app/admin/use-admin-list.ts).
export default function AdminMenuCategoriesPage() {
  const s = useDebouncedSearch();
  const f = useAbortableFetch<MenuCategoryRow[]>(`/api/admin/menu-categories?${new URLSearchParams({ q: s.query })}`);
  const rows = f.data ?? [];
  const searching = !!s.query;
  // In menu order (the order the arrows set, not newest first: it is the order of the menu tabs)
  const p = usePaged(rows, PAGE_SIZE, s.query);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Form | null>(null);

  // Runs one change: shown on screen at once (show), then saved; a reload follows. Refused: the
  // list goes back as it was
  const run = async (action: () => ReturnType<typeof addMenuCategory>, done: string, show: (list: MenuCategoryRow[]) => MenuCategoryRow[]) => {
    setBusy(true);
    f.mutate(show);
    try {
      const res = await saved(action());
      if (actionFailed(res)) {
        f.reload();
        return false;
      }
      toast(done);
      f.reload();
      return true;
    } finally {
      setBusy(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const name = form.name.trim();
    if (!name || repeatedSubs(form.subs).size) return;
    const subs = form.subs.map(({ from, name }) => ({ from, name: name.trim() })).filter((r) => r.name);
    const subNames = subs.map((r) => r.name);
    const current = form.id ? rows.find((r) => r.id === form.id) : null;
    if (current && current.name === name && subNames.join("\n") === current.subs.join("\n") && subs.every((r) => r.from === null || r.from === r.name)) return setForm(null);
    const typed = form;
    setForm(null); // closed at once; opens again as it was if the server refuses
    const ok = typed.id
      ? await run(() => saveMenuCategory(typed.id!, name, subs), `"${name}" saved`, (list) => list.map((r) => (r.id === typed.id ? { ...r, name, subs: subNames } : r)))
      : await run(() => addMenuCategory(name, subs), `"${name}" added`, (list) => [...list, { id: pendingId(), name, sort: list.length, subs: subNames, dishes: 0 }]);
    if (ok && !typed.id) p.goToPage(Math.floor(rows.length / PAGE_SIZE)); // a new category goes last: show its page
    if (!ok) setForm(typed);
  };

  const handleDelete = async (row: MenuCategoryRow) => {
    const ok = await confirmDialog({
      title: "Delete this category?",
      text: `"${row.name}" will be removed from the menu.`,
      confirmText: "Yes, delete",
      danger: true,
    });
    if (ok) await run(() => deleteMenuCategory(row.id), `"${row.name}" deleted`, (list) => list.filter((r) => r.id !== row.id));
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-6">
      <div className="shrink-0 flex flex-col items-end md:flex-row md:justify-between md:items-center gap-3">
        <div className="min-w-0 w-full md:w-auto">
          <h1 className="text-2xl md:text-3xl font-playfair font-bold text-navy mb-1 md:mb-2 leading-tight md:leading-normal">Menu Categories</h1>
          <p className="text-sm md:text-base text-gray-500">The sections of your menu: the tabs on the menu page and the Category dropdown when you add a dish. Each can have sub categories (e.g. Starters: Hot, Cold).</p>
        </div>
        <AddButton onClick={() => setForm({ id: null, name: "", subs: [] })}>Add Category</AddButton>
      </div>

      <div className="shrink-0 flex flex-col md:flex-row md:items-center gap-2 md:gap-4">
        <SearchBox
          value={s.search}
          onChange={s.setSearch}
          onEnter={s.searchNow}
          onClear={s.clearSearch}
          busy={s.typing || (f.pending && !f.loading)}
          placeholder="Search categories"
          label="Search categories"
        />
        {searching && !f.pending && (
          <p className="text-sm text-gray-500">
            {rows.length} {rows.length === 1 ? "category" : "categories"} found
          </p>
        )}
      </div>

      {/* Dimmed while new results are on their way; the old rows stay until then */}
      <div
        data-lenis-prevent
        aria-busy={f.pending}
        className={`flex-1 min-h-[240px] overflow-auto overscroll-contain bg-white rounded-xl shadow-sm border border-gray-100 admin-scroll transition-opacity duration-150 ${f.pending && !f.loading ? "opacity-60" : ""}`}
      >
        <table className="w-full max-md:min-w-[480px] text-left border-collapse">
          <thead className="sticky top-0 z-[1] bg-gray-50 shadow-[0_1px_0_#f3f4f6]">
            <tr className="bg-gray-50 border-b border-gray-100 text-sm font-semibold text-gray-500">
              <th className="p-4 w-24">Order</th>
              <th className="p-4">Name</th>
              <th className="p-4">Dishes</th>
              <th className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {f.loading ? (
              <SkeletonRows cols={4} label="Loading categories" />
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-8 text-center text-gray-400">
                  {searching ? `No categories match "${s.query}".` : "No categories yet. Press Add Category to make one."}
                </td>
              </tr>
            ) : (
              p.rows.map((row, n) => {
                const i = p.offset + n; // its place in the whole list
                return (
                <tr key={row.id} className={`border-b border-gray-50 hover:bg-gray-50/50 transition-colors ${isPending(row.id) ? PENDING_ROW : ""}`}>
                  <td className="p-4">
                    {/* The order is the whole list's: off while the list is filtered by a search */}
                    <div className="flex gap-1" title={searching ? "Clear the search to change the order" : undefined}>
                      <button type="button" aria-label={`Move ${row.name} up`} disabled={busy || searching || i === 0} onClick={() => run(() => moveMenuCategory(row.id, "up"), "Order saved", (list) => swap(list, i, i - 1))} className="p-1.5 text-gray-500 hover:bg-gray-100 rounded disabled:opacity-30">
                        <ArrowUp size={16} />
                      </button>
                      <button type="button" aria-label={`Move ${row.name} down`} disabled={busy || searching || i === rows.length - 1} onClick={() => run(() => moveMenuCategory(row.id, "down"), "Order saved", (list) => swap(list, i, i + 1))} className="p-1.5 text-gray-500 hover:bg-gray-100 rounded disabled:opacity-30">
                        <ArrowDown size={16} />
                      </button>
                    </div>
                  </td>
                  <td className="p-4">
                    <p className="font-medium text-navy">{row.name}</p>
                    {/* Its sub categories, as small chips */}
                    {row.subs.length > 0 && (
                      <p className="mt-1.5 flex flex-wrap gap-1.5">
                        {row.subs.map((sub, j) => (
                          <span key={`${j}-${sub}`} className="rounded-full bg-ocean/10 px-2 py-0.5 text-xs text-navy/80">{sub}</span>
                        ))}
                      </p>
                    )}
                  </td>
                  <td className="p-4 text-gray-500 text-sm">{row.dishes}</td>
                  <td className="p-4 text-right whitespace-nowrap">
                    <button type="button" aria-label={`Edit ${row.name}`} onClick={() => setForm({ id: row.id, name: row.name, subs: row.subs.map((sub) => subRow(sub, sub)) })} className="p-2 text-blue-500 hover:bg-blue-50 rounded-lg transition-colors mr-2">
                      <Edit size={16} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${row.name}`}
                      disabled={busy || row.dishes > 0}
                      title={row.dishes > 0 ? "Move its dishes to another category first" : undefined}
                      onClick={() => handleDelete(row)}
                      className="p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-30 disabled:hover:bg-transparent"
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="shrink-0">
        <Pagination page={p.page} pageSize={p.size} total={p.total} onPage={p.goToPage} disabled={f.loading} noun={p.total === 1 ? "category" : "categories"} label="Categories pages" />
      </div>

      {form && <CategoryForm form={form} busy={busy} onChange={setForm} onSave={save} onClose={() => setForm(null)} />}
    </div>
  );
}

// The Add / Edit form, over the page. Esc, the X, Cancel or a click outside closes it.
function CategoryForm({
  form,
  busy,
  onChange,
  onSave,
  onClose,
}: {
  form: Form;
  busy: boolean;
  onChange: (form: Form) => void;
  onSave: (e: React.FormEvent) => void;
  onClose: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  // The name field gets the cursor once, when the form opens (not on every key typed: that would
  // pull the cursor out of a sub category field)
  useEffect(() => {
    input.current?.focus();
  }, []);
  // Esc closes it
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const editing = !!form.id;
  const repeated = repeatedSubs(form.subs);
  const setSub = (key: string, name: string) => onChange({ ...form, subs: form.subs.map((r) => (r.key === key ? { ...r, name } : r)) });
  const removeSub = (key: string) => onChange({ ...form, subs: form.subs.filter((r) => r.key !== key) });
  const subsBox = useRef<HTMLDivElement>(null);
  const addSub = () => {
    onChange({ ...form, subs: [...form.subs, subRow("", null)] });
    // the new field gets the cursor
    window.setTimeout(() => [...(subsBox.current?.querySelectorAll<HTMLInputElement>("input") ?? [])].at(-1)?.focus(), 0);
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="category-form-title" className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md max-h-[calc(100dvh-2rem)] flex flex-col">
        <div className="flex justify-between items-center px-6 py-4 border-b border-gray-100">
          <h2 id="category-form-title" className="flex items-center gap-2 text-xl font-bold text-navy">
            <Tags size={20} className="text-ocean" aria-hidden /> {editing ? "Edit Category" : "Add Category"}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600">
            <X size={22} />
          </button>
        </div>
        <form onSubmit={onSave} data-lenis-prevent className="p-6 space-y-4 overflow-y-auto overscroll-contain admin-scroll">
          <div>
            <label htmlFor="category-name" className="block text-sm font-medium text-gray-700 mb-1">Category name *</label>
            <input
              ref={input}
              id="category-name"
              required
              type="text"
              value={form.name}
              maxLength={NAME_MAX}
              onChange={(e) => onChange({ ...form, name: e.target.value })}
              placeholder="e.g. Lunch"
              className="w-full border border-gray-200 rounded-lg px-4 py-2 focus:ring-2 focus:ring-ocean focus:border-ocean outline-none"
            />
            <p className="mt-1 flex justify-between text-xs text-gray-400">
              <span>{editing ? "Its dishes and offers move to the new name." : "It shows as a tab on the menu and in the dish form."}</span>
              <span>{form.name.length}/{NAME_MAX}</span>
            </p>
          </div>
          {/* Sub categories: chips under this category's tab on the menu, and a dropdown in the dish form */}
          <div>
            <p className="block text-sm font-medium text-gray-700 mb-1">Sub categories</p>
            <div ref={subsBox} className="space-y-2">
              {form.subs.map((r, i) => (
                <div key={r.key}>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label={`Sub category ${i + 1}`}
                    aria-invalid={repeated.has(r.key) || undefined}
                    aria-describedby={repeated.has(r.key) ? `${r.key}-error` : undefined}
                    value={r.name}
                    maxLength={SUB_MAX}
                    onChange={(e) => setSub(r.key, e.target.value)}
                    onKeyDown={(e) => {
                      // Enter in the last field adds the next one (instead of saving the form)
                      if (e.key === "Enter" && r.name.trim() && !repeated.has(r.key) && i === form.subs.length - 1 && form.subs.length < SUBS_MAX) {
                        e.preventDefault();
                        addSub();
                      }
                    }}
                    placeholder="e.g. Hot Starters"
                    className={`flex-1 min-w-0 border rounded-lg px-3 py-2 text-sm focus:ring-2 outline-none ${repeated.has(r.key) ? "border-red-400 focus:ring-red-200 focus:border-red-400" : "border-gray-200 focus:ring-ocean focus:border-ocean"}`}
                  />
                  <button type="button" onClick={() => removeSub(r.key)} aria-label={`Remove ${r.name || "this sub category"}`} className="p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                    <Trash2 size={16} />
                  </button>
                </div>
                {repeated.has(r.key) && (
                  <p id={`${r.key}-error`} className="mt-1 text-xs text-red-500">&ldquo;{r.name.trim()}&rdquo; is already in the list. Change or remove it.</p>
                )}
                </div>
              ))}
            </div>
            {form.subs.length < SUBS_MAX && (
              <button type="button" onClick={addSub} className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-ocean hover:text-navy">
                <Plus size={16} aria-hidden /> Add sub category
              </button>
            )}
            <p className="mt-1 text-xs text-gray-400">
              {editing ? "Optional. A renamed one keeps its dishes; a removed one leaves its dishes in this category without a sub category." : "Optional. Choose one for each dish in the dish form."}
            </p>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="px-5 py-2 text-gray-600 hover:bg-gray-100 rounded-lg font-medium transition-colors">Cancel</button>
            <button type="submit" disabled={busy || !form.name.trim() || repeated.size > 0} className="px-5 py-2 bg-navy text-white rounded-lg font-medium hover:bg-navy-light transition-colors disabled:opacity-50">
              {busy ? "Saving..." : editing ? "Save Changes" : "Add Category"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
