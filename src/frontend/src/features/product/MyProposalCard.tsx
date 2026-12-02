import { useState } from "react";
import type { ItemMyProposalResponse } from "../../api/itemActions";
import { ConfirmDeleteDialog } from "../../components/shared/ConfirmDeleteDialog";
import { BTN_GHOST, BTN_LG } from "../../components/shared/uiStyles";
import { OfferedItemLink, ProposalContext } from "./SwapProposalList";

const GHOST_ACTION = `${BTN_GHOST} ${BTN_LG} mt-2.5 block w-full text-center text-ink disabled:opacity-60`;
const HINT = "mt-2 text-[13px] text-ink-soft";

interface MyProposalCardProps {
  proposal: ItemMyProposalResponse;
  ownerName: string;
  busy: boolean;
  /** The last withdraw's failure, shown once its dialog is closed. */
  error: string | null;
  /** Resolves to the error to show in the dialog, or `null` on success. */
  onWithdraw: () => Promise<string | null>;
}

/** The viewer's own pending swap proposal: what they offer and where, and
 * „Wycofaj propozycję”, which asks first and stays open on a failure. */
export function MyProposalCard({ proposal, ownerName, busy, error, onWithdraw }: MyProposalCardProps) {
  const [confirming, setConfirming] = useState(false);
  const waiting = ownerName.endsWith(".") ? ownerName : `${ownerName}.`;

  async function confirmWithdraw() {
    const failure = await onWithdraw();
    if (failure !== null) throw new Error(failure);
    setConfirming(false);
  }

  return (
    <div>
      <p className="mt-1.5 text-sm text-ink">
        {"Oferujesz "}
        <OfferedItemLink offer={proposal} />
        {" · "}
        <ProposalContext offer={proposal} />
      </p>
      <p className={HINT}>{`Czekasz na odpowiedź ${waiting} Możesz napisać na czacie.`}</p>
      {proposal.can_withdraw && (
        <button type="button" disabled={busy} onClick={() => setConfirming(true)} className={GHOST_ACTION}>
          Wycofaj propozycję
        </button>
      )}
      {error && !confirming && (
        <p role="alert" className="mt-2 text-xs font-semibold text-danger">
          {error}
        </p>
      )}
      {confirming && (
        <ConfirmDeleteDialog
          title="Wycofać propozycję zamiany?"
          body={`Twoja rzecz „${proposal.offered_product_name}” znów będzie dostępna. ${ownerName} dostanie powiadomienie.`}
          confirmLabel="Wycofaj"
          busyLabel="Wycofywanie…"
          fallbackError="Nie udało się wycofać propozycji"
          onConfirm={confirmWithdraw}
          onClose={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
