import { Fragment } from "react";
import type { ExchangeMode, ReservedByResponse } from "../../api/groups";
import { EXCHANGE_MODE_TONE, INTENT_LABELS } from "../../features/terms/components/termLabels";
import { pluralPl } from "../../utils/plural";

const PILL_SIZE = {
  sm: "px-2 py-0.5 text-[11px]",
  md: "px-2.5 py-1 text-xs",
} as const;

/** A POINTS price as seen „60 pkt” and read „Za punkty: 60 pkt”. */
export function PointsPriceLabel({ price }: { price: number }) {
  return (
    <>
      <span className="sr-only">Za punkty:</span>
      {" "}
      {price} pkt
    </>
  );
}

function reservedLabel({ by_name, by_me }: ReservedByResponse): string {
  if (by_me) return "Zarezerwowana · przez Ciebie";
  return by_name ? `Zarezerwowana · przez ${by_name}` : "Zarezerwowana";
}

/** The dark „⭐ Wyróżnione” mark of an item its owner featured, the ⭐ hidden
 * from assistive tech. */
export function FeaturedLabel() {
  return (
    <>
      <span aria-hidden="true">⭐</span>
      {" "}
      Wyróżnione
    </>
  );
}

/** An item's text pills: first the dark „⭐ Wyróżnione” when `featured`,
 * then the owner's intent per offered mode ("Chcę oddać" / "Chcę się
 * zamienić" / "Za punkty", or the `pointsPrice` as „N pkt” when the server
 * sends one) in its exchange-mode tone, then, while reserved, a
 * teal "Zarezerwowana" pill naming the reserver when the server sends one,
 * then „Twoja propozycja” when the viewer proposed a swap and a teal
 * „N propozycji zamiany” while `pendingProposals` > 0.
 * A `reservedCaption` marks the item reserved and replaces that text.
 * `md` is the product page header size. */
export function ItemTileBadges({
  featured = false,
  modes,
  reservation = null,
  reservedCaption,
  pointsPrice = null,
  pendingProposals = 0,
  proposedByMe = false,
  size = "sm",
}: {
  featured?: boolean;
  modes: readonly ExchangeMode[];
  reservation?: ReservedByResponse | null;
  /** A POINTS listing's price; `null` (term listings) shows „Za punkty”. */
  pointsPrice?: number | null;
  reservedCaption?: string;
  /** The listing's pending swap proposals; none shows no pill. */
  pendingProposals?: number;
  /** The viewer has a pending swap proposal on it. */
  proposedByMe?: boolean;
  size?: keyof typeof PILL_SIZE;
}) {
  const reservedText = reservedCaption ?? (reservation ? reservedLabel(reservation) : null);
  const proposalsText =
    pendingProposals > 0
      ? `${pendingProposals} ${pluralPl(pendingProposals, "propozycja zamiany", "propozycje zamiany", "propozycji zamiany")}`
      : null;
  if (!featured && modes.length === 0 && reservedText === null && !proposedByMe && proposalsText === null) return null;
  const leading = featured || modes.length > 0 || reservedText !== null;
  const pill = `rounded-full font-extrabold ${PILL_SIZE[size]}`;
  return (
    <span className="flex flex-wrap gap-1">
      {featured && (
        <span className={`${pill} bg-ink text-on-ink`}>
          <FeaturedLabel />
        </span>
      )}
      {modes.map((mode, index) => (
        <Fragment key={mode}>
          {(index > 0 || featured) && " "}
          <span className={`${pill} ${EXCHANGE_MODE_TONE[mode]}`}>
            {mode === "POINTS" && pointsPrice !== null ? <PointsPriceLabel price={pointsPrice} /> : INTENT_LABELS[mode]}
          </span>
        </Fragment>
      ))}
      {reservedText !== null && (
        <>
          {(modes.length > 0 || featured) && " "}
          <span className={`${pill} bg-teal-soft text-ink`}>{reservedText}</span>
        </>
      )}
      {proposedByMe && (
        <>
          {leading && " "}
          <span className={`${pill} bg-primary-soft text-primary-fg`}>Twoja propozycja</span>
        </>
      )}
      {proposalsText !== null && (
        <>
          {(leading || proposedByMe) && " "}
          <span className={`${pill} bg-teal-soft text-ink`}>{proposalsText}</span>
        </>
      )}
    </span>
  );
}
