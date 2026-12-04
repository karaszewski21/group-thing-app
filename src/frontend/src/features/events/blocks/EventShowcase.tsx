"use client";

import { OrganizerChip } from "../../../components/shared/OrganizerChip";
import dayjs from "../../../utils/dayjs";
import { useEventPage } from "../EventPageContext";
import { eventOrganizerSegment } from "../eventViewModel";

const FRAME = "relative w-full overflow-hidden rounded-b-[32px] @4xl:rounded-[32px]";

/**
 * The event's showcase at the top of the page, edge to edge on a phone and
 * rounded only at the bottom: its banner, else a cover in the organizer's
 * colors with the day and the place, so the page never starts with a bare
 * title. The organizer's chip sits in its top-right corner; no avatars or
 * counts: who comes is the attendee list.
 */
export function EventShowcase() {
  const { event } = useEventPage().view;
  return (
    <div className="relative">
      <OrganizerChip organizerName={event.author_display_name} organizerSlug={eventOrganizerSegment(event)} />
      {event.banner_url ? (
        <img
          src={event.banner_url}
          alt={`Baner wydarzenia ${event.name}`}
          className={`${FRAME} block aspect-video object-cover`}
        />
      ) : (
        <EventCover />
      )}
    </div>
  );
}

/** The cover without a banner: the organizer's color with the day and the place. */
function EventCover() {
  const { event } = useEventPage().view;
  const start = dayjs(event.starts_at);
  return (
    <div aria-hidden="true" className={`${FRAME} aspect-[16/7] bg-primary text-on-primary @4xl:aspect-[16/5]`}>
      <span className="absolute -top-10 -right-8 h-40 w-40 rounded-full bg-paper/15" />
      <span className="absolute -bottom-16 -left-10 h-44 w-44 rounded-full bg-paper/10" />
      <div className="absolute top-5 left-5.5">
        <span className="inline-flex h-18 w-16 flex-col items-center justify-center rounded-[20px] bg-paper/15">
          <span className="text-xs font-extrabold tracking-[.12em] uppercase">{start.format("dd")}</span>
          <span className="font-serif text-[32px] leading-none font-extrabold">{start.format("D")}</span>
        </span>
        <span className="mt-3 block text-[15px] font-semibold opacity-85">
          {start.format("D MMMM")}
          {event.location && ` · ${event.location.locality.name}`}
        </span>
      </div>
    </div>
  );
}
