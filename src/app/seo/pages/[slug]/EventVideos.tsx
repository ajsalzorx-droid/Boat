"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Film, Link2, Trash2 } from "lucide-react";
import { listEventVideos, saveEventVideos, type EventVideoRow } from "@/app/admin/actions";
import { actionFailed, uploadAdminVideo } from "@/app/admin/client-helpers";
import { toast } from "@/app/admin/Toaster";
import { EVENT_LIMITS, eventPath, videoPoster, youtubeId, type EventVideo } from "@/lib/events";
import { inputClass } from "../../fields";

// SEO Studio -> Events page: the SEO specialist adds, orders and titles each event's videos.
// Saved straight to the live event (like Admin -> Events), not a Studio draft.
export default function EventVideos() {
  const [events, setEvents] = useState<EventVideoRow[] | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [videos, setVideos] = useState<EventVideo[]>([]);
  const [savedJson, setSavedJson] = useState("[]");
  const [youtubeLink, setYoutubeLink] = useState("");
  const [uploading, setUploading] = useState(false);
  const [percent, setPercent] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    listEventVideos().then((res) => {
      if (actionFailed(res) || !res.ok) return setEvents([]);
      setEvents(res.data ?? []);
    });
  }, []);

  const selected = events?.find((e) => e.id === selectedId) ?? null;
  const dirty = !!selected && JSON.stringify(videos) !== savedJson;
  const full = videos.length >= EVENT_LIMITS.videos;

  const pick = (id: string) => {
    if (dirty && !confirm("This event's videos have unsaved changes. Leave without saving?")) return;
    const e = events?.find((x) => x.id === id);
    setSelectedId(id);
    setVideos(e?.videos ?? []);
    setSavedJson(JSON.stringify(e?.videos ?? []));
    setYoutubeLink("");
  };

  const move = (from: number, to: number) =>
    setVideos((list) => {
      if (to < 0 || to >= list.length) return list;
      const next = [...list];
      const [v] = next.splice(from, 1);
      next.splice(to, 0, v);
      return next;
    });

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setPercent(0);
    const url = await uploadAdminVideo(file, EVENT_LIMITS.videoMb, setPercent, "seo");
    setUploading(false);
    if (url) setVideos((list) => [...list, { kind: "upload", src: url, title: "" }]);
  };

  const addYoutube = () => {
    const id = youtubeId(youtubeLink);
    if (!id) return toast("That is not a YouTube video link. Copy it from the Share button on YouTube.", "error");
    if (videos.some((v) => v.kind === "youtube" && v.src === id)) return toast("This video is already added.", "error");
    setVideos((list) => [...list, { kind: "youtube", src: id, title: "" }]);
    setYoutubeLink("");
  };

  const save = async () => {
    if (!selected) return;
    setSaving(true);
    const res = await saveEventVideos(selected.id, videos);
    setSaving(false);
    if (actionFailed(res)) return;
    setSavedJson(JSON.stringify(videos));
    setEvents((list) => list?.map((e) => (e.id === selected.id ? { ...e, videos } : e)) ?? list);
    toast("Videos saved. They are live on the event page now.");
  };

  if (!events) return <p className="text-sm text-gray-400">Loading events…</p>;
  if (events.length === 0) return <p className="text-sm text-gray-400">No events yet. Events are added in Admin → Events.</p>;

  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500">
        Pick an event, then upload a video (mp4, mov, webm, up to {EVENT_LIMITS.videoMb} MB) or paste a YouTube link. Give each
        video a title: Google shows it in video results. Saving makes the change live at once (no Confirm &amp; Publish).
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Event" value={selectedId} onChange={(e) => pick(e.target.value)} className={`${inputClass} flex-1 min-w-[220px]`}>
          <option value="">Choose an event…</option>
          {events.map((e) => (
            <option key={e.id} value={e.id}>
              {e.title}
              {e.videos.length ? ` (${e.videos.length} ${e.videos.length === 1 ? "video" : "videos"})` : ""}
              {e.is_active ? "" : " · hidden"}
            </option>
          ))}
        </select>
        {selected && (
          <a href={eventPath(selected.slug)} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs font-semibold text-ocean hover:text-navy">
            Open event <ExternalLink size={12} />
          </a>
        )}
      </div>

      {selected && (
        <div className="p-4 bg-gray-50 rounded-lg border border-gray-100">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <p className="text-sm font-medium text-gray-700">
              Videos ({videos.length}/{EVENT_LIMITS.videos})
            </p>
            <label className="cursor-pointer border border-gray-200 bg-white rounded-lg px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 focus-within:ring-2 focus-within:ring-ocean">
              <input type="file" accept="video/mp4,video/quicktime,video/webm,video/x-m4v,.mp4,.mov,.webm,.m4v" onChange={upload} disabled={uploading || full} className="sr-only" />
              <span className="flex items-center gap-2">
                <Film size={14} /> {uploading ? `Uploading ${percent}%...` : "Upload video"}
              </span>
            </label>
          </div>
          {uploading && (
            <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-gray-200" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Video upload">
              <div className="h-full bg-ocean transition-[width]" style={{ width: `${percent}%` }} />
            </div>
          )}
          <div className="flex gap-2 mb-3">
            <div className="relative flex-1">
              <Link2 size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="url"
                aria-label="YouTube link"
                value={youtubeLink}
                onChange={(e) => setYoutubeLink(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addYoutube();
                  }
                }}
                placeholder="Paste a YouTube link"
                className={`${inputClass} pl-8`}
              />
            </div>
            <button type="button" onClick={addYoutube} disabled={!youtubeLink.trim() || full} className="shrink-0 border border-gray-200 bg-white rounded-lg px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 disabled:opacity-40">
              Add
            </button>
          </div>

          {videos.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-4">No videos yet.</p>
          ) : (
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {videos.map((video, i) => (
                <li key={`${video.src}-${i}`} className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                  <div className="relative aspect-video bg-gray-900">
                    {video.kind === "upload" ? (
                      <video src={video.src} preload="metadata" muted playsInline controls className="h-full w-full object-contain" />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={videoPoster(video)} alt="" loading="lazy" className="h-full w-full object-cover" />
                    )}
                    <span className="absolute left-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">{video.kind === "upload" ? "Video" : "YouTube"}</span>
                  </div>
                  <div className="flex items-center justify-between px-1">
                    <button type="button" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={`Move video ${i + 1} earlier`} className="p-2 text-gray-500 hover:text-navy disabled:opacity-25">
                      <ChevronLeft size={16} />
                    </button>
                    <span className="text-xs text-gray-400">{i + 1}</span>
                    <button type="button" onClick={() => move(i, i + 1)} disabled={i === videos.length - 1} aria-label={`Move video ${i + 1} later`} className="p-2 text-gray-500 hover:text-navy disabled:opacity-25">
                      <ChevronRight size={16} />
                    </button>
                    <button type="button" onClick={() => setVideos((list) => list.filter((_, n) => n !== i))} aria-label={`Remove video ${i + 1}`} className="p-2 text-red-500 hover:text-red-700">
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <input
                    type="text"
                    aria-label={`Video ${i + 1} title`}
                    maxLength={EVENT_LIMITS.alt}
                    value={video.title}
                    onChange={(e) => setVideos((list) => list.map((v, n) => (n === i ? { ...v, title: e.target.value } : v)))}
                    placeholder="Video title (for Google)"
                    className="w-full border-t border-gray-100 px-3 py-2 text-sm outline-none focus:bg-ocean/5"
                  />
                </li>
              ))}
            </ul>
          )}

          <div className="flex justify-end mt-4">
            <button
              type="button"
              onClick={save}
              disabled={!dirty || saving || uploading}
              className="bg-navy text-white hover:bg-ocean hover:text-navy px-6 py-2.5 rounded-lg font-bold text-xs uppercase tracking-wider disabled:opacity-40"
            >
              {saving ? "Saving…" : dirty ? "Save videos" : "Saved"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
