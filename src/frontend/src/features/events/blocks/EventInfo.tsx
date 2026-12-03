"use client";

import type { ReactNode } from "react";
import { useOrigin } from "../../../lib/useClientValue";
import { eventPath } from "../../../routing/paths";
import { EventWhenCard } from "../components/EventWhenCard";
import { useEventPage } from "../EventPageContext";

/** The booking card: when and where the event takes place, the viewer's
 * actions (`children`) and the calendar and copy-link actions. */
export function EventInfo({ children }: { children?: ReactNode }) {
  const { view, showToast } = useEventPage();
  const origin = useOrigin();
  const { event } = view;
  return (
    <EventWhenCard
      event={event}
      url={`${origin}${eventPath(event.author_slug, event.id)}`}
      onCopyLink={() => showToast("Skopiowano link")}
    >
      {children}
    </EventWhenCard>
  );
}
