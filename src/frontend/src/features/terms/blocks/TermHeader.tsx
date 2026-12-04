"use client";

import { BookingHeader } from "../../../components/shared/BookingHeader";
import { organizerPageSegment } from "../termViewModel";
import { useTermPage } from "../TermPageContext";

/** The group's name, with the chip to the organizer's page unless the scene
 * above carries it. */
export function TermHeader() {
  const { group } = useTermPage().view;
  const chipOnScene = group.term?.scene != null;
  return (
    <BookingHeader
      title={group.name}
      organizerName={group.organizer_display_name}
      organizerSlug={chipOnScene ? null : organizerPageSegment(group)}
    />
  );
}
