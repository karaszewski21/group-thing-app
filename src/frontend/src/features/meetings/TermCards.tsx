import { useState, type ReactNode } from "react";
import { Link } from "../../routing/navigation";
import type { EventResponse } from "../../api/events";
import type { MyPledgeResponse } from "../../api/pledges";
import type { MyTermResponse, NeededItemResponse } from "../../api/terms";
import { useAppData } from "../panel/appDataStore";
import { ConfirmDeleteDialog } from "../../components/shared/ConfirmDeleteDialog";
import { ModalSheet } from "../../components/shared/ModalSheet";
import { TermPlaceLine } from "../../components/shared/TermPlaceLine";
import { CopyIcon, FamilyIcon, PencilIcon } from "../../components/shared/appIcons";
import {
  circleTermPath,
  dayMonth,
  formatPrice,
  termTime,
  type GuestTermCard,
  type TermPlaceLocation,
} from "../../utils/appHelpers";
import dayjs from "../../utils/dayjs";
import { usePublicUrl } from "../../lib/usePublicUrl";
import { termPlaceMapsUrl } from "../../utils/locationLabel";
import { eventEditPath, eventPath, termAttendeesPath, termEditPath } from "../../routing/paths";
import { pluralPl } from "../../utils/plural";
import { meetingWhen, type MeetingWhen } from "./meetingsList";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

const CARD_TONE: Record<MeetingWhen, string> = {
  today: "border-2 border-orange",
  week: "border border-line",
  later: "border border-line",
  past: "border border-line opacity-75",
};
const DATE_TONE: Record<MeetingWhen, string> = {
  today: "bg-orange text-ink",
  week: "bg-primary text-on-primary",
  later: "bg-primary text-on-primary",
  past: "bg-stage text-ink-soft",
};

/** The weekday, day and short month of a meeting, toned by when it is. */
function DateBadge({ occursOn, when }: { occursOn: string; when: MeetingWhen }) {
  const { day, month } = dayMonth(occursOn);
  return (
    <div
      className={`flex h-16 w-14 flex-none flex-col items-center justify-center rounded-[18px] leading-none ${DATE_TONE[when]}`}
    >
      <small className="text-[10.5px] font-extrabold uppercase">{dayjs(occursOn.slice(0, 10)).format("dd")}</small>
      <b className="mt-0.5 font-serif text-[24px] font-extrabold">{day}</b>
      <small className="mt-0.5 text-[10.5px] font-bold">{month}</small>
    </div>
  );
}

const KIND_LABEL = { term: "Spotkanie w grupie", event: "Wydarzenie" } as const;

/** What a row is (a group term or an event) and „Dziś” / „Minęło”. */
function RowChips({ kind, when }: { kind: keyof typeof KIND_LABEL; when: MeetingWhen }) {
  return (
    <div className="mb-1 flex flex-wrap items-center gap-1">
      <span
        className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
          kind === "event" ? "bg-accent-soft text-accent-fg" : "bg-primary-soft text-primary-fg"
        }`}
      >
        {KIND_LABEL[kind]}
      </span>
      {when === "today" && (
        <span className="rounded-full bg-orange px-2.5 py-0.5 text-[11px] font-extrabold text-ink">Dziś</span>
      )}
      {when === "past" && (
        <span className="rounded-full bg-stage px-2.5 py-0.5 text-[11px] font-extrabold text-ink-soft">Minęło</span>
      )}
    </div>
  );
}

/** "godz. 17:00 · opis", or "Bez opisu" when there is neither. */
function TimeAndDescription({ occursOn, description }: { occursOn: string; description: string | null }) {
  const time = termTime(occursOn);
  return (
    <>
      {time && <span className="font-bold text-ink">godz. {time}</span>}
      {time && (description ? " · " : "")}
      {description || (time ? "" : "Bez opisu")}
    </>
  );
}

/** The sign-ups of a led term as a bar linking to its attendees page.
 * Counts come from the terms payload and are `null` for non-organizers —
 * nothing then. */
function SignupSummary({ term }: { term: MyTermResponse }) {
  const attendees = term.attendee_count;
  if (attendees === null) return null;
  const children = term.child_count ?? 0;
  const hasAttendees = attendees > 0;
  const attendeesText = `${attendees} ${pluralPl(attendees, "zapis", "zapisy", "zapisów")}`;
  const childrenText = `${children} ${pluralPl(children, "dziecko", "dzieci", "dzieci")}`;
  const capacity = term.capacity;
  const capacityLabel = capacity === null ? "" : `${attendees}/${capacity} miejsc`;
  const percent = capacity ? Math.min(100, Math.round((attendees / capacity) * 100)) : hasAttendees ? 100 : 0;
  const full = capacity !== null && attendees >= capacity;

  return (
    <Link
      to={termAttendeesPath(term.id)}
      aria-label={`Zapisani na termin: ${
        hasAttendees ? `${attendeesText}, ${childrenText}` : "brak zapisów"
      }${capacityLabel && `, ${capacityLabel}`}`}
      className={`mt-2.5 block rounded-lg text-ink ${FOCUS}`}
    >
      <span className="flex items-center justify-between gap-2 text-[12.5px] font-extrabold">
        <span className="flex min-w-0 items-center gap-1">
          {hasAttendees && (
            <span aria-hidden="true" className="flex flex-none [&>svg]:h-3.5 [&>svg]:w-3.5">
              <FamilyIcon />
            </span>
          )}
          <span className="truncate">
            {hasAttendees ? `${attendeesText} · ${childrenText}` : "Brak zapisów"}
            {capacityLabel && ` · ${capacityLabel}`}
          </span>
        </span>
        <span className="flex-none text-primary-fg">
          Zapisani <span aria-hidden="true">›</span>
        </span>
      </span>
      <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-line">
        <span
          className={`block h-full rounded-full ${full ? "bg-orange" : "bg-primary"}`}
          style={{ width: `${percent}%` }}
        />
      </span>
    </Link>
  );
}

const ACTION_ROW = `flex min-h-13 w-full items-center gap-3 rounded-2xl px-3 text-left text-[15px] font-extrabold text-ink hover:bg-cream ${FOCUS}`;
const ACTION_ICON = "flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-cream text-ink-soft";

/** Copies the absolute link of `href` and toasts; the panel's toast is read
 * only once the sheet is open, so a card renders without the panel data. */
function CopyLinkAction({ label, href, onDone }: { label: string; href: string; onDone: () => void }) {
  const { showToast } = useAppData();
  const publicUrl = usePublicUrl();
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(publicUrl(href));
        showToast("Skopiowano link");
        onDone();
      }}
      className={ACTION_ROW}
    >
      <span aria-hidden="true" className={ACTION_ICON}>
        <CopyIcon />
      </span>
      {label}
    </button>
  );
}

/** The „⋯” of a meeting row and the sheet it opens with the row's actions. */
function MeetingActions({
  title,
  subtitle,
  location,
  copyLabel,
  href,
  children,
}: {
  title: string;
  subtitle: string;
  location: TermPlaceLocation | null;
  /** „Kopiuj link do terminu” or „… do wydarzenia”. */
  copyLabel: string;
  href: string;
  /** The row's own actions, given the sheet's close. */
  children?: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={`Więcej: ${title}`}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={`relative -mt-1 -mr-1 flex h-10 w-10 flex-none items-center justify-center rounded-full text-ink-soft hover:bg-cream hover:text-ink ${FOCUS}`}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className="h-4.5 w-4.5">
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>
      {open && (
        <ModalSheet title={title} subtitle={subtitle} onClose={() => setOpen(false)}>
          <div className="flex flex-col gap-0.5">
            {children?.(() => setOpen(false))}
            <CopyLinkAction label={copyLabel} href={href} onDone={() => setOpen(false)} />
            {location && (
              <a href={termPlaceMapsUrl(location)} target="_blank" rel="noopener noreferrer" className={ACTION_ROW}>
                <span aria-hidden="true" className={ACTION_ICON}>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4.5 w-4.5"
                  >
                    <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
                    <circle cx="12" cy="9.5" r="2.5" />
                  </svg>
                </span>
                <span className="flex-1">Otwórz w Mapach</span>
                <span aria-hidden="true">↗</span>
              </a>
            )}
          </div>
        </ModalSheet>
      )}
    </>
  );
}

/** A row of the meeting sheet linking somewhere: Zapisani, Edytuj. */
function ActionLink({
  to,
  label,
  icon,
  children,
}: {
  to: string;
  label?: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <Link to={to} aria-label={label} className={ACTION_ROW}>
      <span aria-hidden="true" className={ACTION_ICON}>
        {icon}
      </span>
      <span className="flex-1">{children}</span>
      <span aria-hidden="true">›</span>
    </Link>
  );
}

function whenLabel(occursOn: string): string {
  const time = termTime(occursOn);
  const day = dayjs(occursOn.slice(0, 10)).format("dd D MMM");
  return time ? `${day} · ${time}` : day;
}

interface OrganizerTermCardProps {
  term: MyTermResponse;
  neededItems: NeededItemResponse[];
}

/** A led term on the agenda: the circle name links to the public per-term
 * page, the sign-ups bar to the attendees, the needed items show who brings
 * what; Zapisani, Edytuj termin, the copy link and Maps sit behind „⋯”.
 * Guest terms use `SavedTermCard`. */
export function OrganizerTermCard({ term, neededItems }: OrganizerTermCardProps) {
  const href = circleTermPath(term.organizer_slug, term.group_id, term.id);
  const when = meetingWhen(term.occurs_on);

  return (
    <div className={`flex items-start gap-3 rounded-[22px] bg-paper p-3.5 ${CARD_TONE[when]}`}>
      <DateBadge occursOn={term.occurs_on} when={when} />
      <div className="min-w-0 flex-1">
        <RowChips kind="term" when={when} />
        <Link to={href} className="text-base font-bold text-ink hover:underline">
          {term.group_name}
        </Link>
        <p className="mt-0.5 text-sm text-ink-soft">
          <TimeAndDescription occursOn={term.occurs_on} description={term.description} />
        </p>
        <TermPlaceLine location={term.location} capacity={null} withMapLink={false} className="mt-1.5" />
        <SignupSummary term={term} />
        {neededItems.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-extrabold text-ink">Potrzebne:</span>
            {neededItems.map((ni) => (
              <span
                key={ni.id}
                title={ni.claimed ? "Ktoś zadeklarował, że to przyniesie" : undefined}
                className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                  ni.claimed ? "bg-primary-soft text-primary-fg" : "border-[1.5px] border-dashed border-orange text-ink"
                }`}
              >
                {ni.claimed ? "✓ " : ""}
                {ni.name}
              </span>
            ))}
          </div>
        )}
      </div>
      <MeetingActions
        title={term.group_name}
        subtitle={whenLabel(term.occurs_on)}
        location={term.location}
        copyLabel="Kopiuj link do terminu"
        href={href}
      >
        {() => (
          <>
            {term.attendee_count !== null && (
              <ActionLink to={termAttendeesPath(term.id)} icon={<FamilyIcon />}>
                Zapisani
                {term.capacity !== null && (
                  <span className="font-semibold text-ink-soft">
                    {" "}
                    · {term.attendee_count} z {term.capacity}
                  </span>
                )}
              </ActionLink>
            )}
            <ActionLink to={termEditPath(term.id)} label="Edytuj termin" icon={<PencilIcon />}>
              Edytuj termin
            </ActionLink>
          </>
        )}
      </MeetingActions>
    </div>
  );
}

/** An event the caller created or signed up for: its name links to the
 * event page; the copy link, Maps and, unless `editable` is false, the edit
 * page sit behind „⋯”, as on `OrganizerTermCard`. */
export function EventCard({ event, editable = true }: { event: EventResponse; editable?: boolean }) {
  const href = eventPath(event.author_slug, event.id);
  const end = event.ends_at ? termTime(event.ends_at) : "";
  const when = meetingWhen(event.starts_at);
  return (
    <div className={`flex items-start gap-3 rounded-[22px] bg-paper p-3.5 ${CARD_TONE[when]}`}>
      <DateBadge occursOn={event.starts_at} when={when} />
      <div className="min-w-0 flex-1">
        <RowChips kind="event" when={when} />
        <h3 className="text-base font-bold wrap-break-word text-ink">
          <Link to={href} className="hover:underline">
            {event.name}
          </Link>
        </h3>
        <p className="mt-0.5 text-sm text-ink-soft">
          <TimeAndDescription occursOn={event.starts_at} description={event.description} />
          {end && <span className="font-bold text-ink"> (do {end})</span>}
        </p>
        <TermPlaceLine location={event.location} capacity={null} withMapLink={false} className="mt-1.5" />
      </div>
      <MeetingActions
        title={event.name}
        subtitle={whenLabel(event.starts_at)}
        location={event.location}
        copyLabel="Kopiuj link do wydarzenia"
        href={href}
      >
        {() =>
          editable && (
            <ActionLink to={eventEditPath(event.id)} label={`Edytuj wydarzenie ${event.name}`} icon={<PencilIcon />}>
              Edytuj wydarzenie
            </ActionLink>
          )
        }
      </MeetingActions>
    </div>
  );
}

interface SavedTermCardProps {
  card: GuestTermCard;
  neededItems: NeededItemResponse[];
  /** The caller's not-withdrawn pledges for this term. */
  pledges: MyPledgeResponse[];
  onWithdrawPledge: (pledgeId: string) => void;
  /** Withdraws the caller's RSVP; without it (or for a membership-only
   * card) the card offers no "Wypisz się". */
  onWithdrawAttendance?: (attendanceId: string) => Promise<void>;
}

const WITHDRAW_BODY = "Znikniesz z listy zapisanych na ten termin.";
const PAID_REFUND_NOTE = "Płatność jest oznaczona jako opłacona — zwrot ustalasz z organizatorem.";

const PAYMENT_BADGE = "mt-2 inline-block rounded-full px-3 py-1 text-[12.5px] font-extrabold";

/** The caller's own payment of an RSVP card; nothing for a free unpaid term
 * or a membership-only card (no status). The pay link stays on the term
 * page: this badge sits inside the card's link. */
function PaymentBadge({ card }: { card: GuestTermCard }) {
  if (card.paymentStatus === "PAID") {
    return (
      <span className={`${PAYMENT_BADGE} bg-primary-soft text-primary-fg`}>
        <span aria-hidden="true">✓</span> Opłacone
      </span>
    );
  }
  if (card.paymentStatus === "UNPAID" && card.price != null) {
    return <span className={`${PAYMENT_BADGE} bg-orange text-ink`}>Do zapłaty {formatPrice(card.price)}</span>;
  }
  return null;
}

/** A "Biorę udział" row (an RSVP, a family circle's term or a term the
 * caller pledged something for). The term part links to the public term
 * page, so its place line carries no Maps link of its own (no nested
 * anchors); the pledges sit under it with their own "Rezygnuję" buttons;
 * the copy link, Maps and "Wypisz się" (on an RSVP, confirmed in a dialog,
 * with a refund note once the attendance is paid) sit behind „⋯”. */
export function SavedTermCard({
  card,
  neededItems,
  pledges,
  onWithdrawPledge,
  onWithdrawAttendance,
}: SavedTermCardProps) {
  const [confirmingWithdraw, setConfirmingWithdraw] = useState(false);
  const { attendanceId } = card;
  const when = meetingWhen(card.occursOn);

  return (
    <div className={`rounded-[22px] bg-paper transition-colors hover:border-line-strong ${CARD_TONE[when]}`}>
      <div className="flex items-start gap-3 p-3.5">
        <Link to={card.href} className={`flex min-w-0 flex-1 items-start gap-3 rounded-2xl ${FOCUS}`}>
          <DateBadge occursOn={card.occursOn} when={when} />
          <div className="min-w-0 flex-1">
            <RowChips kind="term" when={when} />
            <h4 className="text-base font-bold text-ink">{card.groupName}</h4>
            <small className="mt-0.5 block text-sm text-ink-soft">
              <TimeAndDescription occursOn={card.occursOn} description={card.description} />
            </small>
            <TermPlaceLine
              location={card.location}
              capacity={card.capacity}
              attendeeCount={card.attendeeCount}
              withMapLink={false}
              className="mt-1.5"
            />
            <PaymentBadge card={card} />
            {neededItems.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {neededItems.map((ni) => (
                  <span
                    key={ni.id}
                    className="rounded-full border-[1.5px] border-dashed border-orange px-2.5 py-0.5 text-xs font-extrabold text-ink"
                  >
                    {ni.name}
                  </span>
                ))}
              </div>
            )}
          </div>
        </Link>
        <MeetingActions
          title={card.groupName}
          subtitle={whenLabel(card.occursOn)}
          location={card.location}
          copyLabel="Kopiuj link do terminu"
          href={card.href}
        >
          {(close) =>
            attendanceId &&
            onWithdrawAttendance && (
              <button
                type="button"
                onClick={() => {
                  close();
                  setConfirmingWithdraw(true);
                }}
                aria-label={`Wypisz się z terminu: ${card.groupName}`}
                className={`${ACTION_ROW} text-danger hover:bg-danger-soft`}
              >
                <span aria-hidden="true" className={`${ACTION_ICON} bg-danger-soft text-danger`}>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    className="h-4 w-4"
                  >
                    <path d="M6 6l12 12" />
                    <path d="M18 6L6 18" />
                  </svg>
                </span>
                Wypisz się
              </button>
            )
          }
        </MeetingActions>
      </div>
      {pledges.length > 0 && (
        <div className="mx-3.5 mb-3 rounded-2xl bg-cream px-3 py-2">
          <p className="text-xs font-extrabold tracking-[.14em] text-ink-soft uppercase">Przynosisz</p>
          <ul className="mt-1.5 flex flex-col gap-1.5">
            {pledges.map((p) => (
              <li key={p.pledge_id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 text-sm font-bold wrap-break-word text-ink">
                  {p.item_name}
                  {p.item_description ? ` — ${p.item_description}` : ""}
                </span>
                <button
                  type="button"
                  onClick={() => onWithdrawPledge(p.pledge_id)}
                  aria-label={`Rezygnuję z przyniesienia: ${p.item_name}`}
                  className="min-h-9 flex-none rounded-full px-3 text-xs font-extrabold text-danger hover:bg-paper"
                >
                  Rezygnuję
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {confirmingWithdraw && attendanceId && onWithdrawAttendance && (
        <ConfirmDeleteDialog
          title="Wypisać się z terminu?"
          body={card.paymentStatus === "PAID" ? `${WITHDRAW_BODY} ${PAID_REFUND_NOTE}` : WITHDRAW_BODY}
          confirmLabel="Wypisz się"
          tone="primary"
          busyLabel="Wypisywanie…"
          fallbackError="Nie udało się wypisać. Spróbuj ponownie."
          onConfirm={async () => {
            await onWithdrawAttendance(attendanceId);
            setConfirmingWithdraw(false);
          }}
          onClose={() => setConfirmingWithdraw(false)}
        />
      )}
    </div>
  );
}
