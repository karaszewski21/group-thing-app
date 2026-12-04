"use client";

import { PlaceDetails } from "../../../components/shared/PlaceCard";
import { BOOKING_SECTION, BOOKING_SECTION_HEADING } from "../../../components/shared/bookingSectionStyles";
import { useTermPage } from "../TermPageContext";

/** "Gdzie?": the term's place with a map link and a map; nothing without a place. */
export function TermLocation() {
  const location = useTermPage().view.group.term?.location;
  if (!location) return null;
  return (
    <section className={BOOKING_SECTION} aria-labelledby="term-location-heading">
      <h2 id="term-location-heading" className={BOOKING_SECTION_HEADING}>
        Gdzie?
      </h2>
      <PlaceDetails location={location} />
    </section>
  );
}
