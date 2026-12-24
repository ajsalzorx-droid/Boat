"use client";

import { useState } from "react";
import { login } from "./actions";
import { useRouter } from "next/navigation";
import { Lock, User, ArrowRight } from "lucide-react";
import { cdn } from "@/lib/cdn";
import type { Role } from "@/lib/session";

// The staff sign-in form, on four pages: /admin/login (every account), /kitchen/login (kitchen
// logins only), /reception/login (reception logins only) and /weight-taker/login (weight taker
// logins only). only: the one role that page accepts.
export default function LoginForm({ portal, only }: { portal: string; only?: "kitchen" | "reception" | "weight_taker" }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const res = await login(email, password, only);

    if (!res.ok) {
      setError(res.error);
      setLoading(false);
    } else {
      // Only follow same-site paths so ?next= can't redirect off the site
      const next = new URLSearchParams(window.location.search).get("next");
      // Follow ?next= only inside this account's own area (admin: /admin, /kitchen, /reception,
      // /weight-taker; SEO: /seo; kitchen: /kitchen; reception: /reception; weight taker: /weight-taker)
      const areas: Record<Role, RegExp> = {
        seo: /^\/seo(\/|$)/,
        kitchen: /^\/kitchen(\/|$)/,
        reception: /^\/reception(\/|$)/,
        weight_taker: /^\/weight-taker(\/|$)/,
        admin: /^\/(admin|kitchen|reception|weight-taker)(\/|$)/,
      };
      const target = next && /^\/(?![/\\])/.test(next) && !/\/login(\/|$)/.test(next) && areas[res.role].test(next) ? next : res.home;
      router.push(target);
    }
  };

  const who = only === "kitchen" ? "kitchen" : only === "reception" ? "reception" : only === "weight_taker" ? "weight taker" : null;
  // The admin sign-in (/admin/login) is never filled in from the browser's saved usernames and
  // passwords, or by password manager extensions: the username and password are typed each time.
  // The kitchen, reception and weight taker pages keep the browser's fill-in.
  const noFill = !only;

  return (
    <div className="min-h-screen bg-navy text-white flex flex-col items-center justify-center p-4">
      <div className="absolute inset-0 z-0">
        {/* eslint-disable-next-line @next/next/no-img-element -- a decorative background, as before */}
        <img src={cdn("/images/custom/hero_waterfront_dubai_1777327086914.webp")} className="w-full h-full object-cover opacity-20" alt="" />
        <div className="absolute inset-0 bg-gradient-to-t from-navy via-navy/80 to-navy/40"></div>
      </div>

      <div className="relative z-10 w-full max-w-md">
        <div className="text-center mb-10">
          <h1 className="font-playfair text-4xl font-bold mb-2">Boat Seafood</h1>
          <p className="text-ocean text-[10px] tracking-[4px] uppercase font-bold">{portal}</p>
        </div>

        <form onSubmit={handleLogin} autoComplete={noFill ? "off" : undefined} className="bg-white/10 backdrop-blur-xl border border-white/20 rounded-2xl p-8 shadow-2xl">
          <h2 className="text-xl font-semibold mb-1">Sign In</h2>
          <p className="text-sm text-white/50 mb-6">
            {who ? `Use the ${who} username and password from the admin.` : "Use your email or username."}
          </p>

          {error && <div className="bg-red-500/20 border border-red-500/50 text-red-200 p-3 rounded-lg text-sm mb-6">{error}</div>}

          <div className="space-y-4 mb-8">
            <div>
              <label htmlFor="login-user" className="block text-[10px] tracking-[2px] uppercase text-white/60 mb-2">
                {who ? "Username" : "Email or Username"}
              </label>
              <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-3.5 transition-all focus-within:border-ocean focus-within:ring-1 focus-within:ring-ocean">
                <User size={18} className="shrink-0 text-white/40" aria-hidden />
                <input
                  id="login-user"
                  type="text"
                  autoCapitalize="none"
                  spellCheck={false}
                  autoComplete={noFill ? "off" : "username"}
                  data-1p-ignore={noFill || undefined}
                  data-lpignore={noFill ? "true" : undefined}
                  data-bwignore={noFill || undefined}
                  value={email}
                  onChange={(e) => setEmail(e.target.value.replace(/\s/g, ""))} // a space (typed, or pasted with it) goes by itself
                  className="w-full min-w-0 bg-transparent py-3 text-white placeholder:text-white/35 focus:outline-none"
                  placeholder={who ? "Enter your username" : "Enter your email or username"}
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-pass" className="block text-[10px] tracking-[2px] uppercase text-white/60 mb-2">Password</label>
              <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-3.5 transition-all focus-within:border-ocean focus-within:ring-1 focus-within:ring-ocean">
                <Lock size={18} className="shrink-0 text-white/40" aria-hidden />
                <input
                  id="login-pass"
                  type="password"
                  // "new-password": browsers don't fill a saved password in here (they would ignore "off")
                  autoComplete={noFill ? "new-password" : "current-password"}
                  data-1p-ignore={noFill || undefined}
                  data-lpignore={noFill ? "true" : undefined}
                  data-bwignore={noFill || undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-w-0 bg-transparent py-3 text-white placeholder:text-white/35 focus:outline-none"
                  placeholder="Enter your password"
                  required
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-ocean hover:bg-white text-navy font-bold py-3.5 rounded-lg flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            {loading ? "Signing in..." : "Sign In"}
            {!loading && <ArrowRight size={18} />}
          </button>
        </form>
      </div>
    </div>
  );
}
