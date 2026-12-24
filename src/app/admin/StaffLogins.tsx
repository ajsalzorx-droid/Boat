"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChefHat, ConciergeBell, Edit, Eye, EyeOff, Plus, Scale, Trash2, X } from "lucide-react";
import { editStaffAccount, listStaffAccounts, removeStaffAccount, saveStaffAccount, type StaffAccount, type StaffRole } from "./actions";
import { actionFailed, confirmDialog, saved } from "./client-helpers";
import { toast } from "./Toaster";
import { dubaiDateTime } from "@/lib/deliveries";

// Admin -> Kitchen Logins, Reception Logins and Weight Taker Logins (one page each, role): the
// usernames and passwords the kitchen tablet signs in with at /kitchen/login, the reception desk
// at /reception/login, and the weight takers at /weight-taker/login. A kitchen login opens only the
// kitchen screen; a reception login only the reception desk (table orders, table bookings,
// deliveries and their messages); a weight taker only the fresh catch orders to weigh. None ever
// opens the admin dashboard.

const INPUT = "w-full border border-gray-200 rounded-lg px-4 py-2 focus:ring-2 focus:ring-ocean outline-none";

const ROLES: { role: StaffRole; label: string; sees: string; home: string; icon: typeof ChefHat; tone: string }[] = [
  { role: "kitchen", label: "Kitchen", sees: "the kitchen screen only", home: "/kitchen", icon: ChefHat, tone: "bg-orange-100 text-orange-700" },
  { role: "reception", label: "Reception", sees: "table orders, table bookings and deliveries, and sends their WhatsApp messages", home: "/reception", icon: ConciergeBell, tone: "bg-sky-100 text-sky-700" },
  {
    role: "weight_taker",
    label: "Weight Taker",
    sees: "only the fresh catch orders: weighs each fish, then confirms (the order goes to the kitchen and the customer gets a WhatsApp message)",
    home: "/weight-taker",
    icon: Scale,
    tone: "bg-emerald-100 text-emerald-700",
  },
];

// existing: the username being edited (null = a new login)
type Form = { role: StaffRole; email: string; password: string; existing: string | null };

export default function StaffLogins({ only }: { only: StaffRole }) {
  const shown = ROLES.find((r) => r.role === only)!;
  const [accounts, setAccounts] = useState<StaffAccount[] | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await listStaffAccounts();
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
    const res = form.existing ? await saved(editStaffAccount(form.existing, form.email, form.password)) : await saveStaffAccount(form.role, form.email, form.password);
    setSaving(false);
    if (actionFailed(res)) return;
    const label = ROLES.find((r) => r.role === form.role)!.label;
    const username = form.email.trim().toLowerCase();
    toast(form.existing ? (username === form.existing && !form.password ? "Nothing changed" : `Login "${username}" saved. It must sign in again.`) : `${label} login "${username}" added`);
    setForm(null);
    setShow(false);
    load();
  };

  const remove = async (a: StaffAccount) => {
    const ok = await confirmDialog({
      title: "Remove this login?",
      text: `${a.email} will be signed out and can no longer sign in.`,
      confirmText: "Yes, remove",
      danger: true,
    });
    if (!ok) return;
    setAccounts((list) => list?.filter((x) => x.email !== a.email) ?? list); // gone at once; back if refused
    if (actionFailed(await saved(removeStaffAccount(a.email)))) return load();
    toast("Login removed");
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-playfair font-bold text-navy mb-1 md:mb-2 leading-tight md:leading-normal">{shown.label} Logins</h1>
        <p className="text-sm md:text-base text-gray-500">The usernames and passwords the {shown.label.toLowerCase()} signs in with. Create, change the password, or remove.</p>
      </div>

      <div className="bg-blue-50 border border-blue-100 p-4 rounded-xl text-sm text-blue-800">
        The {shown.label.toLowerCase()} signs in at <b>{shown.home}/login</b> with the username and password made here, and sees {shown.sees}. It can never open the admin dashboard.
      </div>

      {[shown].map(({ role, label, sees, home, icon: Icon, tone }) => {
        const list = accounts?.filter((a) => a.role === role) ?? null;
        return (
          <section key={role} className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 md:p-5 border-b border-gray-100">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${tone}`}>
                <Icon size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="font-bold text-navy">{label} Logins</h2>
                <p className="text-xs text-gray-500">Sees {sees}.</p>
              </div>
              <div className="flex gap-2 shrink-0">
                <Link href={home} className="flex items-center gap-2 border border-gray-200 bg-white px-3 py-2 rounded-lg text-sm font-bold text-navy hover:bg-gray-50">
                  Open {label}
                </Link>
                <button
                  onClick={() => setForm({ role, email: "", password: "", existing: null })}
                  className="bg-ocean text-navy px-3 py-2 rounded-lg text-sm font-bold flex items-center gap-1.5 whitespace-nowrap hover:bg-ocean-light transition-colors"
                >
                  <Plus size={16} /> Add {label} Login
                </button>
              </div>
            </div>
            {list === null ? (
              <p className="p-6 text-center text-gray-400">Loading...</p>
            ) : list.length === 0 ? (
              <p className="p-6 text-center text-gray-400">No {label.toLowerCase()} login yet.</p>
            ) : (
              <ul className="divide-y divide-gray-50">
                {list.map((a) => (
                  <li key={a.email} className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3 md:px-5">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-navy break-all">{a.email}</p>
                      <p className="text-xs text-gray-400">{a.last_login_at ? `Last signed in ${dubaiDateTime(a.last_login_at)}` : "Not signed in yet"}</p>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => setForm({ role, email: a.email, password: "", existing: a.email })} className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50">
                        <Edit size={14} /> Edit
                      </button>
                      <button onClick={() => remove(a)} aria-label={`Remove ${a.email}`} className="p-2 text-red-500 hover:bg-red-50 rounded-lg">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}

      {form && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <form onSubmit={save} role="dialog" aria-modal="true" aria-label={form.existing ? "Edit login" : "Add login"} className="bg-white rounded-xl shadow-xl w-full max-w-md">
            <div className="flex justify-between items-center p-5 border-b border-gray-100">
              <h2 className="text-xl font-bold text-navy">
                {form.existing ? `Edit ${ROLES.find((r) => r.role === form.role)!.label} Login` : `Add ${ROLES.find((r) => r.role === form.role)!.label} Login`}
              </h2>
              <button type="button" onClick={() => setForm(null)} aria-label="Close" className="text-gray-400 hover:text-gray-600">
                <X size={22} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <label className="block text-sm font-medium text-gray-700">
                Username
                <input
                  type="text"
                  required
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={200}
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value.replace(/\s/g, "") })} // a space (typed, or pasted with it) goes by itself
                  placeholder="Enter your username"
                  className={`${INPUT} mt-1`}
                />
                <span className="mt-1 block text-xs text-gray-400">3 to 40 letters or numbers. Dots, underscores and hyphens are allowed, but no spaces. An email address also works.</span>
              </label>
              <label className="block text-sm font-medium text-gray-700">
                Password
                <span className="relative mt-1 block">
                  <input
                    type={show ? "text" : "password"}
                    required={!form.existing}
                    minLength={8}
                    maxLength={200}
                    autoComplete="new-password"
                    placeholder={form.existing ? "Leave empty to keep the current password" : "Enter your password"}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    onBlur={() => setForm((f) => f && { ...f, password: f.password.trim() })} // spaces before and after go; the server does the same
                    className={`${INPUT} pr-10`}
                  />
                  <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600">
                    {show ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </span>
                <span className="mt-1 block text-xs text-gray-400">{form.existing ? "Leave empty to keep it, or at least 8 characters. After a change, it is signed out and signs in again." : "At least 8 characters."}</span>
              </label>
            </div>
            <div className="flex justify-end gap-3 p-5 border-t border-gray-100">
              <button type="button" onClick={() => setForm(null)} className="px-5 py-2 text-gray-600 hover:bg-gray-100 rounded-lg font-medium">Cancel</button>
              <button type="submit" disabled={saving} className="px-5 py-2 bg-navy text-white rounded-lg font-medium hover:bg-navy-light disabled:opacity-50">
                {saving ? "Saving..." : form.existing ? "Save changes" : "Add login"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
