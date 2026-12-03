"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChefHat, Eye, EyeOff, KeyRound, Plus, Trash2, X } from "lucide-react";
import { listKitchenAccounts, removeKitchenAccount, saveKitchenAccount, type KitchenAccount } from "../actions";
import { actionFailed, confirmDialog, saved } from "../client-helpers";
import { toast } from "../Toaster";
import { dubaiDateTime } from "@/lib/deliveries";

// Admin -> Kitchen Logins: the email and password the kitchen tablet signs in with (at
// /admin/login). A kitchen login opens only the kitchen screen, never the admin dashboard.
// Admin accounts open the kitchen screen directly from the sidebar (Kitchen Screen).

const INPUT = "w-full border border-gray-200 rounded-lg px-4 py-2 focus:ring-2 focus:ring-ocean outline-none";

export default function KitchenLoginsPage() {
  const [accounts, setAccounts] = useState<KitchenAccount[] | null>(null);
  const [form, setForm] = useState<{ email: string; password: string; existing: boolean } | null>(null);
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await listKitchenAccounts();
    if (!actionFailed(res) && res.ok) setAccounts(res.data ?? []);
  }, []);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    const res = await saveKitchenAccount(form.email, form.password);
    setSaving(false);
    if (actionFailed(res)) return;
    toast(form.existing ? `New password saved for ${form.email}. The kitchen must sign in again.` : `Kitchen login ${form.email} added`);
    setForm(null);
    setShow(false);
    load();
  };

  const remove = async (a: KitchenAccount) => {
    const ok = await confirmDialog({
      title: "Remove this kitchen login?",
      text: `${a.email} will be signed out and can no longer open the kitchen screen.`,
      confirmText: "Yes, remove",
      danger: true,
    });
    if (!ok) return;
    setAccounts((list) => list?.filter((x) => x.email !== a.email) ?? list); // gone at once; back if refused
    if (actionFailed(await saved(removeKitchenAccount(a.email)))) return load();
    toast("Kitchen login removed");
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-end md:flex-row md:justify-between md:items-center gap-3">
        <div className="min-w-0 w-full md:w-auto">
          <h1 className="text-2xl md:text-3xl font-playfair font-bold text-navy mb-1 md:mb-2 leading-tight md:leading-normal">Kitchen Logins</h1>
          <p className="text-sm md:text-base text-gray-500">The email and password the kitchen signs in with. A kitchen login sees only the kitchen screen.</p>
        </div>
        <div className="flex gap-2 shrink-0">
          <Link href="/kitchen" className="flex items-center gap-2 border border-gray-200 bg-white px-4 py-2 rounded-lg text-sm font-bold text-navy hover:bg-gray-50">
            <ChefHat size={16} /> Open Kitchen Screen
          </Link>
          <button
            onClick={() => setForm({ email: "", password: "", existing: false })}
            className="bg-ocean text-navy px-4 py-2 rounded-lg font-bold flex items-center gap-2 whitespace-nowrap hover:bg-ocean-light transition-colors"
          >
            <Plus size={18} /> Add Login
          </button>
        </div>
      </div>

      <div className="bg-blue-50 border border-blue-100 p-4 rounded-xl text-sm text-blue-800">
        On the kitchen tablet, open <b>/admin/login</b> and sign in with a kitchen login: it goes straight to the kitchen screen. As admin you open it any time from
        the sidebar (Kitchen → Kitchen Screen), without a kitchen login.
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        {accounts === null ? (
          <p className="p-8 text-center text-gray-400">Loading...</p>
        ) : accounts.length === 0 ? (
          <p className="p-8 text-center text-gray-400">No kitchen login yet. Add one for the kitchen tablet.</p>
        ) : (
          <ul className="divide-y divide-gray-50">
            {accounts.map((a) => (
              <li key={a.email} className="flex flex-col sm:flex-row sm:items-center gap-3 p-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-orange-100 text-orange-700">
                  <ChefHat size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-navy break-all">{a.email}</p>
                  <p className="text-xs text-gray-400">{a.last_login_at ? `Last signed in ${dubaiDateTime(a.last_login_at)}` : "Not signed in yet"}</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setForm({ email: a.email, password: "", existing: true })} className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50">
                    <KeyRound size={14} /> New password
                  </button>
                  <button onClick={() => remove(a)} aria-label={`Remove ${a.email}`} className="p-2 text-red-500 hover:bg-red-50 rounded-lg">
                    <Trash2 size={16} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {form && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <form onSubmit={save} role="dialog" aria-modal="true" aria-label={form.existing ? "New password" : "Add kitchen login"} className="bg-white rounded-xl shadow-xl w-full max-w-md">
            <div className="flex justify-between items-center p-5 border-b border-gray-100">
              <h2 className="text-xl font-bold text-navy">{form.existing ? "New password" : "Add kitchen login"}</h2>
              <button type="button" onClick={() => setForm(null)} aria-label="Close" className="text-gray-400 hover:text-gray-600">
                <X size={22} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <label className="block text-sm font-medium text-gray-700">
                Email
                <input
                  type="email"
                  required
                  autoComplete="off"
                  readOnly={form.existing}
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="kitchen@boatseafood.com"
                  className={`${INPUT} mt-1 ${form.existing ? "bg-gray-50 text-gray-500" : ""}`}
                />
              </label>
              <label className="block text-sm font-medium text-gray-700">
                Password
                <span className="relative mt-1 block">
                  <input
                    type={show ? "text" : "password"}
                    required
                    minLength={8}
                    maxLength={200}
                    autoComplete="new-password"
                    autoFocus={form.existing}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className={`${INPUT} pr-10`}
                  />
                  <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600">
                    {show ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </span>
                <span className="mt-1 block text-xs text-gray-400">At least 8 characters.{form.existing && " The kitchen is signed out and signs in with the new one."}</span>
              </label>
            </div>
            <div className="flex justify-end gap-3 p-5 border-t border-gray-100">
              <button type="button" onClick={() => setForm(null)} className="px-5 py-2 text-gray-600 hover:bg-gray-100 rounded-lg font-medium">Cancel</button>
              <button type="submit" disabled={saving} className="px-5 py-2 bg-navy text-white rounded-lg font-medium hover:bg-navy-light disabled:opacity-50">
                {saving ? "Saving..." : form.existing ? "Save password" : "Add login"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
