import type { ReactNode } from "react";
import type { EventResponse } from "../../../api/events";
import { AddToCalendarButton } from "../../../components/shared/AddToCalendarButton";
import { CopyIcon } from "../../../components/shared/appIcons";
import { BTN_GHOST, BTN_SM } from "../../../components/shared/uiStyles";
import dayjs from "../../../utils/dayjs";

const EYEBROW = "text-xs font-extrabold tracking-[.12em] text-ink-soft uppercase";

interface EventWhenCardProps {
  event: EventResponse;
  /** Absolute URL of the event page, for the calendar entry and "Kopiuj link". */
  url: string;
  /** Called after the link is copied, e.g. to show "Skopiowano link". */
  onCopyLink: () => void;
  /** Items the participants bring; the chip shows only above 0. */
  itemsTotal?: number;
  /** A past event drops the calendar and copy-link row. */
  ended?: boolean;
  /** The viewer's actions (sign-up, chat), between the details and the calendar row. */
  children?: ReactNode;
}

/** "Termin wydarzenia", the event page's booking card: a date badge with the
 * full date and the start–end time, the place, how many items wait to be
 * exchanged, the viewer's actions passed as `children`, then the calendar and
 * copy-link actions. Its chrome (border, radius) comes from `BookingLayout`.
 * Events have no capacity. */
export function EventWhenCard({ event, url, onCopyLink, itemsTotal = 0, ended = false, children }: EventWhenCardProps) {
  const start = dayjs(event.starts_at);
  const time = event.ends_at ? `${start.format("HH:mm")}–${dayjs(event.ends_at).format("HH:mm")}` : start.format("HH:mm");

  return (
    <section aria-label="Termin wydarzenia">
      <div className="flex items-center gap-3.5">
        <span
          aria-hidden="true"
          className="flex h-16 w-14 shrink-0 flex-col items-center justify-center rounded-[18px] bg-accent-soft"
        >
          <span className="text-[11px] font-extrabold tracking-widest text-accent-fg uppercase">{start.format("dd")}</span>
          <span className="font-serif text-[26px] leading-none font-extrabold text-ink">{start.format("D")}</span>
        </span>
        <div className="min-w-0">
          <p className={EYEBROW}>Termin wydarzenia</p>
          <p className="text-base font-bold text-ink first-letter:uppercase">{start.format("dddd, D MMMM YYYY")}</p>
          <p className="text-sm text-ink-soft">godz. {time}</p>
        </div>
      </div>
      {event.location && (
        <p className="mt-3.5 flex items-start gap-2 border-t border-line pt-3.5 text-sm text-ink">
          <span aria-hidden="true">📍</span>
          <span className="min-w-0 wrap-break-word">
            <strong className="font-bold">{event.location.locality.name}</strong>
            {event.location.formatted_address && <span className="text-ink-soft"> · {event.location.formatted_address}</span>}
          </span>
        </p>
      )}
      {itemsTotal > 0 && (
        <p className="mt-3">
          <span className="inline-block rounded-full bg-primary-soft px-2.75 py-1.5 text-[13px] font-extrabold text-primary-fg">
            <span aria-hidden="true">🎁</span> {itemsTotal} {itemsTotal === 1 ? "rzecz" : "rzeczy"} do wymiany
          </span>
        </p>
      )}
      {children}
      {!ended && (
      <div className="mt-3.5 flex flex-wrap gap-2">
        <AddToCalendarButton
          event={{
            uid: event.id,
            title: event.name,
            occursOn: event.starts_at,
            groupName: event.location?.label ?? event.name,
            url,
          }}
          size="sm"
          direction="down"
        />
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(url);
            onCopyLink();
          }}
          className={`${BTN_GHOST} ${BTN_SM} inline-flex items-center gap-2 whitespace-nowrap`}
        >
          <CopyIcon c="currentColor" />
          Kopiuj link
        </button>
      </div>
      )}
    </section>
  );
}
