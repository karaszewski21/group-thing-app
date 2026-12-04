"use client";

import { BOOKING_SECTION, BOOKING_SECTION_HEADING } from "../../../components/shared/bookingSectionStyles";
import { PlaceDetails } from "../../../components/shared/PlaceCard";
import { useEventPage } from "../EventPageContext";

/** "Gdzie?": the event's place with a map link and a map; nothing without a place. */
export function EventLocation() {
  const { location } = useEventPage().view.event;
  if (!location) return null;
  return (
    <section className={BOOKING_SECTION} aria-labelledby="event-location-heading">
      <h2 id="event-location-heading" className={BOOKING_SECTION_HEADING}>
        Gdzie?
      </h2>
      <PlaceDetails location={location} />
    </section>
  );
}
