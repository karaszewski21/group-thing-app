import { useId, useState } from "react";
import type { EventDetailResponse } from "../../../api/events";
import { ConfirmDeleteDialog } from "../../../components/shared/ConfirmDeleteDialog";
import dayjs from "../../../utils/dayjs";
import { pluralPl } from "../../../utils/plural";

const DELETE_BUTTON =
  "mx-auto mt-2 block min-h-11 rounded-full px-4 text-[13.5px] font-extrabold text-danger underline aria-disabled:cursor-not-allowed aria-disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

function openReservationsWarning(total: number, swaps: number): string {
  const verb = pluralPl(total, "jest", "są", "jest");
  const reservations = pluralPl(total, "otwarta rezerwacja", "otwarte rezerwacje", "otwartych rezerwacji");
  const swapNote = swaps > 0 ? ` (w tym ${swaps} ${pluralPl(swaps, "zamiana", "zamiany", "zamian")})` : "";
  return (
    `Na tym wydarzeniu ${verb} ${total} ${reservations}${swapNote}. ` +
    "Usunięcie je anuluje — rzeczy wrócą do właścicieli, a obie strony dostaną powiadomienie."
  );
}

/** The author's "Usuń": allowed while nobody is signed up and, once the event
 * has started, no reservation is open (a blocked delete stays focusable and
 * explains why). Before the start, deleting cancels open reservations. */
export function EventDeleteButton({
  event,
  onDelete,
}: {
  event: EventDetailResponse;
  /** Rejects with the message the confirm dialog shows. */
  onDelete: () => Promise<void>;
}) {
  const hintId = useId();
  const [confirming, setConfirming] = useState(false);
  const openReservations = event.open_reservations?.total ?? 0;
  const hasAttendees = event.attendee_count > 0;
  // `starts_at` is naive Warsaw wall-clock, compared as browser-local time.
  const startedWithReservations = openReservations > 0 && !dayjs().isBefore(dayjs(event.starts_at));
  const blocked = hasAttendees || startedWithReservations;

  return (
    <>
      <button
        type="button"
        aria-disabled={blocked || undefined}
        aria-describedby={blocked ? hintId : undefined}
        aria-haspopup="dialog"
        onClick={(e) => {
          if (blocked) return;
          // Safari does not focus a clicked button; the dialog returns focus to it.
          e.currentTarget.focus();
          setConfirming(true);
        }}
        className={DELETE_BUTTON}
      >
        Usuń
      </button>
      {blocked && (
        <p id={hintId} className="mt-1 text-center text-xs text-ink-soft">
          {hasAttendees
            ? `Nie można usunąć — ${pluralPl(event.attendee_count, "zapisała", "zapisały", "zapisało")} się już ${event.attendee_count} ${pluralPl(event.attendee_count, "osoba", "osoby", "osób")}.`
            : "Nie można usunąć — wydarzenie się rozpoczęło i ma otwarte rezerwacje"}
        </p>
      )}
      {confirming && (
        <ConfirmDeleteDialog
          title="Usunąć wydarzenie?"
          body={
            openReservations > 0
              ? openReservationsWarning(openReservations, event.open_reservations?.swaps ?? 0)
              : `„${event.name}” zniknie razem z banerem. Tej operacji nie można cofnąć.`
          }
          confirmLabel={openReservations > 0 ? "Usuń i anuluj rezerwacje" : "Usuń wydarzenie"}
          fallbackError="Nie udało się usunąć wydarzenia. Spróbuj ponownie."
          onConfirm={onDelete}
          onClose={() => setConfirming(false)}
        />
      )}
    </>
  );
}
