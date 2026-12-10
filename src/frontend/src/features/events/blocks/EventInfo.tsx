"use client";

import type { ReactNode } from "react";
import { usePublicUrl } from "../../../lib/usePublicUrl";
import { eventPath } from "../../../routing/paths";
import { EventWhenCard } from "../components/EventWhenCard";
import { useEventPage } from "../EventPageContext";
import { eventItemsTotal } from "../eventViewModel";

/** The booking card: when and where the event takes place, how many items
 * wait to be exchanged, the viewer's actions (`children`) and, until it
 * ends, the calendar and copy-link actions. */
export function EventInfo({ children }: { children?: ReactNode }) {
  const { view, showToast } = useEventPage();
  const publicUrl = usePublicUrl();
  const { event } = view;
  return (
    <EventWhenCard
      event={event}
      url={publicUrl(eventPath(event.author_slug, event.id))}
      onCopyLink={() => showToast("Skopiowano link")}
      itemsTotal={eventItemsTotal(event.participants)}
      ended={event.has_ended}
    >
      {children}
    </EventWhenCard>
  );
}
