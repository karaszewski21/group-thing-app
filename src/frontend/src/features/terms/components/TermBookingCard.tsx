import type { ReactNode } from "react";
import type { PublicTermResponse } from "../../../api/groups";
import { AddToCalendarButton } from "../../../components/shared/AddToCalendarButton";
import { CopyIcon } from "../../../components/shared/appIcons";
import { BTN_GHOST, BTN_SM } from "../../../components/shared/uiStyles";
import { Link } from "../../../routing/navigation";
import { ABOUT_POINTS_PATH } from "../../../routing/paths";
import { formatPrice } from "../../../utils/appHelpers";
import dayjs from "../../../utils/dayjs";

const EYEBROW = "text-xs font-extrabold tracking-[.12em] text-ink-soft uppercase";
const CHIP = "rounded-full px-2.75 py-1.5 text-[13px] font-extrabold";

interface TermBookingCardProps {
  term: PublicTermResponse;
  groupName: string;
  /** Absolute URL of the term page, for the calendar entry and "Kopiuj link". */
  url: string;
  onCopyLink: () => void;
  /** The viewer's actions (sign-up, payment, organizer links, chats). */
  children?: ReactNode;
}

/** "Termin zajęć", the term page's booking card: the date tile, the place,
 * the price, seats and points chips, the viewer's actions passed as
 * `children`, then the calendar and copy-link actions. Its chrome (border,
 * radius) comes from `BookingLayout`, which joins it with the title on a phone.
 * Capacity is informational only: signing up is never blocked. */
export function TermBookingCard({ term, groupName, url, onCopyLink, children }: TermBookingCardProps) {
  const start = dayjs(term.occurs_on);
  const capacity = term.capacity ?? null;
  const attendeeCount = term.attendee_count ?? 0;
  const full = capacity != null && attendeeCount >= capacity;
  const points = term.attendance_points ?? 0;
  const location = term.location ?? null;

  return (
    <section aria-label="Termin zajęć">
      <div className="flex items-center gap-3.5">
        <span
          aria-hidden="true"
          className="flex h-16 w-14 shrink-0 flex-col items-center justify-center rounded-[18px] bg-accent-soft"
        >
          <span className="text-[11px] font-extrabold tracking-widest text-accent-fg uppercase">{start.format("dd")}</span>
          <span className="font-serif text-[26px] leading-none font-extrabold text-ink">{start.format("D")}</span>
        </span>
        <div className="min-w-0">
          <p className={EYEBROW}>Termin zajęć</p>
          <p className="text-base font-bold text-ink first-letter:uppercase">{start.format("dddd, D MMMM YYYY")}</p>
          <p className="text-sm text-ink-soft">godz. {start.format("HH:mm")}</p>
        </div>
      </div>
      {location && (
        <p className="mt-3.5 flex items-start gap-2 border-t border-line pt-3.5 text-sm text-ink">
          <span aria-hidden="true">📍</span>
          <span className="min-w-0 wrap-break-word">
            <strong className="font-bold">{location.locality.name}</strong>
            {location.formatted_address && <span className="text-ink-soft"> · {location.formatted_address}</span>}
          </span>
        </p>
      )}
      {(term.price != null || capacity != null || points > 0) && (
        <ul aria-label="Dla gości" className="mt-3 flex flex-wrap items-center gap-1.5">
          {term.price != null && (
            <li className={`${CHIP} bg-primary-soft text-primary-fg`}>
              <span aria-hidden="true">💳</span> {formatPrice(term.price)}
              {term.payment_url == null && <span className="font-semibold"> · płatność na miejscu</span>}
            </li>
          )}
          {capacity != null && (
            <li className={`${CHIP} ${full ? "bg-cream text-ink-soft" : "bg-teal-soft text-ink"}`}>
              <span aria-hidden="true">👥</span>{" "}
              {full ? `${attendeeCount} z ${capacity} miejsc` : `Wolne miejsca: ${capacity - attendeeCount} z ${capacity}`}
            </li>
          )}
          {points > 0 && (
            <li className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={`${CHIP} bg-lime-soft text-accent-fg`}>
                <span aria-hidden="true">⭐</span> +{points} pkt za obecność
              </span>{" "}
              <Link
                to={ABOUT_POINTS_PATH}
                className="rounded-sm text-[13px] font-bold text-primary-fg underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                Co to są punkty?
              </Link>
            </li>
          )}
        </ul>
      )}
      {full && (
        <p role="status" className="mt-3 rounded-2xl bg-accent-soft px-3.5 py-2.5 text-sm font-bold text-accent-fg">
          <span aria-hidden="true">ⓘ </span>Brak wolnych miejsc
        </p>
      )}
      {children}
      <div className="mt-3.5 flex flex-wrap gap-2 @container">
        <AddToCalendarButton
          event={{ uid: term.id, title: groupName, occursOn: term.occurs_on, groupName, url }}
          size="sm"
          direction="down"
        />
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(url);
            onCopyLink();
          }}
          aria-label="Kopiuj link"
          className={`${BTN_GHOST} ${BTN_SM} inline-flex items-center gap-2 whitespace-nowrap`}
        >
          <CopyIcon c="currentColor" />
          <span className="hidden @xs:inline">Kopiuj link</span>
        </button>
      </div>
    </section>
  );
}
