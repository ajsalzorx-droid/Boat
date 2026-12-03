"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ChevronDown, Play, X } from "lucide-react";
import { videoPlayUrl, videoPoster, type EventVideo } from "@/lib/events";

// An event's videos as cards like its photos (src/components/EventGallery.tsx): the video's poster
// with a play button. A tap opens the video full screen and plays it: YouTube in an iframe, an
// uploaded video in the browser's player. Each card is a real link to the video, so Google (and a
// ctrl-click) still finds it; the VideoObject schema stays in the page (events/[slug]/page.tsx).
// Nothing of a video is downloaded until it is opened. Four show first, the rest behind "View more"
// (like the photos); the hidden ones are still in the HTML for Google.

const FIRST = 4;

export default function EventVideos({ videos, titles, eventTitle }: { videos: EventVideo[]; titles: string[]; eventTitle: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const gridRef = useRef<HTMLUListElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const isOpen = open !== null;
  const count = videos.length;

  const toggleAll = () => {
    flushSync(() => setShowAll(!showAll));
    // Back to four: the page got shorter above the button, so bring the videos back into view
    if (showAll) gridRef.current?.scrollIntoView({ block: "center", behavior: "instant" });
  };

  // showModal keeps the keyboard inside the viewer (Esc closes it); the page behind does not scroll
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!isOpen || !dialog) return;
    dialog.showModal();
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
      if (dialog.open) dialog.close();
    };
  }, [isOpen]);

  const video = open === null ? null : videos[open];
  const title = open === null ? "" : titles[open];

  return (
    <>
      <ul ref={gridRef} id="event-videos" className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4 lg:gap-5">
        {videos.map((v, i) => (
          <li key={`${v.src}-${i}`} hidden={!showAll && i >= FIRST}>
            <a
              href={v.kind === "youtube" ? `https://www.youtube.com/watch?v=${v.src}` : videoPlayUrl(v)}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey) return; // a new tab was asked for
                e.preventDefault();
                setOpen(i);
              }}
              aria-label={`Play video: ${titles[i]}`}
              className="group relative block aspect-[3/4] cursor-pointer overflow-hidden rounded-xl bg-navy outline-offset-4 focus-visible:outline-2 focus-visible:outline-navy"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- YouTube and Cloudinary posters (not in next/image's list) */}
              <img
                src={videoPoster(v)}
                alt=""
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105 motion-reduce:transition-none"
              />
              <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/10 to-transparent" />
              <span
                aria-hidden
                className="absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-navy shadow-lg transition-transform duration-300 group-hover:scale-110"
              >
                <Play size={24} className="ml-1" fill="currentColor" />
              </span>
              {v.title && (
                <span className="absolute inset-x-3 bottom-3 line-clamp-2 text-[13px] font-semibold leading-snug text-white">{v.title}</span>
              )}
            </a>
          </li>
        ))}
      </ul>

      {count > FIRST && (
        <div className="mt-8 flex justify-center md:mt-10">
          <button
            type="button"
            onClick={toggleAll}
            aria-expanded={showAll}
            aria-controls="event-videos"
            className="inline-flex items-center justify-center gap-3 rounded-full border border-navy/30 px-8 py-4 text-[11px] font-bold uppercase tracking-[2px] text-navy transition-colors hover:bg-navy hover:text-cream"
          >
            {showAll ? "View less" : `View more (${count - FIRST})`}
            <ChevronDown size={16} aria-hidden className={`transition-transform ${showAll ? "rotate-180" : ""}`} />
          </button>
        </div>
      )}

      <dialog
        ref={dialogRef}
        aria-label={`${eventTitle}: video`}
        data-lenis-prevent
        onClose={() => setOpen(null)}
        className="m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden overscroll-contain bg-ink/95 p-0 text-white backdrop:bg-ink/80"
      >
        {video && (
          <div className="flex h-full w-full flex-col">
            <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-6">
              <p className="min-w-0 truncate text-[13px] text-white/80">{title}</p>
              <button
                type="button"
                onClick={() => setOpen(null)}
                aria-label="Close video"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white hover:text-navy"
              >
                <X size={22} aria-hidden />
              </button>
            </div>
            {/* A click beside the video closes the viewer */}
            <div
              className="flex min-h-0 flex-1 items-center justify-center px-2 pb-4 sm:px-10 sm:pb-8"
              onClick={(e) => {
                if (e.target === e.currentTarget) setOpen(null);
              }}
            >
              {video.kind === "youtube" ? (
                // YouTube: a 16:9 player, as big as the screen allows
                <div className="relative aspect-video max-h-full w-full max-w-[min(100%,calc((100dvh-7rem)*16/9))] overflow-hidden rounded-xl bg-black shadow-2xl">
                  <iframe
                    key={video.src}
                    src={`${videoPlayUrl(video)}?autoplay=1&rel=0&playsinline=1`}
                    title={title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                    className="absolute inset-0 h-full w-full border-0"
                  />
                </div>
              ) : (
                // An uploaded video keeps its own shape (most are filmed upright on a phone), as big
                // as the screen allows. It starts playing: the tap that opened it allows that
                <video
                  key={video.src}
                  ref={(el) => {
                    el?.play().catch(() => {});
                  }}
                  src={videoPlayUrl(video)}
                  poster={videoPoster(video)}
                  controls
                  playsInline
                  aria-label={title}
                  className="max-h-full max-w-full rounded-xl bg-black shadow-2xl"
                />
              )}
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
