"use client";

import { BOOKING_SECTION, BOOKING_SECTION_HEADING } from "../../../components/shared/bookingSectionStyles";
import { useEventPage } from "../EventPageContext";

/** "O wydarzeniu": the event's description; nothing without one. */
export function EventDescription() {
  const { description } = useEventPage().view.event;
  if (!description) return null;
  return (
    <section className={BOOKING_SECTION} aria-labelledby="event-description-heading">
      <h2 id="event-description-heading" className={BOOKING_SECTION_HEADING}>
        O wydarzeniu
      </h2>
      <p className="mt-1.5 text-[15px] leading-relaxed whitespace-pre-line wrap-break-word text-ink">{description}</p>
    </section>
  );
}
