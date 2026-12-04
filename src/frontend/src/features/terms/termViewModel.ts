import type { PublicCircleResponse, PublicItemListingResponse } from "../../api/groups";
import { PREVIEW_ITEM_LIMIT, type ParticipantPreviewItem } from "../../components/shared/ParticipantItemsPreview";
import type { ParticipantRow } from "../../components/shared/ParticipantList";
import { LISTABLE_RESERVATION_TYPES } from "./components/termLabels";
import type { VisualizationFamily } from "./components/visualization/visualizationTypes";

/** Newest listing first; `added_at` is naive UTC ISO, so strings sort as dates. */
function byNewest(a: PublicItemListingResponse, b: PublicItemListingResponse): number {
  if (a.added_at === b.added_at) return 0;
  return a.added_at < b.added_at ? 1 : -1;
}

/** Featured listings first in the server's order (most recently featured
 * first), then the rest newest first; used with the stable `sort`. */
function byFeaturedThenNewest(a: PublicItemListingResponse, b: PublicItemListingResponse): number {
  if (a.is_featured !== b.is_featured) return a.is_featured ? -1 : 1;
  return a.is_featured ? 0 : byNewest(a, b);
}

function toPreviewItem(listing: PublicItemListingResponse): ParticipantPreviewItem {
  return {
    itemId: listing.item_id,
    name: listing.product_name,
    modes: LISTABLE_RESERVATION_TYPES.filter((mode) => listing.offered_types.includes(mode)),
    thumbUrl: listing.thumb_url,
    addedAt: listing.added_at,
    reservation: listing.reservation,
    featured: listing.is_featured,
    pendingProposals: listing.pending_proposals,
    proposedByMe: listing.proposed_by_me,
  };
}

/** Everyone in the attendee list: the Term's guardians first, then any
 * lister who offers items without being signed up (e.g. the organizer).
 * Each keeps their `PREVIEW_ITEM_LIMIT` featured, then newest listings plus
 * the total count;
 * the term page gets every listing, so it sorts and caps here. */
export function buildAttendees(group: PublicCircleResponse): ParticipantRow[] {
  const listings = group.term?.item_listings ?? [];
  const people = new Map<string, string>(group.guardians.map((g) => [g.party_id, g.display_name]));
  for (const listing of listings) {
    if (!people.has(listing.lister_party_id)) people.set(listing.lister_party_id, listing.lister_display_name);
  }
  return Array.from(people, ([partyId, name]) => {
    const own = listings.filter((l) => l.lister_party_id === partyId);
    return {
      partyId,
      name,
      items: [...own].sort(byFeaturedThenNewest).slice(0, PREVIEW_ITEM_LIMIT).map(toPreviewItem),
      itemsTotal: own.length,
    };
  });
}

/** The Term's guardians for `GroupVisualization`, flagged by whether they
 * offer an item, whether they bring a needed one and whether the sign-up is
 * the viewer's own (`viewerPartyId`, `null` when anonymous). */
export function buildVisualizationFamilies(
  group: PublicCircleResponse,
  viewerPartyId: string | null,
): VisualizationFamily[] {
  const listings = group.term?.item_listings ?? [];
  const neededItems = group.term?.needed_items ?? [];
  return group.guardians.map((g) => ({
    familyId: g.party_id,
    name: g.display_name,
    sharesItem: listings.some((l) => l.lister_party_id === g.party_id),
    bringsItem: neededItems.some((n) => n.claimed_by_party_id === g.party_id),
    isViewer: viewerPartyId !== null && g.party_id === viewerPartyId,
  }));
}

/** The organizer chip's target: the Organization's page, else, for a PUBLIC
 * circle, the organizer's person profile (a `k-…` slug has no page). */
export function organizerPageSegment(group: PublicCircleResponse): string | null {
  if (group.organization !== null) return group.organizer_slug;
  return group.visibility === "PUBLIC" ? group.organizer_party_id : null;
}
