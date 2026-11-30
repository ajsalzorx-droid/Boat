"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, Calendar, ChevronDown, Images, PlayCircle } from "lucide-react";
import { useSection } from "@/context/ContentContext";
import { StyledHeading } from "@/components/ContentText";
import { eventPath, type EventCard } from "@/lib/events";

// The "Special Events" cards on /events: the events added in Admin -> Events, newest first.
// The title's link covers the whole card (one link per event). The first PAGE show; "Load more"
// adds the next ones (all events come with the page, so nothing is fetched).
const PAGE = 8;

export default function EventCards({ events }: { events: EventCard[] }) {
  const c = useSection("events_list");
  const [count, setCount] = useState(PAGE);
  const shown = events.slice(0, count);
  const left = events.length - shown.length;

  return (
    <>
      <div className="mx-auto grid max-w-[340px] grid-cols-1 gap-x-6 gap-y-10 sm:max-w-none sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {shown.map((event, i) => (
          <motion.article
            key={event.id}
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, delay: (i % 4) * 0.08 }}
            className="group relative flex min-w-0 flex-col rounded-2xl has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-navy has-[a:focus-visible]:ring-offset-4 has-[a:focus-visible]:ring-offset-cream"
          >
            <div className="relative mb-4 aspect-[4/5] overflow-hidden rounded-2xl bg-navy/10">
              <Image
                src={event.cover.src}
                alt={event.cover.alt}
                fill
                sizes="(min-width: 1280px) 22vw, (min-width: 1024px) 30vw, (min-width: 640px) 45vw, 340px"
                className="object-cover transition-transform duration-1000 group-hover:scale-110 motion-reduce:transition-none"
              />
              {event.tag && (
                <div className="absolute left-4 top-4 rounded-full bg-navy/90 px-3 py-1.5 backdrop-blur-md">
                  <span className="block text-[9px] font-bold uppercase tracking-[2px] text-cream">{event.tag}</span>
                </div>
              )}
            </div>
            <div className="flex flex-col gap-2.5">
              {(event.dateText || event.photoCount > 0 || event.videoCount > 0) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] font-bold uppercase tracking-[2px] text-ocean">
                  {event.dateText && (
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar size={13} aria-hidden /> <time dateTime={event.date}>{event.dateText}</time>
                    </span>
                  )}
                  {event.photoCount > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Images size={13} aria-hidden /> {event.photoCount} {event.photoCount === 1 ? "photo" : "photos"}
                    </span>
                  )}
                  {event.videoCount > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <PlayCircle size={13} aria-hidden /> {event.videoCount} {event.videoCount === 1 ? "video" : "videos"}
                    </span>
                  )}
                </div>
              )}
              <StyledHeading as="h3" choice={c.fields.event_title_style} className="font-playfair text-xl font-bold leading-snug text-navy break-words">
                <Link href={eventPath(event.slug)} className="after:absolute after:inset-0 after:z-10 focus-visible:outline-none">
                  {event.title}
                </Link>
              </StyledHeading>
              {event.description && <p className="line-clamp-3 text-[13px] font-light italic leading-relaxed text-navy/70">{event.description}</p>}
              <span aria-hidden className="mt-1 inline-flex items-center gap-2.5 text-[10px] font-bold uppercase tracking-[3px] text-navy">
                {c.fields.card_cta} <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
              </span>
            </div>
          </motion.article>
        ))}
      </div>

      {left > 0 && (
        <div className="mt-12 text-center">
          <button
            type="button"
            onClick={() => setCount((n) => n + PAGE)}
            className="inline-flex items-center gap-2 rounded-lg border border-navy/25 px-8 py-4 font-jost text-[10px] font-bold uppercase tracking-[3px] text-navy transition-colors hover:border-navy hover:bg-navy hover:text-cream"
          >
            Load more <span className="opacity-60">({left})</span> <ChevronDown size={15} aria-hidden />
          </button>
        </div>
      )}
    </>
  );
}
