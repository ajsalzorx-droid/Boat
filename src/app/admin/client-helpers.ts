import { createImageUpload, createVideoUpload, type ActionResult, type UploadFolder } from "./actions";
import { toast } from "./Toaster";
import { COOKING_TIMES, cookingLabel, DEFAULT_COOKING_MIN } from "@/lib/deliveries";

// Upload size limits per folder: offer banners are full-screen artwork from the designers, so they
// get more room, and so do event photos straight from a phone (Cloudinary's free plan accepts images up to 10 MB). Stored as WebP either way.
const MAX_IMAGE_MB = 5;
const MAX_IMAGE_MB_BY_FOLDER: Partial<Record<UploadFolder, number>> = { offers: 10, events: 10 };

// SweetAlert2 dialogs in the site colours. The library is loaded on first use, so admin pages
// that never ask don't download it. Line breaks in the text are kept.
async function swal() {
  return (await import("sweetalert2")).default;
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const textHtml = (text?: string) => (text ? escapeHtml(text).replace(/\n/g, "<br>") : undefined);

// Yes/Cancel question. Resolves true only when the confirm button is clicked.
// danger: red button, warning icon, Cancel focused (so Enter doesn't delete by accident)
export async function confirmDialog({
  title,
  text,
  confirmText = "Yes",
  cancelText = "Cancel",
  danger = false,
}: {
  title: string;
  text?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}): Promise<boolean> {
  const Swal = await swal();
  const result = await Swal.fire({
    title,
    html: textHtml(text),
    icon: danger ? "warning" : "question",
    showCancelButton: true,
    confirmButtonText: confirmText,
    cancelButtonText: cancelText,
    confirmButtonColor: danger ? "#dc2626" : "#003049",
    cancelButtonColor: "#9ca3af",
    reverseButtons: true,
    focusCancel: danger,
  });
  return result.isConfirmed;
}

// A message that has to be read before going on (one OK button)
export async function messageDialog({
  title,
  text,
  icon = "info",
}: {
  title: string;
  text?: string;
  icon?: "info" | "warning" | "error" | "success";
}): Promise<void> {
  const Swal = await swal();
  await Swal.fire({ title, html: textHtml(text), icon, confirmButtonText: "OK", confirmButtonColor: "#003049" });
}

// "How long will it take to cook?" when confirming a delivery or a booking's pre-order. Resolves
// the minutes chosen, or null when closed without confirming.
export async function cookingTimeDialog(opts: { title: string; text?: string; confirmText?: string }): Promise<number | null> {
  return (await confirmWithCookingTime(opts))?.minutes ?? null;
}

// The same, with a short note for the customer (optional): it goes in their WhatsApp confirmation
// and shows in My Orders. Resolves the minutes and the note, or null when closed without confirming.
export const CUSTOMER_NOTE_MAX = 200;
export async function confirmWithCookingTime({
  title,
  text,
  confirmText = "Confirm",
  withNote = false,
  timeLabel = "Cooking time",
  confirmColor = "#16a34a",
  route,
  defaultMinutes = DEFAULT_COOKING_MIN,
  withTime = true,
}: {
  title: string;
  text?: string;
  confirmText?: string;
  withNote?: boolean;
  timeLabel?: string; // the time list's label, e.g. "Ready in"
  confirmColor?: string;
  // A drive to show above the time list: Google's route map (with its time in today's traffic) and a link
  // to the directions
  route?: { embedUrl: string; directionsUrl: string };
  defaultMinutes?: number;
  withTime?: boolean; // false: only the note (e.g. "table ready")
}): Promise<{ minutes: number; note: string } | null> {
  const Swal = await swal();
  // The cooking time, then the note: both drawn here, so they stay in that order
  const field = "width:100%;box-sizing:border-box;border:1px solid #d9d9d9;border-radius:.3em;padding:.6em .75em;font:inherit;font-size:1em;color:#003049;background:#fff";
  const label = "display:block;margin:1.1em 0 .4em;font-size:.9em;color:#545454";
  const options = COOKING_TIMES.map((m) => `<option value="${m}"${m === defaultMinutes ? " selected" : ""}>${escapeHtml(cookingLabel(m))}</option>`).join("");
  const routeHtml = route
    ? `<iframe title="Route from the restaurant" src="${escapeHtml(route.embedUrl)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" style="display:block;width:100%;height:240px;border:0;border-radius:.4em;margin-top:1em"></iframe>` +
      `<a href="${escapeHtml(route.directionsUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:.5em;font-size:.85em;font-weight:700;color:#669BBC">Open directions with live traffic ↗</a>`
    : "";
  const html =
    (textHtml(text) ?? "") +
    routeHtml +
    (withTime ? `<label for="swal-cooking-time" style="${label}">${escapeHtml(timeLabel)}</label><select id="swal-cooking-time" style="${field}">${options}</select>` : "") +
    (withNote
      ? `<label for="swal-customer-note" style="${label}">Note to the customer <span style="opacity:.6">(optional, in their WhatsApp)</span></label>` +
        `<textarea id="swal-customer-note" maxlength="${CUSTOMER_NOTE_MAX}" rows="2" placeholder="${route ? "e.g. Our rider will call you on arrival" : "e.g. Please ask for it at the front desk"}" style="${field};resize:none"></textarea>`
      : "");
  const result = await Swal.fire({
    title,
    html,
    icon: route ? undefined : "question",
    width: route ? 560 : undefined,
    focusConfirm: false,
    preConfirm: () => ({
      minutes: withTime ? Number((document.getElementById("swal-cooking-time") as HTMLSelectElement | null)?.value ?? defaultMinutes) : 0,
      note: withNote ? ((document.getElementById("swal-customer-note") as HTMLTextAreaElement | null)?.value ?? "").trim().slice(0, CUSTOMER_NOTE_MAX) : "",
    }),
    showCancelButton: true,
    confirmButtonText: confirmText,
    cancelButtonText: "Cancel",
    confirmButtonColor: confirmColor,
    cancelButtonColor: "#9ca3af",
    reverseButtons: true,
  });
  return result.isConfirmed && result.value ? (result.value as { minutes: number; note: string }) : null;
}

// "Cancel this booking / delivery / order?" with an optional reason for the customer: it goes in
// the cancellation message on WhatsApp. Resolves the reason ("" = none), or null when kept.
export async function cancelWithReason({ title, text, confirmText = "Yes, cancel it" }: { title: string; text?: string; confirmText?: string }): Promise<string | null> {
  const Swal = await swal();
  const field = "width:100%;box-sizing:border-box;border:1px solid #d9d9d9;border-radius:.3em;padding:.6em .75em;font:inherit;font-size:1em;color:#003049;background:#fff;resize:none";
  const label = "display:block;margin:1.1em 0 .4em;font-size:.9em;color:#545454";
  const result = await Swal.fire({
    title,
    html:
      (textHtml(text) ?? "") +
      `<label for="swal-cancel-reason" style="${label}">Reason <span style="opacity:.6">(optional, sent to the customer on WhatsApp)</span></label>` +
      `<textarea id="swal-cancel-reason" maxlength="${CUSTOMER_NOTE_MAX}" rows="2" placeholder="e.g. We are fully booked tonight" style="${field}"></textarea>`,
    icon: "warning",
    focusConfirm: false,
    preConfirm: () => ((document.getElementById("swal-cancel-reason") as HTMLTextAreaElement | null)?.value ?? "").trim().slice(0, CUSTOMER_NOTE_MAX),
    showCancelButton: true,
    confirmButtonText: confirmText,
    cancelButtonText: "Keep it",
    confirmButtonColor: "#dc2626",
    cancelButtonColor: "#9ca3af",
    reverseButtons: true,
  });
  return result.isConfirmed ? String(result.value ?? "") : null;
}

// After a new deploy, a page opened before it still calls Server Actions by the old build's ids,
// which the new server no longer has ("Server Action ... was not found on the server"). The page
// is reloaded once to get the new build; nothing was saved, so the user just does it again.
// Returns true if that was the error.
const RELOADED_AT = "boat-admin-stale-reload";
const STALE_ERROR = "The website was just updated.";
export function reloadIfStale(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (!/Server Action .* was not found on the server|failed-to-find-server-action/i.test(message)) return false;
  // Reloaded for this a moment ago and it happens again: say so instead of reloading in a loop
  const last = Number(sessionStorage.getItem(RELOADED_AT) || 0);
  if (Date.now() - last < 30_000) {
    toast("The website was just updated. Please refresh the page (Ctrl + F5) and try again.", "error");
    return true;
  }
  sessionStorage.setItem(RELOADED_AT, String(Date.now()));
  toast("The website was just updated. Reloading the page, then please try again.", "error");
  setTimeout(() => window.location.reload(), 1500);
  return true;
}

// An admin action whose change is already on screen (shown before the server answers): a lost
// connection (the call throws) comes back as a failure too, so the screen is put back as it was
export async function saved<R extends ActionResult<unknown>>(call: Promise<R>): Promise<R | { ok: false; error: string; status?: number }> {
  try {
    return await call;
  } catch (e) {
    if (reloadIfStale(e)) return { ok: false, error: STALE_ERROR };
    return { ok: false, error: "Could not save: check the connection and try again." };
  }
}

// Shows the error from an admin action (as a toast). Returns true if the action failed.
// 401 = token missing/expired -> back to login (after a moment, so the message can be read).
export function actionFailed(res: ActionResult<unknown>): boolean {
  if (res.ok) return false;
  if (res.error === STALE_ERROR) return true; // already told, and the page is reloading (reloadIfStale)
  toast(res.error, "error");
  if (res.status === 401) {
    const path = window.location.pathname;
    const next = encodeURIComponent(path);
    // The kitchen, the reception desk and the weight taker sign in on their own page
    const page = path.startsWith("/kitchen")
      ? "/kitchen/login"
      : path.startsWith("/reception")
        ? "/reception/login"
        : path.startsWith("/weight-taker")
          ? "/weight-taker/login"
          : "/admin/login";
    setTimeout(() => window.location.assign(`${page}?next=${next}`), 1200);
  }
  return true;
}

// Server verifies the login and signs a one-time upload; the file goes straight to Cloudinary.
// Returns the Cloudinary URL, which is what gets saved in the database.
export async function uploadAdminImage(folder: UploadFolder, file: File): Promise<string | null> {
  const maxMb = MAX_IMAGE_MB_BY_FOLDER[folder] ?? MAX_IMAGE_MB;
  if (file.size > maxMb * 1024 * 1024) {
    toast(`Image is too large (max ${maxMb} MB).`, "error");
    return null;
  }

  const res = await saved(createImageUpload(folder, file.name)); // a stale page reloads instead of showing the raw error
  if (actionFailed(res) || !res.ok || !res.data) return null;

  // Every signed value must be sent unchanged; Cloudinary stores the image as WebP
  const { uploadUrl, apiKey, timestamp, signature, folder: cloudFolder, publicId, format, transformation } = res.data;
  const form = new FormData();
  form.append("file", file);
  form.append("api_key", apiKey);
  form.append("timestamp", String(timestamp));
  form.append("signature", signature);
  form.append("folder", cloudFolder);
  form.append("public_id", publicId);
  form.append("format", format);
  form.append("transformation", transformation);

  try {
    const upload = await fetch(uploadUrl, { method: "POST", body: form });
    const body = await upload.json();
    if (!upload.ok || !body.secure_url) throw new Error(body?.error?.message ?? `Cloudinary error ${upload.status}`);
    return body.secure_url as string;
  } catch (e) {
    toast(`Upload failed: ${e instanceof Error ? e.message : "please try again."}`, "error");
    return null;
  }
}

// Event videos: straight to Cloudinary (signed by createVideoUpload), with the progress 0-100.
// Returns the video's Cloudinary URL, or null (the reason is shown)
export async function uploadAdminVideo(file: File, maxMb: number, onProgress: (percent: number) => void, role: "admin" | "seo" = "admin"): Promise<string | null> {
  if (file.size > maxMb * 1024 * 1024) {
    toast(`Video is too large (max ${maxMb} MB). Shorten it, or put it on YouTube and add the link.`, "error");
    return null;
  }
  const res = await saved(createVideoUpload(file.name, role));
  if (actionFailed(res) || !res.ok || !res.data) return null;
  const { uploadUrl, apiKey, timestamp, signature, folder, publicId, eager, eagerAsync } = res.data;
  const form = new FormData();
  form.append("file", file);
  form.append("api_key", apiKey);
  form.append("timestamp", String(timestamp));
  form.append("signature", signature);
  form.append("folder", folder);
  form.append("public_id", publicId);
  form.append("eager", eager);
  form.append("eager_async", eagerAsync);
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", uploadUrl);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      let body: { secure_url?: string; error?: { message?: string } } = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {}
      if (xhr.status >= 200 && xhr.status < 300 && body.secure_url) return resolve(body.secure_url);
      toast(`Upload failed: ${body.error?.message ?? `Cloudinary error ${xhr.status}`}`, "error");
      resolve(null);
    };
    xhr.onerror = () => {
      toast("Upload failed: please check the connection and try again.", "error");
      resolve(null);
    };
    xhr.send(form);
  });
}
