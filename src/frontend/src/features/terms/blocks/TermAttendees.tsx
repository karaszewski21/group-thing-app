"use client";

import { ParticipantList } from "../../../components/shared/ParticipantList";
import { ATTENDEE_LIST_ELEMENT_ID, attendeeElementId } from "../components/termSectionTypes";
import { buildAttendees } from "../termViewModel";
import { useTermPage } from "../TermPageContext";

/** Everyone taking part, with their listed items; entries are scroll targets
 * for the group visualization, which highlights the picked one. Nothing
 * without a term. */
export function TermAttendees() {
  const { view, activePartyId } = useTermPage();
  if (!view.group.term) return null;
  const attendees = buildAttendees(view.group);
  return (
    <ParticipantList
      id={ATTENDEE_LIST_ELEMENT_ID}
      label="Zapisani i ich rzeczy"
      rows={attendees}
      activePartyId={activePartyId}
      rowId={attendeeElementId}
      emptyMessage={attendees.length === 0 && "Nikt się jeszcze nie zapisał. Rodziny pokażą tu rzeczy, które przyniosą do wymiany."}
    />
  );
}
