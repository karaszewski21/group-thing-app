"use client";

import { SignUpFooter } from "../../../components/shared/SignUpFooter";
import { Link } from "../../../routing/navigation";
import { groupTermsPath, termAttendeesPath, termEditPath } from "../../../routing/paths";
import { useTermSignUp } from "../hooks/useTermSignUp";
import { RsvpDialogLoggedIn } from "../modals/RsvpDialogLoggedIn";
import { useTermPage } from "../TermPageContext";

const STATUS = "mt-4 rounded-2xl px-3.5 py-2.5 text-sm font-extrabold";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
const LINK_OUTLINE = `flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full border-[1.5px] border-line bg-paper px-3 text-[13.5px] font-extrabold text-ink hover:border-line-strong ${FOCUS}`;

/** The booking card's main action, by who is looking. The organizer gets
 * the attendee list (with presence) and the term's edit form. An active
 * attendee sees that they are signed up and, when the term has a price or
 * they already paid, their payment state (withdrawing stays in "Moje
 * zajęcia"). Everyone else gets "Zapisz się" with its RSVP dialog, plus a
 * way to the group's other terms once no places remain. Nothing without a
 * term. */
export function TermSignUp() {
  const { view, isLoggedIn, displayName, refetch, showToast } = useTermPage();
  const { group, isAttending, isOrganizer, paymentStatus } = view;
  const term = group.term;
  const signUp = useTermSignUp({
    refetch,
    showToast,
    groupId: group.id,
    termId: term?.id ?? null,
    displayName,
  });
  if (!term) return null;

  if (isOrganizer) {
    const count = term.attendee_count ?? 0;
    return (
      <>
        <p className={`${STATUS} bg-accent-soft text-accent-fg`}>Prowadzisz ten termin</p>
        <Link
          to={termAttendeesPath(term.id)}
          className={`mt-2.5 flex min-h-13 items-center justify-center rounded-full bg-primary px-5 text-base font-extrabold text-on-primary ${FOCUS}`}
        >
          Zapisani i obecność{count > 0 ? ` · ${count}` : ""}
        </Link>
        <Link to={termEditPath(term.id)} className={`mt-2 ${LINK_OUTLINE}`}>
          <span aria-hidden="true">✏️</span> Edytuj termin
        </Link>
      </>
    );
  }

  if (isAttending) {
    const showPayment = paymentStatus != null && (term.price != null || paymentStatus === "PAID");
    return (
      <>
        <p className={`${STATUS} bg-primary-soft text-primary-fg`}>
          <span aria-hidden="true">✓ </span>Jesteś zapisany(-a)
        </p>
        {showPayment && (
          <SignUpFooter
            placement="inline"
            variant="payment"
            price={term.price}
            paymentUrl={term.payment_url}
            status={paymentStatus}
          />
        )}
      </>
    );
  }

  const full = term.capacity != null && (term.attendee_count ?? 0) >= term.capacity;
  return (
    <>
      <SignUpFooter
        placement="inline"
        variant="signUp"
        isLoggedIn={isLoggedIn}
        authMessage="Zapisy na zajęcia wymagają konta. Zaloguj się albo załóż konto — zostaniesz na tej stronie."
        onSignUp={signUp.signUp}
      />
      {term.price != null && term.payment_url != null && (
        <p className="mt-2 text-center text-[12.5px] text-ink-soft">Płatność online po zapisaniu się.</p>
      )}
      {full && group.organizer_slug && (
        <Link to={groupTermsPath(group.organizer_slug, group.id)} className={`mt-2.5 ${LINK_OUTLINE}`}>
          Inne terminy grupy <span aria-hidden="true">→</span>
        </Link>
      )}
      {signUp.dialogOpen && isLoggedIn && (
        <RsvpDialogLoggedIn
          groupId={group.id}
          termId={term.id}
          displayName={displayName}
          price={term.price}
          paymentUrl={term.payment_url}
          onClose={signUp.closeDialog}
          onSubmitted={signUp.handleSubmitted}
        />
      )}
    </>
  );
}
