"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Gift, History, Loader2, ReceiptText, Trash2 } from "lucide-react";
import { redeemStatus, requestRedeem, rewardState, type RewardView } from "@/components/catbo-race/claims";
import { CODE_LENGTH, formatPercent, HISTORY_KEY, REDEEM_KEY, REWARD_KEY, type ClaimedReward, type StoredReward } from "@/lib/game-claims";
import { formatPrice } from "@/lib/offers";
import { dubaiDateTime } from "@/lib/deliveries";

// Play & Win: the discount this phone won in Catbo Racing (remembered by the game), and "Claim":
// the customer types their game code and bill number. Staff see it in Admin (a notification, and
// the bill number filled in on Game Claims), type the bill amount and apply it. This card then
// shows the bill after the discount (checked every few seconds), and WhatsApp says the same.
// Every reward claimed on this phone goes into "Your claimed rewards" (HISTORY_KEY), newest first,
// each with its own Delete (only this phone forgets it: Admin keeps the claim).

const POLL_MS = 6_000;
type Pending = { code: string; billNo: string };

const read = <T,>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") as T | null;
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {}
};

// "Delete", asked once more on the spot (no pop-up): only this phone forgets it
function DeleteButton({ onDelete, warning }: { onDelete: () => void; warning: string }) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button type="button" onClick={() => setAsking(true)} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold text-navy/45 transition-colors hover:bg-red-50 hover:text-red-600">
        <Trash2 size={14} aria-hidden /> Delete
      </button>
    );
  return (
    <div role="alertdialog" aria-label="Delete this reward?" className="flex flex-col items-center gap-2 rounded-2xl bg-red-50 px-4 py-3 text-center text-[13px] text-red-800 sm:flex-row sm:text-left">
      <span className="flex-1">{warning}</span>
      <span className="flex shrink-0 gap-2">
        <button type="button" onClick={() => setAsking(false)} className="rounded-full px-3 py-1.5 font-semibold text-navy/60 hover:bg-white">Keep it</button>
        <button type="button" autoFocus onClick={onDelete} className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-4 py-1.5 font-semibold text-white hover:bg-red-700">
          <Trash2 size={13} aria-hidden /> Yes, delete
        </button>
      </span>
    </div>
  );
}

export default function ClaimReward() {
  const [history, setHistory] = useState<ClaimedReward[]>([]);
  const [just, setJust] = useState<string | null>(null); // the code claimed while this page is open
  useEffect(() => {
    const t = setTimeout(() => {
      const h = read<ClaimedReward[]>(HISTORY_KEY);
      if (Array.isArray(h)) setHistory(h);
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const save = (next: ClaimedReward[]) => {
    setHistory(next);
    write(HISTORY_KEY, next.length ? next : null);
  };
  const claimed = (r: ClaimedReward) => {
    const now = read<ClaimedReward[]>(HISTORY_KEY) ?? [];
    save([r, ...now.filter((x) => x.code !== r.code)]);
    setJust(r.code);
  };
  return (
    <>
      <ClaimBox onClaimed={claimed} />
      <ClaimedHistory items={history} just={just} onDelete={(code) => save(history.filter((x) => x.code !== code))} />
    </>
  );
}

// Your claimed rewards: bill, discount and what was paid; Delete on each
function ClaimedHistory({ items, just, onDelete }: { items: ClaimedReward[]; just: string | null; onDelete: (code: string) => void }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="claimed-title" aria-live="polite" className="px-8 md:px-20 pt-8">
      <div className="mx-auto max-w-3xl">
        <h2 id="claimed-title" className="mb-3 flex items-center gap-2 px-1 text-[11px] font-bold uppercase tracking-[3px] text-navy/60">
          <History size={15} aria-hidden /> Your claimed rewards
        </h2>
        <ul className="flex flex-col gap-3">
          {items.map((r) => (
            <li key={r.code} className={`rounded-2xl border bg-white p-4 sm:p-5 ${just === r.code ? "border-green-300 ring-2 ring-green-200" : "border-navy/10"}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 size={22} className="shrink-0 text-green-600" aria-hidden />
                  <div>
                    <p className="font-playfair text-xl font-bold text-navy">
                      {formatPercent(r.percent)}% off {just === r.code && <span className="ml-1 rounded-full bg-green-100 px-2 py-0.5 align-middle font-sans text-[10px] font-bold uppercase tracking-[1.5px] text-green-700">Just claimed</span>}
                    </p>
                    <p className="text-[12px] text-navy/55">
                      {dubaiDateTime(r.usedAt)} · code <span className="font-mono tracking-[1.5px]">{r.code}</span>
                    </p>
                  </div>
                </div>
                <DeleteButton onDelete={() => onDelete(r.code)} warning="Delete this from your history? (It stays in your WhatsApp.)" />
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl bg-[#F7F3EA] px-4 py-3 text-[13px] text-navy sm:grid-cols-4">
                <div><dt className="text-[10px] uppercase tracking-[1.5px] text-navy/50">Bill no</dt><dd className="font-semibold">{r.billNo}</dd></div>
                <div><dt className="text-[10px] uppercase tracking-[1.5px] text-navy/50">Bill</dt><dd>AED {formatPrice(r.billAmount)}</dd></div>
                <div><dt className="text-[10px] uppercase tracking-[1.5px] text-green-700/70">Discount</dt><dd className="text-green-700">− AED {formatPrice(r.discountAmount)}</dd></div>
                <div><dt className="text-[10px] uppercase tracking-[1.5px] text-navy/50">You paid</dt><dd className="text-[15px] font-bold">AED {formatPrice(r.paid)}</dd></div>
              </dl>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function ClaimBox({ onClaimed }: { onClaimed: (r: ClaimedReward) => void }) {
  const [won, setWon] = useState<StoredReward | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [view, setView] = useState<RewardView | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [code, setCode] = useState("");
  const [billNo, setBillNo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // What this phone remembers (after the first render: the server has no localStorage)
  useEffect(() => {
    const t = setTimeout(() => {
      const w = read<StoredReward>(REWARD_KEY);
      if (w && new Date(w.expiresAt).getTime() > Date.now()) {
        setWon(w);
        setCode(w.code);
        // Already claimed (here or on another phone), expired or deleted by staff: not shown again
        rewardState(w.code)
          .then(({ status }) => {
            if (status === "open") return;
            write(REWARD_KEY, null);
            setWon((now) => (now?.code === w.code ? null : now));
            setCode((now) => (now === w.code ? "" : now));
          })
          .catch(() => {});
      } else if (w) write(REWARD_KEY, null);
      // From the game's "Claim on your bill" (/play-win?code=...): the form opens with the code in it
      const linked = new URLSearchParams(window.location.search).get("code")?.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE_LENGTH);
      if (linked) {
        setCode(linked);
        setFormOpen(true);
        document.getElementById("claim")?.scrollIntoView({ block: "center" });
      }
      setPending(read<Pending>(REDEEM_KEY));
    }, 0);
    return () => clearTimeout(t);
  }, []);

  // Applied by staff: into the history, and the box is ready for the next (the won offer is spent here)
  const finish = (v: RewardView) => {
    onClaimed({
      code: v.code,
      percent: v.percent,
      billNo: v.billNo ?? "",
      billAmount: v.billAmount ?? 0,
      discountAmount: v.discountAmount ?? 0,
      paid: v.paid ?? 0,
      usedAt: v.usedAt ?? new Date().toISOString(),
    });
    write(REWARD_KEY, null);
    write(REDEEM_KEY, null);
    setPending(null);
    setView(null);
    setWon(null);
    setCode("");
    setBillNo("");
    setTimeout(() => document.getElementById("claimed-title")?.scrollIntoView({ block: "center", behavior: "smooth" }), 50);
  };

  // Sent to staff: checked until it is applied
  useEffect(() => {
    if (!pending) return;
    let gone = false;
    const check = () =>
      redeemStatus(pending.code, pending.billNo)
        .then((res) => {
          if (gone) return;
          if (res.ok && res.reward.status === "used") finish(res.reward);
          else if (res.ok) setView(res.reward);
          else {
            // no longer this bill's (deleted, or the code changed): back to the start
            write(REDEEM_KEY, null);
            setPending(null);
            setView(null);
          }
        })
        .catch(() => {});
    check();
    const timer = setInterval(() => document.visibilityState === "visible" && check(), POLL_MS);
    return () => {
      gone = true;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- finish: the one of this render
  }, [pending]);


  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res = await requestRedeem(code, billNo).catch(() => ({ ok: false as const, error: "No answer from our server. Please check your connection and try again." }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    const p = { code: res.reward.code, billNo: billNo.trim() };
    write(REDEEM_KEY, p);
    setPending(p);
    setView(res.reward);
    setFormOpen(false);
  };

  const close = () => {
    write(REDEEM_KEY, null);
    setPending(null);
    setView(null);
  };

  const box = "mx-auto max-w-3xl rounded-3xl border bg-white px-5 py-7 sm:px-9 sm:py-9 shadow-[0_20px_50px_-25px_rgba(10,37,64,0.35)]";
  const gold = "inline-flex items-center justify-center gap-2 rounded-full bg-[#C49A3C] px-7 py-3.5 text-[12px] font-bold uppercase tracking-[2.5px] text-navy transition-colors hover:bg-navy hover:text-[#C49A3C] disabled:opacity-50";

  // Sent to staff, waiting for them to apply it
  if (pending && view) {
    return (
      <section aria-live="polite" className="px-4 sm:px-6 pt-14">
        <div className={`${box} border-[#C49A3C]/60`}>
          <div className="flex items-center gap-3">
            <Loader2 size={30} className="shrink-0 animate-spin text-[#C49A3C]" aria-hidden />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[3px] text-[#a07a26]">Claim sent</p>
              <p className="font-playfair text-2xl sm:text-3xl font-bold text-navy">Our staff are applying your {formatPercent(view.percent)}% off</p>
            </div>
          </div>
          <p className="mt-4 text-[14px] leading-relaxed text-navy/70">
            Bill <b className="text-navy">{view.billNo}</b> · code <b className="font-mono tracking-[2px] text-navy">{view.code}</b>. Keep this page open: the price after your discount shows here in a moment.
          </p>
          <button type="button" onClick={close} className="mt-5 text-[12px] font-semibold text-navy/50 underline underline-offset-2 hover:text-navy">
            Cancel and enter again
          </button>
        </div>
      </section>
    );
  }

  return (
    <section id="claim" className="px-4 sm:px-6 pt-14 scroll-mt-28">
      <div className={`${box} ${won ? "border-[#C49A3C]" : "border-navy/10"}`}>
        {won ? (
          <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-navy text-[#C49A3C]">
              <Gift size={28} aria-hidden />
            </span>
            <div className="flex-1">
              <p className="text-[10px] font-bold uppercase tracking-[3px] text-ocean">Your reward</p>
              <p className="font-playfair text-3xl font-bold text-navy">
                {won.name}, you won <span className="text-[#C49A3C]">{formatPercent(won.percent)}% off</span>
              </p>
              <p className="mt-1 text-[13px] text-navy/60">
                Code <b className="font-mono tracking-[2px] text-navy">{won.code}</b> · valid until {dubaiDateTime(won.expiresAt)}
              </p>
            </div>
            {!formOpen && (
              <button type="button" className={gold} onClick={() => setFormOpen(true)}>
                <ReceiptText size={16} aria-hidden /> Claim
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
            <Gift size={26} className="shrink-0 text-[#C49A3C]" aria-hidden />
            <p className="flex-1 text-[15px] text-navy/75">
              <b className="text-navy">Won a discount?</b> Claim it on your bill with your game code.
            </p>
            {!formOpen && (
              <button type="button" className={gold} onClick={() => setFormOpen(true)}>
                <ReceiptText size={16} aria-hidden /> Claim
              </button>
            )}
          </div>
        )}

        {formOpen && (
          <form onSubmit={submit} className="mt-6 border-t border-navy/10 pt-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-[11px] font-bold uppercase tracking-[2px] text-navy/60">
                Game code
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  required
                  maxLength={CODE_LENGTH + 4}
                  autoComplete="off"
                  autoCapitalize="characters"
                  placeholder="e.g. AB3K7Q"
                  className="mt-1.5 w-full rounded-xl border border-navy/15 bg-[#F7F3EA]/60 px-4 py-3 font-mono text-lg tracking-[3px] text-navy outline-none placeholder:text-navy/25 placeholder:tracking-normal focus:border-ocean"
                />
              </label>
              <label className="text-[11px] font-bold uppercase tracking-[2px] text-navy/60">
                Bill no
                <input
                  value={billNo}
                  onChange={(e) => setBillNo(e.target.value)}
                  required
                  maxLength={40}
                  autoComplete="off"
                  autoFocus={!!code} // the code is filled in: straight to the bill number
                  placeholder="On your bill"
                  className="mt-1.5 w-full rounded-xl border border-navy/15 bg-[#F7F3EA]/60 px-4 py-3 text-lg text-navy outline-none placeholder:text-navy/25 focus:border-ocean"
                />
              </label>
            </div>
            {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">{error}</p>}
            <div className="mt-5 flex flex-col-reverse items-center gap-3 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => { setFormOpen(false); setError(null); }} className="text-[12px] font-semibold text-navy/50 hover:text-navy">
                Cancel
              </button>
              <button type="submit" disabled={busy || !code.trim() || !billNo.trim()} className={gold}>
                {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <CheckCircle2 size={16} aria-hidden />} Claim my discount
              </button>
            </div>
            <p className="mt-4 text-[12px] text-navy/50">Our staff will see your claim and take the discount off this bill. One game discount per bill.</p>
          </form>
        )}
      </div>
    </section>
  );
}
