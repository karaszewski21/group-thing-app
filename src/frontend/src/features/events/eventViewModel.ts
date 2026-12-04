import type { EventDetailResponse, EventParticipant, EventParticipantItem } from "../../api/events";
import type { ParticipantPreviewItem } from "../../components/shared/ParticipantItemsPreview";
import type { ParticipantRow } from "../../components/shared/ParticipantList";

function toPreviewItem(item: EventParticipantItem): ParticipantPreviewItem {
  return {
    itemId: item.item_id,
    name: item.product_name,
    modes: [item.mode],
    pointsPrice: item.points_price,
    thumbUrl: item.thumb_url,
    addedAt: item.added_at,
    reservation: item.reservation,
    featured: item.is_featured,
    pendingProposals: item.pending_proposals,
    proposedByMe: item.proposed_by_me,
  };
}

/** The author (always first, "Organizator") and the attendees; the viewer's
 * own row says "To Ty". */
export function buildEventParticipants(participants: EventParticipant[]): ParticipantRow[] {
  return participants.map((p) => ({
    partyId: p.party_id,
    name: p.display_name,
    items: p.items.map(toPreviewItem),
    itemsTotal: p.items_total,
    badge: p.is_author ? "author" : p.is_me ? "me" : undefined,
  }));
}

/** `null` once anyone besides the author signed up; the sign-up nudge only
 * for a viewer who can. */
export function eventAttendeesEmptyCopy(participants: EventParticipant[], canSignUp: boolean): string | null {
  if (!participants.every((p) => p.is_author)) return null;
  return canSignUp
    ? "Na razie jest tylko organizator. Zapisz się jako pierwsza osoba i pokaż, co przyniesiesz do wymiany."
    : "Na razie jest tylko organizator.";
}

/** The organizer page's path segment: the Organization's slug, else the
 * author's person profile (their party id). */
export function eventOrganizerSegment(event: EventDetailResponse): string | null {
  if (event.organization !== null) return event.author_slug;
  return event.participants.find((p) => p.is_author)?.party_id ?? null;
}

/** Every listed item the participants bring, the author's included. */
export function eventItemsTotal(participants: EventParticipant[]): number {
  return participants.reduce((sum, p) => sum + p.items_total, 0);
}
