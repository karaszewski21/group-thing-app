import { CalendarDays, ChevronRight, MapPin, Package } from "lucide-react";
import { useState } from "react";
import { Link } from "../../routing/navigation";
import { viewPath } from "../../routing/paths";
import type { MyReservationResponse } from "../../api/reservations";
import { useMyReservations } from "../../hooks/useMyReservations";
import { useReservationSettlement } from "../../hooks/useReservationSettlement";
import { ConfirmDeleteDialog } from "../../components/shared/ConfirmDeleteDialog";
import dayjs from "../../utils/dayjs";
import { SafeImage } from "../product/ItemGallery";
import { AccountEmptyState, AccountSubPageHeader } from "../account/AccountSubPageHeader";
import { ACCOUNT_PRIMARY_BUTTON, ACCOUNT_SECTION_LABEL, FOCUS_RING } from "../account/accountPageStyles";

const MODE_LABEL: Record<MyReservationResponse["mode"], string> = {
  GIFT: "Za darmo",
  SWAP: "Zamiana",
  POINTS: "Za punkty",
};

const MODE_TONE: Record<MyReservationResponse["mode"], string> = {
  GIFT: "bg-primary-soft text-primary-fg",
  SWAP: "bg-accent-soft text-accent-fg",
  POINTS: "bg-orange text-ink",
};

const STATUS_LABEL: Record<Exclude<MyReservationResponse["status"], "PROPOSED">, string> = {
  PENDING: "Czeka na potwierdzenie",
  CONFIRMED: "Potwierdzone",
};

const INTRO = "Rzeczy, które do Ciebie trafią. Odbiór i rozmowa są na stronie rzeczy.";
const PILL = "rounded-full px-2.5 py-0.5 text-xs font-extrabold";

/** Where and when the item changes hands: the term's circle or the event,
 * with its date, or a pickup arranged with the owner. */
function pickupLine(reservation: MyReservationResponse): string {
  if (reservation.context_kind === "PERSONAL") return "Odbiór osobisty";
  const when = reservation.occurs_at ? dayjs(reservation.occurs_at).format("ddd D MMM, HH:mm") : null;
  return [reservation.context_name, when].filter(Boolean).join(" · ");
}

interface PendingWithdraw {
  proposalId: string;
  productName: string;
  ownerName: string;
}

/** "Zarezerwowane" (/items/reserved): the items the user is about to
 * receive — their takes and accepted swaps under „Do odbioru”, swap offers
 * still awaiting the owner under „Propozycje zamiany”. Each card opens the
 * item page, which holds the actions; a pending swap offer can also be
 * withdrawn here, with a button in the card's footer, outside its link. The
 * `{" "}` between the card's lines keeps the link's accessible name readable. */
export function ReservedItemsView() {
  const { data: reservations, loading, error, refetch } = useMyReservations();
  const settlement = useReservationSettlement(refetch);
  const [withdrawing, setWithdrawing] = useState<PendingWithdraw | null>(null);
  const [withdrawnName, setWithdrawnName] = useState<string | null>(null);

  async function confirmWithdraw({ proposalId, productName }: PendingWithdraw) {
    const failure = await settlement.withdraw(proposalId);
    if (failure !== null) throw new Error(failure);
    setWithdrawnName(productName);
    setWithdrawing(null);
  }

  const header = <AccountSubPageHeader title="Zarezerwowane" intro={INTRO} />;
  if (loading) {
    return (
      <>
        {header}
        <p className="text-[13px] text-ink-soft">Ładowanie rezerwacji…</p>
      </>
    );
  }
  if (error) {
    return (
      <>
        {header}
        <p role="alert" className="rounded-2xl bg-danger-soft px-3 py-2.5 text-sm text-danger">
          {error}
        </p>
      </>
    );
  }

  const pickups = reservations.filter((reservation) => reservation.status !== "PROPOSED");
  const proposals = reservations.filter((reservation) => reservation.status === "PROPOSED");

  function card(reservation: MyReservationResponse) {
    const proposalId = reservation.proposal_id;
    const Where = reservation.context_kind === "PERSONAL" ? MapPin : CalendarDays;
    return (
      <li
        key={`${reservation.item_id}:${reservation.reservation_id ?? "proposal"}`}
        className="overflow-hidden rounded-[22px] border border-line bg-paper"
      >
        <Link
          to={reservation.item_path}
          className={`flex items-start gap-3 p-3 transition-colors hover:bg-cream ${FOCUS_RING} focus-visible:-outline-offset-2`}
        >
          <SafeImage
            src={reservation.thumb_url ?? ""}
            alt=""
            className="h-[72px] w-[72px] flex-none rounded-2xl object-cover"
            placeholderSize={28}
          />
          <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
            <span className="text-base leading-tight font-extrabold wrap-break-word text-ink">{reservation.product_name}</span>{" "}
            <span className="text-[13.5px] text-ink-soft">od {reservation.owner_name}</span>{" "}
            <span className="flex items-center gap-1.5 text-[13.5px] font-semibold text-ink">
              <Where aria-hidden="true" className="h-[15px] w-[15px] flex-none text-primary-fg" strokeWidth={2.2} />
              {pickupLine(reservation)}
            </span>{" "}
            <span className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className={`${PILL} ${MODE_TONE[reservation.mode]}`}>{MODE_LABEL[reservation.mode]}</span>{" "}
              {reservation.held_points !== null && (
                <>
                  <span className={`${PILL} bg-cream text-ink`}>{reservation.held_points} pkt zablokowane</span>{" "}
                </>
              )}
              {reservation.status !== "PROPOSED" && (
                <span className={`${PILL} bg-cream text-ink-soft`}>{STATUS_LABEL[reservation.status]}</span>
              )}
            </span>
          </span>
          <ChevronRight aria-hidden="true" className="h-[18px] w-[18px] flex-none self-center text-ink-soft" strokeWidth={2.2} />
        </Link>
        {proposalId !== null && (
          <div className="flex items-center justify-between gap-2 border-t border-line py-2 pr-2 pl-3.5">
            <p className="text-[13px] text-ink-soft">Właściciel jeszcze nie odpowiedział</p>
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={`Wycofaj propozycję zamiany za ${reservation.product_name}`}
              onClick={() => {
                setWithdrawnName(null);
                setWithdrawing({
                  proposalId,
                  productName: reservation.product_name,
                  ownerName: reservation.owner_name,
                });
              }}
              className={`min-h-10 flex-none rounded-full border-[1.5px] border-danger/30 bg-paper px-3.5 text-[13.5px] font-extrabold text-danger transition-colors hover:bg-danger-soft ${FOCUS_RING}`}
            >
              Wycofaj
            </button>
          </div>
        )}
      </li>
    );
  }

  return (
    <>
      {header}
      {/* The withdrawn row is gone after the refetch, so the line sits above the list. */}
      {withdrawnName !== null && (
        <p role="status" className="mb-3 text-[13px] font-bold text-primary-fg">
          Wycofano propozycję zamiany za „{withdrawnName}”.
        </p>
      )}
      {reservations.length === 0 ? (
        <AccountEmptyState
          icon={<Package className="h-[30px] w-[30px]" strokeWidth={2.2} />}
          tone="accent"
          title="Nic nie rezerwujesz"
          text="Gdy weźmiesz czyjąś rzecz albo zaproponujesz za nią zamianę, pojawi się tutaj."
        >
          <Link to={viewPath("search")} className={ACCOUNT_PRIMARY_BUTTON}>
            Szukaj rzeczy
          </Link>
        </AccountEmptyState>
      ) : (
        <div className="flex flex-col gap-4">
          {pickups.length > 0 && (
            <section aria-labelledby="reserved-pickups">
              <h2 id="reserved-pickups" className={ACCOUNT_SECTION_LABEL}>
                Do odbioru · {pickups.length}
              </h2>
              <ul aria-label="Zarezerwowane rzeczy" className="flex flex-col gap-2.5">
                {pickups.map(card)}
              </ul>
            </section>
          )}
          {proposals.length > 0 && (
            <section aria-labelledby="reserved-proposals">
              <h2 id="reserved-proposals" className={ACCOUNT_SECTION_LABEL}>
                Propozycje zamiany · {proposals.length}
              </h2>
              <ul aria-label="Propozycje zamiany" className="flex flex-col gap-2.5">
                {proposals.map(card)}
              </ul>
            </section>
          )}
        </div>
      )}
      {withdrawing && (
        <ConfirmDeleteDialog
          title="Wycofać propozycję zamiany?"
          body={`Twoja rzecz znów będzie dostępna. ${withdrawing.ownerName} dostanie powiadomienie.`}
          confirmLabel="Wycofaj"
          busyLabel="Wycofywanie…"
          fallbackError="Nie udało się wycofać propozycji"
          onConfirm={() => confirmWithdraw(withdrawing)}
          onClose={() => setWithdrawing(null)}
        />
      )}
    </>
  );
}
