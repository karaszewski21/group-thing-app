import type { Metadata } from "next";
import { BookingLayout } from "../../../../../components/shared/BookingLayout";
import { getEventOnServer } from "../../../../../api/server";
import { EventAttendees } from "../../../../../features/events/blocks/EventAttendees";
import { EventChat } from "../../../../../features/events/blocks/EventChat";
import { EventDescription } from "../../../../../features/events/blocks/EventDescription";
import { EventHeader } from "../../../../../features/events/blocks/EventHeader";
import { EventInfo } from "../../../../../features/events/blocks/EventInfo";
import { EventLocation } from "../../../../../features/events/blocks/EventLocation";
import { EventRefreshError } from "../../../../../features/events/blocks/EventRefreshError";
import { EventShowcase } from "../../../../../features/events/blocks/EventShowcase";
import { EventSignUp } from "../../../../../features/events/blocks/EventSignUp";
import { EventPage } from "../../../../../features/events/EventPage";
import { publicHostConfig } from "../../../../../lib/publicHostServer";
import { eventMetadata, withCanonical } from "../../../../../lib/publicMetadata";
import { eventPath } from "../../../../../routing/paths";
import { ServerThemeProvider } from "../../../../../theme/ServerThemeProvider";

type Props = { params: Promise<{ eventId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = await getEventOnServer((await params).eventId);
  return withCanonical(
    eventMetadata(event),
    event === null ? null : eventPath(event.author_slug, event.id),
    publicHostConfig(),
  );
}

export default async function Page({ params }: Props) {
  const { eventId } = await params;
  const organization = (await getEventOnServer(eventId))?.organization ?? null;
  const page = (
    <EventPage key={eventId} eventId={eventId}>
      <BookingLayout
        hero={<EventShowcase />}
        header={<EventHeader />}
        aside={
          <EventInfo>
            <EventSignUp />
            <EventChat />
          </EventInfo>
        }
        main={
          <>
            <EventDescription />
            <EventLocation />
            <EventAttendees />
            <EventRefreshError />
          </>
        }
      />
    </EventPage>
  );
  if (organization === null) return page;
  return <ServerThemeProvider initialTheme={organization}>{page}</ServerThemeProvider>;
}
