import { api } from "./client";
import type { ExchangeMode, ReservedByResponse } from "./groups";
import type { ItemVisibility } from "./itemListingPreferences";
import type { Locality } from "./locations";
import type { ReservationType } from "./reservations";
import type { SwapProposalOfferResponse } from "./termItemListings";

/** The term or event an item is reserved in. `name` is the circle's name for
 * a term; `starts_at` is naive Warsaw wall clock; `path` is the context's page. */
export interface ItemContextResponse {
  kind: "TERM" | "EVENT";
  id: string;
  name: string;
  starts_at: string;
  path: string;
  has_started: boolean;
}

/** An upcoming term or event the owner takes part in. `eligible` is whether
 * the logged-in, non-owner viewer may reserve in it. */
export interface ItemContextOptionResponse extends ItemContextResponse {
  /** The term or event place's full `label`. */
  location_name: string | null;
  eligible: boolean;
}

/** The item's place as the viewer may see it: the owner gets the address
 * (and `deleted_at` once removed); anyone else only the locality, with both
 * other keys `null`. */
export interface ItemLocationResponse {
  locality: Locality;
  formatted_address: string | null;
  deleted_at: string | null;
}

/** The caller's part in the item's open reservation (pending swap proposals
 * are `proposals`/`my_proposal`). `role` is GIVER for the item's holder,
 * RECEIVER for the party who gets it; the flags follow the server's write
 * rules. */
export interface ItemPartyReservationResponse {
  role: "GIVER" | "RECEIVER";
  reservation_id: string;
  reservation_type: ReservationType;
  personal_pickup: boolean;
  can_confirm: boolean;
  can_cancel: boolean;
  /** The points held for a POINTS reservation; `null` otherwise. */
  held_points: number | null;
}

/** The viewer's own pending swap proposal. `can_withdraw` is constant
 * `true` for now (the withdraw route re-checks). */
export interface ItemMyProposalResponse extends SwapProposalOfferResponse {
  can_withdraw: boolean;
}

/** Who is looking, decided server-side. */
export type ItemActionsViewer = "ANONYMOUS" | "OWN" | "OTHER";

/** Mirrors `app.groups.schemas.ItemActionsResponse`. */
export interface ItemActionsResponse {
  /** `null` without a listing preference. */
  mode: ExchangeMode | null;
  /** The owner's price; set exactly for a POINTS listing. */
  points_price: number | null;
  /** Set only for the owner (`viewer === "OWN"`) of a listed item. */
  visibility: ItemVisibility | null;
  /** Listed and AVAILABLE; pending swap proposals do not block it. */
  available: boolean;
  /** The reserved badge of a real reservation; `null` while nobody holds the item. */
  reservation: ReservedByResponse | null;
  /** The listing's pending swap proposals (PROPOSED), for every viewer. */
  pending_proposals: number;
  /** Every pending proposal, oldest first, for the owner; `[]` for anyone else. */
  proposals: SwapProposalOfferResponse[];
  /** The viewer's own pending proposal on the item, or `null`. */
  my_proposal: ItemMyProposalResponse | null;
  party_reservation: ItemPartyReservationResponse | null;
  owner: {
    party_id: string;
    display_name: string;
    /** The owner's Organization slug, or `null` without one. */
    slug: string | null;
    items_total: number;
  };
  viewer: ItemActionsViewer;
  /** `null` when the item has no place. */
  location: ItemLocationResponse | null;
  /** At most 5 upcoming contexts the viewer may see. */
  contexts: ItemContextOptionResponse[];
  personal_pickup_available: boolean;
  /** The owner featured the listing; shown to every viewer. */
  is_featured: boolean;
}

/** The item page's actions (public). */
export function getItemActions(itemId: string): Promise<ItemActionsResponse> {
  return api.get(`/public/items/${encodeURIComponent(itemId)}/actions`);
}
