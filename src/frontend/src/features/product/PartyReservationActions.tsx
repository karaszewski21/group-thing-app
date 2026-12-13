import { useState } from "react";
import type { ItemPartyReservationResponse } from "../../api/itemActions";
import { ConfirmDeleteDialog } from "../../components/shared/ConfirmDeleteDialog";
import { BTN_GHOST, BTN_LG, BTN_PRIMARY } from "../../components/shared/uiStyles";
import { useOpenAndNavigate } from "../../hooks/useOpenAndNavigate";
import { useReservationSettlement } from "../../hooks/useReservationSettlement";

const PRIMARY_ACTION = `${BTN_PRIMARY} ${BTN_LG} mt-2.5 block w-full text-center`;
const GHOST_ACTION = `${BTN_GHOST} ${BTN_LG} mt-2.5 block w-full text-center text-ink`;
const CHAT_ACTION = `${BTN_GHOST} ${BTN_LG} mt-2.5 block w-full border-primary text-center text-primary-fg disabled:opacity-60`;
const HINT = "mt-2 text-[13px] text-ink-soft";

/** The hint for a party who has no button to press yet. */
function waitingHint(party: ItemPartyReservationResponse, receiverName: string): string | null {
  if (!party.can_confirm && !party.can_cancel) return party.personal_pickup ? null : "Potwierdzicie po terminie.";
  if (party.reservation_type === "POINTS" && party.role === "GIVER") {
    return `Potwierdza tylko kupujący. Możesz anulować — punkty wrócą do ${receiverName}.`;
  }
  if (party.reservation_type === "GIFT" && party.role === "GIVER" && !party.can_confirm) {
    return `Przekazanie potwierdza ${receiverName}, gdy odbierze rzecz.`;
  }
  return null;
}

interface PartyReservationActionsProps {
  party: ItemPartyReservationResponse;
  /** The other party's label from the item status, when the server sends one. */
  counterpartyName: string | null;
  refetch: () => Promise<void>;
  /** The owner's item: set only on the owner's view, where the giving
   * party gets „Napisz do odbiorcy” (the ITEM chat with this reservation). */
  ownerItemId?: string;
}

/** Settling the caller's reservation on the item page: confirm/cancel the
 * hand-over (pending swap proposals have their own list and card). The
 * buttons follow the server's `can_*` flags; cancelling asks first, and
 * that dialog closes only on success — a failure stays inline in it (the card
 * shows the same error once the dialog is closed). The seller of a POINTS
 * item sees who holds how many points and can only cancel; the buyer
 * confirms the pickup. The settlement hook reloads the caller's
 * points after a confirm or cancel. The owner giving the item can write to
 * the receiver; a failed open shows inline. */
export function PartyReservationActions({ party, counterpartyName, refetch, ownerItemId }: PartyReservationActionsProps) {
  const settlement = useReservationSettlement(refetch);
  const chat = useOpenAndNavigate();
  const [confirming, setConfirming] = useState(false);
  const { busy, error, success } = settlement;

  const reservationId = party.reservation_id;
  const isPoints = party.reservation_type === "POINTS";
  const buyerName = counterpartyName ?? (isPoints ? "kupującego" : "odbiorca");
  const hint = waitingHint(party, buyerName);

  async function settleInDialog(action: () => Promise<string | null>) {
    const failure = await action();
    if (failure !== null) throw new Error(failure);
    setConfirming(false);
  }

  return (
    <div>
      {isPoints && party.role === "GIVER" && party.held_points !== null && (
        <p className="mt-1.5 flex items-center gap-3 rounded-2xl border border-line bg-cream px-3.5 py-3 text-sm text-ink">
          <span className="min-w-0 wrap-break-word">{`Zarezerwowane przez ${buyerName}`}</span>
          {" "}
          <span className="sr-only">·</span>{" "}
          <span className="ml-auto flex-none rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-extrabold text-accent-fg">
            {`${party.held_points} pkt zablokowane`}
          </span>
        </p>
      )}
      {ownerItemId !== undefined && party.role === "GIVER" && (
        <button
          type="button"
          disabled={chat.busy}
          onClick={() => void chat.open({ kind: "ITEM", id: ownerItemId, reservationId })}
          className={CHAT_ACTION}
        >
          <span aria-hidden="true">💬</span> Napisz do odbiorcy
        </button>
      )}
      {party.can_confirm && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void settlement.confirm(reservationId)}
          className={PRIMARY_ACTION}
        >
          {isPoints ? "Potwierdź odbiór" : "Potwierdzam przekazanie"}
        </button>
      )}
      {party.can_cancel && (
        <button type="button" disabled={busy} onClick={() => setConfirming(true)} className={GHOST_ACTION}>
          Anuluj rezerwację
        </button>
      )}
      {hint && <p className={HINT}>{hint}</p>}
      {success && (
        <p role="status" className="mt-2 text-[13px] font-bold text-primary-fg">
          {success}
        </p>
      )}
      {error && !confirming && (
        <p role="alert" className="mt-2 text-xs font-semibold text-danger">
          {error}
        </p>
      )}
      {chat.error && (
        <p role="alert" className="mt-2 text-xs font-semibold text-danger">
          {chat.error}
        </p>
      )}
      {confirming && (
        <ConfirmDeleteDialog
          title="Anulować rezerwację?"
          body={
            isPoints
              ? `Rzecz znów będzie dostępna dla innych, a zablokowane punkty wrócą do ${party.role === "GIVER" ? buyerName : "Ciebie"}.`
              : "Rzecz znów będzie dostępna dla innych."
          }
          confirmLabel="Tak, anuluj"
          busyLabel="Anulowanie…"
          fallbackError="Nie udało się anulować rezerwacji"
          onConfirm={() => settleInDialog(() => settlement.cancel(reservationId))}
          onClose={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
