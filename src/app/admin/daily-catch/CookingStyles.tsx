"use client";

import { useState } from "react";
import { deleteCookingStyle, saveCookingStyle, type CookingStyleRow } from "../actions";
import { actionFailed, confirmDialog, saved, uploadAdminImage } from "../client-helpers";
import { toast } from "../Toaster";
import { AlertCircle, ChefHat, Edit, Trash2, Upload, X } from "lucide-react";
import { CATCH_STYLES, processingFor, STYLE_INGREDIENTS_MAX, styleChargesText, type CatchStyle } from "@/lib/fresh-catch";
import { SkeletonRows } from "../Skeleton";
import AddButton from "../AddButton";
import SearchBox from "../SearchBox";
import { useAbortableFetch, useDebouncedSearch, usePaged } from "../use-admin-list";
import Pagination from "../Pagination";

const CUISINES = [...CATCH_STYLES].reverse(); // Indian, then Arabic
const EMPTY = { name: "", description: "", image_url: "", charge: "", charge_min: "", style_charges: { Indian: "", Arabic: "" } as Record<CatchStyle, string>, cuisine: "", ingredients: "" };
// A charge box: empty = none (null)
const typedCharge = (v: string) => (v.trim() === "" ? null : Number(v));
const chargeText = (v: number | null | undefined) => (v == null ? "" : String(v));
const PAGE_SIZE = 8;

// Admin -> Cooking Styles (src/app/admin/daily-catch/page.tsx): the ways the chefs can cook a fish (Grilled, Tawa...), shown on the
// Your Fish page with their photo and processing charge (per kg of fish). Add, edit, delete.
// The search runs on the server (GET /api/admin/cooking-styles?q=): debounced while typing, a newer
// search aborts the one still on its way, and one that hangs is aborted after 15 s (../use-admin-list.ts).
export default function CookingStylesSection() {
  const s = useDebouncedSearch();
  const f = useAbortableFetch<CookingStyleRow[]>(`/api/admin/cooking-styles?${new URLSearchParams({ q: s.query })}`);
  const items = f.data ?? [];
  const loading = f.loading;
  const searching = !!s.query;
  const load = f.reload;
  const p = usePaged(items, PAGE_SIZE, s.query); // newest added first, 8 a page
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const open = (item: CookingStyleRow | null) => {
    setEditingId(item?.id ?? null);
    setForm(item ? { name: item.name, description: item.description || "", image_url: item.image_url || "", charge: chargeText(item.charge), charge_min: chargeText(item.charge_min), style_charges: { Indian: chargeText(item.style_charges?.Indian), Arabic: chargeText(item.style_charges?.Arabic) }, cuisine: item.cuisine || "", ingredients: item.ingredients || "" } : EMPTY);
    setIsModalOpen(true);
  };

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      // An admin folder: "content" is signed only for SEO Studio logins, so an admin got "please log in"
      const url = await uploadAdminImage("daily-catch", file);
      if (url) setForm((f) => ({ ...f, image_url: url }));
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not upload the image.", "error");
    } finally {
      setUploading(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { name: form.name.trim(), description: form.description.trim(), image_url: form.image_url, charge: typedCharge(form.charge), charge_min: typedCharge(form.charge_min), style_charges: { Indian: typedCharge(form.style_charges.Indian), Arabic: typedCharge(form.style_charges.Arabic) }, cuisine: form.cuisine, ingredients: form.ingredients.trim() };
    setSaving(true);
    const res = await saved(saveCookingStyle(editingId, payload));
    setSaving(false);
    if (actionFailed(res)) return;
    toast(editingId ? `"${payload.name}" updated` : `"${payload.name}" added`);
    if (!editingId) p.goToPage(0); // a new style is first on page 1
    setIsModalOpen(false);
    load();
  };

  const remove = async (item: CookingStyleRow) => {
    const ok = await confirmDialog({
      title: "Delete this cooking style?",
      text: `"${item.name}" will be removed from the Your Fish page. This can't be undone.`,
      confirmText: "Yes, delete",
      danger: true,
    });
    if (!ok) return;
    f.mutate((rows) => rows.filter((r) => r.id !== item.id)); // gone at once; back if refused
    if (actionFailed(await saved(deleteCookingStyle(item.id)))) return load();
    toast("Cooking style deleted");
    load();
  };

  return (
    <section aria-labelledby="cooking-styles-heading" className="flex-1 min-h-0 flex flex-col gap-4">
      <div className="shrink-0 flex flex-col items-end md:flex-row md:justify-between md:items-center gap-3">
        <div className="min-w-0 w-full md:w-auto">
          <h2 id="cooking-styles-heading" className="text-xl md:text-2xl font-playfair font-bold text-navy mb-1 leading-tight">Fresh Catch</h2>
          <p className="text-sm md:text-base text-gray-500">The cooking styles for a fresh catch: Grilled, Tawa, Fried and more.</p>
        </div>
        <AddButton onClick={() => open(null)}>Add Cooking Style</AddButton>
      </div>

      <div className="shrink-0 bg-blue-50 border border-blue-100 p-4 rounded-xl flex items-start gap-3 text-blue-800">
        <AlertCircle size={20} className="shrink-0 mt-0.5" />
        <p className="text-sm">These appear in &ldquo;Prepared Just The Way You Love It&rdquo; on the Your Fish page, oldest added first (this list shows the newest first). The processing charge is per kg of fish and shows on the card; leave it empty to hide it. A separate charge for Indian or Arabic is added on top when the customer picks that style.</p>
      </div>

      <div className="shrink-0 flex flex-col md:flex-row md:items-center gap-2 md:gap-4">
        <SearchBox
          value={s.search}
          onChange={s.setSearch}
          onEnter={s.searchNow}
          onClear={s.clearSearch}
          busy={s.typing || (f.pending && !f.loading)}
          placeholder="Search cooking styles"
          label="Search cooking styles"
        />
        {searching && !f.pending && (
          <p role="status" className="text-sm text-gray-500">
            {items.length} {items.length === 1 ? "style" : "styles"} found
          </p>
        )}
      </div>

      {/* Dimmed while new results are on their way; the old rows stay until then */}
      <div
        data-lenis-prevent
        aria-busy={f.pending}
        className={`flex-1 min-h-[240px] overflow-auto overscroll-contain bg-white rounded-xl shadow-sm border border-gray-100 admin-scroll transition-opacity duration-150 ${f.pending && !f.loading ? "opacity-60" : ""}`}
      >
        <table className="w-full max-md:min-w-[520px] text-left border-collapse">
          <thead className="sticky top-0 z-[1] bg-gray-50 shadow-[0_1px_0_#f3f4f6]">
            <tr className="bg-gray-50 border-b border-gray-100 text-sm font-semibold text-gray-500">
              <th className="p-4 w-16">Image</th>
              <th className="p-4">Name</th>
              <th className="p-4">Processing Charge / kg</th>
              <th className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <SkeletonRows cols={4} withImage label="Loading cooking styles" />
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-8 text-center text-gray-400">{searching ? `No cooking styles match "${s.query}".` : "No cooking styles yet. Add one!"}</td>
              </tr>
            ) : (
              p.rows.map((item) => (
                <tr key={item.id} onClick={() => open(item)} className="border-b border-gray-50 cursor-pointer hover:bg-ocean/5 transition-colors">
                  <td className="p-4">
                    {item.image_url ? (
                      <img src={item.image_url} alt={item.name} className="w-10 h-10 object-cover rounded shadow-sm" />
                    ) : (
                      <div className="w-10 h-10 bg-gray-100 rounded flex items-center justify-center text-gray-400"><ChefHat size={16} /></div>
                    )}
                  </td>
                  <td className="p-4 font-medium text-navy">
                    {item.name}
                    {item.cuisine && <span className="ml-2 rounded-full bg-ocean/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-navy">{item.cuisine}</span>}
                    {item.ingredients && <span className="block text-xs font-normal text-gray-400">{item.ingredients}</span>}
                  </td>
                  <td className="p-4 text-navy font-bold">
                    {item.charge == null ? <span className="font-normal text-gray-400">—</span> : <>AED {item.charge} <span className="font-normal text-gray-500">/ kg{item.charge_min ? ` (min ${item.charge_min})` : ""}</span></>}
                    {styleChargesText(item.style_charges) && <span className="block text-xs font-normal text-gray-500">{styleChargesText(item.style_charges)}</span>}
                  </td>
                  <td className="p-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    <button onClick={() => open(item)} aria-label={`Edit ${item.name}`} className="p-2 text-blue-500 hover:bg-blue-50 rounded-lg transition-colors mr-2">
                      <Edit size={16} />
                    </button>
                    <button onClick={() => remove(item)} aria-label={`Delete ${item.name}`} className="p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="shrink-0">
        <Pagination page={p.page} pageSize={p.size} total={p.total} onPage={p.goToPage} disabled={loading} noun={p.total === 1 ? "style" : "styles"} label="Cooking styles pages" />
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto admin-scroll">
            <div className="flex justify-between items-center p-6 border-b border-gray-100 sticky top-0 bg-white z-10">
              <h2 className="text-xl font-bold text-navy">{editingId ? "Edit Cooking Style" : "Add Cooking Style"}</h2>
              <button onClick={() => setIsModalOpen(false)} aria-label="Close" className="text-gray-400 hover:text-gray-600">
                <X size={24} />
              </button>
            </div>

            <form onSubmit={save} className="p-6 space-y-4">
              <div>
                <label htmlFor="cs-name" className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
                <input id="cs-name" required maxLength={60} type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Grilled, Tawa" className="w-full border border-gray-200 rounded-lg px-4 py-2 focus:ring-2 focus:ring-ocean outline-none" />
              </div>
              <div>
                <label htmlFor="cs-description" className="block text-sm font-medium text-gray-700 mb-1">Description <span className="font-normal text-gray-400">· optional</span></label>
                <textarea id="cs-description" rows={3} maxLength={300} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="e.g. Crispy golden fry with our house spice mix" className="w-full border border-gray-200 rounded-lg px-4 py-2 focus:ring-2 focus:ring-ocean outline-none resize-y" />
              </div>
              <div>
                {/* Indian or Arabic: shown on the Your Fish page, and chosen already on the order form */}
                <label htmlFor="cs-cuisine" className="block text-sm font-medium text-gray-700 mb-1">Cooking Style *</label>
                <select id="cs-cuisine" required value={form.cuisine} onChange={(e) => setForm({ ...form, cuisine: e.target.value })} className="w-full border border-gray-200 rounded-lg px-4 py-2 bg-white focus:ring-2 focus:ring-ocean outline-none">
                  <option value="">Choose</option>
                  {CUISINES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              {/* Both, whichever is chosen above: the customer can change the style on the order form */}
              <fieldset>
                <legend className="block text-sm font-medium text-gray-700 mb-1">Separate Charge (AED) <span className="font-normal text-gray-400">· optional</span></legend>
                <div className="grid grid-cols-2 gap-3">
                  {CUISINES.map((c) => (
                    <div key={c}>
                      <label htmlFor={`cs-charge-${c}`} className="block text-xs text-gray-500 mb-1">{c}</label>
                      <input id={`cs-charge-${c}`} type="number" min="0" max="10000" step="0.01" value={form.style_charges[c]} onChange={(e) => setForm({ ...form, style_charges: { ...form.style_charges, [c]: e.target.value } })} placeholder="No charge" className="w-full border border-gray-200 rounded-lg px-4 py-2 focus:ring-2 focus:ring-ocean outline-none" />
                    </div>
                  ))}
                </div>
                <p className="mt-1 text-xs text-gray-400">Added once to the order (not per kg), on top of the processing charge, for the style the customer picks.</p>
              </fieldset>
              <div>
                <label htmlFor="cs-ingredients" className="block text-sm font-medium text-gray-700 mb-1">Ingredients <span className="font-normal text-gray-400">· optional, a short note</span></label>
                <input id="cs-ingredients" maxLength={STYLE_INGREDIENTS_MAX} type="text" value={form.ingredients} onChange={(e) => setForm({ ...form, ingredients: e.target.value })} placeholder="e.g. Garlic, lemon, chilli, coriander" className="w-full border border-gray-200 rounded-lg px-4 py-2 focus:ring-2 focus:ring-ocean outline-none" />
              </div>
              <div>
                <span className="block text-sm font-medium text-gray-700 mb-1">Image</span>
                <div className="flex items-center gap-4">
                  {form.image_url && <img src={form.image_url} alt="Preview" className="w-16 h-16 object-cover rounded-lg border border-gray-200" />}
                  <label className="flex-1 cursor-pointer border-2 border-dashed border-gray-300 rounded-lg p-4 text-center hover:bg-gray-50 transition-colors">
                    <input type="file" accept="image/*" onChange={upload} disabled={uploading} className="hidden" />
                    {uploading ? (
                      <span className="text-sm text-ocean flex items-center justify-center gap-2">
                        <span className="w-4 h-4 border-2 border-ocean border-t-transparent rounded-full animate-spin" /> Uploading...
                      </span>
                    ) : (
                      <span className="text-sm text-gray-500 flex items-center justify-center gap-2">
                        <Upload size={16} /> {form.image_url ? "Change Image" : "Upload Image"}
                      </span>
                    )}
                  </label>
                </div>
              </div>
              <div>
                <label htmlFor="cs-charge" className="block text-sm font-medium text-gray-700 mb-1">Processing Charge per kg (AED) <span className="font-normal text-gray-400">· leave empty to hide</span></label>
                <div className="relative">
                  <input id="cs-charge" type="number" min="0" step="0.01" value={form.charge} onChange={(e) => setForm({ ...form, charge: e.target.value })} placeholder="e.g. 25" aria-describedby="cs-charge-help" className="w-full border border-gray-200 rounded-lg pl-4 pr-16 py-2 focus:ring-2 focus:ring-ocean outline-none" />
                  <span aria-hidden className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-gray-400">/ kg</span>
                </div>
                <p id="cs-charge-help" className="mt-1 text-xs text-gray-400">
                  {Number(form.charge) > 0 ? `1 kg = AED ${processingFor(Number(form.charge), 1)}, 2 kg = AED ${processingFor(Number(form.charge), 2)}.` : "Changes with the weight of the fish: 2 kg costs double."}
                </p>
              </div>
              <div>
                <label htmlFor="cs-min" className="block text-sm font-medium text-gray-700 mb-1">Minimum Processing Charge (AED) <span className="font-normal text-gray-400">· leave empty for none</span></label>
                <input id="cs-min" type="number" min="0" max="10000" step="0.01" value={form.charge_min} onChange={(e) => setForm({ ...form, charge_min: e.target.value })} placeholder="e.g. 10" aria-describedby="cs-min-help" className="w-full border border-gray-200 rounded-lg px-4 py-2 focus:ring-2 focus:ring-ocean outline-none" />
                <p id="cs-min-help" className="mt-1 text-xs text-gray-400">
                  {Number(form.charge) > 0 && Number(form.charge_min) > 0 ? `0.25 kg = AED ${processingFor(Number(form.charge), 0.25, Number(form.charge_min))}.` : "A small fish is never charged less than this. As on the printed price list."}
                </p>
              </div>

              <div className="flex justify-end gap-3 pt-6 border-t border-gray-100 mt-6">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-5 py-2 text-gray-600 hover:bg-gray-100 rounded-lg font-medium transition-colors">Cancel</button>
                <button type="submit" disabled={saving || uploading} className="px-5 py-2 bg-navy text-white rounded-lg font-medium hover:bg-navy-light transition-colors disabled:opacity-60">
                  {saving ? "Saving..." : editingId ? "Save Changes" : "Add Cooking Style"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
