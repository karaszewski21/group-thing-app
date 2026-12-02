import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "../../routing/navigation";
import {
  ACTIVE_LOCK_BALANCE_STATUSES,
  type BalanceStatus,
  type MyInventoryItemResponse,
  type MyItemsModeFilter,
} from "../../api/inventories";
import { useLoadMoreOnScroll } from "../../hooks/useLoadMoreOnScroll";
import { useMyItemsPage } from "../../hooks/useMyItemsPage";
import { POINTS_KEY } from "../../hooks/usePointsConfig";
import { serverMessageOr } from "../../api/problem";
import { cancelTransaction, confirmTransaction, getReservation } from "../../api/reservations";
import {
  acceptSwapProposal,
  getSwapProposalsForItem,
  isPersonalSwapAccept,
  PERSONAL_SWAP_ACCEPTED_MESSAGE,
  type SwapProposalOfferResponse,
} from "../../api/termItemListings";
import { CONDITION_LABELS } from "../../utils/productCategory";
import { BoxIcon, CloseIcon, SearchIcon } from "../../components/shared/appIcons";
import { FeaturedLabel, PointsPriceLabel } from "../../components/shared/ItemTileBadges";
import {
  capitalize,
  ITEM_MODE_TO_RESERVATION_TYPE,
  ITEM_MODES,
  RESERVATION_TYPE_TO_ITEM_MODE,
  type ItemMode,
} from "../../utils/appHelpers";
import { useAppData } from "../panel/appDataStore";
import { SafeImage } from "../product/ItemGallery";
import { itemEditPath, itemPagePath } from "../product/useItemRoutes";
import { ItemSettingsSheet } from "./ItemSettingsSheet";
import { SwapAcceptSuccessSheet, type AcceptedSwap } from "./SwapAcceptSuccessSheet";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/** Soft tile + readable text per item mode, matching the exchange tones. */
const MODE_TONE: Record<ItemMode, string> = {
  "oddam": "bg-primary-soft text-primary-fg",
  "zamienię": "bg-accent-soft text-accent-fg",
  "za punkty": "bg-orange text-ink",
};

/** The offer badge on the photo: solid tones. */
const MODE_BADGE: Record<ItemMode, string> = {
  "oddam": "bg-primary text-on-primary",
  "zamienię": "bg-accent text-ink",
  "za punkty": "bg-orange text-ink",
};

/** Photo tiles like the home feed's: two columns on a phone, up to four as
 * the panel widens. */
const TILE_GRID = "grid grid-cols-2 items-start gap-x-3 gap-y-5 @2xl:grid-cols-3 @4xl:grid-cols-4 @4xl:gap-x-4";

/** „Marta W.” → „MW”, for the proposer's avatar. */
function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/** Passive "moje rzeczy" status badge label for an item's current
 * `BalanceStatus` — `null` means no badge (the item is free). Only the two
 * "something is in flight, no new action is possible right now" statuses
 * get one: `RESERVED` (a reservation exists but the holder hasn't
 * confirmed yet — including the proposer's own auto-locked leg of a SWAP
 * proposal still awaiting the listing owner's accept/reject) and
 * `IN_TRANSIT` (already confirmed and moving — including an accepted
 * swap). Any other status is settled, not "pending", so it renders no
 * badge here. This view is purely informational per
 * spec.md Requirement 12-13 — no action button is ever added next to it. */
interface ReservationTermInfo {
  hasEnded: boolean;
  recipientConfirms: boolean;
  isUnpairedSwap: boolean;
}

function lockBadgeLabel(status: BalanceStatus | undefined): string | null {
  if (status === "RESERVED") return "czeka na potwierdzenie";
  if (status === "IN_TRANSIT") return "zablokowane";
  return null;
}

export function MyItemsView() {
  const {
    items: panelItems,
    itemModes,
    itemError,
    ownSlug,
    setItemMode,
    setItemVisibility,
    setItemFeatured,
    handleDeleteItem,
    load,
  } = useAppData();

  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<ItemMode | null>(null);
  const [query, setQuery] = useState("");
  const paged = useMyItemsPage(
    filter ? (ITEM_MODE_TO_RESERVATION_TYPE[filter] as MyItemsModeFilter) : null,
    query,
  );
  const { counts, hasNextPage, fetchingNextPage, nextPageError, fetchNextPage } = paged;
  const loadMore = useCallback(() => void fetchNextPage(), [fetchNextPage]);
  const sentinel = useLoadMoreOnScroll(
    loadMore,
    !paged.loading && hasNextPage && !fetchingNextPage && nextPageError === null,
  );

  // The page decides which items show and in what order; the panel's copy
  // of an item, updated at once by every save and photo poll, wins.
  const panelById = useMemo(() => new Map(panelItems.map((it) => [it.id, it])), [panelItems]);
  const items = useMemo(
    () => paged.items.map((it) => panelById.get(it.id) ?? it),
    [paged.items, panelById],
  );
  const modeOf = (it: MyInventoryItemResponse): ItemMode | null =>
    panelById.has(it.id)
      ? (itemModes[it.id] ?? null)
      : ((it.listing_mode && RESERVATION_TYPE_TO_ITEM_MODE[it.listing_mode]) ?? null);

  // Each item carries its lock (`balance_status`) and active reservation.
  const itemsById = new Map(items.map((it) => [it.id, it]));
  const lockedReservationIdsKey = Array.from(
    new Set(
      items
        .filter((it) => ACTIVE_LOCK_BALANCE_STATUSES.includes(it.balance_status))
        .map((it) => it.reservation_id)
        .filter((id): id is string => id !== null),
    ),
  ).join(",");

  // Bug #4c: whether the active reservation's Term has already occurred,
  // keyed by `reservationId` — mirrors `TermPage.tsx`'s
  // `currentTermHasOccurred()`. The date comes with the reservation itself
  // (`term_occurs_on`), which still resolves when the Term's group is
  // soft-deleted, unlike `GET /terms/{id}`. Settled per reservation so one
  // failing fetch never hides the buttons of the other locked items.
  // A personal reservation (no term or event) counts as ended right away.
  // `recipientConfirms`: on their own GIFT or POINTS item the owner is the
  // giver or seller, who may only cancel — the recipient confirms receipt. `isUnpairedSwap`: a SWAP leg still
  // waiting for its proposal's accept is released only by a reject.
  const [reservationTermInfo, setReservationTermInfo] = useState<Record<string, ReservationTermInfo>>({});
  useEffect(() => {
    const lockedReservationIds = lockedReservationIdsKey === "" ? [] : lockedReservationIdsKey.split(",");
    if (lockedReservationIds.length === 0) {
      setReservationTermInfo({});
      return;
    }
    let cancelled = false;
    void Promise.allSettled(lockedReservationIds.map((id) => getReservation(id))).then((results) => {
      if (cancelled) return;
      const next: Record<string, ReservationTermInfo> = {};
      for (const result of results) {
        if (result.status !== "fulfilled") continue;
        const { id, term_occurs_on, reservation_type, personal_pickup, paired_reservation_id } = result.value;
        next[id] = {
          hasEnded:
            personal_pickup || (term_occurs_on != null && new Date(term_occurs_on).getTime() <= Date.now()),
          recipientConfirms: reservation_type === "GIFT" || reservation_type === "POINTS",
          isUnpairedSwap: reservation_type === "SWAP" && paired_reservation_id === null,
        };
      }
      setReservationTermInfo(next);
    });
    return () => {
      cancelled = true;
    };
  }, [lockedReservationIdsKey]);

  const [actionBusyItemId, setActionBusyItemId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Pending swap offers against each of the caller's own "zamienię"-tagged
  // items — fetched only for those (not every item), so a listing owner
  // sees every competing proposal on the tile itself and can pick one
  // (the rest auto-reject server-side, see `accept_swap_proposal`).
  const [swapProposals, setSwapProposals] = useState<Record<string, SwapProposalOfferResponse[]>>({});
  const [acceptBusyProposalId, setAcceptBusyProposalId] = useState<string | null>(null);
  const [acceptedSwap, setAcceptedSwap] = useState<AcceptedSwap | null>(null);
  const [personalSwapAccepted, setPersonalSwapAccepted] = useState(false);
  const [settingsItemId, setSettingsItemId] = useState<string | null>(null);
  const swapItemIds = items.filter((it) => modeOf(it) === "zamienię").map((it) => it.id);
  const swapItemIdsKey = swapItemIds.join(",");

  useEffect(() => {
    if (swapItemIds.length === 0) {
      setSwapProposals({});
      return;
    }
    let cancelled = false;
    void Promise.all(swapItemIds.map((id) => getSwapProposalsForItem(id))).then((results) => {
      if (cancelled) return;
      const next: Record<string, SwapProposalOfferResponse[]> = {};
      swapItemIds.forEach((id, i) => {
        next[id] = results[i];
      });
      setSwapProposals(next);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [swapItemIdsKey]);

  async function handleAcceptSwapProposal(itemId: string, proposal: SwapProposalOfferResponse) {
    setActionError(null);
    setPersonalSwapAccepted(false);
    setSettingsItemId(null);
    setAcceptBusyProposalId(proposal.id);
    try {
      const accepted = await acceptSwapProposal(proposal.id);
      // A personal swap has no date or place to show: the parties arrange it in the chat.
      if (isPersonalSwapAccept(accepted)) {
        setPersonalSwapAccepted(true);
      } else {
        setAcceptedSwap({
          myItemName: items.find((it) => it.id === itemId)?.product_name ?? "",
          offeredName: proposal.offered_product_name,
          occursOn: accepted.term_occurs_on,
          groupName: accepted.group_name,
          groupId: accepted.group_id,
          termId: accepted.term_id,
          eventId: accepted.event_id ?? null,
          eventSlug: accepted.event_slug ?? null,
          itemId,
          hadOtherOffers: (swapProposals[itemId]?.length ?? 0) > 1,
        });
      }
      setSwapProposals((s) => ({ ...s, [itemId]: [] }));
      await load({ silent: true });
    } catch (err) {
      setActionError(serverMessageOr(err, "Nie udało się zaakceptować propozycji — spróbuj ponownie"));
    } finally {
      setAcceptBusyProposalId(null);
    }
  }

  /** Confirm/cancel are open once the term has passed (personal: at once),
   * never on an unpaired SWAP leg. */
  function canSettle(itemId: string): boolean {
    const reservationId = itemsById.get(itemId)?.reservation_id;
    if (reservationId == null) return false;
    const info = reservationTermInfo[reservationId];
    return info !== undefined && info.hasEnded && !info.isUnpairedSwap;
  }

  function recipientConfirms(itemId: string): boolean {
    const reservationId = itemsById.get(itemId)?.reservation_id;
    if (reservationId == null) return false;
    return reservationTermInfo[reservationId]?.recipientConfirms === true;
  }

  async function handleConfirmReceipt(itemId: string) {
    const reservationId = itemsById.get(itemId)?.reservation_id;
    if (reservationId == null) return;
    setActionError(null);
    setActionBusyItemId(itemId);
    try {
      await confirmTransaction(reservationId);
      setSettingsItemId(null);
      await Promise.all([load({ silent: true }), queryClient.invalidateQueries({ queryKey: [POINTS_KEY] })]);
    } catch {
      setActionError("Nie udało się potwierdzić odbioru — spróbuj ponownie");
    } finally {
      setActionBusyItemId(null);
    }
  }

  async function handleCancelTransaction(itemId: string) {
    const reservationId = itemsById.get(itemId)?.reservation_id;
    if (reservationId == null) return;
    setActionError(null);
    setActionBusyItemId(itemId);
    try {
      await cancelTransaction(reservationId);
      setSettingsItemId(null);
      await Promise.all([load({ silent: true }), queryClient.invalidateQueries({ queryKey: [POINTS_KEY] })]);
    } catch {
      setActionError("Nie udało się anulować wymiany — spróbuj ponownie");
    } finally {
      setActionBusyItemId(null);
    }
  }

  /** What waits for the owner's decision, shown on top of the item's sheet. */
  function decisionFor(it: MyInventoryItemResponse): ReactNode {
    const lockLabel = lockBadgeLabel(it.balance_status);
    if (lockLabel) {
      const settle = canSettle(it.id);
      const recipient = recipientConfirms(it.id);
      const info = it.reservation_id === null ? undefined : reservationTermInfo[it.reservation_id];
      const hint = settle
        ? recipient
          ? "Odbiór potwierdza druga osoba. Jeśli do wymiany nie dojdzie, anuluj ją — rzecz wróci do Ciebie."
          : "Potwierdź, gdy rzecz zmieniła właściciela. Anulowanie zwalnia rzecz."
        : info?.isUnpairedSwap
          ? "Czekamy, aż druga osoba przyjmie Twoją propozycję zamiany."
          : "Potwierdzisz albo anulujesz po terminie odbioru.";
      return (
        <section aria-label="Rezerwacja" className="rounded-2xl border border-orange/40 bg-orange/10 p-3.5">
          <h3 className="text-sm font-extrabold text-ink first-letter:uppercase">{lockLabel}</h3>
          <p className="mt-1 text-[13px] leading-snug text-ink-soft">{hint}</p>
          {settle && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              {!recipient && (
                <button
                  type="button"
                  onClick={() => void handleConfirmReceipt(it.id)}
                  disabled={actionBusyItemId === it.id}
                  className={`min-h-12 rounded-full bg-primary px-3 text-[15px] font-extrabold text-on-primary disabled:opacity-60 ${FOCUS}`}
                >
                  Odebrał
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleCancelTransaction(it.id)}
                disabled={actionBusyItemId === it.id}
                className={`min-h-12 rounded-full border-[1.5px] border-danger/30 bg-paper px-3 text-[15px] font-extrabold text-danger transition-colors hover:bg-danger-soft disabled:opacity-60 ${recipient ? "col-span-2" : ""} ${FOCUS}`}
              >
                Anuluj wymianę
              </button>
            </div>
          )}
          {actionError && (
            <p role="alert" className="mt-2 text-[13px] font-semibold text-danger">
              {actionError}
            </p>
          )}
        </section>
      );
    }
    const proposals = swapProposals[it.id] ?? [];
    if (proposals.length === 0) return null;
    return (
      <section aria-label="Propozycje zamiany" className="rounded-2xl border border-orange/40 bg-orange/10 p-3.5">
        <h3 className="text-sm font-extrabold text-ink">Propozycje zamiany ({proposals.length})</h3>
        <div className="mt-2.5 flex flex-col gap-2">
          {proposals.map((p) => (
            <div key={p.id} className="flex items-center gap-2.5 rounded-2xl bg-paper py-2 pr-2 pl-2.5">
              <span
                aria-hidden="true"
                className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-primary text-xs font-extrabold text-on-primary"
              >
                {initials(p.proposer_display_name)}
              </span>
              <span className="min-w-0 flex-1 text-sm leading-snug text-ink">
                <strong>{p.proposer_display_name}</strong> oferuje <strong>{p.offered_product_name}</strong>
              </span>
              <button
                type="button"
                onClick={() => void handleAcceptSwapProposal(it.id, p)}
                disabled={acceptBusyProposalId !== null}
                className={`min-h-10 flex-none rounded-full bg-primary px-4 text-sm font-extrabold text-on-primary disabled:opacity-60 ${FOCUS}`}
              >
                Wybierz
              </button>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-ink-soft">Wybierz jedną — pozostałe odrzucimy automatycznie.</p>
      </section>
    );
  }

  const hasAnyItem = counts.ALL > 0;
  const settingsItem = settingsItemId === null ? undefined : itemsById.get(settingsItemId);
  const settingsMode = settingsItem ? modeOf(settingsItem) : null;

  return (
    <div className="@container">
      {personalSwapAccepted && (
        <p role="status" className="mb-3 rounded-2xl bg-primary-soft px-3.5 py-2.5 text-[13px] font-bold text-primary-fg">
          {PERSONAL_SWAP_ACCEPTED_MESSAGE}
        </p>
      )}

      {paged.error && (
        <p role="alert" className="mb-3 text-center text-[13px] font-semibold text-danger">
          Nie udało się wczytać rzeczy — {paged.error}
        </p>
      )}

      {hasAnyItem && (
        <div role="search" aria-label="Filtruj rzeczy" className="mb-3 flex gap-2">
          <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-full border-[1.5px] border-line bg-paper pr-1 pl-3.5 focus-within:border-primary">
            <SearchIcon />
            <label htmlFor="my-items-search" className="sr-only">
              Szukaj po nazwie
            </label>
            <input
              id="my-items-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Szukaj po nazwie"
              className="h-10 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-soft [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Wyczyść wyszukiwanie"
                className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-cream text-ink"
              >
                <CloseIcon />
              </button>
            )}
          </div>
          <label htmlFor="my-items-mode" className="sr-only">
            Tryb
          </label>
          <select
            id="my-items-mode"
            value={filter ?? ""}
            onChange={(e) => setFilter(e.target.value === "" ? null : (e.target.value as ItemMode))}
            className="min-h-11 flex-none rounded-full border-[1.5px] border-line bg-paper px-3.5 text-sm font-bold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            <option value="">Wszystkie ({counts.ALL})</option>
            {ITEM_MODES.map((m) => (
              <option key={m} value={m}>
                {capitalize(m)} ({counts[ITEM_MODE_TO_RESERVATION_TYPE[m] as MyItemsModeFilter]})
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="flex flex-col gap-3">
        {paged.loading && (
          <p role="status" className="py-6 text-center text-[15px] text-ink-soft">
            Wczytywanie rzeczy…
          </p>
        )}
        {!paged.loading && !paged.error && !hasAnyItem && (
          <section className="flex flex-col items-center gap-2.5 rounded-[26px] border-2 border-dashed border-line-strong bg-paper px-5.5 py-7 text-center">
            <svg aria-hidden="true" width="112" height="112" viewBox="0 0 112 112">
              <circle cx="56" cy="56" r="44" className="fill-primary-soft" />
              <circle cx="56" cy="56" r="52" fill="none" className="stroke-primary/30" strokeWidth="2" strokeDasharray="5 8" />
              <g transform="translate(32 32)" fill="none" className="stroke-primary-fg" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M45 15 24 4 3 15v18l21 11 21-11z" />
                <path d="m3 15 21 11 21-11M24 26v18" />
              </g>
              <circle cx="96" cy="22" r="9" className="fill-accent" />
              <path d="M96 18v8M92 22h8" className="stroke-ink" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
            <h2 className="font-serif text-[21px] font-extrabold text-ink">Nie masz jeszcze żadnej rzeczy</h2>
            <p className="max-w-70 text-[15px] leading-normal text-ink-soft">
              Dodaj wózek, książeczki albo kurtkę, z której dziecko wyrosło — i zdecyduj, czy ją oddasz, czy
              zamienisz.
            </p>
            <div className="mt-1 flex flex-wrap justify-center gap-1.5" aria-hidden="true">
              {ITEM_MODES.map((m) => (
                <span key={m} className={`rounded-full px-3 py-1 text-[13px] font-extrabold ${MODE_TONE[m]}`}>
                  {capitalize(m)}
                </span>
              ))}
            </div>
            <Link
              to="/add/product"
              className="mt-2 flex min-h-12.5 items-center rounded-full bg-primary px-5.5 text-base font-extrabold text-on-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
              + Dodaj pierwszą rzecz
            </Link>
          </section>
        )}
        {hasAnyItem && !paged.loading && items.length === 0 && (
          <p role="status" className="py-6 text-center text-[15px] text-ink-soft">
            Brak rzeczy pasujących do filtra.
          </p>
        )}
        {items.length > 0 && (
          <div className={TILE_GRID}>
            {items.map((it) => {
              const mode = modeOf(it);
              const badgeLabel = lockBadgeLabel(it.balance_status);
              // Informational only: pending photos dim the photo; the mode stays selectable.
              const photosPending = it.photos_moderation_pending === true;
              const proposals = swapProposals[it.id] ?? [];
              const isPrivate = mode !== null && it.listing_visibility === "PRIVATE";
              const featured = mode !== null && it.is_featured;
              return (
                <article key={it.id} className="@container relative isolate flex min-w-0 flex-col">
                  {/* Stretched link: the photo is the link and its ::after covers
                      the whole tile (the tile is its containing block, so the
                      photo must stay unpositioned); every control sits on
                      its own layer (`z-[1]`/`z-[2]`, kept inside the tile by `isolate`, so
                      nothing rides over the sticky header) and keeps working. */}
                  <Link
                    to={itemPagePath(ownSlug, it.id)}
                    aria-label={`Zobacz rzecz ${it.product_name}`}
                    className={`flex aspect-square w-full items-center justify-center overflow-hidden rounded-[22px] after:absolute after:inset-0 after:rounded-[22px] ${FOCUS} ${mode ? MODE_TONE[mode] : "bg-stage text-ink-soft"} ${photosPending || !mode ? "opacity-60" : ""}`}
                  >
                    {it.thumb_url ? (
                      <SafeImage src={it.thumb_url} alt="" className="size-full" placeholderSize={28} />
                    ) : (
                      <BoxIcon c="currentColor" />
                    )}
                  </Link>
                  <span
                    className={`pointer-events-none absolute top-2.5 left-2.5 rounded-full px-2.5 py-1 text-xs font-extrabold shadow-[0_2px_8px_-2px_rgba(19,38,29,0.35)] ${mode ? MODE_BADGE[mode] : "bg-paper text-ink-soft"}`}
                  >
                    {mode === "za punkty" && it.points_price !== null ? (
                      <PointsPriceLabel price={it.points_price} />
                    ) : mode ? (
                      capitalize(mode)
                    ) : (
                      "Szkic"
                    )}
                  </span>
                  <button
                    type="button"
                    aria-label={`Ustawienia rzeczy ${it.product_name}`}
                    aria-haspopup="dialog"
                    onClick={() => setSettingsItemId(it.id)}
                    className={`absolute top-1.5 right-1.5 z-[2] flex h-8 w-8 items-center justify-center rounded-full bg-paper/95 text-ink shadow-[0_2px_8px_-2px_rgba(19,38,29,0.35)] hover:bg-paper @[13rem]:top-2 @[13rem]:right-2 @[13rem]:h-10 @[13rem]:w-10 ${FOCUS}`}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4 @[13rem]:h-4.5 @[13rem]:w-4.5">
                      <circle cx="5" cy="12" r="2" />
                      <circle cx="12" cy="12" r="2" />
                      <circle cx="19" cy="12" r="2" />
                    </svg>
                  </button>

                  <div className="px-0.5 pt-2.5">
                    <h3 title={it.product_name} className="line-clamp-2 text-[15px] leading-snug font-extrabold wrap-break-word text-ink">
                      {it.product_name}
                    </h3>
                    <small className="mt-0.5 block text-[12.5px] text-ink-soft">
                      Stan: {CONDITION_LABELS[it.condition]}
                      {it.points_value !== null && (
                        <span title="Wycena systemu — widzisz ją tylko Ty"> · {it.points_value} pkt</span>
                      )}
                    </small>
                  </div>

                  {/* What the owner has to act on rides up over the photo's bottom
                      edge (100cqw is the square photo's height), so every tile
                      keeps one height and the grid rows stay even: the star and
                      the private lock, then one status pill — the reservation,
                      photos in moderation, a draft to list, the swap offers.
                      Their decisions open in the sheet. */}
                  {(featured || isPrivate || badgeLabel || photosPending || !mode || proposals.length > 0) && (
                    <div className="absolute inset-x-1.5 top-[calc(100cqw-0.375rem)] z-[1] flex -translate-y-full flex-col items-start gap-1 @[13rem]:inset-x-2 @[13rem]:top-[calc(100cqw-0.5rem)] @[13rem]:gap-1.5">
                      {(featured || isPrivate) && (
                        <div className="pointer-events-none flex items-center gap-1">
                          {featured && (
                            <span className="inline-flex items-center rounded-full bg-ink px-2 py-0.5 text-[11px] font-extrabold text-on-ink shadow-[0_2px_8px_-2px_rgba(19,38,29,0.4)]">
                              <FeaturedLabel />
                            </span>
                          )}
                          {isPrivate && (
                            <span
                              role="img"
                              aria-label="Prywatna"
                              title="Prywatna — widzą ją tylko osoby z Twoich prywatnych grup"
                              className="flex h-6 w-6 items-center justify-center rounded-full bg-ink/80 text-on-ink shadow-[0_2px_8px_-2px_rgba(19,38,29,0.4)]"
                            >
                              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" className="h-3.5 w-3.5">
                                <rect x="5" y="11" width="14" height="10" rx="2" />
                                <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                              </svg>
                            </span>
                          )}
                        </div>
                      )}
                      {badgeLabel && (
                        <button
                          type="button"
                          aria-haspopup="dialog"
                          onClick={() => setSettingsItemId(it.id)}
                          className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-xs font-extrabold shadow-[0_6px_14px_-8px_rgba(19,38,29,0.6)] @[13rem]:min-h-9 @[13rem]:text-[13px] ${it.balance_status === "RESERVED" ? "bg-orange text-ink" : "bg-ink/85 text-on-ink"} ${FOCUS}`}
                        >
                          <span role="status" className="inline-block first-letter:uppercase">
                            {badgeLabel}
                          </span>
                          <span aria-hidden="true">›</span>
                        </button>
                      )}

                      {photosPending && (
                        <Link to={itemEditPath(it.id)} className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-xs font-extrabold shadow-[0_6px_14px_-8px_rgba(19,38,29,0.6)] @[13rem]:min-h-9 @[13rem]:text-[13px] bg-ink/85 text-on-ink ${FOCUS}`}>
                          <span role="status">Zdjęcia w moderacji</span>
                          <span aria-hidden="true">›</span>
                        </Link>
                      )}

                      {!mode && (
                        <button
                          type="button"
                          aria-haspopup="dialog"
                          onClick={() => setSettingsItemId(it.id)}
                          className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-xs font-extrabold shadow-[0_6px_14px_-8px_rgba(19,38,29,0.6)] @[13rem]:min-h-9 @[13rem]:text-[13px] bg-primary text-on-primary ${FOCUS}`}
                        >
                          Wystaw rzecz <span aria-hidden="true">›</span>
                        </button>
                      )}

                      {proposals.length > 0 && (
                        <button
                          type="button"
                          aria-haspopup="dialog"
                          onClick={() => setSettingsItemId(it.id)}
                          className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-xs font-extrabold shadow-[0_6px_14px_-8px_rgba(19,38,29,0.6)] @[13rem]:min-h-9 @[13rem]:text-[13px] bg-orange text-ink ${FOCUS}`}
                        >
                          <span>
                            Propozycje <span className="sr-only @[13rem]:not-sr-only">zamiany </span>({proposals.length})
                          </span>
                          <span aria-hidden="true">›</span>
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
        {actionError && <p className="text-[13px] font-semibold text-danger">{actionError}</p>}
        {hasNextPage && <div ref={sentinel} aria-hidden="true" className="h-px" />}
        {fetchingNextPage && (
          <p role="status" className="text-center text-[13px] text-ink-soft">
            Wczytywanie kolejnych rzeczy…
          </p>
        )}
        {nextPageError && (
          <div className="flex flex-col items-center gap-1.5">
            <p role="alert" className="text-center text-xs font-semibold text-danger">
              Nie udało się wczytać kolejnych rzeczy
            </p>
            <button
              type="button"
              onClick={() => void fetchNextPage()}
              className="min-h-11 rounded-full border-[1.5px] border-line bg-paper px-4 text-sm font-bold text-ink hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
              Spróbuj ponownie
            </button>
          </div>
        )}
        {itemError && <p className="mt-2 text-[13px] font-semibold text-danger">{itemError}</p>}
      </div>

      {settingsItem && (
        <ItemSettingsSheet
          itemName={settingsItem.product_name}
          subtitle={`Stan: ${CONDITION_LABELS[settingsItem.condition]}`}
          mode={settingsMode}
          visibility={settingsItem.listing_visibility ?? "PUBLIC"}
          featured={settingsItem.is_featured}
          locked={ACTIVE_LOCK_BALANCE_STATUSES.includes(settingsItem.balance_status)}
          editPath={itemEditPath(settingsItem.id)}
          onMode={(m) => void setItemMode(settingsItem.id, m)}
          onVisibility={(v) => {
            if (settingsMode) void setItemVisibility(settingsItem.id, settingsMode, v);
          }}
          onFeatured={(next) => setItemFeatured(settingsItem.id, next)}
          onDelete={() => void handleDeleteItem(settingsItem.id)}
          onClose={() => setSettingsItemId(null)}
          decision={decisionFor(settingsItem)}
        />
      )}
      {acceptedSwap && <SwapAcceptSuccessSheet swap={acceptedSwap} onClose={() => setAcceptedSwap(null)} />}
    </div>
  );
}
