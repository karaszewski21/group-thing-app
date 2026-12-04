"use client";

import { BookingHeader } from "../../../components/shared/BookingHeader";
import { useEventPage } from "../EventPageContext";

/** The event's name; the organizer's chip sits on the showcase above. */
export function EventHeader() {
  const { event } = useEventPage().view;
  return (
    <BookingHeader
      title={event.name}
      organizerName={event.author_display_name}
      organizerSlug={null}
    />
  );
}
