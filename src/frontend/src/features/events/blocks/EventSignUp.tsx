"use client";

import { ConfirmDeleteDialog } from "../../../components/shared/ConfirmDeleteDialog";
import { SignUpFooter } from "../../../components/shared/SignUpFooter";
import { Link, useAppNavigate } from "../../../routing/navigation";
import { eventEditPath, viewPath } from "../../../routing/paths";
import { EventDeleteButton } from "../components/EventDeleteButton";
import { useEventPage } from "../EventPageContext";
import { eventOrganizerSegment } from "../eventViewModel";
import { useEventSignUp } from "../hooks/useEventSignUp";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const STATUS = "mt-4 rounded-2xl px-3.5 py-2.5 text-sm font-extrabold";
const LINK_OUTLINE = `flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full border-[1.5px] border-line bg-paper px-3 text-[13.5px] font-extrabold text-ink hover:border-line-strong ${FOCUS}`;

/** The booking card's main action, by who is looking: the author's open
 * reservations, the edit form and the guarded delete, an attendee's way to add an item to
 * exchange (withdrawing as a quiet link behind a confirmation), a visitor's
 * "Zapisz się"; once the event has ended, only a notice and the organizer's
 * page. */
export function EventSignUp() {
  const { view, actions, isLoggedIn, showToast } = useEventPage();
  const signUp = useEventSignUp({ signUp: actions.signUp, withdraw: actions.withdraw, showToast });
  const navigate = useAppNavigate();
  if (view.kind === "refreshing") return null;
  const { event } = view;

  if (event.has_ended) {
    const organizer = eventOrganizerSegment(event);
    return (
      <>
        <p role="status" className={`${STATUS} bg-cream text-ink-soft`}>
          Wydarzenie się zakończyło
        </p>
        {organizer && (
          <Link to={`/${organizer}`} className={`mt-2.5 ${LINK_OUTLINE}`}>
            Strona organizatora <span aria-hidden="true">→</span>
          </Link>
        )}
      </>
    );
  }

  if (view.kind === "author") {
    const open = event.open_reservations;
    return (
      <>
        <p className={`${STATUS} bg-accent-soft text-accent-fg`}>To Twoje wydarzenie</p>
        {open && open.total > 0 && (
          <p className="mt-2.5 rounded-2xl border-[1.5px] border-accent-soft bg-paper px-3.5 py-2.5 text-sm text-ink">
            <b>Otwarte rezerwacje · {open.total}</b>
            {open.swaps > 0 && <span className="text-ink-soft"> · w tym zamiany: {open.swaps}</span>}
            <span className="block text-[12.5px] text-ink-soft">Potwierdzicie je na miejscu.</span>
          </p>
        )}
        <Link to={eventEditPath(event.id)} className={`mt-2.5 ${LINK_OUTLINE}`}>
          <span aria-hidden="true">✏️</span> Edytuj wydarzenie
        </Link>
        <EventDeleteButton
          event={event}
          onDelete={async () => {
            await actions.remove();
            navigate(viewPath("meetings"));
          }}
        />
      </>
    );
  }

  if (view.kind === "visitor") {
    return (
      <>
        <SignUpFooter
          placement="inline"
          variant="signUp"
          isLoggedIn={isLoggedIn}
          authMessage="Zapisy na wydarzenie wymagają konta. Zaloguj się albo załóż konto — zostaniesz na tej stronie."
          onSignUp={signUp.signUp}
        />
        <p className="mt-2 text-center text-[12.5px] text-ink-soft">
          Po zapisaniu się pokażesz, co przyniesiesz do wymiany.
        </p>
      </>
    );
  }

  return (
    <>
      <p className={`${STATUS} bg-primary-soft text-primary-fg`}>
        <span aria-hidden="true">✓ </span>Jesteś zapisany(-a)
      </p>
      <Link
        to={viewPath("add/product")}
        className={`mt-2.5 flex min-h-12 items-center justify-center rounded-full bg-primary px-5 text-[15px] font-extrabold text-on-primary ${FOCUS}`}
      >
        ＋ Dodaj rzecz do wymiany
      </Link>
      <button
        type="button"
        onClick={signUp.openWithdraw}
        className={`mx-auto mt-2 block min-h-11 rounded-full px-4 text-[13.5px] font-extrabold text-ink-soft underline ${FOCUS}`}
      >
        Wypisz się
      </button>
      {signUp.confirmingWithdraw && (
        <ConfirmDeleteDialog
          title="Wypisać się z wydarzenia?"
          body="Znikniesz z listy zapisanych i stracisz dostęp do czatu wydarzenia."
          confirmLabel="Wypisz się"
          tone="primary"
          busyLabel="Wypisywanie…"
          fallbackError="Nie udało się wypisać. Spróbuj ponownie."
          onConfirm={signUp.confirmWithdraw}
          onClose={signUp.closeWithdraw}
        />
      )}
    </>
  );
}
