import { OrganizerHeaderBar } from "./OrganizerHeaderBar";

/** The term and event pages' title: the chip to the organizer's page and the
 * name. On a phone it opens the booking card (`BookingLayout` joins them). */
export function BookingHeader({
  title,
  organizerName,
  organizerSlug,
}: {
  title: string;
  organizerName: string | null;
  /** The organizer page's path segment: an Organization slug or, for an
   * organizer without one, their party id (the person profile). */
  organizerSlug: string | null;
}) {
  return (
    <header className="pb-3.5 @4xl:pb-0">
      <OrganizerHeaderBar organizerName={organizerName} organizerSlug={organizerSlug} />
      <h1
        className={`font-serif text-[28px] leading-tight font-extrabold tracking-tight wrap-break-word text-ink @4xl:text-[34px] ${organizerSlug ? "mt-2.5" : ""}`}
      >
        {title}
      </h1>
    </header>
  );
}
