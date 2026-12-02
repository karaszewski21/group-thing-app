import type { ExchangeMode } from "../../api/groups";
import type {
  ItemActionsResponse,
  ItemContextOptionResponse,
  ItemLocationResponse,
  ItemMyProposalResponse,
  ItemPartyReservationResponse,
} from "../../api/itemActions";
import type { SwapProposalOfferResponse } from "../../api/termItemListings";

type Owner = ItemActionsResponse["owner"];

/** The one state the item page's actions card shows (spec R5.2). The views
 * with an owner carry the item's place for the location card: the owner's
 * shape (address, `deleted_at`) or the locality-only one. */
export type ItemActionsView =
  | { kind: "loading" }
  | { kind: "hidden" }
  | { kind: "error"; message: string }
  | {
      kind: "own";
      /** `null` while the item is not listed, so no one else can reserve it. */
      mode: ExchangeMode | null;
      location: ItemLocationResponse | null;
      contexts: ItemContextOptionResponse[];
      visibility: ItemActionsResponse["visibility"];
      partyReservation: ItemPartyReservationResponse | null;
      pointsPrice: number | null;
      /** The points the buyer's hold blocks; `null` outside a POINTS reservation. */
      heldPoints: number | null;
      /** Every pending swap proposal, oldest first. */
      proposals: SwapProposalOfferResponse[];
    }
  | {
      kind: "anonymous";
      owner: Owner;
      mode: ExchangeMode;
      location: ItemLocationResponse | null;
      contexts: ItemContextOptionResponse[];
      pointsPrice: number | null;
      pendingProposals: number;
    }
  | {
      kind: "reserved";
      owner: Owner;
      reservation: ItemActionsResponse["reservation"];
      /** `null` for a viewer outside the reservation. */
      partyReservation: ItemPartyReservationResponse | null;
      location: ItemLocationResponse | null;
      /** The hold's amount, which may differ from a later price. */
      heldPoints: number | null;
    }
  | {
      /** The viewer's own pending swap proposal on an item nobody holds. */
      kind: "proposed";
      owner: Owner;
      myProposal: ItemMyProposalResponse;
      pendingProposals: number;
      location: ItemLocationResponse | null;
    }
  | { kind: "unavailable"; owner: Owner; location: ItemLocationResponse | null }
  | {
      kind: "choose";
      owner: Owner;
      mode: ExchangeMode;
      location: ItemLocationResponse | null;
      contexts: ItemContextOptionResponse[];
      eligibleContexts: ItemContextOptionResponse[];
      personalPickup: boolean;
      /** Set exactly for a POINTS listing. */
      pointsPrice: number | null;
      /** Other viewers' pending swap proposals; they do not block a proposal. */
      pendingProposals: number;
    };

interface ItemActionsState {
  /** `null` until the details arrive (or when they failed). */
  item: { deleted: boolean; isOwner: boolean } | null;
  detailsLoading: boolean;
  actions: ItemActionsResponse | null;
  actionsLoading: boolean;
  actionsFetching: boolean;
  actionsError: string | null;
  isLoggedIn: boolean;
}

/** First match wins. Cached actions read for the other side of a
 * login/logout count as loading while they refetch; a failed refresh with
 * cached data keeps the last view. Every non-owner viewer of a reserved item
 * sees `reserved`, a party with its `partyReservation`; pending swap
 * proposals never reserve the item: their proposer sees `proposed`, anyone
 * else can still propose. */
export function resolveItemActionsView({
  item,
  detailsLoading,
  actions,
  actionsLoading,
  actionsFetching,
  actionsError,
  isLoggedIn,
}: ItemActionsState): ItemActionsView {
  const otherSession = actions !== null && (actions.viewer === "ANONYMOUS") === isLoggedIn;
  if ((item === null && detailsLoading) || (actions === null && actionsLoading) || (otherSession && actionsFetching)) {
    return { kind: "loading" };
  }
  if (item === null || item.deleted) return { kind: "hidden" };
  if (actions === null) {
    return actionsError ? { kind: "error", message: actionsError } : { kind: "loading" };
  }
  const { owner, mode, location, contexts, points_price: pointsPrice, pending_proposals: pendingProposals } = actions;
  const heldPoints = actions.party_reservation?.held_points ?? null;
  if (actions.viewer === "OWN" || item.isOwner) {
    return {
      kind: "own",
      mode,
      location,
      contexts,
      visibility: actions.visibility,
      partyReservation: actions.party_reservation,
      pointsPrice,
      heldPoints,
      proposals: actions.proposals,
    };
  }
  if (actions.party_reservation !== null || actions.reservation !== null) {
    return {
      kind: "reserved",
      owner,
      reservation: actions.reservation,
      partyReservation: actions.party_reservation,
      location,
      heldPoints,
    };
  }
  if (actions.my_proposal !== null) {
    return { kind: "proposed", owner, myProposal: actions.my_proposal, pendingProposals, location };
  }
  if (!actions.available || mode === null) return { kind: "unavailable", owner, location };
  if (actions.viewer === "ANONYMOUS") {
    return { kind: "anonymous", owner, mode, location, contexts, pointsPrice, pendingProposals };
  }
  return {
    kind: "choose",
    owner,
    mode,
    location,
    contexts,
    eligibleContexts: contexts.filter((context) => context.eligible && !context.has_started),
    personalPickup: actions.personal_pickup_available,
    pointsPrice,
    pendingProposals,
  };
}
