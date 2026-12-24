"use client";

import { useCallback, useEffect, useState } from "react";
import { deleteFish, listFish, saveFish, type FishRow } from "../actions";
import { actionFailed, confirmDialog, saved, uploadAdminImage } from "../client-helpers";
import { toast } from "../Toaster";
import { AlertCircle, Edit, Fish, Trash2, Upload, X } from "lucide-react";
import { SkeletonRows } from "../Skeleton";
import AddButton from "../AddButton";
import Pagination from "../Pagination";
import { usePaged } from "../use-admin-list";

const EMPTY = { name: "", cleaning_charge: "", processing_charge: "", processing_min: "", image_url: "" };
const PAGE_SIZE = 8;

// Admin -> Fish: the fish customers choose from on the fresh catch order form (/fresh-catch).
// Name, photo, a cleaning charge (added when the customer chooses "Unclean") and its own processing charge per
// kg (instead of the cooking style's); add, edit, delete.
export default function AdminFishPage() {
  const [items, setItems] = useState<FishRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const p = usePaged(items, PAGE_SIZE); // newest added first, 8 a page

  const load = useCallback(async () => {
    const res = await saved(listFish());
    if (!actionFailed(res) && res.ok) setItems(res.data ?? []);
    setLoading(false);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading the list once on open
    load();
  }, [load]);

  const open = (item: FishRow | null) => {
    setEditingId(item?.id ?? null);
    setForm(item ? { name: item.name, cleaning_charge: item.cleaning_charge == null ? "" : String(item.cleaning_charge), processing_charge: item.processing_charge == null ? "" : String(item.processing_charge), processing_min: item.processing_min == null ? "" : String(item.processing_min), image_url: item.image_url || "" } : EMPTY);
    setIsModalOpen(true);
  };

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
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
    const payload = {
      name: form.name.trim(),
      cleaning_charge: form.cleaning_charge.trim() === "" ? null : parseFloat(form.cleaning_charge),
      processing_charge: form.processing_charge.trim() === "" ? null : parseFloat(form.processing_charge),
      processing_min: form.processing_min.trim() === "" ? null : parseFloat(form.processing_min),
      image_url: form.image_url,
    };
    setSaving(true);
    const res = await saved(saveFish(editingId, payload));
    setSaving(false);
    if (actionFailed(res)) return;
    toast(editingId ? `"${payload.name}" updated` : `"${payload.name}" added`);
    if (!editingId) p.goToPage(0); // a new fish is first on page 1
    setIsModalOpen(false);
    load();
  };

  const remove = async (item: FishRow) => {
    const ok = await confirmDialog({
      title: "Delete this fish?",
      text: `"${item.name}" will be removed from the order form. This can't be undone.`,
      confirmText: "Yes, delete",
      danger: true,
    });
    if (!ok) return;
    setItems((rows) => rows.filter((r) => r.id !== item.id)); // gone at once; back if refused
    if (actionFailed(await saved(deleteFish(item.id)))) return load();
    toast("Fish deleted");
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-6">
      <div className="shrink-0 flex flex-col items-end md:flex-row md:justify-between md:items-center gap-3">
        <div className="min-w-0 w-full md:w-auto">
          <h1 className="text-2xl md:text-3xl font-playfair font-bold text-navy mb-1 md:mb-2 leading-tight md:leading-normal">Fish</h1>
          <p className="text-sm md:text-base text-gray-500">The fish customers can choose on the fresh catch order form.</p>
        </div>
        <AddButton onClick={() => open(null)}>Add Fish</AddButton>
      </div>

      <div className="shrink-0 bg-blue-50 border border-blue-100 p-4 rounded-xl flex items-start gap-3 text-blue-800">
        <AlertCircle size={20} className="shrink-0 mt-0.5" />
        <p className="text-sm">These fish appear in the &ldquo;Choose your fish&rdquo; list on the fresh catch order form (/fresh-catch).</p>
      </div>

      <div data-lenis-prevent className="flex-1 min-h-[240px] overflow-auto overscroll-contain bg-white rounded-xl shadow-sm border border-gray-100 admin-scroll">
        <table className="w-full max-md:min-w-[720px] text-left border-collapse">
          <thead className="sticky top-0 z-[1] bg-gray-50 shadow-[0_1px_0_#f3f4f6]">
            <tr className="bg-gray-50 border-b border-gray-100 text-sm font-semibold text-gray-500">
              <th className="p-4 w-16">Image</th>
              <th className="p-4">Fish Name</th>
              <th className="p-4">Cleaning</th>
              <th className="p-4">Processing</th>
              <th className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <SkeletonRows cols={5} withImage label="Loading fish" />
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-gray-400">No fish yet. Add one!</td>
              </tr>
            ) : (
              p.rows.map((item) => (
                <tr key={item.id} onClick={() => open(item)} className="border-b border-gray-50 cursor-pointer hover:bg-ocean/5 transition-colors">
                  <td className="p-4">
                    {item.image_url ? (
                      <img src={item.image_url} alt={item.name} className="w-10 h-10 object-cover rounded shadow-sm" />
                    ) : (
                      <div className="w-10 h-10 bg-gray-100 rounded flex items-center justify-center text-gray-400"><Fish size={16} /></div>
                    )}
                  </td>
                  <td className="p-4 font-medium text-navy">{item.name}</td>
                  <td className="p-4 text-navy whitespace-nowrap">{item.cleaning_charge ? `AED ${item.cleaning_charge}` : <span className="text-gray-400">None</span>}</td>
                  <td className="p-4 text-navy whitespace-nowrap">
                    {item.processing_charge == null ? <span className="text-gray-400">Cooking style&rsquo;s</span> : item.processing_charge === 0 ? <span className="text-gray-400">None</span> : <>AED {item.processing_charge} <span className="text-gray-500">/ kg{item.processing_min ? ` (min ${item.processing_min})` : ""}</span></>}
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
        <Pagination page={p.page} pageSize={p.size} total={p.total} onPage={p.goToPage} disabled={loading} noun="fish" label="Fish pages" />
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto admin-scroll">
            <div className="flex justify-between items-center p-6 border-b border-gray-100 sticky top-0 bg-white z-10">
              <h2 className="text-xl font-bold text-navy">{editingId ? "Edit Fish" : "Add Fish"}</h2>
              <button onClick={() => setIsModalOpen(false)} aria-label="Close" className="text-gray-400 hover:text-gray-600">
                <X size={24} />
              </button>
            </div>

            <form onSubmit={save} className="p-6 space-y-4">
              <div>
                <label htmlFor="fish-name" className="block text-sm font-medium text-gray-700 mb-1">Fish Name *</label>
                <input id="fish-name" required maxLength={120} type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Hammour" className="w-full border border-gray-200 rounded-lg px-4 py-2 focus:ring-2 focus:ring-ocean outline-none" />
              </div>
              <div>
                <label htmlFor="fish-cleaning" className="block text-sm font-medium text-gray-700 mb-1">Cleaning Charge (AED)</label>
                <input id="fish-cleaning" type="number" min="0" max="10000" step="0.01" value={form.cleaning_charge} onChange={(e) => setForm({ ...form, cleaning_charge: e.target.value })} placeholder="e.g. 10" aria-describedby="fish-cleaning-help" className="w-full border border-gray-200 rounded-lg px-4 py-2 focus:ring-2 focus:ring-ocean outline-none" />
                <p id="fish-cleaning-help" className="mt-1 text-xs text-gray-500">Added once for this fish when the customer chooses &ldquo;Unclean&rdquo;. Leave empty for no charge.</p>
              </div>
              <div>
                <label htmlFor="fish-processing" className="block text-sm font-medium text-gray-700 mb-1">Processing Charge per kg (AED)</label>
                <div className="relative">
                  <input id="fish-processing" type="number" min="0" max="10000" step="0.01" value={form.processing_charge} onChange={(e) => setForm({ ...form, processing_charge: e.target.value })} placeholder="Same as the cooking style" aria-describedby="fish-processing-help" className="w-full border border-gray-200 rounded-lg pl-4 pr-16 py-2 focus:ring-2 focus:ring-ocean outline-none" />
                  <span aria-hidden className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-gray-400">/ kg</span>
                </div>
                <p id="fish-processing-help" className="mt-1 text-xs text-gray-500">Used for this fish instead of the cooking style&rsquo;s processing charge. Leave empty to use the cooking style&rsquo;s; type 0 for no charge.</p>
              </div>
              {Number(form.processing_charge) > 0 && (
                <div>
                  <label htmlFor="fish-min" className="block text-sm font-medium text-gray-700 mb-1">Minimum Processing Charge (AED)</label>
                  <input id="fish-min" type="number" min="0" max="10000" step="0.01" value={form.processing_min} onChange={(e) => setForm({ ...form, processing_min: e.target.value })} placeholder="e.g. 10" aria-describedby="fish-min-help" className="w-full border border-gray-200 rounded-lg px-4 py-2 focus:ring-2 focus:ring-ocean outline-none" />
                  <p id="fish-min-help" className="mt-1 text-xs text-gray-500">A small fish is never charged less than this. Leave empty for no minimum.</p>
                </div>
              )}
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

              <div className="flex justify-end gap-3 pt-6 border-t border-gray-100 mt-6">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-5 py-2 text-gray-600 hover:bg-gray-100 rounded-lg font-medium transition-colors">Cancel</button>
                <button type="submit" disabled={saving || uploading} className="px-5 py-2 bg-navy text-white rounded-lg font-medium hover:bg-navy-light transition-colors disabled:opacity-60">
                  {saving ? "Saving..." : editingId ? "Save Changes" : "Add Fish"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
