import { useState } from "react";
import type { SwapProposalOfferResponse } from "../../api/termItemListings";
import { ConfirmDeleteDialog } from "../../components/shared/ConfirmDeleteDialog";
import { BTN_GHOST, BTN_LG, BTN_PRIMARY } from "../../components/shared/uiStyles";
import { useOpenAndNavigate } from "../../hooks/useOpenAndNavigate";
import { Link } from "../../routing/navigation";
import dayjs from "../../utils/dayjs";

const OFFER_LINK =
  "font-bold text-primary-fg underline underline-offset-2 wrap-break-word focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/** Where a swap proposal would happen: „termin 14 grudnia, Krąg”,
 * „wydarzenie 14 grudnia, Jarmark” or „odbiór osobisty”. */
export function ProposalContext({ offer }: { offer: SwapProposalOfferResponse }) {
  if (offer.context_kind === "PERSONAL") return <>odbiór osobisty</>;
  const kind = offer.context_kind === "EVENT" ? "wydarzenie" : "termin";
  const day = offer.occurs_at === null ? null : dayjs(offer.occurs_at).format("D MMMM");
  const when = day === null ? kind : `${kind} ${day}`;
  return <>{offer.context_name ? `${when}, ${offer.context_name}` : when}</>;
}

/** The offered item's name, linked to its page. */
export function OfferedItemLink({ offer }: { offer: SwapProposalOfferResponse }) {
  return (
    <Link to={offer.offered_item_path} className={OFFER_LINK}>
      {offer.offered_product_name}
    </Link>
  );
}

interface SwapProposalListProps {
  /** The owner's item, whose ITEM chat „Napisz” opens with one proposer. */
  itemId: string;
  proposals: SwapProposalOfferResponse[];
  busy: boolean;
  /** The last accept's failure; a failed reject stays inside its dialog. */
  error: string | null;
  onAccept: (offer: SwapProposalOfferResponse) => void;
  /** Resolves to the error to show in the dialog, or `null` on success. */
  onReject: (offer: SwapProposalOfferResponse) => Promise<string | null>;
}

/** The owner's pending swap proposals, oldest first: each offered item
 * linked, who offers it and where, with „Przyjmij” and „Odrzuć” (which asks
 * first). Accepting one rejects the rest, which the footnote says when there
 * are several. The settlement lives with the page, so its feedback outlives
 * this list. „Napisz” opens the ITEM chat with that proposer. */
export function SwapProposalList({ itemId, proposals, busy, error, onAccept, onReject }: SwapProposalListProps) {
  const [rejecting, setRejecting] = useState<SwapProposalOfferResponse | null>(null);
  const chat = useOpenAndNavigate();

  async function confirmReject(offer: SwapProposalOfferResponse) {
    const failure = await onReject(offer);
    if (failure !== null) throw new Error(failure);
    setRejecting(null);
  }

  return (
    <div>
      <ul className="mt-1.5 divide-y divide-line">
        {proposals.map((offer) => (
          <li key={offer.id} className="flex flex-wrap items-center justify-between gap-2.5 py-3">
            <div className="min-w-0 flex-1">
              <OfferedItemLink offer={offer} />
              <p className="mt-0.5 text-[13px] text-ink-soft">
                {`${offer.proposer_display_name} · `}
                <ProposalContext offer={offer} />
              </p>
            </div>
            <div className="flex flex-none flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => onAccept(offer)} className={`${BTN_PRIMARY} ${BTN_LG} min-h-10`}>
                Przyjmij
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setRejecting(offer)}
                className={`${BTN_GHOST} ${BTN_LG} min-h-10 text-ink disabled:opacity-60`}
              >
                Odrzuć
              </button>
              <button
                type="button"
                disabled={chat.busy}
                aria-label={`Napisz do ${offer.proposer_display_name}`}
                onClick={() => void chat.open({ kind: "ITEM", id: itemId, proposalId: offer.id })}
                className={`${BTN_GHOST} ${BTN_LG} min-h-10 border-primary text-primary-fg disabled:opacity-60`}
              >
                <span aria-hidden="true">💬</span> Napisz
              </button>
            </div>
          </li>
        ))}
      </ul>
      {proposals.length > 1 && (
        <p className="mt-2 text-[13px] text-ink-soft">
          Przyjmij jedną — pozostałe odrzucimy automatycznie i powiadomimy te osoby.
        </p>
      )}
      {error && rejecting === null && (
        <p role="alert" className="mt-2 text-xs font-semibold text-danger">
          {error}
        </p>
      )}
      {chat.error && (
        <p role="alert" className="mt-2 text-xs font-semibold text-danger">
          {chat.error}
        </p>
      )}
      {rejecting && (
        <ConfirmDeleteDialog
          title="Odrzucić propozycję zamiany?"
          body={`${rejecting.proposer_display_name} proponuje „${rejecting.offered_product_name}”. Osoba proponująca zamianę dostanie powiadomienie, a jej rzecz się odblokuje.`}
          confirmLabel="Odrzuć"
          busyLabel="Odrzucanie…"
          fallbackError="Nie udało się odrzucić propozycji"
          onConfirm={() => confirmReject(rejecting)}
          onClose={() => setRejecting(null)}
        />
      )}
    </div>
  );
}
