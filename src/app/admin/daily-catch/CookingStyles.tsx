"use client";

import { useCallback, useEffect, useState } from "react";
import { deleteCookingStyle, listCookingStyles, saveCookingStyle, type CookingStyleRow } from "../actions";
import { actionFailed, confirmDialog, saved, uploadAdminImage } from "../client-helpers";
import { toast } from "../Toaster";
import { AlertCircle, ChefHat, Edit, Plus, Trash2, Upload, X } from "lucide-react";
import { SkeletonRows } from "../Skeleton";

const EMPTY = { name: "", description: "", image_url: "", charge: "" };

// Admin -> Cooking Styles: the ways the chefs can cook a fish (Grilled, Tawa...), shown on the
// Your Fish page with their photo and processing charge. Add, edit, delete.
export default function AdminCookingStylesPage() {
  const [items, setItems] = useState<CookingStyleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await saved(listCookingStyles());
    if (!actionFailed(res) && res.ok) setItems(res.data ?? []);
    setLoading(false);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading the list once on open
    load();
  }, [load]);

  const open = (item: CookingStyleRow | null) => {
    setEditingId(item?.id ?? null);
    setForm(item ? { name: item.name, description: item.description || "", image_url: item.image_url || "", charge: item.charge == null ? "" : String(item.charge) } : EMPTY);
    setIsModalOpen(true);
  };

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadAdminImage("content", file);
      if (url) setForm((f) => ({ ...f, image_url: url }));
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not upload the image.", "error");
    } finally {
      setUploading(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { name: form.name.trim(), description: form.description.trim(), image_url: form.image_url, charge: form.charge.trim() === "" ? null : Number(form.charge) };
    setSaving(true);
    const res = await saved(saveCookingStyle(editingId, payload));
    setSaving(false);
    if (actionFailed(res)) return;
    toast(editingId ? `"${payload.name}" updated` : `"${payload.name}" added`);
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
    setItems((rows) => rows.filter((r) => r.id !== item.id)); // gone at once; back if refused
    if (actionFailed(await saved(deleteCookingStyle(item.id)))) return load();
    toast("Cooking style deleted");
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-6">
      <div className="shrink-0 flex flex-col items-end md:flex-row md:justify-between md:items-center gap-3">
        <div className="min-w-0 w-full md:w-auto">
          <h1 className="text-2xl md:text-3xl font-playfair font-bold text-navy mb-1 md:mb-2 leading-tight md:leading-normal">Cooking Styles</h1>
          <p className="text-sm md:text-base text-gray-500">How the chefs can cook a fish: Grilled, Tawa, Fried and more.</p>
        </div>
        <button
          onClick={() => open(null)}
          className="bg-ocean text-navy px-3 py-1.5 text-sm md:px-4 md:py-2 md:text-base rounded-lg font-bold flex items-center gap-1.5 md:gap-2 whitespace-nowrap shrink-0 hover:bg-ocean-light transition-colors"
        >
          <Plus size={18} className="w-4 h-4 md:w-[18px] md:h-[18px]" /> Add Cooking Style
        </button>
      </div>

      <div className="shrink-0 bg-blue-50 border border-blue-100 p-4 rounded-xl flex items-start gap-3 text-blue-800">
        <AlertCircle size={20} className="shrink-0 mt-0.5" />
        <p className="text-sm">These appear in &ldquo;Prepared Just The Way You Love It&rdquo; on the Your Fish page, in this order. The processing charge shows on the card; leave it empty to hide it.</p>
      </div>

      <div data-lenis-prevent className="flex-1 min-h-[240px] overflow-auto overscroll-contain bg-white rounded-xl shadow-sm border border-gray-100 admin-scroll">
        <table className="w-full max-md:min-w-[520px] text-left border-collapse">
          <thead className="sticky top-0 z-[1] bg-gray-50 shadow-[0_1px_0_#f3f4f6]">
            <tr className="bg-gray-50 border-b border-gray-100 text-sm font-semibold text-gray-500">
              <th className="p-4 w-16">Image</th>
              <th className="p-4">Name</th>
              <th className="p-4">Processing Charge</th>
              <th className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <SkeletonRows cols={4} withImage label="Loading cooking styles" />
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-8 text-center text-gray-400">No cooking styles yet. Add one!</td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id} className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
                  <td className="p-4">
                    {item.image_url ? (
                      <img src={item.image_url} alt={item.name} className="w-10 h-10 object-cover rounded shadow-sm" />
                    ) : (
                      <div className="w-10 h-10 bg-gray-100 rounded flex items-center justify-center text-gray-400"><ChefHat size={16} /></div>
                    )}
                  </td>
                  <td className="p-4 font-medium text-navy">{item.name}</td>
                  <td className="p-4 text-navy font-bold">{item.charge == null ? <span className="font-normal text-gray-400">—</span> : `AED ${item.charge}`}</td>
                  <td className="p-4 text-right whitespace-nowrap">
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
                <label htmlFor="cs-charge" className="block text-sm font-medium text-gray-700 mb-1">Processing Charge (AED) <span className="font-normal text-gray-400">· leave empty to hide</span></label>
                <input id="cs-charge" type="number" min="0" step="0.01" value={form.charge} onChange={(e) => setForm({ ...form, charge: e.target.value })} placeholder="e.g. 25" className="w-full border border-gray-200 rounded-lg px-4 py-2 focus:ring-2 focus:ring-ocean outline-none" />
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
    </div>
  );
}
